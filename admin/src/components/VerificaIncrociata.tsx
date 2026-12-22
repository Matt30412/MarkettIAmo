import { AlertTriangle, GitCompare, Sparkles } from 'lucide-react';
import type { CodaRevisioneRiga, VerificaSecondaria } from '../lib/types';
import { formattaPrezzo } from '../lib/util';

export function modelliInDisaccordo(verifica: VerificaSecondaria | null): boolean {
  return verifica !== null && !(verifica.accordo_prezzo && verifica.accordo_formato);
}

/** Confronto tra le letture dei due modelli, che la pipeline fa su prezzo e formato. */
export function VerificaIncrociata({
  riga,
  verifica,
  onUsaSecondo,
}: {
  riga: CodaRevisioneRiga;
  verifica: VerificaSecondaria;
  onUsaSecondo: () => void;
}) {
  const haUnaLettura = verifica.prezzo_verificatore !== null;

  return (
    <div className="card diff-card">
      <div className="card-header">
        <div className="card-title-group">
          <GitCompare size={17} />
          <h2>Verifica incrociata</h2>
        </div>
        {!modelliInDisaccordo(verifica) ? (
          <span className="badge badge-ok">Prezzo e formato concordi</span>
        ) : (
          haUnaLettura && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onUsaSecondo}>
              <Sparkles size={13} />
              Usa lettura 2° modello
            </button>
          )
        )}
      </div>

      <div className="diff-grid">
        <div className="diff-col">
          <div className="diff-col-title">1° modello ({riga.modello})</div>
          <dl className="diff-dl">
            <dt>Prezzo</dt>
            <dd>{formattaPrezzo(riga.prezzo)}</dd>
            <dt>Formato</dt>
            <dd>{riga.formato_letto ?? '—'}</dd>
          </dl>
        </div>

        <div className="diff-col diff-col-alt">
          <div className="diff-col-title">2° modello ({verifica.modello_verificatore})</div>
          <dl className="diff-dl">
            <dt>Prezzo</dt>
            <dd className={verifica.accordo_prezzo ? '' : 'diff-highlight'}>
              {formattaPrezzo(verifica.prezzo_verificatore)}
            </dd>
            <dt>Formato</dt>
            <dd className={verifica.accordo_formato ? '' : 'diff-highlight'}>
              {verifica.formato_verificatore ?? '—'}
            </dd>
          </dl>
        </div>
      </div>

      {verifica.differenze.length > 0 && (
        <div className="diff-note">
          <AlertTriangle size={14} />
          <span>{verifica.differenze.join(' · ')}</span>
        </div>
      )}
    </div>
  );
}
