import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ContatoreRisparmio } from '@/components/contatore-risparmio';
import { CardOffertaOrizzontale, RigaOfferta } from '@/components/riga-offerta';
import { AvvisoDati, Badge, Bottone, Chip, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import type { Offerta } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { offerteAttive, prezzoPerUnita, prodotto } from '@/lib/catalogo';
import { confrontaLista } from '@/lib/confronto';
import { distanza, euro } from '@/lib/formato';
import { etichettaArea } from '@/lib/posizione';
import { useCatalogo } from '@/state/catalogo';
import { useLista } from '@/state/lista';
import { usePosizione } from '@/state/posizione';
import { useRisparmio } from '@/state/risparmio';
import { useTema } from '@/state/tema';

/** Home: le offerte della settimana, il risparmio migliore per la lista e i filtri catena. */
export default function OfferteScreen() {
  const t = useTheme();
  const { schema, cambiaTema } = useTema();
  const { voci } = useLista();
  const { dati, modalita, caricamento, errore, aggiorna } = useCatalogo();
  const { area, daScegliere, fermateMax, costoKm } = usePosizione();
  const sulTragitto = area.tipo === 'tragitto';
  const [catenaScelta, setCatenaScelta] = useState<string | null>(null);

  const catenaAttiva =
    catenaScelta && dati.catene.some((c) => c.id === catenaScelta) ? catenaScelta : null;

  const offerte = offerteAttive(dati)
    .filter((o) => !catenaAttiva || o.catenaId === catenaAttiva)
    .sort((a, b) => percentuale(b) - percentuale(a));

  const tue = voci
    .map((v) =>
      offerte
        .filter((o) =>
          v.tipo === 'prodotto'
            ? o.prodottoId === v.prodottoId
            : prodotto(dati, o.prodottoId)?.gruppoId === v.gruppoId,
        )
        .sort((a, b) => prezzoPerUnita(dati, a) - prezzoPerUnita(dati, b))[0],
    )
    .filter((o): o is Offerta => o !== undefined)
    .filter((o, i, tutte) => tutte.findIndex((x) => x.id === o.id) === i);
  const altre = offerte.filter((o) => !tue.includes(o));

  const migliore =
    voci.length > 0 ? confrontaLista(dati, voci, { fermateMax, costoKm }).migliore : undefined;
  const { mese } = useRisparmio();

  return (
    <Schermata
      conTab
      refreshControl={<RefreshControl refreshing={caricamento} onRefresh={aggiorna} />}>
      <View style={stili.intestazione}>
        <Riga style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Testo variante="piccoloForte" colore="accent">
              SUPERMARKETTIAMO
            </Testo>
            <Testo variante="titolo">Le offerte di oggi</Testo>
          </View>
          <Riga style={{ gap: Spacing.two }}>
            {(modalita === 'cache' || modalita === 'demo') && (
              <Badge testo={modalita === 'cache' ? 'Offline' : 'Demo'} tipo={modalita === 'cache' ? 'carta' : 'neutro'} />
            )}
            <Pressable
              onPress={cambiaTema}
              accessibilityLabel="Cambia tema chiaro o scuro"
              style={({ pressed }) => [
                stili.temaBtn,
                { backgroundColor: t.surface, borderColor: t.border },
                pressed && { opacity: 0.7 },
              ]}>
              <Icona
                ios={schema === 'light' ? 'moon.fill' : 'sun.max.fill'}
                md={schema === 'light' ? 'dark_mode' : 'light_mode'}
                size={18}
              />
            </Pressable>
          </Riga>
        </Riga>

        <Pressable
          onPress={() => router.push('/posizione')}
          accessibilityRole="button"
          accessibilityLabel={`Zona: ${etichettaArea(area)}. Tocca per cambiare posizione o tragitto`}
          style={({ pressed }) => [stili.zonaPill, { backgroundColor: t.surfaceMuted }, pressed && { opacity: 0.7 }]}>
          <Icona
            ios={sulTragitto ? 'car.fill' : 'location.fill'}
            md={sulTragitto ? 'directions_car' : 'location_on'}
            size={14}
            colore="accent"
          />
          <Testo variante="piccoloForte" colore="textSecondary" numberOfLines={1} style={{ flexShrink: 1 }}>
            {etichettaArea(area)}
          </Testo>
          <Icona ios="chevron.down" md="expand_more" size={12} colore="textSecondary" />
        </Pressable>
      </View>

      {errore && (
        <View style={{ gap: Spacing.two }}>
          <AvvisoDati testo={errore} />
          <Bottone testo="Riprova" tipo="secondario" onPress={aggiorna} />
        </View>
      )}

      {daScegliere && (
        <Pressable
          onPress={() => router.push('/posizione')}
          accessibilityRole="button"
          style={({ pressed }) => [
            stili.invito,
            { backgroundColor: t.surface, borderColor: t.accent },
            pressed && { opacity: 0.85 },
          ]}>
          <Icona ios="location.circle.fill" md="my_location" size={28} colore="accent" />
          <View style={{ flex: 1, gap: 2 }}>
            <Testo variante="corpoForte">Dove fai la spesa?</Testo>
            <Testo variante="piccolo" colore="textSecondary">
              Attiva il GPS, scrivi un indirizzo o imposta il tragitto lavoro → casa.
            </Testo>
          </View>
          <Icona ios="chevron.right" md="chevron_right" size={16} colore="textSecondary" />
        </Pressable>
      )}

      <ContatoreRisparmio riepilogo={mese} />

      {migliore && migliore.risparmio > 0 ? (
        <Pressable
          onPress={() => router.push('/confronto')}
          accessibilityRole="button"
          style={({ pressed }) => [
            stili.hero,
            { backgroundColor: t.accent },
            pressed && { opacity: 0.9 },
          ]}>
          <View style={stili.heroTop}>
            <Text style={[stili.heroKicker, { color: t.onAccent, fontFamily: Fonts?.sans }]}>
              {sulTragitto ? 'FERMATI QUI SULLA STRADA' : 'QUESTA SETTIMANA CONVIENE'}
            </Text>
            <Text style={[stili.heroTitolo, { color: t.onAccent, fontFamily: Fonts?.sans }]}>
              {migliore.catena.nome} {migliore.negozio.zona}
            </Text>
            <Text style={[stili.heroSotto, { color: t.onAccent, fontFamily: Fonts?.sans }]}>
              {`La tua lista a ${euro(migliore.totale)}, con ${euro(migliore.risparmio)} di sconti · `}
              {migliore.negozio.deviazioneKm !== undefined
                ? migliore.negozio.deviazioneKm < 0.3
                  ? 'sulla tua strada'
                  : `+${distanza(migliore.negozio.deviazioneKm)} di deviazione`
                : distanza(migliore.negozio.distanzaKm)}
            </Text>
          </View>
          <View style={[stili.heroCta, { backgroundColor: t.sticker }]}>
            <Text style={[stili.heroCtaTesto, { color: t.onSticker, fontFamily: Fonts?.sans }]}>
              Vedi dove conviene →
            </Text>
          </View>
        </Pressable>
      ) : (
        voci.length === 0 && (
          <Pressable
            onPress={() => router.navigate('/cerca')}
            accessibilityRole="button"
            style={({ pressed }) => [
              stili.hero,
              { backgroundColor: t.accent },
              pressed && { opacity: 0.9 },
            ]}>
            <View style={stili.heroTop}>
              <Text style={[stili.heroKicker, { color: t.onAccent, fontFamily: Fonts?.sans }]}>
                LA TUA SPESA SU MISURA
              </Text>
              <Text style={[stili.heroTitolo, { color: t.onAccent, fontFamily: Fonts?.sans }]}>
                Scopri dove conviene fare la spesa
              </Text>
              <Text style={[stili.heroSotto, { color: t.onAccent, fontFamily: Fonts?.sans }]}>
                Aggiungi i prodotti che compri di solito per confrontare i supermercati vicini.
              </Text>
            </View>
            <View style={[stili.heroCta, { backgroundColor: t.sticker }]}>
              <Text style={[stili.heroCtaTesto, { color: t.onSticker, fontFamily: Fonts?.sans }]}>
                Inizia a cercare →
              </Text>
            </View>
          </Pressable>
        )
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={stili.chips}>
        <Chip testo="Tutte" attivo={catenaAttiva === null} onPress={() => setCatenaScelta(null)} />
        {dati.catene.map((c) => (
          <Chip
            key={c.id}
            testo={c.nome}
            attivo={catenaAttiva === c.id}
            onPress={() => setCatenaScelta(catenaAttiva === c.id ? null : c.id)}
          />
        ))}
      </ScrollView>

      {tue.length > 0 && (
        <View style={stili.sezione}>
          <Riga style={{ justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <Testo variante="sottotitolo">Dalla tua lista</Testo>
              <Testo variante="piccolo" colore="textSecondary">
                {tue.length} prodotti in sconto al prezzo migliore
              </Testo>
            </View>
            <Pressable onPress={() => router.navigate('/lista')} hitSlop={6}>
              <Testo variante="piccoloForte" colore="accent">
                Modifica →
              </Testo>
            </Pressable>
          </Riga>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={stili.carosello}>
            {tue.map((o) => (
              <CardOffertaOrizzontale key={o.id} offerta={o} />
            ))}
          </ScrollView>
        </View>
      )}

      <View style={stili.sezione}>
        <Riga style={{ justifyContent: 'space-between' }}>
          <Testo variante="sottotitolo">Occasioni della settimana</Testo>
          <Testo variante="piccoloForte" colore="textSecondary">
            {altre.length} offerte
          </Testo>
        </Riga>
        {altre.map((o) => (
          <RigaOfferta key={o.id} offerta={o} />
        ))}
        {altre.length === 0 && (
          <Testo colore="textSecondary">
            {modalita === 'vuoto'
              ? caricamento
                ? 'Sto caricando le offerte della tua zona…'
                : 'Le offerte arrivano appena torna la connessione.'
              : offerte.length === 0
                ? sulTragitto
                  ? 'Nessuna offerta lungo questo tragitto. Prova ad accettare una deviazione più lunga.'
                  : 'Nessuna offerta in questo raggio. Prova ad allargarlo dalla posizione in alto.'
                : "Nessun'altra offerta per questa catena."}
          </Testo>
        )}
      </View>

      <AvvisoDati testo={dati.disclaimer.testo} />
    </Schermata>
  );
}

function percentuale(o: Offerta): number {
  return o.prezzoPrima ? 1 - o.prezzo / o.prezzoPrima : 0;
}

const stili = StyleSheet.create({
  intestazione: { gap: Spacing.two, paddingTop: Spacing.one },
  temaBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  invito: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.large,
    borderWidth: 1.5,
  },
  zonaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  hero: {
    borderRadius: Radius.xl,
    padding: 18,
    gap: Spacing.three,
  },
  heroTop: { gap: 4 },
  heroKicker: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7, opacity: 0.85 },
  heroTitolo: { fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.5 },
  heroSotto: { fontSize: 14, lineHeight: 19, fontWeight: '500', opacity: 0.92 },
  heroCta: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radius.pill,
  },
  heroCtaTesto: { fontSize: 14, fontWeight: '800' },
  chips: { gap: Spacing.two, paddingRight: Spacing.three },
  sezione: { gap: Spacing.two },
  carosello: { gap: Spacing.two, paddingRight: Spacing.three },
});
