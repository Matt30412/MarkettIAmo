/**
 * Stato globale del catalogo: legge l'area scelta da Supabase (`pacchetto_zona` o `pacchetto_tragitto`)
 * con verifica della versione (`versione_dati`), cache locale su AsyncStorage,
 * accettazione versionata del disclaimer, segnalazione errori e fallback demo offline.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { DATI_DEMO, DISCLAIMER_DEMO } from '@/data/mock';
import type {
  Catena,
  DatiCatalogo,
  Disclaimer,
  Gruppo,
  MotivoSegnalazione,
  Negozio,
  Offerta,
  OrigineOfferta,
  Prodotto,
  UnitaConfronto,
} from '@/data/types';
import {
  datiPerArea,
  tragittoTroppoLungo,
  TRAGITTO_MAX_KM,
  type ZonaScaricata,
  zonaCopre,
  zonaDaScaricare,
  zonaRichiesta,
} from '@/lib/posizione';
import { assicuraSessioneAnonima, isSupabaseConfigured, supabase } from '@/lib/supabase';
import { usePosizione } from '@/state/posizione';

const CHIAVE_CACHE = 'supermarkettiamo:catalogo_cache:v1';
const CHIAVE_DISCLAIMER = 'supermarkettiamo:disclaimer_versione:v1';

export type ModalitaCatalogo = 'live' | 'cache' | 'demo';

export type RichiestaSegnalazione = {
  offertaId: string;
  motivo: MotivoSegnalazione;
  nota?: string;
  prezzoVisto?: number | null;
};

export type EsitoSegnalazione = {
  id?: number;
  messaggio: string;
  demo?: boolean;
};

type StatoCatalogo = {
  /** Il catalogo visto dall'area scelta dall'utente (raggio o tragitto). */
  dati: DatiCatalogo;
  modalita: ModalitaCatalogo;
  caricamento: boolean;
  errore: string | null;
  disclaimerAccettato: boolean;
  disclaimerPronto: boolean;
  accettaDisclaimer: () => Promise<void>;
  aggiorna: () => Promise<void>;
  segnalaErrore: (richiesta: RichiestaSegnalazione) => Promise<EsitoSegnalazione>;
};

const CatalogoContext = createContext<StatoCatalogo | null>(null);

