import type { Application, Request, Response } from 'express';
import express from 'express';
import {
  claimAction,
  claimsSummary,
  clinicLots,
  createTransfer,
  createWastage,
  decideWastage,
  expiringSoon,
  getClaim,
  getWastage,
  homeSummary,
  listClaims,
  listTransferCandidates,
  listTransfers,
  listWastage,
  policyFor,
  referenceData,
  transferAction,
  transferDestinations,
  updateDrugUnitCost,
  updatePolicyWindow,
  wastageKpis,
  type Actor,
} from '../db/queries/index.js';
import { getCurrentUserEmail } from '../lib/user.js';
import { ActionError, parseRole } from '../lib/demo.js';
import type { AppDb } from '../db/index.js';

/**
 * Horizon pharmacy REST API — every operational screen reads/writes here.
 *
 * Role: the header role switcher sends `x-demo-role` (pharmacist | manager |
 * finance | admin) on every request. It is a demo affordance (no real auth
 * gating) but the write helpers still enforce it — finance is read-only,
 * approvals are manager-only, reference edits are admin-only — and every
 * write is stamped with the OBO user email + role in the audit trail.
 */

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}
function list(v: unknown): string[] | undefined {
  const s = str(v);
  return s ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined;
}
function actorOf(req: Request): Actor {
  return { email: getCurrentUserEmail(req), role: parseRole(req.header('x-demo-role')) };
}

/** Wrap a handler so ActionError → its HTTP status with `{error}`. */
function handle(fn: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      const out = await fn(req, res);
      if (!res.headersSent) res.json(out);
    } catch (e) {
      if (e instanceof ActionError) {
        res.status(e.status).json({ error: e.message });
        return;
      }
      throw e;
    }
  };
}

