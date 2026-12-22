/**
 * Stato del risparmio: le spese registrate ("ho fatto la spesa qui") e il contatore del mese.
 *
 * Le spese vivono sul telefono e funzionano offline e in modalità demo. Con Supabase configurato si
 * sincronizzano con `registra_spesa`, che ricalcola le cifre: i valori del server sostituiscono
 * quelli locali. Anche gli annullamenti restano in coda finché il server non li ha ricevuti,
 * altrimenti una spesa annullata offline resterebbe per sempre tra i dati dell'utente.
 */
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';

import { useStatoSalvato } from '@/hooks/use-stato-salvato';
import type { PianoNegozio } from '@/lib/confronto';
import {
  daInviare,
  erroreDefinitivo,
  eSpesaValida,
  riepilogoMese,
  type RiepilogoMese,
  risparmioTotale,
  type SpesaRegistrata,
  spesaDaPiano,
  trovaUguale,
} from '@/lib/risparmio';
import { assicuraSessioneAnonima, supabase } from '@/lib/supabase';

const CHIAVE_SPESE = 'supermarkettiamo:spese:v1';
const CHIAVE_DA_CANCELLARE = 'supermarkettiamo:spese_da_cancellare:v1';
/** Teniamo al massimo un anno di spese sul telefono. */
const MAX_SPESE = 400;

type StatoRisparmio = {
  spese: SpesaRegistrata[];
  mese: RiepilogoMese;
  totale: number;
  pronto: boolean;
  /** Registra le offerte comprate in un negozio. Non fa nulla se non c'è niente in offerta o se è già registrata. */
  registra: (piano: PianoNegozio) => void;
  /** La spesa di oggi già registrata per questo piano, se c'è. */
  giaRegistrata: (piano: PianoNegozio) => SpesaRegistrata | undefined;
  /** Annulla una spesa registrata per errore, anche sul server. */
  annulla: (id: string) => void;
};

const RisparmioContext = createContext<StatoRisparmio | null>(null);

const NESSUNA_SPESA: SpesaRegistrata[] = [];
const NESSUN_ID: string[] = [];
const leggiSpese = (x: unknown) => (Array.isArray(x) ? x.filter(eSpesaValida) : NESSUNA_SPESA);
const leggiId = (x: unknown) =>
  Array.isArray(x) ? x.filter((id): id is string => typeof id === 'string') : NESSUN_ID;

let contatore = 0;
const nuovoId = () =>
  `s_${Date.now().toString(36)}_${(++contatore).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function RisparmioProvider({ children }: { children: ReactNode }) {
  const [spese, setSpese, speseLette] = useStatoSalvato(CHIAVE_SPESE, NESSUNA_SPESA, leggiSpese);
  const [daCancellare, setDaCancellare, codaLetta] = useStatoSalvato(CHIAVE_DA_CANCELLARE, NESSUN_ID, leggiId);
  const pronto = speseLette && codaLetta;

  // La sincronizzazione legge sempre l'ultimo stato, anche se cambia mentre aspetta la rete.
  const ultimo = useRef({ spese, daCancellare });
  useEffect(() => {
    ultimo.current = { spese, daCancellare };
  }, [spese, daCancellare]);

  const inCorso = useRef(false);
  const sincronizza = useCallback(async () => {
    if (!supabase || inCorso.current) return;
    inCorso.current = true;
    // Ciò che è già stato tentato in questo giro: un errore di rete non deve creare un ciclo infinito.
    const tentate = new Set<string>();
    try {
      for (;;) {
        // Le spese annullate non sono più in `spese`: cancellarle per prime non può lasciarne copie.
        const id = ultimo.current.daCancellare.find((x) => !tentate.has(x));
        if (id) {
          tentate.add(id);
          await cancellaSpesa(id);
          setDaCancellare((attuali) => attuali.filter((x) => x !== id));
          continue;
        }
        const spesa = daInviare(ultimo.current.spese).find((s) => !tentate.has(s.id));
        if (!spesa) return;
        tentate.add(spesa.id);
        const esito = await inviaSpesa(spesa);
        setSpese((attuali) => attuali.map((s) => (s.id === spesa.id ? { ...s, ...esito } : s)));
      }
    } catch {
      // Rete assente: tutto resta in coda per la prossima volta.
    } finally {
      inCorso.current = false;
    }
  }, [setSpese, setDaCancellare]);

  // A ogni modifica, all'avvio e quando si riapre l'app.
  useEffect(() => {
    if (pronto) void sincronizza();
  }, [pronto, spese, daCancellare, sincronizza]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (stato) => {
      if (stato === 'active') void sincronizza();
    });
    return () => sub.remove();
  }, [sincronizza]);

  const registra = useCallback(
    (piano: PianoNegozio) => {
      const nuova = spesaDaPiano(piano, new Date(), nuovoId());
      if (!nuova) return;
      setSpese((attuali) => (trovaUguale(attuali, nuova) ? attuali : [nuova, ...attuali].slice(0, MAX_SPESE)));
    },
    [setSpese],
  );

  const annulla = useCallback(
    (id: string) => {
      setSpese((attuali) => attuali.filter((s) => s.id !== id));
      if (supabase) setDaCancellare((attuali) => (attuali.includes(id) ? attuali : [...attuali, id]));
    },
    [setSpese, setDaCancellare],
  );

  const valore = useMemo<StatoRisparmio>(
    () => ({
      spese,
      mese: riepilogoMese(spese),
      totale: risparmioTotale(spese),
      pronto,
      registra,
      giaRegistrata: (piano) => {
        const spesa = spesaDaPiano(piano, new Date(), '');
        return spesa && trovaUguale(spese, spesa);
      },
      annulla,
    }),
    [spese, pronto, registra, annulla],
  );

  return <RisparmioContext value={valore}>{children}</RisparmioContext>;
}

export function useRisparmio(): StatoRisparmio {
  const stato = use(RisparmioContext);
  if (!stato) throw new Error('useRisparmio va usato dentro <RisparmioProvider>');
  return stato;
}

/* ---------- Chiamate a Supabase ---------- */

/** Cosa cambia nella spesa dopo l'invio. Lancia un errore solo se conviene riprovare più tardi. */
async function inviaSpesa(s: SpesaRegistrata): Promise<Partial<SpesaRegistrata>> {
  await assicuraSessioneAnonima();
  const { data, error } = await supabase!.rpc('registra_spesa', {
    p_negozio_id: Number(s.negozioId),
    p_righe: s.righe.map((r) => ({ offerta_id: Number(r.offertaId), confezioni: r.confezioni })),
    p_registrata_il: s.registrataIl,
    p_id_client: s.id,
  });
  if (error) {
    if (erroreDefinitivo(error.code)) return { rifiutata: true };
    throw error;
  }
  const r = data as { id: number; totale: number | string; risparmio: number | string };
  return { idServer: r.id, totale: Number(r.totale), risparmio: Number(r.risparmio) };
}

/** Per `id_client`, così funziona anche se la risposta dell'invio non era mai arrivata. RLS: solo le proprie. */
async function cancellaSpesa(id: string): Promise<void> {
  await assicuraSessioneAnonima();
  const { error } = await supabase!.from('spese').delete().eq('id_client', id);
  if (error) throw error;
}
