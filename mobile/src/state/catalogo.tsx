/**
 * Stato globale del catalogo: legge l'area scelta da Supabase (`pacchetto_zona` o `pacchetto_tragitto`),
 * ne tiene una copia sul telefono per quando manca la rete, registra l'accettazione del disclaimer
 * e invia le segnalazioni.
 *
 * I dati di esempio si vedono SOLO quando Supabase non è configurato. Con il server configurato, se
 * non arriva niente l'app lo dice: mostrare prezzi inventati a un utente vero sarebbe peggio.
 */
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { DATI_DEMO, DISCLAIMER_DEMO } from '@/data/mock';
import type { DatiCatalogo, MotivoSegnalazione, ZonaScaricata } from '@/data/types';
import { useStatoSalvato } from '@/hooks/use-stato-salvato';
import { stessoGiorno } from '@/lib/formato';
import { leggiCache, mappaPacchetto } from '@/lib/pacchetto';
import {
  type Area,
  datiPerArea,
  PUNTO_PREDEFINITO,
  tragittoTroppoLungo,
  TRAGITTO_MAX_KM,
  zonaCopre,
  zonaDaScaricare,
  zonaRichiesta,
} from '@/lib/posizione';
import { assicuraSessioneAnonima, isSupabaseConfigured, supabase } from '@/lib/supabase';
import { usePosizione } from '@/state/posizione';

const CHIAVE_CACHE = 'supermarkettiamo:catalogo_cache:v1';
const CHIAVE_DISCLAIMER = 'supermarkettiamo:disclaimer_versione:v1';
const CHIAVE_DISCLAIMER_INVIATO = 'supermarkettiamo:disclaimer_inviato:v1';

/**
 * - `live`: dati appena verificati con il server;
 * - `cache`: ultima copia salvata sul telefono;
 * - `vuoto`: server configurato ma ancora nessun dato (primo caricamento o rete assente);
 * - `demo`: Supabase non configurato, dati di esempio.
 */
export type ModalitaCatalogo = 'live' | 'cache' | 'vuoto' | 'demo';

export type RichiestaSegnalazione = {
  offertaId: string;
  motivo: MotivoSegnalazione;
  nota?: string;
  prezzoVisto?: number | null;
};

export type EsitoSegnalazione = {
  messaggio: string;
  demo?: boolean;
};

type StatoCatalogo = {
  /** Il catalogo visto dall'area scelta dall'utente (raggio o tragitto). */
  dati: DatiCatalogo;
  modalita: ModalitaCatalogo;
  caricamento: boolean;
  /** Messaggio già pronto da mostrare all'utente, o null. */
  errore: string | null;
  disclaimerAccettato: boolean;
  disclaimerPronto: boolean;
  accettaDisclaimer: () => void;
  aggiorna: () => void;
  segnalaErrore: (richiesta: RichiestaSegnalazione) => Promise<EsitoSegnalazione>;
};

const CATALOGO_VUOTO: DatiCatalogo = {
  versione: 0,
  generatoIl: new Date(0).toISOString(),
  posizione: PUNTO_PREDEFINITO,
  disclaimer: DISCLAIMER_DEMO,
  catene: [],
  negozi: [],
  gruppi: [],
  prodotti: [],
  offerte: [],
};

const CatalogoContext = createContext<StatoCatalogo | null>(null);

const leggiVersione = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

