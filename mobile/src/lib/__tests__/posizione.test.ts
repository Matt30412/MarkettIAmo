/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { VoceLista } from '@/data/types';
import { confrontaLista } from '@/lib/confronto';
import {
  type Area,
  cerchioCopre,
  datiPerArea,
  deviazioneKm,
  type Punto,
  tragittoTroppoLungo,
  urlPercorso,
  zonaCopre,
  zonaDaScaricare,
  zonaRichiesta,
} from '@/lib/posizione';
import { distanzaKm } from '@/lib/catalogo';

import { catalogo, OGGI, offerta } from './fixture';

const casa: Punto = { nome: 'Casa', lat: 40.8, lng: 14.05, fonte: 'comune' };
/** Lavoro a nord di casa: tutti i negozi del fixture stanno sulla strada del ritorno. */
const lavoro: Punto = { nome: 'Lavoro', lat: 40.85, lng: 14.05, fonte: 'indirizzo' };

const lista: VoceLista[] = [
  { id: 'v-pasta', tipo: 'prodotto', prodottoId: 'spaghetti', confezioni: 2 },
  { id: 'v-caffe', tipo: 'prodotto', prodottoId: 'caffe', confezioni: 1 },
];

function offerteDiProva() {
  return [
    offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 1, prezzoPrima: 1.4 }),
    offerta({ catenaId: 'vicino', prodottoId: 'caffe', prezzo: 3.2, prezzoPrima: 3.6 }),
    offerta({ catenaId: 'lontano', prodottoId: 'spaghetti', prezzo: 0.8, prezzoPrima: 1.4 }),
    offerta({ catenaId: 'lontano', prodottoId: 'caffe', prezzo: 2.6, prezzoPrima: 3.6 }),
  ];
}

describe('area di ricerca', () => {
  it('nel raggio tiene solo i negozi entro la distanza e le loro catene', () => {
    const area: Area = { tipo: 'vicino', centro: casa, raggioKm: 4 };
    const dati = datiPerArea(catalogo(offerteDiProva()), area);
    assert.deepEqual(dati.negozi.map((n) => n.id).sort(), ['n-medio', 'n-vicino', 'n-vicino-2']);
    assert.ok(!dati.catene.some((c) => c.id === 'lontano'));
    // le offerte del negozio fuori raggio spariscono
    assert.ok(!dati.offerte.some((o) => o.catenaId === 'lontano'));
    assert.equal(dati.arrivo, undefined);
  });

  it('la distanza è ricalcolata dal punto scelto, non da quella del server', () => {
    const base = catalogo([]);
    base.negozi[0] = { ...base.negozi[0], distanzaKm: 99 };
    const dati = datiPerArea(base, { tipo: 'vicino', centro: casa, raggioKm: 10 });
    const vicino = dati.negozi.find((n) => n.id === 'n-vicino')!;
    assert.ok(vicino.distanzaKm! < 1);
  });

  it('sul tragitto tiene i negozi entro la deviazione massima', () => {
    const base = catalogo([]);
    base.negozi.push({ id: 'n-fuori', catenaId: 'medio', zona: 'D', lat: 40.825, lng: 14.12 });
    const dati = datiPerArea(base, { tipo: 'tragitto', partenza: lavoro, arrivo: casa, deviazioneMaxKm: 3 });
    assert.ok(!dati.negozi.some((n) => n.id === 'n-fuori'));
    assert.ok(dati.negozi.some((n) => n.id === 'n-lontano'));
    assert.equal(dati.arrivo?.nome, 'Casa');
    assert.equal(dati.posizione.nome, 'Lavoro');
  });

  it('deviazione zero per un negozio sulla strada', () => {
    assert.equal(Math.round(deviazioneKm(lavoro, casa, { lat: 40.82, lng: 14.05 }) * 1000), 0);
    assert.ok(deviazioneKm(lavoro, casa, { lat: 40.82, lng: 14.08 }) > 1);
  });

  it('al server chiede il tragitto vero, arrotondato a ~100 m, con un po\' di margine', () => {
    const area: Area = { tipo: 'tragitto', partenza: { ...lavoro, lat: 40.85037 }, arrivo: casa, deviazioneMaxKm: 3 };
    const z = zonaDaScaricare(zonaRichiesta(area));
    assert.equal(z.tipo, 'tragitto');
    if (z.tipo !== 'tragitto') return;
    assert.deepEqual(z.partenza, { lat: 40.85, lng: 14.05 });
    assert.equal(z.deviazioneKm, 5);
    // La zona scaricata copre la richiesta e piccoli spostamenti, non un altro tragitto.
    assert.ok(zonaCopre(z, zonaRichiesta(area)));
    assert.ok(zonaCopre(z, zonaRichiesta({ ...area, partenza: { ...lavoro, lat: 40.852 } })));
    assert.ok(!zonaCopre(z, zonaRichiesta({ ...area, partenza: { ...lavoro, lat: 40.9 } })));
    assert.ok(!zonaCopre(z, zonaRichiesta({ tipo: 'vicino', centro: casa, raggioKm: 10 })));
  });

  it('un cerchio grande già scaricato copre anche un tragitto corto al suo interno', () => {
    const cerchio = zonaDaScaricare(zonaRichiesta({ tipo: 'vicino', centro: casa, raggioKm: 20 }));
    const tragitto = zonaRichiesta({ tipo: 'tragitto', partenza: lavoro, arrivo: casa, deviazioneMaxKm: 3 });
    assert.ok(zonaCopre(cerchio, tragitto));
    assert.ok(cerchioCopre({ lat: 40.8, lng: 14.05, raggioKm: 20 }, { lat: 40.81, lng: 14.05, raggioKm: 5 }));
    assert.ok(!cerchioCopre({ lat: 40.8, lng: 14.05, raggioKm: 10 }, { lat: 40.85, lng: 14.05, raggioKm: 10 }));
  });

  it('avvisa se il tragitto supera i 100 km che il server accetta', () => {
    const roma: Punto = { nome: 'Roma', lat: 41.9028, lng: 12.4964, fonte: 'comune' };
    assert.ok(tragittoTroppoLungo({ tipo: 'tragitto', partenza: casa, arrivo: roma, deviazioneMaxKm: 3 }));
    assert.ok(!tragittoTroppoLungo({ tipo: 'tragitto', partenza: casa, arrivo: lavoro, deviazioneMaxKm: 3 }));
  });

  it('distanza geodetica WGS84 come PostGIS', () => {
    // Valori di riferimento calcolati con PostGIS: st_distance(geography) / 1000.
    assert.ok(Math.abs(distanzaKm({ lat: 40.7978, lng: 14.0497 }, { lat: 40.8268, lng: 14.1935 }) - 12.55302711929) < 0.001);
    assert.ok(Math.abs(distanzaKm({ lat: 40.8518, lng: 14.2681 }, { lat: 41.9028, lng: 12.4964 }) - 188.64757090139) < 0.001);
    assert.equal(distanzaKm(casa, casa), 0);
  });
});

