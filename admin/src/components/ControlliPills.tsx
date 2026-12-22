import { AlertTriangle, CheckCircle2, MinusCircle } from 'lucide-react';
import type { ControlliMap } from '../lib/types';

const LABELS: Record<string, string> = {
  prezzo_unitario_coerente: 'Prezzo unitario coerente',
  sconto_plausibile: 'Sconto plausibile',
  date_nel_volantino: 'Date nel volantino',
  prezzo_plausibile: 'Prezzo plausibile',
  formato_riconosciuto: 'Formato riconosciuto',
  prezzo_presente_nel_testo_pdf: 'Prezzo presente nel PDF',
  non_incerta: 'Lettura certa',
  negozio_autorizzato: 'Negozio autorizzato',
  url_https: 'URL HTTPS valido',
  date_valide: 'Date valide',
  prodotto_associato: 'Prodotto associato',
};

export function ControlliPills({ controlli }: { controlli: ControlliMap | null | undefined }) {
  const entries = Object.entries(controlli ?? {});
  if (entries.length === 0) {
    return <span className="pill pill-neutral">Nessun controllo registrato</span>;
  }

  return (
    <div className="pill-row">
      {entries.map(([key, val]) => {
        const label = LABELS[key] ?? key.replace(/_/g, ' ');
        if (val === true) {
          return (
            <span key={key} className="pill pill-ok" title={`${label}: OK`}>
              <CheckCircle2 size={13} />
              {label}
            </span>
          );
        }
        if (val === false) {
          return (
            <span key={key} className="pill pill-fail" title={`${label}: Fallito`}>
              <AlertTriangle size={13} />
              {label}
            </span>
          );
        }
        return (
          <span key={key} className="pill pill-neutral" title={`${label}: Non applicabile`}>
            <MinusCircle size={13} />
            {label} (N/A)
          </span>
        );
      })}
    </div>
  );
}
