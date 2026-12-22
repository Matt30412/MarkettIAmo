/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { VoceLista } from '@/data/types';
import { negozioPerOfferta, offerteAttive } from '@/lib/catalogo';
import { confrontaLista } from '@/lib/confronto';

import { catalogo, OGGI, offerta } from './fixture';

const lista: VoceLista[] = [
  { id: 'v-pasta', tipo: 'prodotto', prodottoId: 'spaghetti', confezioni: 2 },
  { id: 'v-latte', tipo: 'gruppo', gruppoId: 'latte', confezioni: 3 },
  { id: 'v-caffe', tipo: 'prodotto', prodottoId: 'caffe', confezioni: 1 },
];

const base = { oggi: OGGI };

describe('confrontaLista', () => {
  it('stima con il prezzo pieno di zona le voci che un negozio non ha in offerta', () => {
    const dati = catalogo([
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1, prezzoPrima: 1.4 }),
      offerta({ catenaId: 'lontano', prodottoId: 'spaghetti', prezzo: 0.6, prezzoPrima: 1.2 }),
      offerta({ catenaId: 'vicino', prodottoId: 'latte', prezzo: 1.2 }),
      offerta({ catenaId: 'lontano', prodottoId: 'caffe', prezzo: 2, prezzoPrima: 3.6 }),
    ]);
    const r = confrontaLista(dati, lista, { ...base, costoKm: 0 });
    const vicino = r.negozi.find((p) => p.catena.id === 'vicino')!;

    assert.equal(vicino.trovate, 2);
    assert.equal(vicino.stimate, 1);
    // caffè assente: entra al prezzo barrato di zona (3,60), non a zero
    const caffe = vicino.righe.find((x) => x.voce.id === 'v-caffe')!;
    assert.equal(caffe.stato, 'stimata');
    assert.equal(caffe.costo, 3.6);
    assert.equal(caffe.risparmio, 0);
    assert.equal(vicino.totale, 2 + 3.6 + 3.6);
    assert.equal(vicino.totaleStimato, 3.6);
  });

  it('esclude dai totali le voci senza nessun prezzo in zona', () => {
    const dati = catalogo([offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1 })]);
    const conSale: VoceLista[] = [...lista, { id: 'v-sale', tipo: 'prodotto', prodottoId: 'sale', confezioni: 1 }];
    const r = confrontaLista(dati, conSale, base);
    assert.deepEqual(
      r.vociSenzaPrezzo.map((v) => v.id),
      ['v-latte', 'v-caffe', 'v-sale'],
    );
    assert.ok(r.negozi.every((p) => p.righe.length === 1));
  });

  it('a parità di prezzi preferisce il negozio più vicino perché costa meno arrivarci', () => {
    const dati = catalogo([
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1 }),
      offerta({ catenaId: 'lontano', prodottoId: 'spaghetti', prezzo: 1 }),
    ]);
    const r = confrontaLista(dati, lista, base);
    assert.equal(r.migliore?.catena.id, 'vicino');
    assert.ok(r.negozi[0].costoViaggio < r.negozi[r.negozi.length - 1].costoViaggio);
  });

  it('il viaggio può rendere sconveniente il negozio più economico', () => {
    const dati = catalogo([
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1.0 }),
      offerta({ catenaId: 'lontano', prodottoId: 'spaghetti', prezzo: 0.9 }),
    ]);
    const senzaViaggio = confrontaLista(dati, lista, { ...base, costoKm: 0 });
    const conViaggio = confrontaLista(dati, lista, { ...base, costoKm: 0.25 });
    assert.equal(senzaViaggio.migliore?.catena.id, 'lontano');
    assert.equal(conViaggio.migliore?.catena.id, 'vicino');
  });

  it('propone lo split su due negozi quando conviene, viaggio incluso', () => {
    const dati = catalogo([
      // "vicino" ha il latte economico, "lontano" pasta e caffè molto scontati
      offerta({ catenaId: 'vicino', prodottoId: 'latte', prezzo: 0.9, prezzoPrima: 1.5 }),
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1.5, prezzoPrima: 1.6 }),
      offerta({ catenaId: 'vicino', prodottoId: 'caffe', prezzo: 4.9 }),
      offerta({ catenaId: 'lontano', prodottoId: 'spaghetti', prezzo: 0.5, prezzoPrima: 1.6 }),
      offerta({ catenaId: 'lontano', prodottoId: 'caffe', prezzo: 1.9, prezzoPrima: 4.9 }),
      offerta({ catenaId: 'lontano', prodottoId: 'latte', prezzo: 1.6 }),
    ]);
    const r = confrontaLista(dati, lista, { ...base, sogliaSplit: 1 });
    assert.ok(r.split, 'atteso uno split');
    const [t1, t2] = r.split.tappe;
    assert.deepEqual([t1.catena.id, t2.catena.id], ['vicino', 'lontano']);
    assert.deepEqual(
      t1.righe.map((x) => x.voce.id),
      ['v-latte'],
    );
    assert.deepEqual(t2.righe.map((x) => x.voce.id).sort(), ['v-caffe', 'v-pasta']);
    assert.equal(r.split.totale, 2.7 + 1 + 1.9);
    assert.ok(r.split.vantaggio >= 1);
    assert.equal(r.split.vantaggio, Math.round((r.migliore!.totaleConViaggio - r.split.totaleConViaggio) * 100) / 100);
    // giro casa → vicino → lontano → casa più lungo dell'andata e ritorno al solo "lontano"
    const soloLontano = r.negozi.find((p) => p.catena.id === 'lontano')!;
    assert.ok(r.split.km >= soloLontano.km);
  });

  it('non propone lo split se il risparmio non supera la soglia', () => {
    const dati = catalogo([
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1.0 }),
      offerta({ catenaId: 'medio', prodottoId: 'latte', prezzo: 1.1 }),
      offerta({ catenaId: 'vicino', prodottoId: 'latte', prezzo: 1.2 }),
    ]);
    const r = confrontaLista(dati, lista, { ...base, sogliaSplit: 2 });
    assert.equal(r.split, undefined);
  });

  it('tiene solo il negozio più vicino tra quelli della stessa catena con le stesse offerte', () => {
    const dati = catalogo([offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1 })]);
    const r = confrontaLista(dati, lista, base);
    const ids = r.negozi.filter((p) => p.catena.id === 'vicino').map((p) => p.negozio.id);
    assert.deepEqual(ids, ['n-vicino']);
  });

  it('ignora sempre le offerte solo con carta fedeltà, e quelle scadute', () => {
    const dati = catalogo([
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 0.5, soloConCarta: true }),
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 0.4, validaAl: new Date(2026, 11, 10) }),
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1 }),
    ]);
    const r = confrontaLista(dati, lista, base);
    // 2 confezioni a 1 €: né quella da 0,50 con carta né quella scaduta
    assert.equal(r.migliore?.righe[0].costo, 2);
    assert.ok(r.migliore?.righe.every((x) => !x.offerta?.soloConCarta));
  });

  it('per una voce "qualsiasi marca" sceglie il prezzo al kg più basso', () => {
    const dati = catalogo([
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 0.8 }), // 1,60 €/kg
      offerta({ catenaId: 'vicino', prodottoId: 'penne', prezzo: 1.3 }), // 1,30 €/kg
    ]);
    const r = confrontaLista(dati, [{ id: 'g', tipo: 'gruppo', gruppoId: 'pasta', confezioni: 1 }], base);
    assert.equal(r.migliore?.righe[0].prodotto?.id, 'penne');
  });

  it('lista vuota: nessun totale e nessuno split', () => {
    const r = confrontaLista(catalogo([]), [], base);
    assert.equal(r.split, undefined);
    assert.ok(r.negozi.every((p) => p.totale === 0));
  });
});

