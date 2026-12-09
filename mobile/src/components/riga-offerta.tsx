import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Badge, Card, Icona, Riga, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { Offerta } from '@/data/types';
import { catena, gruppo, negozioPiuVicino, prezzoPerUnita, prodotto } from '@/lib/catalogo';
import { distanza, euro, prezzoUnitario, sconto, validita } from '@/lib/formato';

/** Card di un'offerta: prodotto, catena e distanza, prezzo, sconto, validità. */
export function RigaOfferta({ offerta, abituale }: { offerta: Offerta; abituale?: boolean }) {
  const p = prodotto(offerta.prodottoId);
  if (!p) return null;
  const negozio = negozioPiuVicino(offerta.catenaId);
  const percentuale = sconto(offerta.prezzo, offerta.prezzoPrima);

  return (
    <Card onPress={() => router.push({ pathname: '/prodotto/[id]', params: { id: p.id } })}>
      <View style={stili.contenuto}>
        <View style={stili.testi}>
          <Testo variante="piccoloForte" colore="textSecondary">
            {catena(offerta.catenaId).nome} · {negozio.zona} · {distanza(negozio.distanzaKm)}
          </Testo>
          <Testo variante="corpoForte" numberOfLines={2}>
            {p.marca} {p.nome}
          </Testo>
          <Testo variante="piccolo" colore="textSecondary">
            {p.formato} · {prezzoUnitario(prezzoPerUnita(offerta), gruppo(p.gruppoId).unita)}
          </Testo>
          <Riga style={stili.badges}>
            {abituale && <Badge testo="Nella tua lista" tipo="risparmio" />}
            {offerta.soloConCarta && <Badge testo="Solo con carta" tipo="carta" />}
            <Badge testo={validita(offerta.validaDal, offerta.validaAl)} tipo="neutro" />
          </Riga>
        </View>
        <View style={stili.prezzi}>
          <Testo variante="prezzo">{euro(offerta.prezzo)}</Testo>
          {offerta.prezzoPrima !== undefined && (
            <Testo variante="piccolo" colore="textSecondary" style={stili.barrato}>
              {euro(offerta.prezzoPrima)}
            </Testo>
          )}
          {percentuale && <Badge testo={percentuale} tipo="sconto" />}
        </View>
        <Icona ios="chevron.right" md="chevron_right" size={14} colore="textSecondary" />
      </View>
    </Card>
  );
}

const stili = StyleSheet.create({
  contenuto: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  testi: { flex: 1, gap: Spacing.half },
  badges: { flexWrap: 'wrap', marginTop: Spacing.one, gap: Spacing.one },
  prezzi: { alignItems: 'flex-end', gap: Spacing.half },
  barrato: { textDecorationLine: 'line-through' },
});
