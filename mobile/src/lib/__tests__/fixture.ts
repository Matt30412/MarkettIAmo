/** Catalogo minimo e deterministico per i test delle funzioni pure. */
import type { DatiCatalogo, Offerta } from '@/data/types';

export const OGGI = new Date(2026, 11, 19);
const DAL = new Date(2026, 11, 15);
const AL = new Date(2026, 11, 28);

let progressivo = 0;
export function offerta(parziale: Partial<Offerta> & Pick<Offerta, 'prodottoId' | 'catenaId' | 'prezzo'>): Offerta {
  progressivo += 1;
  return {
    id: `o${progressivo}`,
    soloConCarta: false,
    validaDal: DAL,
    validaAl: AL,
    fonte: 'Volantino di prova',
    urlFonte: 'https://example.org/volantino',
    ...parziale,
  };
}

/**
 * Casa a (40.80, 14.05). Tre catene:
 *  - "vicino" a ~0,5 km, prezzi medi;
 *  - "lontano" a ~5 km, molto economico su pasta e caffè;
 *  - "medio" a ~1 km, economico solo sul latte.
 */
export function catalogo(offerte: Offerta[]): DatiCatalogo {
  return {
    versione: 1,
    generatoIl: OGGI.toISOString(),
    posizione: { nome: 'Casa', lat: 40.8, lng: 14.05 },
    disclaimer: { versione: 1, testo: 'Fa fede il volantino.' },
    catene: [
      { id: 'vicino', nome: 'Vicino' },
      { id: 'lontano', nome: 'Lontano' },
      { id: 'medio', nome: 'Medio' },
    ],
    negozi: [
      { id: 'n-vicino', catenaId: 'vicino', zona: 'A', lat: 40.8045, lng: 14.05 },
      { id: 'n-vicino-2', catenaId: 'vicino', zona: 'A', lat: 40.83, lng: 14.05 },
      { id: 'n-lontano', catenaId: 'lontano', zona: 'B', lat: 40.845, lng: 14.05 },
      { id: 'n-medio', catenaId: 'medio', zona: 'C', lat: 40.809, lng: 14.05 },
    ],
    gruppi: [
      { id: 'pasta', nome: 'Pasta', unita: 'kg' },
      { id: 'latte', nome: 'Latte', unita: 'l' },
      { id: 'caffe', nome: 'Caffè', unita: 'kg' },
      { id: 'sale', nome: 'Sale', unita: 'kg' },
    ],
    prodotti: [
      { id: 'spaghetti', nome: 'Spaghetti', marca: 'A', quantita: 0.5, formato: '500 g', gruppoId: 'pasta' },
      { id: 'penne', nome: 'Penne', marca: 'B', quantita: 1, formato: '1 kg', gruppoId: 'pasta' },
      { id: 'latte', nome: 'Latte intero', marca: 'C', quantita: 1, formato: '1 l', gruppoId: 'latte' },
      { id: 'caffe', nome: 'Caffè', marca: 'D', quantita: 0.25, formato: '250 g', gruppoId: 'caffe' },
      { id: 'sale', nome: 'Sale', marca: 'E', quantita: 1, formato: '1 kg', gruppoId: 'sale' },
    ],
    offerte,
  };
}
