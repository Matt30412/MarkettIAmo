import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

const looksLikePlaceholder =
  !supabaseUrl ||
  !supabaseAnonKey ||
  supabaseUrl.includes('your-project-ref') ||
  supabaseAnonKey.includes('your-supabase-anon-key');

export const isSupabaseConfigured = !looksLikePlaceholder;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Genera una nuova chiave API partner nel browser (`smk_live_` + 32 byte random hex)
 * e restituisce prefisso visibile + chiave grezza (da mostrare una sola volta).
 */
export function generatePartnerApiKey(): { rawKey: string; prefisso: string } {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const tokenHex = bytesToHex(bytes);
  const rawKey = `smk_live_${tokenHex}`;
  const prefisso = `smk_live_${tokenHex.slice(0, 8)}`;
  return { rawKey, prefisso };
}

/**
 * Calcola l'hash SHA-256 esadecimale (64 caratteri minuscoli) tramite Web Crypto API.
 * Solo l'hash viene inviato al database tramite `registra_chiave_api_partner`.
 */
export async function sha256Hex(rawKey: string): Promise<string> {
  const data = new TextEncoder().encode(rawKey);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Ottiene un URL firmato a breve scadenza (300 s) dallo Storage privato `volantini`.
 */
export async function getFlyerPageSignedUrl(percorsoImmagine: string): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.storage
    .from('volantini')
    .createSignedUrl(percorsoImmagine, 300);
  if (error) {
    throw error;
  }
  return data.signedUrl;
}
