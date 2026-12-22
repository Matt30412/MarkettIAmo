/**
 * Operazioni pure sulla lista dei prodotti abituali. Ogni voce ricorda come si chiama (`nome` e
 * `dettaglio`): quando il prodotto non è più in offerta sparisce dal catalogo, ma la lista deve
 * continuare a mostrare "Barilla Spaghetti", non il suo codice.
 */
import type { DatiCatalogo, VoceLista } from '@/data/types';
import { gruppo, nomeProdotto, prodotto } from '@/lib/catalogo';

export const MAX_CONFEZIONI = 20;

export type NuovaVoce =
  | { tipo: 'prodotto'; prodottoId: string; confezioni?: number }
  | { tipo: 'gruppo'; gruppoId: string; confezioni?: number };

/** Cosa identifica una voce: la lista non ne contiene due con la stessa chiave. */
export function chiaveVoce(v: NuovaVoce): string {
  return v.tipo === 'prodotto' ? `p:${v.prodottoId}` : `g:${v.gruppoId}`;
}

export function aggiungiVoce(voci: VoceLista[], nuova: NuovaVoce, id: string): VoceLista[] {
  const chiave = chiaveVoce(nuova);
  if (voci.some((v) => chiaveVoce(v) === chiave)) return voci;
  return [...voci, { ...nuova, id, confezioni: limita(nuova.confezioni ?? 1) }];
}

export function cambiaConfezioni(voci: VoceLista[], id: string, delta: number): VoceLista[] {
  return voci.map((v) => (v.id === id ? { ...v, confezioni: limita(v.confezioni + delta) } : v));
}

/** Aggiorna nome e dettaglio delle voci presenti nel catalogo; le altre tengono quelli che avevano. */
export function conNomi(voci: VoceLista[], dati: DatiCatalogo): VoceLista[] {
  return voci.map((v) => {
    if (v.tipo === 'prodotto') {
      const p = prodotto(dati, v.prodottoId);
      return p ? { ...v, nome: nomeProdotto(p), dettaglio: p.formato } : v;
    }
    const g = gruppo(dati, v.gruppoId);
    return g
      ? { ...v, nome: g.nome, dettaglio: `Qualsiasi marca · al ${g.unita === 'pz' ? 'pezzo' : g.unita}` }
      : v;
  });
}

/** Nome da mostrare, anche per le voci salvate da versioni vecchie che non lo avevano. */
export function nomeVoce(v: VoceLista): string {
  return v.nome ?? (v.tipo === 'prodotto' ? 'Prodotto non in offerta' : 'Categoria non in offerta');
}

/** Le voci lette dalla memoria del telefono: si tengono solo quelle ben formate, senza doppioni. */
export function leggiVoci(x: unknown): VoceLista[] {
  if (!Array.isArray(x)) return [];
  const viste = new Set<string>();
  return x.flatMap((grezza): VoceLista[] => {
    if (typeof grezza !== 'object' || grezza === null) return [];
    const v = grezza as Record<string, unknown>;
    const comune = {
      id: typeof v.id === 'string' ? v.id : '',
      confezioni: limita(Number(v.confezioni)),
      ...(typeof v.nome === 'string' ? { nome: v.nome } : {}),
      ...(typeof v.dettaglio === 'string' ? { dettaglio: v.dettaglio } : {}),
    };
    const voce: VoceLista | null =
      v.tipo === 'prodotto' && typeof v.prodottoId === 'string'
        ? { ...comune, tipo: 'prodotto', prodottoId: v.prodottoId }
        : v.tipo === 'gruppo' && typeof v.gruppoId === 'string'
          ? { ...comune, tipo: 'gruppo', gruppoId: v.gruppoId }
          : null;
    if (!voce || !voce.id || viste.has(chiaveVoce(voce)) || viste.has(voce.id)) return [];
    viste.add(chiaveVoce(voce)).add(voce.id);
    return [voce];
  });
}

function limita(confezioni: number): number {
  return Number.isFinite(confezioni) ? Math.max(1, Math.min(MAX_CONFEZIONI, Math.round(confezioni))) : 1;
}
