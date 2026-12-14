import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Eye,
  GitCompare,
  ImageOff,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ControlliPills } from '../components/ControlliPills';
import { ProductSelector } from '../components/ProductSelector';
import { useAdminData } from '../lib/adminStore';
import { buildDemoFlyerSvgUrl } from '../lib/demoData';
import { getFlyerPageSignedUrl } from '../lib/supabase';
import type { CodaRevisioneRiga } from '../lib/types';

function computeDefaultDescription(riga: CodaRevisioneRiga): string {
  return [riga.marca_letta, riga.nome_letto, riga.formato_letto]
    .filter((part) => Boolean(part && part.trim()))
    .join(' ');
}

export function RevisioneRighe() {
  const {
    demoMode,
    righeRevisione,
    prodotti,
    approvaRiga,
    scartaRiga,
  } = useAdminData();

  const [statoFilter, setStatoFilter] = useState<'tutte' | 'da_rivedere' | 'da_controllare'>('tutte');
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Stato anteprima pagina Storage
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);

  // Stato form revisione
  const [prodottoId, setProdottoId] = useState<number | null>(null);
  const [descrizione, setDescrizione] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [prezzoPrima, setPrezzoPrima] = useState('');
  const [soloConCarta, setSoloConCarta] = useState(false);
  const [condizioni, setCondizioni] = useState('');
  const [validaDal, setValidaDal] = useState('');
  const [validaAl, setValidaAl] = useState('');
  const [salvaAlias, setSalvaAlias] = useState(true);
  const [notaScarto, setNotaScarto] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filteredRighe = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return righeRevisione.filter((r) => {
      if (statoFilter !== 'tutte' && r.stato !== statoFilter) return false;
      if (!q) return true;
      const hay = `${r.catena_id} ${r.marca_letta ?? ''} ${r.nome_letto ?? ''} ${r.volantino_titolo ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [righeRevisione, statoFilter, searchFilter]);

  const activeRiga = useMemo(() => {
    if (filteredRighe.length === 0) return null;
    return filteredRighe.find((r) => r.id === selectedId) ?? filteredRighe[0];
  }, [filteredRighe, selectedId]);

  useEffect(() => {
    if (activeRiga && activeRiga.id !== selectedId) {
      setSelectedId(activeRiga.id);
    }
  }, [activeRiga, selectedId]);

  // Sincronizza form quando cambia riga selezionata
  useEffect(() => {
    if (!activeRiga) return;
    setProdottoId(activeRiga.prodotto_id);
    setDescrizione(computeDefaultDescription(activeRiga));
    setPrezzo(activeRiga.prezzo !== null ? String(activeRiga.prezzo) : '');
    setPrezzoPrima(activeRiga.prezzo_prima !== null ? String(activeRiga.prezzo_prima) : '');
    setSoloConCarta(Boolean(activeRiga.solo_con_carta));
    setCondizioni('');
    setValidaDal(activeRiga.valido_dal ?? activeRiga.volantino_dal ?? '');
    setValidaAl(activeRiga.valido_al ?? activeRiga.volantino_al ?? '');
    setSalvaAlias(true);
    setNotaScarto('');
    setFormError(null);
    setNaturalSize(null);
  }, [activeRiga]);

  // Carica signed URL da Storage privato 'volantini' (o SVG simulato in Demo)
  useEffect(() => {
    if (!activeRiga) {
      setImageUrl(null);
      return;
    }

    let cancelled = false;
    if (demoMode) {
      setImageLoading(false);
      setImageError(null);
      setImageUrl(buildDemoFlyerSvgUrl(activeRiga));
      return;
    }

    setImageLoading(true);
    setImageError(null);
    setImageUrl(null);

    getFlyerPageSignedUrl(activeRiga.percorso_immagine)
      .then((url) => {
        if (!cancelled) {
          setImageUrl(url);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setImageError(
            err instanceof Error
              ? err.message
              : 'Impossibile ottenere URL firmato dal bucket volantini.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setImageLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeRiga, demoMode]);

  // Calcola stile percentuale overlay riquadro [x, y, w, h]
  const overlayStyle = useMemo(() => {
    if (!activeRiga?.riquadro || activeRiga.riquadro.length < 4 || !showOverlay) {
      return null;
    }
    const [x, y, w, h] = activeRiga.riquadro;
    const isNormalized1000 = x <= 1000 && y <= 1000 && w <= 1000 && h <= 1000;
    const baseW = isNormalized1000 ? 1000 : naturalSize?.w ?? 1000;
    const baseH = isNormalized1000 ? 1000 : naturalSize?.h ?? 1000;

    return {
      left: `${Math.max(0, Math.min(100, (x / baseW) * 100))}%`,
      top: `${Math.max(0, Math.min(100, (y / baseH) * 100))}%`,
      width: `${Math.max(1, Math.min(100, (w / baseW) * 100))}%`,
      height: `${Math.max(1, Math.min(100, (h / baseH) * 100))}%`,
    };
  }, [activeRiga, naturalSize, showOverlay]);

  function applySecondaryModel() {
    if (!activeRiga?.verifica_secondaria) return;
    const sec = activeRiga.verifica_secondaria;
    const mergedDesc = [
      sec.marca_letta ?? activeRiga.marca_letta,
      sec.nome_letto ?? activeRiga.nome_letto,
      sec.formato_letto ?? activeRiga.formato_letto,
    ]
      .filter((p) => Boolean(p && p.trim()))
      .join(' ');
    if (mergedDesc) setDescrizione(mergedDesc);
    if (sec.prezzo !== undefined && sec.prezzo !== null) {
      setPrezzo(String(sec.prezzo));
    }
    if (sec.prezzo_prima !== undefined) {
      setPrezzoPrima(sec.prezzo_prima !== null ? String(sec.prezzo_prima) : '');
    }
    if (sec.solo_con_carta !== undefined && sec.solo_con_carta !== null) {
      setSoloConCarta(sec.solo_con_carta);
    }
  }

  async function handleApprova() {
    if (!activeRiga) return;
    setFormError(null);

    if (!prodottoId) {
      setFormError('Seleziona un prodotto dal catalogo prima di approvare.');
      return;
    }
    const parsedPrezzo = Number(prezzo.replace(',', '.'));
    if (!Number.isFinite(parsedPrezzo) || parsedPrezzo <= 0) {
      setFormError('Inserisci un prezzo valido maggiore di 0.');
      return;
    }
    const parsedPrezzoPrima = prezzoPrima.trim()
      ? Number(prezzoPrima.replace(',', '.'))
      : null;
    if (parsedPrezzoPrima !== null && (!Number.isFinite(parsedPrezzoPrima) || parsedPrezzoPrima <= parsedPrezzo)) {
      setFormError('Il prezzo precedente deve essere maggiore del prezzo in offerta.');
      return;
    }
    if (!descrizione.trim()) {
      setFormError('La descrizione pubblica non può essere vuota.');
      return;
    }

    setBusy(true);
    try {
      await approvaRiga({
        rigaId: activeRiga.id,
        prodottoId,
        descrizione: descrizione.trim(),
        prezzo: parsedPrezzo,
        prezzoPrima: parsedPrezzoPrima,
        soloConCarta,
        condizioni,
        validaDal,
        validaAl,
        salvaAlias,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Errore durante approvazione.');
    } finally {
      setBusy(false);
    }
  }

  async function handleScarta() {
    if (!activeRiga) return;
    setFormError(null);
    setBusy(true);
    try {
      await scartaRiga(activeRiga.id, notaScarto);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Errore durante lo scarto.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Revisione Righe Estratte</h1>
          <p className="page-subtitle">
            Coda <code>coda_revisione_righe</code> con anteprima pagina privata, controlli
            automatici e verifica incrociata tra due modelli.
          </p>
        </div>
        <div className="filter-bar">
          <div className="segmented">
            {(['tutte', 'da_rivedere', 'da_controllare'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`seg-btn ${statoFilter === st ? 'active' : ''}`}
                onClick={() => setStatoFilter(st)}
              >
                {st === 'tutte' ? 'Tutte' : st}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="input input-sm"
            placeholder="Filtra catena o prodotto..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
          />
        </div>
      </header>

      <div className="master-detail">
        <section className="master-list card">
          <div className="master-list-header">
            <span>In coda ({filteredRighe.length})</span>
          </div>
          {filteredRighe.length === 0 ? (
            <div className="empty-state">
              Nessuna riga corrispondente ai filtri selezionati.
            </div>
          ) : (
            <div className="queue-items">
              {filteredRighe.map((r) => {
                const isSelected = activeRiga?.id === r.id;
                const confPct =
                  r.confidenza !== null ? `${Math.round(r.confidenza * 100)}%` : 'n/d';
                const hasDiscrepancy = r.verifica_secondaria?.accordo === false;
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`queue-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedId(r.id)}
                  >
                    <div className="queue-item-top">
                      <span className="chain-tag">{r.catena_id.toUpperCase()}</span>
                      <span className={`badge ${r.stato === 'da_rivedere' ? 'badge-warn' : 'badge-info'}`}>
                        {r.stato}
                      </span>
                    </div>
                    <div className="queue-item-title">
                      {[r.marca_letta, r.nome_letto].filter(Boolean).join(' ') || 'Senza nome'}
                    </div>
                    <div className="queue-item-meta">
                      <span>{r.formato_letto ?? '—'}</span>
                      <strong>
                        {r.prezzo !== null ? `€ ${r.prezzo.toFixed(2)}` : '€ —'}
                      </strong>
                    </div>
                    <div className="queue-item-foot">
                      <span>Conf. {confPct}</span>
                      <span>Pag. {r.pagina_numero}</span>
                      {hasDiscrepancy && (
                        <span className="diff-tag">
                          <GitCompare size={12} /> Diff 2° modello
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="detail-pane">
          {!activeRiga ? (
            <div className="card empty-state">
              Seleziona una riga dalla coda a sinistra per avviare la revisione.
            </div>
          ) : (
            <div className="detail-grid">
              {/* Anteprima immagine pagina + overlay riquadro */}
              <div className="card preview-card">
                <div className="card-header">
                  <div className="card-title-group">
                    <Eye size={17} />
                    <h2>
                      Pagina {activeRiga.pagina_numero} · {activeRiga.catena_id.toUpperCase()}
                    </h2>
                  </div>
                  <div className="preview-actions">
                    <label className="checkbox-inline">
                      <input
                        type="checkbox"
                        checked={showOverlay}
                        onChange={(e) => setShowOverlay(e.target.checked)}
                      />
                      Riquadro
                    </label>
                    <a
                      href={`${activeRiga.url_fonte}#pagina=${activeRiga.pagina_numero}`}
                      target="_blank"
                      rel="noreferrer"
                      className="link-external"
                    >
                      Fonte ufficiale <ExternalLink size={13} />
                    </a>
                  </div>
                </div>

                <div className="flyer-stage">
                  {imageLoading && <div className="flyer-placeholder">Caricamento URL firmato (300s)...</div>}
                  {imageError && (
                    <div className="flyer-placeholder text-danger">
                      <ImageOff size={24} />
                      <span>{imageError}</span>
                    </div>
                  )}
                  {imageUrl && (
                    <div className="flyer-image-wrap">
                      <img
                        src={imageUrl}
                        alt={`Volantino ${activeRiga.catena_id} pagina ${activeRiga.pagina_numero}`}
                        onLoad={(e) =>
                          setNaturalSize({
                            w: e.currentTarget.naturalWidth,
                            h: e.currentTarget.naturalHeight,
                          })
                        }
                      />
                      {overlayStyle && (
                        <div className="riquadro-overlay" style={overlayStyle}>
                          <span className="riquadro-label">Riga #{activeRiga.id}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="preview-meta">
                  <span>
                    Modello: <strong>{activeRiga.modello}</strong>
                    {activeRiga.provider ? ` (${activeRiga.provider})` : ''}
                  </span>
                  <span>
                    Confidenza:{' '}
                    <strong
                      className={
                        (activeRiga.confidenza ?? 1) < 0.75 ? 'text-warn' : 'text-ok'
                      }
                    >
                      {activeRiga.confidenza !== null
                        ? `${Math.round(activeRiga.confidenza * 100)}%`
                        : 'N/D'}
                    </strong>
                  </span>
                  <span>
                    Riquadro:{' '}
                    <code>
                      {activeRiga.riquadro ? `[${activeRiga.riquadro.join(', ')}]` : 'assente'}
                    </code>
                  </span>
                </div>
              </div>

              {/* Controlli, diff verifica_secondaria e form pubblicazione */}
              <div className="detail-stack">
                <div className="card">
                  <div className="card-header">
                    <h2>Esito controlli automatici</h2>
                    <span className="text-muted text-xs">Riga #{activeRiga.id}</span>
                  </div>
                  <ControlliPills controlli={activeRiga.controlli} />
                </div>

                {activeRiga.verifica_secondaria && (
                  <div className="card diff-card">
                    <div className="card-header">
                      <div className="card-title-group">
                        <GitCompare size={17} />
                        <h2>
                          Verifica incrociata ({activeRiga.verifica_secondaria.modello ?? '2° modello'})
                        </h2>
                      </div>
                      {activeRiga.verifica_secondaria.accordo === false ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={applySecondaryModel}
                        >
                          <Sparkles size={13} />
                          Usa lettura 2° modello
                        </button>
                      ) : (
                        <span className="badge badge-ok">Accordo 100%</span>
                      )}
                    </div>

                    <div className="diff-grid">
                      <div className="diff-col">
                        <div className="diff-col-title">
                          1° Modello ({activeRiga.modello})
                        </div>
                        <dl className="diff-dl">
                          <dt>Prodotto</dt>
                          <dd>{[activeRiga.marca_letta, activeRiga.nome_letto].filter(Boolean).join(' ') || '—'}</dd>
                          <dt>Formato</dt>
                          <dd>{activeRiga.formato_letto ?? '—'}</dd>
                          <dt>Prezzo</dt>
                          <dd>{activeRiga.prezzo !== null ? `€ ${activeRiga.prezzo.toFixed(2)}` : '—'}</dd>
                          <dt>Prezzo prima</dt>
                          <dd>{activeRiga.prezzo_prima !== null ? `€ ${activeRiga.prezzo_prima.toFixed(2)}` : '—'}</dd>
                          <dt>Carta fedeltà</dt>
                          <dd>{activeRiga.solo_con_carta ? 'Sì' : 'No'}</dd>
                        </dl>
                      </div>

                      <div className="diff-col diff-col-alt">
                        <div className="diff-col-title">
                          2° Modello ({activeRiga.verifica_secondaria.modello ?? 'GLM-4.5V'})
                          {activeRiga.verifica_secondaria.confidenza !== undefined && (
                            <span className="text-muted">
                              {' '}· {Math.round(activeRiga.verifica_secondaria.confidenza * 100)}%
                            </span>
                          )}
                        </div>
                        <dl className="diff-dl">
                          <dt>Prodotto</dt>
                          <dd>
                            {[
                              activeRiga.verifica_secondaria.marca_letta,
                              activeRiga.verifica_secondaria.nome_letto,
                            ]
                              .filter(Boolean)
                              .join(' ') || '—'}
                          </dd>
                          <dt>Formato</dt>
                          <dd
                            className={
                              activeRiga.verifica_secondaria.formato_letto &&
                              activeRiga.verifica_secondaria.formato_letto !== activeRiga.formato_letto
                                ? 'diff-highlight'
                                : ''
                            }
                          >
                            {activeRiga.verifica_secondaria.formato_letto ?? '—'}
                          </dd>
                          <dt>Prezzo</dt>
                          <dd
                            className={
                              activeRiga.verifica_secondaria.prezzo !== undefined &&
                              activeRiga.verifica_secondaria.prezzo !== activeRiga.prezzo
                                ? 'diff-highlight'
                                : ''
                            }
                          >
                            {activeRiga.verifica_secondaria.prezzo !== null &&
                            activeRiga.verifica_secondaria.prezzo !== undefined
                              ? `€ ${activeRiga.verifica_secondaria.prezzo.toFixed(2)}`
                              : '—'}
                          </dd>
                          <dt>Prezzo prima</dt>
                          <dd>
                            {activeRiga.verifica_secondaria.prezzo_prima !== null &&
                            activeRiga.verifica_secondaria.prezzo_prima !== undefined
                              ? `€ ${activeRiga.verifica_secondaria.prezzo_prima.toFixed(2)}`
                              : '—'}
                          </dd>
                          <dt>Carta fedeltà</dt>
                          <dd>
                            {activeRiga.verifica_secondaria.solo_con_carta ? 'Sì' : 'No'}
                          </dd>
                        </dl>
                      </div>
                    </div>

                    {activeRiga.verifica_secondaria.note && (
                      <div className="diff-note">
                        <AlertTriangle size={14} />
                        <span>{activeRiga.verifica_secondaria.note}</span>
                      </div>
                    )}
                  </div>
                )}

                <div className="card">
                  <div className="card-header">
                    <h2>Dati pubblicazione offerta</h2>
                    <span className="text-muted text-xs">
                      Volantino: {activeRiga.volantino_titolo ?? `#${activeRiga.volantino_id}`}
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
                        Salva alias per la catena ({activeRiga.catena_id})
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
          )}
        </section>
      </div>
    </div>
  );
}
