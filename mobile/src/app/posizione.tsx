import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Bottone, Card, Chip, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { COMUNI, DEVIAZIONI_KM, type Punto, RAGGI_KM } from '@/lib/posizione';
import { useCatalogo } from '@/state/catalogo';
import { COSTI_KM, type Luogo, usePosizione } from '@/state/posizione';

/** Dove fai la spesa: vicino a un punto entro un raggio, o lungo un tragitto (es. lavoro → casa). */
export default function PosizioneScreen() {
  const pos = usePosizione();
  const { dati } = useCatalogo();
  const { luoghi } = pos;
  const n = dati.negozi.length;

  return (
    <Schermata>
      <View style={{ gap: Spacing.one }}>
        <Testo variante="titolo">Dove fai la spesa?</Testo>
        <Testo colore="textSecondary">
          Cerchiamo i supermercati intorno a te, oppure lungo la strada che fai già, così non sprechi benzina.
        </Testo>
      </View>

      <Riga style={{ gap: Spacing.two }}>
        <Scheda
          testo="Vicino a me"
          icona={{ ios: 'location.circle.fill', md: 'my_location' }}
          attiva={pos.modalita === 'vicino'}
          onPress={() => pos.imposta({ modalita: 'vicino' })}
        />
        <Scheda
          testo="Sul tragitto"
          icona={{ ios: 'car.fill', md: 'directions_car' }}
          attiva={pos.modalita === 'tragitto'}
          onPress={() => pos.imposta({ modalita: 'tragitto' })}
        />
      </Riga>

      {pos.modalita === 'vicino' ? (
        <>
          <SceltaPunto
            etichetta="Punto di partenza"
            valore={pos.centro}
            onScegli={(p) => pos.imposta({ centro: p })}
            apertoAllInizio={pos.daScegliere}
          />
          <Card style={{ gap: Spacing.two }}>
            <Testo variante="corpoForte">Raggio di ricerca</Testo>
            <Riga style={{ gap: Spacing.two, flexWrap: 'wrap' }}>
              {RAGGI_KM.map((r) => (
                <Chip key={r} testo={`${r} km`} attivo={pos.raggioKm === r} onPress={() => pos.imposta({ raggioKm: r })} />
              ))}
            </Riga>
          </Card>
        </>
      ) : (
        <>
          {luoghi.casa && luoghi.lavoro && (
            <Card style={{ gap: Spacing.two }}>
              <Testo variante="corpoForte">Percorsi veloci</Testo>
              <Riga style={{ gap: Spacing.two, flexWrap: 'wrap' }}>
                <Chip
                  testo="Lavoro → Casa"
                  attivo={stessoPunto(pos.partenza, luoghi.lavoro) && stessoPunto(pos.arrivo, luoghi.casa)}
                  onPress={() => pos.imposta({ partenza: luoghi.lavoro!, arrivo: luoghi.casa! })}
                />
                <Chip
                  testo="Casa → Lavoro"
                  attivo={stessoPunto(pos.partenza, luoghi.casa) && stessoPunto(pos.arrivo, luoghi.lavoro)}
                  onPress={() => pos.imposta({ partenza: luoghi.casa!, arrivo: luoghi.lavoro! })}
                />
              </Riga>
            </Card>
          )}
          <SceltaPunto etichetta="Parto da" valore={pos.partenza} onScegli={(p) => pos.imposta({ partenza: p })} />
          <Pressable
            onPress={() => pos.imposta({ partenza: pos.arrivo, arrivo: pos.partenza })}
            accessibilityRole="button"
            accessibilityLabel="Inverti partenza e arrivo"
            style={stili.inverti}
            hitSlop={8}>
            <Icona ios="arrow.up.arrow.down" md="swap_vert" size={18} colore="accent" />
            <Testo variante="piccoloForte" colore="accent">
              Inverti
            </Testo>
          </Pressable>
          <SceltaPunto etichetta="Arrivo a" valore={pos.arrivo} onScegli={(p) => pos.imposta({ arrivo: p })} />
          <Card style={{ gap: Spacing.two }}>
            <Testo variante="corpoForte">Quanto sei disposto a deviare</Testo>
            <Testo variante="piccolo" colore="textSecondary">
              Km di strada in più, in totale, per fermarti a fare la spesa.
            </Testo>
            <Riga style={{ gap: Spacing.two, flexWrap: 'wrap' }}>
              {DEVIAZIONI_KM.map((d) => (
                <Chip
                  key={d}
                  testo={`+${d} km`}
                  attivo={pos.deviazioneMaxKm === d}
                  onPress={() => pos.imposta({ deviazioneMaxKm: d })}
                />
              ))}
            </Riga>
          </Card>
        </>
      )}

      <Card style={{ gap: Spacing.two }}>
        <Testo variante="corpoForte">Fermate</Testo>
        <Riga style={{ gap: Spacing.two, flexWrap: 'wrap' }}>
          <Chip testo="Un solo negozio" attivo={pos.fermateMax === 1} onPress={() => pos.imposta({ fermateMax: 1 })} />
          <Chip
            testo="Anche 2 se conviene"
            attivo={pos.fermateMax === 2}
            onPress={() => pos.imposta({ fermateMax: 2 })}
          />
        </Riga>
        <Testo variante="corpoForte" style={{ marginTop: Spacing.two }}>
          Costo della benzina
        </Testo>
        <Riga style={{ gap: Spacing.two, flexWrap: 'wrap' }}>
          {COSTI_KM.map((c) => (
            <Chip
              key={c.valore}
              testo={`${c.etichetta} · ${c.valore.toFixed(2).replace('.', ',')} €/km`}
              attivo={pos.costoKm === c.valore}
              onPress={() => pos.imposta({ costoKm: c.valore })}
            />
          ))}
        </Riga>
        <Testo variante="piccolo" colore="textSecondary">
          {COSTI_KM.find((c) => c.valore === pos.costoKm)?.descrizione ?? ''}. Lo usiamo per pesare la strada in più nel
          confronto.
        </Testo>
      </Card>

      <Testo variante="piccoloForte" colore={n > 0 ? 'accent' : 'offer'} style={{ textAlign: 'center' }}>
        {n === 0
          ? pos.modalita === 'vicino'
            ? 'Nessun supermercato in questo raggio: prova ad allargarlo.'
            : 'Nessun supermercato su questo tragitto: prova a deviare di più.'
          : `${n} ${n === 1 ? 'supermercato trovato' : 'supermercati trovati'}`}
      </Testo>
      <Bottone testo="Fatto" icona={{ ios: 'checkmark', md: 'check' }} onPress={() => router.back()} />
      <Testo variante="piccolo" colore="textSecondary" style={{ textAlign: 'center' }}>
        La tua posizione resta sul telefono: al server chiediamo solo la zona, arrotondata.
      </Testo>
    </Schermata>
  );
}

