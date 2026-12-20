/**
 * DATI DI ESEMPIO. Prezzi e negozi sono inventati per la bozza: non vengono da
 * volantini reali. Le date sono calcolate sulla settimana corrente, così la bozza
 * mostra sempre offerte "valide" quando le variabili Supabase non sono configurate.
 */
import type {
  Catena,
  DatiCatalogo,
  Disclaimer,
  Gruppo,
  Negozio,
  Offerta,
  OrigineOfferta,
  Prodotto,
  VoceLista,
} from './types';

/** Posizione simulata dell'utente: centro di Monte di Procida (area pilota). */
export const POSIZIONE_UTENTE = { nome: 'Monte di Procida', lat: 40.7978, lng: 14.0497 };

export const DISCLAIMER_DEMO: Disclaimer = {
  versione: 1,
  testo:
    'I prezzi e le offerte mostrati sono letti automaticamente dai volantini pubblicati dai supermercati ' +
    'e possono contenere errori, essere incompleti o non più aggiornati. Fa fede esclusivamente il ' +
    'volantino ufficiale (raggiungibile dal link "Fonte ufficiale" di ogni offerta) o il prezzo esposto in negozio. ' +
    'SuperMarkettiamo non è affiliato alle catene citate e non si assume alcuna responsabilità per ' +
    'informazioni errate, incomplete o non aggiornate, né per decisioni prese sulla base di esse. ' +
    'Se trovi un errore usa "Segnala errore": lo verificheremo.',
};

export const CATENE: Catena[] = [
  { id: 'conad', nome: 'Conad' },
  { id: 'crai', nome: 'Crai' },
  { id: 'despar', nome: 'Despar' },
  { id: 'sole365', nome: 'Sole 365' },
  { id: 'md', nome: 'MD' },
  { id: 'deco', nome: 'Decò' },
];

/**
 * Negozi DI ESEMPIO nell'area pilota (Monte di Procida, Bacoli, Pozzuoli) più uno a Fuorigrotta,
 * per provare il tragitto lavoro → casa. Nomi e coordinate sono indicativi, non punti vendita reali.
 */
export const NEGOZI: Negozio[] = [
  { id: 'crai-monte', catenaId: 'crai', nome: 'Crai Monte di Procida', zona: 'Monte di Procida', lat: 40.7962, lng: 14.0531 },
  { id: 'conad-bacoli', catenaId: 'conad', nome: 'Conad Bacoli', zona: 'Bacoli', lat: 40.8012, lng: 14.0762 },
  { id: 'md-fusaro', catenaId: 'md', nome: 'MD Fusaro', zona: 'Bacoli', lat: 40.8178, lng: 14.0598 },
  { id: 'despar-arco', catenaId: 'despar', nome: 'Despar Arco Felice', zona: 'Arco Felice', lat: 40.8362, lng: 14.0951 },
  { id: 'sole365-monterusciello', catenaId: 'sole365', nome: 'Sole 365 Monterusciello', zona: 'Pozzuoli', lat: 40.8541, lng: 14.0962 },
  { id: 'conad-pozzuoli', catenaId: 'conad', nome: 'Conad Pozzuoli', zona: 'Pozzuoli', lat: 40.8262, lng: 14.1178 },
  { id: 'deco-pozzuoli', catenaId: 'deco', nome: 'Decò Pozzuoli', zona: 'Pozzuoli', lat: 40.8291, lng: 14.1302 },
  { id: 'md-fuorigrotta', catenaId: 'md', nome: 'MD Fuorigrotta', zona: 'Napoli', lat: 40.8247, lng: 14.1983 },
];

export const GRUPPI: Gruppo[] = [
  { id: 'pasta', nome: 'Pasta di semola', unita: 'kg' },
  { id: 'passata', nome: 'Passata di pomodoro', unita: 'kg' },
  { id: 'latte', nome: 'Latte intero', unita: 'l' },
  { id: 'olio', nome: 'Olio extravergine', unita: 'l' },
  { id: 'caffe', nome: 'Caffè macinato', unita: 'kg' },
  { id: 'tonno', nome: "Tonno all'olio", unita: 'kg' },
  { id: 'mozzarella', nome: 'Mozzarella', unita: 'kg' },
  { id: 'uova', nome: 'Uova', unita: 'pz' },
  { id: 'biscotti', nome: 'Biscotti frollini', unita: 'kg' },
  { id: 'acqua', nome: 'Acqua minerale', unita: 'l' },
];

