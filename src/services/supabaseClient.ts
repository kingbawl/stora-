/**
 * Frontend proxy client for server-side Supabase integration.
 * Zero Supabase keys, project IDs, or URLs are ever imported or bundled in the browser.
 * All Supabase requests go strictly through /api/* on the Express server.
 */

export async function fetchSupabaseStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/supabase/status');
    if (!res.ok) return false;
    const data = (await res.json()) as {configured?: boolean};
    return Boolean(data.configured);
  } catch {
    return false;
  }
}

export async function logServerAuthEvent(params: {
  action: 'signup' | 'login' | 'logout' | 'profile_update' | 'plan_upgrade';
  userId: string;
  email?: string;
  fullName?: string;
  planId?: string;
}): Promise<void> {
  try {
    await fetch('/api/auth/track', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking audit hook
  }
}

export async function signOutSupabase(): Promise<void> {
  try {
    await fetch('/api/supabase/auth/signout', {method: 'POST'});
  } catch {
    // Non-blocking fallback
  }
}
