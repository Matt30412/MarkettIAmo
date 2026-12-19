import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { LinkFonte } from '@/components/link-fonte';
import { Badge, Card, Icona, Riga, Testo } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import type { Offerta } from '@/data/types';
import { catena, gruppo, negozioPerOfferta, prezzoPerUnita, prodotto } from '@/lib/catalogo';
import { IconaCategoria } from '@/lib/categorie-ui';
import { distanza, euro, prezzoUnitario, sconto, validita } from '@/lib/formato';
import { useCatalogo } from '@/state/catalogo';

/** "Barilla Spaghetti n.5, 0,85 € da Decò, sconto 34%": testo per il lettore di schermo. */
function etichettaOfferta(marca: string, nome: string, prezzo: number, catena: string, percentuale: string | null) {
  const sconto = percentuale ? `, sconto ${percentuale.replace('−', '')}` : '';
  return `${marca ? `${marca} ` : ''}${nome}, ${euro(prezzo)} da ${catena}${sconto}`;
}

/** Card verticale compatta e pulita per le offerte della settimana. */
export function RigaOfferta({ offerta }: { offerta: Offerta }) {
  const { dati } = useCatalogo();
  const p = prodotto(dati, offerta.prodottoId);
  if (!p) return null;

  const nomeCatena = catena(dati, offerta.catenaId)?.nome ?? offerta.catenaId;
  const negozio = negozioPerOfferta(dati, offerta);
  const g = gruppo(dati, p.gruppoId);
  const nomeUnita = g?.unita ?? 'pz';
  const percentuale = sconto(offerta.prezzo, offerta.prezzoPrima);

  return (
    <Card
      etichetta={etichettaOfferta(p.marca, p.nome, offerta.prezzo, nomeCatena, percentuale)}
      onPress={() => router.push({ pathname: '/prodotto/[id]', params: { id: p.id } })}>
      <View style={stili.contenuto}>
        <IconaCategoria categoria={g?.id ?? p.gruppoId} size={42} />
        <View style={stili.testi}>
          <Testo variante="piccoloForte" colore="textSecondary" numberOfLines={1}>
            {nomeCatena}
            {negozio ? ` ${negozio.zona} · ${distanza(negozio.distanzaKm)}` : ''}
          </Testo>
          <Testo variante="corpoForte" numberOfLines={2}>
            {p.marca ? `${p.marca} ` : ''}
            {p.nome}
          </Testo>
          <Testo variante="piccolo" colore="textSecondary" numberOfLines={1}>
            {p.formato} · {prezzoUnitario(prezzoPerUnita(dati, offerta), nomeUnita)}
          </Testo>
          <Riga style={stili.metaRow}>
            <LinkFonte offerta={offerta} />
            {offerta.soloConCarta && (
              <Testo variante="piccoloForte" colore="card">
                Con carta
              </Testo>
            )}
            <Testo variante="piccolo" colore="textSecondary">
              {validita(offerta.validaDal, offerta.validaAl)}
            </Testo>
          </Riga>
        </View>
        <View style={stili.prezzi}>
          <Testo variante="prezzo">{euro(offerta.prezzo)}</Testo>
          {offerta.prezzoPrima !== undefined && (
            <Testo variante="piccolo" colore="textSecondary" style={stili.barrato}>
              {euro(offerta.prezzoPrima)}
            </Testo>
          )}
          {percentuale && <Badge testo={percentuale} tipo="sticker" />}
        </View>
        <Icona ios="chevron.right" md="chevron_right" size={14} colore="textSecondary" />
      </View>
    </Card>
  );
}

/** Card orizzontale per il carosello "Dalla tua lista" in Home. */
export function CardOffertaOrizzontale({ offerta }: { offerta: Offerta }) {
  const { dati } = useCatalogo();
  const p = prodotto(dati, offerta.prodottoId);
  if (!p) return null;

  const nomeCatena = catena(dati, offerta.catenaId)?.nome ?? offerta.catenaId;
  const negozio = negozioPerOfferta(dati, offerta);
  const g = gruppo(dati, p.gruppoId);
  const nomeUnita = g?.unita ?? 'pz';
  const percentuale = sconto(offerta.prezzo, offerta.prezzoPrima);

  return (
    <Card
      style={stili.cardOrizzontale}
      etichetta={etichettaOfferta(p.marca, p.nome, offerta.prezzo, nomeCatena, percentuale)}
      onPress={() => router.push({ pathname: '/prodotto/[id]', params: { id: p.id } })}>
      <Riga style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <IconaCategoria categoria={g?.id ?? p.gruppoId} size={38} />
        {percentuale ? (
          <Badge testo={percentuale} tipo="sticker" />
        ) : null}
      </Riga>

      <View style={stili.orizzTesti}>
        <Testo variante="corpoForte" numberOfLines={2}>
          {p.marca ? `${p.marca} ` : ''}
          {p.nome}
        </Testo>
        <Testo variante="piccolo" colore="textSecondary" numberOfLines={1}>
          {p.formato} · {prezzoUnitario(prezzoPerUnita(dati, offerta), nomeUnita)}
        </Testo>
      </View>

      <View style={stili.orizzFooter}>
        <View style={{ gap: 2 }}>
          <Riga style={{ alignItems: 'baseline', gap: Spacing.one }}>
            <Testo variante="prezzo">{euro(offerta.prezzo)}</Testo>
            {offerta.prezzoPrima !== undefined && (
              <Testo variante="piccolo" colore="textSecondary" style={stili.barrato}>
                {euro(offerta.prezzoPrima)}
              </Testo>
            )}
          </Riga>
          <Testo variante="piccolo" colore="textSecondary" numberOfLines={1}>
            {nomeCatena}
            {negozio ? ` · ${distanza(negozio.distanzaKm)}` : ''}
          </Testo>
        </View>
        <LinkFonte offerta={offerta} />
      </View>
    </Card>
  );
}

const stili = StyleSheet.create({
  contenuto: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  testi: { flex: 1, gap: 3 },
  metaRow: { flexWrap: 'wrap', gap: Spacing.two, marginTop: 4 },
  prezzi: { alignItems: 'flex-end', gap: 3 },
  barrato: { textDecorationLine: 'line-through' },
  cardOrizzontale: {
    width: 232,
    justifyContent: 'space-between',
    gap: Spacing.two,
    borderRadius: Radius.large,
  },
  orizzTesti: { gap: 3, minHeight: 62 },
  orizzFooter: {
    gap: 6,
  },
});
