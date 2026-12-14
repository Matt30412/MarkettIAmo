import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, use, useEffect, useState } from 'react';

import { Colors, type Palette } from '@/constants/theme';

export type SchemaColore = 'light' | 'dark';

const CHIAVE_TEMA = 'supermarkettiamo:tema:v1';

type StatoTema = {
  schema: SchemaColore;
  colori: Palette;
  cambiaTema: () => void;
};

const TemaContext = createContext<StatoTema>({
  schema: 'light',
  colori: Colors.light,
  cambiaTema: () => {},
});

/**
 * Gestisce il tema chiaro/scuro dell'app con default chiaro caldo
 * così l'app mantiene un'identità fresca e luminosa su ogni dispositivo/browser.
 */
export function TemaProvider({ children }: { children: ReactNode }) {
  const [schema, setSchema] = useState<SchemaColore>('light');

  useEffect(() => {
    let attivo = true;
    AsyncStorage.getItem(CHIAVE_TEMA)
      .then((salvato) => {
        if (attivo && (salvato === 'light' || salvato === 'dark')) {
          setSchema(salvato);
        }
      })
      .catch(() => {});
    return () => {
      attivo = false;
    };
  }, []);

  const cambiaTema = () => {
    setSchema((attuale) => {
      const prossimo: SchemaColore = attuale === 'light' ? 'dark' : 'light';
      AsyncStorage.setItem(CHIAVE_TEMA, prossimo).catch(() => {});
      return prossimo;
    });
  };

  return (
    <TemaContext value={{ schema, colori: Colors[schema], cambiaTema }}>
      {children}
    </TemaContext>
  );
}

export function useTema(): StatoTema {
  return use(TemaContext);
}
