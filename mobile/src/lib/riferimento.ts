/**
 * Prezzo di riferimento di una voce della lista e risparmio di un acquisto.
 *
 * Il risparmio che mostriamo all'utente è sempre "prezzo di riferimento − prezzo pagato", dove il
 * riferimento è, in ordine di preferenza:
 *   1. `prezzo_barrato`: il prezzo pieno stampato sul volantino accanto all'offerta scelta;
 *   2. `barrato_zona`: la mediana dei prezzi barrati dello stesso prodotto (o gruppo) nelle altre
 *      offerte della zona;
 *   3. `media_zona`: la mediana dei prezzi in offerta della zona. È un riferimento prudente (le
 *      offerte sono già scontate), quindi il risparmio stimato tende a essere per difetto.
 * Se in zona non c'è nessun prezzo la voce resta fuori dai totali: non inventiamo cifre.
 *
 * La stessa regola è implementata lato server in `public.prezzo_riferimento` (migrazione
 * 20261219000000), dove però è sempre per prodotto esatto: se la cambi qui, cambiala anche lì.
 */
import type { DatiCatalogo, Offerta, VoceLista } from '@/data/types';
import { prodottiDelGruppo } from '@/lib/catalogo';

export type FonteRiferimento = 'prezzo_barrato' | 'barrato_zona' | 'media_zona';

export type Riferimento = {
  /** Prezzo di una confezione. */
  valore: number;
  fonte: FonteRiferimento;
};

/** Gli id dei prodotti che soddisfano una voce: il prodotto esatto o tutto il gruppo. */
export function prodottiAmmessi(dati: DatiCatalogo, voce: VoceLista): Set<string> {
  if (voce.tipo === 'prodotto') return new Set([voce.prodottoId]);
  return new Set(prodottiDelGruppo(dati, voce.gruppoId).map((p) => p.id));
}

/** Il riferimento di zona di una voce, valido per qualunque formato di confezione. */
export type RiferimentoZona = {
  /** Prezzo di riferimento al kg/litro/pezzo. */
  perUnita: number;
  /** La confezione più comune tra le offerte: serve per stimare la voce dove non è in offerta. */
  quantitaTipica: number;
  fonte: Exclude<FonteRiferimento, 'prezzo_barrato'>;
};

/**
 * Riferimento "di zona" della voce, calcolato su tutte le offerte passate (già filtrate dal
 * chiamante). Si ragiona al kg/litro perché una voce "qualsiasi marca" mescola confezioni diverse:
 * confrontare 250 g con il prezzo di un chilo inventerebbe risparmi enormi.
 */
export function riferimentoZona(
  offerteVoce: readonly Offerta[],
  quantita: (o: Offerta) => number,
): RiferimentoZona | undefined {
  if (offerteVoce.length === 0) return undefined;
  const barrati = offerteVoce.flatMap((o) => (o.prezzoPrima ? [o.prezzoPrima / quantita(o)] : []));
  return {
    perUnita: mediana(barrati.length > 0 ? barrati : offerteVoce.map((o) => o.prezzo / quantita(o))),
    quantitaTipica: mediana(offerteVoce.map(quantita)),
    fonte: barrati.length > 0 ? 'barrato_zona' : 'media_zona',
  };
}

/** Il riferimento di zona per una confezione di `quantita` kg/litri/pezzi. */
export function riferimentoConfezione(zona: RiferimentoZona, quantita = zona.quantitaTipica): Riferimento {
  return { valore: arrotonda(zona.perUnita * quantita), fonte: zona.fonte };
}

/** Riferimento per un'offerta specifica: il suo prezzo barrato, altrimenti quello di zona. */
export function riferimentoOfferta(offerta: Offerta, quantita: number, zona: RiferimentoZona): Riferimento {
  if (offerta.prezzoPrima && offerta.prezzoPrima > offerta.prezzo) {
    return { valore: offerta.prezzoPrima, fonte: 'prezzo_barrato' };
  }
  return riferimentoConfezione(zona, quantita);
}

/**
 * Risparmio su `confezioni` pezzi pagati `prezzo` ciascuno. Mai negativo: se l'offerta scelta è
 * sopra il riferimento, il risparmio è semplicemente zero.
 */
export function risparmio(prezzo: number, confezioni: number, riferimento: Riferimento): number {
  return arrotonda(Math.max(0, riferimento.valore - prezzo) * confezioni);
}

export function mediana(valori: readonly number[]): number {
  if (valori.length === 0) throw new RangeError('mediana di un insieme vuoto');
  const ordinati = [...valori].sort((a, b) => a - b);
  const meta = Math.floor(ordinati.length / 2);
  return ordinati.length % 2 === 1 ? ordinati[meta] : (ordinati[meta - 1] + ordinati[meta]) / 2;
}

/** Arrotondamento ai centesimi, robusto agli errori di virgola mobile (0.1 + 0.2). */
export function arrotonda(valore: number): number {
  return Math.round((valore + Number.EPSILON) * 100) / 100;
}

export function somma(valori: readonly number[]): number {
  return arrotonda(valori.reduce((a, b) => a + b, 0));
}
