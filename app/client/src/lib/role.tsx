/**
 * Demo role switcher state (header). Not real auth — it scopes what the
 * screens show (pharmacist → one clinic) and which buttons are enabled, and
 * it is sent to the server as `x-demo-role` so every write is stamped with
 * the role in the audit trail (the server enforces read-only finance,
 * manager-only approvals, admin-only reference edits).
 */
import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';

export type Role = 'pharmacist' | 'manager' | 'finance' | 'admin';

export const ROLE_OPTIONS: Array<{ value: Role; label: string; hint: string }> = [
  { value: 'manager', label: 'Pharmacy Ops Manager', hint: 'All clinics · approvals · claims' },
  { value: 'pharmacist', label: 'Clinic Pharmacist', hint: 'One clinic · log waste · transfers' },
  { value: 'finance', label: 'Finance / Leadership', hint: 'Read-only analytics + claims' },
  { value: 'admin', label: 'Admin', hint: 'Reference data' },
];

type RoleState = {
  role: Role;
  clinicId: string;
  setRole: (r: Role) => void;
  setClinicId: (c: string) => void;
  /** Clinic scope for queries: the pharmacist's clinic, else undefined (all clinics). */
  scopeClinic: string | undefined;
  canWrite: boolean;
  canApprove: boolean;
};

/** Module-level mirror so plain fetch helpers can attach the header. */
let currentRole: Role = 'manager';
export function getCurrentRole(): Role {
  return currentRole;
}

const RoleContext = createContext<RoleState | null>(null);

function load<T extends string>(key: string, fallback: T): T {
  try {
    return (window.localStorage.getItem(key) as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<Role>(() => load<Role>('horizon.role', 'manager'));
  const [clinicId, setClinicState] = useState<string>(() => load('horizon.clinic', 'CL-02'));
  currentRole = role;
  useEffect(() => {
    try {
      window.localStorage.setItem('horizon.role', role);
      window.localStorage.setItem('horizon.clinic', clinicId);
    } catch {
      /* private mode */
    }
  }, [role, clinicId]);
  const value: RoleState = {
    role,
    clinicId,
    setRole: (r) => {
      currentRole = r;
      setRoleState(r);
    },
    setClinicId: setClinicState,
    scopeClinic: role === 'pharmacist' ? clinicId : undefined,
    canWrite: role !== 'finance',
    canApprove: role === 'manager',
  };
  return createElement(RoleContext.Provider, { value }, children);
}

export function useRole(): RoleState {
  const v = useContext(RoleContext);
  if (!v) throw new Error('useRole() outside <RoleProvider>');
  return v;
}
