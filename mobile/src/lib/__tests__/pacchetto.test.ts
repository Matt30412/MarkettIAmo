/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ZonaScaricata } from '@/data/types';
import { leggiCache, mappaPacchetto, parseDataLocale } from '@/lib/pacchetto';

const ZONA: ZonaScaricata = { tipo: 'vicino', lat: 40.798, lng: 14.05, raggioKm: 15 };
const OFFERTA = {
  id: 10,
  prodotto_id: 3,
  catena_id: 'crai',
  zona_volantino_id: 7,
  negozio_id: null,
  origine: 'volantino',
  prezzo: '1.29',
  prezzo_prima: 1.99,
  solo_con_carta: false,
  valida_dal: '2026-12-20',
  valida_al: '2026-12-24',
  url_fonte: 'https://crai.it/volantino.pdf#page=3',
  pagina_volantino: 3,
};

function pacchetto(offerte: unknown[]) {
  return {
    versione: 5,
    generato_il: '2026-12-22T08:00:00Z',
    disclaimer: { versione: 2, testo: 'Fa fede il volantino.' },
    catene: [{ id: 'crai', nome: 'Crai' }],
    negozi: [
      { id: 1, catena_id: 'crai', nome: 'Crai Extra', comune: 'Bacoli', lat: 40.8, lng: '14.06', zona_volantino_id: 7 },
      { id: 2, catena_id: 'crai', nome: 'Senza coordinate', comune: 'Bacoli', lat: null, lng: null },
    ],
    gruppi: [{ id: 1, nome: 'Pasta', unita: 'kg' }],
    prodotti: [
      { id: 3, gruppo_id: 1, marca: null, nome: 'Penne', quantita: '0.5', formato: '500 g' },
      { id: 4, gruppo_id: 1, marca: null, nome: 'Rotto', quantita: 0, formato: '' },
    ],
    offerte,
  };
}

describe('pacchetto dal server', () => {
  it('traduce i dati buoni', () => {
    const d = mappaPacchetto(pacchetto([OFFERTA]), ZONA);
    assert.equal(d.negozi.length, 1);
    assert.equal(d.prodotti.length, 1);
    const [o] = d.offerte;
    assert.deepEqual(
      [o.id, o.prezzo, o.prezzoPrima, o.negozioId, o.zonaVolantinoId, o.fonte],
      ['10', 1.29, 1.99, null, 7, 'Volantino Crai (pag. 3)'],
    );
    assert.equal(o.validaAl.getDate(), 24);
    assert.equal(d.disclaimer.versione, 2);
  });

  it('scarta le offerte inutilizzabili senza perdere le altre', () => {
    const d = mappaPacchetto(
      pacchetto([
        { ...OFFERTA, id: 1, prezzo: 'abc' },
        { ...OFFERTA, id: 2, prezzo: 0 },
        { ...OFFERTA, id: 3, prodotto_id: 99 },
        { ...OFFERTA, id: 4, prodotto_id: 4 },
        { ...OFFERTA, id: 5, url_fonte: 'javascript:alert(1)' },
        { ...OFFERTA, id: 6, url_fonte: null },
        { ...OFFERTA, id: 7, valida_al: '2026-02-31' },
        { ...OFFERTA, id: 8, solo_con_carta: true },
        null,
        OFFERTA,
      ]),
      ZONA,
    );
    assert.deepEqual(d.offerte.map((o) => o.id), ['10']);
  });

  it('un prezzo barrato non più alto del prezzo non è uno sconto', () => {
    const d = mappaPacchetto(pacchetto([{ ...OFFERTA, prezzo_prima: 1 }]), ZONA);
    assert.equal(d.offerte[0].prezzoPrima, undefined);
  });

  it('una risposta che non è un pacchetto è un errore, non un catalogo vuoto', () => {
    assert.throws(() => mappaPacchetto(null, ZONA));
    assert.throws(() => mappaPacchetto({ messaggio: 'manutenzione' }, ZONA));
  });
});

describe('copia sul telefono', () => {
  it('andata e ritorno in JSON', () => {
    const d = mappaPacchetto(pacchetto([OFFERTA]), ZONA);
    assert.deepEqual(leggiCache(JSON.parse(JSON.stringify(d))), JSON.parse(JSON.stringify(d), (k, v) =>
      k === 'validaDal' || k === 'validaAl' ? new Date(v) : v,
    ));
  });

  it('rifiuta copie rovinate o di formati vecchi', () => {
    const d = JSON.parse(JSON.stringify(mappaPacchetto(pacchetto([OFFERTA]), ZONA)));
    for (const x of [null, [], {}, { ...d, zona: undefined }, { ...d, negozi: null }, { ...d, offerte: [null] },
      { ...d, offerte: [{ ...d.offerte[0], validaAl: 'boh' }] }]) {
      assert.equal(leggiCache(x), null);
    }
  });
});

it('le date del server sono giorni locali, non UTC', () => {
  assert.equal(parseDataLocale('2026-12-24')?.getHours(), 0);
  assert.equal(parseDataLocale('24/12/2026'), null);
});
