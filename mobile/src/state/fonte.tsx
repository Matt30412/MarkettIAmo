import { createContext, type ReactNode, use, useState } from 'react';
import { Linking } from 'react-native';

import type { Offerta } from '@/data/types';
import { useCatalogo } from '@/state/catalogo';

type StatoFonte = {
  offertaSelezionata: Offerta | null;
  apriFonte: (offerta: Offerta) => void;
  chiudiFonte: () => void;
};

const FonteContext = createContext<StatoFonte | null>(null);

/** Indica se l'URL punta direttamente a una pagina specifica del PDF o a una scheda offerta partner. */
export function haLinkPreciso(offerta: Offerta): boolean {
  if (/\.pdf([?#].*)?#page=\d+/i.test(offerta.urlFonte) || /#page=\d+/i.test(offerta.urlFonte)) {
    return true;
  }
  return offerta.origine === 'partner_api';
}

export function FonteProvider({ children }: { children: ReactNode }) {
  const { modalita } = useCatalogo();
  const [offertaSelezionata, setOffertaSelezionata] = useState<Offerta | null>(null);

  const apriFonte = (offerta: Offerta) => {
    // In modalità Live/Cache con link profondo reale (es. PDF #page=N o URL partner specifico), apre subito la fonte.
    if (modalita !== 'demo' && haLinkPreciso(offerta)) {
      Linking.openURL(offerta.urlFonte).catch(() => {
        setOffertaSelezionata(offerta);
      });
      return;
    }
    // In modalità Demo o per siti senza deep-link diretto al prodotto, mostra prima la scheda verifica fonte.
    setOffertaSelezionata(offerta);
  };

  const chiudiFonte = () => setOffertaSelezionata(null);

  return (
    <FonteContext value={{ offertaSelezionata, apriFonte, chiudiFonte }}>
      {children}
    </FonteContext>
  );
}

export function useFonte(): StatoFonte {
  const ctx = use(FonteContext);
  if (!ctx) throw new Error('useFonte va usato dentro <FonteProvider>');
  return ctx;
}
