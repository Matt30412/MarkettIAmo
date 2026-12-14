import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  DEMO_CATENE,
  DEMO_CHIAVI_API,
  DEMO_CODA_INVII_PARTNER,
  DEMO_CODA_REVISIONE,
  DEMO_CODA_SEGNALAZIONI,
  DEMO_GRUPPI,
  DEMO_NEGOZI,
  DEMO_PARTNER,
  DEMO_PARTNER_NEGOZI,
  DEMO_PRODOTTI,
  DEMO_VOLANTINI,
} from './demoData';
import {
  generatePartnerApiKey,
  isSupabaseConfigured,
  sha256Hex,
  supabase,
} from './supabase';
import type {
  Catena,
  ChiaveApiPartner,
  CodaInvioPartner,
  CodaRevisioneRiga,
  CodaSegnalazione,
  Gruppo,
  LivelloFiducia,
  MetodoVerifica,
  Negozio,
  PartnerNegozio,
  PartnerSupermercato,
  Prodotto,
  StatoPartner,
  Volantino,
} from './types';

export interface ApprovaRigaInput {
  rigaId: number;
  prodottoId: number;
  descrizione: string;
  prezzo: number;
  prezzoPrima: number | null;
  soloConCarta: boolean;
  condizioni: string;
  validaDal: string;
  validaAl: string;
  salvaAlias: boolean;
}

export interface VerificaPartnerInput {
  partnerId: number;
  stato: StatoPartner;
  livelloFiducia: LivelloFiducia;
  metodoVerifica: MetodoVerifica | null;
  note: string;
  approvaNegozi: boolean;
}

export interface GeneratedKeyResult {
  chiaveId: number;
  rawKey: string;
  prefisso: string;
  partnerNome: string;
}

interface AdminDataContextValue {
  demoMode: boolean;
  loading: boolean;
  error: string | null;
  notice: string | null;
  clearNotice: () => void;
  clearError: () => void;
  refreshAll: () => Promise<void>;

  catene: Catena[];
  gruppi: Gruppo[];
  prodotti: Prodotto[];
  negozi: Negozio[];
  volantini: Volantino[];
  righeRevisione: CodaRevisioneRiga[];
  segnalazioni: CodaSegnalazione[];
  partner: PartnerSupermercato[];
  partnerNegozi: PartnerNegozio[];
  chiaviApi: ChiaveApiPartner[];
  inviiPartner: CodaInvioPartner[];

  approvaRiga: (input: ApprovaRigaInput) => Promise<number>;
  scartaRiga: (rigaId: number, nota: string) => Promise<void>;
  risolviSegnalazione: (
    segnalazioneId: number,
    esito: 'in_verifica' | 'confermata' | 'respinta',
    nota: string,
  ) => Promise<void>;
  verificaPartner: (input: VerificaPartnerInput) => Promise<void>;
  togglePartnerNegozio: (
    partnerId: number,
    negozioId: number,
    approvato: boolean,
  ) => Promise<void>;
  generaChiaveApi: (
    partnerId: number,
    nome: string,
    scadeIl: string | null,
  ) => Promise<GeneratedKeyResult>;
  revocaChiaveApi: (chiaveId: number) => Promise<void>;
  approvaInvioPartner: (invioId: number, prodottoId: number | null) => Promise<number>;
  rifiutaInvioPartner: (invioId: number, motivo: string) => Promise<void>;
}

const AdminDataContext = createContext<AdminDataContextValue | null>(null);

