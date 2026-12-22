import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  CAMPI_IMMAGINE_VIETATI,
  parseCsvOfferte,
  tuttiControlliOk,
  validaOffertaPartner,
  validaPartitaIva,
  validaRichiestaPartner,
} from './validazione.ts';

describe('validaPartitaIva', () => {
  it('accetta Partite IVA italiane valide', () => {
    assert.equal(validaPartitaIva('01654010345'), true);
    assert.equal(validaPartitaIva('04916380159'), true);
    assert.equal(validaPartitaIva('12345678903'), true);
  });

  it('rifiuta Partite IVA con cifra di controllo errata, lunghezza errata o zeri', () => {
    assert.equal(validaPartitaIva('12345678901'), false);
    assert.equal(validaPartitaIva('00000000000'), false);
    assert.equal(validaPartitaIva('0165401034'), false);
    assert.equal(validaPartitaIva('016540103450'), false);
    assert.equal(validaPartitaIva('0165401034A'), false);
    assert.equal(validaPartitaIva(''), false);
  });
});

describe('validaRichiestaPartner', () => {
  it('valida una richiesta completa e normalizza email, PEC e negozi_ids deduplicati', () => {
    const res = validaRichiestaPartner({
      ragione_sociale: '  Supermercato Flegreo Srl ',
      partita_iva: ' 01654010345 ',
      email_aziendale: ' Direzione@FlegreoSrl.it ',
      pec: ' FlegreoSrl@PEC.it ',
      sito_web: 'https://flegreosrl.it',
      telefono: ' +39 081 5550101 ',
      catena_id: 'crai',
      negozi_ids: [10, 12, 10],
    });

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.deepEqual(res.dati, {
        ragione_sociale: 'Supermercato Flegreo Srl',
        partita_iva: '01654010345',
        email_aziendale: 'direzione@flegreosrl.it',
        pec: 'flegreosrl@pec.it',
        sito_web: 'https://flegreosrl.it',
        telefono: '+39 081 5550101',
        catena_id: 'crai',
        negozi_ids: [10, 12],
      });
    }
  });

  it('valida una richiesta minimale senza campi opzionali', () => {
    const res = validaRichiestaPartner({
      ragione_sociale: 'Market Bacoli Srl',
      partita_iva: '04916380159',
      email_aziendale: 'info@marketbacoli.it',
      negozi_ids: [3],
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.dati.pec, null);
      assert.equal(res.dati.sito_web, null);
      assert.equal(res.dati.telefono, null);
      assert.equal(res.dati.catena_id, null);
    }
  });

  it('rifiuta P.IVA non valida, sito non https, PEC invalida e negozi_ids non validi', () => {
    const res = validaRichiestaPartner({
      ragione_sociale: '',
      partita_iva: '12345678901',
      email_aziendale: 'non-email',
      pec: 'pec-invalida',
      sito_web: 'http://flegreosrl.it',
      catena_id: 'CRAI!',
      negozi_ids: [0, -1],
    });

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.codice, 'VALIDATION_ERROR');
      assert.ok(res.errori.length >= 6);
    }
  });

  it('rifiuta negozi_ids vuoto o mancante', () => {
    const res = validaRichiestaPartner({
      ragione_sociale: 'Market Srl',
      partita_iva: '01654010345',
      email_aziendale: 'info@marketsrl.it',
      negozi_ids: [],
    });
    assert.equal(res.ok, false);
  });
});

