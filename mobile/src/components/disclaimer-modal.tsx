import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import { Badge, Bottone, Card, Icona, Riga, Testo } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useCatalogo } from '@/state/catalogo';

/**
 * Modale bloccante al primo avvio (e a ogni nuova versione del testo legale)
 * per l'accettazione esplicita del disclaimer sui prezzi.
 */
export function DisclaimerModal() {
  const t = useTheme();
  const { dati, disclaimerAccettato, disclaimerPronto, accettaDisclaimer } = useCatalogo();
  const [invio, setInvio] = useState(false);

  const visibile = disclaimerPronto && !disclaimerAccettato;
  if (!visibile) return null;

  const handleAccetta = async () => {
    if (invio) return;
    setInvio(true);
    try {
      await accettaDisclaimer();
    } finally {
      setInvio(false);
    }
  };

  return (
    <Modal visible={visibile} transparent animationType="fade" statusBarTranslucent>
      <View style={stili.sfondo}>
        <Card style={[stili.finestra, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Riga style={{ justifyContent: 'space-between' }}>
            <Riga>
              <Icona ios="info.circle.fill" md="info" size={22} colore="accent" />
              <Testo variante="sottotitolo">Avviso sui prezzi</Testo>
            </Riga>
            <Badge testo={`v${dati.disclaimer.versione}`} tipo="neutro" />
          </Riga>

          <ScrollView style={stili.corpoScroll} contentContainerStyle={{ gap: Spacing.two }}>
            <Testo variante="corpo" colore="text">
              {dati.disclaimer.testo}
            </Testo>
          </ScrollView>

          <Bottone
            testo={invio ? 'Salvataggio…' : 'Ho capito e accetto'}
            icona={{ ios: 'checkmark.circle.fill', md: 'check_circle' }}
            onPress={handleAccetta}
          />
        </Card>
      </View>
    </Modal>
  );
}

const stili = StyleSheet.create({
  sfondo: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.four,
  },
  finestra: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '80%',
    borderRadius: Radius.large,
    gap: Spacing.three,
    padding: Spacing.four,
  },
  corpoScroll: {
    maxHeight: 280,
  },
});
