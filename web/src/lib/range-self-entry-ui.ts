/**
 * Wyspa samodzielnego wpisu Prowadzącego w `/panel/ksiazka/?tryb=samodzielny` (SPEC-016 US-1, US-2: AC-4…AC-11).
 * Kroki: (ostrzeżenie o dzisiejszym wpisie, AC-5) → uprawnienie (`self_entry_passes`, AC-6, AC-7) → podpis z Prowadzącym
 * = ja, bez „Zmień” (AC-8) → zapis `create_self_range_log_entry` (AC-9, AC-10) → potwierdzenie (AC-11).
 * Kopie komponentów kroku uprawnienia i podpisu z wpisu Obsługi (lib/range-entry-ui.ts). Tekst z bazy — tylko `textContent`.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { t } from '../i18n';
import { todayInWarsaw } from './calendar';
import { requireSelfEntry } from './panel';
import { blockNames, loadRangeBlocks } from './pass-blocking';
import { entryTime, passEffect, type EntryPass } from './range-entry';
import type { MyRangeEntry } from './range-history';
import { isSelfEntryLost, selfSaveErrorKey, todayOwnEntry } from './range-self-entry';
import { entryDateTime, permitOrAddress, signaturePath, type EntryPerson } from './range-sign';
import { mountSignaturePad, saveSelfRangeEntry } from './range-sign-ui';

function query<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Brak elementu ${selector}`);
  return element;
}

const ENTRY_COLUMNS = 'full_name, permit_number, permit_authority, address';

export async function mountSelfEntry(root: HTMLElement): Promise<void> {
  const loading = query(root, '[data-self-loading]');
  const lost = query(root, '[data-self-lost]');
  const today = query(root, '[data-self-today]');
  const passStep = query(root, '[data-self-pass]');
  const passesBox = query(passStep, '[data-self-passes]');
  const passList = query(passStep, '[data-self-pass-list]');
  const passesError = query(passStep, '[data-self-passes-error]');
  const noPass = query(passStep, '[data-self-no-pass]');
  const blocked = query(passStep, '[data-self-blocked]');
  const next = query<HTMLButtonElement>(passStep, '[data-self-next]');
  const sign = query(root, '[data-self-sign]');
  const save = query<HTMLButtonElement>(sign, '[data-self-save]');
  const signError = query(sign, '[data-self-sign-error]');
  const otherPass = query(sign, '[data-self-other-pass]');
  const done = query(root, '[data-self-done]');

  const supabase: SupabaseClient = await requireSelfEntry();
  let me: EntryPerson | null = null;
  let passes: EntryPass[] = [];
  let passId: string | null = null;
  /** Identyfikator wpisu = nazwa pliku podpisu; ten sam przy ponowieniu, nowy po zmianie podpisu (SPEC-005 AC-16). */
  let entry: { id: string; path: string; version: number } | null = null;
  let saving = false;
  const pad = mountSignaturePad(query<HTMLCanvasElement>(sign, '[data-self-pad]'), () => {
    save.disabled = saving || !pad.complete;
  });

  type Step = 'loading' | 'lost' | 'today' | 'pass' | 'sign' | 'done';
  const steps: Record<Step, HTMLElement> = { loading, lost, today, pass: passStep, sign, done };
  /** Pokazuje krok i przenosi focus na jego nagłówek / komunikat (§6). */
  function showStep(step: Step, focus?: HTMLElement): void {
    for (const [name, element] of Object.entries(steps)) element.hidden = name !== step;
    focus?.focus();
  }

  /** AC-10: utrata uprawnień prowadzącego w trakcie — komunikat i „Wróć do konta”, bez dalszych kroków. */
  const showLost = () => showStep('lost', query(lost, '[data-self-lost-text]'));

  const chosenPass = () => passList.querySelector<HTMLInputElement>('input[name="self-pass"]:checked')?.value ?? null;

  function renderPasses(): void {
    passList.replaceChildren(
      ...passes.map((pass, index) => {
        const label = document.createElement('label');
        label.className = 'choice';
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'self-pass';
        input.value = pass.id;
        input.checked = index === 0; // SPEC-005 AC-10: domyślnie pierwsza pozycja
        const { key, params } = passEffect(pass);
        label.append(input, document.createTextNode(` ${t(key, params)}`));
        return label;
      }),
    );
    passesBox.hidden = passes.length === 0;
    // AC-7: brak uprawnienia na dziś → tylko „Kup w Ofercie” (decyzja 1-A).
    noPass.hidden = passes.length > 0;
    next.hidden = passes.length === 0;
  }

  /** AC-6: uprawnienia ważne dziś w kolejności z bazy; SPEC-012 AC-42 — komunikat w dzień blokady karnetów. */
  async function openPasses(): Promise<void> {
    passesBox.hidden = noPass.hidden = next.hidden = passesError.hidden = blocked.hidden = true;
    showStep('pass', query(passStep, '#self-pass-heading'));
    const [result, blocks] = await Promise.all([supabase.rpc('self_entry_passes'), loadRangeBlocks(supabase, todayInWarsaw())]);
    if (isSelfEntryLost(result.error)) return showLost();
    blocked.textContent = blocks.length ? t('passBlocking.rangeEntry', { name: blockNames(blocks) }) : '';
    blocked.hidden = blocks.length === 0;
    passesError.hidden = !result.error;
    passes = result.error ? [] : ((result.data ?? []) as EntryPass[]);
    if (!result.error) renderPasses();
  }

  /** AC-8: dane wpisu z mojego profilu, „Prowadzący: <ja>” bez „Zmień”, regulamin i pole podpisu. */
  function openSign(): void {
    const pass = passes.find((item) => item.id === chosenPass());
    if (!pass || !me) return;
    passId = pass.id;
    const effect = passEffect(pass);
    const values: Record<string, string> = {
      time: entryDateTime(new Date()),
      name: me.full_name ?? '',
      permit: permitOrAddress(me),
      officer: me.full_name ?? '',
      pass: t(effect.key, effect.params),
    };
    for (const field of sign.querySelectorAll<HTMLElement>('[data-self-field]')) field.textContent = values[field.dataset.selfField!];
    signError.hidden = otherPass.hidden = true;
    showStep('sign', query(sign, '#self-sign-heading'));
  }
  next.addEventListener('click', openSign);

  // AC-9, AC-10: podpis do bucketu, wpis i zużycie w jednej transakcji; po błędzie podpis zostaje na ekranie.
  save.addEventListener('click', async () => {
    signError.hidden = true;
    if (!entry || entry.version !== pad.version) {
      const id = crypto.randomUUID();
      entry = { id, path: signaturePath(id), version: pad.version };
    }
    saving = save.disabled = true;
    save.textContent = t('rangeSign.saving');
    const png = await pad.toPng();
    const result = png ? await saveSelfRangeEntry(supabase, { ...entry, png, passId }) : { error: {} };
    saving = false;
    save.disabled = !pad.complete;
    save.textContent = t('rangeSign.save');
    if ('error' in result) {
      // Odrzucony plik podpisu nie mówi, dlaczego — utratę uprawnień potwierdza baza.
      const check = isSelfEntryLost(result.error) ? null : await supabase.rpc('is_self_entry_officer');
      if (!check || (!check.error && check.data !== true)) return showLost();
      const key = selfSaveErrorKey(result.error);
      signError.textContent = t(key);
      signError.hidden = false;
      otherPass.hidden = key !== 'rangeSign.errorPassUsed';
      return;
    }
    // AC-11: potwierdzenie z godziną wpisu.
    const text = query(done, '[data-self-done-text]');
    text.textContent = t('rangeSign.done', { name: me?.full_name ?? '', time: entryTime(result.entered_at) });
    entry = null;
    pad.clear();
    showStep('done', text);
  });
  query(sign, '[data-self-clear]').addEventListener('click', () => pad.clear());
  otherPass.addEventListener('click', () => void openPasses());
  query(sign, '[data-self-cancel]').addEventListener('click', () => {
    entry = null;
    pad.clear();
    void openPasses();
  });
  query(today, '[data-self-continue]').addEventListener('click', () => void openPasses());

  // AC-4, AC-5: dane wpisu z profilu i dzisiejszy własny wpis; potem od razu krok uprawnienia.
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id ?? '';
  const [profile, entries] = await Promise.all([
    supabase.from('profiles').select(ENTRY_COLUMNS).eq('id', userId).maybeSingle<EntryPerson>(),
    supabase.rpc('my_range_entries'),
  ]);
  me = profile.data ?? null;
  query(passStep, '[data-self-name]').textContent = me?.full_name ?? '';
  if (profile.error || !me) {
    loading.textContent = t('panel.loadError');
    loading.setAttribute('role', 'alert');
    loading.className = 'message-error';
    return;
  }
  const last = entries.error ? null : todayOwnEntry((entries.data ?? []) as MyRangeEntry[]);
  if (!last) return void openPasses();
  query(today, '[data-self-today-text]').textContent = t('rangeSelfEntry.todayWarning', { time: entryTime(last) });
  showStep('today', query(today, '[data-self-today-text]'));
}
