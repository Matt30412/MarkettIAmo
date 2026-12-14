import { useState } from 'react';
import { CheckCircle2, Clock, ExternalLink, EyeOff, Flag, XCircle } from 'lucide-react';
import { useAdminData } from '../lib/adminStore';
import type { MotivoSegnalazione } from '../lib/types';

const MOTIVO_LABELS: Record<MotivoSegnalazione, string> = {
  prezzo: 'Prezzo errato',
  prodotto: 'Prodotto errato',
  date: 'Date non valide',
  carta_fedelta: 'Carta fedeltà',
  non_trovato: 'Non trovato in negozio',
  link_fonte: 'Link fonte rotto',
  altro: 'Altro',
};

export function Segnalazioni() {
  const { segnalazioni, risolviSegnalazione } = useAdminData();
  const [noteById, setNoteById] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  async function handleResolve(
    id: number,
    esito: 'in_verifica' | 'confermata' | 'respinta',
  ) {
    setBusyId(id);
    try {
      await risolviSegnalazione(id, esito, noteById[id] ?? '');
    } finally {
      setBusyId(null);
    }
  }

  function buildFonteUrl(urlFonte: string, pagina: number | null): string {
    if (!pagina || urlFonte.includes('#pagina=')) return urlFonte;
    return `${urlFonte}#pagina=${pagina}`;
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Segnalazioni Utenti (&quot;Segnala errore&quot;)</h1>
          <p className="page-subtitle">
            Coda <code>coda_segnalazioni</code>: confronta il prezzo visto dall&apos;utente con il
            volantino ufficiale. Confermando, l&apos;offerta viene nascosta automaticamente.
          </p>
        </div>
        <span className="badge badge-info">
          <Flag size={13} /> {segnalazioni.length} segnalazioni in coda
        </span>
      </header>

      <section className="card">
        {segnalazioni.length === 0 ? (
          <div className="empty-state">
            <CheckCircle2 size={28} className="text-ok" />
            <p>Nessuna segnalazione aperta o in verifica al momento.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table table-align-top">
              <thead>
                <tr>
                  <th>ID / Stato</th>
                  <th>Offerta &amp; Catena</th>
                  <th>Motivo &amp; Nota utente</th>
                  <th>Prezzo DB vs Visto</th>
                  <th>Fonte ufficiale</th>
                  <th>Nota esito</th>
                  <th>Azioni</th>
                </tr>
              </thead>
              <tbody>
                {segnalazioni.map((s) => {
                  const isBusy = busyId === s.id;
                  return (
                    <tr key={s.id}>
                      <td>
                        <div className="text-nowrap">
                          <strong>#{s.id}</strong>
                        </div>
                        <span
                          className={`badge ${
                            s.stato === 'in_verifica' ? 'badge-warn' : 'badge-fail'
                          }`}
                        >
                          {s.stato}
                        </span>
                        <div className="text-muted text-xs" style={{ marginTop: 4 }}>
                          {new Date(s.creata_il).toLocaleString('it-IT', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </td>

                      <td>
                        <div>
                          <span className="chain-tag">{s.catena_id.toUpperCase()}</span>{' '}
                          <span className="text-muted text-xs">Offerta #{s.offerta_id}</span>
                        </div>
                        <div style={{ marginTop: 4 }}>
                          <strong>{s.descrizione}</strong>
                        </div>
                        <div className="text-muted text-xs">
                          Segnalazioni aperte sull&apos;offerta: {s.segnalazioni_aperte}
                        </div>
                      </td>

                      <td>
                        <span className="badge badge-neutral">
                          {MOTIVO_LABELS[s.motivo] ?? s.motivo}
                        </span>
                        <div className="text-sm" style={{ marginTop: 6 }}>
                          {s.nota ? s.nota : <span className="text-muted">Nessuna nota</span>}
                        </div>
                      </td>

                      <td className="text-nowrap">
                        <div>
                          Pubblicato: <strong>€ {Number(s.prezzo).toFixed(2)}</strong>
                        </div>
                        <div>
                          Visto:{' '}
                          {s.prezzo_visto !== null ? (
                            <strong className="text-danger">
                              € {Number(s.prezzo_visto).toFixed(2)}
                            </strong>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </div>
                      </td>

                      <td>
                        <a
                          href={buildFonteUrl(s.url_fonte, s.pagina_volantino)}
                          target="_blank"
                          rel="noreferrer"
                          className="link-external"
                        >
                          {s.pagina_volantino ? `Pag. ${s.pagina_volantino}` : 'Apri fonte'}{' '}
                          <ExternalLink size={13} />
                        </a>
                      </td>

                      <td style={{ minWidth: 190 }}>
                        <textarea
                          className="input input-sm"
                          rows={2}
                          placeholder="Esito verifica admin..."
                          value={noteById[s.id] ?? ''}
                          onChange={(e) =>
                            setNoteById((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                        />
                      </td>

                      <td>
                        <div className="btn-stack">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isBusy || s.stato === 'in_verifica'}
                            onClick={() => void handleResolve(s.id, 'in_verifica')}
                          >
                            <Clock size={14} />
                            In verifica
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={isBusy}
                            onClick={() => void handleResolve(s.id, 'confermata')}
                          >
                            <EyeOff size={14} />
                            Conferma e nascondi
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={isBusy}
                            onClick={() => void handleResolve(s.id, 'respinta')}
                          >
                            <XCircle size={14} />
                            Respingi
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
