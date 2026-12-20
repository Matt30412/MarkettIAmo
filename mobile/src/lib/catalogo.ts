/**
 * Funzioni pure di interrogazione sul catalogo della zona (`DatiCatalogo`).
 * Funzionano allo stesso modo sui dati live di Supabase, sulla cache locale e sul fallback demo.
 */
import type { Catena, DatiCatalogo, Gruppo, Negozio, Offerta, Prodotto } from '@/data/types';
import { inizioGiorno } from '@/lib/formato';

export type NegozioVicino = Negozio & { distanzaKm: number };

export function catena(dati: DatiCatalogo, id: string): Catena | undefined {
  return dati.catene.find((x) => x.id === id);
}

export function prodotto(dati: DatiCatalogo, id: string): Prodotto | undefined {
  return dati.prodotti.find((p) => p.id === id);
}

export function gruppo(dati: DatiCatalogo, id: string): Gruppo | undefined {
  return dati.gruppi.find((x) => x.id === id);
}

export function prodottiDelGruppo(dati: DatiCatalogo, gruppoId: string): Prodotto[] {
  return dati.prodotti.filter((p) => p.gruppoId === gruppoId);
}

/**
 * Distanza tra due coordinate GPS, in km: la geodetica sull'ellissoide WGS84 (formula di Vincenty),
 * precisa al millimetro e uguale a quella che calcola PostGIS sul server (`st_distance` su geography).
 * È la distanza "in linea d'aria": i km di strada sono stimati in `confronto.ts` e `posizione.ts`.
 */
export function distanzaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  if (a.lat === b.lat && a.lng === b.lng) return 0;
  const A = 6378137; // semiasse maggiore WGS84 (m)
  const F = 1 / 298.257223563; // schiacciamento WGS84
  const B = A * (1 - F);
  const rad = (g: number) => (g * Math.PI) / 180;
  const L = rad(b.lng - a.lng);
  const U1 = Math.atan((1 - F) * Math.tan(rad(a.lat)));
  const U2 = Math.atan((1 - F) * Math.tan(rad(b.lat)));
  const sinU1 = Math.sin(U1);
  const cosU1 = Math.cos(U1);
  const sinU2 = Math.sin(U2);
  const cosU2 = Math.cos(U2);

  let lambda = L;
  for (let i = 0; i < 200; i++) {
    const sinLambda = Math.sin(lambda);
    const cosLambda = Math.cos(lambda);
    const sinSigma = Math.sqrt(
      (cosU2 * sinLambda) ** 2 + (cosU1 * sinU2 - sinU1 * cosU2 * cosLambda) ** 2,
    );
    if (sinSigma === 0) return 0;
    const cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda;
    const sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma;
    const cos2Alpha = 1 - sinAlpha ** 2;
    const cos2SigmaM = cos2Alpha !== 0 ? cosSigma - (2 * sinU1 * sinU2) / cos2Alpha : 0;
    const C = (F / 16) * cos2Alpha * (4 + F * (4 - 3 * cos2Alpha));
    const precedente = lambda;
    lambda =
      L +
      (1 - C) * F * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM ** 2)));
    if (Math.abs(lambda - precedente) < 1e-12) {
      const u2 = (cos2Alpha * (A * A - B * B)) / (B * B);
      const kA = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
      const kB = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
      const deltaSigma =
        kB *
        sinSigma *
        (cos2SigmaM +
          (kB / 4) *
            (cosSigma * (-1 + 2 * cos2SigmaM ** 2) -
              (kB / 6) * cos2SigmaM * (-3 + 4 * sinSigma ** 2) * (-3 + 4 * cos2SigmaM ** 2)));
      return (B * kA * (sigma - deltaSigma)) / 1000;
    }
  }
  // Punti quasi agli antipodi (non succede in Italia): ripiego sulla sfera.
  return distanzaSfera(a, b);
}

