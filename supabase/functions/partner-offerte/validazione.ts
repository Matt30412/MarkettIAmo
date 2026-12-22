/**
 * Validazione pura TypeScript per la Edge Function `partner-offerte`.
 * Nessuna dipendenza esterna (compatibile con Deno e Node 22+).
 */

export const MAX_OFFERTE_PER_INVIO = 500;
export const MAX_GIORNI_VALIDITA = 60;
export const MAX_LUNGHEZZA_TESTO = 500;
/** Oltre questo non è un prezzo da supermercato (e la colonna del database non lo conterrebbe). */
export const PREZZO_MASSIMO = 99_999.99;
export const PREZZO_PLAUSIBILE_MIN = 0.05;
export const PREZZO_PLAUSIBILE_MAX = 500;
export const SCONTO_MIN_PERCENTO = 5;
export const SCONTO_MAX_PERCENTO = 70;

export const CAMPI_IMMAGINE_VIETATI = new Set([
  'immagine',
  'image',
  'foto',
  'logo',
  'img',
  'thumb',
  'image_url',
  'immagine_url',
]);

export const INTESTAZIONI_CSV_NOTE = [
  'negozio_id',
  'descrizione',
  'marca',
  'formato',
  'ean',
  'prezzo',
  'prezzo_prima',
  'solo_con_carta',
  'condizioni',
  'valida_dal',
  'valida_al',
  'url_fonte',
  'prodotto_id',
] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HTTPS_URL_RE = /^https:\/\/[^\s]+$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CATENA_ID_RE = /^[a-z0-9-]+$/;

export interface RichiestaPartnerValidata {
  ragione_sociale: string;
  partita_iva: string;
  email_aziendale: string;
  negozi_ids: number[];
  pec: string | null;
  sito_web: string | null;
  telefono: string | null;
  catena_id: string | null;
}

export type EsitoValidazioneRichiesta =
  | { ok: true; dati: RichiestaPartnerValidata }
  | { ok: false; codice: string; errore: string; errori: string[] };

export interface ControlliOfferta {
  prezzo_plausibile: boolean;
  sconto_plausibile: boolean | null;
  date_valide: boolean;
}

export interface OffertaPartnerValidata {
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
}

export type EsitoValidazioneOfferta =
  | { ok: true; offerta: OffertaPartnerValidata; controlli: ControlliOfferta }
  | { ok: false; codice: string; errore: string; errori: string[] };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function trimOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** Testo facoltativo: null se assente o vuoto; aggiunge un errore se non è un testo utilizzabile. */
function testoFacoltativo(item: Record<string, unknown>, campo: string, errori: string[]): string | null {
  const valore = item[campo];
  if (valore === undefined || valore === null) return null;
  if (typeof valore !== 'string') {
    errori.push(`${campo} deve essere una stringa`);
    return null;
  }
  // I caratteri di controllo non servono in un volantino e Postgres rifiuta \u0000.
  const testo = valore.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (testo.length > MAX_LUNGHEZZA_TESTO) {
    errori.push(`${campo} può avere al massimo ${MAX_LUNGHEZZA_TESTO} caratteri`);
    return null;
  }
  return testo === '' ? null : testo;
}

/** Prezzo in euro, senza arrotondare: "1.299" (tre decimali) è quasi sempre un errore di formato. */
function leggiPrezzo(valore: unknown, campo: string, errori: string[]): number | null {
  if (typeof valore !== 'number' || !Number.isFinite(valore) || valore <= 0) {
    errori.push(`${campo} deve essere un numero maggiore di 0`);
    return null;
  }
  if (valore > PREZZO_MASSIMO) {
    errori.push(`${campo} non può superare ${PREZZO_MASSIMO}`);
    return null;
  }
  const arrotondato = round2(valore);
  if (Math.abs(valore - arrotondato) > 1e-9) {
    errori.push(`${campo} può avere al massimo 2 decimali`);
    return null;
  }
  return arrotondato;
}