export function CatalogoProvider({ children }: { children: ReactNode }) {
  const { area, pronta: posizionePronta } = usePosizione();
  const richiesta = useMemo(() => zonaRichiesta(area), [area]);
  const troppoLungo = tragittoTroppoLungo(area);
  const troppoLungoRef = useRef(troppoLungo);
  const richiestaRef = useRef(richiesta);
  const ultimoTentativo = useRef<string | null>(null);
  useEffect(() => {
    richiestaRef.current = richiesta;
    troppoLungoRef.current = troppoLungo;
  }, [richiesta, troppoLungo]);

  const [grezzi, setDati] = useState<DatiCatalogo>(DATI_DEMO);
  const dati = useMemo(() => datiPerArea(grezzi, area), [grezzi, area]);
  const [modalita, setModalita] = useState<ModalitaCatalogo>('demo');
  const [caricamento, setCaricamento] = useState<boolean>(isSupabaseConfigured);
  const [errore, setErrore] = useState<string | null>(null);
  const [versioneDisclaimerAccettata, setVersioneDisclaimerAccettata] = useState<number | null>(null);
  const [disclaimerPronto, setDisclaimerPronto] = useState(false);

  const sincronizzaDaSupabase = useCallback(async (cacheEsistente: DatiCatalogo | null) => {
    if (!isSupabaseConfigured || !supabase) {
      setDati(DATI_DEMO);
      setModalita('demo');
      setErrore(null);
      setCaricamento(false);
      return;
    }

    const zona = richiestaRef.current;
    if (troppoLungoRef.current) {
      setErrore(`Il tragitto è più lungo di ${TRAGITTO_MAX_KM} km: scegli una partenza o un arrivo più vicini.`);
      setCaricamento(false);
      return;
    }
    setCaricamento(true);
    setErrore(null);

    try {
      const { data: versioneRemota, error: erroreVersione } = await supabase.rpc('versione_dati');
      if (erroreVersione) throw erroreVersione;

      const versioneNum = Number(versioneRemota ?? 0);
      if (
        cacheEsistente &&
        cacheEsistente.versione === versioneNum &&
        stessoGiornoIso(cacheEsistente.generatoIl) &&
        copre(cacheEsistente, zona)
      ) {
        setDati(cacheEsistente);
        setModalita('live');
        return;
      }

      // Al server mandiamo l'area scelta, con coordinate arrotondate a ~100 m (non la posizione esatta).
      const scaricata = zonaDaScaricare(zona);
      const { data: pacchetto, error: errorePacchetto } =
        scaricata.tipo === 'vicino'
          ? await supabase.rpc('pacchetto_zona', {
              lat: scaricata.lat,
              lng: scaricata.lng,
              raggio_km: scaricata.raggioKm,
            })
          : await supabase.rpc('pacchetto_tragitto', {
              lat_partenza: scaricata.partenza.lat,
              lng_partenza: scaricata.partenza.lng,
              lat_arrivo: scaricata.arrivo.lat,
              lng_arrivo: scaricata.arrivo.lng,
              deviazione_km: scaricata.deviazioneKm,
            });
      if (errorePacchetto) throw errorePacchetto;

      const mappato = mappaPacchettoZona(pacchetto as PacchettoZonaRaw, scaricata);
      setDati(mappato);
      setModalita('live');
      await salvaCache(mappato);
    } catch (err) {
      const messaggio = estraiMessaggioErrore(err);
      setErrore(messaggio);
      if (cacheEsistente) {
        setDati(cacheEsistente);
        setModalita('cache');
      } else {
        setDati(DATI_DEMO);
        setModalita('demo');
      }
    } finally {
      setCaricamento(false);
    }
  }, []);

  useEffect(() => {
    if (!posizionePronta) return;
    let attivo = true;
    (async () => {
      const [cache, versioneSalvata] = await Promise.all([leggiCache(), leggiVersioneDisclaimer()]);
      if (!attivo) return;

      if (versioneSalvata !== null) {
        setVersioneDisclaimerAccettata(versioneSalvata);
      }
      setDisclaimerPronto(true);

      if (cache) {
        setDati(cache);
        setModalita(isSupabaseConfigured ? 'cache' : 'demo');
      }

      if (isSupabaseConfigured) {
        await sincronizzaDaSupabase(cache);
      } else {
        setDati(DATI_DEMO);
        setModalita('demo');
        setCaricamento(false);
      }
    })();
    return () => {
      attivo = false;
    };
    // Solo al primo avvio (dopo aver letto la posizione salvata): i cambi di area li segue l'effetto sotto.
  }, [posizionePronta, sincronizzaDaSupabase]);

  // L'utente ha cambiato area: se esce dalla zona già scaricata, scarichiamo la nuova.
  useEffect(() => {
    if (!posizionePronta || !isSupabaseConfigured || modalita === 'demo' || caricamento) return;
    if (copre(grezzi, richiesta)) return;
    // Un solo tentativo per area: se fallisce (offline) non riproviamo in loop, resta "Aggiorna".
    const chiave = JSON.stringify(richiesta);
    if (ultimoTentativo.current === chiave) return;
    ultimoTentativo.current = chiave;
    void sincronizzaDaSupabase(grezzi);
  }, [richiesta, posizionePronta, grezzi, modalita, caricamento, sincronizzaDaSupabase]);

  const aggiorna = useCallback(async () => {
    const cache = modalita === 'demo' ? null : grezzi;
    await sincronizzaDaSupabase(cache);
  }, [grezzi, modalita, sincronizzaDaSupabase]);

  const accettaDisclaimer = useCallback(async () => {
    const versione = dati.disclaimer.versione;
    setVersioneDisclaimerAccettata(versione);
    await AsyncStorage.setItem(CHIAVE_DISCLAIMER, String(versione)).catch(() => {});

    if (!isSupabaseConfigured || !supabase) return;
    try {
      const userId = await assicuraSessioneAnonima();
      const { error } = await supabase.from('accettazioni_disclaimer').insert({
        utente_id: userId,
        versione,
      });
      // 23505 = già accettata da questo utente per questa versione.
      if (error && error.code !== '23505') {
        throw error;
      }
    } catch {
      // L'accettazione locale resta valida anche se l'utente è momentaneamente offline.
    }
  }, [dati.disclaimer.versione]);

  const segnalaErrore = useCallback(
    async ({ offertaId, motivo, nota, prezzoVisto }: RichiestaSegnalazione): Promise<EsitoSegnalazione> => {
      const idNumerico = Number(offertaId);
      if (!isSupabaseConfigured || !supabase || modalita === 'demo' || Number.isNaN(idNumerico)) {
        return {
          demo: true,
          messaggio: 'Segnalazione registrata in modalità demo. Con Supabase attivo verrà inviata al team di verifica.',
        };
      }

      await assicuraSessioneAnonima();
      const { data, error } = await supabase.rpc('segnala_errore', {
        p_offerta_id: idNumerico,
        p_motivo: motivo,
        p_nota: nota?.trim() ? nota.trim() : null,
        p_prezzo_visto: prezzoVisto ?? null,
      });

      if (error) {
        if (error.code === '23505') {
          throw new Error('Hai già una segnalazione aperta per questa offerta.');
        }
        throw new Error(error.message || 'Impossibile inviare la segnalazione.');
      }

      const risposta = (data ?? {}) as { id?: number; messaggio?: string };
      return {
        id: risposta.id,
        messaggio:
          risposta.messaggio ??
          'Grazie! Verificheremo la segnalazione confrontandola con il volantino ufficiale.',
      };
    },
    [modalita],
  );

  const disclaimerAccettato =
    disclaimerPronto && versioneDisclaimerAccettata === dati.disclaimer.versione;

  return (
    <CatalogoContext
      value={{
        dati,
        modalita,
        caricamento,
        errore,
        disclaimerAccettato,
        disclaimerPronto,
        accettaDisclaimer,
        aggiorna,
        segnalaErrore,
      }}>
      {children}
    </CatalogoContext>
  );
}

