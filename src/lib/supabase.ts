import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
)?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;

const DEFAULT_BACKEND_URL = 'https://api.lunatika.com.br';

const envBackendUrl = (import.meta.env.VITE_BACKEND_URL as string | undefined)?.trim() ?? '';

// Só aceita URL http(s) limpa ou caminho começando em "/". Um valor malformado (ex.: link markdown
// colado no painel da Vercel) viraria caminho relativo e as chamadas cairiam no próprio site.
const isValidBackendUrl = /^(https?:\/\/|\/)[^\s()[\]<>"'`]*$/.test(envBackendUrl);

if (envBackendUrl && !isValidBackendUrl) {
  console.warn(`VITE_BACKEND_URL inválida ignorada: ${envBackendUrl}`);
}

const rawBackendUrl = (isValidBackendUrl ? envBackendUrl : DEFAULT_BACKEND_URL).replace(/\/$/, '');

// Em página HTTPS o navegador bloqueia chamadas http:// (mixed content): usa o backend HTTPS padrão.
export const BACKEND_URL =
  typeof window !== 'undefined' &&
  window.location.protocol === 'https:' &&
  rawBackendUrl.startsWith('http://')
    ? DEFAULT_BACKEND_URL
    : rawBackendUrl;

export const ADMIN_EMAILS = (
  (import.meta.env.VITE_ADMIN_EMAILS as string | undefined) ||
  'marketing@lunatika.com.br'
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
