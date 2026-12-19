import { Linking, Platform } from 'react-native';

import type { Negozio } from '@/data/types';
import { urlPercorso } from '@/lib/posizione';

type Coordinate = { lat: number; lng: number };

function apri(url: string) {
  Linking.openURL(url).catch(() => {
    // Nessuna app di mappe disponibile: ignoriamo l'errore.
  });
}

/** Apre il negozio nell'app di mappe del telefono (Apple Maps su iOS, Google Maps altrove). */
export function apriInMappe(negozio: Negozio, nomeCatena?: string) {
  const etichetta = [nomeCatena, negozio.nome ?? negozio.zona, negozio.indirizzo].filter(Boolean).join(' ');
  const coordinate = `${negozio.lat},${negozio.lng}`;
  apri(
    Platform.OS === 'ios'
      ? `https://maps.apple.com/?q=${encodeURIComponent(etichetta || coordinate)}&ll=${coordinate}`
      : `https://www.google.com/maps/search/?api=1&query=${coordinate}`,
  );
}

/**
 * Navigazione in auto da partenza ad arrivo passando dalle fermate, nell'ordine dato.
 * Usa Google Maps (app o sito) anche su iOS, perché Apple Maps non accetta più tappe da link.
 */
export function apriPercorso(da: Coordinate, fermate: readonly Coordinate[], a: Coordinate) {
  apri(urlPercorso(da, fermate, a));
}