export const PRODOTTI: Prodotto[] = [
  { id: 'barilla-spaghetti', nome: 'Spaghetti n.5', marca: 'Barilla', quantita: 0.5, formato: '500 g', gruppoId: 'pasta' },
  { id: 'dececco-penne', nome: 'Penne rigate n.41', marca: 'De Cecco', quantita: 0.5, formato: '500 g', gruppoId: 'pasta' },
  { id: 'garofalo-spaghetti', nome: 'Spaghetti n.9', marca: 'Garofalo', quantita: 0.5, formato: '500 g', gruppoId: 'pasta' },
  { id: 'mutti-passata', nome: 'Passata di pomodoro', marca: 'Mutti', quantita: 0.7, formato: '700 g', gruppoId: 'passata' },
  { id: 'cirio-passata', nome: 'Passata rustica', marca: 'Cirio', quantita: 0.7, formato: '700 g', gruppoId: 'passata' },
  { id: 'granarolo-latte', nome: 'Latte intero Alta Qualità', marca: 'Granarolo', quantita: 1, formato: '1 l', gruppoId: 'latte' },
  { id: 'parmalat-latte', nome: 'Latte intero UHT', marca: 'Parmalat', quantita: 1, formato: '1 l', gruppoId: 'latte' },
  { id: 'carapelli-olio', nome: 'Olio extravergine Il Frantolio', marca: 'Carapelli', quantita: 1, formato: '1 l', gruppoId: 'olio' },
  { id: 'monini-olio', nome: 'Olio extravergine Classico', marca: 'Monini', quantita: 1, formato: '1 l', gruppoId: 'olio' },
  { id: 'lavazza-caffe', nome: 'Qualità Rossa macinato', marca: 'Lavazza', quantita: 0.25, formato: '250 g', gruppoId: 'caffe' },
  { id: 'kimbo-caffe', nome: 'Espresso Napoletano macinato', marca: 'Kimbo', quantita: 0.25, formato: '250 g', gruppoId: 'caffe' },
  { id: 'riomare-tonno', nome: "Tonno all'olio d'oliva", marca: 'Rio Mare', quantita: 0.24, formato: '3 x 80 g', gruppoId: 'tonno' },
  { id: 'asdomar-tonno', nome: "Tonno all'olio d'oliva", marca: 'Asdomar', quantita: 0.24, formato: '3 x 80 g', gruppoId: 'tonno' },
  { id: 'santalucia-mozzarella', nome: 'Mozzarella', marca: 'Santa Lucia', quantita: 0.1, formato: '100 g', gruppoId: 'mozzarella' },
  { id: 'aia-uova', nome: 'Uova fresche grandi', marca: 'Aia', quantita: 6, formato: '6 uova', gruppoId: 'uova' },
  { id: 'mulinobianco-macine', nome: 'Macine', marca: 'Mulino Bianco', quantita: 0.35, formato: '350 g', gruppoId: 'biscotti' },
  { id: 'lete-acqua', nome: 'Acqua effervescente naturale', marca: 'Lete', quantita: 9, formato: '6 x 1,5 l', gruppoId: 'acqua' },
  { id: 'ferrarelle-acqua', nome: 'Acqua effervescente naturale', marca: 'Ferrarelle', quantita: 9, formato: '6 x 1,5 l', gruppoId: 'acqua' },
  { id: 'kimbo-caffe-grani', nome: 'Caffè in grani Aroma Gold', marca: 'Kimbo', quantita: 1, formato: '1 kg', gruppoId: 'caffe' },
];

/** Inizio (lunedì) della settimana corrente, a mezzanotte. */
function lunediCorrente(): Date {
  const oggi = new Date();
  const d = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
  const giornoSettimana = (d.getDay() + 6) % 7; // 0 = lunedì
  d.setDate(d.getDate() - giornoSettimana);
  return d;
}

function giorno(offset: number): Date {
  const d = lunediCorrente();
  d.setDate(d.getDate() + offset);
  return d;
}

/** Periodo di validità del volantino di ogni catena, in giorni dal lunedì. */
const VOLANTINI: Record<string, [number, number]> = {
  conad: [-2, 8],
  crai: [0, 9],
  despar: [0, 6],
  sole365: [1, 10],
  md: [-3, 6],
  deco: [0, 11],
};

