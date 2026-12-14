import { useState, type FormEvent } from 'react';
import { AlertCircle, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface LoginProps {
  externalError?: string | null;
  onEnterDemo: () => void;
}

export function Login({ externalError, onEnterDemo }: LoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(externalError ?? null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setError(null);
    setSubmitting(true);
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      const role = data.user?.app_metadata?.role;
      if (role !== 'admin') {
        await supabase.auth.signOut();
        setError(
          'Accesso negato: questo account non possiede il ruolo admin in app_metadata.role.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore imprevisto durante il login.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <div className="brand-mark brand-mark-lg">
            <ShieldCheck size={26} />
          </div>
          <h1>SuperMarkettiamo Admin</h1>
          <p>
            Revisione volantini AI, gestione segnalazioni utenti e onboarding Partner API
            (area Monte di Procida / Bacoli).
          </p>
        </div>

        {(error || externalError) && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span className="alert-text">{error ?? externalError}</span>
          </div>
        )}

        {!isSupabaseConfigured && (
          <div className="demo-callout">
            <div className="demo-callout-title">
              <Sparkles size={16} />
              <span>Supabase non configurato (.env assente)</span>
            </div>
            <p>
              Puoi esplorare e testare tutte le code di revisione, segnalazioni e gestione
              partner in locale tramite la Modalità Demo interattiva.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={onEnterDemo}
            >
              <Sparkles size={16} />
              Entra in Modalità Demo
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="login-form">
          <div className="form-group">
            <label htmlFor="login-email" className="field-label">
              Email amministratore
            </label>
            <input
              id="login-email"
              type="email"
              className="input"
              placeholder="admin@supermarkettiamo.it"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!isSupabaseConfigured || submitting}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="login-password" className="field-label">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="input"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!isSupabaseConfigured || submitting}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-secondary btn-block"
            disabled={!isSupabaseConfigured || submitting}
          >
            <Lock size={15} />
            {submitting ? 'Accesso in corso...' : 'Accedi con Supabase'}
          </button>
        </form>

        <div className="login-footnote">
          Richiede claim JWT <code>app_metadata.role = &quot;admin&quot;</code> (verificato
          anche dalle RLS Postgres via <code>public.e_admin()</code>).
        </div>
      </div>
    </div>
  );
}
