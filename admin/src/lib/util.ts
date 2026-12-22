/** Testo leggibile di un errore: quelli di Supabase sono oggetti semplici, non istanze di Error. */
export function messaggioErrore(err: unknown, ripiego: string): string {
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const { message } = err as { message: unknown };
    if (typeof message === 'string' && message.trim()) return message;
  }
  return ripiego;
}

/** Prezzo in euro. Accetta anche stringhe: i decimali dentro un campo JSON arrivano così. */
export function formattaPrezzo(valore: number | string | null | undefined): string {
  if (valore === null || valore === undefined || valore === '') return '—';
  const numero = Number(valore);
  return Number.isFinite(numero) ? `€ ${numero.toFixed(2).replace('.', ',')}` : '—';
}

/** Link alla pagina giusta della fonte: i lettori PDF dei browser capiscono solo `#page=N`. */
export function linkPagina(url: string, pagina: number | null): string {
  const senzaAncora = url.split('#')[0];
  return pagina ? `${senzaAncora}#page=${pagina}` : url;
}
