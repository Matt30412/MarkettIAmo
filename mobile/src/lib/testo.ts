/** Testo confrontabile: minuscolo, senza accenti né spazi ai bordi. */
export function normalizza(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}