export function useCatalogo(): StatoCatalogo {
  const stato = use(CatalogoContext);
  if (!stato) throw new Error('useCatalogo va usato dentro <CatalogoProvider>');
  return stato;
}

/* ---------- Tipi raw della RPC pacchetto_zona e mapping snake_case -> camelCase ---------- */

type PacchettoZonaRaw = {
  versione?: number | string | null;
  generato_il?: string | null;
  disclaimer?: { versione?: number; testo?: string } | null;
  catene?: { id: string; nome: string }[] | null;
  negozi?: {
    id: number | string;
    catena_id: string;
    nome?: string | null;
    indirizzo?: string | null;
    comune?: string | null;
    zona_volantino_id?: number | null;
    lat: number | string;
    lng: number | string;
    distanza_km?: number | string | null;
    deviazione_km?: number | string | null;
  }[] | null;
  gruppi?: {
    id: number | string;
    nome: string;
    unita: UnitaConfronto;
  }[] | null;
  prodotti?: {
    id: number | string;
    gruppo_id: number | string;
    marca?: string | null;
    nome: string;
    quantita: number | string;
    formato: string;
  }[] | null;
  offerte?: {
    id: number | string;
    prodotto_id: number | string;
    catena_id: string;
    zona_volantino_id?: number | null;
    negozio_id?: number | string | null;
    origine?: OrigineOfferta | null;
    descrizione?: string | null;
    prezzo: number | string;
    prezzo_prima?: number | string | null;
    solo_con_carta?: boolean | null;
    condizioni?: string | null;
    valida_dal: string;
    valida_al: string;
    url_fonte: string;
    pagina_volantino?: number | null;
  }[] | null;
};

/** I dati senza zona (demo) contengono già tutta l'area pilota. */
function copre(dati: DatiCatalogo, zona: ZonaScaricata): boolean {
  return !dati.zona || zonaCopre(dati.zona, zona);
}

