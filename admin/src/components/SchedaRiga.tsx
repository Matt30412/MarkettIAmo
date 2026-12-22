import { useState } from 'react';
import { AlertTriangle, Check, Trash2 } from 'lucide-react';
import { useAdminData } from '../lib/adminStore';
import type { CodaRevisioneRiga } from '../lib/types';
import { AnteprimaPagina } from './AnteprimaPagina';
import { ControlliPills } from './ControlliPills';
import { ProductSelector } from './ProductSelector';
import { VerificaIncrociata } from './VerificaIncrociata';

function descrizioneProposta(riga: CodaRevisioneRiga, formato = riga.formato_letto): string {
  return [riga.marca_letta, riga.nome_letto, formato]
    .map((parte) => parte?.trim())
    .filter(Boolean)
    .join(' ');
}

const testoNumero = (valore: number | string | null) => (valore === null ? '' : String(valore));

/**
 * Revisione di una riga: anteprima, controlli e modulo di pubblicazione.
 * Va montata con `key={riga.id}`: così il modulo riparte da zero solo quando cambia la riga,
 * e un aggiornamento dei dati non cancella ciò che l'operatore sta scrivendo.
 */
export function SchedaRiga({ riga }: { riga: CodaRevisioneRiga }) {
  const { demoMode, prodotti, approvaRiga, scartaRiga } = useAdminData();

  const [prodottoId, setProdottoId] = useState(riga.prodotto_id);
  const [descrizione, setDescrizione] = useState(() => descrizioneProposta(riga));
  const [prezzo, setPrezzo] = useState(testoNumero(riga.prezzo));
  const [prezzoPrima, setPrezzoPrima] = useState(testoNumero(riga.prezzo_prima));
  const [soloConCarta, setSoloConCarta] = useState(Boolean(riga.solo_con_carta));
  const [condizioni, setCondizioni] = useState('');
  const [validaDal, setValidaDal] = useState(riga.valido_dal ?? riga.volantino_dal ?? '');
  const [validaAl, setValidaAl] = useState(riga.valido_al ?? riga.volantino_al ?? '');
  const [salvaAlias, setSalvaAlias] = useState(true);
  const [notaScarto, setNotaScarto] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const verifica = riga.verifica_secondaria;

  function usaSecondoModello() {
    if (!verifica) return;
    if (!verifica.accordo_prezzo && verifica.prezzo_verificatore !== null) {
      setPrezzo(testoNumero(verifica.prezzo_verificatore));
    }
    if (!verifica.accordo_formato && verifica.formato_verificatore) {
      setDescrizione(descrizioneProposta(riga, verifica.formato_verificatore));
    }
  }

  async function handleApprova() {
    if (!prodottoId) {
      setFormError('Seleziona un prodotto dal catalogo prima di approvare.');
      return;
    }
    const nuovoPrezzo = Number(prezzo);
    if (!Number.isFinite(nuovoPrezzo) || nuovoPrezzo <= 0) {
      setFormError('Inserisci un prezzo valido maggiore di 0.');
      return;
    }
    const vecchioPrezzo = prezzoPrima.trim() ? Number(prezzoPrima) : null;
    if (vecchioPrezzo !== null && !(vecchioPrezzo > nuovoPrezzo)) {
      setFormError('Il prezzo precedente deve essere maggiore del prezzo in offerta.');
      return;
    }
    if (!descrizione.trim()) {
      setFormError('La descrizione pubblica non può essere vuota.');
      return;
    }
    if (!validaDal || !validaAl || validaAl < validaDal) {
      setFormError('Indica le date di validità: la fine non può venire prima dell’inizio.');
      return;
    }

    setFormError(null);
    setBusy(true);
    await approvaRiga({
      rigaId: riga.id,
      prodottoId,
      descrizione: descrizione.trim(),
      prezzo: nuovoPrezzo,
      prezzoPrima: vecchioPrezzo,
      soloConCarta,
      condizioni,
      validaDal,
      validaAl,
      salvaAlias,
    });
    setBusy(false);
  }

  async function handleScarta() {
    setFormError(null);
    setBusy(true);
    await scartaRiga(riga.id, notaScarto);
    setBusy(false);
  }

  return (
    <div className="detail-grid">
      <AnteprimaPagina riga={riga} demoMode={demoMode} />

      <div className="detail-stack">
        <div className="card">
          <div className="card-header">
            <h2>Esito controlli automatici</h2>
            <span className="text-muted text-xs">Riga #{riga.id}</span>
          </div>
          <ControlliPills controlli={riga.controlli} />
        </div>

        {verifica && (
          <VerificaIncrociata riga={riga} verifica={verifica} onUsaSecondo={usaSecondoModello} />
        )}

        <div className="card">
          <div className="card-header">
            <h2>Dati pubblicazione offerta</h2>
            <span className="text-muted text-xs">
              Volantino: {riga.volantino_titolo ?? `#${riga.volantino_id}`}
            </span>
          </div>

          {formError && (
            <div className="alert alert-error" role="alert">
              <AlertTriangle size={16} />
              <span className="alert-text">{formError}</span>
            </div>
          )}

          <div className="form-stack">
            <ProductSelector
              prodotti={prodotti}
              value={prodottoId}
              onChange={setProdottoId}
            />

            <div className="form-group">
              <label htmlFor="rev-desc" className="field-label">
                Descrizione pubblica
              </label>
              <input
                id="rev-desc"
                type="text"
                className="input"
                value={descrizione}
                onChange={(e) => setDescrizione(e.target.value)}
              />
            </div>

            <div className="form-row-3">
              <div className="form-group">
                <label htmlFor="rev-prezzo" className="field-label">
                  Prezzo (€) *
                </label>
                <input
                  id="rev-prezzo"
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="input"
                  value={prezzo}
                  onChange={(e) => setPrezzo(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="rev-prezzo-prima" className="field-label">
                  Prezzo prima (€)
                </label>
                <input
                  id="rev-prezzo-prima"
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="input"
                  value={prezzoPrima}
                  onChange={(e) => setPrezzoPrima(e.target.value)}
                  placeholder="Opzionale"
                />
              </div>
              <div className="form-group">
                <label htmlFor="rev-cond" className="field-label">
                  Condizioni
                </label>
                <input
                  id="rev-cond"
                  type="text"
                  className="input"
                  value={condizioni}
                  onChange={(e) => setCondizioni(e.target.value)}
                  placeholder="es. max 3 pezzi"
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="rev-dal" className="field-label">
                  Valida dal
                </label>
                <input
                  id="rev-dal"
                  type="date"
                  className="input"
                  value={validaDal}
                  onChange={(e) => setValidaDal(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="rev-al" className="field-label">
                  Valida al
                </label>
                <input
                  id="rev-al"
                  type="date"
                  className="input"
                  value={validaAl}
                  onChange={(e) => setValidaAl(e.target.value)}
                />
              </div>
            </div>

            <div className="checkbox-group">
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={soloConCarta}
                  onChange={(e) => setSoloConCarta(e.target.checked)}
                />
                Solo con carta fedeltà
              </label>

              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={salvaAlias}
                  onChange={(e) => setSalvaAlias(e.target.checked)}
                />
                Salva alias per la catena ({riga.catena_id})
              </label>
            </div>

            <div className="action-bar">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void handleApprova()}
              >
                <Check size={16} />
                Approva e Pubblica
              </button>

              <div className="discard-group">
                <input
                  type="text"
                  className="input input-sm"
                  placeholder="Nota scarto (opzionale)..."
                  value={notaScarto}
                  onChange={(e) => setNotaScarto(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() => void handleScarta()}
                >
                  <Trash2 size={15} />
                  Scarta
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
