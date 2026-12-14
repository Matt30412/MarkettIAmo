import { useTema } from '@/state/tema';

export function useTheme() {
  return useTema().colori;
}
