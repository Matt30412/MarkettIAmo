import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LinkFonte } from '@/components/link-fonte';
import { RigaOfferta } from '@/components/riga-offerta';
import { SegnalaModal } from '@/components/segnala-modal';
import { AvvisoDati, Badge, Bottone, Card, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { Offerta } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import {
  catena,
  gruppo,
  negozioPerOfferta,
  offerteAttive,
  offerteDelProdotto,
  prezzoPerUnita,
  prodottiDelGruppo,
  prodotto,
} from '@/lib/catalogo';
import { IconaCategoria } from '@/lib/categorie-ui';
import { distanza, euro, prezzoUnitario, sconto, validita } from '@/lib/formato';
import { apriInMappe } from '@/lib/mappe';
import { type EsitoSegnalazione, useCatalogo } from '@/state/catalogo';
import { useLista } from '@/state/lista';

/** Scheda prodotto: prezzo per negozio, alternative equivalenti, aggiunta alla lista e segnalazione. */
export default function ProdottoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { dati } = useCatalogo();
  const { aggiungi, trova } = useLista();
  const [offertaDaSegnalare, setOffertaDaSegnalare] = useState<Offerta | null>(null);
  const [esitiSegnalazione, setEsitiSegnalazione] = useState<Record<string, string>>({});

  const p = prodotto(dati, id);

  if (!p) {
    return (
      <Schermata>
        <Testo>Prodotto non trovato.</Testo>
      </Schermata>
    );
  }

  const g = gruppo(dati, p.gruppoId);
  const offerte = offerteDelProdotto(dati, p.id);
  const alternative = g
    ? offerteAttive(dati)
        .filter((o) => o.prodottoId !== p.id && prodottiDelGruppo(dati, g.id).some((x) => x.id === o.prodottoId))
        .sort((a, b) => prezzoPerUnita(dati, a) - prezzoPerUnita(dati, b))
        .slice(0, 4)
    : [];

  const inLista = trova({ prodottoId: p.id });
  const gruppoInLista = g ? trova({ gruppoId: g.id }) : undefined;

  const registraEsito = (offertaId: string, esito: EsitoSegnalazione) => {
    setEsitiSegnalazione((prev) => ({ ...prev, [offertaId]: esito.messaggio }));
  };

  return (
    <Schermata>
      <Stack.Screen options={{ title: p.marca || p.nome }} />

      <Riga style={{ gap: Spacing.three, alignItems: 'flex-start' }}>
        <IconaCategoria categoria={g?.id ?? p.gruppoId} size={48} />
        <View style={{ flex: 1, gap: Spacing.half }}>
          {g && (
            <Testo variante="piccoloForte" colore="textSecondary">
              {g.nome.toUpperCase()}
            </Testo>
          )}
          <Testo variante="titolo">
            {p.marca ? `${p.marca} ` : ''}
            {p.nome}
          </Testo>
          <Testo colore="textSecondary">{p.formato}</Testo>
        </View>
      </Riga>

      <View style={{ gap: Spacing.two }}>
        {inLista ? (
          <Riga>
            <Icona ios="checkmark.circle.fill" md="check_circle" colore="accent" />
            <Testo colore="accent" variante="corpoForte">
              È nella tua lista ({inLista.confezioni} conf.)
            </Testo>
          </Riga>
        ) : (
          <Bottone
            testo="Aggiungi alla mia lista"
            icona={{ ios: 'plus', md: 'add' }}
            onPress={() => aggiungi({ tipo: 'prodotto', prodottoId: p.id })}
          />
        )}
        {g && !gruppoInLista && (
          <Bottone
            testo={`Va bene qualsiasi marca di ${g.nome.toLowerCase()}`}
            tipo="secondario"
            onPress={() => aggiungi({ tipo: 'gruppo', gruppoId: g.id })}
          />
        )}
      </View>

      <View style={{ gap: Spacing.two }}>
        <Testo variante="sottotitolo">Dove è in offerta</Testo>
        {offerte.length === 0 ? (
          <Card>
            <Testo colore="textSecondary">
              Questa settimana non risulta in offerta nei negozi vicini.
            </Testo>
          </Card>
        ) : (
          offerte.map((o, i) => (
            <PrezzoNegozio
              key={o.id}
              offerta={o}
              migliore={i === 0}
              messaggioSegnalazione={esitiSegnalazione[o.id]}
              onSegnala={() => setOffertaDaSegnalare(o)}
            />
          ))
        )}
      </View>

      {alternative.length > 0 && g && (
        <View style={{ gap: Spacing.two }}>
          <Testo variante="sottotitolo">
            Alternative più convenienti al {g.unita === 'pz' ? 'pezzo' : g.unita}
          </Testo>
          {alternative.map((o) => (
            <RigaOfferta key={o.id} offerta={o} />
          ))}
        </View>
      )}

      <AvvisoDati testo={dati.disclaimer.testo} />

      <SegnalaModal
        offerta={offertaDaSegnalare}
        visibile={offertaDaSegnalare !== null}
        onChiudi={() => setOffertaDaSegnalare(null)}
        onInviata={(esito) => {
          if (offertaDaSegnalare) {
            registraEsito(offertaDaSegnalare.id, esito);
          }
        }}
      />
    </Schermata>
  );
}

