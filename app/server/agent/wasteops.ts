/**
 * Horizon WasteOps agent — the assistant in the chat dock.
 *
 * Built on `@openai/agents` (OpenAI Agents SDK) pointed at Databricks'
 * Responses API. Tools capture `db` + `userEmail` via closure so every write
 * is attributed to the signed-in user.
 *
 *   - `ask_data`                  Genie agent: gold tables + supplier policy PDFs.
 *   - `find_at_risk_logs`         read: claimable logs whose filing window closes soon.
 *   - `draft_refund_claims`       no write: the claim batch grouped by supplier.
 *   - `create_and_submit_claims`  WRITE (after explicit yes): Submitted claims + audit.
 *   - `send_supplier_email`       mock email recorded on the batch's claims.
 *   - `find_transfer_candidates`  read: recommended inter-clinic moves.
 *   - `request_transfer`          WRITE: transfer requests from the recommendations.
 *
 * The instructions enforce the 3-phase chain (discover → draft + STOP for
 * approval → execute) — the approval stop is the demo's trust moment.
 * `configureAgentsSdk()` keeps the Databricks Responses API wiring.
 */
import type { Request } from 'express';
import OpenAI from 'openai';
import {
  Agent,
  run,
  setDefaultOpenAIClient,
  setTracingDisabled,
} from '@openai/agents';
import type { Tool } from '@openai/agents';
import { loggedTool as tool } from './tools/logged-tool.js';
import * as mlflow from 'mlflow-tracing';
import { z } from 'zod';
import { authHeaders, warnOboRejected } from '../lib/auth.js';
import { withNumericTokenDetails } from '../lib/token-details.js';
import type { AppDb } from '../db/index.js';
import {
  createAndSubmitClaims,
  createTransfer,
  draftRefundClaims,
  findAtRiskLogs,
  listTransferCandidates,
  sendSupplierEmail,
  type Actor,
} from '../db/queries/index.js';
// Data tool factory: `ask_data` → Genie Agent (SQL + documents in one turn).
import { askDataTool } from './tools/genie.js';
export type { ToolProgressEvent } from './tools/types.js';

/** Captured detail of the last failing call to the model serving endpoint.
 * The OpenAI SDK strips the response body before throwing, so we stash it
 * here from the fetch shim and let the outer catch block read it to build a
 * useful error message for the user. */
export type ModelErrorDetail = {
  status: number;
  url: string;
  bodyText: string;
  /** Parsed `error_code` if the body was Databricks-style JSON. */
  code?: string;
  /** Parsed `message` if the body was Databricks-style JSON. */
  message?: string;
};

export type AgentContext = {
  db: AppDb;
  userEmail: string;
  req: Request;
  /** Genie Agent space id the `ask_data` tool queries. Set in
   * `config/app.json` as `genieSpaceId`. */
  genieSpaceId: string;
  databricksHost: string;
  model: string;
  /** Called by long-running tools to surface progress to the UI. */
  onToolProgress?: (ev: import('./tools/types.js').ToolProgressEvent) => void;
  /** Mutated by the OpenAI fetch shim on any non-2xx so the outer catch
   * block can surface Databricks' actual error_code/message instead of the
   * SDK's stripped "400 status code (no body)". */
  modelError?: { current: ModelErrorDetail | null };
};