export function registerPharmacyRoutes(app: Application, deps: { db: AppDb }): void {
  const { db } = deps;
  const json = express.json({ limit: '256kb' });

  // ── Home ────────────────────────────────────────────────────────────────
  app.get('/api/summary', handle(async (req) => homeSummary(db, str(req.query.clinic))));

  // ── Reference data ──────────────────────────────────────────────────────
  app.get('/api/reference', handle(async () => referenceData(db)));
  app.patch(
    '/api/reference/drugs/:ndc',
    json,
    handle(async (req) => updateDrugUnitCost(db, String(req.params.ndc), Number(req.body?.unit_cost_usd), actorOf(req))),
  );
  app.patch(
    '/api/reference/policies/:id',
    json,
    handle(async (req) => updatePolicyWindow(db, String(req.params.id), Number(req.body?.filing_window_days), actorOf(req))),
  );

  // ── Expiring Soon ───────────────────────────────────────────────────────
  app.get(
    '/api/expiring',
    handle(async (req) =>
      expiringSoon(db, { clinics: list(req.query.clinic), ndcs: list(req.query.ndc), window: Number(req.query.window ?? 90) }),
    ),
  );

  // ── Transfers ───────────────────────────────────────────────────────────
  app.get(
    '/api/transfers',
    handle(async (req) => {
      const clinic = str(req.query.clinic);
      const [requests, candidates] = await Promise.all([
        listTransfers(db, { clinic, status: str(req.query.status) }),
        listTransferCandidates(db, { clinics: clinic ? [clinic] : undefined }),
      ]);
      return { requests, candidates };
    }),
  );
  app.get(
    '/api/transfers/destinations',
    handle(async (req) => {
      const ndc = str(req.query.ndc);
      if (!ndc) throw new ActionError('ndc is required');
      return transferDestinations(db, ndc, str(req.query.exclude));
    }),
  );
  app.post(
    '/api/transfers',
    json,
    handle(async (req) =>
      createTransfer(
        db,
        {
          lot_record_id: String(req.body?.lot_record_id ?? ''),
          to_clinic_id: String(req.body?.to_clinic_id ?? ''),
          quantity: Number(req.body?.quantity),
          cold_chain: Boolean(req.body?.cold_chain),
        },
        actorOf(req),
      ),
    ),
  );
  app.post(
    '/api/transfers/:id/action',
    json,
    handle(async (req) => {
      const action = String(req.body?.action);
      if (!['ship', 'receive', 'cancel'].includes(action)) throw new ActionError('action must be ship | receive | cancel');
      return transferAction(db, String(req.params.id), action as 'ship' | 'receive' | 'cancel', actorOf(req));
    }),
  );

  // ── Wastage logs ────────────────────────────────────────────────────────
  app.get(
    '/api/wastage',
    handle(async (req) =>
      listWastage(db, {
        queue: req.query.queue === 'review' ? 'review' : 'all',
        clinic: str(req.query.clinic),
        status: str(req.query.status),
        loggedBy: req.query.mine === '1' ? 'app' : undefined,
        limit: Number(req.query.limit) || undefined,
      }),
    ),
  );
  app.get('/api/wastage/kpis', handle(async (req) => wastageKpis(db, str(req.query.clinic))));
  app.get(
    '/api/wastage/policy-preview',
    handle(async (req) => {
      const ndc = str(req.query.ndc);
      if (!ndc) throw new ActionError('ndc is required');
      return policyFor(db, {
        ndc,
        reason: str(req.query.reason) ?? 'expired',
        expiration_date: str(req.query.expiration_date) ?? null,
      });
    }),
  );
  app.get(
    '/api/wastage/lots',
    handle(async (req) => {
      const clinic = str(req.query.clinic);
      const ndc = str(req.query.ndc);
      if (!clinic || !ndc) return [];
      return clinicLots(db, clinic, ndc);
    }),
  );
  app.get(
    '/api/wastage/:id',
    handle(async (req, res) => {
      const w = await getWastage(db, String(req.params.id));
      if (!w) res.status(404).json({ error: 'Wastage log not found' });
      return w;
    }),
  );
  app.post(
    '/api/wastage',
    json,
    handle(async (req) => {
      const b = req.body ?? {};
      return createWastage(
        db,
        {
          clinic_id: String(b.clinic_id ?? ''),
          ndc: String(b.ndc ?? ''),
          lot_number: str(b.lot_number) ?? null,
          expiration_date: str(b.expiration_date) ?? null,
          quantity: Number(b.quantity),
          unit_cost_usd: b.unit_cost_usd === null || b.unit_cost_usd === '' || b.unit_cost_usd === undefined ? null : Number(b.unit_cost_usd),
          reason: String(b.reason ?? ''),
          notes: str(b.notes) ?? null,
          photo_filename: str(b.photo_filename) ?? null,
        },
        actorOf(req),
      );
    }),
  );
  app.post(
    '/api/wastage/:id/decide',
    json,
    handle(async (req) => {
      const action = String(req.body?.action);
      if (!['approve', 'reject', 'approve_draft'].includes(action)) throw new ActionError('action must be approve | reject | approve_draft');
      return decideWastage(db, String(req.params.id), action as 'approve' | 'reject' | 'approve_draft', str(req.body?.reason) ?? null, actorOf(req));
    }),
  );

  // ── Refund claims ───────────────────────────────────────────────────────
  app.get(
    '/api/claims',
    handle(async (req) => listClaims(db, { supplier: str(req.query.supplier), clinic: str(req.query.clinic), status: str(req.query.status) })),
  );
  app.get(
    '/api/claims/summary',
    handle(async (req) => claimsSummary(db, { supplier: str(req.query.supplier), clinic: str(req.query.clinic) })),
  );
  app.get(
    '/api/claims/:id',
    handle(async (req, res) => {
      const c = await getClaim(db, String(req.params.id));
      if (!c) res.status(404).json({ error: 'Claim not found' });
      return c;
    }),
  );
  app.post(
    '/api/claims/:id/action',
    json,
    handle(async (req) => {
      const action = String(req.body?.action);
      if (!['submit', 'approve', 'deny', 'credit'].includes(action)) throw new ActionError('action must be submit | approve | deny | credit');
      return claimAction(
        db,
        String(req.params.id),
        action as 'submit' | 'approve' | 'deny' | 'credit',
        {
          reason: str(req.body?.reason) ?? null,
          credited_amount_usd: req.body?.credited_amount_usd === undefined || req.body?.credited_amount_usd === '' ? null : Number(req.body.credited_amount_usd),
          credited_date: str(req.body?.credited_date) ?? null,
        },
        actorOf(req),
      );
    }),
  );
}
