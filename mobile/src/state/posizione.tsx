/**
 * Dove fa la spesa l'utente: vicino a un punto (GPS, indirizzo o comune) entro un raggio, oppure
 * lungo un tragitto (es. lavoro → casa). Più le preferenze di viaggio: fermate massime e costo al km.
 *
 * Tutto resta sul telefono (AsyncStorage). Al server mandiamo solo l'area da scaricare (cerchio o
 * tragitto) con le coordinate arrotondate a ~100 m, che il server non salva.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { distanzaKm } from '@/lib/catalogo';
import {
  type Area,
  COMUNI,
  comunePiuVicino,
  DEVIAZIONE_PREDEFINITA_KM,
  PUNTO_PREDEFINITO,
  type Punto,
  RAGGIO_PREDEFINITO_KM,
} from '@/lib/posizione';

const CHIAVE = 'supermarkettiamo:posizione:v1';

export type Luogo = 'casa' | 'lavoro';

/** Euro per km stradale: carburante + usura, a scelta dell'utente. */
export const COSTI_KM = [
  { valore: 0.15, etichetta: 'Basso', descrizione: 'Utilitaria, GPL o ibrida' },
  { valore: 0.25, etichetta: 'Medio', descrizione: 'Auto a benzina o diesel' },
  { valore: 0.35, etichetta: 'Alto', descrizione: 'SUV o auto grande' },
] as const;

type Preferenze = {
  modalita: Area['tipo'];
  centro: Punto;
  raggioKm: number;
  partenza: Punto;
  arrivo: Punto;
  deviazioneMaxKm: number;
  luoghi: Partial<Record<Luogo, Punto>>;
  fermateMax: 1 | 2;
  costoKm: number;
};

const PREDEFINITE: Preferenze = {
  modalita: 'vicino',
  centro: PUNTO_PREDEFINITO,
  raggioKm: RAGGIO_PREDEFINITO_KM,
  partenza: COMUNI.find((c) => c.nome === 'Napoli, Fuorigrotta') ?? PUNTO_PREDEFINITO,
  arrivo: PUNTO_PREDEFINITO,
  deviazioneMaxKm: DEVIAZIONE_PREDEFINITA_KM,
  luoghi: {},
  fermateMax: 2,
  costoKm: 0.25,
};

export type EsitoGps = { ok: true; punto: Punto } | { ok: false; motivo: string };

type StatoPosizione = Preferenze & {
  area: Area;
  pronta: boolean;
  /** true se l'utente non ha ancora scelto dove fare la spesa (mostriamo l'invito). */
  daScegliere: boolean;
  imposta: (modifica: Partial<Preferenze>) => void;
  salvaLuogo: (luogo: Luogo, punto: Punto) => void;
  /** Chiede il permesso (se serve) e legge la posizione attuale. Non cambia le preferenze. */
  leggiGps: () => Promise<EsitoGps>;
  /** Cerca un indirizzo; sul web, o se il geocoder non risponde, cerca tra i comuni dell'elenco. */
  cercaIndirizzo: (testo: string) => Promise<Punto[]>;
};

const PosizioneContext = createContext<StatoPosizione | null>(null);

export function PosizioneProvider({ children }: { children: ReactNode }) {
  const [pref, setPref] = useState<Preferenze>(PREDEFINITE);
  const [pronta, setPronta] = useState(false);
  const [salvate, setSalvate] = useState(false);

  useEffect(() => {
    let attivo = true;
    (async () => {
      const lette = await leggiPreferenze();
      if (!attivo) return;
      if (lette) {
        setPref({ ...PREDEFINITE, ...lette });
        setSalvate(true);
      }
      setPronta(true);
      // Chi ha scelto "vicino a me" ritrova la posizione aggiornata, senza ripetere la domanda.
      if (lette?.modalita === 'vicino' && lette.centro?.fonte === 'gps') {
        const esito = await leggiGps({ chiediPermesso: false });
        if (attivo && esito.ok) setPref((p) => ({ ...p, centro: esito.punto }));
      }
    })();
    return () => {
      attivo = false;
    };
  }, []);

  // Chi usa "vicino a me" col GPS: quando riapre l'app, aggiorniamo la posizione se si è spostato
  // di almeno 300 m (meno di così non cambia nulla e si evitano download inutili).
  const usaGps = pronta && pref.modalita === 'vicino' && pref.centro.fonte === 'gps';
  useEffect(() => {
    if (!usaGps) return;
    const sub = AppState.addEventListener('change', async (stato) => {
      if (stato !== 'active') return;
      const esito = await leggiGps({ chiediPermesso: false });
      if (!esito.ok) return;
      setPref((p) => {
        if (p.modalita !== 'vicino' || p.centro.fonte !== 'gps') return p;
        if (distanzaKm(p.centro, esito.punto) < 0.3) return p;
        const nuove = { ...p, centro: esito.punto };
        AsyncStorage.setItem(CHIAVE, JSON.stringify(nuove)).catch(() => {});
        return nuove;
      });
    });
    return () => sub.remove();
  }, [usaGps]);

  const imposta = useCallback((modifica: Partial<Preferenze>) => {
    setSalvate(true);
    setPref((p) => {
      const nuove = { ...p, ...modifica };
      AsyncStorage.setItem(CHIAVE, JSON.stringify(nuove)).catch(() => {});
      return nuove;
    });
  }, []);

  const salvaLuogo = useCallback(
    (luogo: Luogo, punto: Punto) => {
      setPref((p) => {
        const nuove = { ...p, luoghi: { ...p.luoghi, [luogo]: punto } };
        AsyncStorage.setItem(CHIAVE, JSON.stringify(nuove)).catch(() => {});
        return nuove;
      });
    },
    [],
  );

  const area = useMemo<Area>(
    () =>
      pref.modalita === 'vicino'
        ? { tipo: 'vicino', centro: pref.centro, raggioKm: pref.raggioKm }
        : { tipo: 'tragitto', partenza: pref.partenza, arrivo: pref.arrivo, deviazioneMaxKm: pref.deviazioneMaxKm },
    [pref.modalita, pref.centro, pref.raggioKm, pref.partenza, pref.arrivo, pref.deviazioneMaxKm],
  );

  const valore = useMemo<StatoPosizione>(
    () => ({
      ...pref,
      area,
      pronta,
      daScegliere: pronta && !salvate,
      imposta,
      salvaLuogo,
      leggiGps: () => leggiGps({ chiediPermesso: true }),
      cercaIndirizzo,
    }),
    [pref, area, pronta, salvate, imposta, salvaLuogo],
  );

  return <PosizioneContext value={valore}>{children}</PosizioneContext>;
}

