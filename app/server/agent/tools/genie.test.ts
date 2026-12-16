import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';

vi.mock('@databricks/appkit', () => ({
  getExecutionContext: () => ({
    client: { config: { authenticate: (h: Headers) => Promise.resolve(h.set('Authorization', 'Bearer SP')) } },
  }),
}));

const { callGenieAgent } = await import('./genie.js');

const ctx = () => ({
  req: { headers: { 'x-forwarded-access-token': 'USER' }, body: {} } as unknown as Request,
  databricksHost: 'https://h',
});
const authOf = (call: unknown[]) => new Headers((call[1] as RequestInit).headers).get('Authorization');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('callGenieAgent', () => {
  it('returns the timeout message when the 10-minute cap aborts the stream', async () => {
    // What AbortSignal.timeout() does to a response body that is still streaming.
    const body = new ReadableStream({
      pull(controller) {
        controller.error(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await callGenieAgent(ctx(), 'space-1', 'How many returns last week?');
    expect(res.answer).toBe('The Genie Agent timed out after 10 minutes. Try a narrower question.');
  });

  it('fails closed on a 403 for the viewer: one call, no retry as the SP', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"message":"Invalid Token"}', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await callGenieAgent(ctx(), 'space-1', 'How many returns last week?');
    expect(res.answer).toMatch(/^Genie Agent call failed: HTTP 403/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(authOf(fetchMock.mock.calls[0])).toBe('Bearer USER');
  });
});
