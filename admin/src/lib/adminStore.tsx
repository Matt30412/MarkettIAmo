import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { caricaDati, DATI_VUOTI, type DatiAdmin } from './caricaDati';
import { DATI_DEMO } from './demoData';
import { generatePartnerApiKey, sha256Hex, supabase } from './supabase';
import type {
  LivelloFiducia,
  MetodoVerifica,
  PartnerNegozio,
  StatoPartner,
} from './types';
import { messaggioErrore } from './util';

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

export type EsitoSegnalazione = 'in_verifica' | 'confermata' | 'respinta';

/**
 * Le azioni non lanciano mai: se falliscono mostrano il messaggio in cima alla pagina
 * e rispondono `false` (o `null`).
 */
interface AdminDataContextValue extends DatiAdmin {
  demoMode: boolean;
  loading: boolean;
  error: string | null;
  notice: string | null;
  clearNotice: () => void;
  clearError: () => void;
  refreshAll: () => Promise<void>;

  approvaRiga: (input: ApprovaRigaInput) => Promise<boolean>;
  scartaRiga: (rigaId: number, nota: string) => Promise<boolean>;
  risolviSegnalazione: (
    segnalazioneId: number,
    esito: EsitoSegnalazione,
    nota: string,
  ) => Promise<boolean>;
  verificaPartner: (input: VerificaPartnerInput) => Promise<boolean>;
  togglePartnerNegozio: (
    partnerId: number,
    negozioId: number,
    approvato: boolean,
  ) => Promise<boolean>;
  generaChiaveApi: (
    partnerId: number,
    nome: string,
    scadeIl: string | null,
  ) => Promise<GeneratedKeyResult | null>;
  revocaChiaveApi: (chiaveId: number) => Promise<boolean>;
  approvaInvioPartner: (invioId: number, prodottoId: number) => Promise<boolean>;
  rifiutaInvioPartner: (invioId: number, motivo: string) => Promise<boolean>;
}

const AdminDataContext = createContext<AdminDataContextValue | null>(null);

const ADMIN_DEMO = 'admin-demo';

/** Elemento già lavorato da un altro admin (55000) o non più presente (P0002). */
const CODICI_CODA_SUPERATA = new Set(['55000', 'P0002']);

function senzaId<T extends { id: number }>(righe: T[], id: number): T[] {
  return righe.filter((riga) => riga.id !== id);
}

async function chiamaRpc(
  client: SupabaseClient,
  funzione: string,
  parametri: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await client.rpc(funzione, parametri);
  if (error) throw error;
  return data;
}

interface Azione {
  /** Scrittura sul database. In Modalità Demo non viene chiamata. */
  scrivi: (client: SupabaseClient) => Promise<unknown>;
  /** Come cambiano le liste sullo schermo. */
  aggiorna: (dati: DatiAdmin) => DatiAdmin;
  /** Dopo la scrittura rilegge tutto: serve quando il database cambia anche altre righe. */
  ricarica?: boolean;
  avviso: string;
}

