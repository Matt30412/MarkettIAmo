/**
 * Dove cerca i supermercati l'app: vicino a un punto (GPS, indirizzo o comune) entro un raggio,
 * oppure lungo un tragitto (es. lavoro → casa) con una deviazione massima.
 *
 * Funzioni pure: niente GPS né rete qui dentro, così si testano in Node e girano anche offline.
 * Le distanze tra due punti sono geodetiche (WGS84, `distanzaKm`); i km di strada sono stimati
 * dalla linea d'aria × `FATTORE_STRADA`, come in `confronto.ts` e sul server (`fattore_strada()`).
 */
import type { DatiCatalogo, Negozio, ZonaScaricata } from '@/data/types';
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

/** Un punto letto dalla memoria del telefono è utilizzabile? */
export function ePunto(x: unknown): x is Punto {
  if (typeof x !== 'object' || x === null) return false;
  const p = x as Record<string, unknown>;
  const entro = (v: unknown, max: number) => typeof v === 'number' && Math.abs(v) <= max;
  return typeof p.nome === 'string' && typeof p.fonte === 'string' && entro(p.lat, 90) && entro(p.lng, 180);
}

export type Area =
  | { tipo: 'vicino'; centro: Punto; raggioKm: number }
  | { tipo: 'tragitto'; partenza: Punto; arrivo: Punto; deviazioneMaxKm: number };

export const RAGGI_KM = [5, 10, 15, 20] as const;
export const RAGGIO_PREDEFINITO_KM = 10;
export const DEVIAZIONI_KM = [2, 3, 5, 8] as const;
export const DEVIAZIONE_PREDEFINITA_KM = 3;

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

/** Il server accetta al massimo un raggio di 25 km, una deviazione di 15 km e tragitti di 100 km. */
export const RAGGIO_MAX_SERVER_KM = 25;
export const DEVIAZIONE_MAX_SERVER_KM = 15;
export const TRAGITTO_MAX_KM = 100;
/** Margine scaricato in più: piccoli spostamenti non richiedono un nuovo download. */
const MARGINE_RAGGIO_KM = 5;
const MARGINE_DEVIAZIONE_KM = 2;

/** Coordinate a 3 decimali (~100 m): la precisione che il server usa, senza mandare la posizione esatta. */
function arrotonda(p: { lat: number; lng: number }): { lat: number; lng: number } {
  return { lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 };
}

/** La zona esatta che serve per l'area scelta (senza margine). */
export function zonaRichiesta(area: Area): ZonaScaricata {
  if (area.tipo === 'vicino') {
    return { tipo: 'vicino', lat: area.centro.lat, lng: area.centro.lng, raggioKm: area.raggioKm };
  }
  return {
    tipo: 'tragitto',
    partenza: { lat: area.partenza.lat, lng: area.partenza.lng },
    arrivo: { lat: area.arrivo.lat, lng: area.arrivo.lng },
    deviazioneKm: area.deviazioneMaxKm,
  };
}

/** La zona da chiedere al server: arrotondata a ~100 m e con il margine, entro i limiti del server. */
export function zonaDaScaricare(z: ZonaScaricata): ZonaScaricata {
  if (z.tipo === 'vicino') {
    return {
      tipo: 'vicino',
      ...arrotonda(z),
      raggioKm: Math.min(Math.ceil(z.raggioKm + MARGINE_RAGGIO_KM), RAGGIO_MAX_SERVER_KM),
    };
  }
  return {
    tipo: 'tragitto',
    partenza: arrotonda(z.partenza),
    arrivo: arrotonda(z.arrivo),
    deviazioneKm: Math.min(z.deviazioneKm + MARGINE_DEVIAZIONE_KM, DEVIAZIONE_MAX_SERVER_KM),
  };
}

/** Il tragitto è più lungo di quanto il server accetti? (per avvisare prima di chiedere) */
export function tragittoTroppoLungo(area: Area): boolean {
  return area.tipo === 'tragitto' && distanzaKm(area.partenza, area.arrivo) > TRAGITTO_MAX_KM;
}

/** Il cerchio che contiene tutto il corridoio di un tragitto. */
function cerchioDelTragitto(z: Extract<ZonaScaricata, { tipo: 'tragitto' }>) {
  return {
    lat: (z.partenza.lat + z.arrivo.lat) / 2,
    lng: (z.partenza.lng + z.arrivo.lng) / 2,
    // Ogni punto del corridoio dista dal centro al più metà tragitto + la deviazione.
    raggioKm: distanzaKm(z.partenza, z.arrivo) / 2 + z.deviazioneKm,
  };
}

/** Una zona già scaricata copre quella richiesta? (per riusare la cache senza riscaricare) */
export function zonaCopre(scaricata: ZonaScaricata, richiesta: ZonaScaricata): boolean {
  if (scaricata.tipo === 'vicino') {
    return cerchioCopre(scaricata, richiesta.tipo === 'vicino' ? richiesta : cerchioDelTragitto(richiesta));
  }
  if (richiesta.tipo === 'vicino') return false;
  // Spostare partenza o arrivo di d km cambia la deviazione di un negozio al più di 2·d (in linea d'aria).
  const spostamento = distanzaKm(scaricata.partenza, richiesta.partenza) + distanzaKm(scaricata.arrivo, richiesta.arrivo);
  return richiesta.deviazioneKm + 2 * spostamento * FATTORE_STRADA <= scaricata.deviazioneKm + 0.01;
}

/** Un cerchio già scaricato copre quello richiesto? */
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

export type { ZonaScaricata };
