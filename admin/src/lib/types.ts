export type StatoVolantino =
  | 'scoperto'
  | 'scaricato'
  | 'pagine_pronte'
  | 'in_lettura'
  | 'letto'
  | 'controllato'
  | 'in_revisione'
  | 'pubblicato'
  | 'errore';

export type StatoRiga = 'da_controllare' | 'da_rivedere' | 'approvata' | 'scartata';
export type AbbinamentoRiga = 'alias' | 'automatico' | 'llm' | 'manuale';

export type StatoSegnalazione = 'aperta' | 'in_verifica' | 'confermata' | 'respinta';
export type MotivoSegnalazione =
  | 'prezzo'
  | 'prodotto'
  | 'date'
  | 'carta_fedelta'
  | 'non_trovato'
  | 'link_fonte'
  | 'altro';

export type StatoPartner = 'in_attesa' | 'in_verifica' | 'verificato' | 'sospeso' | 'rifiutato';
export type LivelloFiducia = 'revisione_obbligatoria' | 'pubblicazione_diretta';
export type MetodoVerifica =
  | 'visura_camerale'
  | 'pec'
  | 'dominio_dns'
  | 'chiamata_negozio'
  | 'contratto_firmato';

export type StatoInvioPartner = 'in_attesa' | 'approvata' | 'pubblicata' | 'rifiutata';

export interface Catena {
  id: string;
  nome: string;
  sito: string | null;
  pagina_volantini: string | null;
  attiva: boolean;
}

export interface Gruppo {
  id: number;
  nome: string;
  unita: 'kg' | 'l' | 'pz';
}

export interface Prodotto {
  id: number;
  gruppo_id: number;
  marca: string | null;
  nome: string;
  quantita: number;
  formato: string;
  ean: string | null;
  gruppo?: Gruppo;
}

export interface Negozio {
  id: number;
  catena_id: string;
  zona_volantino_id: number | null;
  nome: string;
  indirizzo: string | null;
  comune: string;
  fonte_anagrafica: string;
  id_esterno: string | null;
  attivo: boolean;
}

export interface Volantino {
  id: number;
  catena_id: string;
  zona_volantino_id: number | null;
  titolo: string | null;
  url_fonte: string;
  url_pdf: string | null;
  hash_pdf: string | null;
  valido_dal: string | null;
  valido_al: string | null;
  stato: StatoVolantino;
  errore: string | null;
  tentativi: number;
  scoperto_il: string;
  pubblicato_il: string | null;
}

export interface VerificaSecondaria {
  modello?: string;
  provider?: string;
  confidenza?: number;
  nome_letto?: string | null;
  marca_letta?: string | null;
  formato_letto?: string | null;
  prezzo?: number | null;
  prezzo_prima?: number | null;
  solo_con_carta?: boolean | null;
  differenze?: string[];
  accordo?: boolean;
  note?: string | null;
}

export type ControlliMap = Record<string, boolean | null>;

export interface CodaRevisioneRiga {
  id: number;
  pagina_id: number;
  nome_letto: string | null;
  marca_letta: string | null;
  formato_letto: string | null;
  prezzo: number | null;
  prezzo_prima: number | null;
  prezzo_unitario_letto: number | null;
  solo_con_carta: boolean | null;
  valido_dal: string | null;
  valido_al: string | null;
  riquadro: number[] | null;
  modello: string;
  provider: string | null;
  confidenza: number | null;
  controlli: ControlliMap;
  verifica_secondaria: VerificaSecondaria | null;
  prodotto_id: number | null;
  abbinamento: AbbinamentoRiga | null;
  stato: StatoRiga;
  pagina_numero: number;
  percorso_immagine: string;
  volantino_id: number;
  catena_id: string;
  volantino_titolo: string | null;
  url_fonte: string;
  volantino_dal: string | null;
  volantino_al: string | null;
}

export interface CodaSegnalazione {
  id: number;
  creata_il: string;
  stato: StatoSegnalazione;
  motivo: MotivoSegnalazione;
  nota: string | null;
  prezzo_visto: number | null;
  offerta_id: number;
  catena_id: string;
  descrizione: string;
  prezzo: number;
  url_fonte: string;
  pagina_volantino: number | null;
  segnalazioni_aperte: number;
}

export interface PartnerSupermercato {
  id: number;
  ragione_sociale: string;
  partita_iva: string;
  email_aziendale: string;
  pec: string | null;
  sito_web: string | null;
  telefono: string | null;
  catena_id: string | null;
  stato: StatoPartner;
  livello_fiducia: LivelloFiducia;
  metodo_verifica: MetodoVerifica | null;
  codice_verifica: string;
  note_verifica: string | null;
  verificato_da: string | null;
  verificato_il: string | null;
  creato_il: string;
}

export interface PartnerNegozio {
  partner_id: number;
  negozio_id: number;
  approvato: boolean;
  approvato_da: string | null;
  approvato_il: string | null;
  negozio?: Negozio;
}

export interface ChiaveApiPartner {
  id: number;
  partner_id: number;
  nome: string;
  prefisso: string;
  hash_chiave: string;
  attiva: boolean;
  scade_il: string | null;
  ultimo_uso_il: string | null;
  creata_da: string | null;
  creata_il: string;
  revocata_da: string | null;
  revocata_il: string | null;
}

export interface CodaInvioPartner {
  id: number;
  partner_id: number;
  negozio_id: number;
  prodotto_id: number | null;
  descrizione: string;
  marca: string | null;
  formato: string | null;
  ean: string | null;
  prezzo: number;
  prezzo_prima: number | null;
  solo_con_carta: boolean;
  condizioni: string | null;
  valida_dal: string;
  valida_al: string;
  url_fonte: string;
  controlli: ControlliMap;
  stato: StatoInvioPartner;
  motivo_rifiuto: string | null;
  creato_il: string;
  ragione_sociale: string;
  partita_iva: string;
  livello_fiducia: LivelloFiducia;
  negozio_nome: string;
  catena_id: string;
  comune: string;
}

export interface OffertaPubblicata {
  id: number;
  riga_id: number | null;
  volantino_id: number | null;
  catena_id: string;
  prodotto_id: number;
  descrizione: string;
  prezzo: number;
  prezzo_prima: number | null;
  solo_con_carta: boolean;
  condizioni: string | null;
  valida_dal: string;
  valida_al: string;
  url_fonte: string;
  pagina_volantino: number | null;
  origine: 'volantino' | 'partner_api' | 'manuale';
  partner_id: number | null;
  negozio_id: number | null;
  nascosta: boolean;
  pubblicata_il: string;
}

export type AdminTab = 'dashboard' | 'revisione' | 'segnalazioni' | 'partner';
