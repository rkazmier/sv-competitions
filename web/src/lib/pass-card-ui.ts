/**
 * Karta karnetu w ciemnym pasmie `/konto/` (SPEC-014 §6.10, AC-24…AC-28) — wypełnia `[data-pass-card]`.
 * Logika: lib/pass-card.ts. Nazwy z bazy trafiają do DOM tylko przez `textContent`.
 */
import { othersText, passCardView, pickCardPass } from './pass-card';
import type { UserPass } from './offer';

const el = <T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string) => root.querySelector<T>(selector)!;

/** Aktywne uprawnienia → karta: najwcześniej wygasające (AC-25) albo stan „Brak aktywnego karnetu” (AC-28). */
export function renderPassCard(active: readonly UserPass[]): void {
  const card = document.querySelector<HTMLElement>('[data-pass-card]');
  if (!card) return;
  const { pass, others } = pickCardPass(active);
  el(card, '[data-pass-details]').hidden = !pass;
  el(card, '[data-pass-none]').hidden = Boolean(pass);
  card.removeAttribute('aria-busy');
  if (!pass) return;

  const view = passCardView(pass);
  el(card, '[data-pass-name]').textContent = view.name;
  const count = el(card, '[data-pass-count]');
  const meter = el(card, '[data-pass-meter]');
  count.hidden = meter.hidden = !view.meter;
  if (view.meter) {
    count.textContent = view.meter.text;
    meter.querySelectorAll('span').forEach((segment, index) => segment.toggleAttribute('data-on', index < view.meter!.filled));
  }
  const kind = el(card, '[data-pass-kind]');
  kind.hidden = !view.kindText;
  kind.textContent = view.kindText ?? '';
  el(card, '[data-pass-valid]').textContent = view.validTo;
  const more = el<HTMLAnchorElement>(card, '[data-pass-others]');
  more.hidden = others === 0;
  more.textContent = others ? othersText(others) : '';
}

/** Błąd wczytania uprawnień: karta zostaje z samym kodem QR (komunikat błędu jest w jasnej sekcji niżej). */
export function renderPassCardError(): void {
  document.querySelector('[data-pass-card]')?.removeAttribute('aria-busy');
}
