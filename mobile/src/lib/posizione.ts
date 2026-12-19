/**
 * Dove cerca i supermercati l'app: vicino a un punto (GPS, indirizzo o comune) entro un raggio,
 * oppure lungo un tragitto (es. lavoro → casa) con una deviazione massima.
 *
 * Funzioni pure: niente GPS né rete qui dentro, così si testano in Node e girano anche offline.
 * Le distanze stradali sono stimate dalla linea d'aria × `FATTORE_STRADA`, come in `confronto.ts`.
 */
import type { DatiCatalogo, Negozio } from '@/data/types';
import { distanzaKm, offertaValidaPerNegozio } from '@/lib/catalogo';

export const FATTORE_STRADA = 1.3;

/** Da dove viene un punto: serve solo per l'etichetta e per sapere se aggiornarlo dal GPS. */
export type FontePunto = 'gps' | 'indirizzo' | 'comune';

export type Punto = {
  nome: string;
  lat: number;
  lng: number;
  fonte: FontePunto;
};

export type Area =
  | { tipo: 'vicino'; centro: Punto; raggioKm: number }
  | { tipo: 'tragitto'; partenza: Punto; arrivo: Punto; deviazioneMaxKm: number };

export const RAGGI_KM = [5, 10, 15, 20] as const;
export const RAGGIO_PREDEFINITO_KM = 10;
export const DEVIAZIONI_KM = [2, 3, 5, 8] as const;
export const DEVIAZIONE_PREDEFINITA_KM = 3;

/** Il raggio massimo che il server accetta in `pacchetto_zona` (oltre lo taglia a 25 km). */
const RAGGIO_MAX_RICHIESTA_KM = 25;

/**
 * Comuni e quartieri dell'area pilota e dintorni, per chi non vuole attivare il GPS
 * o quando l'indirizzo non si trova. Coordinate del centro, approssimate.
 */
export const COMUNI: readonly Punto[] = [
  { nome: 'Monte di Procida', lat: 40.7978, lng: 14.0497, fonte: 'comune' },
  { nome: 'Bacoli', lat: 40.7987, lng: 14.0795, fonte: 'comune' },
  { nome: 'Bacoli, Fusaro', lat: 40.8197, lng: 14.0563, fonte: 'comune' },
  { nome: 'Pozzuoli', lat: 40.8231, lng: 14.1222, fonte: 'comune' },
  { nome: 'Pozzuoli, Arco Felice', lat: 40.8378, lng: 14.0905, fonte: 'comune' },
  { nome: 'Pozzuoli, Licola', lat: 40.8617, lng: 14.0431, fonte: 'comune' },
  { nome: 'Pozzuoli, Monterusciello', lat: 40.8556, lng: 14.0934, fonte: 'comune' },
  { nome: 'Quarto', lat: 40.8786, lng: 14.1425, fonte: 'comune' },
  { nome: 'Napoli, Bagnoli', lat: 40.8098, lng: 14.1727, fonte: 'comune' },
  { nome: 'Napoli, Fuorigrotta', lat: 40.8268, lng: 14.1935, fonte: 'comune' },
];

export const PUNTO_PREDEFINITO: Punto = COMUNI[0];

export function areaPredefinita(): Area {
  return { tipo: 'vicino', centro: PUNTO_PREDEFINITO, raggioKm: RAGGIO_PREDEFINITO_KM };
}

/** Il punto da cui si parte: il centro, o la partenza del tragitto. */
export function partenza(area: Area): Punto {
  return area.tipo === 'vicino' ? area.centro : area.partenza;
}

/** Il punto dove si torna: lo stesso centro (andata e ritorno), o l'arrivo del tragitto. */
export function arrivo(area: Area): Punto {
  return area.tipo === 'vicino' ? area.centro : area.arrivo;
}

/** Km stradali in più per passare da `negozio` andando da `a` a `b` (0 se è sulla strada). */
export function deviazioneKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  negozio: { lat: number; lng: number },
  fattoreStrada = FATTORE_STRADA,
): number {
  const extra = distanzaKm(a, negozio) + distanzaKm(negozio, b) - distanzaKm(a, b);
  return Math.max(0, extra) * fattoreStrada;
}

