/**
 * Fetch wrappers for the Horizon pharmacy API (server/routes/pharmacy.ts).
 * Every request carries the header role (`x-demo-role`); `useApi` refetches
 * whenever `dataMutated` fires (agent turn finished, a form/approval wrote).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { okOrThrow } from '@/lib/api';
import { dataMutated } from '@/lib/events';
import { getCurrentRole } from '@/lib/role';

function headers(json = false): HeadersInit {
  return { 'x-demo-role': getCurrentRole(), ...(json ? { 'content-type': 'application/json' } : {}) };
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await okOrThrow(await fetch(path, { headers: headers() }), path);
  return res.json() as Promise<T>;
}

export async function apiSend<T>(method: 'POST' | 'PATCH', path: string, body: unknown): Promise<T> {
  const res = await okOrThrow(
    await fetch(path, { method, headers: headers(true), body: JSON.stringify(body ?? {}) }),
    path,
  );
  const out = (await res.json()) as T;
  // Writes from the UI ripple to every subscribed surface, like agent writes.
  dataMutated.emit();
  return out;
}

/** Build a query string, dropping empty values. */
export function qs(params: Record<string, string | number | undefined | null | false>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** GET + refetch on dataMutated. Keeps the previous data while reloading. */
export function useApi<T>(path: string | null): {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
} {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const pathRef = useRef(path);
  pathRef.current = path;

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    apiGet<T>(path)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [path, nonce]);

  useEffect(() => dataMutated.subscribe(() => setNonce((n) => n + 1)), []);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, loading, reload };
}
