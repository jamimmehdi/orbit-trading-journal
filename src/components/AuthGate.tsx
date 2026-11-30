import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { Logo } from './Logo';
import { Loader } from './Loader';

/** Cloud mode: show a sign-in screen until the user has a session. Demo mode: pass straight through. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) return <>{children}</>;
  if (!ready) return <div className="center-screen"><Loader label="Checking your sign-in" /></div>;
  if (session) return <>{children}</>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const res = mode === 'in'
      ? await supabase!.auth.signInWithPassword({ email, password })
      : await supabase!.auth.signUp({ email, password });
    if (res.error) setMsg(res.error.message);
    else if (mode === 'up' && !res.data.session) setMsg('Check your email to confirm your account, then sign in.');
    // on success keep the loader up: the app takes over and shows its own loading screen without a flash of the form
    if (res.error || (mode === 'up' && !res.data.session)) setBusy(false);
  };

  // while signing in, swap the form for the animated loader (email and password are kept, so an error brings the form back as it was)
  if (busy) return <div className="center-screen"><Loader label={mode === 'in' ? 'Signing you in' : 'Creating your account'} /></div>;

  return (
    <div className="center-screen">
      <form className="g auth-card" onSubmit={submit}>
        <div className="row" style={{ gap: 12 }}><Logo size={44} /><div className="disp" style={{ fontSize: 26, fontWeight: 700 }}>Orbit</div></div>
        <div className="lbl">Your trading journal. {mode === 'in' ? 'Sign in to continue.' : 'Create your account.'}</div>
        <div className="fld"><label className="lbl" htmlFor="em">Email</label><input id="em" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></div>
        <div className="fld"><label className="lbl" htmlFor="pw">Password</label><input id="pw" type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} /></div>
        {msg && <div className="lbl" role="alert" style={{ color: '#fda4af' }}>{msg}</div>}
        <button className="btn pri" type="submit" disabled={busy} style={{ justifyContent: 'center' }}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
        <button className="btn" type="button" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null); }} style={{ justifyContent: 'center' }}>
          {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
        </button>
        <div className="lbl" style={{ fontSize: 11 }}>This is your journal login only. It is not your broker login and never touches your trading account.</div>
      </form>
    </div>
  );
}
