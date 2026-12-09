/**
 * Accesso ai dati del catalogo. Oggi legge i dati di esempio in memoria;
 * quando ci sarà Supabase, queste funzioni diventeranno le query al database.
 */
import { CATENE, GRUPPI, NEGOZI, OFFERTE, POSIZIONE_UTENTE, PRODOTTI } from '@/data/mock';
import type { Catena, Gruppo, Negozio, Offerta, Prodotto } from '@/data/types';
import { inizioGiorno } from '@/lib/formato';

export function catena(id: string): Catena {
  const c = CATENE.find((x) => x.id === id);
  if (!c) throw new Error(`Catena sconosciuta: ${id}`);
  return c;
}

export function prodotto(id: string): Prodotto | undefined {
  return PRODOTTI.find((p) => p.id === id);
}

export function gruppo(id: string): Gruppo {
  const g = GRUPPI.find((x) => x.id === id);
  if (!g) throw new Error(`Gruppo sconosciuto: ${id}`);
  return g;
}

export function prodottiDelGruppo(gruppoId: string): Prodotto[] {
  return PRODOTTI.filter((p) => p.gruppoId === gruppoId);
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

export type NegozioVicino = Negozio & { distanzaKm: number };

/** Il negozio più vicino all'utente per ogni catena. */
export function negozioPiuVicino(catenaId: string): NegozioVicino {
  const candidati = NEGOZI.filter((n) => n.catenaId === catenaId)
    .map((n) => ({ ...n, distanzaKm: distanzaKm(POSIZIONE_UTENTE, n) }))
    .sort((a, b) => a.distanzaKm - b.distanzaKm);
  if (candidati.length === 0) throw new Error(`Nessun negozio per ${catenaId}`);
  return candidati[0];
}

/** Un'offerta è "di questa settimana" se non è ancora scaduta. */
export function attiva(o: Offerta, oggi = new Date()): boolean {
  return o.validaAl >= inizioGiorno(oggi);
}

export function offerteAttive(): Offerta[] {
  return OFFERTE.filter((o) => attiva(o));
}

export function offerteDelProdotto(prodottoId: string): Offerta[] {
  return offerteAttive()
    .filter((o) => o.prodottoId === prodottoId)
    .sort((a, b) => a.prezzo - b.prezzo);
}

/** Prezzo al kg/litro/pezzo di un'offerta. */
export function prezzoPerUnita(o: Offerta): number {
  const p = prodotto(o.prodottoId);
  return p ? o.prezzo / p.quantita : o.prezzo;
}

/** Ricerca semplice su nome, marca e gruppo, senza accenti e maiuscole. */
export function cerca(testo: string): Prodotto[] {
  const q = normalizza(testo);
  if (!q) return [];
  const parole = q.split(/\s+/);
  return PRODOTTI.filter((p) => {
    const campo = normalizza(`${p.nome} ${p.marca} ${gruppo(p.gruppoId).nome}`);
    return parole.every((w) => campo.includes(w));
  });
}

function normalizza(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}
