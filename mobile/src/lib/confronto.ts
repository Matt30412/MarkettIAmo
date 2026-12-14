/**
 * "Dove conviene questa settimana la mia lista?"
 *
 * Valuta le offerte valide per ciascun punto vendita vicino (sia offerte di catena/zona
 * sia offerte dirette `partner_api` legate al singolo `negozioId`) e, per ogni voce della lista,
 * sceglie l'offerta migliore:
 * - voce "prodotto": l'offerta su quell'articolo esatto;
 * - voce "gruppo" (va bene qualsiasi marca): l'offerta con il prezzo al kg/litro più basso.
 *
 * Limite importante: conosciamo solo i prezzi in offerta, non quelli normali di scaffale.
 * Per questo i negozi si ordinano per euro risparmiati sui prodotti in offerta,
 * e per ognuno si mostra quanti prodotti della lista copre.
 */
import type { Catena, DatiCatalogo, Offerta, Prodotto, VoceLista } from '@/data/types';
import {
  catena,
  distanzaKm,
  type NegozioVicino,
  offerteAttive,
  offertaValidaPerNegozio,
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
  /** Voci della lista che hanno un'offerta in questo negozio. */
  trovate: number;
  totale: number;
  risparmio: number;
};

export type OpzioniConfronto = {
  /** Conta anche le offerte valide solo con la carta fedeltà. */
  conCarta: boolean;
};

export function confrontaLista(
  dati: DatiCatalogo,
  lista: VoceLista[],
  opzioni: OpzioniConfronto,
): RisultatoCatena[] {
  const offerte = offerteAttive(dati).filter((o) => opzioni.conCarta || !o.soloConCarta);

  const perNegozio = dati.negozi.map((n) => {
    const distanza = n.distanzaKm ?? distanzaKm(dati.posizione, n);
    const negozio: NegozioVicino = { ...n, distanzaKm: distanza };
    const c = catena(dati, n.catenaId) ?? { id: n.catenaId, nome: n.catenaId };
    const offerteNegozio = offerte.filter((o) => offertaValidaPerNegozio(o, n));
    const righe = lista.map((voce) => rigaPerVoce(dati, voce, offerteNegozio));
    const trovate = righe.filter((r) => r.offerta).length;
    const firma = offerteNegozio.map((o) => o.id).join(',');

    return {
      firma,
      risultato: {
        catena: c,
        negozio,
        righe,
        trovate,
        totale: somma(righe.map((r) => r.costo)),
        risparmio: somma(righe.map((r) => r.risparmio)),
      } satisfies RisultatoCatena,
    };
  });

  // Se più negozi della stessa catena hanno esattamente le stesse offerte (stessa zona volantino
  // e nessuna offerta diretta esclusiva), teniamo solo quello più vicino.
  const miglioriPerFirma = new Map<string, RisultatoCatena>();
  for (const item of perNegozio) {
    const chiave = `${item.risultato.catena.id}::${item.firma}`;
    const esistente = miglioriPerFirma.get(chiave);
    if (!esistente || item.risultato.negozio.distanzaKm < esistente.negozio.distanzaKm) {
      miglioriPerFirma.set(chiave, item.risultato);
    }
  }

  return Array.from(miglioriPerFirma.values()).sort(
    (a, b) =>
      b.risparmio - a.risparmio || b.trovate - a.trovate || a.negozio.distanzaKm - b.negozio.distanzaKm,
  );
}

function rigaPerVoce(dati: DatiCatalogo, voce: VoceLista, offerteNegozio: Offerta[]): RigaConfronto {
  const idAmmessi =
    voce.tipo === 'prodotto' ? [voce.prodottoId] : prodottiDelGruppo(dati, voce.gruppoId).map((p) => p.id);

  const candidate = offerteNegozio
    .filter((o) => idAmmessi.includes(o.prodottoId))
    .sort((a, b) => prezzoPerUnita(dati, a) - prezzoPerUnita(dati, b));

  const migliore = candidate[0];
  if (!migliore) return { voce, costo: 0, risparmio: 0 };

  const costo = migliore.prezzo * voce.confezioni;
  const risparmio = migliore.prezzoPrima ? (migliore.prezzoPrima - migliore.prezzo) * voce.confezioni : 0;
  return { voce, offerta: migliore, prodotto: prodotto(dati, migliore.prodottoId), costo, risparmio };
}

function somma(valori: number[]): number {
  return Math.round(valori.reduce((a, b) => a + b, 0) * 100) / 100;
}