function PrezzoNegozio({
  offerta,
  migliore,
  messaggioSegnalazione,
  onSegnala,
}: {
  offerta: Offerta;
  migliore: boolean;
  messaggioSegnalazione?: string;
  onSegnala: () => void;
}) {
  const { dati } = useCatalogo();
  const t = useTheme();
  const p = prodotto(dati, offerta.prodottoId);
  if (!p) return null;

  const nomeCatena = catena(dati, offerta.catenaId)?.nome ?? offerta.catenaId;
  const negozio = negozioPerOfferta(dati, offerta);
  const unita = gruppo(dati, p.gruppoId)?.unita ?? 'pz';
  const percentuale = sconto(offerta.prezzo, offerta.prezzoPrima);

  return (
    <Card style={[{ gap: Spacing.three }, migliore && [stili.migliore, { borderColor: t.accent }]]}>
      <Riga style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: Spacing.half }}>
          <Riga style={{ flexWrap: 'wrap', gap: Spacing.one }}>
            {migliore && <Badge testo="Prezzo più basso" tipo="sticker" />}
            {offerta.origine === 'partner_api' && <Badge testo="Prezzo diretto" tipo="diretto" />}
          </Riga>
          <Testo variante="corpoForte">{nomeCatena}</Testo>
          <Testo variante="piccolo" colore="textSecondary">
            {negozio ? `${negozio.nome ?? negozio.zona} · ${distanza(negozio.distanzaKm)} · ` : ''}
            {validita(offerta.validaDal, offerta.validaAl)}
          </Testo>
          {offerta.condizioni && (
            <Testo variante="piccolo" colore="textSecondary">
              {offerta.condizioni}
            </Testo>
          )}
          {offerta.soloConCarta && <Badge testo="Solo con carta fedeltà" tipo="carta" />}
        </View>
        <View style={{ alignItems: 'flex-end', gap: Spacing.half }}>
          <Testo variante="prezzoGrande">{euro(offerta.prezzo)}</Testo>
          <Riga style={{ gap: Spacing.one }}>
            {offerta.prezzoPrima !== undefined && (
              <Testo variante="piccolo" colore="textSecondary" style={{ textDecorationLine: 'line-through' }}>
                {euro(offerta.prezzoPrima)}
              </Testo>
            )}
            {percentuale && <Badge testo={percentuale} tipo="sconto" />}
          </Riga>
          <Testo variante="piccolo" colore="textSecondary">
            {prezzoUnitario(prezzoPerUnita(dati, offerta), unita)}
          </Testo>
        </View>
      </Riga>

      <Riga style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.two }}>
        {negozio && (
          <Bottone
            testo="Apri in Mappe"
            tipo="secondario"
            icona={{ ios: 'map', md: 'map' }}
            onPress={() => apriInMappe(negozio, nomeCatena)}
          />
        )}
        {messaggioSegnalazione ? (
          <Testo variante="piccolo" colore="accent" style={{ flex: 1 }}>
            {messaggioSegnalazione}
          </Testo>
        ) : (
          <Bottone
            testo="Segnala errore"
            tipo="secondario"
            icona={{ ios: 'flag', md: 'flag' }}
            onPress={onSegnala}
          />
        )}
      </Riga>

      <Riga style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.two }}>
        <Testo variante="piccolo" colore="textSecondary" style={{ flex: 1 }}>
          {offerta.fonte}
        </Testo>
        <LinkFonte offerta={offerta} esteso />
      </Riga>
    </Card>
  );
}

const stili = StyleSheet.create({
  migliore: { borderWidth: 2 },
});