/** Distanza sulla sfera (emisenoverso): solo ripiego per i punti antipodali. */
function distanzaSfera(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371.0088;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function conDistanza(dati: DatiCatalogo, n: Negozio): NegozioVicino {
  return { ...n, distanzaKm: n.distanzaKm ?? distanzaKm(dati.posizione, n) };
}

/** Verifica se un'offerta è valida per un determinato punto vendita. */
export function offertaValidaPerNegozio(o: Offerta, n: Negozio): boolean {
  if (o.negozioId != null) {
    return o.negozioId === n.id;
  }
  if (o.catenaId !== n.catenaId) return false;
  return o.zonaVolantinoId == null || n.zonaVolantinoId === o.zonaVolantinoId;
}

/** Il negozio più comodo per l'utente (più vicino, o meno fuori strada) per una catena (opzionalmente filtrato per zona volantino). */
export function negozioPiuVicino(
  dati: DatiCatalogo,
  catenaId: string,
  zonaVolantinoId?: number | null,
): NegozioVicino | undefined {
  const dellaCatena = dati.negozi.filter((n) => n.catenaId === catenaId);
  const compatibili =
    zonaVolantinoId != null ? dellaCatena.filter((n) => n.zonaVolantinoId === zonaVolantinoId) : dellaCatena;
  const pool = compatibili.length > 0 ? compatibili : dellaCatena;
  // Sul tragitto conta la deviazione (il negozio sulla strada), altrimenti la distanza.
  const comodita = (n: NegozioVicino) => n.deviazioneKm ?? n.distanzaKm;
  const candidati = pool.map((n) => conDistanza(dati, n)).sort((a, b) => comodita(a) - comodita(b));
  return candidati[0];
}

/**
 * Restituisce il punto vendita associato all'offerta:
 * - se `o.negozioId != null` (es. offerta diretta `partner_api`), restituisce esattamente quel negozio;
 * - altrimenti il negozio più vicino della catena/zona volantino.
 */
export function negozioPerOfferta(dati: DatiCatalogo, o: Offerta): NegozioVicino | undefined {
  if (o.negozioId != null) {
    const diretto = dati.negozi.find((n) => n.id === o.negozioId);
    if (diretto) return conDistanza(dati, diretto);
  }
  return negozioPiuVicino(dati, o.catenaId, o.zonaVolantinoId);
}

/** Un'offerta è "di questa settimana" se non è ancora scaduta. */
export function attiva(o: Offerta, oggi = new Date()): boolean {
  return o.validaAl >= inizioGiorno(oggi);
}

/** Le offerte valide oggi. Quelle solo con carta fedeltà non si mostrano mai, in nessuna schermata. */
export function offerteAttive(dati: DatiCatalogo, oggi = new Date()): Offerta[] {
  return dati.offerte.filter((o) => attiva(o, oggi) && !o.soloConCarta);
}

export function offerteDelProdotto(dati: DatiCatalogo, prodottoId: string, oggi = new Date()): Offerta[] {
  return offerteAttive(dati, oggi)
    .filter((o) => o.prodottoId === prodottoId)
    .sort((a, b) => a.prezzo - b.prezzo);
}

/** Prezzo al kg/litro/pezzo di un'offerta. */
export function prezzoPerUnita(dati: DatiCatalogo, o: Offerta): number {
  const p = prodotto(dati, o.prodottoId);
  return p ? o.prezzo / p.quantita : o.prezzo;
}

/** Ricerca semplice su nome, marca e gruppo, senza accenti e maiuscole. */
export function cerca(dati: DatiCatalogo, testo: string): Prodotto[] {
  const q = normalizza(testo);
  if (!q) return [];
  const parole = q.split(/\s+/);
  return dati.prodotti.filter((p) => {
    const nomeGruppo = gruppo(dati, p.gruppoId)?.nome ?? '';
    const campo = normalizza(`${p.nome} ${p.marca} ${nomeGruppo}`);
    return parole.every((w) => campo.includes(w));
  });
}

function normalizza(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}
