import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { StaffRole } from '@kotiohjaus/shared';
import { registerForPush, unregisterPush } from './notifications';
import { outbox, startOutboxSync } from './outbox';
import { supabase } from './supabase';

export interface Staff {
  userId: string;
  orgId: string;
  teamId: string | null;
  role: StaffRole;
  fullName: string;
}

export type SessionStatus =
  /** Reading the stored session. */
  | 'loading'
  | 'signedOut'
  /** Signed in, but there is no active staff row: no access to anything. */
  | 'noAccess'
  | 'ready';

interface SessionValue {
  status: SessionStatus;
  session: Session | null;
  staff: Staff | null;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue>({
  status: 'loading',
  session: null,
  staff: null,
  signOut: async () => {},
});

async function loadStaff(userId: string): Promise<Staff | null> {
  // RLS: a user can always read their own staff row, and nothing else of the table.
  const { data } = await supabase
    .from('staff')
    .select('user_id, org_id, team_id, role, full_name, is_active')
    .eq('user_id', userId)
    .maybeSingle();
  if (!data || !data.is_active) return null;
  return {
    userId: data.user_id,
    orgId: data.org_id,
    teamId: data.team_id,
    role: data.role,
    fullName: data.full_name,
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState<Staff | null>(null);
  const [status, setStatus] = useState<SessionStatus>('loading');

  useEffect(() => {
    let active = true;

    const apply = async (next: Session | null) => {
      if (!active) return;
      setSession(next);
      if (!next) {
        setStaff(null);
        setStatus('signedOut');
        return;
      }
      const row = await loadStaff(next.user.id);
      if (!active) return;
      setStaff(row);
      setStatus(row ? 'ready' : 'noAccess');
    };

    void supabase.auth.getSession().then(({ data }) => apply(data.session));

    const { data: subscription } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'TOKEN_REFRESHED') {
        setSession(next);
        return;
      }
      // Never call Supabase from inside this callback: defer to the next tick.
      setTimeout(() => void apply(next), 0);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  // Once an employee is signed in: register for push and start sending queued entries.
  const employeeId = status === 'ready' && staff?.role === 'employee' ? staff.userId : null;
  useEffect(() => {
    if (!employeeId) return;
    void registerForPush();
    return startOutboxSync();
  }, [employeeId]);

  const signOut = useCallback(async () => {
    await unregisterPush();
    // Queued entries and drafts belong to this user; they must not survive a sign-out.
    await outbox.clear();
    await supabase.auth.signOut();
  }, []);

  const value = useMemo(
    () => ({ status, session, staff, signOut }),
    [status, session, staff, signOut],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  return useContext(SessionContext);
}
