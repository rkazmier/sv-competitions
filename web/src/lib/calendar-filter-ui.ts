/**
 * Filtry kategorii kalendarza w przeglądarce (SPEC-014 AC-13…AC-16).
 * Bez JavaScriptu rząd pigułek zostaje ukryty (`hidden` z buildu) i widać pełną listę (AC-16).
 */
import { FILTER_ALL, filterResultText, matchesFilter } from './calendar-filter';

export function mountCalendarFilters(root: ParentNode = document): void {
  const filters = root.querySelector<HTMLElement>('[data-calendar-filters]');
  if (!filters) return;
  const chips = [...filters.querySelectorAll<HTMLButtonElement>('[data-filter]')];
  const status = root.querySelector<HTMLElement>('[data-filter-status]');
  const empty = root.querySelector<HTMLElement>('[data-filter-empty]');
  const months = [...root.querySelectorAll<HTMLElement>('[data-month]')];

  function apply(filter: string): void {
    let total = 0;
    for (const month of months) {
      let visible = 0;
      for (const item of month.querySelectorAll<HTMLElement>('[data-filter-key]')) {
        const show = matchesFilter(item.dataset.filterKey ?? '', filter);
        item.hidden = !show;
        if (show) visible += 1;
      }
      // AC-14: nagłówki miesięcy bez wpisów znikają
      month.hidden = visible === 0;
      total += visible;
    }
    for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.filter === filter));
    if (status) status.textContent = filterResultText(total);
    // AC-15: brak wyników → komunikat (w status) i „Pokaż wszystkie”
    if (empty) empty.hidden = total > 0;
  }

  for (const chip of chips) chip.addEventListener('click', () => apply(chip.dataset.filter ?? FILTER_ALL));
  root.querySelector<HTMLButtonElement>('[data-filter-reset]')?.addEventListener('click', () => {
    apply(FILTER_ALL);
    chips.find((chip) => chip.dataset.filter === FILTER_ALL)?.focus();
  });
  filters.hidden = false;
}
