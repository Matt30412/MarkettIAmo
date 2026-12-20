/**
 * Stato del risparmio: le spese registrate ("ho fatto la spesa qui") e il contatore del mese.
 *
 * Le spese vivono sul telefono (AsyncStorage) e funzionano offline e in modalità demo. Con Supabase
 * configurato vengono anche sincronizzate con `registra_spesa`, che ricalcola le cifre lato server:
 * quando risponde, i valori del server sostituiscono quelli locali. Una spesa non ancora
 * sincronizzata (rete assente) viene ritentata all'avvio successivo; l'`id` locale rende il
 * ritentativo idempotente.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { PianoNegozio } from '@/lib/confronto';
import {
  eSpesaValida,
  riepilogoMese,
  type RiepilogoMese,
  risparmioTotale,
  type SpesaRegistrata,
  spesaDaPiano,
} from '@/lib/risparmio';
import { assicuraSessioneAnonima, isSupabaseConfigured, supabase } from '@/lib/supabase';

const CHIAVE_SPESE = 'supermarkettiamo:spese:v1';
/** Teniamo al massimo un anno di spese sul telefono. */
const MAX_SPESE = 400;

type StatoRisparmio = {
  spese: SpesaRegistrata[];
  mese: RiepilogoMese;
  totale: number;
  pronto: boolean;
  /** Registra le offerte comprate in un negozio. Restituisce la spesa, o undefined se non c'era nulla in offerta. */
  registra: (piano: PianoNegozio) => SpesaRegistrata | undefined;
  /** Annulla una spesa registrata per errore (anche sul server, se sincronizzata). */
  annulla: (id: string) => void;
};

const RisparmioContext = createContext<StatoRisparmio | null>(null);

type RispostaServer = { id: number; totale: number | string; risparmio: number | string };

const soloNumeri = /^\d+$/;

/** Le spese della modalità demo hanno id inventati: non hanno senso sul server. */
function sincronizzabile(s: SpesaRegistrata): boolean {
  return s.idServer === undefined && soloNumeri.test(s.negozioId) && s.righe.every((r) => soloNumeri.test(r.offertaId));
}

async function inviaAlServer(s: SpesaRegistrata): Promise<RispostaServer> {
  if (!supabase) throw new Error('Supabase non è configurato.');
  await assicuraSessioneAnonima();
  const { data, error } = await supabase.rpc('registra_spesa', {
    p_negozio_id: Number(s.negozioId),
    p_righe: s.righe.map((r) => ({ offerta_id: Number(r.offertaId), confezioni: r.confezioni })),
    p_registrata_il: s.registrataIl,
    p_id_client: s.id,
  });
  if (error) throw error;
  return data as RispostaServer;
}

let contatore = 0;
const nuovoId = () => `s_${Date.now().toString(36)}_${(++contatore).toString(36)}`;

export function RisparmioProvider({ children }: { children: ReactNode }) {
  const [spese, setSpese] = useState<SpesaRegistrata[]>([]);
  const [pronto, setPronto] = useState(false);
  const inVolo = useRef(new Set<string>());

  const sincronizza = useCallback((daInviare: SpesaRegistrata[]) => {
    if (!isSupabaseConfigured) return;
    for (const s of daInviare.filter(sincronizzabile)) {
      if (inVolo.current.has(s.id)) continue;
      inVolo.current.add(s.id);
      inviaAlServer(s)
        .then((r) =>
          setSpese((attuali) =>
            attuali.map((x) =>
              x.id === s.id ? { ...x, idServer: r.id, totale: Number(r.totale), risparmio: Number(r.risparmio) } : x,
            ),
          ),
        )
        // Rete assente o offerta non più valida: la spesa resta locale e si ritenta al prossimo avvio.
        .catch(() => {})
        .finally(() => inVolo.current.delete(s.id));
    }
  }, []);

  useEffect(() => {
    let attivo = true;
    AsyncStorage.getItem(CHIAVE_SPESE)
      .then((raw) => {
        if (!attivo || !raw) return;
        const parsed: unknown = JSON.parse(raw);
        const valide = Array.isArray(parsed) ? parsed.filter(eSpesaValida) : [];
        setSpese(valide);
        sincronizza(valide);
      })
      .catch(() => {
        // Memoria illeggibile: si riparte da zero piuttosto che bloccare l'app.
      })
      .finally(() => {
        if (attivo) setPronto(true);
      });
    return () => {
      attivo = false;
    };
  }, [sincronizza]);

  useEffect(() => {
    if (!pronto) return;
    AsyncStorage.setItem(CHIAVE_SPESE, JSON.stringify(spese)).catch(() => {});
  }, [spese, pronto]);

  const registra = useCallback(
    (piano: PianoNegozio) => {
      const spesa = spesaDaPiano(piano, new Date(), nuovoId());
      if (!spesa) return undefined;
      setSpese((attuali) => [spesa, ...attuali].slice(0, MAX_SPESE));
      sincronizza([spesa]);
      return spesa;
    },
    [sincronizza],
  );

  const annulla = useCallback(
    (id: string) => {
      const spesa = spese.find((s) => s.id === id);
      setSpese((attuali) => attuali.filter((s) => s.id !== id));
      if (spesa?.idServer !== undefined && supabase) {
        // RLS: l'utente può cancellare solo le proprie spese.
        void supabase.from('spese').delete().eq('id', spesa.idServer);
      }
    },
    [spese],
  );

  const valore = useMemo<StatoRisparmio>(
    () => ({ spese, mese: riepilogoMese(spese), totale: risparmioTotale(spese), pronto, registra, annulla }),
    [spese, pronto, registra, annulla],
  );

  return <RisparmioContext value={valore}>{children}</RisparmioContext>;
}

export function useRisparmio(): StatoRisparmio {
  const stato = use(RisparmioContext);
  if (!stato) throw new Error('useRisparmio va usato dentro <RisparmioProvider>');
  return stato;
}
