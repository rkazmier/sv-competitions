/**
 * Odczyt wartości tokenu z treści `tokens.css` — dla miejsc, które nie przyjmują zmiennych CSS
 * (np. `<meta name="theme-color">`), żeby kolor nie był powielany poza `tokens.css` (SPEC-014 AC-5).
 */
export function cssTokenValue(css: string, name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (!match) throw new Error(`Brak tokenu --${name}`);
  return match[1].trim();
}
