import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import type {
  Catena,
  ChiaveApiPartner,
  CodaInvioPartner,
  CodaRevisioneRiga,
  CodaSegnalazione,
  Gruppo,
  Negozio,
  PartnerNegozio,
  PartnerSupermercato,
  Prodotto,
  Volantino,
} from './types';

export interface DatiAdmin {
  catene: Catena[];
  gruppi: Gruppo[];
  prodotti: Prodotto[];
  negozi: Negozio[];
  volantini: Volantino[];
  righeRevisione: CodaRevisioneRiga[];
  segnalazioni: CodaSegnalazione[];
  partner: PartnerSupermercato[];
  partnerNegozi: PartnerNegozio[];
  chiaviApi: ChiaveApiPartner[];
  inviiPartner: CodaInvioPartner[];
}

export const DATI_VUOTI: DatiAdmin = {
  catene: [],
  gruppi: [],
  prodotti: [],
  negozi: [],
  volantini: [],
  righeRevisione: [],
  segnalazioni: [],
  partner: [],
  partnerNegozi: [],
  chiaviApi: [],
  inviiPartner: [],
};

const RIGHE_PER_PAGINA = 1000;
const VOLANTINI_RECENTI = 40;

interface Ordine {
  colonna: string;
  crescente?: boolean;
}

/**
 * Legge tutte le righe di una tabella o vista. Supabase ne restituisce al massimo 1000 per
 * richiesta senza segnalarlo, quindi si va avanti a pagine. L'ultima colonna di `ordine`
 * deve rendere l'ordine univoco, altrimenti tra una pagina e l'altra si perdono righe.
 */
async function leggiTutto<T>(
  client: SupabaseClient,
  tabella: string,
  colonne: string,
  ordine: Ordine[],
): Promise<T[]> {
  const righe: T[] = [];
  for (;;) {
    let richiesta = client.from(tabella).select(colonne);
    for (const { colonna, crescente = true } of ordine) {
      richiesta = richiesta.order(colonna, { ascending: crescente });
    }
    const { data, error } = (await richiesta.range(
      righe.length,
      righe.length + RIGHE_PER_PAGINA - 1,
    )) as { data: T[] | null; error: PostgrestError | null };
    if (error) throw error;
    // Il limite del progetto può essere più basso di 1000: ci si ferma solo su una pagina vuota.
    if (!data?.length) return righe;
    righe.push(...data);
  }
}

async function leggiVolantiniRecenti(client: SupabaseClient): Promise<Volantino[]> {
  const { data, error } = await client
    .from('volantini')
    .select(
      'id, catena_id, zona_volantino_id, titolo, url_fonte, url_pdf, hash_pdf, valido_dal, valido_al, stato, errore, tentativi, scoperto_il, pubblicato_il',
    )
    .order('scoperto_il', { ascending: false })
    .limit(VOLANTINI_RECENTI);
  if (error) throw error;
  return data as Volantino[];
}

export async function caricaDati(client: SupabaseClient): Promise<DatiAdmin> {
  const perNome: Ordine[] = [{ colonna: 'nome' }, { colonna: 'id' }];
  const recentiPrima = (colonna: string): Ordine[] => [
    { colonna, crescente: false },
    { colonna: 'id' },
  ];

  const [
    catene,
    gruppi,
    prodotti,
    negozi,
    volantini,
    righeRevisione,
    segnalazioni,
    partner,
    partnerNegozi,
    chiaviApi,
    inviiPartner,
  ] = await Promise.all([
    leggiTutto<Catena>(client, 'catene', 'id, nome, sito, pagina_volantini, attiva', perNome),
    leggiTutto<Gruppo>(client, 'gruppi', 'id, nome, unita', perNome),
    leggiTutto<Prodotto>(
      client,
      'prodotti',
      'id, gruppo_id, marca, nome, quantita, formato, ean',
      perNome,
    ),
    leggiTutto<Negozio>(
      client,
      'negozi',
      'id, catena_id, zona_volantino_id, nome, indirizzo, comune, fonte_anagrafica, id_esterno, attivo',
      perNome,
    ),
    leggiVolantiniRecenti(client),
    leggiTutto<CodaRevisioneRiga>(client, 'coda_revisione_righe', '*', [{ colonna: 'id' }]),
    leggiTutto<CodaSegnalazione>(client, 'coda_segnalazioni', '*', recentiPrima('creata_il')),
    leggiTutto<PartnerSupermercato>(
      client,
      'partner_supermercati',
      '*',
      recentiPrima('creato_il'),
    ),
    leggiTutto<PartnerNegozio>(
      client,
      'partner_negozi',
      'partner_id, negozio_id, approvato, approvato_da, approvato_il',
      [{ colonna: 'partner_id' }, { colonna: 'negozio_id' }],
    ),
    leggiTutto<ChiaveApiPartner>(client, 'chiavi_api_partner', '*', recentiPrima('creata_il')),
    leggiTutto<CodaInvioPartner>(client, 'coda_invii_partner', '*', [
      { colonna: 'creato_il' },
      { colonna: 'id' },
    ]),
  ]);

  const gruppoPerId = new Map(gruppi.map((g) => [g.id, g]));
  const negozioPerId = new Map(negozi.map((n) => [n.id, n]));

  return {
    catene,
    gruppi,
    prodotti: prodotti.map((p) => ({ ...p, gruppo: gruppoPerId.get(p.gruppo_id) })),
    negozi,
    volantini,
    righeRevisione,
    segnalazioni,
    partner,
    partnerNegozi: partnerNegozi.map((pn) => ({
      ...pn,
      negozio: negozioPerId.get(pn.negozio_id),
    })),
    chiaviApi,
    inviiPartner,
  };
}
