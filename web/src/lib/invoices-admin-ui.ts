/**
 * Wyspa panelu faktur (`/panel/faktury/`, SPEC-013 US-4: AC-21…AC-29). Tylko admin (`requireAdmin`).
 * Lista z `admin_list_invoices`; akcje — `approve_invoice`, `retry_invoice`, `mark_invoice_issued`, `unmark_invoice`,
 * `set_order_invoice_details`, `enable_infakt_invoicing` (wszystkie z wpisem w `audit_log` w bazie).
 * Tekst z bazy trafia do DOM wyłącznie przez `textContent` (bez HTML).
 */
import { t, type MessageKey } from '../i18n';
import { formatDateTime } from './admin-users';
import { invoiceArgs, type InvoiceDetails } from './invoice';
import { bindInvoiceFields } from './invoice-ui';
import {
  FIELD_KEYS,
  TABS,
  canEditDetails,
  checkMark,
  errorCodeKey,
  infaktUrl,
  invoiceErrorKey,
  invoiceValues,
  invoicesCsv,
  invoicesFileName,
  listArgs,
  markMode,
  modeText,
  orderParam,
  refundWarning,
  retryMode,
  saleDate,
  statusKey,
  type AdminInvoice,
  type InvoiceTab,
} from './invoices-admin';
import { requireAdmin } from './panel';
import { formatPrice } from './products';

