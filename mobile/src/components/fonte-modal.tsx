import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';

import { Badge, Bottone, Icona, Riga, Testo } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { catena, gruppo, negozioPerOfferta, prezzoPerUnita, prodotto } from '@/lib/catalogo';
import { IconaCategoria } from '@/lib/categorie-ui';
import { distanza, euro, prezzoUnitario, sconto, validita } from '@/lib/formato';
import { useCatalogo } from '@/state/catalogo';
import { haLinkPreciso, useFonte } from '@/state/fonte';

/**
 * Scheda di dettaglio della fonte: evita che un click mandi alla homepage generica
 * quando si è in demo o quando la catena non espone un link diretto al singolo prodotto.
 */
export function FonteModal() {
  const t = useTheme();
  const { dati, modalita } = useCatalogo();
  const { offertaSelezionata: offerta, chiudiFonte } = useFonte();

  if (!offerta) return null;

  const p = prodotto(dati, offerta.prodottoId);
  const g = p ? gruppo(dati, p.gruppoId) : undefined;
  const nomeCatena = catena(dati, offerta.catenaId)?.nome ?? offerta.catenaId;
  const negozio = negozioPerOfferta(dati, offerta);
  const percentuale = sconto(offerta.prezzo, offerta.prezzoPrima);
  const haRicercaProdotto = /[?&](q|s)=/i.test(offerta.urlFonte);
  const linkPreciso = haLinkPreciso(offerta);

  const apriEsterno = () => {
    Linking.openURL(offerta.urlFonte).catch(() => {});
  };

  return (
    <Modal visible animationType="fade" transparent onRequestClose={chiudiFonte}>
      <View style={stili.overlay}>
        <View style={[stili.scheda, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Riga style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Riga style={{ flex: 1, gap: Spacing.two }}>
              <IconaCategoria categoria={g?.id ?? p?.gruppoId} size={38} />
              <View style={{ flex: 1, gap: 2 }}>
                <Testo variante="piccoloForte" colore="accent">
                  FONTE DEL PREZZO
                </Testo>
                <Testo variante="sottotitolo" numberOfLines={2}>
                  {p ? `${p.marca ? `${p.marca} ` : ''}${p.nome}` : 'Offerta selezionata'}
                </Testo>
              </View>
            </Riga>
            <Pressable onPress={chiudiFonte} hitSlop={10} accessibilityLabel="Chiudi scheda fonte">
              <Icona ios="xmark.circle.fill" md="close" size={22} colore="textSecondary" />
            </Pressable>
          </Riga>

          <View style={[stili.riepilogo, { backgroundColor: t.surfaceMuted }]}>
            <Riga style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Testo variante="corpoForte">
                  {nomeCatena}
                  {negozio ? ` · ${negozio.nome ?? negozio.zona}` : ''}
                </Testo>
                <Testo variante="piccolo" colore="textSecondary">
                  {negozio ? `${distanza(negozio.distanzaKm)} · ` : ''}
                  {validita(offerta.validaDal, offerta.validaAl)}
                </Testo>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Testo variante="prezzo">{euro(offerta.prezzo)}</Testo>
                {p && (
                  <Testo variante="piccolo" colore="textSecondary">
                    {prezzoUnitario(prezzoPerUnita(dati, offerta), g?.unita ?? 'pz')}
                  </Testo>
                )}
              </View>
            </Riga>

            <Riga style={{ flexWrap: 'wrap', gap: Spacing.one }}>
              {percentuale && <Badge testo={percentuale} tipo="sticker" />}
              {offerta.origine === 'partner_api' && <Badge testo="Prezzo diretto" tipo="diretto" />}
              {offerta.soloConCarta && <Badge testo="Solo con carta" tipo="carta" />}
              {offerta.paginaVolantino != null && (
                <Badge testo={`Pagina ${offerta.paginaVolantino} del volantino`} tipo="neutro" />
              )}
            </Riga>

            <Testo variante="piccolo" colore="textSecondary">
              Origine: {offerta.fonte}
            </Testo>
          </View>

          <View style={[stili.notaBox, { borderColor: t.border }]}>
            <Icona ios="info.circle" md="info" size={16} colore="textSecondary" />
            <Testo variante="piccolo" colore="textSecondary" style={{ flex: 1 }}>
              {modalita === 'demo'
                ? 'In anteprima demo i prezzi sono simulati: per questo il sito del supermercato non mostrerebbe questo prezzo. Quando colleghi Supabase, qui si apre direttamente la pagina esatta del PDF (#page=N) o l’URL specifico inviato dal supermercato.'
                : linkPreciso
                  ? 'Link diretto verificato alla pagina ufficiale di questa offerta.'
                  : `${nomeCatena} pubblica il volantino sul proprio sito senza un collegamento diretto alla singola offerta.`}
            </Testo>
          </View>

          <View style={{ gap: Spacing.two }}>
            <Bottone
              testo={
                haRicercaProdotto
                  ? `Cerca questo prodotto su ${nomeCatena}`
                  : `Apri sito ufficiale ${nomeCatena}`
              }
              icona={{ ios: 'arrow.up.right.square', md: 'open_in_new' }}
              onPress={apriEsterno}
            />
            <Bottone testo="Chiudi" tipo="secondario" onPress={chiudiFonte} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const stili = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.three,
  },
  scheda: {
    width: '100%',
    maxWidth: 460,
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  riepilogo: {
    borderRadius: Radius.medium,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  notaBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
  },
});
