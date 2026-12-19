import { StyleSheet, View } from 'react-native';

import { Card, Icona, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { euro } from '@/lib/formato';
import type { RiepilogoMese } from '@/lib/risparmio';

const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

/** "Questo mese hai risparmiato 23,40 €": il numero che fa tornare le persone. */
export function ContatoreRisparmio({ riepilogo }: { riepilogo: RiepilogoMese }) {
  const t = useTheme();
  const nomeMese = MESI[riepilogo.mese.getMonth()];
  const vuoto = riepilogo.spese === 0;

  return (
    <Card style={[stili.card, { backgroundColor: t.accentSoft, borderColor: t.accentSoft }]}>
      <View style={[stili.icona, { backgroundColor: t.surface }]}>
        <Icona ios="eurosign.circle.fill" md="savings" size={22} colore="accent" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Testo variante="piccoloForte" colore="textSecondary">
          {vuoto ? `Il tuo risparmio di ${nomeMese}` : `A ${nomeMese} hai risparmiato`}
        </Testo>
        {vuoto ? (
          <Testo variante="piccolo" colore="textSecondary">
            Quando fai la spesa, tocca &quot;Ho fatto la spesa qui&quot; nel confronto: contiamo noi quanto risparmi.
          </Testo>
        ) : (
          <>
            <Testo variante="prezzoGrande" colore="accent" accessibilityLabel={`${euro(riepilogo.risparmio)} risparmiati`}>
              {euro(riepilogo.risparmio)}
            </Testo>
            <Testo variante="piccolo" colore="textSecondary">
              su {riepilogo.spese} {riepilogo.spese === 1 ? 'spesa' : 'spese'} ({euro(riepilogo.totale)} in offerta),
              rispetto al prezzo pieno
            </Testo>
          </>
        )}
      </View>
    </Card>
  );
}

const stili = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  icona: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
