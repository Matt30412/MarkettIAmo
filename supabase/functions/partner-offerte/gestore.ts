/**
 * Rotte della Edge Function `partner-offerte`: Request → Response.
 *
 * Non dipende da Deno (configurazione e fetch arrivano da fuori), così si prova con `node --test`.
 * Le scritture passano da due sole RPC transazionali: `richiedi_accesso_partner` e
 * `registra_invii_partner`. Qui restano validazione, autenticazione e forma delle risposte.
 */
import {
  MAX_OFFERTE_PER_INVIO,
  parseCsvOfferte,
  validaOffertaPartner,
  validaRichiestaPartner,
  type ControlliOfferta,
  type OffertaPartnerValidata,
} from './validazione.ts';

export interface Configurazione {
  url: string;
  serviceRoleKey: string;
  fetch?: typeof fetch;
}

interface PartnerAuth {
  partner_id: number;
  chiave_api_id: number;
  ragione_sociale: string;
  livello_fiducia: 'revisione_obbligatoria' | 'pubblicazione_diretta';
  negozi_autorizzati: number[];
}

type EsitoRiga = Record<string, unknown> & { riga: number; stato: string; codice?: string };

/** 500 offerte complete stanno comodamente in 1 MB. */
const MAX_BYTE_CORPO = 2 * 1024 * 1024;
const TIMEOUT_DB_MS = 20_000;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/** Errore destinato al partner: qualunque punto del codice può lanciarlo, `gestisci` lo traduce. */
class ErroreHttp extends Error {
  readonly status: number;
  readonly codice: string;
  readonly dettagli?: unknown;
  constructor(status: number, codice: string, messaggio: string, dettagli?: unknown) {
    super(messaggio);
    this.status = status;
    this.codice = codice;
    this.dettagli = dettagli;
  }
}

/** Errore di PostgREST: resta nei log, al partner non si mostrano dettagli interni. */
class ErroreDatabase extends Error {
  readonly codice: string | undefined;
  constructor(status: number, codice: string | undefined, messaggio: string) {
    super(`PostgREST ${status} ${codice ?? ''}: ${messaggio}`);
    this.codice = codice;
  }
}

