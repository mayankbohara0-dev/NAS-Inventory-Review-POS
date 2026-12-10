import { useState } from 'react';
import { signIn, signUp, supabaseConfigured } from './supabase';
import brand from '/brand/next-action-studio-icon-dark.svg';
import './auth.css';

export default function AuthScreen({ onBack, onAuthenticated, onTrySample }) {
  const [mode, setMode] = useState('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const submit = async event => {
    event.preventDefault();
    if (!supabaseConfigured) return;
    setBusy(true);
    setMessage('');
    try {
      let user;
      if (mode === 'signup') {
        const result = await signUp({ name, email, password });
        if (!result.session) {
          setMessage('Account created. Check your email for a confirmation link, then sign in.');
          return;
        }
        user = result.user;
      } else {
        user = await signIn(email, password);
      }
      onAuthenticated(user);
    } catch (error) {
      setMessage(error?.message ?? 'Could not connect to the workspace. Check your details and try again.');
    } finally {
      setBusy(false);
    }
  };

  return <main className="auth-page">
    <header className="auth-top"><button type="button" className="auth-brand" onClick={onBack}><img src={brand} alt="" /><span>next action<small>INVENTORY REVIEW</small></span></button><button type="button" className="auth-back" onClick={onBack}>← Back to product</button></header>
    <section className="auth-card">
      <div className="auth-mark"><img src={brand} alt="" /></div>
      {supabaseConfigured ? <>
        <span className="auth-kicker">SUPABASE WORKSPACE</span>
        <h1>{mode === 'signup' ? 'Set up your workspace.' : 'Welcome back.'}</h1>
        <p>{mode === 'signup' ? 'Create an account to keep your inventory records and review decisions in sync.' : 'Sign in to continue your inventory review.'}</p>
        <form className="auth-form" onSubmit={submit}>
          {mode === 'signup' && <label>Your name<input value={name} onChange={event => setName(event.target.value)} autoComplete="name" required /></label>}
          <label>Work email<input value={email} onChange={event => setEmail(event.target.value)} type="email" autoComplete="email" required /></label>
          <label>Password<input value={password} onChange={event => setPassword(event.target.value)} type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength="10" required /></label>
          <label className="auth-consent"><input type="checkbox" required /> <span>I agree that my name, email and password are used to create or verify my account and provide workspace access. <a href="#/privacy" target="_blank" rel="noreferrer">Privacy Policy</a> · <a href="#/terms" target="_blank" rel="noreferrer">Terms</a>.</span></label>
          {message && <p className="auth-error" role="alert">{message}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Connecting…' : mode === 'signup' ? 'Create workspace' : 'Sign in'} <span>→</span></button>
        </form>
        <p className="auth-switch">{mode === 'signup' ? 'Already have an account?' : 'New to Inventory Review?'} <button type="button" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setMessage(''); }}>{mode === 'signup' ? 'Sign in' : 'Create an account'}</button></p>
        <small className="auth-local-note">Your workspace is isolated by your Supabase account.</small>
      </> : <>
        <span className="auth-kicker">BACKEND SETUP NEEDED</span>
        <h1>Cloud workspaces aren’t connected yet.</h1>
        <p>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>, then apply the included Supabase migration.</p>
        <button type="button" className="auth-submit" onClick={onTrySample}>Continue with sample workspace <span>→</span></button>
        <small className="auth-local-note">Sample mode keeps records in this browser.</small>
      </>}
    </section>
    <footer className="auth-footer">A Next Action Studio product · <span>[Legal business name] · [Full business address]</span><nav><a href="#/privacy" target="_blank" rel="noreferrer">Privacy</a><a href="#/terms" target="_blank" rel="noreferrer">Terms</a><a href="#/refund" target="_blank" rel="noreferrer">Refunds</a><a href="#/contact" target="_blank" rel="noreferrer">Contact</a></nav></footer>
  </main>;
}
