/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { VoceLista } from '@/data/types';
import { aggiungiVoce, cambiaConfezioni, conNomi, leggiVoci, nomeVoce } from '@/lib/voci';

import { catalogo } from './fixture';

const PENNE: VoceLista = { id: 'a', tipo: 'prodotto', prodottoId: 'penne', confezioni: 1 };

describe('lista', () => {
  it('un doppio tocco non aggiunge due volte lo stesso prodotto', () => {
    const una = aggiungiVoce([], { tipo: 'prodotto', prodottoId: 'penne' }, 'a');
    assert.equal(aggiungiVoce(una, { tipo: 'prodotto', prodottoId: 'penne' }, 'b'), una);
    // stesso id ma gruppo: è un'altra voce
    assert.equal(aggiungiVoce(una, { tipo: 'gruppo', gruppoId: 'penne' }, 'b').length, 2);
  });

  it('confezioni sempre tra 1 e 20', () => {
    assert.equal(cambiaConfezioni([PENNE], 'a', -5)[0].confezioni, 1);
    assert.equal(cambiaConfezioni([PENNE], 'a', 50)[0].confezioni, 20);
  });

  it('ricorda il nome anche quando il prodotto non è più nel catalogo', () => {
    const pieno = catalogo([]);
    const conNome = conNomi([PENNE], pieno);
    const dopo = conNomi(conNome, { ...pieno, prodotti: [], gruppi: [] });
    assert.equal(nomeVoce(dopo[0]), 'B Penne');
    assert.equal(dopo[0].dettaglio, '1 kg');
  });

  it('dalla memoria del telefono tiene solo le voci valide, senza doppioni', () => {
    const lette = leggiVoci([
      PENNE,
      { ...PENNE, id: 'b' },
      { id: 'c', tipo: 'gruppo', gruppoId: 'pasta', confezioni: 'molte' },
      { id: 'd', tipo: 'prodotto' },
      { tipo: 'prodotto', prodottoId: 'latte' },
      null,
      'x',
    ]);
    assert.deepEqual(lette.map((v) => [v.id, v.confezioni]), [['a', 1], ['c', 1]]);
    assert.deepEqual(leggiVoci({}), []);
  });
});
