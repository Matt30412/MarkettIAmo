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

/** Distanza in linea d'aria (formula dell'emisenoverso), in km. */
export function distanzaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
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