async function postgrest<T>(config: Configurazione, path: string, body?: unknown): Promise<T> {
  const res = await (config.fetch ?? fetch)(`${config.url}/rest/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_DB_MS),
  });
  const testo = await res.text();
  if (!res.ok) {
    let errore: { code?: string; message?: string } = {};
    try {
      errore = JSON.parse(testo) ?? {};
    } catch {
      errore = { message: testo.slice(0, 200) };
    }
    throw new ErroreDatabase(res.status, errore.code, errore.message ?? '');
  }
  return (testo === '' ? null : JSON.parse(testo)) as T;
}

/** Legge il corpo fermandosi al limite, anche se Content-Length manca o mente. */
async function leggiCorpo(req: Request): Promise<string> {
  const lettore = req.body?.getReader();
  if (!lettore) return '';
  const decoder = new TextDecoder();
  let testo = '';
  let byte = 0;
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) return testo + decoder.decode();
    byte += value.byteLength;
    if (byte > MAX_BYTE_CORPO) {
      await lettore.cancel();
      throw new ErroreHttp(413, 'PAYLOAD_TOO_LARGE', 'Corpo della richiesta troppo grande (massimo 2 MB).');
    }
    testo += decoder.decode(value, { stream: true });
  }
}

async function leggiJson(req: Request): Promise<unknown> {
  const testo = await leggiCorpo(req);
  try {
    return JSON.parse(testo);
  } catch {
    throw new ErroreHttp(400, 'INVALID_JSON', 'Corpo JSON non valido.');
  }
}

async function sha256Hex(valore: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(valore));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function autentica(req: Request, config: Configurazione): Promise<PartnerAuth> {
  const token = /^Bearer\s+(smk_\S{12,200})$/i.exec((req.headers.get('authorization') ?? '').trim())?.[1];
  if (!token?.startsWith('smk_')) {
    throw new ErroreHttp(401, 'UNAUTHORIZED', 'Header Authorization: Bearer smk_... mancante o non valido.');
  }
  const partner = await postgrest<PartnerAuth | null>(config, 'rpc/autentica_chiave_partner', {
    p_hash_chiave: await sha256Hex(token),
  });
  if (!partner) {
    throw new ErroreHttp(
      401, 'UNAUTHORIZED', 'Chiave API non valida, revocata, scaduta o partner non verificato.',
    );
  }
  return partner;
}

async function postRichiesta(req: Request, config: Configurazione): Promise<Response> {
  const esito = validaRichiestaPartner(await leggiJson(req));
  if (!esito.ok) throw new ErroreHttp(400, esito.codice, esito.errore, esito.errori);
  const { dati } = esito;
  try {
    const richiesta = await postgrest(config, 'rpc/richiedi_accesso_partner', {
      p_ragione_sociale: dati.ragione_sociale,
      p_partita_iva: dati.partita_iva,
      p_email_aziendale: dati.email_aziendale,
      p_negozi_ids: dati.negozi_ids,
      p_pec: dati.pec,
      p_sito_web: dati.sito_web,
      p_telefono: dati.telefono,
      p_catena_id: dati.catena_id,
    });
    return json(richiesta, 201);
  } catch (err) {
    if (!(err instanceof ErroreDatabase)) throw err;
    switch (err.codice) {
      case '23505':
        throw new ErroreHttp(
          409, 'DUPLICATE_PARTITA_IVA',
          'Esiste già una richiesta o un partner registrato con questa Partita IVA.',
        );
      case 'P0002':
        throw new ErroreHttp(404, 'STORE_NOT_FOUND', 'Uno o più negozi indicati in negozi_ids non esistono.');
      case '23503':
        throw new ErroreHttp(400, 'INVALID_REFERENCE', 'catena_id non corrisponde a un\'insegna conosciuta.');
      case '22023':
      case '23514':
        throw new ErroreHttp(400, 'VALIDATION_ERROR', 'Uno o più campi della richiesta non sono validi.');
      default:
        throw err;
    }
  }
}

async function getNegozi(auth: PartnerAuth, config: Configurazione): Promise<Response> {
  const ids = auth.negozi_autorizzati;
  const negozi = ids.length === 0 ? [] : await postgrest<unknown[]>(
    config,
    `negozi?id=in.(${ids.join(',')})` +
      '&select=id,catena_id,zona_volantino_id,nome,indirizzo,comune,attivo&order=id.asc',
  );
  return json({
    partner_id: auth.partner_id,
    ragione_sociale: auth.ragione_sociale,
    livello_fiducia: auth.livello_fiducia,
    negozi,
  });
}

async function getOfferte(auth: PartnerAuth, config: Configurazione): Promise<Response> {
  const invii = await postgrest<unknown[]>(
    config,
    `invii_partner?partner_id=eq.${auth.partner_id}` +
      '&select=id,negozio_id,prodotto_id,descrizione,marca,formato,ean,prezzo,prezzo_prima,solo_con_carta,' +
      'condizioni,valida_dal,valida_al,url_fonte,controlli,stato,motivo_rifiuto,offerta_id,creato_il,revisionato_il' +
      '&order=creato_il.desc,id.desc&limit=100',
  );
  return json({ partner_id: auth.partner_id, invii });
}

/** Le offerte grezze dal corpo, JSON (oggetto, array o { offerte }) o CSV. */
async function leggiOfferte(req: Request): Promise<unknown[]> {
  const tipo = (req.headers.get('content-type') ?? '').toLowerCase();
  let offerte: unknown[];
  if (tipo.includes('text/csv') || tipo.includes('application/csv')) {
    const testo = await leggiCorpo(req);
    try {
      offerte = parseCsvOfferte(testo);
    } catch (err) {
      throw new ErroreHttp(400, 'INVALID_CSV', err instanceof Error ? err.message : 'Formato CSV non valido.');
    }
  } else if (tipo === '' || tipo.includes('application/json')) {
    const corpo = await leggiJson(req);
    if (Array.isArray(corpo)) {
      offerte = corpo;
    } else if (corpo && typeof corpo === 'object') {
      const lista = 'offerte' in corpo ? corpo.offerte : [corpo];
      if (!Array.isArray(lista)) {
        throw new ErroreHttp(400, 'VALIDATION_ERROR', 'Il campo offerte deve essere un array.');
      }
      offerte = lista;
    } else {
      throw new ErroreHttp(
        400, 'VALIDATION_ERROR', 'Il payload JSON deve essere un oggetto offerta o { offerte: [...] }.',
      );
    }
  } else {
    throw new ErroreHttp(
      415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type non supportato. Usare application/json o text/csv.',
    );
  }
  if (offerte.length === 0) {
    throw new ErroreHttp(400, 'EMPTY_BATCH', 'Nessuna offerta presente nel payload.');
  }
  if (offerte.length > MAX_OFFERTE_PER_INVIO) {
    throw new ErroreHttp(
      400, 'BATCH_TOO_LARGE',
      `Massimo ${MAX_OFFERTE_PER_INVIO} offerte per invio (ricevute ${offerte.length}).`,
    );
  }
  return offerte;
}

async function postOfferte(req: Request, auth: PartnerAuth, config: Configurazione): Promise<Response> {
  const grezze = await leggiOfferte(req);
  const valide: ({ riga: number; controlli: ControlliOfferta } & OffertaPartnerValidata)[] = [];
  const dettagli: EsitoRiga[] = [];

  grezze.forEach((grezza, i) => {
    const riga = i + 1;
    const esito = validaOffertaPartner(grezza, auth.negozi_autorizzati);
    if (esito.ok) valide.push({ riga, ...esito.offerta, controlli: esito.controlli });
    else dettagli.push({ riga, stato: 'scartata', codice: esito.codice, errore: esito.errore, errori: esito.errori });
  });

  if (valide.length > 0) {
    const esiti = await postgrest<EsitoRiga[]>(config, 'rpc/registra_invii_partner', {
      p_partner_id: auth.partner_id,
      p_chiave_api_id: auth.chiave_api_id,
      p_offerte: valide,
    });
    const perRiga = new Map(valide.map((v) => [v.riga, v]));
    for (const esito of esiti) {
      if (esito.stato === 'scartata') {
        dettagli.push({ ...esito, errori: [String(esito.errore)] });
      } else {
        const inviata = perRiga.get(esito.riga);
        dettagli.push({ ...esito, negozio_id: inviata?.negozio_id, controlli: inviata?.controlli });
      }
    }
  }
  dettagli.sort((a, b) => a.riga - b.riga);

  const scartate = dettagli.filter((d) => d.stato === 'scartata');
  const pubblicate = dettagli.filter((d) => d.stato === 'pubblicata').length;
  const accettate = dettagli.length - scartate.length;
  const status = accettate > 0 ? 201 : scartate.every((d) => d.codice === 'FORBIDDEN_STORE') ? 403 : 422;
  return json({
    accettate,
    pubblicate_direttamente: pubblicate,
    in_revisione: accettate - pubblicate,
    scartate: scartate.length,
    dettagli,
  }, status);
}

type Rotta = (req: Request, config: Configurazione) => Promise<Response>;

const conChiave = (
  gestore: (auth: PartnerAuth, config: Configurazione, req: Request) => Promise<Response>,
): Rotta => async (req, config) => gestore(await autentica(req, config), config, req);

const ROTTE: Record<string, Record<string, Rotta>> = {
  richiesta: { POST: postRichiesta },
  negozi: { GET: conChiave(getNegozi) },
  offerte: {
    GET: conChiave(getOfferte),
    POST: conChiave((auth, config, req) => postOfferte(req, auth, config)),
  },
};

export async function gestisci(req: Request, config: Configurazione | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  try {
    if (!config) {
      throw new ErroreHttp(500, 'CONFIG_ERROR', 'Configurazione del servizio mancante.');
    }
    const nome = new URL(req.url).pathname.replace(/\/+$/, '').split('/').pop() ?? '';
    const metodi = Object.hasOwn(ROTTE, nome) ? ROTTE[nome] : null;
    if (!metodi) {
      throw new ErroreHttp(
        404, 'NOT_FOUND',
        'Endpoint non trovato. Rotte disponibili: POST /richiesta, GET /negozi, GET /offerte, POST /offerte.',
      );
    }
    if (!Object.hasOwn(metodi, req.method)) {
      throw new ErroreHttp(
        405, 'METHOD_NOT_ALLOWED', `Usare ${Object.keys(metodi).join(' o ')} per /${nome}.`,
      );
    }
    return await metodi[req.method](req, config);
  } catch (err) {
    if (err instanceof ErroreHttp) {
      return json({ errore: err.codice, messaggio: err.message, dettagli: err.dettagli }, err.status);
    }
    console.error('partner-offerte:', err);
    return json({ errore: 'INTERNAL_ERROR', messaggio: 'Errore interno: riprovare più tardi.' }, 500);
  }
}
