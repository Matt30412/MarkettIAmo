import type { UnitaConfronto } from '@/data/types';

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];

/** 1.5 → "1,50 €" (formattazione manuale: non dipende dal supporto Intl del motore JS). */
export function euro(valore: number): string {
  const [interi, decimali] = Math.abs(valore).toFixed(2).split('.');
  const conPunti = interi.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${valore < 0 ? '−' : ''}${conPunti},${decimali} €`;
}

/** Prezzo al kg/litro/pezzo, es. "1,78 €/kg". */
export function prezzoUnitario(valore: number, unita: UnitaConfronto): string {
  return `${euro(valore)}/${unita}`;
}

/** Percentuale di sconto arrotondata, es. "−31%". */
export function sconto(prezzo: number, prezzoPrima?: number): string | null {
  if (!prezzoPrima || prezzoPrima <= prezzo) return null;
  return `−${Math.round((1 - prezzo / prezzoPrima) * 100)}%`;
}

/** "lun 7 dic" */
export function data(d: Date): string {
  return `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}`;
}

/** "0,8 km" o "350 m" */
export function distanza(km: number): string {
  if (km < 1) return `${Math.round((km * 1000) / 10) * 10} m`;
  return `${km.toFixed(1).replace('.', ',')} km`;
}

/** Testo della validità rispetto a oggi: "fino a dom 13 dic" o "da mar 9 dic". */
export function validita(dal: Date, al: Date, oggi = new Date()): string {
  if (inizioGiorno(oggi) < dal) return `dal ${data(dal)} al ${data(al)}`;
  return `fino a ${data(al)}`;
}

export function inizioGiorno(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function stessoGiorno(a: Date, b: Date): boolean {
  return inizioGiorno(a).getTime() === inizioGiorno(b).getTime();
}
