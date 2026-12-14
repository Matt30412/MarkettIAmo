import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import { ControlliPills } from '../components/ControlliPills';
import { ProductSelector } from '../components/ProductSelector';
import { useAdminData, type GeneratedKeyResult } from '../lib/adminStore';
import type { LivelloFiducia, MetodoVerifica, StatoPartner } from '../lib/types';

type PartnerSubTab = 'identita' | 'chiavi' | 'invii';

const PARTNER_STATO_BADGE: Record<StatoPartner, string> = {
  in_attesa: 'badge badge-warn',
  in_verifica: 'badge badge-info',
  verificato: 'badge badge-ok',
  sospeso: 'badge badge-fail',
  rifiutato: 'badge badge-fail',
};

const METODI_VERIFICA: { value: MetodoVerifica; label: string }[] = [
  { value: 'pec', label: 'PEC aziendale' },
  { value: 'visura_camerale', label: 'Visura camerale (CCIAA)' },
  { value: 'dominio_dns', label: 'Verifica dominio / DNS (codice)' },
  { value: 'chiamata_negozio', label: 'Chiamata diretta al negozio' },
  { value: 'contratto_firmato', label: 'Contratto firmato' },
];

export function Partner() {
  const {
    partner,
    partnerNegozi,
    chiaviApi,
    inviiPartner,
    prodotti,
    verificaPartner,
    togglePartnerNegozio,
    generaChiaveApi,
    revocaChiaveApi,
    approvaInvioPartner,
    rifiutaInvioPartner,
  } = useAdminData();

  const [subTab, setSubTab] = useState<PartnerSubTab>('identita');

  // --- Sub-tab 1: Verifica Identità ---
  const [selectedPartnerId, setSelectedPartnerId] = useState<number | null>(null);
  const [metodoVerifica, setMetodoVerifica] = useState<MetodoVerifica | ''>('');
  const [livelloFiducia, setLivelloFiducia] = useState<LivelloFiducia>('revisione_obbligatoria');
  const [noteVerifica, setNoteVerifica] = useState('');
  const [approvaNegoziBulk, setApprovaNegoziBulk] = useState(true);
  const [busyPartner, setBusyPartner] = useState(false);

  const activePartner = useMemo(() => {
    if (partner.length === 0) return null;
    return partner.find((p) => p.id === selectedPartnerId) ?? partner[0];
  }, [partner, selectedPartnerId]);

  useEffect(() => {
    if (activePartner && activePartner.id !== selectedPartnerId) {
      setSelectedPartnerId(activePartner.id);
    }
  }, [activePartner, selectedPartnerId]);

  useEffect(() => {
    if (!activePartner) return;
    setMetodoVerifica(activePartner.metodo_verifica ?? '');
    setLivelloFiducia(activePartner.livello_fiducia);
    setNoteVerifica(activePartner.note_verifica ?? '');
    setApprovaNegoziBulk(true);
  }, [activePartner]);

  const activePartnerNegozi = useMemo(
    () =>
      activePartner
        ? partnerNegozi.filter((pn) => pn.partner_id === activePartner.id)
        : [],
    [partnerNegozi, activePartner],
  );

  async function handleVerificaPartner(stato: StatoPartner) {
    if (!activePartner) return;
    setBusyPartner(true);
    try {
      await verificaPartner({
        partnerId: activePartner.id,
        stato,
        livelloFiducia,
        metodoVerifica: metodoVerifica || null,
        note: noteVerifica,
        approvaNegozi: approvaNegoziBulk,
      });
    } finally {
      setBusyPartner(false);
    }
  }

  // --- Sub-tab 2: Chiavi API ---
  const verifiedPartners = useMemo(
    () => partner.filter((p) => p.stato === 'verificato'),
    [partner],
  );
  const [keyPartnerId, setKeyPartnerId] = useState<number | ''>('');
  const [keyNome, setKeyNome] = useState('');
  const [keyScadenza, setKeyScadenza] = useState('');
  const [generatedKey, setGeneratedKey] = useState<GeneratedKeyResult | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [busyKey, setBusyKey] = useState(false);

  useEffect(() => {
    if (verifiedPartners.length > 0 && keyPartnerId === '') {
      setKeyPartnerId(verifiedPartners[0].id);
    }
  }, [verifiedPartners, keyPartnerId]);

  async function handleGenerateKey(e: FormEvent) {
    e.preventDefault();
    if (!keyPartnerId || !keyNome.trim()) return;
    setBusyKey(true);
    setCopiedKey(false);
    try {
      const scadeIso = keyScadenza ? new Date(`${keyScadenza}T23:59:59Z`).toISOString() : null;
      const result = await generaChiaveApi(Number(keyPartnerId), keyNome.trim(), scadeIso);
      setGeneratedKey(result);
      setKeyNome('');
      setKeyScadenza('');
    } finally {
      setBusyKey(false);
    }
  }

  async function handleCopyRawKey() {
    if (!generatedKey) return;
    try {
      await navigator.clipboard.writeText(generatedKey.rawKey);
      setCopiedKey(true);
    } catch {
      setCopiedKey(false);
    }
  }

  // --- Sub-tab 3: Coda Invii Partner ---
  const [prodOverrideByInvio, setProdOverrideByInvio] = useState<Record<number, number | null>>({});
  const [rejectReasonByInvio, setRejectReasonByInvio] = useState<Record<number, string>>({});
  const [busyInvioId, setBusyInvioId] = useState<number | null>(null);
  const [invioErrors, setInvioErrors] = useState<Record<number, string>>({});

  async function handleApprovaInvio(invioId: number, defaultProdottoId: number | null) {
    const chosenProd =
      invioId in prodOverrideByInvio ? prodOverrideByInvio[invioId] : defaultProdottoId;
    if (!chosenProd) {
      setInvioErrors((prev) => ({
        ...prev,
        [invioId]: 'Associa un prodotto del catalogo (prodotto_id) prima di pubblicare.',
      }));
      return;
    }
    setInvioErrors((prev) => ({ ...prev, [invioId]: '' }));
    setBusyInvioId(invioId);
    try {
      await approvaInvioPartner(invioId, chosenProd);
    } finally {
      setBusyInvioId(null);
    }
  }

  async function handleRifiutaInvio(invioId: number) {
    const motivo = (rejectReasonByInvio[invioId] ?? '').trim();
    if (!motivo) {
      setInvioErrors((prev) => ({
        ...prev,
        [invioId]: 'Inserisci un motivo di rifiuto per il partner.',
      }));
      return;
    }
    setInvioErrors((prev) => ({ ...prev, [invioId]: '' }));
    setBusyInvioId(invioId);
    try {
      await rifiutaInvioPartner(invioId, motivo);
    } finally {
      setBusyInvioId(null);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Partner Supermercati &amp; API</h1>
          <p className="page-subtitle">
            Verifica identità (P.IVA, PEC, dominio, negozi), emissione chiavi SHA-256 e
            approvazione coda invii API.
          </p>
        </div>

        <div className="subtabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'identita'}
            className={`subtab-btn ${subTab === 'identita' ? 'active' : ''}`}
            onClick={() => setSubTab('identita')}
          >
            <Building2 size={15} />
            Partner &amp; Verifica Identità ({partner.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'chiavi'}
            className={`subtab-btn ${subTab === 'chiavi' ? 'active' : ''}`}
            onClick={() => setSubTab('chiavi')}
          >
            <KeyRound size={15} />
            Chiavi API ({chiaviApi.filter((k) => k.attiva).length} attive)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'invii'}
            className={`subtab-btn ${subTab === 'invii' ? 'active' : ''}`}
            onClick={() => setSubTab('invii')}
          >
            <Send size={15} />
            Coda Invii Partner ({inviiPartner.length})
          </button>
        </div>
      </header>

      {/* SUB-TAB 1: PARTNER & VERIFICA IDENTITÀ */}
      {subTab === 'identita' && (
        <div className="master-detail">
          <section className="master-list card">
            <div className="master-list-header">
              <span>Richieste &amp; Partner ({partner.length})</span>
            </div>
            <div className="queue-items">
              {partner.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`queue-item ${activePartner?.id === p.id ? 'selected' : ''}`}
                  onClick={() => setSelectedPartnerId(p.id)}
                >
                  <div className="queue-item-top">
                    <span className="chain-tag">
                      {(p.catena_id ?? 'indip').toUpperCase()}
                    </span>
                    <span className={PARTNER_STATO_BADGE[p.stato]}>{p.stato}</span>
                  </div>
                  <div className="queue-item-title">{p.ragione_sociale}</div>
                  <div className="queue-item-foot">
                    <span>P.IVA {p.partita_iva}</span>
                    <span>{p.livello_fiducia === 'pubblicazione_diretta' ? 'Diretta' : 'Con rev.'}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="detail-pane">
            {!activePartner ? (
              <div className="card empty-state">Nessun partner presente.</div>
            ) : (
              <div className="detail-stack">
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h2>{activePartner.ragione_sociale}</h2>
                      <div className="text-muted text-sm">
                        Registrato il{' '}
                        {new Date(activePartner.creato_il).toLocaleDateString('it-IT')}
                      </div>
                    </div>
                    <span className={PARTNER_STATO_BADGE[activePartner.stato]}>
                      {activePartner.stato}
                    </span>
                  </div>

                  <div className="info-grid">
                    <div>
                      <span className="info-label">Partita IVA</span>
                      <code className="info-value">{activePartner.partita_iva}</code>
                    </div>
                    <div>
                      <span className="info-label">Codice verifica (DNS / PEC)</span>
                      <code className="info-value code-highlight">
                        {activePartner.codice_verifica}
                      </code>
                    </div>
                    <div>
                      <span className="info-label">Email aziendale</span>
                      <span className="info-value">{activePartner.email_aziendale}</span>
                    </div>
                    <div>
                      <span className="info-label">PEC</span>
                      <span className="info-value">{activePartner.pec ?? '—'}</span>
                    </div>
                    <div>
                      <span className="info-label">Telefono</span>
                      <span className="info-value">{activePartner.telefono ?? '—'}</span>
                    </div>
                    <div>
                      <span className="info-label">Sito web ufficiale</span>
                      {activePartner.sito_web ? (
                        <a
                          href={activePartner.sito_web}
                          target="_blank"
                          rel="noreferrer"
                          className="link-external"
                        >
                          {activePartner.sito_web} <ExternalLink size={13} />
                        </a>
                      ) : (
                        <span className="info-value">—</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Negozi richiesti */}
                <div className="card">
                  <div className="card-header">
                    <div className="card-title-group">
                      <Store size={17} />
                      <h2>Punti vendita associati ({activePartnerNegozi.length})</h2>
                    </div>
                  </div>
                  {activePartnerNegozi.length === 0 ? (
                    <div className="empty-state">Nessun negozio associato.</div>
                  ) : (
                    <div className="store-list">
                      {activePartnerNegozi.map((pn) => (
                        <div key={pn.negozio_id} className="store-row">
                          <div>
                            <strong>{pn.negozio?.nome ?? `Negozio #${pn.negozio_id}`}</strong>
                            <div className="text-muted text-xs">
                              {pn.negozio?.indirizzo ?? 'Indirizzo non specificato'} ·{' '}
                              {pn.negozio?.comune ?? ''}
                            </div>
                          </div>
                          <div className="store-row-actions">
                            <span
                              className={`badge ${pn.approvato ? 'badge-ok' : 'badge-warn'}`}
                            >
                              {pn.approvato ? 'Approvato' : 'In attesa'}
                            </span>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                void togglePartnerNegozio(
                                  pn.partner_id,
                                  pn.negozio_id,
                                  !pn.approvato,
                                )
                              }
                            >
                              {pn.approvato ? 'Revoca negozio' : 'Approva negozio'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Azioni di verifica */}
                <div className="card">
                  <div className="card-header">
                    <div className="card-title-group">
                      <ShieldCheck size={17} />
                      <h2>Decisione Verifica Identità</h2>
                    </div>
                  </div>

                  <div className="form-stack">
                    <div className="form-row-2">
                      <div className="form-group">
                        <label htmlFor="p-metodo" className="field-label">
                          Metodo di verifica
                        </label>
                        <select
                          id="p-metodo"
                          className="input"
                          value={metodoVerifica}
                          onChange={(e) =>
                            setMetodoVerifica(e.target.value as MetodoVerifica | '')
                          }
                        >
                          <option value="">-- Seleziona metodo --</option>
                          {METODI_VERIFICA.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label htmlFor="p-fiducia" className="field-label">
                          Livello fiducia API
                        </label>
                        <select
                          id="p-fiducia"
                          className="input"
                          value={livelloFiducia}
                          onChange={(e) =>
                            setLivelloFiducia(e.target.value as LivelloFiducia)
                          }
                        >
                          <option value="revisione_obbligatoria">
                            revisione_obbligatoria (passano in coda admin)
                          </option>
                          <option value="pubblicazione_diretta">
                            pubblicazione_diretta (trusted partner)
                          </option>
                        </select>
                      </div>
                    </div>

                    <div className="form-group">
                      <label htmlFor="p-note" className="field-label">
                        Note verifica (visura, referenti, esito telefonata/PEC)
                      </label>
                      <textarea
                        id="p-note"
                        className="input"
                        rows={2}
                        value={noteVerifica}
                        onChange={(e) => setNoteVerifica(e.target.value)}
                        placeholder="Es. Riscontro PEC ricevuto con codice verifica..."
                      />
                    </div>

                    <label className="checkbox-inline">
                      <input
                        type="checkbox"
                        checked={approvaNegoziBulk}
                        onChange={(e) => setApprovaNegoziBulk(e.target.checked)}
                      />
                      Approva automaticamente tutti i punti vendita richiesti quando si approva il partner
                    </label>

                    <div className="action-bar">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyPartner}
                        onClick={() => void handleVerificaPartner('verificato')}
                      >
                        <CheckCircle2 size={16} />
                        Approva (Verificato)
                      </button>

                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyPartner}
                        onClick={() => void handleVerificaPartner('in_verifica')}
                      >
                        Segna In verifica
                      </button>

                      <button
                        type="button"
                        className="btn btn-warn"
                        disabled={busyPartner}
                        onClick={() => void handleVerificaPartner('sospeso')}
                      >
                        <Ban size={15} />
                        Sospendi
                      </button>

                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={busyPartner}
                        onClick={() => void handleVerificaPartner('rifiutato')}
                      >
                        <XCircle size={15} />
                        Rifiuta
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 2: CHIAVI API */}
      {subTab === 'chiavi' && (
        <div className="detail-stack">
          {generatedKey && (
            <div className="one-time-key-banner" role="alert">
              <div className="one-time-key-head">
                <div className="card-title-group">
                  <ShieldAlert size={20} />
                  <strong>
                    Nuova chiave API generata per {generatedKey.partnerNome}
                  </strong>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setGeneratedKey(null)}
                >
                  Ho salvato la chiave, chiudi
                </button>
              </div>
              <p>
                Copia subito questo segreto: nel database è stato salvato{' '}
                <strong>solo l&apos;hash SHA-256</strong>. Una volta chiuso questo avviso la
                chiave non sarà mai più recuperabile.
              </p>
              <div className="one-time-key-box">
                <code>{generatedKey.rawKey}</code>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleCopyRawKey()}
                >
                  <Copy size={14} />
                  {copiedKey ? 'Copiata!' : 'Copia'}
                </button>
              </div>
            </div>
          )}

          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <Plus size={18} />
                <h2>Emetti nuova chiave API partner</h2>
              </div>
              <span className="text-muted text-xs">
                Generazione <code>smk_live_</code> + 32 byte random nel browser, invio solo SHA-256
              </span>
            </div>

            {verifiedPartners.length === 0 ? (
              <div className="empty-state">
                Nessun partner in stato <code>verificato</code>. Verifica prima un partner nella
                scheda precedente.
              </div>
            ) : (
              <form className="key-form" onSubmit={(e) => void handleGenerateKey(e)}>
                <div className="form-group">
                  <label htmlFor="k-partner" className="field-label">
                    Partner verificato
                  </label>
                  <select
                    id="k-partner"
                    className="input"
                    value={keyPartnerId}
                    onChange={(e) => setKeyPartnerId(Number(e.target.value))}
                    required
                  >
                    {verifiedPartners.map((vp) => (
                      <option key={vp.id} value={vp.id}>
                        {vp.ragione_sociale} (P.IVA {vp.partita_iva})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="k-nome" className="field-label">
                    Etichetta chiave *
                  </label>
                  <input
                    id="k-nome"
                    type="text"
                    className="input"
                    placeholder="es. Gestionale Cassa Monte di Procida"
                    value={keyNome}
                    onChange={(e) => setKeyNome(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="k-scade" className="field-label">
                    Scadenza (opzionale)
                  </label>
                  <input
                    id="k-scade"
                    type="date"
                    className="input"
                    value={keyScadenza}
                    onChange={(e) => setKeyScadenza(e.target.value)}
                  />
                </div>

                <div className="key-form-submit">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={busyKey || !keyNome.trim()}
                  >
                    <KeyRound size={15} />
                    Genera Chiave API
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2>Elenco chiavi API emesse ({chiaviApi.length})</h2>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Partner</th>
                    <th>Nome chiave</th>
                    <th>Prefisso</th>
                    <th>Stato</th>
                    <th>Creata il</th>
                    <th>Ultimo uso</th>
                    <th>Scadenza</th>
                    <th>Azione</th>
                  </tr>
                </thead>
                <tbody>
                  {chiaviApi.map((k) => {
                    const owner = partner.find((p) => p.id === k.partner_id);
                    return (
                      <tr key={k.id}>
                        <td>{owner?.ragione_sociale ?? `Partner #${k.partner_id}`}</td>
                        <td>
                          <strong>{k.nome}</strong>
                        </td>
                        <td>
                          <code>{k.prefisso}…</code>
                        </td>
                        <td>
                          <span className={`badge ${k.attiva ? 'badge-ok' : 'badge-fail'}`}>
                            {k.attiva ? 'attiva' : 'revocata'}
                          </span>
                        </td>
                        <td className="text-nowrap text-sm">
                          {new Date(k.creata_il).toLocaleDateString('it-IT')}
                        </td>
                        <td className="text-nowrap text-sm">
                          {k.ultimo_uso_il
                            ? new Date(k.ultimo_uso_il).toLocaleString('it-IT', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Mai usata'}
                        </td>
                        <td className="text-nowrap text-sm">
                          {k.scade_il
                            ? new Date(k.scade_il).toLocaleDateString('it-IT')
                            : 'Senza scadenza'}
                        </td>
                        <td>
                          {k.attiva ? (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => void revocaChiaveApi(k.id)}
                            >
                              Revoca
                            </button>
                          ) : (
                            <span className="text-muted text-xs">
                              Revocata{' '}
                              {k.revocata_il
                                ? new Date(k.revocata_il).toLocaleDateString('it-IT')
                                : ''}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {chiaviApi.length === 0 && (
                    <tr>
                      <td colSpan={8} className="empty-cell">
                        Nessuna chiave API registrata.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 3: CODA INVII PARTNER */}
      {subTab === 'invii' && (
        <section className="detail-stack">
          {inviiPartner.length === 0 ? (
            <div className="card empty-state">
              <CheckCircle2 size={28} className="text-ok" />
              <p>Coda invii partner vuota.</p>
            </div>
          ) : (
            inviiPartner.map((invio) => {
              const selectedProd =
                invio.id in prodOverrideByInvio
                  ? prodOverrideByInvio[invio.id]
                  : invio.prodotto_id;
              const isBusy = busyInvioId === invio.id;
              const rowErr = invioErrors[invio.id];

              return (
                <div key={invio.id} className="card">
                  <div className="card-header">
                    <div>
                      <div className="queue-item-top">
                        <span className="chain-tag">{invio.catena_id.toUpperCase()}</span>
                        <strong>{invio.negozio_nome}</strong>
                        <span className="text-muted text-sm">({invio.comune})</span>
                        <span className="badge badge-warn">{invio.stato}</span>
                      </div>
                      <h2 style={{ marginTop: 6 }}>{invio.descrizione}</h2>
                      <div className="text-muted text-xs">
                        Inviato da {invio.ragione_sociale} (P.IVA {invio.partita_iva}) ·{' '}
                        {new Date(invio.creato_il).toLocaleString('it-IT')}
                      </div>
                    </div>

                    <div className="invio-price-box">
                      <div className="invio-price">€ {Number(invio.prezzo).toFixed(2)}</div>
                      {invio.prezzo_prima !== null && (
                        <div className="invio-old-price">
                          € {Number(invio.prezzo_prima).toFixed(2)}
                        </div>
                      )}
                      {invio.solo_con_carta && (
                        <span className="badge badge-info">Solo con carta</span>
                      )}
                    </div>
                  </div>

                  <div className="invio-meta-row">
                    <span>
                      Validità: <strong>{invio.valida_dal}</strong> →{' '}
                      <strong>{invio.valida_al}</strong>
                    </span>
                    {invio.ean && (
                      <span>
                        EAN: <code>{invio.ean}</code>
                      </span>
                    )}
                    {invio.condizioni && <span>Condizioni: {invio.condizioni}</span>}
                    <a
                      href={invio.url_fonte}
                      target="_blank"
                      rel="noreferrer"
                      className="link-external"
                    >
                      Fonte partner <ExternalLink size={13} />
                    </a>
                  </div>

                  <div style={{ margin: '12px 0' }}>
                    <ControlliPills controlli={invio.controlli} />
                  </div>

                  {rowErr && (
                    <div className="alert alert-error" role="alert">
                      <AlertTriangle size={16} />
                      <span className="alert-text">{rowErr}</span>
                    </div>
                  )}

                  <div className="invio-actions-grid">
                    <ProductSelector
                      prodotti={prodotti}
                      value={selectedProd}
                      onChange={(pid) =>
                        setProdOverrideByInvio((prev) => ({ ...prev, [invio.id]: pid }))
                      }
                      compact
                    />

                    <div className="invio-buttons">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={isBusy}
                        onClick={() =>
                          void handleApprovaInvio(invio.id, invio.prodotto_id)
                        }
                      >
                        <Check size={16} />
                        Approva e Pubblica
                      </button>

                      <div className="discard-group">
                        <input
                          type="text"
                          className="input input-sm"
                          placeholder="Motivo rifiuto..."
                          value={rejectReasonByInvio[invio.id] ?? ''}
                          onChange={(e) =>
                            setRejectReasonByInvio((prev) => ({
                              ...prev,
                              [invio.id]: e.target.value,
                            }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={isBusy}
                          onClick={() => void handleRifiutaInvio(invio.id)}
                        >
                          <XCircle size={15} />
                          Rifiuta
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </section>
      )}
    </div>
  );
}
