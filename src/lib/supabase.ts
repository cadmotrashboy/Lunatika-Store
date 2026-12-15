import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
)?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;

const rawBackendUrl = (
  (import.meta.env.VITE_BACKEND_URL as string | undefined) ||
  'http://184.174.34.144:8001'
).replace(/\/$/, '');

// Usa o proxy /vps (Vercel em produção e Vite proxy em localhost) para evitar Mixed Content e CORS
export const BACKEND_URL =
  typeof window !== 'undefined' && rawBackendUrl.startsWith('http://184.174.34.144')
    ? '/vps'
    : typeof window !== 'undefined' &&
        window.location.protocol === 'https:' &&
        rawBackendUrl.startsWith('http://')
      ? '/vps'
      : rawBackendUrl;

export const ADMIN_EMAILS = (
  (import.meta.env.VITE_ADMIN_EMAILS as string | undefined) ||
  'marketing@lunatika.com,marketing@lunatika.com.br'
)
  .split(',')
  .map((item) => item.trim().toLowerCase())
  .filter(Boolean);

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export async function checkIsAdminUser(email?: string | null): Promise<boolean> {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (isAdminEmail(normalized)) return true;
  if (!supabase) return false;

  try {
    const { data, error } = await supabase
      .from('admins_lunatika')
      .select('email')
      .ilike('email', normalized)
      .maybeSingle();
    if (error) return false;
    return Boolean(data?.email);
  } catch {
    return false;
  }
}
