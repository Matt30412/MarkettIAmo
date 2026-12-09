/**
 * Stato della lista dei prodotti abituali e delle preferenze dell'utente.
 * Nella bozza vive solo in memoria: si azzera quando l'app viene chiusa.
 * Più avanti andrà salvato sul telefono e, con il login, su Supabase.
 */
import { createContext, type ReactNode, use, useState } from 'react';

import { LISTA_INIZIALE } from '@/data/mock';
import type { VoceLista } from '@/data/types';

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
  /** Conta le offerte "solo con carta" nel confronto (anteprima della v0.3). */
  conCarta: boolean;
  setConCarta: (valore: boolean) => void;
};

const ListaContext = createContext<StatoLista | null>(null);

let contatore = 100;

export function ListaProvider({ children }: { children: ReactNode }) {
  const [voci, setVoci] = useState<VoceLista[]>(LISTA_INIZIALE);
  const [conCarta, setConCarta] = useState(false);

  const trova: StatoLista['trova'] = ({ prodottoId, gruppoId }) =>
    voci.find((v) =>
      v.tipo === 'prodotto' ? v.prodottoId === prodottoId : v.gruppoId === gruppoId,
    );

  const aggiungi: StatoLista['aggiungi'] = (nuova) => {
    const esistente =
      nuova.tipo === 'prodotto' ? trova({ prodottoId: nuova.prodottoId }) : trova({ gruppoId: nuova.gruppoId });
    if (esistente) return;
    const id = `v${++contatore}`;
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

  return (
    <ListaContext value={{ voci, aggiungi, rimuovi, cambiaConfezioni, trova, conCarta, setConCarta }}>
      {children}
    </ListaContext>
  );
}

export function useLista(): StatoLista {
  const stato = use(ListaContext);
  if (!stato) throw new Error('useLista va usato dentro <ListaProvider>');
  return stato;
}