function query<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Brak elementu ${selector}`);
  return element;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(text: string, className = 'button'): HTMLButtonElement {
  const element = make('button', text, className);
  element.type = 'button';
  return element;
}

/** Pole formularza z etykietą i komunikatem błędu (SPEC-004 AC-12, SPEC-013 AC-26). */
function input(
  id: string,
  label: string,
  hint?: string,
  tag: 'input' | 'textarea' = 'input',
): { wrap: HTMLElement; field: HTMLInputElement | HTMLTextAreaElement; error: HTMLElement } {
  const wrap = make('div');
  const labelElement = make('label', label, 'field-label');
  labelElement.htmlFor = id;
  const field = make(tag, '', 'input');
  field.id = id;
  field.maxLength = tag === 'input' ? 50 : 300;
  field.autocomplete = 'off';
  const error = make('p', '', 'message-error');
  error.id = `${id}-error`;
  error.hidden = true;
  field.setAttribute('aria-describedby', error.id);
  wrap.append(labelElement, field);
  if (hint) wrap.append(make('p', hint, 'hint'));
  wrap.append(error);
  return { wrap, field, error };
}

export async function mountInvoicesAdmin(root: HTMLElement): Promise<void> {
  const filtersForm = query<HTMLFormElement>(root, '[data-filters]');
  const exportButton = query<HTMLButtonElement>(filtersForm, '[data-export]');
  const status = query<HTMLElement>(root, '[data-status]');
  const errorBox = query<HTMLElement>(root, '[data-error]');
  const summary = query<HTMLElement>(root, '[data-summary]');
  const empty = query<HTMLElement>(root, '[data-empty]');
  const list = query<HTMLElement>(root, '[data-list]');
  const mode = query<HTMLElement>(root, '[data-mode]');
  const enableButton = query<HTMLButtonElement>(root, '[data-enable]');
  const enableDialog = query<HTMLDialogElement>(root, '[data-enable-dialog]');
  const editDialog = query<HTMLDialogElement>(root, '[data-edit-dialog]');
  const editSave = query<HTMLButtonElement>(editDialog, '[data-edit-save]');
  const editError = query<HTMLElement>(editDialog, '[data-edit-error]');
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-tab]')];
  const field = (name: string) => filtersForm.elements.namedItem(name) as HTMLInputElement;
  const urlTemplate = import.meta.env.PUBLIC_INFAKT_INVOICE_URL;

  const supabase = await requireAdmin();
  let tab: InvoiceTab = 'action';
  let invoices: AdminInvoice[] = [];
  let shown: { tab: InvoiceTab; from: string; to: string } = { tab, from: '', to: '' };
  let openId: string | null = orderParam(window.location.search);

  function showError(key: MessageKey | null): void {
    errorBox.textContent = key ? t(key) : '';
    errorBox.hidden = !key;
  }

  /** AC-21: tryb i przycisk włączenia (tylko w trybie ręcznym). */
  async function loadMode(): Promise<void> {
    const { data } = await supabase.from('invoicing_settings').select('infakt_enabled_at').maybeSingle();
    const enabledAt = (data?.infakt_enabled_at as string | null | undefined) ?? null;
    mode.textContent = modeText(enabledAt, (key, params) => t(key, params));
    enableButton.hidden = Boolean(enabledAt);
  }

  // AC-29: włączenie po potwierdzeniu w oknie.
  enableButton.addEventListener('click', () => enableDialog.showModal());
  enableDialog.addEventListener('close', async () => {
    if (enableDialog.returnValue !== 'confirm') return;
    enableDialog.returnValue = '';
    const { error } = await supabase.rpc('enable_infakt_invoicing');
    await loadMode();
    status.textContent = error ? '' : t('invoices.enabled');
    showError(error ? invoiceErrorKey(error.message) : null);
  });

  /** SPEC-004 AC-11: wartość z przyciskiem „Kopiuj” (Clipboard API, komunikat „Skopiowano”). */
  function copyRow(label: string, value: string): HTMLElement {
    const row = make('div', '', 'copy-row');
    const text = make('div');
    text.append(make('dt', label), make('dd', value));
    const copy = button(t('invoices.copy'));
    copy.setAttribute('aria-label', t('invoices.copyLabel', { field: label }));
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(value);
        status.textContent = `${t('invoices.copied')}: ${label}`;
      } catch {
        status.textContent = t('invoices.copyError');
      }
    });
    row.append(text, copy);
    return row;
  }

  function infoRow(label: string, value: string): HTMLElement {
    const row = make('div', '', 'info-row');
    row.append(make('dt', label), make('dd', value));
    return row;
  }

  /** AC-26: „Numer faktury”*, „Numer KSeF”, w trybie awaryjnym „Notatka”* → „Oznacz jako wystawioną”. */
  function markForm(invoice: AdminInvoice, emergency: boolean): HTMLFormElement {
    const form = make('form');
    form.noValidate = true;
    const number = input(`n-${invoice.id}`, `${t('invoices.invoiceNumber')} *`);
    const ksef = input(`k-${invoice.id}`, t('invoices.ksefNumber'), t('invoices.ksefHint'));
    const note = emergency ? input(`m-${invoice.id}`, `${t('invoices.note')} *`, t('invoices.noteHint'), 'textarea') : null;
    const submit = make('button', t('invoices.mark'), 'button button-primary');
    form.append(number.wrap, ksef.wrap, ...(note ? [note.wrap] : []), submit);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const check = checkMark(number.field.value, ksef.field.value, note ? note.field.value : null);
      const parts = [['number', number], ['ksef', ksef], ...(note ? [['note', note] as const] : [])] as const;
      for (const [key, part] of parts) {
        const bad = !check.ok && check.field === key;
        part.error.textContent = bad ? t(check.error) : '';
        part.error.hidden = !bad;
        part.field.setAttribute('aria-invalid', String(bad));
      }
      if (!check.ok) return parts.find(([key]) => key === check.field)?.[1].field.focus();
      submit.disabled = true;
      const { error } = await supabase.rpc('mark_invoice_issued', {
        p_order_id: invoice.id,
        p_invoice_number: check.invoiceNumber,
        p_ksef_number: check.ksefNumber,
        p_note: check.note,
      });
      submit.disabled = false;
      await afterChange(error, 'invoices.marked');
    });
    return form;
  }

  /** Przycisk akcji wywołującej funkcję bazy, z opcjonalnym potwierdzeniem `window.confirm`. */
  function rpcButton(
    label: MessageKey,
    rpc: string,
    args: () => Record<string, unknown>,
    done: MessageKey,
    confirmText?: string,
  ): HTMLButtonElement {
    const action = button(t(label), 'button button-primary');
    action.addEventListener('click', async () => {
      if (confirmText && !window.confirm(confirmText)) return;
      action.disabled = true;
      const { error } = await supabase.rpc(rpc, args());
      await afterChange(error, done);
    });
    return action;
  }

  /** AC-24: „Ponów” — przy stanie niepewnym z „Sprawdziłem w inFakt…”. */
  function retryControls(invoice: AdminInvoice): HTMLElement[] {
    const retry = retryMode(invoice);
    if (retry === 'none') return [];
    const box = make('input');
    box.type = 'checkbox';
    box.id = `r-${invoice.id}`;
    const action = rpcButton('invoices.retry', 'retry_invoice',
      () => ({ p_order_id: invoice.id, p_confirmed_absent: box.checked }), 'invoices.retried');
    if (retry === 'plain') return [action];
    const label = make('label', t('invoices.retryConfirm', { number: invoice.order_number }));
    label.htmlFor = box.id;
    const check = make('div', '', 'check');
    check.append(box, label);
    if (retry === 'required') {
      action.disabled = true;
      box.addEventListener('change', () => (action.disabled = !box.checked));
    }
    return [check, action];
  }

  function editButton(invoice: AdminInvoice): HTMLButtonElement {
    const edit = button(t('invoices.editDetails'));
    edit.addEventListener('click', () => openEdit(invoice));
    return edit;
  }

  async function afterChange(error: { message?: string } | null, done: MessageKey): Promise<void> {
    status.textContent = error ? '' : t(done);
    await load();
    if (error) showError(invoiceErrorKey(error.message));
  }

  /** AC-22: rozwijana pozycja z danymi, stanem i akcjami (AC-23…AC-27). */
  function item(invoice: AdminInvoice): HTMLElement {
    const li = make('li', '', 'card');
    li.dataset.order = invoice.id;
    const details = make('details', '', 'invoice-item');
    details.open = invoice.id === openId;
    const rest = [invoice.invoice_nip, invoice.invoice_company_name, formatPrice(invoice.amount), invoice.invoice_number ?? '']
      .filter(Boolean).join(' · ');
    const head = make('summary');
    // SPEC-006 AC-7: numer zamówienia obok daty zapłaty.
    const line = make('span');
    line.append(`${saleDate(invoice.paid_at)} · `, make('span', invoice.order_number, 'order-number'), ` · ${rest}`);
    head.append(line, make('span', t(statusKey(invoice.invoice_status)), 'badge'));
    if (invoice.invoice_data_source === 'manual') head.append(make('span', t('invoices.unverified'), 'badge'));
    const refund = refundWarning(invoice);
    if (refund) head.append(make('span', t(refund), 'badge message-error'));
    details.append(head);

    const dl = make('dl');
    const values = invoiceValues(invoice, (key) => t(key));
    FIELD_KEYS.forEach((key, index) => dl.append(copyRow(t(key), values[index]!)));
    const parts: [MessageKey, string | null][] = [
      ['invoice.street', invoice.invoice_street], ['invoice.postalCode', invoice.invoice_postal_code],
      ['invoice.city', invoice.invoice_city], ['invoices.vatRate', `${invoice.vat_rate}%`],
      ['invoices.invoiceNumber', invoice.invoice_number], ['invoices.ksefNumber', invoice.ksef_number],
    ];
    for (const [key, value] of parts) if (value) dl.append(copyRow(t(key), value));
    details.append(dl);

    const info = make('dl', '', 'info');
    const errorKey = errorCodeKey(invoice.error_code);
    const infoRows: [MessageKey, string | null][] = [
      ['invoices.state', t(statusKey(invoice.invoice_status))],
      ['invoices.updatedAt', formatDateTime(invoice.invoice_updated_at)],
      ['invoices.attempts', String(invoice.attempts)],
      ['invoices.errorCode', errorKey ? t(errorKey) : invoice.error_code],
      ['invoices.errorMessage', invoice.error_message],
      ['invoices.note', invoice.manual_note],
    ];
    for (const [key, value] of infoRows) if (value) info.append(infoRow(t(key), value));
    details.append(info);

    const url = infaktUrl(urlTemplate, invoice.infakt_invoice_uuid);
    if (url) {
      const link = make('a', t('invoices.openInfakt'), 'button');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      details.append(link);
    }

    const actions = make('div', '', 'actions');
    const s = invoice.invoice_status;
    if (s === 'awaiting_approval') {
      actions.append(rpcButton('invoices.approve', 'approve_invoice', () => ({ p_order_id: invoice.id }), 'invoices.approved'));
    }
    if (canEditDetails(invoice)) actions.append(editButton(invoice));
    actions.append(...retryControls(invoice));
    if (s === 'ksef_rejected') {
      actions.append(rpcButton('invoices.resendKsef', 'retry_invoice', () => ({ p_order_id: invoice.id }), 'invoices.retried'));
    }
    if (s === 'issued_manually') {
      details.append(make('p', t('invoices.issuedInfo', {
        date: invoice.invoice_issued_at ? formatDateTime(invoice.invoice_issued_at) : '—',
        person: invoice.issued_by_name ?? '—',
      }), 'hint'));
      const unmark = rpcButton('invoices.unmark', 'unmark_invoice', () => ({ p_order_id: invoice.id }), 'invoices.unmarked',
        t('invoices.unmarkConfirm', { number: invoice.invoice_number ?? '' }));
      unmark.className = 'button';
      actions.append(unmark);
    }
    if (actions.childElementCount) details.append(actions);
    const markAs = markMode(s);
    if (markAs === 'normal') details.append(markForm(invoice, false));
    if (markAs === 'emergency') {
      const emergency = make('details', '', 'emergency');
      emergency.append(make('summary', t('invoices.mark')), markForm(invoice, true));
      details.append(emergency);
    }
    li.append(details);
    return li;
  }

  function render(): void {
    list.replaceChildren(...invoices.map(item));
    empty.textContent = t(`invoices.empty_${tab}`);
    empty.hidden = invoices.length > 0;
    summary.textContent = invoices.length ? t('invoices.count', { count: invoices.length }) : '';
    exportButton.disabled = invoices.length === 0;
    for (const other of tabs) other.setAttribute('aria-pressed', String(other.dataset.tab === tab));
  }

  async function load(): Promise<boolean> {
    const from = field('from').value;
    const to = field('to').value;
    showError(null);
    summary.textContent = t('invoices.loading');
    const { data, error } = await supabase.rpc('admin_list_invoices', listArgs(tab, from, to));
    if (error) {
      summary.textContent = '';
      showError('invoices.loadError');
      return false;
    }
    invoices = (data ?? []) as AdminInvoice[];
    shown = { tab, from, to };
    render();
    return true;
  }

  // AC-23: „Zmień dane do faktury” — okno z polami jak SPEC-004 AC-14 (bez zapisu do `billing_details`).
  const editFields = bindInvoiceFields(editDialog, supabase, (control) => {
    editSave.disabled = !control.value();
  });
  let editing: AdminInvoice | null = null;

  function openEdit(invoice: AdminInvoice): void {
    editing = invoice;
    editError.hidden = true;
    const current: InvoiceDetails = {
      nip: invoice.invoice_nip, company_name: invoice.invoice_company_name, company_address: invoice.invoice_company_address,
      street: invoice.invoice_street, postal_code: invoice.invoice_postal_code, city: invoice.invoice_city,
      data_source: invoice.invoice_data_source, fetched_at: null,
    };
    editFields.setSaved(current);
    query<HTMLElement>(editDialog, '[data-edit-item]').textContent = invoice.order_number;
    editDialog.showModal();
  }

  editSave.addEventListener('click', async () => {
    const next = editFields.value();
    if (!editing || !next) return;
    editSave.disabled = true;
    const { error } = await supabase.rpc('set_order_invoice_details', invoiceArgs(editing.id, next, false));
    editSave.disabled = false;
    if (error) {
      editError.textContent = t(invoiceErrorKey(error.message));
      editError.hidden = false;
      return;
    }
    editDialog.close();
    await afterChange(null, 'invoices.detailsSaved');
  });
  query<HTMLButtonElement>(editDialog, '[data-edit-close]').addEventListener('click', () => editDialog.close());

  for (const tabButton of tabs) {
    tabButton.addEventListener('click', () => {
      tab = TABS.find((name) => name === tabButton.dataset.tab) ?? 'action';
      status.textContent = '';
      openId = null;
      void load();
    });
  }

  filtersForm.addEventListener('submit', (event) => {
    event.preventDefault();
    status.textContent = '';
    void load();
  });

  // AC-28: eksport bieżącej zakładki i zakresu dat zapłaty.
  exportButton.addEventListener('click', () => {
    const blob = new Blob([invoicesCsv(invoices, (key) => t(key))], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = invoicesFileName(shown.tab, shown.from, shown.to);
    link.click();
    URL.revokeObjectURL(link.href);
  });

  void loadMode();
  // §6: `?order=<id>` — zakładka z tą pozycją, pozycja rozwinięta i przewinięta do widoku.
  for (const name of openId ? TABS : TABS.slice(0, 1)) {
    tab = name;
    if (!(await load())) return;
    if (!openId || invoices.some((invoice) => invoice.id === openId)) break;
  }
  if (openId && !invoices.some((invoice) => invoice.id === openId)) {
    tab = 'action';
    await load();
  }
  if (openId) root.querySelector(`[data-order="${openId}"]`)?.scrollIntoView({ block: 'start' });
}