describe('validaOffertaPartner', () => {
  const offertaBase = {
    negozio_id: 5,
    prodotto_id: 42,
    descrizione: 'Barilla Spaghetti n.5 500 g',
    marca: 'Barilla',
    formato: '500 g',
    ean: '8076800195057',
    prezzo: 0.79,
    prezzo_prima: 1.29,
    solo_con_carta: false,
    condizioni: 'Max 4 pezzi',
    valida_dal: '2026-12-14',
    valida_al: '2026-12-21',
    url_fonte: 'https://flegreosrl.it/offerte-settimana',
  };

  it('accetta una offerta valida per un negozio autorizzato e calcola controlli positivi', () => {
    const res = validaOffertaPartner(offertaBase, [5, 8]);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.offerta.negozio_id, 5);
      assert.equal(res.offerta.prodotto_id, 42);
      assert.equal(res.offerta.prezzo, 0.79);
      assert.deepEqual(res.controlli, {
        prezzo_plausibile: true,
        sconto_plausibile: true,
        date_valide: true,
      });
      assert.equal(tuttiControlliOk(res.controlli), true);
    }
  });

  it('imposta sconto_plausibile a null se prezzo_prima manca', () => {
    const { prezzo_prima: _, ...senzaPrima } = offertaBase;
    const res = validaOffertaPartner(senzaPrima, [5]);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.controlli.sconto_plausibile, null);
      assert.equal(tuttiControlliOk(res.controlli), true);
    }
  });

  it('rifiuta qualunque campo immagine con codice IMAGE_FIELDS_FORBIDDEN', () => {
    for (const campo of CAMPI_IMMAGINE_VIETATI) {
      const res = validaOffertaPartner({ ...offertaBase, [campo]: 'https://cdn.example.com/a.jpg' }, [5]);
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.codice, 'IMAGE_FIELDS_FORBIDDEN');
      }
    }
    const caseInsensitive = validaOffertaPartner({ ...offertaBase, Image_URL: '' }, [5]);
    assert.equal(caseInsensitive.ok, false);
    if (!caseInsensitive.ok) {
      assert.equal(caseInsensitive.codice, 'IMAGE_FIELDS_FORBIDDEN');
    }
  });

  it('rifiuta negozio non autorizzato con codice FORBIDDEN_STORE', () => {
    const res = validaOffertaPartner({ ...offertaBase, negozio_id: 99 }, [5, 8]);
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.codice, 'FORBIDDEN_STORE');
    }
  });

  it('rifiuta prezzi, date, url_fonte e descrizione non validi', () => {
    const res = validaOffertaPartner(
      {
        negozio_id: 5,
        descrizione: '   ',
        prezzo: 2.0,
        prezzo_prima: 1.5,
        valida_dal: '2026-02-30',
        valida_al: '2026-12-01',
        url_fonte: 'http://non-https.it/volantino',
      },
      [5],
    );
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.codice, 'VALIDATION_ERROR');
      assert.ok(res.errori.length >= 4);
    }
  });

  it('rifiuta valida_al precedente a valida_dal', () => {
    const res = validaOffertaPartner(
      {
        ...offertaBase,
        valida_dal: '2026-12-20',
        valida_al: '2026-12-10',
      },
      [5],
    );
    assert.equal(res.ok, false);
  });

  it('segnala nei controlli prezzo fuori soglia, sconto anomalo e durata > 60 giorni', () => {
    const res = validaOffertaPartner(
      {
        ...offertaBase,
        prezzo: 0.03,
        prezzo_prima: 1.0, // sconto 97%
        valida_dal: '2026-12-01',
        valida_al: '2027-01-31', // 61 giorni
      },
      [5],
    );
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.deepEqual(res.controlli, {
        prezzo_plausibile: false,
        sconto_plausibile: false,
        date_valide: false,
      });
      assert.equal(tuttiControlliOk(res.controlli), false);
    }
  });

  it('gestisce esattamente i bordi dei controlli (0.05..500, 5%..70%, 60 gg)', () => {
    const resEdgeOk = validaOffertaPartner(
      {
        ...offertaBase,
        prezzo: 2.1,
        prezzo_prima: 7.0, // esattamente 70% (caso float 1 - 2.1/7 > 0.7 in IEEE-754)
        valida_dal: '2026-12-01',
        valida_al: '2027-01-30', // esattamente 60 giorni
      },
      [5],
    );
    assert.equal(resEdgeOk.ok, true);
    if (resEdgeOk.ok) {
      assert.deepEqual(resEdgeOk.controlli, {
        prezzo_plausibile: true,
        sconto_plausibile: true,
        date_valide: true,
      });
      assert.equal(tuttiControlliOk(resEdgeOk.controlli), true);
    }
  });
});

