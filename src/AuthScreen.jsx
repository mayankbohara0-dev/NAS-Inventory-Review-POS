import { useState } from 'react';
import { sendPasswordReset, signIn, signUp, supabaseConfigured, updatePassword } from './supabase';
import brand from '/brand/next-action-studio-icon-dark.svg';
import './auth.css';

export default function AuthScreen({ onBack, onAuthenticated, onRecoveryComplete, onTrySample, recovery = false }) {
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
      if (recovery) {
        user = await updatePassword(password);
        onRecoveryComplete(user);
        return;
      } else if (mode === 'reset') {
        await sendPasswordReset(email);
        setMessage('If an account matches that email, a password reset link will be sent.');
        return;
      } else if (mode === 'signup') {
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
      setMessage('We could not complete that request. Check your details and try again.');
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
        <h1>{recovery ? 'Choose a new password.' : mode === 'signup' ? 'Set up your workspace.' : mode === 'reset' ? 'Reset your password.' : 'Welcome back.'}</h1>
        <p>{recovery ? 'Use a new password to finish recovering your account.' : mode === 'signup' ? 'Create an account to keep your inventory records and review decisions in sync.' : mode === 'reset' ? 'Enter your account email. If it matches an account, we’ll send a reset link.' : 'Sign in to continue your inventory review.'}</p>
        <form className="auth-form" onSubmit={submit}>
          {!recovery && mode === 'signup' && <label>Your name<input value={name} onChange={event => setName(event.target.value)} autoComplete="name" maxLength="120" required /></label>}
          {!recovery && <label>Work email<input value={email} onChange={event => setEmail(event.target.value)} type="email" autoComplete="email" maxLength="254" required /></label>}
          {mode !== 'reset' && <label>{recovery ? 'New password' : 'Password'}<input value={password} onChange={event => setPassword(event.target.value)} type="password" autoComplete={recovery || mode === 'signup' ? 'new-password' : 'current-password'} minLength="10" required /></label>}
          {!recovery && mode === 'signup' && <label className="auth-consent"><input type="checkbox" required /> <span>I agree that my name, email and password are used to create or verify my account and provide workspace access. <a href="#/privacy" target="_blank" rel="noreferrer">Privacy Policy</a> · <a href="#/terms" target="_blank" rel="noreferrer">Terms</a>.</span></label>}
          {message && <p className="auth-error" role="status">{message}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Connecting…' : recovery ? 'Update password' : mode === 'signup' ? 'Create workspace' : mode === 'reset' ? 'Send reset link' : 'Sign in'} <span>→</span></button>
        </form>
        {!recovery && mode === 'signin' && <p className="auth-switch"><button type="button" onClick={() => { setMode('reset'); setMessage(''); }}>Forgot password?</button></p>}
        {!recovery && mode !== 'reset' && <p className="auth-switch">{mode === 'signup' ? 'Already have an account?' : 'New to Inventory Review?'} <button type="button" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setMessage(''); }}>{mode === 'signup' ? 'Sign in' : 'Create an account'}</button></p>}
        {!recovery && mode === 'reset' && <p className="auth-switch"><button type="button" onClick={() => { setMode('signin'); setMessage(''); }}>Back to sign in</button></p>}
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