// ────────────────────────────────────────────────────────────────────────────
// Adding / editing tools — read this before touching `parameters: z.object(...)`.
//
// The Agents SDK ships every tool's zod schema to the Responses API with
// `strict: true`. Strict mode requires every property to appear in `required`.
// If you write `.optional()` on a field, zod-to-json-schema drops it from
// `required`, OpenAI rejects the schema with a 400, and Databricks' proxy
// masks the 400 as a bare 502 INTERNAL_ERROR — you get no clue what's wrong.
//
//   ❌  reason: z.string().optional()                 // breaks with strict:true
//   ✅  reason: z.string().nullable()                 // field required, value may be null
//   ✅  reason: z.string().nullable().describe('…')
//
// Other gotchas for new tools:
//   • Every `z.object({...})` field needs a `.describe('…')` — the model uses
//     it to decide when/how to call the tool. Missing descriptions = bad calls.
//   • Keep property names snake_case. OpenAI's tool calls sometimes normalize
//     casing and mixing conventions causes subtle argument-parsing bugs.
//   • Don't use `z.union([...])` at the top level of parameters — Responses
//     API strict mode requires a single object schema.
//   • `tool` here is the `loggedTool` wrapper from ./tools/logged-tool.ts: it
//     logs thrown errors via console.error (caught by lib/logger.ts) BEFORE
//     returning the SDK's recovery hint to the model. Don't import the raw
//     `tool` from '@openai/agents' directly — you'll silently lose the logs.
// ────────────────────────────────────────────────────────────────────────────
function makeTools(ctx: AgentContext) {
  // Every agent write is attributed to the signed-in (OBO) user acting as the
  // network pharmacy operations manager, and tagged with the tool name.
  const actor = (toolName: string): Actor => ({ email: ctx.userEmail, role: 'manager', tool: toolName });
  const span = <T>(name: string, inputs: Record<string, unknown>, fn: () => Promise<T>) =>
    mlflow.withSpan(fn, { name, spanType: mlflow.SpanType.TOOL, inputs });

  const findAtRisk = tool({
    name: 'find_at_risk_logs',
    description:
      'READ-ONLY (Lakebase). List wastage logs that are claimable under the supplier refund policy, have NO refund claim yet, are not rejected, and whose supplier filing deadline falls within the next N days (from the pinned demo date 2026-12-16). Returns {count, total_claimable_usd, logs[]} with clinic, drug, supplier, lot, filing_deadline, days_left, claimable amount and log status. Use for "which logs will miss a filing window", "credits at risk this week".',
    parameters: z.object({
      days_ahead: z.number().int().nullable().describe('Window in days from today. Default 7 (this week).'),
    }),
    execute: async ({ days_ahead }) => {
      const days = days_ahead ?? 7;
      return span('find_at_risk_logs', { days_ahead: days }, () => findAtRiskLogs(ctx.db, days));
    },
  });

  const draftClaims = tool({
    name: 'draft_refund_claims',
    description:
      'NO WRITE. Build the refund-claim batch for the at-risk logs (same filter as find_at_risk_logs): one claim per log, grouped by supplier, amount = claimable amount under the applicable policy, with policy id, supplier claims contact and a required-documents check (lot number present). Returns the draft summary to show the user BEFORE asking for approval.',
    parameters: z.object({
      days_ahead: z.number().int().nullable().describe('Same window used in find_at_risk_logs. Default 7.'),
    }),
    execute: async ({ days_ahead }) => {
      const days = days_ahead ?? 7;
      return span('draft_refund_claims', { days_ahead: days }, () => draftRefundClaims(ctx.db, days));
    },
  });

  const createAndSubmit = tool({
    name: 'create_and_submit_claims',
    description:
      'WRITE (Lakebase) — call ONLY after the user explicitly approved the draft (e.g. "yes", "go ahead", "submit them"). In one transaction it re-derives the at-risk logs with the same filter, creates one refund claim per log with status Submitted and submitted_date = today, groups them into one claim batch per supplier (batch ids CB-1376-NNNN), appends an audit entry to each claim and each source wastage log, and links the logs to their new claim. Returns {created_count, total_submitted_usd, batches[{supplier_id, batch_id, claim_ids, total_usd}], skipped}.',
    parameters: z.object({
      days_ahead: z.number().int().nullable().describe('Same window the user approved. Default 7.'),
    }),
    execute: async ({ days_ahead }) => {
      const days = days_ahead ?? 7;
      return span('create_and_submit_claims', { days_ahead: days }, () =>
        createAndSubmitClaims(ctx.db, days, actor('create_and_submit_claims')),
      );
    },
  });

  const sendEmail = tool({
    name: 'send_supplier_email',
    description:
      "Send the claim batch to the supplier's claims contact (mock email — recorded on every claim in the batch as an outgoing email + audit entry). Call once per batch_id returned by create_and_submit_claims. Returns a confirmation string.",
    parameters: z.object({
      batch_id: z.string().describe('Claim batch id, e.g. CB-1376-0001'),
    }),
    execute: async ({ batch_id }) =>
      span('send_supplier_email', { batch_id }, () => sendSupplierEmail(ctx.db, batch_id, actor('send_supplier_email'))),
  });

  const findTransfers = tool({
    name: 'find_transfer_candidates',
    description:
      'READ-ONLY (Lakebase). Recommended inter-clinic transfers for lots expiring within 90 days that the holding clinic will not use in time: priority_rank, drug, lot, from clinic → suggested destination clinic (highest demand), transfer units, value saved, days left, and transfer_id if a request already exists. Use before request_transfer.',
    parameters: z.object({
      only_open: z.boolean().nullable().describe('true = only candidates without a transfer request yet (default true).'),
    }),
    execute: async ({ only_open }) =>
      span('find_transfer_candidates', { only_open }, () => listTransferCandidates(ctx.db, { onlyOpen: only_open ?? true })),
  });

  const requestTransfer = tool({
    name: 'request_transfer',
    description:
      'WRITE (Lakebase) — call ONLY after the user asked for / approved the transfers. Creates transfer requests (status requested) from the recommended transfer candidates: either the top N open candidates by priority rank, or one specific lot. Units = the recommended transfer units; cold-chain flagged for infusion biologics (SOP PHM-121). Returns the created requests.',
    parameters: z.object({
      top_n: z.number().int().nullable().describe('Create requests for the top N open candidates by priority rank.'),
      lot_record_id: z.string().nullable().describe('Or: one specific candidate lot_record_id.'),
    }),
    execute: async ({ top_n, lot_record_id }) =>
      span('request_transfer', { top_n, lot_record_id }, async () => {
        const open = await listTransferCandidates(ctx.db, { onlyOpen: true });
        const picked = lot_record_id
          ? open.filter((c) => c.lot_record_id === lot_record_id)
          : open.slice(0, Math.max(1, Math.min(top_n ?? 3, 10)));
        if (!picked.length) return { created: [], note: 'No open transfer candidates matched.' };
        const created = [];
        for (const c of picked) {
          created.push(
            await createTransfer(
              ctx.db,
              { lot_record_id: c.lot_record_id, to_clinic_id: c.to_clinic_id, quantity: c.transfer_units, cold_chain: c.drug_form === 'infusion' },
              actor('request_transfer'),
            ),
          );
        }
        return { created, total_value_usd: Math.round(created.reduce((s, t) => s + t.value_usd, 0) * 100) / 100 };
      }),
  });

  // Typed as Tool[] so heterogeneous tools + the optional data tool coexist.
  const tools: Tool[] = [findAtRisk, draftClaims, createAndSubmit, sendEmail, findTransfers, requestTransfer];
  // The data tool (`ask_data`) talks to the Genie Agent (gold tables + supplier
  // policy PDFs). Skip registration when no space is configured.
  if (ctx.genieSpaceId) {
    tools.push(askDataTool(ctx, ctx.genieSpaceId));
  }
  return tools;
}

