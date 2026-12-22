import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { gestisci } from './gestore.ts';

const CHIAVE = 'smk_live_prova_123456';
const PARTNER = {
  partner_id: 12,
  chiave_api_id: 3,
  ragione_sociale: 'Prova Srl',
  livello_fiducia: 'pubblicazione_diretta',
  negozi_autorizzati: [5],
};
const OFFERTA = {
  negozio_id: 5,
  prodotto_id: 42,
  descrizione: 'Spaghetti 500 g',
  prezzo: 0.79,
  prezzo_prima: 1.29,
  valida_dal: '2026-12-14',
  valida_al: '2026-12-21',
  url_fonte: 'https://example.org/offerte',
};

/** Finto PostgREST: `risposte[percorso]` = corpo, oppure [status, corpo]. */
function config(risposte = {}) {
  const chiamate = [];
  return {
    chiamate,
    url: 'https://db.test',
    serviceRoleKey: 'segreta',
    fetch: async (url, init) => {
      const percorso = url.replace('https://db.test/rest/v1/', '').split('?')[0];
      chiamate.push({ percorso, corpo: init.body ? JSON.parse(init.body) : null });
      const r = { 'rpc/autentica_chiave_partner': PARTNER, ...risposte }[percorso];
      if (r === undefined) throw new Error(`chiamata inattesa: ${percorso}`);
      const [status, corpo] = Array.isArray(r) && typeof r[0] === 'number' ? r : [200, r];
      return new Response(JSON.stringify(corpo), { status });
    },
  };
}

function richiesta(rotta, { metodo = 'POST', corpo, tipo = 'application/json', chiave = CHIAVE } = {}) {
  return new Request(`https://x.test/functions/v1/partner-offerte/${rotta}`, {
    method: metodo,
    headers: { 'content-type': tipo, ...(chiave ? { authorization: `Bearer ${chiave}` } : {}) },
    body: metodo === 'GET' ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });
}

async function chiama(cfg, ...args) {
  const res = await gestisci(richiesta(...args), cfg);
  return { status: res.status, corpo: await res.json() };
}

describe('rotte', () => {
  it('risponde 404, 405, 401 e 500 di configurazione senza toccare il database', async () => {
    const cfg = config();
    assert.equal((await chiama(cfg, 'altro')).status, 404);
    assert.equal((await chiama(cfg, 'constructor')).status, 404);
    assert.equal((await chiama(cfg, 'negozi', { corpo: {} })).status, 405);
    assert.equal((await chiama(cfg, 'offerte', { corpo: OFFERTA, chiave: null })).status, 401);
    assert.equal((await chiama(cfg, 'offerte', { corpo: OFFERTA, chiave: 'sk_altro_123456789' })).status, 401);
    assert.equal((await chiama(null, 'negozi', { metodo: 'GET' })).corpo.errore, 'CONFIG_ERROR');
    assert.equal(cfg.chiamate.length, 0);
  });

  it('manda al database solo l\'hash della chiave', async () => {
    const cfg = config({ 'rpc/autentica_chiave_partner': null });
    assert.equal((await chiama(cfg, 'offerte', { corpo: OFFERTA })).status, 401);
    assert.match(cfg.chiamate[0].corpo.p_hash_chiave, /^[0-9a-f]{64}$/);
    assert.ok(!JSON.stringify(cfg.chiamate).includes(CHIAVE));
  });
});

