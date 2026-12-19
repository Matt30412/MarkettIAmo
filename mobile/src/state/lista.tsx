/**
 * Stato della lista dei prodotti abituali e delle preferenze dell'utente,
 * persistito localmente tramite AsyncStorage.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, use, useEffect, useState } from 'react';

import { LISTA_ESEMPIO } from '@/data/mock';
import type { VoceLista } from '@/data/types';

const CHIAVE_VOCI = 'supermarkettiamo:lista_voci:v1';
const CHIAVE_CARTA = 'supermarkettiamo:lista_con_carta:v1';

type NuovaVoce =
  | { tipo: 'prodotto'; prodottoId: string; confezioni?: number }
  | { tipo: 'gruppo'; gruppoId: string; confezioni?: number };

type StatoLista = {
  voci: VoceLista[];
  aggiungi: (voce: NuovaVoce) => void;
  rimuovi: (id: string) => void;
  cambiaConfezioni: (id: string, delta: number) => void;
  /** La voce della lista per questo prodotto o gruppo, se c'è. */
  trova: (filtro: { prodottoId?: string; gruppoId?: string }) => VoceLista | undefined;
  /** Conta le offerte "solo con carta" nel confronto. */
  conCarta: boolean;
  setConCarta: (valore: boolean) => void;
  /** Riempie la lista vuota con la spesa di esempio (solo con i dati demo, dove i prodotti esistono). */
  caricaEsempio: () => void;
  pronta: boolean;
};

const ListaContext = createContext<StatoLista | null>(null);

let contatore = 100;

export function ListaProvider({ children }: { children: ReactNode }) {
  const [voci, setVoci] = useState<VoceLista[]>([]);
  const [conCarta, setConCartaState] = useState(false);
  const [pronta, setPronta] = useState(false);

  useEffect(() => {
    let attiva = true;
    (async () => {
      try {
        const [rawVoci, rawCarta] = await Promise.all([
          AsyncStorage.getItem(CHIAVE_VOCI),
          AsyncStorage.getItem(CHIAVE_CARTA),
        ]);
        if (!attiva) return;
        if (rawVoci) {
          const parsed = JSON.parse(rawVoci);
          if (Array.isArray(parsed)) {
            setVoci(parsed as VoceLista[]);
          }
        }
        if (rawCarta !== null) {
          setConCartaState(rawCarta === 'true');
        }
      } catch {
        // Ignoriamo errori di lettura storage e usiamo lo stato iniziale.
      } finally {
        if (attiva) setPronta(true);
      }
    })();
    return () => {
      attiva = false;
    };
  }, []);

  useEffect(() => {
    if (!pronta) return;
    AsyncStorage.setItem(CHIAVE_VOCI, JSON.stringify(voci)).catch(() => {});
  }, [voci, pronta]);

  useEffect(() => {
    if (!pronta) return;
    AsyncStorage.setItem(CHIAVE_CARTA, String(conCarta)).catch(() => {});
  }, [conCarta, pronta]);

  const setConCarta = (valore: boolean) => {
    setConCartaState(valore);
  };

  const trova: StatoLista['trova'] = ({ prodottoId, gruppoId }) =>
    voci.find((v) =>
      v.tipo === 'prodotto' ? v.prodottoId === prodottoId : v.gruppoId === gruppoId,
    );

  const aggiungi: StatoLista['aggiungi'] = (nuova) => {
    const esistente =
      nuova.tipo === 'prodotto' ? trova({ prodottoId: nuova.prodottoId }) : trova({ gruppoId: nuova.gruppoId });
    if (esistente) return;
    const id = `v_${Date.now()}_${++contatore}`;
    const confezioni = nuova.confezioni ?? 1;
    const voce: VoceLista =
      nuova.tipo === 'prodotto'
        ? { id, tipo: 'prodotto', prodottoId: nuova.prodottoId, confezioni }
        : { id, tipo: 'gruppo', gruppoId: nuova.gruppoId, confezioni };
    setVoci((attuali) => [...attuali, voce]);
  };

  const rimuovi = (id: string) => setVoci((attuali) => attuali.filter((v) => v.id !== id));

  const cambiaConfezioni = (id: string, delta: number) =>
    setVoci((attuali) =>
      attuali.map((v) => (v.id === id ? { ...v, confezioni: Math.max(1, Math.min(20, v.confezioni + delta)) } : v)),
    );

  const caricaEsempio = () => setVoci((attuali) => (attuali.length > 0 ? attuali : LISTA_ESEMPIO));

  return (
    <ListaContext
      value={{ voci, aggiungi, rimuovi, cambiaConfezioni, trova, conCarta, setConCarta, caricaEsempio, pronta }}>
      {children}
    </ListaContext>
  );
}

export function useLista(): StatoLista {
  const stato = use(ListaContext);
  if (!stato) throw new Error('useLista va usato dentro <ListaProvider>');
  return stato;
}