describe('parseCsvOfferte', () => {
  it('supporta CSV con punto e virgola e virgola decimale italiana', () => {
    const csv = [
      'negozio_id;descrizione;marca;formato;ean;prezzo;prezzo_prima;solo_con_carta;condizioni;valida_dal;valida_al;url_fonte;prodotto_id',
      '5;Passata Mutti 700 g;Mutti;700 g;8005110000201;"1,29";1,99;si;;2026-12-14;2026-12-21;https://flegreosrl.it/offerte;15',
      '8;Acqua Naturale 6x1,5L;Sant\'Anna;6 x 1,5 l;;2,40;;no;Max 2 confezioni;2026-12-14;2026-12-21;https://flegreosrl.it/offerte;',
    ].join('\r\n');

    const righe = parseCsvOfferte(csv);
    assert.equal(righe.length, 2);
    assert.deepEqual(righe[0], {
      negozio_id: 5,
      descrizione: 'Passata Mutti 700 g',
      marca: 'Mutti',
      formato: '700 g',
      ean: '8005110000201',
      prezzo: 1.29,
      prezzo_prima: 1.99,
      solo_con_carta: true,
      condizioni: null,
      valida_dal: '2026-12-14',
      valida_al: '2026-12-21',
      url_fonte: 'https://flegreosrl.it/offerte',
      prodotto_id: 15,
    });

    const v0 = validaOffertaPartner(righe[0], [5, 8]);
    const v1 = validaOffertaPartner(righe[1], [5, 8]);
    assert.equal(v0.ok, true);
    assert.equal(v1.ok, true);
  });

  it('supporta CSV con virgola, BOM, virgolette e numeri con virgola decimale quotati', () => {
    const csv =
      '\uFEFFnegozio_id,descrizione,prezzo,prezzo_prima,solo_con_carta,valida_dal,valida_al,url_fonte\n' +
      '5,"Olio ""Extra"" Vergine, 1 L","5,99","8,99",false,2026-12-14,2026-12-24,https://flegreosrl.it/olio\n';

    const righe = parseCsvOfferte(csv);
    assert.equal(righe.length, 1);
    assert.equal(righe[0].descrizione, 'Olio "Extra" Vergine, 1 L');
    assert.equal(righe[0].prezzo, 5.99);
    assert.equal(righe[0].prezzo_prima, 8.99);

    const v = validaOffertaPartner(righe[0], [5]);
    assert.equal(v.ok, true);
  });

  it('mantiene eventuali colonne immagine nel CSV affinché vengano rifiutate da validaOffertaPartner', () => {
    const csv = [
      'negozio_id,descrizione,prezzo,valida_dal,valida_al,url_fonte,immagine_url',
      '5,Pasta 500 g,"0,99",2026-12-14,2026-12-21,https://flegreosrl.it/p,https://flegreosrl.it/img.png',
    ].join('\n');

    const righe = parseCsvOfferte(csv);
    const v = validaOffertaPartner(righe[0], [5]);
    assert.equal(v.ok, false);
    if (!v.ok) {
      assert.equal(v.codice, 'IMAGE_FIELDS_FORBIDDEN');
    }
  });

  it('restituisce array vuoto per CSV vuoto e lancia errore per CSV malformato', () => {
    assert.deepEqual(parseCsvOfferte('   \n  '), []);
    assert.throws(() => parseCsvOfferte('negozio_id,descrizione\n5,"testo non chiuso'), /virgolette/i);
    assert.throws(() => parseCsvOfferte('negozio_id,descrizione\n5'), /colonne/i);
  });
});

describe('valori che il database rifiuterebbe', () => {
  const base = {
    negozio_id: 5, descrizione: 'Pasta', prezzo: 1, valida_dal: '2026-12-14', valida_al: '2026-12-21',
    url_fonte: 'https://example.org/x',
  };
  const esito = (campi) => validaOffertaPartner({ ...base, ...campi }, [5]);
  it('li scarta prima, riga per riga', () => {
    for (const campi of [
      { prezzo: 1.299 }, { prezzo: 1e9 }, { prezzo: 1, prezzo_prima: 1e9 }, { prodotto_id: 1e300 },
      { valida_dal: '0000-01-01' }, { descrizione: 'x'.repeat(501) }, { marca: 5 },
      { url_fonte: 'https://example.org/\u0000' },
    ]) {
      assert.equal(esito(campi).ok, false, JSON.stringify(campi));
    }
  });
  it('toglie i caratteri di controllo dai testi', () => {
    assert.equal(esito({ descrizione: 'Pasta\u0000di\nsemola' }).offerta.descrizione, 'Pasta di semola');
  });
});
