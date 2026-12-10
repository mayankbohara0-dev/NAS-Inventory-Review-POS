import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const supabase = url && key ? createClient(url, key) : null;
export const supabaseConfigured = Boolean(supabase);

export async function getCurrentUser() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error && error.name !== 'AuthSessionMissingError') throw error;
  return data.user;
}

export async function signUp({ name, email, password }) {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { name: name.trim() } },
  });
  if (error) throw error;
  return data;
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  return data.user;
}

export async function sendPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin,
  });
  if (error) throw error;
}

export async function updatePassword(password) {
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  return data.user;
}

export async function signOut() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error('Could not end the Supabase session. Try again.');
}

export async function loadCloudWorkspace(userId) {
  const { data, error } = await supabase.from('inventory_workspaces').select('id,payload').eq('owner', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function createCloudWorkspace(userId, payload) {
  const { data, error } = await supabase.from('inventory_workspaces').insert({ owner: userId, payload }).select('id,payload').single();
  if (error) throw error;
  return data;
}

export async function updateCloudWorkspace(recordId, payload) {
  const { error } = await supabase.from('inventory_workspaces').update({ payload }).eq('id', recordId);
  if (error) throw error;
}
