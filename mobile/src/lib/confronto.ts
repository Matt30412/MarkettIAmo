/**
 * "Quanto spendo, e dove, per la mia lista?"
 *
 * Per ogni negozio vicino calcola il totale della lista e, in più, la migliore combinazione di
 * DUE negozi (split): ogni voce si compra dove costa meno, e si paga il giro più lungo.
 * Gira sul telefono (ARCHITETTURA.md, D5): funziona offline e la lista non lascia il dispositivo.
 *
 * Come trattiamo i prodotti che un negozio non ha in offerta
 * ----------------------------------------------------------
 * Conosciamo solo i prezzi dei volantini, non quelli di scaffale. Se un negozio non ha in offerta
 * una voce, sommare 0 renderebbe "più conveniente" il negozio con meno offerte. Quindi quella voce
 * entra nel totale con una STIMA del prezzo pieno (vedi `riferimento.ts`), segnata come tale, e
 * il totale è comparabile tra negozi. Le voci senza nessun prezzo in tutta la zona sono escluse da
 * tutti i totali e restituite a parte (`vociSenzaPrezzo`).
 *
 * Distanza
 * --------
 * Il costo del viaggio è `km stradali × costoKm`. I km stradali sono la distanza in linea d'aria
 * per `fattoreStrada` (1,3: valore tipico in zona urbana). Un negozio singolo costa andata e
 * ritorno; lo split costa casa → A → B → casa. Con `costoKm = 0` la distanza non conta.
 */
import type { Catena, DatiCatalogo, Offerta, Prodotto, VoceLista } from '@/data/types';
import {
  catena as trovaCatena,
  distanzaKm,
  type NegozioVicino,
  offerteAttive,
  offertaValidaPerNegozio,
  prezzoPerUnita,
  prodotto as trovaProdotto,
} from '@/lib/catalogo';
import {
  arrotonda,
  prodottiAmmessi,
  type Riferimento,
  riferimentoOfferta,
  riferimentoZona,
  risparmio,
  somma,
} from '@/lib/riferimento';

export type OpzioniConfronto = {
  /** Conta anche le offerte valide solo con la carta fedeltà. */
  conCarta: boolean;
  /** Euro per km stradale (carburante + usura). 0 = ignora la distanza. */
  costoKm?: number;
  /** Rapporto km stradali / km in linea d'aria. */
  fattoreStrada?: number;
  /** Lo split si propone solo se fa risparmiare almeno questa cifra, viaggio incluso. */
  sogliaSplit?: number;
  /** Quanti dei migliori negozi singoli considerare per le coppie (limita il calcolo). */
  candidatiSplit?: number;
  oggi?: Date;
};

export const OPZIONI_PREDEFINITE = {
  costoKm: 0.25,
  fattoreStrada: 1.3,
  sogliaSplit: 2,
  candidatiSplit: 40,
} as const satisfies Partial<OpzioniConfronto>;

/** Esito di una voce in un negozio. */
export type RigaConfronto = {
  voce: VoceLista;
  /**
   * - `offerta`: c'è un'offerta valida in questo negozio;
   * - `stimata`: nessuna offerta qui, il costo è il prezzo pieno stimato della zona.
   */
  stato: 'offerta' | 'stimata';
  offerta?: Offerta;
  prodotto?: Prodotto;
  /** Spesa per questa voce (prezzo × confezioni), stimata se `stato === 'stimata'`. */
  costo: number;
  /** Euro risparmiati rispetto al prezzo di riferimento (0 per le righe stimate). */
  risparmio: number;
  riferimento?: Riferimento;
};

export type PianoNegozio = {
  catena: Catena;
  negozio: NegozioVicino;
  righe: RigaConfronto[];
  /** Voci con un'offerta in questo negozio. */
  trovate: number;
  /** Voci incluse nel totale con il prezzo stimato. */
  stimate: number;
  /** Totale della lista (offerte + stime). */
  totale: number;
  /** Solo la parte stimata del totale: più è alta, meno il totale è affidabile. */
  totaleStimato: number;
  risparmio: number;
  km: number;
  costoViaggio: number;
  /** Il numero su cui si ordina: totale + viaggio. */
  totaleConViaggio: number;
};

export type PianoSplit = {
  /** Le due tappe, nell'ordine del giro. */
  tappe: [PianoNegozio, PianoNegozio];
  totale: number;
  totaleStimato: number;
  risparmio: number;
  km: number;
  costoViaggio: number;
  totaleConViaggio: number;
  /** Quanto si risparmia rispetto al miglior negozio singolo, viaggio incluso. */
  vantaggio: number;
};