function Scheda({
  testo,
  icona,
  attiva,
  onPress,
}: {
  testo: string;
  icona: { ios: 'location.circle.fill' | 'car.fill'; md: 'my_location' | 'directions_car' };
  attiva: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: attiva }}
      style={({ pressed }) => [
        stili.scheda,
        { backgroundColor: attiva ? t.accent : t.surface, borderColor: attiva ? t.accent : t.border },
        pressed && { opacity: 0.8 },
      ]}>
      <Icona {...icona} size={18} colore={attiva ? 'onAccent' : 'text'} />
      <Testo variante="corpoForte" style={{ color: attiva ? t.onAccent : t.text }}>
        {testo}
      </Testo>
    </Pressable>
  );
}

/** Un punto (partenza, arrivo o centro): GPS, indirizzo, luoghi salvati o comune dall'elenco. */
function SceltaPunto({
  etichetta,
  valore,
  onScegli,
  apertoAllInizio = false,
}: {
  etichetta: string;
  valore: Punto;
  onScegli: (p: Punto) => void;
  apertoAllInizio?: boolean;
}) {
  const t = useTheme();
  const { leggiGps, cercaIndirizzo, luoghi, salvaLuogo } = usePosizione();
  const [aperto, setAperto] = useState(apertoAllInizio);
  const [testo, setTesto] = useState('');
  const [risultati, setRisultati] = useState<Punto[] | null>(null);
  const [attesa, setAttesa] = useState<'gps' | 'cerca' | null>(null);
  const [messaggio, setMessaggio] = useState<string | null>(null);

  const scegli = (p: Punto) => {
    onScegli(p);
    setAperto(false);
    setTesto('');
    setRisultati(null);
    setMessaggio(null);
  };

  const usaGps = async () => {
    setAttesa('gps');
    setMessaggio(null);
    const esito = await leggiGps();
    setAttesa(null);
    if (esito.ok) scegli(esito.punto);
    else setMessaggio(esito.motivo);
  };

  const cerca = async () => {
    if (testo.trim().length < 3) {
      setMessaggio('Scrivi almeno 3 lettere.');
      return;
    }
    setAttesa('cerca');
    setMessaggio(null);
    const trovati = await cercaIndirizzo(testo);
    setAttesa(null);
    setRisultati(trovati);
    if (trovati.length === 0) setMessaggio('Indirizzo non trovato. Prova ad aggiungere il comune, o scegline uno qui sotto.');
  };

  const salvatoCome = (Object.keys(luoghi) as Luogo[]).find((l) => stessoPunto(luoghi[l], valore));

  return (
    <Card style={{ gap: Spacing.three }}>
      <Pressable
        onPress={() => setAperto(!aperto)}
        accessibilityRole="button"
        accessibilityLabel={`${etichetta}: ${valore.nome}. Tocca per cambiare`}
        accessibilityState={{ expanded: aperto }}>
        <Riga style={{ gap: Spacing.three }}>
          <View style={[stili.iconaPunto, { backgroundColor: t.accentSoft }]}>
            <Icona {...iconaFonte(valore)} size={18} colore="accent" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Testo variante="piccolo" colore="textSecondary">
              {etichetta}
            </Testo>
            <Testo variante="corpoForte" numberOfLines={1}>
              {valore.nome}
            </Testo>
          </View>
          <Testo variante="piccoloForte" colore="accent">
            {aperto ? 'Chiudi' : 'Cambia'}
          </Testo>
        </Riga>
      </Pressable>

      {aperto && (
        <View style={{ gap: Spacing.three }}>
          <Bottone
            testo={attesa === 'gps' ? 'Cerco la posizione…' : 'Usa la mia posizione (GPS)'}
            icona={{ ios: 'location.fill', md: 'my_location' }}
            onPress={() => void usaGps()}
          />

          <Riga style={{ gap: Spacing.two }}>
            <TextInput
              value={testo}
              onChangeText={setTesto}
              onSubmitEditing={() => void cerca()}
              placeholder="Indirizzo o comune, es. Via Roma 10, Pozzuoli"
              placeholderTextColor={t.textSecondary}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel="Cerca un indirizzo"
              style={[stili.campo, { color: t.text, backgroundColor: t.surfaceMuted, fontFamily: Fonts?.sans }]}
            />
            <Pressable
              onPress={() => void cerca()}
              accessibilityRole="button"
              accessibilityLabel="Cerca indirizzo"
              style={[stili.cerca, { backgroundColor: t.text }]}>
              {attesa === 'cerca' ? (
                <ActivityIndicator color={t.background} />
              ) : (
                <Icona ios="magnifyingglass" md="search" size={18} colore="background" />
              )}
            </Pressable>
          </Riga>

          {messaggio && (
            <Testo variante="piccolo" colore="offer">
              {messaggio}
            </Testo>
          )}

          {risultati && risultati.length > 0 && (
            <View style={{ gap: Spacing.one }}>
              {risultati.map((p, i) => (
                <Pressable
                  key={`${p.lat},${p.lng},${i}`}
                  onPress={() => scegli(p)}
                  accessibilityRole="button"
                  style={({ pressed }) => [stili.risultato, { borderColor: t.border }, pressed && { opacity: 0.7 }]}>
                  <Icona {...iconaFonte(p)} size={16} colore="textSecondary" />
                  <Testo style={{ flex: 1 }}>{p.nome}</Testo>
                </Pressable>
              ))}
            </View>
          )}

          {(luoghi.casa || luoghi.lavoro) && (
            <Riga style={{ gap: Spacing.two, flexWrap: 'wrap' }}>
              {luoghi.casa && <Chip testo="Casa" attivo={salvatoCome === 'casa'} onPress={() => scegli(luoghi.casa!)} />}
              {luoghi.lavoro && (
                <Chip testo="Lavoro" attivo={salvatoCome === 'lavoro'} onPress={() => scegli(luoghi.lavoro!)} />
              )}
            </Riga>
          )}

          <View style={{ gap: Spacing.two }}>
            <Testo variante="piccoloForte" colore="textSecondary">
              OPPURE SCEGLI UN COMUNE
            </Testo>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two }}>
              {COMUNI.map((c) => (
                <Chip key={c.nome} testo={c.nome} attivo={stessoPunto(c, valore)} onPress={() => scegli(c)} />
              ))}
            </ScrollView>
          </View>
        </View>
      )}

      {!aperto && (
        <Riga style={{ gap: Spacing.three }}>
          {(['casa', 'lavoro'] as const).map((l) => (
            <Pressable
              key={l}
              onPress={() => salvaLuogo(l, valore)}
              accessibilityRole="button"
              hitSlop={6}>
              <Testo variante="piccoloForte" colore={salvatoCome === l ? 'accent' : 'textSecondary'}>
                {salvatoCome === l ? `✓ È ${l === 'casa' ? 'Casa' : 'Lavoro'}` : `Salva come ${l === 'casa' ? 'Casa' : 'Lavoro'}`}
              </Testo>
            </Pressable>
          ))}
        </Riga>
      )}
    </Card>
  );
}

function iconaFonte(p: Punto) {
  if (p.fonte === 'gps') return { ios: 'location.fill', md: 'my_location' } as const;
  if (p.fonte === 'indirizzo') return { ios: 'mappin.and.ellipse', md: 'pin_drop' } as const;
  return { ios: 'building.2.fill', md: 'location_city' } as const;
}

function stessoPunto(a: Punto | undefined, b: Punto | undefined): boolean {
  return !!a && !!b && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;
}

const stili = StyleSheet.create({
  scheda: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: 12,
    borderRadius: Radius.medium,
    borderWidth: 1,
  },
  iconaPunto: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  campo: { flex: 1, height: 44, borderRadius: Radius.medium, paddingHorizontal: 14, fontSize: 15 },
  cerca: { width: 44, height: 44, borderRadius: Radius.medium, alignItems: 'center', justifyContent: 'center' },
  risultato: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: Radius.small,
    borderWidth: 1,
  },
  inverti: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, marginVertical: -Spacing.two },
});
