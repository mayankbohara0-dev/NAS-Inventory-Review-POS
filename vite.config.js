import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (mode === 'production') {
    const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
    let jwtRole = '';
    try {
      jwtRole = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8')).role ?? '';
    } catch { /* publishable keys are opaque strings, not JWTs */ }
    const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']
      .filter(name => !env[name]?.trim() || /^(your-|replace-)/i.test(env[name].trim()));
    if (missing.length) {
      throw new Error(`Production build requires valid public Supabase settings: ${missing.join(', ')}. Do not put secret/service-role/JWT-signing keys in VITE_* variables.`);
    }
    let validUrl = false;
    try { validUrl = new URL(env.VITE_SUPABASE_URL).protocol === 'https:'; } catch { /* invalid URL */ }
    if (!validUrl) throw new Error('VITE_SUPABASE_URL must be a valid HTTPS URL.');
    if (key.startsWith('sb_secret_') || jwtRole === 'service_role' || (!key.startsWith('sb_publishable_') && jwtRole !== 'anon')) {
      throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable/anon key, never a secret or service-role key.');
    }
  }
  return {
    plugins: [react()],
  };
});
