/**
 * Demo clock + identity helpers.
 *
 * DEMO_TODAY pins "today" to the date the synthetic data was generated
 * (2026-12-16) so every "days left", "days open" and "filing window closes
 * in" number in the app matches the AI/BI dashboard and the Genie agent.
 */
export const DEMO_TODAY: string = (process.env.DEMO_TODAY || '2026-12-16').slice(0, 10);

/** ISO timestamp on the demo day, using the real wall-clock time of day so
 *  audit entries created during a demo still sort in the order they happened. */
export function demoNowIso(): string {
  const now = new Date();
  return `${DEMO_TODAY}T${now.toISOString().slice(11)}`;
}

/** Add whole days to a YYYY-MM-DD date string. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
  );
}

export const ROLES = ['pharmacist', 'manager', 'finance', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export function parseRole(v: unknown): Role {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v)
    ? (v as Role)
    : 'manager';
}

export const ROLE_LABEL: Record<Role, string> = {
  pharmacist: 'Pharmacist',
  manager: 'Pharmacy operations manager',
  finance: 'Finance (read-only)',
  admin: 'Admin',
};

/** Thrown by write helpers when the action isn't allowed (→ HTTP 400/403). */
export class ActionError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