export function AdminDataProvider({
  demoMode,
  userId,
  children,
}: {
  demoMode: boolean;
  userId: string | null;
  children: ReactNode;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [catene, setCatene] = useState<Catena[]>(() => (demoMode ? DEMO_CATENE : []));
  const [gruppi, setGruppi] = useState<Gruppo[]>(() => (demoMode ? DEMO_GRUPPI : []));
  const [prodotti, setProdotti] = useState<Prodotto[]>(() => (demoMode ? DEMO_PRODOTTI : []));
  const [negozi, setNegozi] = useState<Negozio[]>(() => (demoMode ? DEMO_NEGOZI : []));
  const [volantini, setVolantini] = useState<Volantino[]>(() => (demoMode ? DEMO_VOLANTINI : []));
  const [righeRevisione, setRigheRevisione] = useState<CodaRevisioneRiga[]>(() =>
    demoMode ? DEMO_CODA_REVISIONE : [],
  );
  const [segnalazioni, setSegnalazioni] = useState<CodaSegnalazione[]>(() =>
    demoMode ? DEMO_CODA_SEGNALAZIONI : [],
  );
  const [partner, setPartner] = useState<PartnerSupermercato[]>(() =>
    demoMode ? DEMO_PARTNER : [],
  );
  const [partnerNegozi, setPartnerNegozi] = useState<PartnerNegozio[]>(() =>
    demoMode ? DEMO_PARTNER_NEGOZI : [],
  );
  const [chiaviApi, setChiaviApi] = useState<ChiaveApiPartner[]>(() =>
    demoMode ? DEMO_CHIAVI_API : [],
  );
  const [inviiPartner, setInviiPartner] = useState<CodaInvioPartner[]>(() =>
    demoMode ? DEMO_CODA_INVII_PARTNER : [],
  );

  const loadDemoData = useCallback(() => {
    setCatene(DEMO_CATENE);
    setGruppi(DEMO_GRUPPI);
    setProdotti(DEMO_PRODOTTI);
    setNegozi(DEMO_NEGOZI);
    setVolantini(DEMO_VOLANTINI);
    setRigheRevisione(DEMO_CODA_REVISIONE);
    setSegnalazioni(DEMO_CODA_SEGNALAZIONI);
    setPartner(DEMO_PARTNER);
    setPartnerNegozi(DEMO_PARTNER_NEGOZI);
    setChiaviApi(DEMO_CHIAVI_API);
    setInviiPartner(DEMO_CODA_INVII_PARTNER);
  }, []);

  const refreshAll = useCallback(async () => {
    if (demoMode || !isSupabaseConfigured || !supabase) {
      loadDemoData();
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [
        cateneRes,
        gruppiRes,
        prodottiRes,
        negoziRes,
        volantiniRes,
        righeRes,
        segnRes,
        partnerRes,
        pnRes,
        chiaviRes,
        inviiRes,
      ] = await Promise.all([
        supabase.from('catene').select('id, nome, sito, pagina_volantini, attiva').order('nome'),
        supabase.from('gruppi').select('id, nome, unita').order('nome'),
        supabase
          .from('prodotti')
          .select('id, gruppo_id, marca, nome, quantita, formato, ean')
          .order('nome'),
        supabase
          .from('negozi')
          .select('id, catena_id, zona_volantino_id, nome, indirizzo, comune, fonte_anagrafica, id_esterno, attivo')
          .order('nome'),
        supabase
          .from('volantini')
          .select(
            'id, catena_id, zona_volantino_id, titolo, url_fonte, url_pdf, hash_pdf, valido_dal, valido_al, stato, errore, tentativi, scoperto_il, pubblicato_il',
          )
          .order('scoperto_il', { ascending: false })
          .limit(40),
        supabase.from('coda_revisione_righe').select('*').order('id', { ascending: true }),
        supabase
          .from('coda_segnalazioni')
          .select('*')
          .order('creata_il', { ascending: false }),
        supabase
          .from('partner_supermercati')
          .select('*')
          .order('creato_il', { ascending: false }),
        supabase
          .from('partner_negozi')
          .select('partner_id, negozio_id, approvato, approvato_da, approvato_il'),
        supabase
          .from('chiavi_api_partner')
          .select('*')
          .order('creata_il', { ascending: false }),
        supabase
          .from('coda_invii_partner')
          .select('*')
          .order('creato_il', { ascending: true }),
      ]);

      const firstError =
        cateneRes.error ||
        gruppiRes.error ||
        prodottiRes.error ||
        negoziRes.error ||
        volantiniRes.error ||
        righeRes.error ||
        segnRes.error ||
        partnerRes.error ||
        pnRes.error ||
        chiaviRes.error ||
        inviiRes.error;

      if (firstError) {
        throw firstError;
      }

      const gruppiList = (gruppiRes.data ?? []) as Gruppo[];
      const gruppiMap = new Map(gruppiList.map((g) => [g.id, g]));
      const prodottiList = ((prodottiRes.data ?? []) as Prodotto[]).map((p) => ({
        ...p,
        gruppo: gruppiMap.get(p.gruppo_id),
      }));

      const negoziList = (negoziRes.data ?? []) as Negozio[];
      const negoziMap = new Map(negoziList.map((n) => [n.id, n]));
      const pnList = ((pnRes.data ?? []) as PartnerNegozio[]).map((pn) => ({
        ...pn,
        negozio: negoziMap.get(pn.negozio_id),
      }));

      setCatene((cateneRes.data ?? []) as Catena[]);
      setGruppi(gruppiList);
      setProdotti(prodottiList);
      setNegozi(negoziList);
      setVolantini((volantiniRes.data ?? []) as Volantino[]);
      setRigheRevisione((righeRes.data ?? []) as CodaRevisioneRiga[]);
      setSegnalazioni((segnRes.data ?? []) as CodaSegnalazione[]);
      setPartner((partnerRes.data ?? []) as PartnerSupermercato[]);
      setPartnerNegozi(pnList);
      setChiaviApi((chiaviRes.data ?? []) as ChiaveApiPartner[]);
      setInviiPartner((inviiRes.data ?? []) as CodaInvioPartner[]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Errore durante il caricamento dati';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [demoMode, loadDemoData]);

  useEffect(() => {
    if (demoMode || userId) {
      void refreshAll();
    }
  }, [demoMode, userId, refreshAll]);

  const approvaRiga = useCallback(
    async (input: ApprovaRigaInput): Promise<number> => {
      setError(null);
      if (demoMode || !supabase) {
        const fakeOffertaId = 9100 + input.rigaId;
        setRigheRevisione((prev) => prev.filter((r) => r.id !== input.rigaId));
        setNotice(
          `Riga #${input.rigaId} approvata e pubblicata (offerta #${fakeOffertaId})${
            input.salvaAlias ? ' con salvataggio alias catena' : ''
          }.`,
        );
        return fakeOffertaId;
      }

      const { data, error: rpcError } = await supabase.rpc('approva_riga_estratta', {
        p_riga_id: input.rigaId,
        p_prodotto_id: input.prodottoId,
        p_descrizione: input.descrizione,
        p_prezzo: input.prezzo,
        p_prezzo_prima: input.prezzoPrima,
        p_solo_con_carta: input.soloConCarta,
        p_condizioni: input.condizioni.trim() || null,
        p_valida_dal: input.validaDal || null,
        p_valida_al: input.validaAl || null,
        p_salva_alias: input.salvaAlias,
      });

      if (rpcError) {
        setError(rpcError.message);
        throw rpcError;
      }

      setRigheRevisione((prev) => prev.filter((r) => r.id !== input.rigaId));
      setNotice(`Riga #${input.rigaId} approvata e pubblicata (offerta #${String(data)}).`);
      return Number(data);
    },
    [demoMode],
  );

  const scartaRiga = useCallback(
    async (rigaId: number, nota: string): Promise<void> => {
      setError(null);
      if (demoMode || !supabase) {
        setRigheRevisione((prev) => prev.filter((r) => r.id !== rigaId));
        setNotice(`Riga #${rigaId} scartata${nota.trim() ? ` (${nota.trim()})` : ''}.`);
        return;
      }

      const { error: rpcError } = await supabase.rpc('scarta_riga_estratta', {
        p_riga_id: rigaId,
        p_nota: nota.trim() || null,
      });

      if (rpcError) {
        setError(rpcError.message);
        throw rpcError;
      }

      setRigheRevisione((prev) => prev.filter((r) => r.id !== rigaId));
      setNotice(`Riga #${rigaId} scartata.`);
    },
    [demoMode],
  );

  const risolviSegnalazione = useCallback(
    async (
      segnalazioneId: number,
      esito: 'in_verifica' | 'confermata' | 'respinta',
      nota: string,
    ): Promise<void> => {
      setError(null);
      if (demoMode || !supabase) {
        if (esito === 'in_verifica') {
          setSegnalazioni((prev) =>
            prev.map((s) => (s.id === segnalazioneId ? { ...s, stato: 'in_verifica' } : s)),
          );
          setNotice(`Segnalazione #${segnalazioneId} impostata "In verifica".`);
        } else {
          setSegnalazioni((prev) => prev.filter((s) => s.id !== segnalazioneId));
          setNotice(
            esito === 'confermata'
              ? `Segnalazione #${segnalazioneId} confermata: offerta nascosta e versione dati incrementata.`
              : `Segnalazione #${segnalazioneId} respinta.`,
          );
        }
        return;
      }

      const { error: rpcError } = await supabase.rpc('risolvi_segnalazione', {
        p_segnalazione_id: segnalazioneId,
        p_esito: esito,
        p_nota: nota.trim() || null,
      });

      if (rpcError) {
        setError(rpcError.message);
        throw rpcError;
      }

      await refreshAll();
      setNotice(`Segnalazione #${segnalazioneId} aggiornata (${esito}).`);
    },
    [demoMode, refreshAll],
  );

  const verificaPartner = useCallback(
    async (input: VerificaPartnerInput): Promise<void> => {
      setError(null);
      if (demoMode || !supabase) {
        const now = new Date().toISOString();
        setPartner((prev) =>
          prev.map((p) =>
            p.id === input.partnerId
              ? {
                  ...p,
                  stato: input.stato,
                  livello_fiducia: input.livelloFiducia,
                  metodo_verifica: input.metodoVerifica ?? p.metodo_verifica,
                  note_verifica: input.note.trim() || p.note_verifica,
                  verificato_da: input.stato === 'verificato' ? 'admin-demo' : p.verificato_da,
                  verificato_il: input.stato === 'verificato' ? now : p.verificato_il,
                }
              : p,
          ),
        );

        if (input.stato === 'verificato' && input.approvaNegozi) {
          setPartnerNegozi((prev) =>
            prev.map((pn) =>
              pn.partner_id === input.partnerId && !pn.approvato
                ? { ...pn, approvato: true, approvato_da: 'admin-demo', approvato_il: now }
                : pn,
            ),
          );
        } else if (input.stato === 'sospeso' || input.stato === 'rifiutato') {
          setChiaviApi((prev) =>
            prev.map((k) =>
              k.partner_id === input.partnerId && k.attiva
                ? { ...k, attiva: false, revocata_da: 'admin-demo', revocata_il: now }
                : k,
            ),
          );
        }
        setNotice(`Partner #${input.partnerId} aggiornato a "${input.stato}".`);
        return;
      }

      const { error: rpcError } = await supabase.rpc('verifica_partner', {
        p_partner_id: input.partnerId,
        p_stato: input.stato,
        p_livello_fiducia: input.livelloFiducia,
        p_metodo_verifica: input.metodoVerifica,
        p_note: input.note.trim() || null,
        p_approva_negozi: input.approvaNegozi,
      });

      if (rpcError) {
        setError(rpcError.message);
        throw rpcError;
      }

      await refreshAll();
      setNotice(`Partner #${input.partnerId} aggiornato a "${input.stato}".`);
    },
    [demoMode, refreshAll],
  );

  const togglePartnerNegozio = useCallback(
    async (partnerId: number, negozioId: number, approvato: boolean): Promise<void> => {
      setError(null);
      const now = new Date().toISOString();
      if (demoMode || !supabase) {
        setPartnerNegozi((prev) =>
          prev.map((pn) =>
            pn.partner_id === partnerId && pn.negozio_id === negozioId
              ? {
                  ...pn,
                  approvato,
                  approvato_da: approvato ? 'admin-demo' : null,
                  approvato_il: approvato ? now : null,
                }
              : pn,
          ),
        );
        setNotice(
          `Negozio #${negozioId} ${approvato ? 'approvato' : 'rimosso dall’approvazione'} per il partner #${partnerId}.`,
        );
        return;
      }

      const { error: updError } = await supabase
        .from('partner_negozi')
        .update({
          approvato,
          approvato_da: approvato ? userId : null,
          approvato_il: approvato ? now : null,
        })
        .eq('partner_id', partnerId)
        .eq('negozio_id', negozioId);

      if (updError) {
        setError(updError.message);
        throw updError;
      }

      setPartnerNegozi((prev) =>
        prev.map((pn) =>
          pn.partner_id === partnerId && pn.negozio_id === negozioId
            ? { ...pn, approvato, approvato_da: approvato ? userId : null, approvato_il: approvato ? now : null }
            : pn,
        ),
      );
      setNotice(`Negozio #${negozioId} aggiornato.`);
    },
    [demoMode, userId],
  );

  const generaChiaveApi = useCallback(
    async (
      partnerId: number,
      nome: string,
      scadeIl: string | null,
    ): Promise<GeneratedKeyResult> => {
      setError(null);
      const targetPartner = partner.find((p) => p.id === partnerId);
      if (!targetPartner || targetPartner.stato !== 'verificato') {
        const err = new Error('Solo i partner in stato "verificato" possono ricevere una chiave API.');
        setError(err.message);
        throw err;
      }

      const { rawKey, prefisso } = generatePartnerApiKey();
      const hashChiave = await sha256Hex(rawKey);

      if (demoMode || !supabase) {
        const newId = Date.now();
        const nuovaChiave: ChiaveApiPartner = {
          id: newId,
          partner_id: partnerId,
          nome: nome.trim(),
          prefisso,
          hash_chiave: hashChiave,
          attiva: true,
          scade_il: scadeIl,
          ultimo_uso_il: null,
          creata_da: 'admin-demo',
          creata_il: new Date().toISOString(),
          revocata_da: null,
          revocata_il: null,
        };
        setChiaviApi((prev) => [nuovaChiave, ...prev]);
        setNotice(`Chiave API "${nome.trim()}" registrata (solo SHA-256 salvato).`);
        return {
          chiaveId: newId,
          rawKey,
          prefisso,
          partnerNome: targetPartner.ragione_sociale,
        };
      }

      const { data, error: rpcError } = await supabase.rpc('registra_chiave_api_partner', {
        p_partner_id: partnerId,
        p_nome: nome.trim(),
        p_prefisso: prefisso,
        p_hash_chiave: hashChiave,
        p_scade_il: scadeIl || null,
      });

      if (rpcError) {
        setError(rpcError.message);
        throw rpcError;
      }

      await refreshAll();
      return {
        chiaveId: Number(data),
        rawKey,
        prefisso,
        partnerNome: targetPartner.ragione_sociale,
      };
    },
    [demoMode, partner, refreshAll],
  );

  const revocaChiaveApi = useCallback(
    async (chiaveId: number): Promise<void> => {
      setError(null);
      if (demoMode || !supabase) {
        const now = new Date().toISOString();
        setChiaviApi((prev) =>
          prev.map((k) =>
            k.id === chiaveId
              ? { ...k, attiva: false, revocata_da: 'admin-demo', revocata_il: now }
              : k,
          ),
        );
        setNotice(`Chiave API #${chiaveId} revocata.`);
        return;
      }

      const { error: rpcError } = await supabase.rpc('revoca_chiave_api_partner', {
        p_chiave_id: chiaveId,
      });

      if (rpcError) {
        setError(rpcError.message);
        throw rpcError;
      }

      await refreshAll();
      setNotice(`Chiave API #${chiaveId} revocata.`);
    },
    [demoMode, refreshAll],
  );

  const approvaInvioPartner = useCallback(
    async (invioId: number, prodottoId: number | null): Promise<number> => {
      setError(null);
      if (demoMode || !supabase) {
        const target = inviiPartner.find((i) => i.id === invioId);
        const resolvedProd = prodottoId ?? target?.prodotto_id ?? null;
        if (!resolvedProd) {
          const err = new Error(
            'Serve associare un prodotto del catalogo (prodotto_id) prima di pubblicare.',
          );
          setError(err.message);
          throw err;
        }
        const fakeOffertaId = 9500 + invioId;
        setInviiPartner((prev) => prev.filter((i) => i.id !== invioId));
        setNotice(`Invio partner #${invioId} approvato e pubblicato (offerta #${fakeOffertaId}).`);
        return fakeOffertaId;
      }

      const { data, error: rpcError } = await supabase.rpc('approva_invio_partner', {
        p_invio_id: invioId,
        p_prodotto_id: prodottoId,
      });

      if (rpcError) {
        setError(rpcError.message);
        throw rpcError;
      }

      setInviiPartner((prev) => prev.filter((i) => i.id !== invioId));
      setNotice(`Invio partner #${invioId} approvato e pubblicato (offerta #${String(data)}).`);
      return Number(data);
    },
    [demoMode, inviiPartner],
  );

  const rifiutaInvioPartner = useCallback(
    async (invioId: number, motivo: string): Promise<void> => {
      setError(null);
      if (demoMode || !supabase) {
        setInviiPartner((prev) => prev.filter((i) => i.id !== invioId));
        setNotice(`Invio partner #${invioId} rifiutato (${motivo.trim()}).`);
        return;
      }

      const { error: rpcError } = await supabase.rpc('rifiuta_invio_partner', {
        p_invio_id: invioId,
        p_motivo: motivo.trim(),
      });

      if (rpcError) {
        setError(rpcError.message);
        throw rpcError;
      }

      setInviiPartner((prev) => prev.filter((i) => i.id !== invioId));
      setNotice(`Invio partner #${invioId} rifiutato.`);
    },
    [demoMode],
  );

  return (
    <AdminDataContext.Provider
      value={{
        demoMode,
        loading,
        error,
        notice,
        clearNotice: () => setNotice(null),
        clearError: () => setError(null),
        refreshAll,
        catene,
        gruppi,
        prodotti,
        negozi,
        volantini,
        righeRevisione,
        segnalazioni,
        partner,
        partnerNegozi,
        chiaviApi,
        inviiPartner,
        approvaRiga,
        scartaRiga,
        risolviSegnalazione,
        verificaPartner,
        togglePartnerNegozio,
        generaChiaveApi,
        revocaChiaveApi,
        approvaInvioPartner,
        rifiutaInvioPartner,
      }}
    >
      {children}
    </AdminDataContext.Provider>
  );
}

export function useAdminData(): AdminDataContextValue {
  const ctx = useContext(AdminDataContext);
  if (!ctx) {
    throw new Error('useAdminData deve essere usato dentro AdminDataProvider');
  }
  return ctx;
}