export function CatalogoProvider({ children }: { children: ReactNode }) {
  const { area, pronta: posizionePronta } = usePosizione();
  const [scaricati, setScaricati, cacheLetta] = useStatoSalvato<DatiCatalogo | null>(CHIAVE_CACHE, null, leggiCache);
  const [verificati, setVerificati] = useState<DatiCatalogo | null>(null);
  /** Aumenta a ogni "Aggiorna": insieme all'area dice quale download serve adesso. */
  const [giro, setGiro] = useState(0);
  const [concluso, setConcluso] = useState<{ area: Area; giro: number; fallito: boolean } | null>(null);

  const troppoLungo = tragittoTroppoLungo(area);
  const attuale = concluso?.area === area && concluso.giro === giro ? concluso : null;
  const caricamento = isSupabaseConfigured && !troppoLungo && attuale === null;
  const errore =
    !isSupabaseConfigured || (!troppoLungo && !attuale?.fallito)
      ? null
      : troppoLungo
        ? `Il tragitto è più lungo di ${TRAGITTO_MAX_KM} km: scegli una partenza o un arrivo più vicini.`
        : scaricati
          ? 'Non riusciamo ad aggiornare le offerte. Controlla la connessione: intanto vedi le ultime salvate.'
          : 'Non riusciamo a caricare le offerte. Controlla la connessione e riprova.';

  const scaricatiRef = useRef(scaricati);
  useEffect(() => {
    scaricatiRef.current = scaricati;
  }, [scaricati]);

  // All'avvio, a ogni cambio di area e a ogni "Aggiorna". Se nel frattempo l'utente cambia area, la
  // risposta vecchia si ignora.
  const pronto = posizionePronta && cacheLetta;
  useEffect(() => {
    if (!pronto || !isSupabaseConfigured || troppoLungo) return;
    let attivo = true;
    datiAggiornati(scaricatiRef.current, zonaRichiesta(area)).then(
      (nuovi) => {
        if (!attivo) return;
        setScaricati(nuovi);
        setVerificati(nuovi);
        setConcluso({ area, giro, fallito: false });
      },
      () => {
        if (attivo) setConcluso({ area, giro, fallito: true });
      },
    );
    return () => {
      attivo = false;
    };
  }, [pronto, area, giro, troppoLungo, setScaricati]);

  const aggiorna = useCallback(() => setGiro((g) => g + 1), []);

  // L'app resta aperta in secondo piano per giorni: al ritorno le offerte vanno riviste.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (stato) => {
      const generati = scaricatiRef.current?.generatoIl;
      if (stato === 'active' && (!generati || !stessoGiorno(new Date(generati), new Date()))) aggiorna();
    });
    return () => sub.remove();
  }, [aggiorna]);

  const modalita: ModalitaCatalogo = !isSupabaseConfigured
    ? 'demo'
    : !scaricati
      ? 'vuoto'
      : scaricati === verificati && !errore
        ? 'live'
        : 'cache';
  const grezzi = modalita === 'demo' ? DATI_DEMO : (scaricati ?? CATALOGO_VUOTO);
  const dati = useMemo(() => datiPerArea(grezzi, area), [grezzi, area]);

  /* ---------- Disclaimer ---------- */

  const [accettata, setAccettata, accettataLetta] = useStatoSalvato<number | null>(CHIAVE_DISCLAIMER, null, leggiVersione);
  const [inviata, setInviata, inviataLetta] = useStatoSalvato<number | null>(
    CHIAVE_DISCLAIMER_INVIATO,
    null,
    leggiVersione,
  );
  const versioneDisclaimer = dati.disclaimer.versione;

  // L'accettazione vale subito sul telefono; al server si manda appena c'è rete (anche al prossimo avvio).
  const daInviare = accettataLetta && inviataLetta && accettata !== null && accettata !== inviata ? accettata : null;
  useEffect(() => {
    if (daInviare === null || !isSupabaseConfigured) return;
    registraAccettazione(daInviare).then(
      () => setInviata(daInviare),
      () => {},
    );
  }, [daInviare, setInviata, verificati]);

  const accettaDisclaimer = useCallback(() => setAccettata(versioneDisclaimer), [setAccettata, versioneDisclaimer]);

  const valore = useMemo<StatoCatalogo>(
    () => ({
      dati,
      modalita,
      caricamento,
      errore,
      disclaimerAccettato: accettata === versioneDisclaimer,
      disclaimerPronto: accettataLetta && cacheLetta,
      accettaDisclaimer,
      aggiorna,
      segnalaErrore: inviaSegnalazione,
    }),
    [
      dati, modalita, caricamento, errore, accettata, versioneDisclaimer, accettataLetta, cacheLetta,
      accettaDisclaimer, aggiorna,
    ],
  );

  return <CatalogoContext value={valore}>{children}</CatalogoContext>;
}

export function useCatalogo(): StatoCatalogo {
  const stato = use(CatalogoContext);
  if (!stato) throw new Error('useCatalogo va usato dentro <CatalogoProvider>');
  return stato;
}

/* ---------- Chiamate a Supabase ---------- */

/** I dati per la zona richiesta: quelli che abbiamo, se il server conferma che sono ancora gli ultimi. */
async function datiAggiornati(attuali: DatiCatalogo | null, zona: ZonaScaricata): Promise<DatiCatalogo> {
  const { data: versione, error } = await supabase!.rpc('versione_dati');
  if (error) throw error;
  const ancoraBuoni =
    attuali?.zona !== undefined &&
    attuali.versione === Number(versione ?? 0) &&
    stessoGiorno(new Date(attuali.generatoIl), new Date()) &&
    zonaCopre(attuali.zona, zona);
  return ancoraBuoni ? attuali : scaricaPacchetto(zona);
}

/** Al server va l'area scelta con coordinate arrotondate a ~100 m, non la posizione esatta. */
async function scaricaPacchetto(richiesta: ZonaScaricata): Promise<DatiCatalogo> {
  const zona = zonaDaScaricare(richiesta);
  const { data, error } =
    zona.tipo === 'vicino'
      ? await supabase!.rpc('pacchetto_zona', { lat: zona.lat, lng: zona.lng, raggio_km: zona.raggioKm })
      : await supabase!.rpc('pacchetto_tragitto', {
          lat_partenza: zona.partenza.lat,
          lng_partenza: zona.partenza.lng,
          lat_arrivo: zona.arrivo.lat,
          lng_arrivo: zona.arrivo.lng,
          deviazione_km: zona.deviazioneKm,
        });
  if (error) throw error;
  return mappaPacchetto(data, zona);
}

async function registraAccettazione(versione: number): Promise<void> {
  const utente = await assicuraSessioneAnonima();
  const { error } = await supabase!.from('accettazioni_disclaimer').insert({ utente_id: utente, versione });
  // 23505 = già accettata da questo utente per questa versione.
  if (error && error.code !== '23505') throw error;
}

async function inviaSegnalazione({
  offertaId,
  motivo,
  nota,
  prezzoVisto,
}: RichiestaSegnalazione): Promise<EsitoSegnalazione> {
  if (!supabase) {
    return {
      demo: true,
      messaggio: 'Segnalazione registrata in modalità demo. Con Supabase attivo verrà inviata al team di verifica.',
    };
  }
  await assicuraSessioneAnonima();
  const { data, error } = await supabase.rpc('segnala_errore', {
    p_offerta_id: Number(offertaId),
    p_motivo: motivo,
    p_nota: nota?.trim() || null,
    p_prezzo_visto: prezzoVisto ?? null,
  });
  if (error) {
    throw new Error(
      error.code === '23505'
        ? 'Hai già una segnalazione aperta per questa offerta.'
        : error.code === 'P0001'
          ? error.message
          : 'Impossibile inviare la segnalazione. Riprova tra poco.',
    );
  }
  return {
    messaggio:
      (data as { messaggio?: string } | null)?.messaggio ??
      'Grazie! Verificheremo la segnalazione confrontandola con il volantino ufficiale.',
  };
}
