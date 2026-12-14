import { Pressable, StyleSheet, Text } from 'react-native';

import { Icona } from '@/components/ui';
import { Fonts, Radius } from '@/constants/theme';
import type { Offerta } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { useFonte } from '@/state/fonte';

/**
 * Pillola cliccabile con icona vettoriale del documento/volantino (es. "Volantino p. 3")
 * oppure bollino "Verificato" per i prezzi inviati direttamente dal supermercato partner.
 */
export function LinkFonte({
  offerta,
  esteso = false,
}: {
  offerta: Offerta;
  esteso?: boolean;
}) {
  const t = useTheme();
  const { apriFonte } = useFonte();

  const isPartner = offerta.origine === 'partner_api';
  const etichetta = isPartner
    ? esteso
      ? 'Prezzo verificato'
      : 'Verificato'
    : offerta.paginaVolantino != null
      ? esteso
        ? `Volantino · pag. ${offerta.paginaVolantino}`
        : `Volantino p. ${offerta.paginaVolantino}`
      : esteso
        ? 'Vedi volantino'
        : 'Volantino';

  const gestisciPress = (e: { stopPropagation?: () => void }) => {
    e.stopPropagation?.();
    apriFonte(offerta);
  };

  return (
    <Pressable
      onPress={gestisciPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`Apri fonte: ${etichetta}`}
      style={({ pressed }) => [
        stili.pillola,
        { backgroundColor: t.accentSoft },
        pressed && { opacity: 0.72 },
      ]}>
      <Icona
        ios={isPartner ? 'checkmark.seal.fill' : 'doc.text.fill'}
        md={isPartner ? 'verified' : 'description'}
        size={13}
        colore="accent"
      />
      <Text style={[stili.testo, { color: t.accent, fontFamily: Fonts?.sans }]}>{etichetta}</Text>
    </Pressable>
  );
}

const stili = StyleSheet.create({
  pillola: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  testo: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '700',
  },
});
