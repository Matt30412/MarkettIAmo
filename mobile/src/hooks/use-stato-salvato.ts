import AsyncStorage from '@react-native-async-storage/async-storage';
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react';

/**
 * Come `useState`, ma il valore resta sul telefono. `leggi` trasforma (e controlla) il JSON salvato.
 *
 * Se la memoria non risponde si parte dal valore iniziale ma NON si scrive: altrimenti un errore
 * di lettura passeggero cancellerebbe la lista o le spese dell'utente.
 */
export function useStatoSalvato<T>(
  chiave: string,
  iniziale: T,
  leggi: (json: unknown) => T,
): [valore: T, imposta: Dispatch<SetStateAction<T>>, pronto: boolean] {
  const [valore, imposta] = useState(iniziale);
  const [stato, setStato] = useState<'lettura' | 'pronto' | 'illeggibile'>('lettura');
  const leggiRef = useRef(leggi);
  const ultimoJson = useRef<string | null>(null);

  useEffect(() => {
    let attivo = true;
    AsyncStorage.getItem(chiave).then(
      (raw) => {
        if (!attivo) return;
        ultimoJson.current = raw;
        if (raw !== null) {
          try {
            imposta(leggiRef.current(JSON.parse(raw)));
          } catch {
            // JSON rovinato: non c'è niente da salvare, si riparte dal valore iniziale.
          }
        }
        setStato('pronto');
      },
      () => {
        if (attivo) setStato('illeggibile');
      },
    );
    return () => {
      attivo = false;
    };
  }, [chiave]);

  useEffect(() => {
    if (stato !== 'pronto') return;
    const json = JSON.stringify(valore);
    if (json === ultimoJson.current || (ultimoJson.current === null && valore === iniziale)) return;
    ultimoJson.current = json;
    AsyncStorage.setItem(chiave, json).catch(() => {});
  }, [chiave, iniziale, stato, valore]);

  return [valore, imposta, stato !== 'lettura'];
}
