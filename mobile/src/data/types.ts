/**
 * Modello dei dati, pensato per rispecchiare quello che la pipeline dei volantini
 * pubblicherà su Supabase (vedi "Flusso dei dati ogni settimana" nel documento di prodotto).
 */

/** Unità su cui si confronta il prezzo: al kg, al litro o al pezzo. */
export type UnitaConfronto = 'kg' | 'l' | 'pz';

/** Insegna (catena). Solo il nome: niente loghi, per i motivi legali del documento. */
export type Catena = {
  id: string;
  nome: string;
};

/** Punto vendita fisico di una catena. */
export type Negozio = {
  id: string;
  catenaId: string;
  zona: string;
  lat: number;
  lng: number;
};

/**
 * Gruppo di prodotti "equivalenti" (es. pasta di semola, passata di pomodoro):
 * permette il confronto per categoria, con il prezzo al kg/litro come base.
 */
export type Gruppo = {
  id: string;
  nome: string;
  unita: UnitaConfronto;
};

export type Prodotto = {
  id: string;
  nome: string;
  marca: string;
  /** Contenuto della confezione, nell'unità del gruppo (kg, l o pezzi). */
  quantita: number;
  /** Come è scritto sulla confezione, es. "500 g" o "6 x 1,5 l". */
  formato: string;
  gruppoId: string;
  /** Codice a barre, per l'abbinamento con Open Food Facts. */
  ean?: string;
};

/**
 * Riga di volantino: un prodotto in offerta presso una catena.
 * I volantini valgono per catena e zona, non per singolo negozio.
 */
export type Offerta = {
  id: string;
  prodottoId: string;
  catenaId: string;
  prezzo: number;
  /** Prezzo barrato sul volantino, se presente. */
  prezzoPrima?: number;
  /** Offerta valida solo con la carta fedeltà della catena. */
  soloConCarta: boolean;
  validaDal: Date;
  validaAl: Date;
  /** Nome del volantino da cui è stata letta la riga. */
  fonte: string;
};

/** Elemento della lista dei prodotti abituali. */
export type VoceLista =
  | { id: string; tipo: 'prodotto'; prodottoId: string; confezioni: number }
  | { id: string; tipo: 'gruppo'; gruppoId: string; confezioni: number };