describe('voci "qualsiasi marca" con confezioni diverse', () => {
  const lista: VoceLista[] = [{ id: 'v', tipo: 'gruppo', gruppoId: 'pasta', confezioni: 1 }];
  const dati = catalogo([
    // spaghetti 500 g, penne 1 kg
    offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 0.9 }),
    offerta({ catenaId: 'lontano', prodottoId: 'penne', prezzo: 2, prezzoPrima: 3 }),
  ]);

  it('il risparmio confronta la stessa quantità, non 500 g con il prezzo di un chilo', () => {
    const vicino = confrontaLista(dati, lista, { oggi: OGGI }).negozi.find((p) => p.catena.id === 'vicino')!;
    // riferimento 3 €/kg → 1,50 per 500 g; prima si confrontava 0,90 con 3,00
    assert.equal(vicino.righe[0].riferimento.valore, 1.5);
    assert.equal(vicino.risparmio, 0.6);
  });
});

describe('dove e quando vale un\'offerta', () => {
  it('un volantino uscito in anticipo non conta fino al primo giorno', () => {
    const futura = offerta({
      catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 0.5, validaDal: new Date(2026, 11, 20),
    });
    const dati = catalogo([futura]);
    assert.equal(offerteAttive(dati, OGGI).length, 0);
    assert.equal(offerteAttive(dati, new Date(2026, 11, 20, 8)).length, 1);
    assert.equal(offerteAttive(dati, new Date(2026, 11, 28, 23)).length, 1);
  });

  it('non manda mai in un negozio dove l\'offerta non vale', () => {
    const diretta = offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1, negozioId: 'n-vicino-2' });
    const dati = catalogo([diretta]);
    assert.equal(negozioPerOfferta(dati, diretta)?.id, 'n-vicino-2');
    assert.equal(negozioPerOfferta(dati, { ...diretta, negozioId: 'chiuso' }), undefined);
    assert.equal(negozioPerOfferta(dati, { ...diretta, negozioId: null, zonaVolantinoId: 99 }), undefined);
    assert.equal(negozioPerOfferta(dati, { ...diretta, negozioId: null })?.id, 'n-vicino');
  });
});