export type RisultatoConfronto = {
  /** Negozi ordinati dal più conveniente (totale + viaggio). */
  negozi: PianoNegozio[];
  migliore?: PianoNegozio;
  /** Presente solo se conviene davvero rispetto a `migliore` (almeno `sogliaSplit` euro). */
  split?: PianoSplit;
  /** Voci di cui non conosciamo nessun prezzo in zona: escluse da tutti i totali. */
  vociSenzaPrezzo: VoceLista[];
};

type Parametri = { costoKm: number; fattoreStrada: number; sogliaSplit: number; candidatiSplit: number };

type Contesto = {
  dati: DatiCatalogo;
  offerte: Offerta[];
  ammessi: Map<string, Set<string>>;
  zona: Map<string, Riferimento>;
};

export function confrontaLista(
  dati: DatiCatalogo,
  lista: readonly VoceLista[],
  opzioni: OpzioniConfronto,
): RisultatoConfronto {
  const o = { ...OPZIONI_PREDEFINITE, ...opzioni };
  const offerte = offerteAttive(dati, o.oggi).filter((x) => o.conCarta || !x.soloConCarta);

  const ammessi = new Map(lista.map((v) => [v.id, prodottiAmmessi(dati, v)]));
  const zona = new Map<string, Riferimento>();
  for (const voce of lista) {
    const ids = ammessi.get(voce.id)!;
    const rif = riferimentoZona(offerte.filter((x) => ids.has(x.prodottoId)));
    if (rif) zona.set(voce.id, rif);
  }
  const vociSenzaPrezzo = lista.filter((v) => !zona.has(v.id));
  const vociConPrezzo = lista.filter((v) => zona.has(v.id));
  const ctx: Contesto = { dati, offerte, ammessi, zona };

  const piani = deduplica(
    dati.negozi.map((n) => {
      const km = n.distanzaKm ?? distanzaKm(dati.posizione, n);
      const negozio: NegozioVicino = { ...n, distanzaKm: km };
      const offerteNegozio = offerte.filter((x) => offertaValidaPerNegozio(x, n));
      return { piano: pianoNegozio(ctx, negozio, offerteNegozio, vociConPrezzo, o), offerteNegozio };
    }),
  ).sort(ordinaPiani);

  const migliore = piani[0];
  const split = migliore ? miglioreSplit(piani.slice(0, o.candidatiSplit), migliore, o) : undefined;
  return { negozi: piani, migliore, split, vociSenzaPrezzo };
}

function pianoNegozio(
  ctx: Contesto,
  negozio: NegozioVicino,
  offerteNegozio: Offerta[],
  voci: VoceLista[],
  o: Parametri,
): PianoNegozio {
  const righe = voci.map((voce) => rigaPerVoce(ctx, voce, offerteNegozio));
  const km = arrotonda(2 * negozio.distanzaKm * o.fattoreStrada);
  return riepiloga(
    {
      catena: trovaCatena(ctx.dati, negozio.catenaId) ?? { id: negozio.catenaId, nome: negozio.catenaId },
      negozio,
    },
    righe,
    km,
    o.costoKm,
  );
}

function riepiloga(
  base: Pick<PianoNegozio, 'catena' | 'negozio'>,
  righe: RigaConfronto[],
  km: number,
  costoKm: number,
): PianoNegozio {
  const totale = somma(righe.map((r) => r.costo));
  const costoViaggio = arrotonda(km * costoKm);
  return {
    ...base,
    righe,
    trovate: righe.filter((r) => r.stato === 'offerta').length,
    stimate: righe.filter((r) => r.stato === 'stimata').length,
    totale,
    totaleStimato: somma(righe.filter((r) => r.stato === 'stimata').map((r) => r.costo)),
    risparmio: somma(righe.map((r) => r.risparmio)),
    km,
    costoViaggio,
    totaleConViaggio: arrotonda(totale + costoViaggio),
  };
}

function rigaPerVoce(ctx: Contesto, voce: VoceLista, offerteNegozio: Offerta[]): RigaConfronto {
  const ids = ctx.ammessi.get(voce.id)!;
  const zona = ctx.zona.get(voce.id);
  // Voce "gruppo": l'offerta con il prezzo al kg/litro più basso; a parità, la confezione più economica.
  const migliore = offerteNegozio
    .filter((x) => ids.has(x.prodottoId))
    .sort((a, b) => prezzoPerUnita(ctx.dati, a) - prezzoPerUnita(ctx.dati, b) || a.prezzo - b.prezzo)[0];

  if (!migliore) {
    // Qui `zona` esiste sempre: le voci senza prezzo in zona sono già state escluse.
    return { voce, stato: 'stimata', costo: arrotonda(zona!.valore * voce.confezioni), risparmio: 0, riferimento: zona };
  }
  const riferimento = riferimentoOfferta(migliore, zona);
  return {
    voce,
    stato: 'offerta',
    offerta: migliore,
    prodotto: trovaProdotto(ctx.dati, migliore.prodottoId),
    costo: arrotonda(migliore.prezzo * voce.confezioni),
    risparmio: risparmio(migliore.prezzo, voce.confezioni, riferimento),
    riferimento,
  };
}