function mappaPacchettoZona(raw: PacchettoZonaRaw, zona: ZonaScaricata): DatiCatalogo {
  const catene: Catena[] = (raw.catene ?? []).map((c) => ({
    id: String(c.id),
    nome: c.nome,
  }));
  const mappaCatene = new Map(catene.map((c) => [c.id, c.nome]));

  const negozi: Negozio[] = (raw.negozi ?? []).map((n) => ({
    id: String(n.id),
    catenaId: String(n.catena_id),
    nome: n.nome ?? undefined,
    indirizzo: n.indirizzo ?? undefined,
    zona: n.comune?.trim() || n.nome?.trim() || '',
    zonaVolantinoId: n.zona_volantino_id ?? null,
    lat: Number(n.lat),
    lng: Number(n.lng),
    // Distanza e deviazione le ricalcola `datiPerArea` dalla posizione esatta, che resta sul telefono.
    distanzaKm: n.distanza_km != null ? Number(n.distanza_km) : undefined,
  }));
  const mappaNegozi = new Map(negozi.map((n) => [n.id, n]));

  const gruppi: Gruppo[] = (raw.gruppi ?? []).map((g) => ({
    id: String(g.id),
    nome: g.nome,
    unita: g.unita,
  }));

  const prodotti: Prodotto[] = (raw.prodotti ?? []).map((p) => ({
    id: String(p.id),
    gruppoId: String(p.gruppo_id),
    marca: p.marca ?? '',
    nome: p.nome,
    quantita: Number(p.quantita),
    formato: p.formato,
  }));

  // Niente offerte solo con carta fedeltà: scartate appena arrivano (anche il server le esclude).
  const offerte: Offerta[] = (raw.offerte ?? []).filter((o) => !o.solo_con_carta).map((o) => {
    const catenaId = String(o.catena_id);
    const nomeCatena = mappaCatene.get(catenaId) ?? catenaId;
    const negozioId = o.negozio_id != null ? String(o.negozio_id) : null;
    const negozio = negozioId ? mappaNegozi.get(negozioId) : undefined;
    const origine: OrigineOfferta = o.origine ?? 'volantino';

    const fonte =
      origine === 'partner_api'
        ? `Prezzo diretto · ${negozio?.nome ?? nomeCatena}`
        : o.pagina_volantino
          ? `Volantino ${nomeCatena} (pag. ${o.pagina_volantino})`
          : `Volantino ${nomeCatena}`;

    return {
      id: String(o.id),
      prodottoId: String(o.prodotto_id),
      catenaId,
      zonaVolantinoId: o.zona_volantino_id ?? null,
      negozioId,
      origine,
      prezzo: Number(o.prezzo),
      prezzoPrima: o.prezzo_prima != null ? Number(o.prezzo_prima) : undefined,
      soloConCarta: false,
      condizioni: o.condizioni ?? null,
      validaDal: parseDataLocale(o.valida_dal),
      validaAl: parseDataLocale(o.valida_al),
      fonte,
      urlFonte: o.url_fonte,
      paginaVolantino: o.pagina_volantino ?? null,
    };
  });

  const disclaimer: Disclaimer =
    raw.disclaimer?.testo && raw.disclaimer.versione != null
      ? { versione: Number(raw.disclaimer.versione), testo: raw.disclaimer.testo }
      : DISCLAIMER_DEMO;

  return {
    versione: Number(raw.versione ?? 0),
    generatoIl: raw.generato_il ?? new Date().toISOString(),
    // Sostituita da `datiPerArea` con il punto scelto dall'utente.
    posizione: {
      nome: 'Zona scaricata',
      ...(zona.tipo === 'vicino' ? { lat: zona.lat, lng: zona.lng } : zona.partenza),
    },
    zona,
    disclaimer,
    catene,
    negozi,
    gruppi,
    prodotti,
    offerte,
  };
}

function parseDataLocale(valore: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(valore);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  return new Date(valore);
}

function stessoGiornoIso(iso: string): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const oggi = new Date();
  return (
    d.getFullYear() === oggi.getFullYear() &&
    d.getMonth() === oggi.getMonth() &&
    d.getDate() === oggi.getDate()
  );
}

function estraiMessaggioErrore(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return 'Errore durante il caricamento dei dati da Supabase.';
}

type CacheSerializzata = Omit<DatiCatalogo, 'offerte'> & {
  offerte: (Omit<Offerta, 'validaDal' | 'validaAl'> & { validaDal: string; validaAl: string })[];
};

async function salvaCache(dati: DatiCatalogo): Promise<void> {
  const serializzata: CacheSerializzata = {
    ...dati,
    offerte: dati.offerte.map((o) => ({
      ...o,
      validaDal: o.validaDal.toISOString(),
      validaAl: o.validaAl.toISOString(),
    })),
  };
  await AsyncStorage.setItem(CHIAVE_CACHE, JSON.stringify(serializzata)).catch(() => {});
}

async function leggiCache(): Promise<DatiCatalogo | null> {
  try {
    const raw = await AsyncStorage.getItem(CHIAVE_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheSerializzata & { cerchio?: { lat: number; lng: number; raggioKm: number } };
    if (!parsed || !Array.isArray(parsed.offerte)) return null;
    // Cache delle versioni precedenti: il cerchio scaricato diventa una zona "vicino".
    const { cerchio, ...resto } = parsed;
    return {
      ...resto,
      zona: resto.zona ?? (cerchio ? { tipo: 'vicino', ...cerchio } : undefined),
      offerte: parsed.offerte.map((o) => ({
        ...o,
        validaDal: new Date(o.validaDal),
        validaAl: new Date(o.validaAl),
      })),
    };
  } catch {
    return null;
  }
}

async function leggiVersioneDisclaimer(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(CHIAVE_DISCLAIMER);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}
