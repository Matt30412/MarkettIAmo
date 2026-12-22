/**
 * Dal JSON di `pacchetto_zona` / `pacchetto_tragitto` (e dalla copia salvata sul telefono) al
 * modello dell'app. I dati arrivano dalla rete o da versioni vecchie dell'app: ogni riga si
 * controlla, e una riga sbagliata si scarta senza far cadere le altre.
 */
import { DISCLAIMER_DEMO } from '@/data/mock';
import type { DatiCatalogo, Negozio, Offerta, OrigineOfferta, Prodotto, ZonaScaricata } from '@/data/types';

type Oggetto = Record<string, unknown>;

const UNITA = ['kg', 'l', 'pz'] as const;
const ORIGINI: readonly OrigineOfferta[] = ['volantino', 'partner_api', 'manuale'];

export function mappaPacchetto(grezzo: unknown, zona: ZonaScaricata): DatiCatalogo {
  if (!eOggetto(grezzo) || !Array.isArray(grezzo.negozi) || !Array.isArray(grezzo.offerte)) {
    throw new Error('Risposta del server non valida');
  }
  const catene = righe(grezzo.catene, (c) => {
    const id = testo(c.id);
    return id ? { id, nome: testo(c.nome) ?? id } : null;
  });
  const nomeCatena = new Map(catene.map((c) => [c.id, c.nome]));

  const negozi = righe(grezzo.negozi, (n): Negozio | null => {
    const id = testo(n.id);
    const catenaId = testo(n.catena_id);
    const lat = numero(n.lat);
    const lng = numero(n.lng);
    if (!id || !catenaId || lat === null || lng === null) return null;
    return {
      id,
      catenaId,
      nome: testo(n.nome) ?? undefined,
      indirizzo: testo(n.indirizzo) ?? undefined,
      zona: testo(n.comune) ?? testo(n.nome) ?? '',
      zonaVolantinoId: numero(n.zona_volantino_id),
      lat,
      lng,
    };
  });
  const nomeNegozio = new Map(negozi.map((n) => [n.id, n.nome]));

  const gruppi = righe(grezzo.gruppi, (g) => {
    const id = testo(g.id);
    const unita = UNITA.find((u) => u === g.unita);
    return id && unita ? { id, nome: testo(g.nome) ?? id, unita } : null;
  });

  const prodotti = righe(grezzo.prodotti, (p): Prodotto | null => {
    const id = testo(p.id);
    const gruppoId = testo(p.gruppo_id);
    const nome = testo(p.nome);
    const quantita = numero(p.quantita);
    if (!id || !gruppoId || !nome || !quantita || quantita < 0) return null;
    return { id, gruppoId, nome, quantita, marca: testo(p.marca) ?? '', formato: testo(p.formato) ?? '' };
  });
  const idProdotti = new Set(prodotti.map((p) => p.id));

  const offerte = righe(grezzo.offerte, (o): Offerta | null => {
    const id = testo(o.id);
    const prodottoId = testo(o.prodotto_id);
    const catenaId = testo(o.catena_id);
    const prezzo = numero(o.prezzo);
    const prezzoPrima = numero(o.prezzo_prima);
    const validaDal = parseDataLocale(o.valida_dal);
    const validaAl = parseDataLocale(o.valida_al);
    const urlFonte = testo(o.url_fonte);
    if (!id || !prodottoId || !idProdotti.has(prodottoId) || !catenaId || !prezzo || prezzo < 0) return null;
    // Senza un link ufficiale https il prezzo non è verificabile: non si mostra.
    if (!validaDal || !validaAl || !urlFonte || !/^https:\/\//i.test(urlFonte)) return null;
    // Decisione di prodotto: niente offerte solo con carta fedeltà (le esclude anche il server).
    if (o.solo_con_carta === true) return null;

    const origine = ORIGINI.find((x) => x === o.origine) ?? 'volantino';
    const negozioId = testo(o.negozio_id);
    const pagina = numero(o.pagina_volantino);
    const insegna = nomeCatena.get(catenaId) ?? catenaId;
    return {
      id,
      prodottoId,
      catenaId,
      zonaVolantinoId: numero(o.zona_volantino_id),
      negozioId,
      origine,
      prezzo,
      prezzoPrima: prezzoPrima !== null && prezzoPrima > prezzo ? prezzoPrima : undefined,
      soloConCarta: false,
      condizioni: testo(o.condizioni),
      validaDal,
      validaAl,
      fonte:
        origine === 'partner_api'
          ? `Prezzo diretto · ${(negozioId && nomeNegozio.get(negozioId)) || insegna}`
          : `Volantino ${insegna}${pagina ? ` (pag. ${pagina})` : ''}`,
      urlFonte,
      paginaVolantino: pagina,
    };
  });

  const legale = eOggetto(grezzo.disclaimer) ? grezzo.disclaimer : {};
  const versioneLegale = numero(legale.versione);
  const testoLegale = testo(legale.testo);
  return {
    versione: numero(grezzo.versione) ?? 0,
    generatoIl: testo(grezzo.generato_il) ?? new Date().toISOString(),
    // Sostituita da `datiPerArea` con il punto scelto dall'utente.
    posizione: {
      nome: 'Zona scaricata',
      ...(zona.tipo === 'vicino' ? { lat: zona.lat, lng: zona.lng } : zona.partenza),
    },
    zona,
    disclaimer:
      versioneLegale !== null && testoLegale ? { versione: versioneLegale, testo: testoLegale } : DISCLAIMER_DEMO,
    catene,
    negozi,
    gruppi,
    prodotti,
    offerte,
  };
}

/** Copia salvata sul telefono → catalogo. `null` se manca, è rovinata o è di un formato vecchio. */
export function leggiCache(x: unknown): DatiCatalogo | null {
  if (!eOggetto(x) || !eOggetto(x.disclaimer) || !eZona(x.zona) || !eOggetto(x.posizione)) return null;
  const elenchi = [x.catene, x.negozi, x.gruppi, x.prodotti, x.offerte];
  if (!elenchi.every((e) => Array.isArray(e) && e.every(eOggetto))) return null;
  const dati = x as unknown as DatiCatalogo;
  const offerte = dati.offerte.map((o) => ({
    ...o,
    validaDal: new Date(o.validaDal),
    validaAl: new Date(o.validaAl),
  }));
  if (offerte.some((o) => Number.isNaN(o.validaDal.getTime()) || Number.isNaN(o.validaAl.getTime()))) return null;
  return { ...dati, offerte };
}

/** "2026-12-24" → mezzanotte locale di quel giorno (new Date() la leggerebbe in UTC). */
export function parseDataLocale(valore: unknown): Date | null {
  const m = typeof valore === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(valore) : null;
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

function eOggetto(x: unknown): x is Oggetto {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function eZona(x: unknown): x is ZonaScaricata {
  if (!eOggetto(x)) return false;
  const ePunto = (p: unknown) => eOggetto(p) && numero(p.lat) !== null && numero(p.lng) !== null;
  return x.tipo === 'vicino'
    ? ePunto(x) && numero(x.raggioKm) !== null
    : x.tipo === 'tragitto' && ePunto(x.partenza) && ePunto(x.arrivo) && numero(x.deviazioneKm) !== null;
}

function righe<T>(x: unknown, leggi: (riga: Oggetto) => T | null): T[] {
  if (!Array.isArray(x)) return [];
  return x.flatMap((riga) => {
    const letta = eOggetto(riga) ? leggi(riga) : null;
    return letta === null ? [] : [letta];
  });
}

/** Testo non vuoto; gli id numerici del database diventano testo. */
function testo(x: unknown): string | null {
  if (typeof x === 'number') return String(x);
  return typeof x === 'string' && x.trim() !== '' ? x.trim() : null;
}

/** I `numeric` di Postgres possono arrivare come testo. */
function numero(x: unknown): number | null {
  if (typeof x !== 'number' && (typeof x !== 'string' || x.trim() === '')) return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}
