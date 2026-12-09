import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { RigaOfferta } from '@/components/riga-offerta';
import { AvvisoDati, Chip, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { CATENE, POSIZIONE_UTENTE } from '@/data/mock';
import type { Offerta } from '@/data/types';
import { offerteAttive, prezzoPerUnita, prodotto } from '@/lib/catalogo';
import { useLista } from '@/state/lista';

/** Home: le offerte della settimana nei negozi vicini, prima quelle dei prodotti abituali. */
export default function OfferteScreen() {
  const { voci } = useLista();
  const [catenaScelta, setCatenaScelta] = useState<string | null>(null);

  const offerte = offerteAttive()
    .filter((o) => !catenaScelta || o.catenaId === catenaScelta)
    .sort((a, b) => percentuale(b) - percentuale(a));

  // Per ogni prodotto abituale, solo l'offerta più conveniente (al kg/litro per le voci "qualsiasi marca").
  const tue = voci
    .map((v) =>
      offerte
        .filter((o) => (v.tipo === 'prodotto' ? o.prodottoId === v.prodottoId : prodotto(o.prodottoId)?.gruppoId === v.gruppoId))
        .sort((a, b) => prezzoPerUnita(a) - prezzoPerUnita(b))[0],
    )
    .filter((o): o is Offerta => o !== undefined)
    .filter((o, i, tutte) => tutte.findIndex((x) => x.id === o.id) === i);
  const altre = offerte.filter((o) => !tue.includes(o));

  return (
    <Schermata conTab>
      <View style={stili.intestazione}>
        <Testo variante="titolo">Offerte vicino a te</Testo>
        <Riga>
          <Icona ios="location.fill" md="location_on" size={14} colore="accent" />
          <Testo variante="piccolo" colore="textSecondary">
            {POSIZIONE_UTENTE.nome} · posizione simulata
          </Testo>
        </Riga>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={stili.chips}>
        <Chip testo="Tutte" attivo={catenaScelta === null} onPress={() => setCatenaScelta(null)} />
        {CATENE.map((c) => (
          <Chip
            key={c.id}
            testo={c.nome}
            attivo={catenaScelta === c.id}
            onPress={() => setCatenaScelta(catenaScelta === c.id ? null : c.id)}
          />
        ))}
      </ScrollView>

      <AvvisoDati testo="Bozza con dati di esempio. L'app mostra solo i prezzi in offerta dei volantini, non i prezzi normali di scaffale." />

      {tue.length > 0 && (
        <View style={stili.sezione}>
          <Testo variante="sottotitolo">I tuoi prodotti in offerta</Testo>
          <Testo variante="piccolo" colore="textSecondary" style={{ marginTop: -Spacing.one }}>
            {tue.length} prodotti su {voci.length} della tua lista, al prezzo migliore
          </Testo>
          {tue.map((o) => (
            <RigaOfferta key={o.id} offerta={o} abituale />
          ))}
        </View>
      )}

      <View style={stili.sezione}>
        <Testo variante="sottotitolo">Altre offerte ({altre.length})</Testo>
        {altre.map((o) => (
          <RigaOfferta key={o.id} offerta={o} />
        ))}
        {altre.length === 0 && (
          <Testo colore="textSecondary">{"Nessun'altra offerta per questa catena."}</Testo>
        )}
      </View>
    </Schermata>
  );
}

function percentuale(o: Offerta): number {
  return o.prezzoPrima ? 1 - o.prezzo / o.prezzoPrima : 0;
}

const stili = StyleSheet.create({
  intestazione: { gap: Spacing.one, paddingTop: Spacing.two },
  chips: { gap: Spacing.two, paddingRight: Spacing.three },
  sezione: { gap: Spacing.two },
});
