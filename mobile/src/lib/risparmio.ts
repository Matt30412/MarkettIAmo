/**
 * Tracciamento del risparmio: "questo mese hai risparmiato X €".
 *
 * Quando l'utente dice "ho fatto la spesa qui", registriamo solo le righe comprate in offerta
 * (prezzo noto, dal volantino) con il loro prezzo di riferimento. Le righe stimate non entrano:
 * non sappiamo quanto le ha pagate. Il risparmio di una riga è `riferimento − prezzo pagato`
 * (vedi `riferimento.ts`), mai negativo.
 *
 * Il mese è quello del calendario locale del telefono (per l'area pilota, Europe/Rome), come fa
 * lato server `public.riepilogo_risparmio`.
 */
import type { PianoNegozio } from '@/lib/confronto';
import { stessoGiorno } from '@/lib/formato';
import { type FonteRiferimento, somma } from '@/lib/riferimento';

export type RigaSpesa = {
  offertaId: string;
  prodottoId: string;
  confezioni: number;
  prezzo: number;
  riferimento: number | null;
  fonteRiferimento: FonteRiferimento | null;
  risparmio: number;
};

export type SpesaRegistrata = {
  id: string;
  /** ISO 8601. */
  registrataIl: string;
  negozioId: string;
  catenaId: string;
  righe: RigaSpesa[];
  totale: number;
  risparmio: number;
  /** Id della spesa su Supabase, quando sincronizzata. */
  idServer?: number;
  /** Il server l'ha rifiutata per sempre (es. offerta corretta nel frattempo): resta solo sul telefono. */
  rifiutata?: true;
};

export type RiepilogoMese = {
  /** Primo giorno del mese, in ora locale. */
  mese: Date;
  risparmio: number;
  totale: number;
  spese: number;
};

/**
 * Crea la spesa da un piano del confronto (un negozio o una tappa dello split).
 * Restituisce `undefined` se nel piano non c'è nulla comprato in offerta.
 */
export function spesaDaPiano(piano: PianoNegozio, quando: Date, id: string): SpesaRegistrata | undefined {
  const righe: RigaSpesa[] = piano.righe.flatMap((r) =>
    r.stato === 'offerta' && r.offerta
      ? [
          {
            offertaId: r.offerta.id,
            prodottoId: r.offerta.prodottoId,
            confezioni: r.voce.confezioni,
            prezzo: r.offerta.prezzo,
            riferimento: r.riferimento.valore,
            fonteRiferimento: r.riferimento.fonte,
            risparmio: r.risparmio,
          },
        ]
      : [],
  );
  if (righe.length === 0) return undefined;
  return {
    id,
    registrataIl: quando.toISOString(),
    negozioId: piano.negozio.id,
    catenaId: piano.catena.id,
    righe,
    totale: somma(righe.map((r) => r.prezzo * r.confezioni)),
    risparmio: somma(righe.map((r) => r.risparmio)),
  };
}

export function inizioMese(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function stessoMese(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

export function riepilogoMese(spese: readonly SpesaRegistrata[], riferimento: Date = new Date()): RiepilogoMese {
  const delMese = spese.filter((s) => stessoMese(new Date(s.registrataIl), riferimento));
  return {
    mese: inizioMese(riferimento),
    risparmio: somma(delMese.map((s) => s.risparmio)),
    totale: somma(delMese.map((s) => s.totale)),
    spese: delMese.length,
  };
}

/** Risparmio complessivo da quando l'utente usa l'app. */
export function risparmioTotale(spese: readonly SpesaRegistrata[]): number {
  return somma(spese.map((s) => s.risparmio));
}

/** Una spesa già registrata oggi con le stesse offerte nello stesso negozio (doppio tocco, o ritorno sulla schermata). */
export function trovaUguale(
  spese: readonly SpesaRegistrata[],
  nuova: SpesaRegistrata,
): SpesaRegistrata | undefined {
  const firma = (s: SpesaRegistrata) =>
    s.righe.map((r) => `${r.offertaId}x${r.confezioni}`).sort().join(',');
  const giorno = new Date(nuova.registrataIl);
  return spese.find(
    (s) => s.negozioId === nuova.negozioId && stessoGiorno(new Date(s.registrataIl), giorno) && firma(s) === firma(nuova),
  );
}

/** Il server accetta spese fino a 7 giorni fa. Un'ora di margine per orologi non precisi. */
const MAX_RITARDO_MS = (7 * 24 - 1) * 3_600_000;
const SOLO_CIFRE = /^\d+$/;

/** Le spese da mandare al server. Quelle della modalità demo hanno id inventati e restano qui. */
export function daInviare(spese: readonly SpesaRegistrata[], adesso = new Date()): SpesaRegistrata[] {
  return spese.filter(
    (s) =>
      s.idServer === undefined &&
      !s.rifiutata &&
      adesso.getTime() - Date.parse(s.registrataIl) < MAX_RITARDO_MS &&
      SOLO_CIFRE.test(s.negozioId) &&
      s.righe.every((r) => SOLO_CIFRE.test(r.offertaId)),
  );
}

/**
 * Errori che un nuovo tentativo non risolve: dati rifiutati (classi SQLSTATE 22 e 23) o offerta non
 * più esistente. Rete, accesso e limite giornaliero invece si ritentano.
 */
export function erroreDefinitivo(codice: string | undefined): boolean {
  return codice !== undefined && (/^2[23]/.test(codice) || codice === 'P0002');
}

/** Validazione difensiva dei dati letti dalla memoria del telefono (versioni vecchie, corruzione). */
export function eSpesaValida(x: unknown): x is SpesaRegistrata {
  if (typeof x !== 'object' || x === null) return false;
  const s = x as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.registrataIl === 'string' &&
    !Number.isNaN(Date.parse(s.registrataIl)) &&
    typeof s.negozioId === 'string' &&
    typeof s.catenaId === 'string' &&
    Array.isArray(s.righe) &&
    s.righe.every(eRigaValida) &&
    Number.isFinite(s.totale) &&
    Number.isFinite(s.risparmio) &&
    (s.risparmio as number) >= 0
  );
}

function eRigaValida(x: unknown): boolean {
  if (typeof x !== 'object' || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r.offertaId === 'string' && typeof r.prodottoId === 'string' && Number.isFinite(r.confezioni);
}