describe('confronto sul tragitto', () => {
  it('un negozio sulla strada di casa non costa viaggio, mentre vicino a casa costa andata e ritorno', () => {
    const tutto = catalogo(offerteDiProva());
    const vicinoACasa = confrontaLista(
      datiPerArea(tutto, { tipo: 'vicino', centro: casa, raggioKm: 10 }),
      lista,
      { oggi: OGGI },
    );
    const sulTragitto = confrontaLista(
      datiPerArea(tutto, { tipo: 'tragitto', partenza: lavoro, arrivo: casa, deviazioneMaxKm: 3 }),
      lista,
      { oggi: OGGI },
    );
    const lontanoCasa = vicinoACasa.negozi.find((p) => p.catena.id === 'lontano')!;
    const lontanoTragitto = sulTragitto.negozi.find((p) => p.catena.id === 'lontano')!;
    assert.ok(lontanoCasa.costoViaggio > 2);
    assert.equal(lontanoTragitto.costoViaggio, 0);
    // vicino a casa vince il negozio sotto casa, tornando dal lavoro quello più economico
    assert.equal(vicinoACasa.migliore?.catena.id, 'vicino');
    assert.equal(sulTragitto.migliore?.catena.id, 'lontano');
  });

  it('con una sola fermata ammessa non propone mai la spesa divisa', () => {
    const dati = catalogo([
      offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 0.5, prezzoPrima: 1.4 }),
      offerta({ catenaId: 'vicino', prodottoId: 'caffe', prezzo: 4.6 }),
      offerta({ catenaId: 'medio', prodottoId: 'caffe', prezzo: 1, prezzoPrima: 3.6 }),
      offerta({ catenaId: 'medio', prodottoId: 'spaghetti', prezzo: 2 }),
    ]);
    const due = confrontaLista(dati, lista, { oggi: OGGI, costoKm: 0 });
    const una = confrontaLista(dati, lista, { oggi: OGGI, costoKm: 0, fermateMax: 1 });
    assert.ok(due.split);
    assert.equal(una.split, undefined);
  });

  it('nella spesa divisa sul tragitto la prima fermata è quella che si incontra prima', () => {
    const dati = datiPerArea(
      catalogo([
        offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 0.5, prezzoPrima: 1.4 }),
        offerta({ catenaId: 'vicino', prodottoId: 'caffe', prezzo: 4.6 }),
        offerta({ catenaId: 'lontano', prodottoId: 'caffe', prezzo: 1, prezzoPrima: 3.6 }),
        offerta({ catenaId: 'lontano', prodottoId: 'spaghetti', prezzo: 2 }),
      ]),
      { tipo: 'tragitto', partenza: lavoro, arrivo: casa, deviazioneMaxKm: 3 },
    );
    const r = confrontaLista(dati, lista, { oggi: OGGI });
    assert.ok(r.split);
    // da lavoro (nord) verso casa (sud) si incontra prima "lontano" (40.845), poi "vicino" (40.8045)
    assert.equal(r.split.tappe[0].catena.id, 'lontano');
    assert.equal(r.split.km, 0);
  });
});

describe('offerte con carta fedeltà', () => {
  it("non arrivano mai alle schermate: l'area le toglie dal catalogo", () => {
    const dati = datiPerArea(
      catalogo([
        offerta({ catenaId: 'vicino', prodottoId: 'spaghetti', prezzo: 0.5, soloConCarta: true }),
        offerta({ catenaId: 'vicino', prodottoId: 'caffe', prezzo: 2 }),
      ]),
      { tipo: 'vicino', centro: casa, raggioKm: 10 },
    );
    assert.equal(dati.offerte.length, 1);
    assert.ok(dati.offerte.every((o) => !o.soloConCarta));
  });
});

describe('link al percorso', () => {
  it('apre Google Maps da partenza ad arrivo con le fermate in ordine', () => {
    const url = urlPercorso(lavoro, [{ lat: 40.845, lng: 14.05 }, { lat: 40.8045, lng: 14.05 }], casa);
    assert.ok(url.startsWith('https://www.google.com/maps/dir/?api=1'));
    assert.ok(url.includes('origin=40.85%2C14.05'));
    assert.ok(url.includes('destination=40.8%2C14.05'));
    assert.ok(url.includes('waypoints=40.845%2C14.05%7C40.8045%2C14.05'));
    assert.ok(url.includes('travelmode=driving'));
  });
});
