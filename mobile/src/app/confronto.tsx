import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { LinkFonte } from '@/components/link-fonte';
import { AvvisoDati, Badge, Bottone, Card, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { DatiCatalogo, VoceLista } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { gruppo, prodotto } from '@/lib/catalogo';
import { confrontaLista, type PianoNegozio, type PianoSplit, type RigaConfronto } from '@/lib/confronto';
import { distanza, euro } from '@/lib/formato';
import { apriPercorso } from '@/lib/mappe';
import { etichettaArea } from '@/lib/posizione';
import { useCatalogo } from '@/state/catalogo';
import { useLista } from '@/state/lista';
import { usePosizione } from '@/state/posizione';
import { useRisparmio } from '@/state/risparmio';

/** "Quanto spendo e dove?": totale della lista per negozio e, se conviene, la spesa divisa in due. */
export default function ConfrontoScreen() {
  const t = useTheme();
  const { voci, conCarta, setConCarta } = useLista();
  const { dati } = useCatalogo();
  const { area, fermateMax, costoKm } = usePosizione();
  const risultato = useMemo(
    () => confrontaLista(dati, voci, { conCarta, fermateMax, costoKm }),
    [dati, voci, conCarta, fermateMax, costoKm],
  );
  const sulTragitto = area.tipo === 'tragitto';
  const { migliore, split, vociSenzaPrezzo } = risultato;
  const altri = risultato.negozi.slice(1);

  if (voci.length === 0 || !migliore) {
    return (
      <Schermata>
        <Testo colore="textSecondary">
          {voci.length === 0
            ? 'Aggiungi qualche prodotto alla lista per vedere il confronto.'
            : sulTragitto
              ? 'Nessun supermercato lungo questo tragitto. Prova ad accettare una deviazione più lunga.'
              : 'Nessun supermercato in questo raggio. Prova ad allargarlo o a cambiare punto di partenza.'}
        </Testo>
        <Bottone testo="Cambia posizione" tipo="secondario" onPress={() => router.push('/posizione')} />
      </Schermata>
    );
  }

  return (
    <Schermata>
      <Pressable
        onPress={() => router.push('/posizione')}
        accessibilityRole="button"
        accessibilityLabel={`Area: ${etichettaArea(area)}. Tocca per cambiare`}>
        <Riga style={{ justifyContent: 'space-between' }}>
          <Riga style={{ gap: 6, flex: 1 }}>
            <Icona
              ios={sulTragitto ? 'car.fill' : 'location.fill'}
              md={sulTragitto ? 'directions_car' : 'location_on'}
              size={14}
              colore="accent"
            />
            <Testo variante="piccoloForte" colore="textSecondary" numberOfLines={1} style={{ flexShrink: 1 }}>
              {etichettaArea(area)}
            </Testo>
          </Riga>
          <Testo variante="piccoloForte" colore="accent">
            {risultato.negozi.length} {sulTragitto ? 'sul tragitto' : 'vicini'} · Cambia
          </Testo>
        </Riga>
      </Pressable>

      <Card style={stili.interruttore}>
        <View style={{ flex: 1, gap: 2 }}>
          <Testo variante="corpoForte">Includi offerte con carta fedeltà</Testo>
          <Testo variante="piccolo" colore="textSecondary">
            Attiva se hai le carte dei supermercati della zona.
          </Testo>
        </View>
        <Switch
          value={conCarta}
          onValueChange={setConCarta}
          trackColor={{ true: t.accent, false: t.surfaceMuted }}
          accessibilityLabel="Includi offerte con carta fedeltà"
        />
      </Card>

      <Card style={[stili.vincitore, { borderColor: t.accent }]}>
        <Badge testo="UN SOLO NEGOZIO: IL PIÙ CONVENIENTE" tipo="sticker" />
        <IntestazionePiano piano={migliore} />
        <Riga style={{ gap: Spacing.four }}>
          <Cifra etichetta="Spendi" valore={euro(migliore.totale)} grande />
          <Cifra etichetta="Risparmi" valore={euro(migliore.risparmio)} colore="accent" grande />
        </Riga>
        <NotaTotale piano={migliore} voci={voci.length} />
        <AzioniPiano piano={migliore} dati={dati} />
        <DettaglioRighe righe={migliore.righe} dati={dati} />
      </Card>

      {split && <CardSplit split={split} dati={dati} />}

      {vociSenzaPrezzo.length > 0 && (
        <Card tono="surfaceMuted" style={{ gap: Spacing.one }}>
          <Testo variante="piccoloForte">Senza prezzo in zona questa settimana</Testo>
          <Testo variante="piccolo" colore="textSecondary">
            {vociSenzaPrezzo.map((v) => nomeVoce(dati, v)).join(', ')}: nessun volantino vicino li ha in offerta, quindi
            non li contiamo nei totali.
          </Testo>
        </Card>
      )}

      {altri.length > 0 && (
        <View style={{ gap: Spacing.two }}>
          <Testo variante="sottotitolo">Gli altri negozi vicini</Testo>
          {altri.map((r, i) => (
            <AltroNegozio key={r.negozio.id} piano={r} posizione={i + 2} migliore={migliore} dati={dati} />
          ))}
        </View>
      )}

      <Testo variante="piccolo" colore="textSecondary">
        {sulTragitto
          ? `I totali includono solo la strada in più rispetto al tuo tragitto (circa ${euro(costoKm)} per km).`
          : `I totali includono il viaggio di andata e ritorno (circa ${euro(costoKm)} per km di strada).`}{' '}
        I prodotti che un negozio non ha in offerta sono contati al prezzo pieno medio della zona e segnati come
        stimati.
      </Testo>
      <AvvisoDati testo={dati.disclaimer.testo} />
    </Schermata>
  );
}

function CardSplit({ split, dati }: { split: PianoSplit; dati: DatiCatalogo }) {
  const t = useTheme();
  const [a, b] = split.tappe;
  return (
    <Card style={[stili.vincitore, { borderColor: t.sticker }]}>
      <Badge testo={`DIVIDI IN DUE: ALTRI ${euro(split.vantaggio)} IN TASCA`} tipo="risparmio" />
      <Testo variante="sottotitolo">
        {a.catena.nome} + {b.catena.nome}
      </Testo>
      <Riga style={{ gap: Spacing.four }}>
        <Cifra etichetta="Spendi" valore={euro(split.totale)} grande />
        <Cifra etichetta="Risparmi" valore={euro(split.risparmio)} colore="accent" grande />
      </Riga>
      <Testo variante="piccolo" colore="textSecondary">
        {dati.arrivo
          ? `${split.km > 0 ? `${distanza(split.km)} di strada in più` : 'Entrambi sulla tua strada'} (${euro(split.costoViaggio)} di benzina).`
          : `Giro di circa ${distanza(split.km)} (${euro(split.costoViaggio)} di benzina).`}{' '}
        Conviene rispetto al solo negozio più conveniente, anche contando la strada in più.
      </Testo>
      <Bottone
        testo="Fai il giro: 2 fermate"
        icona={{ ios: 'arrow.triangle.turn.up.right.circle.fill', md: 'route' }}
        onPress={() =>
          apriPercorso(dati.posizione, [a.negozio, b.negozio], dati.arrivo ?? dati.posizione)
        }
      />
      {split.tappe.map((tappa, i) => (
        <View key={tappa.negozio.id} style={[stili.tappa, { borderTopColor: t.border }]}>
          <Testo variante="piccoloForte" colore="textSecondary">
            TAPPA {i + 1}
          </Testo>
          <IntestazionePiano piano={tappa} />
          <Testo variante="piccolo" colore="textSecondary">
            {tappa.righe.length} {tappa.righe.length === 1 ? 'prodotto' : 'prodotti'} · {euro(tappa.totale)}
          </Testo>
          <AzioniPiano piano={tappa} dati={dati} />
          <DettaglioRighe righe={tappa.righe} dati={dati} />
        </View>
      ))}
    </Card>
  );
}

function IntestazionePiano({ piano }: { piano: PianoNegozio }) {
  return (
    <View style={{ gap: 2 }}>
      <Testo variante="titolo">{piano.catena.nome}</Testo>
      <Testo colore="textSecondary">
        {piano.negozio.nome ?? piano.negozio.zona} · {doveSta(piano)}
      </Testo>
    </View>
  );
}

/** "1,7 km da te" vicino a casa; sul tragitto "sulla tua strada" o "+2,1 km di deviazione". */
function doveSta(piano: PianoNegozio): string {
  const dev = piano.negozio.deviazioneKm;
  if (dev === undefined) return `${distanza(piano.negozio.distanzaKm)} da te`;
  return dev < 0.3 ? 'sulla tua strada' : `+${distanza(dev)} di deviazione`;
}

function NotaTotale({ piano, voci }: { piano: PianoNegozio; voci: number }) {
  const parti = [`${piano.trovate}/${voci} prodotti in offerta`];
  if (piano.stimate > 0) {
    parti.push(
      `${euro(piano.totaleStimato)} stimati per ${piano.stimate} ${piano.stimate === 1 ? 'prodotto' : 'prodotti'} fuori volantino`,
    );
  }
  parti.push(`benzina ${euro(piano.costoViaggio)}`);
  return (
    <Testo variante="piccolo" colore="textSecondary">
      {parti.join(' · ')}
    </Testo>
  );
}

/** "Portami lì" e "Ho fatto la spesa qui" (con conferma e annulla). */
function AzioniPiano({ piano, dati }: { piano: PianoNegozio; dati: DatiCatalogo }) {
  const { registra, annulla } = useRisparmio();
  const [registrata, setRegistrata] = useState<{ id: string; risparmio: number } | null>(null);
  const comprabile = piano.trovate > 0;

  return (
    <View style={{ gap: Spacing.two }}>
      <Bottone
        testo="Portami lì"
        icona={{ ios: 'location.fill', md: 'near_me' }}
        onPress={() =>
          // Sul tragitto: navigazione fino all'arrivo con la fermata; vicino a casa: dritti al negozio.
          dati.arrivo
            ? apriPercorso(dati.posizione, [piano.negozio], dati.arrivo)
            : apriPercorso(dati.posizione, [], piano.negozio)
        }
      />
      {registrata ? (
        <Riga style={{ justifyContent: 'space-between' }}>
          <Testo variante="piccoloForte" colore="accent" style={{ flex: 1 }}>
            Spesa registrata: {euro(registrata.risparmio)} risparmiati
          </Testo>
          <Pressable
            onPress={() => {
              annulla(registrata.id);
              setRegistrata(null);
            }}
            accessibilityRole="button"
            hitSlop={8}>
            <Testo variante="piccoloForte" colore="textSecondary">
              Annulla
            </Testo>
          </Pressable>
        </Riga>
      ) : (
        comprabile && (
          <Bottone
            testo="Ho fatto la spesa qui"
            tipo="secondario"
            icona={{ ios: 'checkmark.circle', md: 'check_circle' }}
            onPress={() => {
              const spesa = registra(piano);
              if (spesa) setRegistrata({ id: spesa.id, risparmio: spesa.risparmio });
            }}
          />
        )
      )}
    </View>
  );
}

function Cifra({
  etichetta,
  valore,
  colore = 'text',
  grande = false,
}: {
  etichetta: string;
  valore: string;
  colore?: 'text' | 'accent' | 'textSecondary';
  grande?: boolean;
}) {
  return (
    <View>
      <Testo variante="piccolo" colore="textSecondary">
        {etichetta}
      </Testo>
      <Testo variante={grande ? 'prezzoGrande' : 'prezzo'} colore={colore}>
        {valore}
      </Testo>
    </View>
  );
}

function AltroNegozio({
  piano: r,
  posizione,
  migliore,
  dati,
}: {
  piano: PianoNegozio;
  posizione: number;
  migliore: PianoNegozio;
  dati: DatiCatalogo;
}) {
  const [aperto, setAperto] = useState(false);
  const { voci } = useLista();
  const differenza = r.totaleConViaggio - migliore.totaleConViaggio;

  return (
    <Card style={{ gap: Spacing.three }}>
      <Pressable onPress={() => setAperto(!aperto)} accessibilityRole="button" accessibilityState={{ expanded: aperto }}>
        <Riga style={{ gap: Spacing.three }}>
          <Testo variante="sottotitolo" colore="textSecondary" style={stili.posizione}>
            {posizione}
          </Testo>
          <View style={{ flex: 1, gap: 2 }}>
            <Testo variante="corpoForte">{r.catena.nome}</Testo>
            <Testo variante="piccolo" colore="textSecondary">
              {r.negozio.nome ?? r.negozio.zona} · {doveSta(r)} · {r.trovate}/{voci.length} in offerta
            </Testo>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Testo variante="prezzo">{euro(r.totale)}</Testo>
            <Testo variante="piccolo" colore="textSecondary">
              {differenza > 0 ? `+${euro(differenza)} con il viaggio` : 'come il migliore'}
            </Testo>
          </View>
          <Icona
            ios={aperto ? 'chevron.up' : 'chevron.down'}
            md={aperto ? 'expand_less' : 'expand_more'}
            size={14}
            colore="textSecondary"
          />
        </Riga>
      </Pressable>
      {aperto && (
        <>
          <NotaTotale piano={r} voci={voci.length} />
          <AzioniPiano piano={r} dati={dati} />
          <DettaglioRighe righe={r.righe} dati={dati} />
        </>
      )}
    </Card>
  );
}

/** Per ogni voce: l'offerta scelta in questo negozio, o il prezzo stimato se fuori volantino. */
function DettaglioRighe({ righe, dati }: { righe: RigaConfronto[]; dati: DatiCatalogo }) {
  const t = useTheme();
  return (
    <View style={[stili.dettaglio, { borderTopColor: t.border }]}>
      {righe.map((r) => (
        <Riga key={r.voce.id} style={{ alignItems: 'flex-start', gap: Spacing.three }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Testo variante="piccoloForte" colore={r.offerta ? 'text' : 'textSecondary'}>
              {r.voce.confezioni} × {r.prodotto ? nomeProdotto(r) : nomeVoce(dati, r.voce)}
            </Testo>
            <Riga style={{ flexWrap: 'wrap', gap: Spacing.two }}>
              {r.offerta && <LinkFonte offerta={r.offerta} />}
              {r.offerta?.soloConCarta && (
                <Testo variante="piccoloForte" colore="card">
                  Con carta
                </Testo>
              )}
              {r.stato === 'stimata' && (
                <Testo variante="piccolo" colore="textSecondary">
                  fuori volantino, prezzo stimato
                </Testo>
              )}
            </Riga>
          </View>
          <Testo variante="piccoloForte" colore={r.stato === 'stimata' ? 'textSecondary' : 'text'}>
            {r.stato === 'stimata' ? '≈ ' : ''}
            {euro(r.costo)}
          </Testo>
        </Riga>
      ))}
    </View>
  );
}

function nomeProdotto(r: RigaConfronto): string {
  const p = r.prodotto!;
  return `${p.marca ? `${p.marca} ` : ''}${p.nome}, ${p.formato}`;
}

function nomeVoce(dati: DatiCatalogo, voce: VoceLista): string {
  if (voce.tipo === 'prodotto') {
    const p = prodotto(dati, voce.prodottoId);
    return p ? `${p.marca ? `${p.marca} ` : ''}${p.nome}` : 'Prodotto';
  }
  const g = gruppo(dati, voce.gruppoId);
  return g ? `${g.nome} (qualsiasi marca)` : 'Categoria';
}

const stili = StyleSheet.create({
  interruttore: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  vincitore: { gap: Spacing.three, borderWidth: 2 },
  tappa: { gap: Spacing.two, borderTopWidth: 1, paddingTop: Spacing.three },
  posizione: { width: 24, textAlign: 'center' },
  dettaglio: { gap: Spacing.two, borderTopWidth: 1, paddingTop: Spacing.three },
});