describe('POST /offerte', () => {
  it('unisce righe scartate dalla validazione ed esiti del database, in ordine', async () => {
    const cfg = config({
      'rpc/registra_invii_partner': [
        { riga: 2, stato: 'pubblicata', invio_id: 7, offerta_id: 9 },
        { riga: 3, stato: 'in_attesa', invio_id: 8, motivo_revisione: 'prodotto_id_mancante' },
        { riga: 4, stato: 'scartata', codice: 'PRODUCT_NOT_FOUND', errore: 'non trovato' },
      ],
    });
    const { status, corpo } = await chiama(cfg, 'offerte', {
      corpo: { offerte: [{ ...OFFERTA, negozio_id: 6 }, OFFERTA, { ...OFFERTA, prodotto_id: null }, OFFERTA] },
    });
    assert.equal(status, 201);
    assert.deepEqual(
      [corpo.accettate, corpo.pubblicate_direttamente, corpo.in_revisione, corpo.scartate], [2, 1, 1, 2],
    );
    assert.deepEqual(corpo.dettagli.map((d) => d.riga), [1, 2, 3, 4]);
    assert.equal(corpo.dettagli[1].negozio_id, 5);
    assert.deepEqual(cfg.chiamate[1].corpo.p_offerte.map((o) => o.riga), [2, 3, 4]);
  });

  it('403 se tutte le righe sono di negozi non autorizzati, 422 per altri errori', async () => {
    const cfg = config();
    assert.equal((await chiama(cfg, 'offerte', { corpo: { ...OFFERTA, negozio_id: 6 } })).status, 403);
    assert.equal((await chiama(cfg, 'offerte', { corpo: { ...OFFERTA, prezzo: -1 } })).status, 422);
  });

  it('accetta CSV', async () => {
    const cfg = config({ 'rpc/registra_invii_partner': [{ riga: 1, stato: 'in_attesa', invio_id: 1 }] });
    const csv = 'negozio_id;descrizione;prezzo;valida_dal;valida_al;url_fonte\n' +
      '5;Passata;1,29;2026-12-14;2026-12-21;https://example.org/x\n';
    assert.equal((await chiama(cfg, 'offerte', { corpo: csv, tipo: 'text/csv' })).status, 201);
    assert.equal(cfg.chiamate[1].corpo.p_offerte[0].prezzo, 1.29);
  });

  it('rifiuta corpi malformati, vuoti, troppo lunghi o di altro tipo', async () => {
    const cfg = config();
    const codice = async (opzioni) => (await chiama(cfg, 'offerte', opzioni)).corpo.errore;
    assert.equal(await codice({ corpo: '{' }), 'INVALID_JSON');
    assert.equal(await codice({ corpo: 'null' }), 'VALIDATION_ERROR');
    assert.equal(await codice({ corpo: { offerte: 3 } }), 'VALIDATION_ERROR');
    assert.equal(await codice({ corpo: [] }), 'EMPTY_BATCH');
    assert.equal(await codice({ corpo: Array(501).fill(OFFERTA) }), 'BATCH_TOO_LARGE');
    assert.equal(await codice({ corpo: 'x'.repeat(3 * 1024 * 1024) }), 'PAYLOAD_TOO_LARGE');
    assert.equal(await codice({ corpo: 'x', tipo: 'image/png' }), 'UNSUPPORTED_MEDIA_TYPE');
  });

  it('non mostra al partner i dettagli di un errore del database', async (t) => {
    t.mock.method(console, 'error', () => {});
    const cfg = config({ 'rpc/registra_invii_partner': [500, { code: 'XX000', message: 'tabella segreta' }] });
    const { status, corpo } = await chiama(cfg, 'offerte', { corpo: OFFERTA });
    assert.equal(status, 500);
    assert.ok(!JSON.stringify(corpo).includes('segreta'));
  });
});

describe('POST /richiesta', () => {
  const dati = {
    ragione_sociale: 'Prova Srl', partita_iva: '01654010345', email_aziendale: 'a@example.org', negozi_ids: [5],
  };
  it('traduce gli errori del database in codici stabili', async () => {
    const casi = { 23505: [409, 'DUPLICATE_PARTITA_IVA'], P0002: [404, 'STORE_NOT_FOUND'], 23503: [400, 'INVALID_REFERENCE'] };
    for (const [code, [status, errore]] of Object.entries(casi)) {
      const cfg = config({ 'rpc/richiedi_accesso_partner': [400, { code, message: 'x' }] });
      const r = await chiama(cfg, 'richiesta', { corpo: dati, chiave: null });
      assert.deepEqual([r.status, r.corpo.errore], [status, errore]);
    }
  });
  it('201 con il codice di verifica', async () => {
    const cfg = config({ 'rpc/richiedi_accesso_partner': { partner_id: 1, codice_verifica: 'SMK-VERIFY-X' } });
    const r = await chiama(cfg, 'richiesta', { corpo: dati, chiave: null });
    assert.deepEqual([r.status, r.corpo.codice_verifica], [201, 'SMK-VERIFY-X']);
  });
});
