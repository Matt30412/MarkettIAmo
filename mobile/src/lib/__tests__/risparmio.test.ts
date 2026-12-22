/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { VoceLista } from '@/data/types';
import { confrontaLista } from '@/lib/confronto';
import { mediana, riferimentoConfezione, riferimentoOfferta, riferimentoZona, risparmio } from '@/lib/riferimento';
import {
  daInviare,
  erroreDefinitivo,
  eSpesaValida,
  riepilogoMese,
  type SpesaRegistrata,
  spesaDaPiano,
  trovaUguale,
} from '@/lib/risparmio';

import { catalogo, OGGI, offerta } from './fixture';

const unaConfezione = () => 1;

describe('prezzo di riferimento', () => {
  it('preferisce il prezzo barrato dell\'offerta scelta', () => {
    const o = offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1, prezzoPrima: 1.5 });
    const zona = riferimentoZona(
      [o, offerta({ catenaId: 'lontano', prodottoId: 'spaghetti', prezzo: 1.2 })],
      unaConfezione,
    )!;
    assert.deepEqual(riferimentoOfferta(o, 1, zona), { valore: 1.5, fonte: 'prezzo_barrato' });
  });

  it('senza barrato usa la mediana dei barrati di zona, poi la mediana dei prezzi', () => {
    const a = offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1 });
    const b = offerta({ catenaId: 'lontano', prodottoId: 'spaghetti', prezzo: 0.8, prezzoPrima: 1.6 });
    const c = offerta({ catenaId: 'medio', prodottoId: 'spaghetti', prezzo: 1.4 });
    const conBarrato = riferimentoZona([a, b, c], unaConfezione)!;
    const senza = riferimentoZona([a, c], unaConfezione)!;
    assert.deepEqual(riferimentoConfezione(conBarrato), { valore: 1.6, fonte: 'barrato_zona' });
    assert.deepEqual(riferimentoConfezione(senza), { valore: 1.2, fonte: 'media_zona' });
    assert.equal(riferimentoZona([], unaConfezione), undefined);
  });

  it('il risparmio non è mai negativo', () => {
    assert.equal(risparmio(2, 3, { valore: 1.5, fonte: 'media_zona' }), 0);
    assert.equal(risparmio(1, 3, { valore: 1.5, fonte: 'prezzo_barrato' }), 1.5);
  });

  it('mediana con numero pari e dispari di valori', () => {
    assert.equal(mediana([3, 1, 2]), 2);
    assert.equal(mediana([4, 1, 2, 3]), 2.5);
    assert.throws(() => mediana([]), RangeError);
  });
});

describe('spese e riepilogo mensile', () => {
  const lista: VoceLista[] = [
    { id: 'v1', tipo: 'prodotto', prodottoId: 'spaghetti', confezioni: 2 },
    { id: 'v2', tipo: 'prodotto', prodottoId: 'caffe', confezioni: 1 },
  ];
  const dati = catalogo([
    offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 0.79, prezzoPrima: 1.29 }),
    offerta({ catenaId: 'lontano', prodottoId: 'caffe', prezzo: 2.5, prezzoPrima: 3.9 }),
  ]);

  it('registra solo le righe comprate in offerta, con il loro risparmio', () => {
    const piano = confrontaLista(dati, lista, { oggi: OGGI }).negozi.find(
      (p) => p.catena.id === 'vicino',
    )!;
    const spesa = spesaDaPiano(piano, OGGI, 's1')!;
    assert.equal(spesa.righe.length, 1); // il caffè qui è stimato: non si registra
    assert.equal(spesa.totale, 1.58);
    assert.equal(spesa.risparmio, 1);
    assert.equal(spesa.righe[0].fonteRiferimento, 'prezzo_barrato');
    assert.ok(eSpesaValida(spesa));
  });

  it('nessuna spesa se nel negozio non c\'era niente in offerta', () => {
    const piano = confrontaLista(dati, lista, { oggi: OGGI }).negozi.find(
      (p) => p.catena.id === 'medio',
    )!;
    assert.equal(spesaDaPiano(piano, OGGI, 's2'), undefined);
  });

  it('somma solo le spese del mese richiesto', () => {
    const spesa = (id: string, quando: Date, r: number): SpesaRegistrata => ({
      id,
      registrataIl: quando.toISOString(),
      negozioId: 'n',
      catenaId: 'c',
      righe: [],
      totale: 10,
      risparmio: r,
    });
    const spese = [
      spesa('a', new Date(2026, 11, 1, 9), 2.5),
      spesa('b', new Date(2026, 11, 18, 18), 3.1),
      spesa('c', new Date(2026, 10, 30, 23), 9),
    ];
    const r = riepilogoMese(spese, OGGI);
    assert.equal(r.risparmio, 5.6);
    assert.equal(r.spese, 2);
    assert.equal(r.totale, 20);
    assert.equal(r.mese.getDate(), 1);
  });

  it('rifiuta dati salvati malformati', () => {
    assert.equal(eSpesaValida(null), false);
    assert.equal(eSpesaValida({ id: 'x' }), false);
    assert.equal(
      eSpesaValida({ id: 'x', registrataIl: 'ieri', negozioId: 'n', catenaId: 'c', righe: [], totale: 1, risparmio: 1 }),
      false,
    );
  });

  it('riconosce la stessa spesa registrata due volte nello stesso giorno', () => {
    const piano = confrontaLista(dati, lista, { oggi: OGGI }).negozi.find((p) => p.catena.id === 'vicino')!;
    const prima = spesaDaPiano(piano, new Date(2026, 11, 19, 9), 's1')!;
    const dopo = spesaDaPiano(piano, new Date(2026, 11, 19, 18), 's2')!;
    const domani = spesaDaPiano(piano, new Date(2026, 11, 20, 9), 's3')!;
    assert.equal(trovaUguale([prima], dopo)?.id, 's1');
    assert.equal(trovaUguale([prima], domani), undefined);
  });

  it('manda al server solo spese vere, recenti e non già rifiutate', () => {
    const adesso = new Date(2026, 11, 19, 12);
    const base: SpesaRegistrata = {
      id: 'x',
      registrataIl: new Date(2026, 11, 18).toISOString(),
      negozioId: '5',
      catenaId: 'crai',
      righe: [
        { offertaId: '1', prodottoId: '1', confezioni: 1, prezzo: 1, riferimento: null, fonteRiferimento: null, risparmio: 0 },
      ],
      totale: 1,
      risparmio: 0,
    };
    const spese: SpesaRegistrata[] = [
      { ...base, id: 'si' },
      { ...base, id: 'fatta', idServer: 3 },
      { ...base, id: 'rifiutata', rifiutata: true },
      { ...base, id: 'vecchia', registrataIl: new Date(2026, 11, 10).toISOString() },
      { ...base, id: 'demo', negozioId: 'n-md' },
    ];
    assert.deepEqual(daInviare(spese, adesso).map((s) => s.id), ['si']);
  });

  it('ritenta gli errori di rete, non quelli sui dati', () => {
    assert.equal(erroreDefinitivo('22023'), true);
    assert.equal(erroreDefinitivo('P0002'), true);
    assert.equal(erroreDefinitivo('P0001'), false);
    assert.equal(erroreDefinitivo(undefined), false);
  });
});
