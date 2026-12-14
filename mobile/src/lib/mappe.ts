import { Linking, Platform } from 'react-native';

import type { Negozio } from '@/data/types';

/**
 * Apre il negozio nell'app di mappe del telefono (Apple Maps su iOS, Google Maps altrove).
 * Nell'MVP basta questo: il percorso a più tappe arriva nella v0.2.
 */
export function apriInMappe(negozio: Negozio, nomeCatena?: string) {
  const etichetta = [nomeCatena, negozio.nome ?? negozio.zona, negozio.indirizzo].filter(Boolean).join(' ');
  const coordinate = `${negozio.lat},${negozio.lng}`;
  const url =
    Platform.OS === 'ios'
      ? `https://maps.apple.com/?q=${encodeURIComponent(etichetta || coordinate)}&ll=${coordinate}`
      : `https://www.google.com/maps/search/?api=1&query=${coordinate}`;
  Linking.openURL(url).catch(() => {
    // Nessuna app di mappe disponibile: ignoriamo l'errore.
  });
}