function isValidHttpsUrl(value: string): boolean {
  if (value.length > 2000 || /[\u0000-\u001f\u007f]/.test(value) || !HTTPS_URL_RE.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function parseIsoDateUtc(value: string): Date | null {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Verifica la Partita IVA italiana (11 cifre + cifra di controllo Luhn/mod10).
 */
export function validaPartitaIva(piva: string): boolean {
  if (typeof piva !== 'string') return false;
  if (!/^[0-9]{11}$/.test(piva)) return false;
  if (piva === '00000000000') return false;

  let sumOddPos = 0;
  let sumEvenPos = 0;
  for (let i = 0; i < 10; i++) {
    const digit = piva.charCodeAt(i) - 48;
    if (i % 2 === 0) {
      sumOddPos += digit;
    } else {
      const doubled = digit * 2;
      sumEvenPos += doubled > 9 ? doubled - 9 : doubled;
    }
  }
  const total = sumOddPos + sumEvenPos;
  const expectedCheck = (10 - (total % 10)) % 10;
  const actualCheck = piva.charCodeAt(10) - 48;
  return expectedCheck === actualCheck;
}

/**
 * Valida il payload di richiesta accesso partner (`POST /richiesta`).
 */
export function validaRichiestaPartner(body: unknown): EsitoValidazioneRichiesta {
  if (!isPlainObject(body)) {
    return {
      ok: false,
      codice: 'VALIDATION_ERROR',
      errore: 'Il corpo della richiesta deve essere un oggetto JSON.',
      errori: ['Il corpo della richiesta deve essere un oggetto JSON.'],
    };
  }

  const errori: string[] = [];

  const ragioneSociale = trimOptionalString(body.ragione_sociale);
  if (!ragioneSociale) {
    errori.push('ragione_sociale è obbligatoria');
  }

  const pivaRaw = typeof body.partita_iva === 'string' ? body.partita_iva.trim() : '';
  if (!validaPartitaIva(pivaRaw)) {
    errori.push('partita_iva non valida (servono 11 cifre con cifra di controllo corretta)');
  }

  const emailRaw =
    typeof body.email_aziendale === 'string' ? body.email_aziendale.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(emailRaw)) {
    errori.push('email_aziendale non valida');
  }

  let pec: string | null = null;
  if (body.pec !== undefined && body.pec !== null && String(body.pec).trim() !== '') {
    if (typeof body.pec !== 'string') {
      errori.push('pec deve essere una stringa');
    } else {
      const pecNorm = body.pec.trim().toLowerCase();
      if (!EMAIL_RE.test(pecNorm)) {
        errori.push('pec non valida');
      } else {
        pec = pecNorm;
      }
    }
  }

  let sitoWeb: string | null = null;
  if (
    body.sito_web !== undefined &&
    body.sito_web !== null &&
    String(body.sito_web).trim() !== ''
  ) {
    if (typeof body.sito_web !== 'string') {
      errori.push('sito_web deve essere una stringa');
    } else {
      const sitoNorm = body.sito_web.trim();
      if (!isValidHttpsUrl(sitoNorm)) {
        errori.push('sito_web deve essere un URL https:// valido');
      } else {
        sitoWeb = sitoNorm;
      }
    }
  }

  let telefono: string | null = null;
  if (body.telefono !== undefined && body.telefono !== null && String(body.telefono).trim() !== '') {
    if (typeof body.telefono !== 'string') {
      errori.push('telefono deve essere una stringa');
    } else {
      telefono = body.telefono.trim();
    }
  }

  let catenaId: string | null = null;
  if (
    body.catena_id !== undefined &&
    body.catena_id !== null &&
    String(body.catena_id).trim() !== ''
  ) {
    if (typeof body.catena_id !== 'string' || !CATENA_ID_RE.test(body.catena_id.trim())) {
      errori.push('catena_id non valido (consentiti solo a-z, 0-9 e -)');
    } else {
      catenaId = body.catena_id.trim();
    }
  }

  const negoziIds: number[] = [];
  if (!Array.isArray(body.negozi_ids) || body.negozi_ids.length === 0) {
    errori.push('negozi_ids deve essere un array non vuoto di interi positivi');
  } else {
    const seen = new Set<number>();
    for (const id of body.negozi_ids) {
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
        errori.push('negozi_ids deve contenere solo interi positivi');
        break;
      }
      if (!seen.has(id)) {
        seen.add(id);
        negoziIds.push(id);
      }
    }
  }

  if (errori.length > 0) {
    return {
      ok: false,
      codice: 'VALIDATION_ERROR',
      errore: errori[0],
      errori,
    };
  }

  return {
    ok: true,
    dati: {
      ragione_sociale: ragioneSociale!,
      partita_iva: pivaRaw,
      email_aziendale: emailRaw,
      negozi_ids: negoziIds,
      pec,
      sito_web: sitoWeb,
      telefono,
      catena_id: catenaId,
    },
  };
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Calcola tutti i controlli non-null per verificare se l'offerta è idonea
 * alla pubblicazione diretta (nessun `false` nei controlli applicabili).
 */
export function tuttiControlliOk(controlli: ControlliOfferta): boolean {
  return (
    controlli.prezzo_plausibile === true &&
    controlli.date_valide === true &&
    (controlli.sconto_plausibile === null || controlli.sconto_plausibile === true)
  );
}

/**
 * Valida una singola offerta partner rispetto alle regole di prodotto,
 * assenza di campi immagine e isolamento sui soli `negoziAutorizzati`.
 */
export function validaOffertaPartner(
  item: unknown,
  negoziAutorizzati: number[],
): EsitoValidazioneOfferta {
  if (!isPlainObject(item)) {
    return {
      ok: false,
      codice: 'VALIDATION_ERROR',
      errore: 'Ogni offerta deve essere un oggetto.',
      errori: ['Ogni offerta deve essere un oggetto.'],
    };
  }

  // 1. Divieto assoluto di campi immagine
  for (const key of Object.keys(item)) {
    if (item[key] !== undefined && CAMPI_IMMAGINE_VIETATI.has(key.toLowerCase())) {
      const msg = `Campo immagine vietato (${key}): le offerte pubblicate non possono contenere immagini.`;
      return {
        ok: false,
        codice: 'IMAGE_FIELDS_FORBIDDEN',
        errore: msg,
        errori: [msg],
      };
    }
  }

  // 2. Verifica negozio_id e isolamento sui negozi autorizzati
  const rawNegozioId = item.negozio_id;
  if (typeof rawNegozioId !== 'number' || !Number.isSafeInteger(rawNegozioId) || rawNegozioId <= 0) {
    const msg = 'negozio_id deve essere un intero positivo.';
    return {
      ok: false,
      codice: 'VALIDATION_ERROR',
      errore: msg,
      errori: [msg],
    };
  }
  if (!negoziAutorizzati.includes(rawNegozioId)) {
    const msg = `Negozio ${rawNegozioId} non autorizzato per questa chiave API.`;
    return {
      ok: false,
      codice: 'FORBIDDEN_STORE',
      errore: msg,
      errori: [msg],
    };
  }

  const errori: string[] = [];

  // 3. Descrizione
  const descrizione = testoFacoltativo(item, 'descrizione', errori);
  if (!descrizione && errori.length === 0) {
    errori.push('descrizione è obbligatoria');
  }

  // 4. Prodotto ID opzionale
  let prodottoId: number | null = null;
  if (item.prodotto_id !== undefined && item.prodotto_id !== null && item.prodotto_id !== '') {
    if (
      typeof item.prodotto_id !== 'number' ||
      !Number.isSafeInteger(item.prodotto_id) ||
      item.prodotto_id <= 0
    ) {
      errori.push('prodotto_id deve essere un intero positivo');
    } else {
      prodottoId = item.prodotto_id;
    }
  }

  // 5. Prezzo e prezzo_prima
  const prezzoValido = leggiPrezzo(item.prezzo, 'prezzo', errori);
  let prezzoPrimaValido: number | null = null;
  if (item.prezzo_prima !== undefined && item.prezzo_prima !== null && item.prezzo_prima !== '') {
    prezzoPrimaValido = leggiPrezzo(item.prezzo_prima, 'prezzo_prima', errori);
    if (prezzoValido !== null && prezzoPrimaValido !== null && prezzoPrimaValido <= prezzoValido) {
      errori.push('prezzo_prima deve essere maggiore di prezzo');
    }
  }

  // 6. solo_con_carta
  let soloConCarta = false;
  if (item.solo_con_carta !== undefined && item.solo_con_carta !== null) {
    if (typeof item.solo_con_carta !== 'boolean') {
      errori.push('solo_con_carta deve essere booleano');
    } else {
      soloConCarta = item.solo_con_carta;
    }
  }

  // 7. Date ISO YYYY-MM-DD
  const dalStr = typeof item.valida_dal === 'string' ? item.valida_dal.trim() : '';
  const alStr = typeof item.valida_al === 'string' ? item.valida_al.trim() : '';
  const dalDate = parseIsoDateUtc(dalStr);
  const alDate = parseIsoDateUtc(alStr);
  if (!dalDate) {
    errori.push('valida_dal deve essere una data ISO valida (YYYY-MM-DD)');
  }
  if (!alDate) {
    errori.push('valida_al deve essere una data ISO valida (YYYY-MM-DD)');
  }
  if (dalDate && alDate && alDate.getTime() < dalDate.getTime()) {
    errori.push('valida_al deve essere uguale o successiva a valida_dal');
  }

  // 8. url_fonte https://
  const urlFonte = typeof item.url_fonte === 'string' ? item.url_fonte.trim() : '';
  if (!isValidHttpsUrl(urlFonte)) {
    errori.push('url_fonte deve iniziare con https:// ed essere un URL valido');
  }

  // 9. Campi testuali opzionali
  const marca = testoFacoltativo(item, 'marca', errori);
  const formato = testoFacoltativo(item, 'formato', errori);
  const ean = testoFacoltativo(item, 'ean', errori);
  const condizioni = testoFacoltativo(item, 'condizioni', errori);

  if (errori.length > 0) {
    return {
      ok: false,
      codice: 'VALIDATION_ERROR',
      errore: errori[0],
      errori,
    };
  }

  // 10. Controlli automatici di qualità
  const prezzo = prezzoValido!;
  const prezzoPlausibile = prezzo >= PREZZO_PLAUSIBILE_MIN && prezzo <= PREZZO_PLAUSIBILE_MAX;

  let scontoPlausibile: boolean | null = null;
  if (prezzoPrimaValido !== null) {
    const pCents = Math.round(prezzo * 100);
    const ppCents = Math.round(prezzoPrimaValido * 100);
    const diff = ppCents - pCents;
    scontoPlausibile =
      diff * 100 >= SCONTO_MIN_PERCENTO * ppCents &&
      diff * 100 <= SCONTO_MAX_PERCENTO * ppCents;
  }

  const diffGiorni = Math.round((alDate!.getTime() - dalDate!.getTime()) / 86_400_000);
  const dateValide = diffGiorni >= 0 && diffGiorni <= MAX_GIORNI_VALIDITA;

  return {
    ok: true,
    offerta: {
      negozio_id: rawNegozioId,
      prodotto_id: prodottoId,
      descrizione: descrizione!,
      marca,
      formato,
      ean,
      prezzo,
      prezzo_prima: prezzoPrimaValido,
      solo_con_carta: soloConCarta,
      condizioni,
      valida_dal: dalStr,
      valida_al: alStr,
      url_fonte: urlFonte,
    },
    controlli: {
      prezzo_plausibile: prezzoPlausibile,
      sconto_plausibile: scontoPlausibile,
      date_valide: dateValide,
    },
  };
}

/**
 * Converte una stringa numerica (anche in formato italiano es. "1,29" o "1.299,50") in number.
 * Se non valida, restituisce la stringa originale così `validaOffertaPartner` produce errore sulla riga.
 */
function parseNumeroCsv(raw: string): number | string | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;

  let normalized = trimmed;
  const hasComma = normalized.includes(',');
  const hasDot = normalized.includes('.');

  if (hasComma && hasDot) {
    // Es. "1.299,50" -> "1299.50" oppure "1,299.50" -> "1299.50"
    if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = normalized.replace(',', '.');
  }

  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return trimmed;
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : trimmed;
}

function parseIntCsv(raw: string, emptyAsNull: boolean): number | string | null {
  const trimmed = raw.trim();
  if (trimmed === '') return emptyAsNull ? null : '';
  if (!/^\d+$/.test(trimmed)) return trimmed;
  return Number(trimmed);
}

function parseBoolCsv(raw: string): boolean | string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'false' || trimmed === '0' || trimmed === 'no' || trimmed === 'falso') {
    return false;
  }
  if (trimmed === 'true' || trimmed === '1' || trimmed === 'si' || trimmed === 'sì' || trimmed === 'yes' || trimmed === 'vero') {
    return true;
  }
  return raw.trim();
}