const URL_FONTI_CATENA: Record<string, string> = {
  conad: 'https://www.conad.it/',
  crai: 'https://www.crai.it/',
  despar: 'https://www.mydespar.it/',
  sole365: 'https://www.sole365.it/',
  md: 'https://www.mdspa.it/',
  deco: 'https://www.supermercatideco.it/',
};

function urlFonteDemo(catenaId: string): string {
  return URL_FONTI_CATENA[catenaId] ?? 'https://supermarkettiamo.example.it';
}

/** [prodotto, catena, prezzo, prezzo barrato, solo con carta, origine, negozioId, pagina] */
type RigaVolantino = [
  string,
  string,
  number,
  number | undefined,
  boolean?,
  OrigineOfferta?,
  string?,
  number?,
];

const RIGHE: RigaVolantino[] = [
  ['barilla-spaghetti', 'conad', 0.89, 1.29, true, 'volantino', undefined, 2],
  ['barilla-spaghetti', 'crai', 0.95, 1.35, false, 'volantino', undefined, 4],
  ['barilla-spaghetti', 'deco', 0.85, 1.29, true, 'partner_api', 'deco-pozzuoli'],
  ['barilla-spaghetti', 'md', 0.99, 1.29, false, 'volantino', undefined, 3],
  ['dececco-penne', 'crai', 1.19, 1.79, false, 'volantino', undefined, 4],
  ['dececco-penne', 'conad', 1.25, 1.75, false, 'volantino', undefined, 2],
  ['garofalo-spaghetti', 'deco', 1.09, 1.65, false, 'volantino', undefined, 5],
  ['garofalo-spaghetti', 'sole365', 1.15, 1.59, false, 'volantino', undefined, 2],
  ['mutti-passata', 'conad', 0.99, 1.55, false, 'partner_api', 'conad-bacoli'],
  ['mutti-passata', 'despar', 1.05, 1.45, false, 'volantino', undefined, 6],
  ['mutti-passata', 'md', 1.09, 1.49, false, 'volantino', undefined, 4],
  ['cirio-passata', 'sole365', 0.79, 1.19, false, 'volantino', undefined, 3],
  ['cirio-passata', 'crai', 0.89, 1.35, true, 'volantino', undefined, 5],
  ['granarolo-latte', 'conad', 1.29, 1.85, false, 'volantino', undefined, 7],
  ['granarolo-latte', 'deco', 1.35, 1.79, false, 'volantino', undefined, 6],
  ['parmalat-latte', 'despar', 0.99, 1.39, false, 'volantino', undefined, 8],
  ['parmalat-latte', 'md', 0.95, 1.29, false, 'volantino', undefined, 5],
  ['parmalat-latte', 'sole365', 0.99, 1.35, false, 'volantino', undefined, 4],
  ['carapelli-olio', 'crai', 6.99, 9.99, true, 'volantino', undefined, 6],
  ['carapelli-olio', 'md', 7.49, 9.49, false, 'volantino', undefined, 6],
  ['monini-olio', 'conad', 7.9, 10.9, false, 'volantino', undefined, 8],
  ['monini-olio', 'deco', 7.49, 10.49, true, 'volantino', undefined, 7],
  ['lavazza-caffe', 'conad', 2.89, 3.99, true, 'volantino', undefined, 9],
  ['lavazza-caffe', 'despar', 2.99, 3.79, false, 'volantino', undefined, 7],
  ['lavazza-caffe', 'crai', 2.79, 3.89, false, 'volantino', undefined, 8],
  ['kimbo-caffe', 'deco', 2.49, 3.49, false, 'volantino', undefined, 9],
  ['kimbo-caffe', 'md', 2.59, 3.39, false, 'volantino', undefined, 7],
  ['kimbo-caffe', 'sole365', 2.69, undefined, false, 'volantino', undefined, 5],
  ['kimbo-caffe-grani', 'crai', 11.9, 16.9, false, 'volantino', undefined, 8],
  ['riomare-tonno', 'crai', 2.99, 4.29, false, 'volantino', undefined, 10],
  ['riomare-tonno', 'conad', 3.19, 4.39, false, 'volantino', undefined, 10],
  ['asdomar-tonno', 'despar', 3.29, 4.19, false, 'volantino', undefined, 9],
  ['asdomar-tonno', 'deco', 3.39, 4.49, false, 'volantino', undefined, 10],
  ['santalucia-mozzarella', 'md', 0.89, 1.25, false, 'volantino', undefined, 9],
  ['santalucia-mozzarella', 'sole365', 0.95, undefined, false, 'volantino', undefined, 6],
  ['aia-uova', 'crai', 1.79, 2.39, false, 'volantino', undefined, 11],
  ['aia-uova', 'despar', 1.69, 2.19, false, 'volantino', undefined, 10],
  ['mulinobianco-macine', 'conad', 1.59, 2.49, true, 'volantino', undefined, 12],
  ['mulinobianco-macine', 'md', 1.69, 2.29, false, 'volantino', undefined, 10],
  ['mulinobianco-macine', 'deco', 1.65, 2.39, false, 'volantino', undefined, 11],
  ['lete-acqua', 'deco', 2.49, 3.59, false, 'volantino', undefined, 12],
  ['lete-acqua', 'crai', 2.69, 3.49, false, 'volantino', undefined, 12],
  ['ferrarelle-acqua', 'conad', 2.79, 3.79, false, 'volantino', undefined, 13],
  ['ferrarelle-acqua', 'sole365', 2.99, 3.69, false, 'volantino', undefined, 8],
];

