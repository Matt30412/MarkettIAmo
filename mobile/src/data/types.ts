/**
 * Modello dei dati, allineato alla risposta della RPC `pacchetto_zona` su Supabase
 * e usato anche in modalità demo offline con i dati in `mock.ts`.
 */

/** Unità su cui si confronta il prezzo: al kg, al litro o al pezzo. */
export type UnitaConfronto = 'kg' | 'l' | 'pz';

/** Provenienza del prezzo pubblicato. */
export type OrigineOfferta = 'volantino' | 'partner_api' | 'manuale';

/** Motivi ammessi dalla RPC `segnala_errore`. */
export type MotivoSegnalazione =
  | 'prezzo'
  | 'prodotto'
  | 'date'
  | 'carta_fedelta'
  | 'non_trovato'
  | 'link_fonte'
  | 'altro';

/** Insegna (catena). Solo il nome: niente loghi, per i motivi legali del documento. */
export type Catena = {
  id: string;
  nome: string;
};

/** Punto vendita fisico di una catena. */
export type Negozio = {
  id: string;
  catenaId: string;
  nome?: string;
  indirizzo?: string;
  zona: string;
  zonaVolantinoId?: number | null;
  lat: number;
  lng: number;
  /** Km in linea d'aria dal punto di partenza dell'utente. */
  distanzaKm?: number;
  /** Solo in modalità tragitto: km stradali in più per passare da qui. */
  deviazioneKm?: number;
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
 * Riga di offerta: può venire da un volantino (catena + zona) o da un'API partner
 * (singolo negozio, con `negozioId` valorizzato e `origine === 'partner_api'`).
 */
export type Offerta = {
  id: string;
  prodottoId: string;
  catenaId: string;
  zonaVolantinoId?: number | null;
  negozioId?: string | null;
  origine?: OrigineOfferta;
  prezzo: number;
  /** Prezzo barrato sul volantino, se presente. */
  prezzoPrima?: number;
  /** Offerta valida solo con la carta fedeltà della catena. */
  soloConCarta: boolean;
  condizioni?: string | null;
  validaDal: Date;
  validaAl: Date;
  /** Nome del volantino o etichetta della fonte mostrata all'utente. */
  fonte: string;
  /** Link HTTPS alla fonte ufficiale del prezzo (obbligatorio su Supabase). */
  urlFonte: string;
  paginaVolantino?: number | null;
};

/** Testo legale versionato restituito da `pacchetto_zona`. */
export type Disclaimer = {
  versione: number;
  testo: string;
};

/**
 * La zona scaricata dal server: esattamente l'area scelta nell'app (con un po' di margine), così il
 * server restituisce solo i negozi giusti. Raggio → `pacchetto_zona`, tragitto → `pacchetto_tragitto`.
 */
export type ZonaScaricata =
  | { tipo: 'vicino'; lat: number; lng: number; raggioKm: number }
  | {
      tipo: 'tragitto';
      partenza: { lat: number; lng: number };
      arrivo: { lat: number; lng: number };
      deviazioneKm: number;
    };

/** Pacchetto completo del catalogo per una zona. */
export type DatiCatalogo = {
  versione: number;
  generatoIl: string;
  /** Punto di partenza dell'utente (GPS, indirizzo o comune). */
  posizione: { nome: string; lat: number; lng: number };
  /** Solo in modalità tragitto: dove l'utente sta andando (es. casa). Assente = andata e ritorno. */
  arrivo?: { nome: string; lat: number; lng: number };
  /** La zona scaricata dal server (raggio o tragitto), per sapere quando riscaricare. Assente nei dati demo. */
  zona?: ZonaScaricata;
  disclaimer: Disclaimer;
  catene: Catena[];
  negozi: Negozio[];
  gruppi: Gruppo[];
  prodotti: Prodotto[];
  offerte: Offerta[];
};

/** Elemento della lista dei prodotti abituali: un prodotto preciso o un gruppo ("qualsiasi marca"). */
export type VoceLista = {
  id: string;
  confezioni: number;
  /** Nome e dettaglio dell'ultima volta che era nel catalogo (vedi `lib/voci.ts`). */
  nome?: string;
  dettaglio?: string;
} & ({ tipo: 'prodotto'; prodottoId: string } | { tipo: 'gruppo'; gruppoId: string });