export function usePosizione(): StatoPosizione {
  const stato = use(PosizioneContext);
  if (!stato) throw new Error('usePosizione va usato dentro <PosizioneProvider>');
  return stato;
}

/* ---------- GPS e indirizzi ---------- */

async function leggiGps({ chiediPermesso }: { chiediPermesso: boolean }): Promise<EsitoGps> {
  try {
    const permesso = chiediPermesso
      ? await Location.requestForegroundPermissionsAsync()
      : await Location.getForegroundPermissionsAsync();
    if (!permesso.granted) {
      return {
        ok: false,
        motivo: permesso.canAskAgain
          ? 'Serve il permesso di posizione per trovare i supermercati vicino a te.'
          : 'Il permesso di posizione è disattivato. Puoi attivarlo dalle impostazioni del telefono, oppure scrivere un indirizzo.',
      };
    }
    if (Platform.OS !== 'web' && !(await Location.hasServicesEnabledAsync())) {
      return { ok: false, motivo: 'Il GPS del telefono è spento. Attivalo, oppure scrivi un indirizzo.' };
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const { latitude: lat, longitude: lng } = pos.coords;
    return { ok: true, punto: { nome: await nomeDelPunto(lat, lng), lat, lng, fonte: 'gps' } };
  } catch {
    return { ok: false, motivo: 'Non riesco a leggere la posizione. Riprova, oppure scrivi un indirizzo.' };
  }
}

/** "Via Roma, Pozzuoli" dal geocoder del telefono; se non risponde, il comune più vicino. */
async function nomeDelPunto(lat: number, lng: number): Promise<string> {
  if (Platform.OS !== 'web') {
    try {
      const [indirizzo] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
      const parti = [indirizzo?.street, indirizzo?.city ?? indirizzo?.district].filter(Boolean);
      if (parti.length > 0) return parti.join(', ');
    } catch {
      // Geocoder non disponibile: usiamo l'elenco dei comuni.
    }
  }
  return `Vicino a ${comunePiuVicino({ lat, lng }).nome}`;
}

async function cercaIndirizzo(testo: string): Promise<Punto[]> {
  const q = testo.trim();
  if (q.length < 3) return [];
  const dallElenco = comuniCheCorrispondono(q);
  if (Platform.OS === 'web') return dallElenco;
  try {
    // Su Android il geocoder richiede il permesso di posizione; se manca, restano i comuni.
    if (Platform.OS === 'android') {
      const permesso = await Location.requestForegroundPermissionsAsync();
      if (!permesso.granted) return dallElenco;
    }
    const risultati = await Location.geocodeAsync(/campania|napoli|\bna\b/i.test(q) ? q : `${q}, Campania`);
    const trovati: Punto[] = risultati.slice(0, 3).map((r, i) => ({
      nome: i === 0 ? capitalizza(q) : `${capitalizza(q)} (${i + 1})`,
      lat: r.latitude,
      lng: r.longitude,
      fonte: 'indirizzo',
    }));
    return [...trovati, ...dallElenco].slice(0, 6);
  } catch {
    return dallElenco;
  }
}

function comuniCheCorrispondono(q: string): Punto[] {
  const n = normalizza(q);
  return COMUNI.filter((c) => normalizza(c.nome).includes(n));
}

function normalizza(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function capitalizza(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

async function leggiPreferenze(): Promise<Partial<Preferenze> | null> {
  try {
    const raw = await AsyncStorage.getItem(CHIAVE);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Preferenze>;
    return p && typeof p === 'object' ? p : null;
  } catch {
    return null;
  }
}
