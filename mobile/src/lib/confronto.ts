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
 * per `fattoreStrada` (1,3: valore tipico in zona urbana). Con `costoKm = 0` la distanza non conta.
 *
 * Il viaggio si misura da `dati.posizione` (partenza) a `dati.arrivo` (se manca, si torna alla
 * partenza). Si conta solo la strada IN PIÙ rispetto ad andare dritti:
 * - vicino a casa (partenza = arrivo): un negozio costa andata e ritorno, lo split casa → A → B → casa;
 * - sul tragitto (es. lavoro → casa): un negozio sulla strada costa quasi zero, uno fuori mano la
 *   deviazione; per lo split si sceglie l'ordine delle due fermate che allunga meno il giro.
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
import { FATTORE_STRADA } from '@/lib/posizione';
import {
  arrotonda,
  prodottiAmmessi,
  type Riferimento,
  riferimentoConfezione,
  riferimentoOfferta,
  riferimentoZona,
  type RiferimentoZona,
  risparmio,
  somma,
} from '@/lib/riferimento';

export type OpzioniConfronto = {
  /** Euro per km stradale (carburante + usura). 0 = ignora la distanza. */
  costoKm?: number;
  /** Rapporto km stradali / km in linea d'aria. */
  fattoreStrada?: number;
  /** Lo split si propone solo se fa risparmiare almeno questa cifra, viaggio incluso. */
  sogliaSplit?: number;
  /** 1 = mai proporre la spesa divisa su due negozi. */
  fermateMax?: 1 | 2;
  /** Quanti dei migliori negozi singoli considerare per le coppie (limita il calcolo). */
  candidatiSplit?: number;
  oggi?: Date;
};