/** Le righe "solo con carta" del volantino non si mostrano: l'app non propone offerte con carta fedeltà. */
export const OFFERTE: Offerta[] = RIGHE.filter(([, , , , soloConCarta]) => !soloConCarta).map(
  ([prodottoId, catenaId, prezzo, prezzoPrima, soloConCarta, origine = 'volantino', negozioId, paginaVolantino]) => {
    const [dal, al] = VOLANTINI[catenaId];
    const catena = CATENE.find((c) => c.id === catenaId);
    const negozio = negozioId ? NEGOZI.find((n) => n.id === negozioId) : undefined;
    const urlFonte = urlFonteDemo(catenaId);
    const fonte =
      origine === 'partner_api' && negozio
        ? `Prezzo diretto · ${negozio.nome ?? catena?.nome ?? catenaId}`
        : `Volantino ${catena?.nome ?? catenaId} – zona Pozzuoli e Bacoli`;

    return {
      id: `${catenaId}-${prodottoId}`,
      prodottoId,
      catenaId,
      negozioId: negozioId ?? null,
      origine,
      prezzo,
      prezzoPrima,
      soloConCarta: soloConCarta ?? false,
      condizioni: origine === 'partner_api' ? 'Valido nel punto vendita selezionato' : null,
      validaDal: giorno(dal),
      validaAl: giorno(al),
      fonte,
      urlFonte,
      paginaVolantino: paginaVolantino ?? null,
    };
  },
);

export const DATI_DEMO: DatiCatalogo = {
  versione: 0,
  generatoIl: new Date().toISOString(),
  posizione: POSIZIONE_UTENTE,
  disclaimer: DISCLAIMER_DEMO,
  catene: CATENE,
  negozi: NEGOZI,
  gruppi: GRUPPI,
  prodotti: PRODOTTI,
  offerte: OFFERTE,
};

/** Lista di esempio, proposta a chi vuole provare il confronto senza riempire la lista da zero. */
export const LISTA_ESEMPIO: VoceLista[] = [
  { id: 'v1', tipo: 'prodotto', prodottoId: 'barilla-spaghetti', confezioni: 2 },
  { id: 'v2', tipo: 'gruppo', gruppoId: 'passata', confezioni: 3 },
  { id: 'v3', tipo: 'prodotto', prodottoId: 'lavazza-caffe', confezioni: 1 },
  { id: 'v4', tipo: 'gruppo', gruppoId: 'latte', confezioni: 2 },
  { id: 'v5', tipo: 'prodotto', prodottoId: 'riomare-tonno', confezioni: 1 },
  { id: 'v6', tipo: 'prodotto', prodottoId: 'aia-uova', confezioni: 1 },
  { id: 'v7', tipo: 'gruppo', gruppoId: 'olio', confezioni: 1 },
  { id: 'v8', tipo: 'prodotto', prodottoId: 'mulinobianco-macine', confezioni: 1 },
];
