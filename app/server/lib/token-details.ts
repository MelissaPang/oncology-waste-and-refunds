/**
 * Keep only numeric entries in the model's `*_tokens_details` usage maps.
 *
 * Since 2026-11 the Databricks serving gateway nests an object inside
 * `usage.input_tokens_details`:
 *   {"cache_write_tokens": 0, "cache_write_tokens_details": {"ttl_12h_tokens": 0, …}, "cached_tokens": 0}
 * @openai/agents before 0.21 validates those maps as `Record<string, number>`,
 * so every agent turn failed with a zod `invalid_union` on
 * `response.usage.inputTokensDetails`. Dropping the nested entries loses
 * nothing the app uses. Remove this once @openai/agents is >= 0.21.
 */

function dropNonNumericDetails(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (key.endsWith('_tokens_details') && child && typeof child === 'object' && !Array.isArray(child)) {
      const details = child as Record<string, unknown>;
      for (const [k, v] of Object.entries(details)) if (typeof v !== 'number') delete details[k];
    } else {
      dropNonNumericDetails(child);
    }
  }
}

function fixJson(text: string): string {
  if (!text.includes('_tokens_details')) return text;
  try {
    const parsed: unknown = JSON.parse(text);
    dropNonNumericDetails(parsed);
    return JSON.stringify(parsed);
  } catch {
    return text;
  }
}

/** Wrap a model response (JSON or SSE) so its usage maps hold numbers only. */
export async function withNumericTokenDetails(resp: Response): Promise<Response> {
  const type = resp.headers.get('content-type') ?? '';
  if (!resp.ok || !resp.body) return resp;
  const headers = new Headers(resp.headers);
  headers.delete('content-length');
  const init = { status: resp.status, statusText: resp.statusText, headers };

  if (type.includes('text/event-stream')) {
    let pending = '';
    const fixLine = (line: string) => (line.startsWith('data:') ? `data: ${fixJson(line.slice(5).trimStart())}` : line);
    const body = resp.body
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(
        new TransformStream<string, string>({
          transform(chunk, out) {
            pending += chunk;
            const lines = pending.split('\n');
            pending = lines.pop() ?? '';
            for (const line of lines) out.enqueue(`${fixLine(line)}\n`);
          },
          flush(out) {
            if (pending) out.enqueue(fixLine(pending));
          },
        }),
      )
      .pipeThrough(new TextEncoderStream());
    return new Response(body, init);
  }
  if (type.includes('json')) return new Response(fixJson(await resp.text()), init);
  return resp;
}