/**
 * Prova tutte le coppie tra i migliori negozi singoli. Per ogni voce sceglie la tappa più
 * economica; le voci stimate in entrambe vanno alla prima tappa (costano uguale ovunque).
 * Una coppia vale solo se ognuna delle due tappe ha almeno un'offerta da comprare.
 */
function miglioreSplit(
  candidati: PianoNegozio[],
  migliore: PianoNegozio,
  o: Parametri,
): PianoSplit | undefined {
  let ottimo: Omit<PianoSplit, 'vantaggio'> | undefined;
  for (let i = 0; i < candidati.length; i++) {
    for (let j = i + 1; j < candidati.length; j++) {
      const piano = valutaCoppia(candidati[i], candidati[j], o);
      if (piano && (!ottimo || piano.totaleConViaggio < ottimo.totaleConViaggio)) ottimo = piano;
    }
  }
  if (!ottimo) return undefined;
  const vantaggio = arrotonda(migliore.totaleConViaggio - ottimo.totaleConViaggio);
  return vantaggio >= o.sogliaSplit ? { ...ottimo, vantaggio } : undefined;
}

function valutaCoppia(
  a: PianoNegozio,
  b: PianoNegozio,
  o: Parametri,
): Omit<PianoSplit, 'vantaggio'> | undefined {
  // casa→a→b→casa e casa→b→a→casa sono lo stesso anello (stessa lunghezza): come prima tappa
  // mostriamo il negozio più vicino, che è il percorso più naturale.
  const [primo, secondo] = a.negozio.distanzaKm <= b.negozio.distanzaKm ? [a, b] : [b, a];
  const righePrimo: RigaConfronto[] = [];
  const righeSecondo: RigaConfronto[] = [];
  primo.righe.forEach((rp, k) => {
    const rs = secondo.righe[k];
    if (rs.stato === 'offerta' && (rp.stato === 'stimata' || rs.costo < rp.costo)) righeSecondo.push(rs);
    else righePrimo.push(rp);
  });
  const conOfferta = (righe: RigaConfronto[]) => righe.some((r) => r.stato === 'offerta');
  if (!conOfferta(righePrimo) || !conOfferta(righeSecondo)) return undefined;

  const tra = distanzaKm(primo.negozio, secondo.negozio);
  const km = arrotonda((primo.negozio.distanzaKm + tra + secondo.negozio.distanzaKm) * o.fattoreStrada);
  const tappa1 = riepiloga(primo, righePrimo, 0, 0);
  const tappa2 = riepiloga(secondo, righeSecondo, 0, 0);
  const totale = arrotonda(tappa1.totale + tappa2.totale);
  const costoViaggio = arrotonda(km * o.costoKm);
  return {
    tappe: [tappa1, tappa2],
    totale,
    totaleStimato: arrotonda(tappa1.totaleStimato + tappa2.totaleStimato),
    risparmio: arrotonda(tappa1.risparmio + tappa2.risparmio),
    km,
    costoViaggio,
    totaleConViaggio: arrotonda(totale + costoViaggio),
  };
}

/**
 * Se più negozi della stessa catena hanno esattamente le stesse offerte (stessa zona volantino e
 * nessuna offerta diretta esclusiva), teniamo solo il più vicino: gli altri non sono mai migliori.
 */
function deduplica(voci: { piano: PianoNegozio; offerteNegozio: Offerta[] }[]): PianoNegozio[] {
  const perFirma = new Map<string, PianoNegozio>();
  for (const { piano, offerteNegozio } of voci) {
    const chiave = `${piano.catena.id}::${offerteNegozio.map((x) => x.id).sort().join(',')}`;
    const esistente = perFirma.get(chiave);
    if (!esistente || piano.negozio.distanzaKm < esistente.negozio.distanzaKm) perFirma.set(chiave, piano);
  }
  return [...perFirma.values()];
}

function ordinaPiani(a: PianoNegozio, b: PianoNegozio): number {
  return (
    a.totaleConViaggio - b.totaleConViaggio ||
    a.stimate - b.stimate ||
    a.negozio.distanzaKm - b.negozio.distanzaKm ||
    a.negozio.id.localeCompare(b.negozio.id)
  );
}