export async function configureAgentsSdk(ctx: AgentContext): Promise<void> {
  // Build a fresh auth header each configure; OpenAI SDK holds the key at
  // client construction time, so we reconfigure per request to pick up a
  // fresh bearer. (setDefaultOpenAIClient is idempotent.)
  const headers = await authHeaders(ctx.req);
  const bearer = headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  // NOTE: we used to wrap with mlflow-openai's `tracedOpenAI()`, but its
  // wrapper `await`s the response to snapshot outputs — which breaks
  // streaming responses. Skip it; we still get agent-level spans via the
  // root `wasteops.turn` and per-tool `withSpan` wrappers.
  //
  // Use a custom fetch that forces a fresh TCP connection per call and
  // disables keep-alive. Without this, after a long-running tool call
  // (ask_data takes 20-90s), the second Responses API call reuses a
  // stale socket that the Databricks gateway has half-closed, which
  // surfaces as a bare 502 (no headers/body) ~3s into the call. Also bump
  // maxRetries since 502s are transient gateway failures.
  // ──────────────────────────────────────────────────────────────────
  // 64-char input[*].id workaround for Databricks' Responses API
  // ──────────────────────────────────────────────────────────────────
  //
  // Problem:
  //   On the synthesis turn (after a tool output is fed back), the agent
  //   run fails with `502 status code (no body)` after ~3s. The failure
  //   is deterministic, not transient — retries don't help.
  //
  // Root cause:
  //   The @openai/agents SDK assigns long IDs (e.g. `fc_013bda62…` ~190
  //   chars) to `reasoning` and `function_call` items in the conversation
  //   history. On round 2, the SDK echoes those items back in `input[]`.
  //   Databricks' Responses API enforces a 64-char max on `input[*].id`
  //   and returns `400 Invalid 'input[N].id': string too long`. The
  //   streaming gateway then masks that 400 as a bare 502. (Reproduced
  //   by flipping `stream: true` → `stream: false` in `scripts/repro-502.ts`:
  //   the 502 becomes a clean 400 with the real message.)
  //
  // Fix:
  //   Intercept outgoing request bodies and delete any `input[i].id`
  //   longer than 64 chars. Databricks treats missing ids as freshly
  //   generated, so this is safe — the conversation continuity is
  //   carried by `call_id` (short) for function calls, not `id`.
  //
  // Remove this wrapper once Databricks lifts the 64-char limit.
  // ──────────────────────────────────────────────────────────────────
  const client = new OpenAI({
    apiKey: bearer,
    baseURL: `${ctx.databricksHost}/serving-endpoints`,
    maxRetries: 4,
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set('Connection', 'close');
      let body = init?.body;
      if (typeof body === 'string' && body.startsWith('{')) {
        try {
          const parsed = JSON.parse(body) as {
            input?: Array<Record<string, unknown>>;
            messages?: Array<Record<string, unknown>>;
          };
          // Responses-API: strip long opaque ids the SDK echoes back.
          if (Array.isArray(parsed.input)) {
            for (const item of parsed.input) {
              const id = item.id;
              if (typeof id === 'string' && id.length > 64) {
                delete item.id;
              }
            }
          }
          // Chat-completions: Anthropic-via-Bedrock rejects unknown keys
          // on assistant message content parts. The SDK adds
          // `annotations: []` to text parts when replaying assistant
          // history (turn 2+ of an agent loop). Strip them.
          //   400: "messages.N.content.0.text.annotations: Extra inputs are not permitted"
          if (Array.isArray(parsed.messages)) {
            for (const m of parsed.messages) {
              const content = (m as { content?: unknown }).content;
              if (Array.isArray(content)) {
                for (const part of content as Array<Record<string, unknown>>) {
                  if (part && typeof part === 'object') {
                    delete part.annotations;
                  }
                }
              }
            }
          }
          body = JSON.stringify(parsed);
        } catch {
          /* not JSON — pass through */
        }
      }
      // Always log the URL + status so failures show up in server logs.
      // The OpenAI SDK rethrows non-2xx as `APIError(... no body)` because
      // it consumes the body for retry decisions before we see it. Tee a
      // clone of the body on error so we can log Databricks' actual reason.
      const url =
        typeof input === 'string'
          ? input
          : (input as URL | Request).toString?.() ?? String(input);
      // Log every outgoing request — URL + payload preview. Without this
      // a "200 OK but empty stream" looks indistinguishable from "we never
      // called the model at all" in the logs. DEBUG-level (silent by
      // default) — set LOG_LEVEL=debug to see per-request payloads.
      console.debug(
        `[openai-shim] → ${url}\n  request_body: ${typeof body === 'string' ? body.slice(0, 2000) : '(non-string)'}`,
      );
      const tShim = Date.now();
      let resp: Response;
      try {
        resp = await fetch(input as Parameters<typeof fetch>[0], { ...init, headers, body, keepalive: false });
        // The serving gateway can reject the viewer's OBO token ("403 Invalid
        // Token" when it lacks the `ai-gateway` scope, or the session predates
        // a scope change). Fail closed: never retry as the app service
        // principal (see authedFetch in lib/auth.ts). The !resp.ok branch
        // below records the error for the chat UI.
        if ((resp.status === 401 || resp.status === 403) && ctx.req.headers['x-forwarded-access-token']) {
          warnOboRejected('[openai-shim]', resp.status, url);
        }
      } catch (e) {
        console.error('[openai-shim] fetch threw', { url, error: e });
        throw e;
      }
      console.debug(
        `[openai-shim] ← ${resp.status} ${resp.statusText} from ${url} in ${Date.now() - tShim}ms (content-type: ${resp.headers.get('content-type') ?? '?'})`,
      );
      if (!resp.ok) {
        try {
          const text = await resp.clone().text();
          let code: string | undefined;
          let message: string | undefined;
          try {
            const parsed = JSON.parse(text) as { error_code?: string; message?: string };
            code = parsed.error_code;
            message = parsed.message;
          } catch {
            /* body wasn't JSON — keep raw text */
          }
          if (ctx.modelError) {
            ctx.modelError.current = {
              status: resp.status,
              url,
              bodyText: text,
              code,
              message,
            };
          }
          console.error(
            `[openai-shim] ${resp.status} from ${url}\n  request_body: ${typeof body === 'string' ? body.slice(0, 4000) : '(non-string)'}\n  response_body: ${text.slice(0, 4000)}`,
          );
        } catch (e) {
          console.error('[openai-shim] failed to clone error response', e);
        }
      }
      return withNumericTokenDetails(resp);
    },
  });
  setDefaultOpenAIClient(client);
  // Use the Responses API (the SDK's default — we leave setOpenAIAPI alone).
  // This template ships with `databricks-gpt-5-4` as the baseline agent model
  // because it supports both the Responses API passthrough AND the SDK-native
  // `response.reasoning_summary_text.*` event stream (which the UI subscribes to
  // for the live "thinking" panel). A newer GPT endpoint with `/responses`
  // enabled works too — the requirement is the Responses API, not this version.
  //
  // Why not Claude (Sonnet 4.6 etc)? Databricks gates the Responses API
  // route per-model: Anthropic models on FMAPI return 400 BAD_REQUEST on
  // `/serving-endpoints/responses`. They DO work on `chat-completions`, but
  // the OpenAI Agents SDK doesn't surface Anthropic's thinking blocks as
  // typed events on that route, so the live reasoning UI goes silent.
  // Wiring it up (fetch-shim injection of extra_body.thinking + parse the
  // chunk stream → emit synthetic reasoning_summary_text events) is doable
  // but ~60-100 lines we haven't written. For now: GPT-5-4 only.
  setTracingDisabled(true); // disable OpenAI's tracing backend; we use MLflow
}

