/** Stato della lista dei prodotti abituali dell'utente, salvata sul telefono. */
import { createContext, type ReactNode, use, useCallback, useMemo } from 'react';

import { LISTA_ESEMPIO } from '@/data/mock';
import type { VoceLista } from '@/data/types';
import { useStatoSalvato } from '@/hooks/use-stato-salvato';
import { aggiungiVoce, cambiaConfezioni, conNomi, leggiVoci, type NuovaVoce } from '@/lib/voci';
import { useCatalogo } from '@/state/catalogo';

const CHIAVE_VOCI = 'supermarkettiamo:lista_voci:v1';
const LISTA_VUOTA: VoceLista[] = [];

type StatoLista = {
  voci: VoceLista[];
  aggiungi: (voce: NuovaVoce) => void;
  rimuovi: (id: string) => void;
  cambiaConfezioni: (id: string, delta: number) => void;
  /** La voce della lista per questo prodotto o gruppo, se c'è. */
  trova: (filtro: { prodottoId?: string; gruppoId?: string }) => VoceLista | undefined;
  /** Riempie la lista vuota con la spesa di esempio (solo con i dati demo, dove i prodotti esistono). */
  caricaEsempio: () => void;
  pronta: boolean;
};

const ListaContext = createContext<StatoLista | null>(null);

let contatore = 0;
const nuovoId = () => `v_${Date.now().toString(36)}_${(++contatore).toString(36)}`;

export function ListaProvider({ children }: { children: ReactNode }) {
  const { dati } = useCatalogo();
  const [salvate, setVoci, pronta] = useStatoSalvato(CHIAVE_VOCI, LISTA_VUOTA, leggiVoci);
  const voci = useMemo(() => conNomi(salvate, dati), [salvate, dati]);

  // Ogni modifica passa da `conNomi`, così il nome resta salvato anche quando l'offerta scade.
  const modifica = useCallback(
    (come: (voci: VoceLista[]) => VoceLista[]) => setVoci((attuali) => conNomi(come(attuali), dati)),
    [dati, setVoci],
  );

  const valore = useMemo<StatoLista>(
    () => ({
      voci,
      pronta,
      aggiungi: (nuova) => modifica((v) => aggiungiVoce(v, nuova, nuovoId())),
      rimuovi: (id) => modifica((v) => v.filter((x) => x.id !== id)),
      cambiaConfezioni: (id, delta) => modifica((v) => cambiaConfezioni(v, id, delta)),
      trova: ({ prodottoId, gruppoId }) =>
        voci.find((v) => (v.tipo === 'prodotto' ? v.prodottoId === prodottoId : v.gruppoId === gruppoId)),
      caricaEsempio: () => modifica((v) => (v.length > 0 ? v : LISTA_ESEMPIO)),
    }),
    [voci, pronta, modifica],
  );

  return <ListaContext value={valore}>{children}</ListaContext>;
}

export function useLista(): StatoLista {
  const stato = use(ListaContext);
  if (!stato) throw new Error('useLista va usato dentro <ListaProvider>');
  return stato;
}
