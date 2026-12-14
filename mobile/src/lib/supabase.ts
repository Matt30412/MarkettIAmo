import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

/** True quando URL e chiave anonima pubblica di Supabase sono configurate nell'ambiente Expo. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

let sessioneInCorso: Promise<string> | null = null;

/**
 * Garantisce che l'utente abbia una sessione Supabase (anonima se non già autenticata),
 * necessaria per invocare `segnala_errore` e salvare `accettazioni_disclaimer`.
 */
export async function assicuraSessioneAnonima(): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase non è configurato.');
  }
  if (sessioneInCorso) {
    return sessioneInCorso;
  }

  sessioneInCorso = (async () => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session?.user?.id) {
      return sessionData.session.user.id;
    }

    const { data: anonData, error: anonError } = await supabase.auth.signInAnonymously();
    if (anonError) throw anonError;
    if (!anonData.user?.id) {
      throw new Error('Accesso anonimo non riuscito.');
    }
    return anonData.user.id;
  })();

  try {
    return await sessioneInCorso;
  } finally {
    sessioneInCorso = null;
  }
}
