/**
 * Wyspa samodzielnego wpisu Prowadzącego w `/panel/ksiazka/?tryb=samodzielny` (SPEC-016 US-1…US-3: AC-4…AC-18).
 * Kroki: (ostrzeżenie o dzisiejszym wpisie, AC-5) → uprawnienie (`self_entry_passes`, AC-6, AC-7) → podpis z Prowadzącym
 * = ja, bez „Zmień” (AC-8) → zapis `create_self_range_log_entry` (AC-9, AC-10) → potwierdzenie (AC-11).
 * Osoba towarzysząca (US-3): kod QR (`self_find_companion_by_qr`, `self_companion_entry_data`) albo osoba bez konta
 * (klauzula RODO) → podpis w trybie „podaj urządzenie” → zapis z `is_companion = true` (AC-13…AC-18).
 * Kopie komponentów kroku uprawnienia i podpisu z wpisu Obsługi (lib/range-entry-ui.ts). Tekst z bazy — tylko `textContent`.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { t, type MessageKey } from '../i18n';
import { todayInWarsaw } from './calendar';
import { requireSelfEntry } from './panel';
import { blockNames, loadRangeBlocks } from './pass-blocking';
import { LIMITS } from './profile';
import { scanQrCode } from './qr-scanner';
import { entryTime, passEffect, qrTokenFromScan, validateCompletion, type EntryPass } from './range-entry';
import type { MyRangeEntry } from './range-history';
import {
  companionScanErrorKey,
  isSelfEntryLost,
  selfSaveErrorKey,
  todayOwnEntry,
  type CompanionHit,
} from './range-self-entry';
import { entryDateTime, permitOrAddress, signaturePath, type EntryPerson } from './range-sign';
import { mountSignaturePad, saveSelfRangeEntry } from './range-sign-ui';

function query<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Brak elementu ${selector}`);
  return element;
}

const ENTRY_COLUMNS = 'full_name, permit_number, permit_authority, address';

/** Osoba towarzysząca wpisu (US-3): konto odczytane kodem QR albo osoba bez konta (dane z formularza). */
interface Companion {
  profileId: string | null;
  person: EntryPerson;
}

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
  const find = query(root, '[data-self-find]');
  const findError = query(find, '[data-self-find-error]');
  const guestForm = query<HTMLFormElement>(root, '[data-self-guest]');
  const sign = query(root, '[data-self-sign]');
  const save = query<HTMLButtonElement>(sign, '[data-self-save]');
  const signError = query(sign, '[data-self-sign-error]');
  const otherPass = query(sign, '[data-self-other-pass]');
  const done = query(root, '[data-self-done]');
  const dialog = query<HTMLDialogElement>(root, '[data-scan-dialog]');

  const supabase: SupabaseClient = await requireSelfEntry();
  let me: EntryPerson | null = null;
  let passes: EntryPass[] = [];
  let passId: string | null = null;
  /** Osoba towarzysząca bieżącego wpisu; `null` = własny wpis z uprawnieniem. */
  let companion: Companion | null = null;
  /** Identyfikator wpisu = nazwa pliku podpisu; ten sam przy ponowieniu, nowy po zmianie podpisu (SPEC-005 AC-16). */
  let entry: { id: string; path: string; version: number } | null = null;
  let saving = false;
  const pad = mountSignaturePad(query<HTMLCanvasElement>(sign, '[data-self-pad]'), () => {
    save.disabled = saving || !pad.complete;
  });

  type Step = 'loading' | 'lost' | 'today' | 'pass' | 'find' | 'guest' | 'sign' | 'done';
  const steps: Record<Step, HTMLElement> = { loading, lost, today, pass: passStep, find, guest: guestForm, sign, done };
  /** Pokazuje krok i przenosi focus na jego nagłówek / komunikat (§6). */
  function showStep(step: Step, focus?: HTMLElement): void {
    for (const [name, element] of Object.entries(steps)) element.hidden = name !== step;
    // AC-16, SPEC-005 §6: podpis osoby towarzyszącej w trybie „podaj urządzenie” — bez nawigacji.
    document.body.classList.toggle('handover', step === 'sign' && companion !== null);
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
    companion = null;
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

  /** AC-8, AC-16: dane wpisu, „Prowadzący: <ja>” bez „Zmień”, (osoba bez konta) klauzula, regulamin i pole podpisu. */
  function openSign(person: EntryPerson, passText: string, guest: boolean): void {
    const values: Record<string, string> = {
      time: entryDateTime(new Date()),
      name: person.full_name ?? '',
      permit: permitOrAddress(person),
      officer: me?.full_name ?? '',
      pass: passText,
    };
    for (const field of sign.querySelectorAll<HTMLElement>('[data-self-field]')) field.textContent = values[field.dataset.selfField!];
    query(sign, '[data-self-notice]').hidden = !guest;
    signError.hidden = otherPass.hidden = true;
    entry = null;
    pad.clear();
    showStep('sign', query(sign, '#self-sign-heading'));
  }
  next.addEventListener('click', () => {
    const pass = passes.find((item) => item.id === chosenPass());
    if (!pass || !me) return;
    passId = pass.id;
    const effect = passEffect(pass);
    openSign(me, t(effect.key, effect.params), false);
  });

  /** AC-13: osoba towarzysząca — tylko kod QR albo „Osoba bez konta”. */
  function openFind(error?: MessageKey): void {
    companion = null;
    findError.textContent = error ? t(error) : '';
    findError.hidden = !error;
    showStep('find', error ? findError : query(find, '#self-find-heading'));
  }
  for (const button of root.querySelectorAll('[data-self-add-companion]')) button.addEventListener('click', () => openFind());

  /** AC-14: kod osoby towarzyszącej — własny, nieznany i z brakami danych dają komunikat; gotowa → podpis. */
  query(find, '[data-self-scan]').addEventListener('click', async () => {
    findError.hidden = true;
    const text = await scanQrCode(dialog);
    if (text === null) return;
    const token = qrTokenFromScan(text);
    if (!token) return openFind('rangeEntry.qrNotFound');
    const { data, error } = await supabase.rpc('self_find_companion_by_qr', { p_token: token });
    if (isSelfEntryLost(error)) return showLost();
    const found = ((data ?? []) as CompanionHit[])[0];
    const key = companionScanErrorKey(found, error);
    if (key) return openFind(key);
    const details = await supabase.rpc('self_companion_entry_data', { p_profile_id: found.id });
    if (isSelfEntryLost(details.error)) return showLost();
    const person = ((details.data ?? []) as EntryPerson[])[0];
    if (!person) return openFind(details.error ? 'rangeEntry.qrError' : 'rangeSelfEntry.companionIncomplete');
    companion = { profileId: found.id, person };
    openSign(person, t('rangeSign.companionPass'), false);
  });

  // AC-15: osoba bez konta — imię i nazwisko oraz decyzja z organem albo adres (walidacja SPEC-002), klauzula przed podpisem.
  query(find, '[data-self-guest-open]').addEventListener('click', () => {
    guestForm.reset();
    for (const output of guestForm.querySelectorAll<HTMLElement>('.message-error')) output.hidden = true;
    showStep('guest', query(guestForm, '#self-guest-heading'));
  });
  guestForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(guestForm)) as Record<string, string>;
    const { errors, complete, values } = validateCompletion(['full_name', 'permit_or_address'], input);
    for (const output of guestForm.querySelectorAll<HTMLElement>('[data-error-for]')) {
      const field = output.dataset.errorFor as keyof typeof LIMITS;
      const kind = errors[field];
      output.textContent = kind === 'permitPair' ? t('profile.errorPermitPair') : kind ? t('profile.errorLength', LIMITS[field]) : '';
      output.hidden = !kind;
    }
    const formError = query(guestForm, '[data-self-guest-error]');
    formError.textContent = Object.keys(errors).length ? t('profile.saveError') : t('rangeEntry.completeHint');
    formError.hidden = complete;
    if (!complete) {
      // Focus na pierwsze pole z błędem, inaczej na pierwsze brakujące (imię i nazwisko albo numer decyzji).
      const firstInvalid = Object.keys(errors)[0] ?? (values.full_name ? 'permit_number' : 'full_name');
      guestForm.querySelector<HTMLInputElement>(`[name="${firstInvalid}"]`)?.focus();
      return;
    }
    const person: EntryPerson = {
      full_name: values.full_name ?? null,
      permit_number: values.permit_number ?? null,
      permit_authority: values.permit_authority ?? null,
      address: values.address ?? null,
    };
    companion = { profileId: null, person };
    openSign(person, t('rangeSign.companionPass'), true);
  });
  query(guestForm, '[data-self-find-back]').addEventListener('click', () => openFind());

  // AC-9, AC-10, AC-17, AC-18: podpis do bucketu, wpis (i zużycie) w jednej transakcji; po błędzie podpis zostaje.
  save.addEventListener('click', async () => {
    signError.hidden = true;
    if (!entry || entry.version !== pad.version) {
      const id = crypto.randomUUID();
      entry = { id, path: signaturePath(id), version: pad.version };
    }
    const current = companion;
    saving = save.disabled = true;
    save.textContent = t('rangeSign.saving');
    const png = await pad.toPng();
    const request = current
      ? { companion: true, profileId: current.profileId, guest: current.profileId ? null : current.person, passId: null }
      : { passId };
    const result = png ? await saveSelfRangeEntry(supabase, { ...entry, png, ...request }) : { error: {} };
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
      otherPass.hidden = Boolean(current) || key !== 'rangeSign.errorPassUsed';
      return;
    }
    // AC-11, AC-17: potwierdzenie z godziną wpisu; „Dodaj osobę towarzyszącą” — kolejna osoba.
    const text = query(done, '[data-self-done-text]');
    const name = (current?.person ?? me)?.full_name ?? '';
    text.textContent = t('rangeSign.done', { name, time: entryTime(result.entered_at) });
    entry = null;
    pad.clear();
    companion = null;
    showStep('done', text);
  });
  query(sign, '[data-self-clear]').addEventListener('click', () => pad.clear());
  otherPass.addEventListener('click', () => void openPasses());
  query(sign, '[data-self-cancel]').addEventListener('click', () => {
    entry = null;
    pad.clear();
    if (companion) openFind();
    else void openPasses();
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
