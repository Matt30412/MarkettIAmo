/**
 * "Dove conviene questa settimana la mia lista?"
 *
 * Per ogni catena prende il negozio più vicino e, per ogni voce della lista, l'offerta
 * migliore del volantino:
 * - voce "prodotto": l'offerta su quell'articolo esatto;
 * - voce "gruppo" (va bene qualsiasi marca): l'offerta con il prezzo al kg/litro più basso.
 *
 * Limite importante (vedi documento di prodotto): conosciamo solo i prezzi in offerta,
 * non quelli di scaffale. Per questo le catene si ordinano per euro risparmiati sui
 * prodotti in offerta, e per ognuna si mostra quanti prodotti della lista copre.
 */
import { CATENE } from '@/data/mock';
import type { Catena, Offerta, Prodotto, VoceLista } from '@/data/types';
import {
  NegozioVicino,
  negozioPiuVicino,
  offerteAttive,
  prezzoPerUnita,
  prodottiDelGruppo,
  prodotto,
} from '@/lib/catalogo';

export type RigaConfronto = {
  voce: VoceLista;
  offerta?: Offerta;
  prodotto?: Prodotto;
  /** Spesa per questa voce (prezzo in offerta × confezioni). */
  costo: number;
  /** Differenza dal prezzo barrato × confezioni (0 se il volantino non lo indica). */
  risparmio: number;
};

export type RisultatoCatena = {
  catena: Catena;
  negozio: NegozioVicino;
  righe: RigaConfronto[];
  /** Voci della lista che hanno un'offerta in questa catena. */
  trovate: number;
  totale: number;
  risparmio: number;
};

export type OpzioniConfronto = {
  /** Conta anche le offerte valide solo con la carta fedeltà. */
  conCarta: boolean;
};

export function confrontaLista(lista: VoceLista[], opzioni: OpzioniConfronto): RisultatoCatena[] {
  const offerte = offerteAttive().filter((o) => opzioni.conCarta || !o.soloConCarta);

  const risultati = CATENE.map((catena): RisultatoCatena => {
    const offerteCatena = offerte.filter((o) => o.catenaId === catena.id);
    const righe = lista.map((voce) => rigaPerVoce(voce, offerteCatena));
    const trovate = righe.filter((r) => r.offerta).length;
    return {
      catena,
      negozio: negozioPiuVicino(catena.id),
      righe,
      trovate,
      totale: somma(righe.map((r) => r.costo)),
      risparmio: somma(righe.map((r) => r.risparmio)),
    };
  });

  return risultati.sort(
    (a, b) =>
      b.risparmio - a.risparmio || b.trovate - a.trovate || a.negozio.distanzaKm - b.negozio.distanzaKm,
  );
}

function rigaPerVoce(voce: VoceLista, offerteCatena: Offerta[]): RigaConfronto {
  const idAmmessi =
    voce.tipo === 'prodotto' ? [voce.prodottoId] : prodottiDelGruppo(voce.gruppoId).map((p) => p.id);

  const candidate = offerteCatena
    .filter((o) => idAmmessi.includes(o.prodottoId))
    .sort((a, b) => prezzoPerUnita(a) - prezzoPerUnita(b));

  const migliore = candidate[0];
  if (!migliore) return { voce, costo: 0, risparmio: 0 };

  const costo = migliore.prezzo * voce.confezioni;
  const risparmio = migliore.prezzoPrima ? (migliore.prezzoPrima - migliore.prezzo) * voce.confezioni : 0;
  return { voce, offerta: migliore, prodotto: prodotto(migliore.prodottoId), costo, risparmio };
}

function somma(valori: number[]): number {
  return Math.round(valori.reduce((a, b) => a + b, 0) * 100) / 100;
}