export function AdminDataProvider({
  demoMode,
  userId,
  children,
}: {
  demoMode: boolean;
  userId: string | null;
  children: ReactNode;
}) {
  const client = demoMode ? null : supabase;
  const [dati, setDati] = useState<DatiAdmin>(client ? DATI_VUOTI : DATI_DEMO);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const ultimaLettura = useRef(0);

  /** Rilegge tutte le liste. Se nel frattempo ne parte un'altra, vince la più recente. */
  const leggi = useCallback(async () => {
    if (!client) {
      setDati(DATI_DEMO);
      return;
    }
    const lettura = ++ultimaLettura.current;
    setLoading(true);
    try {
      const nuovi = await caricaDati(client);
      if (lettura === ultimaLettura.current) setDati(nuovi);
    } catch (err) {
      if (lettura === ultimaLettura.current) {
        setError(messaggioErrore(err, 'Errore durante il caricamento dati.'));
      }
    } finally {
      if (lettura === ultimaLettura.current) setLoading(false);
    }
  }, [client]);

  const refreshAll = useCallback(async () => {
    setError(null);
    await leggi();
  }, [leggi]);

  useEffect(() => {
    if (demoMode || userId) void refreshAll();
  }, [demoMode, userId, refreshAll]);

  const esegui = useCallback(
    async ({ scrivi, aggiorna, ricarica, avviso }: Azione): Promise<boolean> => {
      setError(null);
      setNotice(null);
      try {
        if (client) await scrivi(client);
      } catch (err) {
        setError(messaggioErrore(err, 'Operazione non riuscita. Riprova.'));
        const codice = (err as { code?: string } | null)?.code;
        if (codice && CODICI_CODA_SUPERATA.has(codice)) await leggi();
        return false;
      }
      setDati(aggiorna);
      setNotice(avviso);
      if (client && ricarica) await leggi();
      return true;
    },
    [client, leggi],
  );

  const azioni = useMemo(() => {
    const autore = client ? userId : ADMIN_DEMO;

    return {
      approvaRiga: (input: ApprovaRigaInput) =>
        esegui({
          scrivi: (db) =>
            chiamaRpc(db, 'approva_riga_estratta', {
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
            }),
          aggiorna: (d) => ({ ...d, righeRevisione: senzaId(d.righeRevisione, input.rigaId) }),
          avviso: `Riga #${input.rigaId} approvata e pubblicata.`,
        }),

      scartaRiga: (rigaId: number, nota: string) =>
        esegui({
          scrivi: (db) =>
            chiamaRpc(db, 'scarta_riga_estratta', {
              p_riga_id: rigaId,
              p_nota: nota.trim() || null,
            }),
          aggiorna: (d) => ({ ...d, righeRevisione: senzaId(d.righeRevisione, rigaId) }),
          avviso: `Riga #${rigaId} scartata.`,
        }),

      risolviSegnalazione: (segnalazioneId: number, esito: EsitoSegnalazione, nota: string) =>
        esegui({
          scrivi: (db) =>
            chiamaRpc(db, 'risolvi_segnalazione', {
              p_segnalazione_id: segnalazioneId,
              p_esito: esito,
              p_nota: nota.trim() || null,
            }),
          aggiorna: (d) => ({
            ...d,
            segnalazioni:
              esito === 'in_verifica'
                ? d.segnalazioni.map((s) =>
                    s.id === segnalazioneId ? { ...s, stato: esito } : s,
                  )
                : senzaId(d.segnalazioni, segnalazioneId),
          }),
          ricarica: true,
          avviso:
            esito === 'in_verifica'
              ? `Segnalazione #${segnalazioneId} in verifica.`
              : esito === 'confermata'
                ? `Segnalazione #${segnalazioneId} confermata: l'offerta è stata nascosta.`
                : `Segnalazione #${segnalazioneId} respinta.`,
        }),

      verificaPartner: (input: VerificaPartnerInput) =>
        esegui({
          scrivi: (db) =>
            chiamaRpc(db, 'verifica_partner', {
              p_partner_id: input.partnerId,
              p_stato: input.stato,
              p_livello_fiducia: input.livelloFiducia,
              p_metodo_verifica: input.metodoVerifica,
              p_note: input.note.trim() || null,
              p_approva_negozi: input.approvaNegozi,
            }),
          aggiorna: (d) => applicaVerificaPartner(d, input, autore),
          ricarica: true,
          avviso: `Partner #${input.partnerId} aggiornato a "${input.stato}".`,
        }),

      togglePartnerNegozio: (partnerId: number, negozioId: number, approvato: boolean) => {
        const modifica: Pick<PartnerNegozio, 'approvato' | 'approvato_da' | 'approvato_il'> = {
          approvato,
          approvato_da: approvato ? autore : null,
          approvato_il: approvato ? new Date().toISOString() : null,
        };
        return esegui({
          scrivi: async (db) => {
            // Senza `select` una modifica che non tocca nessuna riga sembrerebbe riuscita.
            const { data, error: errore } = await db
              .from('partner_negozi')
              .update(modifica)
              .eq('partner_id', partnerId)
              .eq('negozio_id', negozioId)
              .select('negozio_id');
            if (errore) throw errore;
            if (!data?.length) throw new Error('Negozio non trovato: aggiorna la pagina.');
          },
          aggiorna: (d) => ({
            ...d,
            partnerNegozi: d.partnerNegozi.map((pn) =>
              pn.partner_id === partnerId && pn.negozio_id === negozioId
                ? { ...pn, ...modifica }
                : pn,
            ),
          }),
          avviso: `Negozio #${negozioId} ${approvato ? 'approvato' : 'non più approvato'} per il partner #${partnerId}.`,
        });
      },

      revocaChiaveApi: (chiaveId: number) =>
        esegui({
          scrivi: (db) => chiamaRpc(db, 'revoca_chiave_api_partner', { p_chiave_id: chiaveId }),
          aggiorna: (d) => ({
            ...d,
            chiaviApi: d.chiaviApi.map((k) =>
              k.id === chiaveId
                ? {
                    ...k,
                    attiva: false,
                    revocata_da: autore,
                    revocata_il: new Date().toISOString(),
                  }
                : k,
            ),
          }),
          avviso: `Chiave API #${chiaveId} revocata.`,
        }),

      approvaInvioPartner: (invioId: number, prodottoId: number) =>
        esegui({
          scrivi: (db) =>
            chiamaRpc(db, 'approva_invio_partner', {
              p_invio_id: invioId,
              p_prodotto_id: prodottoId,
            }),
          aggiorna: (d) => ({ ...d, inviiPartner: senzaId(d.inviiPartner, invioId) }),
          avviso: `Invio partner #${invioId} approvato e pubblicato.`,
        }),

      rifiutaInvioPartner: (invioId: number, motivo: string) =>
        esegui({
          scrivi: (db) =>
            chiamaRpc(db, 'rifiuta_invio_partner', {
              p_invio_id: invioId,
              p_motivo: motivo.trim(),
            }),
          aggiorna: (d) => ({ ...d, inviiPartner: senzaId(d.inviiPartner, invioId) }),
          avviso: `Invio partner #${invioId} rifiutato.`,
        }),
    };
  }, [client, esegui, userId]);

  const generaChiaveApi = useCallback(
    async (
      partnerId: number,
      nome: string,
      scadeIl: string | null,
    ): Promise<GeneratedKeyResult | null> => {
      const destinatario = dati.partner.find((p) => p.id === partnerId);
      if (destinatario?.stato !== 'verificato') {
        setError('Solo i partner in stato "verificato" possono ricevere una chiave API.');
        return null;
      }

      const { rawKey, prefisso } = generatePartnerApiKey();
      let hashChiave: string;
      try {
        hashChiave = await sha256Hex(rawKey);
      } catch {
        // I browser offrono la cifratura solo sulle pagine https (o su localhost).
        setError('Il browser non può generare la chiave: apri il pannello da un indirizzo https.');
        return null;
      }
      let chiaveId = Date.now();

      const riuscita = await esegui({
        scrivi: async (db) => {
          chiaveId = Number(
            await chiamaRpc(db, 'registra_chiave_api_partner', {
              p_partner_id: partnerId,
              p_nome: nome,
              p_prefisso: prefisso,
              p_hash_chiave: hashChiave,
              p_scade_il: scadeIl,
            }),
          );
        },
        aggiorna: (d) => ({
          ...d,
          chiaviApi: [
            {
              id: chiaveId,
              partner_id: partnerId,
              nome,
              prefisso,
              hash_chiave: hashChiave,
              attiva: true,
              scade_il: scadeIl,
              ultimo_uso_il: null,
              creata_da: client ? userId : ADMIN_DEMO,
              creata_il: new Date().toISOString(),
              revocata_da: null,
              revocata_il: null,
            },
            ...d.chiaviApi,
          ],
        }),
        avviso: `Chiave API "${nome}" registrata: nel database c'è solo la sua impronta SHA-256.`,
      });

      return riuscita
        ? { chiaveId, rawKey, prefisso, partnerNome: destinatario.ragione_sociale }
        : null;
    },
    [client, dati.partner, esegui, userId],
  );

  const valore = useMemo<AdminDataContextValue>(
    () => ({
      ...dati,
      ...azioni,
      generaChiaveApi,
      demoMode,
      loading,
      error,
      notice,
      clearNotice: () => setNotice(null),
      clearError: () => setError(null),
      refreshAll,
    }),
    [dati, azioni, generaChiaveApi, demoMode, loading, error, notice, refreshAll],
  );

  return <AdminDataContext.Provider value={valore}>{children}</AdminDataContext.Provider>;
}