/** Il negozio rientra nell'area scelta? */
export function negozioInArea(area: Area, negozio: { lat: number; lng: number }): boolean {
  if (area.tipo === 'vicino') return distanzaKm(area.centro, negozio) <= area.raggioKm;
  return deviazioneKm(area.partenza, area.arrivo, negozio) <= area.deviazioneMaxKm;
}

/** Il cerchio da chiedere al server (`pacchetto_zona`) per coprire tutta l'area. */
export function cerchioRichiesta(area: Area): { lat: number; lng: number; raggioKm: number } {
  if (area.tipo === 'vicino') {
    return { lat: area.centro.lat, lng: area.centro.lng, raggioKm: area.raggioKm };
  }
  const lat = (area.partenza.lat + area.arrivo.lat) / 2;
  const lng = (area.partenza.lng + area.arrivo.lng) / 2;
  // Ogni punto del corridoio dista dal centro al più metà tragitto + la deviazione.
  const raggio = distanzaKm(area.partenza, area.arrivo) / 2 + area.deviazioneMaxKm + 1;
  return { lat, lng, raggioKm: Math.min(Math.ceil(raggio), RAGGIO_MAX_RICHIESTA_KM) };
}

/** Un cerchio già scaricato copre quello richiesto? (per riusare la cache senza riscaricare) */
export function cerchioCopre(
  scaricato: { lat: number; lng: number; raggioKm: number },
  richiesto: { lat: number; lng: number; raggioKm: number },
): boolean {
  return distanzaKm(scaricato, richiesto) + richiesto.raggioKm <= scaricato.raggioKm + 0.05;
}

/**
 * Il catalogo visto dall'area scelta: solo i negozi dentro l'area, con la distanza dalla partenza
 * (e la deviazione, sul tragitto), solo le offerte valide in almeno uno di quei negozi (mai quelle
 * solo con carta fedeltà) e solo le catene presenti. Tutte le schermate e il confronto lavorano su questo.
 */
export function datiPerArea(dati: DatiCatalogo, area: Area): DatiCatalogo {
  const da = partenza(area);
  const a = arrivo(area);
  const negozi: Negozio[] = dati.negozi
    .filter((n) => negozioInArea(area, n))
    .map((n) => ({
      ...n,
      distanzaKm: distanzaKm(da, n),
      deviazioneKm: area.tipo === 'tragitto' ? deviazioneKm(da, a, n) : undefined,
    }));
  const offerte = dati.offerte.filter(
    (o) => !o.soloConCarta && negozi.some((n) => offertaValidaPerNegozio(o, n)),
  );
  const conNegozi = new Set(negozi.map((n) => n.catenaId));
  return {
    ...dati,
    posizione: { nome: da.nome, lat: da.lat, lng: da.lng },
    arrivo: area.tipo === 'tragitto' ? { nome: a.nome, lat: a.lat, lng: a.lng } : undefined,
    negozi,
    offerte,
    catene: dati.catene.filter((c) => conNegozi.has(c.id)),
  };
}

/** Etichetta breve dell'area, per l'intestazione: "Pozzuoli · 10 km" o "Lavoro → Casa". */
export function etichettaArea(area: Area): string {
  if (area.tipo === 'vicino') return `${area.centro.nome} · ${area.raggioKm} km`;
  return `${area.partenza.nome} → ${area.arrivo.nome}`;
}

/** Il comune dell'elenco più vicino a un punto, per dare un nome leggibile alla posizione GPS. */
export function comunePiuVicino(p: { lat: number; lng: number }): Punto {
  return [...COMUNI].sort((x, y) => distanzaKm(p, x) - distanzaKm(p, y))[0];
}

/**
 * Link di Google Maps con partenza, fermate in ordine e arrivo, in auto. Funziona su iOS, Android
 * e web (apre l'app se installata). Senza fermate è il percorso diretto.
 */
export function urlPercorso(
  da: { lat: number; lng: number },
  fermate: readonly { lat: number; lng: number }[],
  a: { lat: number; lng: number },
): string {
  const coord = (p: { lat: number; lng: number }) => `${p.lat},${p.lng}`;
  const parametri = [
    ['api', '1'],
    ['origin', coord(da)],
    ['destination', coord(a)],
    ...(fermate.length > 0 ? [['waypoints', fermate.map(coord).join('|')]] : []),
    ['travelmode', 'driving'],
  ];
  return `https://www.google.com/maps/dir/?${parametri.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
