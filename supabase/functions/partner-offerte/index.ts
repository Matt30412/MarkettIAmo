import {
  MAX_OFFERTE_PER_INVIO,
  parseCsvOfferte,
  tuttiControlliOk,
  validaOffertaPartner,
  validaRichiestaPartner,
  type ControlliOfferta,
  type OffertaPartnerValidata,
} from './validazione.ts';

interface PartnerAuth {
  partner_id: number;
  chiave_api_id: number;
  ragione_sociale: string;
  catena_id: string | null;
  livello_fiducia: 'revisione_obbligatoria' | 'pubblicazione_diretta';
  negozi_autorizzati: number[];
}

interface NegozioRow {
  id: number;
  catena_id: string;
  zona_volantino_id: number | null;
  nome?: string;
  indirizzo?: string | null;
  comune?: string;
  attivo?: boolean;
}

interface PostgrestError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

interface PostgrestResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: PostgrestError | null;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function getSupabaseConfig(): { url: string; serviceRoleKey: string } | null {
  const url = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !serviceRoleKey) {
    return null;
  }
  return { url, serviceRoleKey };
}

async function postgrestFetch<T>(
  config: { url: string; serviceRoleKey: string },
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: unknown;
    prefer?: string;
  } = {},
): Promise<PostgrestResult<T>> {
  const headers: Record<string, string> = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    'Content-Type': 'application/json',
  };
  if (options.prefer) {
    headers.Prefer = options.prefer;
  }

  const res = await fetch(`${config.url}/rest/v1/${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: (parsed && typeof parsed === 'object' ? parsed : { message: text }) as PostgrestError,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: parsed as T,
    error: null,
  };
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function autenticaPartner(
  req: Request,
  config: { url: string; serviceRoleKey: string },
): Promise<{ ok: true; auth: PartnerAuth } | { ok: false; response: Response }> {
  const authHeader = req.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) {
    return {
      ok: false,
      response: jsonResponse(
        {
          errore: 'UNAUTHORIZED',
          messaggio: 'Header Authorization: Bearer smk_... mancante o non valido.',
        },
        401,
      ),
    };
  }

  const token = match[1];
  if (!token.startsWith('smk_') || token.length < 16) {
    return {
      ok: false,
      response: jsonResponse(
        {
          errore: 'UNAUTHORIZED',
          messaggio: 'Formato chiave API non valido (atteso prefisso smk_).',
        },
        401,
      ),
    };
  }

  const hashHex = await sha256Hex(token);
  const rpcRes = await postgrestFetch<PartnerAuth | null>(
    config,
    'rpc/autentica_chiave_partner',
    {
      method: 'POST',
      body: { p_hash_chiave: hashHex },
    },
  );

  if (!rpcRes.ok) {
    return {
      ok: false,
      response: jsonResponse(
        {
          errore: 'INTERNAL_ERROR',
          messaggio: 'Errore durante la verifica della chiave API.',
        },
        500,
      ),
    };
  }

  if (!rpcRes.data || typeof rpcRes.data.partner_id !== 'number') {
    return {
      ok: false,
      response: jsonResponse(
        {
          errore: 'UNAUTHORIZED',
          messaggio: 'Chiave API non valida, revocata, scaduta o partner non verificato.',
        },
        401,
      ),
    };
  }

  const negoziAutorizzati = Array.isArray(rpcRes.data.negozi_autorizzati)
    ? rpcRes.data.negozi_autorizzati.map((id) => Number(id)).filter((id) => Number.isInteger(id))
    : [];

  return {
    ok: true,
    auth: {
      ...rpcRes.data,
      negozi_autorizzati: negoziAutorizzati,
    },
  };
}

async function handleRichiesta(
  req: Request,
  config: { url: string; serviceRoleKey: string },
): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(
      {
        errore: 'INVALID_JSON',
        messaggio: 'Corpo JSON non valido.',
      },
      400,
    );
  }

  const validazione = validaRichiestaPartner(body);
  if (!validazione.ok) {
    return jsonResponse(
      {
        errore: validazione.codice,
        messaggio: validazione.errore,
        dettagli: validazione.errori,
      },
      400,
    );
  }

  const { dati } = validazione;
  const rpcRes = await postgrestFetch<{
    partner_id: number;
    stato: string;
    codice_verifica: string;
    messaggio: string;
  }>(config, 'rpc/richiedi_accesso_partner', {
    method: 'POST',
    body: {
      p_ragione_sociale: dati.ragione_sociale,
      p_partita_iva: dati.partita_iva,
      p_email_aziendale: dati.email_aziendale,
      p_negozi_ids: dati.negozi_ids,
      p_pec: dati.pec,
      p_sito_web: dati.sito_web,
      p_telefono: dati.telefono,
      p_catena_id: dati.catena_id,
    },
  });

  if (!rpcRes.ok || !rpcRes.data) {
    const code = rpcRes.error?.code;
    const message = rpcRes.error?.message ?? 'Errore durante la registrazione della richiesta.';
    if (code === '23505') {
      return jsonResponse(
        {
          errore: 'DUPLICATE_PARTITA_IVA',
          messaggio: 'Esiste già una richiesta o un partner registrato con questa Partita IVA.',
        },
        409,
      );
    }
    if (code === 'P0002') {
      return jsonResponse(
        {
          errore: 'STORE_NOT_FOUND',
          messaggio: message,
        },
        404,
      );
    }
    if (code === '23503' || code === '22023' || code === '23514') {
      return jsonResponse(
        {
          errore: 'VALIDATION_ERROR',
          messaggio: message,
        },
        400,
      );
    }
    return jsonResponse(
      {
        errore: 'INTERNAL_ERROR',
        messaggio: 'Impossibile completare la richiesta di accesso partner.',
      },
      500,
    );
  }

  return jsonResponse(rpcRes.data, 201);
}

async function handleGetNegozi(
  auth: PartnerAuth,
  config: { url: string; serviceRoleKey: string },
): Promise<Response> {
  if (auth.negozi_autorizzati.length === 0) {
    return jsonResponse({
      partner_id: auth.partner_id,
      ragione_sociale: auth.ragione_sociale,
      livello_fiducia: auth.livello_fiducia,
      negozi: [],
    });
  }

  const ids = auth.negozi_autorizzati.join(',');
  const res = await postgrestFetch<NegozioRow[]>(
    config,
    `negozi?id=in.(${ids})&select=id,catena_id,zona_volantino_id,nome,indirizzo,comune,attivo&order=id.asc`,
  );

  if (!res.ok) {
    return jsonResponse(
      {
        errore: 'INTERNAL_ERROR',
        messaggio: 'Impossibile recuperare i negozi autorizzati.',
      },
      500,
    );
  }

  return jsonResponse({
    partner_id: auth.partner_id,
    ragione_sociale: auth.ragione_sociale,
    livello_fiducia: auth.livello_fiducia,
    negozi: res.data ?? [],
  });
}

async function handleGetOfferte(
  auth: PartnerAuth,
  config: { url: string; serviceRoleKey: string },
): Promise<Response> {
  const res = await postgrestFetch<Record<string, unknown>[]>(
    config,
    `invii_partner?partner_id=eq.${auth.partner_id}&select=id,negozio_id,prodotto_id,descrizione,marca,formato,ean,prezzo,prezzo_prima,solo_con_carta,condizioni,valida_dal,valida_al,url_fonte,controlli,stato,motivo_rifiuto,offerta_id,creato_il,revisionato_il&order=creato_il.desc,id.desc&limit=100`,
  );

  if (!res.ok) {
    return jsonResponse(
      {
        errore: 'INTERNAL_ERROR',
        messaggio: 'Impossibile recuperare gli invii del partner.',
      },
      500,
    );
  }

  return jsonResponse({
    partner_id: auth.partner_id,
    invii: res.data ?? [],
  });
}

async function handlePostOfferte(
  req: Request,
  auth: PartnerAuth,
  config: { url: string; serviceRoleKey: string },
): Promise<Response> {
  const contentType = (req.headers.get('content-type') ?? '').toLowerCase();
  let rawItems: unknown[] = [];

  if (contentType.includes('text/csv') || contentType.includes('application/csv')) {
    const csvText = await req.text();
    try {
      rawItems = parseCsvOfferte(csvText);
    } catch (err) {
      return jsonResponse(
        {
          errore: 'INVALID_CSV',
          messaggio: err instanceof Error ? err.message : 'Formato CSV non valido.',
        },
        400,
      );
    }
  } else if (contentType === '' || contentType.includes('application/json')) {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        {
          errore: 'INVALID_JSON',
          messaggio: 'Corpo JSON non valido.',
        },
        400,
      );
    }

    if (Array.isArray(body)) {
      rawItems = body;
    } else if (body && typeof body === 'object' && 'offerte' in body) {
      const maybeOfferte = (body as { offerte: unknown }).offerte;
      if (!Array.isArray(maybeOfferte)) {
        return jsonResponse(
          {
            errore: 'VALIDATION_ERROR',
            messaggio: 'Il campo offerte deve essere un array.',
          },
          400,
        );
      }
      rawItems = maybeOfferte;
    } else if (body && typeof body === 'object') {
      rawItems = [body];
    } else {
      return jsonResponse(
        {
          errore: 'VALIDATION_ERROR',
          messaggio: 'Il payload JSON deve essere un oggetto offerta o { offerte: [...] }.',
        },
        400,
      );
    }
  } else {
    return jsonResponse(
      {
        errore: 'UNSUPPORTED_MEDIA_TYPE',
        messaggio: 'Content-Type non supportato. Usare application/json o text/csv.',
      },
      415,
    );
  }

  if (rawItems.length === 0) {
    return jsonResponse(
      {
        errore: 'EMPTY_BATCH',
        messaggio: 'Nessuna offerta presente nel payload.',
      },
      400,
    );
  }

  if (rawItems.length > MAX_OFFERTE_PER_INVIO) {
    return jsonResponse(
      {
        errore: 'BATCH_TOO_LARGE',
        messaggio: `Massimo ${MAX_OFFERTE_PER_INVIO} offerte per invio (ricevute ${rawItems.length}).`,
      },
      400,
    );
  }

  type CandidateEntry = {
    riga: number;
    offerta: OffertaPartnerValidata;
    controlli: ControlliOfferta;
  };
  type RejectedEntry = {
    riga: number;
    stato: 'scartata';
    codice: string;
    errore: string;
    errori: string[];
  };

  const candidates: CandidateEntry[] = [];
  const rejectedMap = new Map<number, RejectedEntry>();

  for (let i = 0; i < rawItems.length; i++) {
    const riga = i + 1;
    const esito = validaOffertaPartner(rawItems[i], auth.negozi_autorizzati);
    if (!esito.ok) {
      rejectedMap.set(riga, {
        riga,
        stato: 'scartata',
        codice: esito.codice,
        errore: esito.errore,
        errori: esito.errori,
      });
    } else {
      candidates.push({
        riga,
        offerta: esito.offerta,
        controlli: esito.controlli,
      });
    }
  }

  // Verifica esistenza in catalogo di eventuali prodotto_id indicati
  const validProductIds = new Set<number>();
  const distinctProductIds = Array.from(
    new Set(
      candidates
        .map((c) => c.offerta.prodotto_id)
        .filter((id): id is number => id !== null),
    ),
  );
  if (distinctProductIds.length > 0) {
    const prodRes = await postgrestFetch<{ id: number }[]>(
      config,
      `prodotti?id=in.(${distinctProductIds.join(',')})&select=id`,
    );
    if (!prodRes.ok) {
      return jsonResponse(
        {
          errore: 'INTERNAL_ERROR',
          messaggio: 'Errore durante la verifica dei prodotto_id a catalogo.',
        },
        500,
      );
    }
    for (const row of prodRes.data ?? []) {
      validProductIds.add(row.id);
    }
  }

  const acceptedCandidates: CandidateEntry[] = [];
  for (const candidate of candidates) {
    if (candidate.offerta.prodotto_id !== null && !validProductIds.has(candidate.offerta.prodotto_id)) {
      const msg = `prodotto_id ${candidate.offerta.prodotto_id} non trovato nel catalogo.`;
      rejectedMap.set(candidate.riga, {
        riga: candidate.riga,
        stato: 'scartata',
        codice: 'PRODUCT_NOT_FOUND',
        errore: msg,
        errori: [msg],
      });
    } else {
      acceptedCandidates.push(candidate);
    }
  }

  // Inserimento in invii_partner
  const acceptedDetailsMap = new Map<number, Record<string, unknown>>();
  let pubblicateDirettamente = 0;
  let inRevisione = 0;

  if (acceptedCandidates.length > 0) {
    const inviiPayload = acceptedCandidates.map((c) => ({
      partner_id: auth.partner_id,
      chiave_api_id: auth.chiave_api_id,
      negozio_id: c.offerta.negozio_id,
      prodotto_id: c.offerta.prodotto_id,
      descrizione: c.offerta.descrizione,
      marca: c.offerta.marca,
      formato: c.offerta.formato,
      ean: c.offerta.ean,
      prezzo: c.offerta.prezzo,
      prezzo_prima: c.offerta.prezzo_prima,
      solo_con_carta: c.offerta.solo_con_carta,
      condizioni: c.offerta.condizioni,
      valida_dal: c.offerta.valida_dal,
      valida_al: c.offerta.valida_al,
      url_fonte: c.offerta.url_fonte,
      controlli: c.controlli,
      stato: 'in_attesa',
    }));

    const insertInviiRes = await postgrestFetch<{ id: number }[]>(config, 'invii_partner', {
      method: 'POST',
      body: inviiPayload,
      prefer: 'return=representation',
    });

    if (!insertInviiRes.ok || !insertInviiRes.data) {
      return jsonResponse(
        {
          errore: 'INTERNAL_ERROR',
          messaggio: insertInviiRes.error?.message ?? 'Errore durante il salvataggio degli invii.',
        },
        500,
      );
    }

    const insertedInvii = insertInviiRes.data;
    const directCandidates: Array<{ candidate: CandidateEntry; invioId: number }> = [];

    for (let i = 0; i < acceptedCandidates.length; i++) {
      const candidate = acceptedCandidates[i];
      const invioId = insertedInvii[i]?.id;

      const canPublishDirect =
        auth.livello_fiducia === 'pubblicazione_diretta' &&
        candidate.offerta.prodotto_id !== null &&
        tuttiControlliOk(candidate.controlli);

      if (canPublishDirect) {
        directCandidates.push({ candidate, invioId });
      } else {
        inRevisione++;
        const motivoRevisione =
          auth.livello_fiducia !== 'pubblicazione_diretta'
            ? 'livello_fiducia_revisione_obbligatoria'
            : candidate.offerta.prodotto_id === null
              ? 'prodotto_id_mancante'
              : 'controlli_falliti';
        acceptedDetailsMap.set(candidate.riga, {
          riga: candidate.riga,
          stato: 'in_attesa',
          invio_id: invioId,
          negozio_id: candidate.offerta.negozio_id,
          controlli: candidate.controlli,
          motivo_revisione: motivoRevisione,
        });
      }
    }

    if (directCandidates.length > 0) {
      const storeIds = Array.from(
        new Set(directCandidates.map((d) => d.candidate.offerta.negozio_id)),
      );
      const storesRes = await postgrestFetch<NegozioRow[]>(
        config,
        `negozi?id=in.(${storeIds.join(',')})&select=id,catena_id,zona_volantino_id`,
      );
      if (!storesRes.ok || !storesRes.data) {
        return jsonResponse(
          {
            errore: 'INTERNAL_ERROR',
            messaggio: 'Errore durante il recupero dei dati negozio per pubblicazione diretta.',
          },
          500,
        );
      }

      const storeMap = new Map<number, NegozioRow>();
      for (const s of storesRes.data) {
        storeMap.set(s.id, s);
      }

      const offertePayload = directCandidates.map(({ candidate }) => {
        const negozio = storeMap.get(candidate.offerta.negozio_id);
        if (!negozio) {
          throw new Error(`Negozio ${candidate.offerta.negozio_id} non trovato.`);
        }
        return {
          volantino_id: null,
          catena_id: negozio.catena_id,
          zona_volantino_id: negozio.zona_volantino_id,
          prodotto_id: candidate.offerta.prodotto_id,
          descrizione: candidate.offerta.descrizione,
          prezzo: candidate.offerta.prezzo,
          prezzo_prima: candidate.offerta.prezzo_prima,
          solo_con_carta: candidate.offerta.solo_con_carta,
          condizioni: candidate.offerta.condizioni,
          valida_dal: candidate.offerta.valida_dal,
          valida_al: candidate.offerta.valida_al,
          url_fonte: candidate.offerta.url_fonte,
          origine: 'partner_api',
          partner_id: auth.partner_id,
          negozio_id: candidate.offerta.negozio_id,
        };
      });

      const insertOfferteRes = await postgrestFetch<{ id: number }[]>(config, 'offerte', {
        method: 'POST',
        body: offertePayload,
        prefer: 'return=representation',
      });

      if (!insertOfferteRes.ok || !insertOfferteRes.data) {
        return jsonResponse(
          {
            errore: 'INTERNAL_ERROR',
            messaggio:
              insertOfferteRes.error?.message ?? 'Errore durante la pubblicazione diretta.',
          },
          500,
        );
      }

      await postgrestFetch(config, 'pubblicazioni', {
        method: 'POST',
        body: {
          motivo: `partner_api #${auth.partner_id} (${directCandidates.length} offerte)`,
        },
        prefer: 'return=minimal',
      });

      const nowIso = new Date().toISOString();
      const insertedOfferte = insertOfferteRes.data;

      // Aggiorna stato e offerta_id sugli invii pubblicati (a lotti per evitare troppi socket simultanei)
      const BATCH_SIZE = 20;
      for (let start = 0; start < directCandidates.length; start += BATCH_SIZE) {
        const slice = directCandidates.slice(start, start + BATCH_SIZE);
        await Promise.all(
          slice.map(async ({ candidate, invioId }, offset) => {
            const offertaId = insertedOfferte[start + offset]?.id;
            await postgrestFetch(config, `invii_partner?id=eq.${invioId}`, {
              method: 'PATCH',
              body: {
                stato: 'pubblicata',
                offerta_id: offertaId,
                revisionato_il: nowIso,
              },
              prefer: 'return=minimal',
            });
            pubblicateDirettamente++;
            acceptedDetailsMap.set(candidate.riga, {
              riga: candidate.riga,
              stato: 'pubblicata',
              invio_id: invioId,
              offerta_id: offertaId,
              negozio_id: candidate.offerta.negozio_id,
              controlli: candidate.controlli,
            });
          }),
        );
      }
    }
  }

  const dettagli: Record<string, unknown>[] = [];
  for (let riga = 1; riga <= rawItems.length; riga++) {
    const rejected = rejectedMap.get(riga);
    if (rejected) {
      dettagli.push(rejected);
    } else {
      const accepted = acceptedDetailsMap.get(riga);
      if (accepted) {
        dettagli.push(accepted);
      }
    }
  }

  const accettate = pubblicateDirettamente + inRevisione;
  const scartate = rejectedMap.size;
  const riepilogo = {
    accettate,
    pubblicate_direttamente: pubblicateDirettamente,
    in_revisione: inRevisione,
    scartate,
    dettagli,
  };

  if (accettate === 0) {
    const onlyForbiddenStore = Array.from(rejectedMap.values()).every(
      (r) => r.codice === 'FORBIDDEN_STORE',
    );
    return jsonResponse(riepilogo, onlyForbiddenStore ? 403 : 422);
  }

  return jsonResponse(riepilogo, 201);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const config = getSupabaseConfig();
  if (!config) {
    return jsonResponse(
      {
        errore: 'CONFIG_ERROR',
        messaggio: 'Configurazione SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY mancante.',
      },
      500,
    );
  }

  const pathname = new URL(req.url).pathname.replace(/\/+$/, '');

  try {
    if (pathname.endsWith('/richiesta')) {
      if (req.method !== 'POST') {
        return jsonResponse(
          { errore: 'METHOD_NOT_ALLOWED', messaggio: 'Usare POST per /richiesta.' },
          405,
        );
      }
      return await handleRichiesta(req, config);
    }

    if (pathname.endsWith('/negozi')) {
      if (req.method !== 'GET') {
        return jsonResponse(
          { errore: 'METHOD_NOT_ALLOWED', messaggio: 'Usare GET per /negozi.' },
          405,
        );
      }
      const authRes = await autenticaPartner(req, config);
      if (!authRes.ok) return authRes.response;
      return await handleGetNegozi(authRes.auth, config);
    }

    if (pathname.endsWith('/offerte')) {
      if (req.method !== 'GET' && req.method !== 'POST') {
        return jsonResponse(
          { errore: 'METHOD_NOT_ALLOWED', messaggio: 'Usare GET o POST per /offerte.' },
          405,
        );
      }
      const authRes = await autenticaPartner(req, config);
      if (!authRes.ok) return authRes.response;
      if (req.method === 'GET') {
        return await handleGetOfferte(authRes.auth, config);
      }
      return await handlePostOfferte(req, authRes.auth, config);
    }

    return jsonResponse(
      {
        errore: 'NOT_FOUND',
        messaggio: 'Endpoint non trovato. Rotte disponibili: POST /richiesta, GET /negozi, GET /offerte, POST /offerte.',
      },
      404,
    );
  } catch (err) {
    return jsonResponse(
      {
        errore: 'INTERNAL_ERROR',
        messaggio: err instanceof Error ? err.message : 'Errore interno imprevisto.',
      },
      500,
    );
  }
});