/** Stesse regole di `verifica_partner` nel database, applicate alle liste sullo schermo. */
function applicaVerificaPartner(
  dati: DatiAdmin,
  input: VerificaPartnerInput,
  autore: string | null,
): DatiAdmin {
  const adesso = new Date().toISOString();
  const verificato = input.stato === 'verificato';
  const bloccato = input.stato === 'sospeso' || input.stato === 'rifiutato';

  return {
    ...dati,
    partner: dati.partner.map((p) =>
      p.id === input.partnerId
        ? {
            ...p,
            stato: input.stato,
            livello_fiducia: input.livelloFiducia,
            metodo_verifica: input.metodoVerifica ?? p.metodo_verifica,
            note_verifica: input.note.trim() || p.note_verifica,
            verificato_da: verificato ? autore : p.verificato_da,
            verificato_il: verificato ? adesso : p.verificato_il,
          }
        : p,
    ),
    partnerNegozi: dati.partnerNegozi.map((pn) =>
      verificato && input.approvaNegozi && pn.partner_id === input.partnerId && !pn.approvato
        ? { ...pn, approvato: true, approvato_da: autore, approvato_il: adesso }
        : pn,
    ),
    chiaviApi: dati.chiaviApi.map((k) =>
      bloccato && k.partner_id === input.partnerId && k.attiva
        ? { ...k, attiva: false, revocata_da: autore, revocata_il: adesso }
        : k,
    ),
  };
}

export function useAdminData(): AdminDataContextValue {
  const ctx = useContext(AdminDataContext);
  if (!ctx) {
    throw new Error('useAdminData deve essere usato dentro AdminDataProvider');
  }
  return ctx;
}
