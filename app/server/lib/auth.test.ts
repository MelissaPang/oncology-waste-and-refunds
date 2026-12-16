import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';

// Without a forwarded token, auth resolves the app's own credentials via the AppKit client.
vi.mock('@databricks/appkit', () => ({
  getExecutionContext: () => ({
    client: { config: { authenticate: (h: Headers) => Promise.resolve(h.set('Authorization', 'Bearer SP')) } },
  }),
}));

const { authedFetch } = await import('./auth.js');

const reqWithUserToken = () => ({ headers: { 'x-forwarded-access-token': 'USER' } }) as unknown as Request;
const reqWithoutUserToken = () => ({ headers: {} }) as unknown as Request;
const authOf = (call: unknown[]) => new Headers((call[1] as RequestInit).headers).get('Authorization');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('authedFetch: the viewer token, never a silent switch to the app SP', () => {
  it('uses the viewer token when it is accepted', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const resp = await authedFetch(reqWithUserToken(), 'https://h/api', { headers: { 'Content-Type': 'application/json' } });
    expect(resp.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(authOf(fetchMock.mock.calls[0])).toBe('Bearer USER');
    expect(new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers).get('Content-Type')).toBe('application/json');
  });

  it.each([401, 403])('fails closed on a %i: returns it without retrying as the SP', async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('Invalid Token', { status }));
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const req = reqWithUserToken();
    const resp = await authedFetch(req, 'https://h/a');
    expect(resp.status).toBe(status);
    expect(await resp.text()).toBe('Invalid Token');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    // A later call in the same request still goes out as the viewer.
    await authedFetch(req, 'https://h/b');
    expect(fetchMock.mock.calls.map(authOf)).toEqual(['Bearer USER', 'Bearer USER']);
  });

  it('uses the app credentials only when no viewer token is forwarded', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await authedFetch(reqWithoutUserToken(), 'https://h/a');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(authOf(fetchMock.mock.calls[0])).toBe('Bearer SP');
  });

  it('does not retry non-auth failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('boom', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await authedFetch(reqWithUserToken(), 'https://h/a')).status).toBe(500);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