function detectCsvDelimiter(headerLine: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      if (inQuotes && headerLine[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semicolons++;
    }
  }
  return semicolons > commas ? ';' : ',';
}

function parseCsvRecords(text: string, delimiter: ',' | ';'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let atFieldStart = true;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (atFieldStart && (ch === ' ' || ch === '\t')) {
      continue;
    }

    if (atFieldStart && ch === '"') {
      inQuotes = true;
      atFieldStart = false;
      continue;
    }

    if (ch === delimiter) {
      row.push(field.trim());
      field = '';
      atFieldStart = true;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i++;
      }
      row.push(field.trim());
      field = '';
      atFieldStart = true;
      if (row.some((cell) => cell !== '')) {
        rows.push(row);
      }
      row = [];
      continue;
    }

    atFieldStart = false;
    field += ch;
  }

  if (inQuotes) {
    throw new Error('CSV non valido: virgolette non chiuse.');
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) {
      rows.push(row);
    }
  }

  return rows;
}

/**
 * Parser CSV per offerte partner.
 * Supporta delimitatore `,` o `;`, virgolette RFC-4180, decimali italiani ("1,29") e BOM UTF-8.
 */
export function parseCsvOfferte(csvText: string): Record<string, unknown>[] {
  if (typeof csvText !== 'string') {
    throw new Error('Il contenuto CSV deve essere una stringa.');
  }

  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (cleaned.length === 0) {
    return [];
  }

  const firstNewline = cleaned.search(/\r|\n/);
  const firstLine = firstNewline === -1 ? cleaned : cleaned.slice(0, firstNewline);
  const delimiter = detectCsvDelimiter(firstLine);

  const records = parseCsvRecords(cleaned, delimiter);
  if (records.length === 0) {
    return [];
  }

  const headers = records[0].map((h) => h.trim().toLowerCase());
  if (headers.some((h) => h === '')) {
    throw new Error('Intestazione CSV non valida: nome colonna vuoto.');
  }

  const items: Record<string, unknown>[] = [];
  for (let r = 1; r < records.length; r++) {
    const cells = records[r];
    if (cells.length !== headers.length) {
      throw new Error(
        `Riga CSV ${r + 1}: attese ${headers.length} colonne, trovate ${cells.length}.`,
      );
    }

    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      const col = headers[c];
      const raw = cells[c];

      if (CAMPI_IMMAGINE_VIETATI.has(col)) {
        // Mantiene il campo così validaOffertaPartner lo rifiuta esplicitamente.
        obj[col] = raw;
        continue;
      }

      switch (col) {
        case 'negozio_id':
          obj.negozio_id = parseIntCsv(raw, false);
          break;
        case 'prodotto_id':
          obj.prodotto_id = parseIntCsv(raw, true);
          break;
        case 'prezzo':
          obj.prezzo = parseNumeroCsv(raw);
          break;
        case 'prezzo_prima':
          obj.prezzo_prima = parseNumeroCsv(raw);
          break;
        case 'solo_con_carta':
          obj.solo_con_carta = parseBoolCsv(raw);
          break;
        case 'marca':
        case 'formato':
        case 'ean':
        case 'condizioni':
          obj[col] = raw === '' ? null : raw;
          break;
        default:
          obj[col] = raw;
          break;
      }
    }

    items.push(obj);
  }

  return items;
}