export const OPZIONI_PREDEFINITE = {
  costoKm: 0.25,
  fattoreStrada: FATTORE_STRADA,
  sogliaSplit: 2,
  candidatiSplit: 40,
  fermateMax: 2,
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
  riferimento: Riferimento;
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

type Coordinate = { lat: number; lng: number };
/** Partenza e arrivo del giro: coincidono quando si fa la spesa vicino a casa. */
type Giro = { da: Coordinate; a: Coordinate };

type Contesto = {
  dati: DatiCatalogo;
  offerte: Offerta[];
  ammessi: Map<string, Set<string>>;
  zona: Map<string, RiferimentoZona>;
  giro: Giro;
};

export function confrontaLista(
  dati: DatiCatalogo,
  lista: readonly VoceLista[],
  opzioni: OpzioniConfronto = {},
): RisultatoConfronto {
  const o = { ...OPZIONI_PREDEFINITE, ...opzioni };
  const offerte = offerteAttive(dati, o.oggi);

  const ammessi = new Map(lista.map((v) => [v.id, prodottiAmmessi(dati, v)]));
  const zona = new Map<string, RiferimentoZona>();
  for (const voce of lista) {
    const ids = ammessi.get(voce.id)!;
    const rif = riferimentoZona(offerte.filter((x) => ids.has(x.prodottoId)), (x) => quantita(dati, x));
    if (rif) zona.set(voce.id, rif);
  }
  const vociSenzaPrezzo = lista.filter((v) => !zona.has(v.id));
  const vociConPrezzo = lista.filter((v) => zona.has(v.id));
  const giro: Giro = { da: dati.posizione, a: dati.arrivo ?? dati.posizione };
  const ctx: Contesto = { dati, offerte, ammessi, zona, giro };

  const piani = deduplica(
    dati.negozi.map((n) => {
      const negozio: NegozioVicino = { ...n, distanzaKm: distanzaKm(dati.posizione, n) };
      const offerteNegozio = offerte.filter((x) => offertaValidaPerNegozio(x, n));
      return { piano: pianoNegozio(ctx, negozio, offerteNegozio, vociConPrezzo, o), offerteNegozio };
    }),
  ).sort(ordinaPiani);

  const migliore = piani[0];
  const split =
    migliore && o.fermateMax > 1 ? miglioreSplit(piani.slice(0, o.candidatiSplit), migliore, giro, o) : undefined;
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
  const km = arrotonda(kmInPiu(ctx.giro, [negozio]) * o.fattoreStrada);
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

function quantita(dati: DatiCatalogo, o: Offerta): number {
  return trovaProdotto(dati, o.prodottoId)?.quantita ?? 1;
}

function rigaPerVoce(ctx: Contesto, voce: VoceLista, offerteNegozio: Offerta[]): RigaConfronto {
  const ids = ctx.ammessi.get(voce.id)!;
  // `zona` esiste sempre: le voci senza nessun prezzo in zona sono già state escluse.
  const zona = ctx.zona.get(voce.id)!;
  // Voce "gruppo": l'offerta con il prezzo al kg/litro più basso; a parità, la confezione più economica.
  const migliore = offerteNegozio
    .filter((x) => ids.has(x.prodottoId))
    .sort((a, b) => prezzoPerUnita(ctx.dati, a) - prezzoPerUnita(ctx.dati, b) || a.prezzo - b.prezzo)[0];

  if (!migliore) {
    const riferimento = riferimentoConfezione(zona);
    return { voce, stato: 'stimata', costo: arrotonda(riferimento.valore * voce.confezioni), risparmio: 0, riferimento };
  }
  const riferimento = riferimentoOfferta(migliore, quantita(ctx.dati, migliore), zona);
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
  giro: Giro,
  o: Parametri,
): PianoSplit | undefined {
  let ottimo: Omit<PianoSplit, 'vantaggio'> | undefined;
  for (let i = 0; i < candidati.length; i++) {
    for (let j = i + 1; j < candidati.length; j++) {
      const piano = valutaCoppia(candidati[i], candidati[j], giro, o);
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
  giro: Giro,
  o: Parametri,
): Omit<PianoSplit, 'vantaggio'> | undefined {
  // Si sceglie l'ordine delle fermate che allunga meno il giro. Vicino a casa i due ordini sono lo
  // stesso anello (stessa lunghezza): allora come prima tappa mostriamo il negozio più vicino.
  const ab = kmInPiu(giro, [a.negozio, b.negozio]);
  const ba = kmInPiu(giro, [b.negozio, a.negozio]);
  const [primo, secondo] =
    Math.abs(ab - ba) > 1e-9 ? (ab < ba ? [a, b] : [b, a]) : a.negozio.distanzaKm <= b.negozio.distanzaKm ? [a, b] : [b, a];
  const righePrimo: RigaConfronto[] = [];
  const righeSecondo: RigaConfronto[] = [];
  primo.righe.forEach((rp, k) => {
    const rs = secondo.righe[k];
    if (rs.stato === 'offerta' && (rp.stato === 'stimata' || rs.costo < rp.costo)) righeSecondo.push(rs);
    else righePrimo.push(rp);
  });
  const conOfferta = (righe: RigaConfronto[]) => righe.some((r) => r.stato === 'offerta');
  if (!conOfferta(righePrimo) || !conOfferta(righeSecondo)) return undefined;

  const km = arrotonda(Math.min(ab, ba) * o.fattoreStrada);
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

/** Km in linea d'aria in più per fare le fermate rispetto ad andare dritti da `giro.da` a `giro.a`. */
function kmInPiu(giro: Giro, fermate: Coordinate[]): number {
  const punti = [giro.da, ...fermate, giro.a];
  let totale = 0;
  for (let i = 1; i < punti.length; i++) totale += distanzaKm(punti[i - 1], punti[i]);
  return Math.max(0, totale - distanzaKm(giro.da, giro.a));
}

/**
 * Se più negozi della stessa catena hanno esattamente le stesse offerte (stessa zona volantino e
 * nessuna offerta diretta esclusiva), teniamo solo il più comodo: gli altri non sono mai migliori.
 */
function deduplica(voci: { piano: PianoNegozio; offerteNegozio: Offerta[] }[]): PianoNegozio[] {
  const perFirma = new Map<string, PianoNegozio>();
  for (const { piano, offerteNegozio } of voci) {
    const chiave = `${piano.catena.id}::${offerteNegozio.map((x) => x.id).sort().join(',')}`;
    const esistente = perFirma.get(chiave);
    // Il "più comodo": meno strada in più (conta sul tragitto), poi il più vicino.
    const meglio =
      !esistente ||
      piano.km < esistente.km ||
      (piano.km === esistente.km && piano.negozio.distanzaKm < esistente.negozio.distanzaKm);
    if (meglio) perFirma.set(chiave, piano);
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