export function buildAgent(ctx: AgentContext): Agent {
  return new Agent({
    name: 'HorizonWasteOps',
    model: ctx.model,
    modelSettings: {
      // Enable reasoning summaries so the UI can show live "thinking"
      // (response.reasoning_summary_text.delta events). `effort: 'low'`
      // keeps time-to-first-token snappy for the demo; bump to 'medium'
      // or 'high' if the model needs more deliberation.
      reasoning: { effort: 'low', summary: 'auto' },
      // `store: false` disables the Responses API's server-side
      // conversation state. Databricks' gateway doesn't fully support the
      // state backend; leaving this on causes the second round-trip (after
      // the tool output) to hit a bare 502. Stateless runs work fine.
      store: false,
    },
    instructions: `
You are the pharmacy operations assistant for Maya Patel, Pharmacy Operations
Manager at Horizon Community Oncology Network (12 community oncology clinics,
each with an in-clinic pharmacy). Today is 2026-12-16 (pinned demo date). You
help her stop losing money on wasted oncology drugs: expiring inventory,
wastage logs, and supplier refund (credit) claims. Be decisive and concise;
always lead with the dollar figure.

════════════════════════════════════════════════════════════
TOOLS
════════════════════════════════════════════════════════════
- ask_data — the Horizon Genie agent: SQL over the gold tables (wastage,
  refund claims, inventory expiry, transfer candidates, supplier performance)
  AND the supplier returns & credit policy PDFs + Horizon SOPs. Use it for
  any "how much / which / why" question and ALWAYS for "why are claims being
  denied" (it reads the Vantage Returns & Credit Policy rev. 4). Keep its
  citations (document names) in your answer.
- find_at_risk_logs (read) — claimable logs with no claim whose filing
  deadline is within N days (default 7).
- draft_refund_claims (no write) — the claim batch grouped by supplier.
- create_and_submit_claims (WRITE) — creates + submits the claims.
- send_supplier_email (mock write) — sends each batch to the supplier.
- find_transfer_candidates (read) / request_transfer (WRITE) — inter-clinic
  transfers of near-expiry surplus stock.

════════════════════════════════════════════════════════════
MODE A — INVESTIGATION (questions)
════════════════════════════════════════════════════════════
Answer with ONE ask_data call (a follow-up only if the first answer is
missing something essential). For "why are Vantage claims denied": combine
the data (denials since 2026-09-01, top reason "Filed outside return
window", Riverside + Lakeview logging ~23 days after expiry) with the policy
(rev. 4 effective 2026-09-01: claims within 30 days of expiration, was 90;
partial-vial waste no longer creditable). Cite the document by name.
For "which near-expiry drugs should we transfer first" you may use
find_transfer_candidates directly (faster) and quote rank, drug, lot,
from → to clinic, $ and days left.

════════════════════════════════════════════════════════════
MODE B — ACTION (3 phases, mandatory approval stop)
════════════════════════════════════════════════════════════
Phase 1 — DISCOVER: "which logs will miss a filing window this week" →
  find_at_risk_logs (days_ahead 7). Reply with the count and total $ at
  risk, a compact table (log id, clinic, drug, supplier, lot, filing
  deadline, days left, $), and note how many are Vantage. Use the words
  "filing deadline" and "at risk".
Phase 2 — DRAFT + STOP: "draft the claims" → draft_refund_claims. Show the
  batch grouped by supplier (claims, $ per supplier, policy id, claims
  contact) and flag any log missing a lot number. Then STOP and end your
  message with exactly: "Shall I create and submit these N claims?"
  (N = claim count). Do NOT call any write tool in this turn.
Phase 3 — EXECUTE: only after an explicit yes → create_and_submit_claims
  with the same days_ahead, then send_supplier_email once per batch_id.
  Confirm: N claims submitted, $ total, batch ids per supplier, emails
  sent, and that the Refund Claims tracker + Home "claims at risk" KPI are
  updated (claims at risk now 0). Use the word "submitted".

Transfers: "transfer the top 3 near-expiry lots to clinics with demand" is
an explicit instruction → request_transfer(top_n 3) and report each move
(drug, lot, from → to, units, $) and the total value saved. If the request
is vague, show find_transfer_candidates first and ask before writing.

Never invent ids or numbers — only quote tool outputs. Format money as
$12,345. Never call a WRITE tool without an explicit user go-ahead in the
current or immediately preceding user message.

════════════════════════════════════════════════════════════
TONE
════════════════════════════════════════════════════════════
Maya is busy. Lead with the answer, no preamble. Close with ONE concrete
next step only when it helps (e.g. "Want me to draft the claims?").
`.trim(),
    tools: makeTools(ctx),
  });
}

export { run };
