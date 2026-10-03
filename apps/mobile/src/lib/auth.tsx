import type { MySession, SessionClinic } from '@pvs/shared';
import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { supabase } from './supabase';

interface AuthState {
  ready: boolean;
  session: Session | null;
  me: MySession | null;
  /** The chosen clinic. Kept in memory only: an Owner with 2+ clinics chooses after every sign-in (F16). */
  clinic: SessionClinic | null;
  choose: (clinicId: string) => void;
  reload: () => Promise<MySession | null>;
  signOut: () => Promise<void>;
  toast: string | null;
  setToast: (t: string | null) => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<MySession | null>(null);
  const [clinicId, setClinicId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_session');
    const next = error ? null : (data as MySession | null);
    setMe(next);
    if (next && next.clinics.length === 1) setClinicId(next.clinics[0]!.id);
    return next;
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session) await reload();
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'SIGNED_OUT') {
        setMe(null);
        setClinicId(null);
      }
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [reload]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setMe(null);
    setClinicId(null);
  }, []);

  const clinic = useMemo(() => me?.clinics.find((c) => c.id === clinicId) ?? null, [me, clinicId]);
  const value = useMemo<AuthState>(
    () => ({ ready, session, me, clinic, choose: setClinicId, reload, signOut, toast, setToast }),
    [ready, session, me, clinic, reload, signOut, toast],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
