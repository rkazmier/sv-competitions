/**
 * Wyspa zamówień w panelu (`/panel/zamowienia/`, SPEC-003 US-6, AC-24…AC-27). Tylko admin (`requireAdmin`).
 * Lista z `admin_list_orders`; „Anuluj i zwróć”: Tpay — Edge Function `payments-refund` (zlecenie zwrotu w Tpay),
 * na miejscu — `cancel_order` (od razu `refunded`). Obie drogi zapisują `order_refund` w `audit_log` (AC-27).
 * Prezent (SPEC-010): „Anuluj przyznanie” — `cancel_pass_grant` (`audit_log` `pass_grant_cancel` w bazie).
 * Tekst z bazy trafia do DOM wyłącznie przez `textContent` (bez HTML).
 */
import { t, type MessageKey } from '../i18n';
import { todayInWarsaw } from './calendar';
import {
  canCancelGrant,
  canResendEmail,
  csvFileName,
  emailStatusText,
  defaultFilters,
  filterArgs,
  grantCancelErrorKey,
  grantDetails,
  invoiceAction,
  methodKeys,
  numberSearchKey,
  orderDateTime,
  ordersCsv,
  isRefundNoteValid,
  orderAction,
  ordersTotal,
  personLabel,
  refundErrorKey,
  refundsTotal,
  withdrawalQuoteText,
  statusKey,
  type AdminOrder,
  type OrderFilters,
} from './orders-admin';
import { invoiceArgs } from './invoice';
import { bindInvoiceFields } from './invoice-ui';
import { invoiceErrorKey } from './invoices-admin';
import { isPartialRefund, orderStatusText } from './offer';
import { orderTermsNodes } from './offer-ui';
import { requireAdmin } from './panel';
import { orderNumberFromSearch } from './pass-grant';
import { formatPrice } from './products';
import { shortDay } from './sales-terms';

function query<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Brak elementu ${selector}`);
  return element;
}

/** Kod `error` z odpowiedzi Edge Function (błąd `functions.invoke`); używa też lib/event-cancel-ui.ts. */
export async function functionErrorCode(error: unknown): Promise<string | null> {
  const context = (error as { context?: unknown } | null)?.context;
  if (!(context instanceof Response)) return null;
  try {
    return ((await context.json()) as { error?: string })?.error ?? null;
  } catch {
    return null;
  }
}

export async function mountOrdersAdmin(root: HTMLElement): Promise<void> {
  const filtersForm = query<HTMLFormElement>(root, '[data-filters]');
  const itemSelect = query<HTMLSelectElement>(filtersForm, '[data-item]');
  const exportButton = query<HTMLButtonElement>(filtersForm, '[data-export]');
  const status = query<HTMLElement>(root, '[data-status]');
  const errorBox = query<HTMLElement>(root, '[data-error]');
  const summary = query<HTMLElement>(root, '[data-summary]');
  const rows = query<HTMLElement>(root, '[data-rows]');
  const dialog = query<HTMLDialogElement>(root, '[data-dialog]');
  const note = query<HTMLTextAreaElement>(dialog, '[data-note]');

  const field = (name: string) => filtersForm.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  const initial = defaultFilters(todayInWarsaw());
  for (const [name, value] of Object.entries(initial)) field(name).value = value;
  // SPEC-010 AC-8: „Pokaż zamówienie” po przyznaniu karnetu → wyszukanie po numerze (SPEC-006 AC-10).
  const presetNumber = orderNumberFromSearch(window.location.search);
  if (presetNumber) field('person').value = presetNumber;

  const supabase = await requireAdmin();
  let orders: AdminOrder[] = [];
  let shownFilters: OrderFilters = initial;

  const readFilters = (): OrderFilters => ({
    from: field('from').value,
    to: field('to').value,
    status: field('status').value,
    method: field('method').value,
    item: field('item').value,
    person: field('person').value,
  });

  function showError(key: MessageKey | null): void {
    errorBox.textContent = key ? t(key) : '';
    errorBox.hidden = !key;
  }

  function cell(row: HTMLTableRowElement, text: string): HTMLTableCellElement {
    const td = document.createElement('td');
    td.textContent = text;
    row.append(td);
    return td;
  }

  function render(): void {
    rows.replaceChildren();
    for (const order of orders) {
      const row = document.createElement('tr');
      cell(row, order.order_number).className = 'order-number';
      cell(row, orderDateTime(order.created_at));
      cell(row, order.item_name);
      cell(row, formatPrice(order.amount));
      cell(row, methodKeys(order).map((key) => t(key)).join(' / '));
      cell(row, isPartialRefund(order) ? orderStatusText(order) : t(statusKey(order)));
      cell(row, personLabel(order) ?? t('orders.noAccount'));
      cell(row, order.seller_name ?? '—');
      const notes = cell(row, order.refund_note ?? '');
      // SPEC-010 AC-14: „Powód: …”, „Notatka anulowania: …” przy prezencie.
      for (const line of grantDetails(order)) {
        const p = document.createElement('p');
        p.textContent = line;
        notes.append(p);
      }
      // SPEC-012 AC-5: „Regulamin z …” (PDF wersji) i data zgody na korzystanie przed upływem 14 dni.
      for (const line of orderTermsNodes(order)) {
        const p = document.createElement('p');
        p.append(line);
        notes.append(p);
      }
      // SPEC-012 AC-14: stan e-maila z potwierdzeniem.
      const email = emailStatusText(order);
      if (email) {
        const p = document.createElement('p');
        p.textContent = email;
        notes.append(p);
      }
      const actions = cell(row, '');
      if (canResendEmail(order)) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button';
        button.textContent = t('orders.emailResend');
        button.setAttribute('aria-label', t('orders.emailResendLabel', { number: order.order_number }));
        button.addEventListener('click', () => void resendEmail(order, button));
        actions.append(button);
      }
      if (canCancelGrant(order)) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button';
        button.textContent = t('orders.cancelGrant');
        button.setAttribute('aria-label', t('orders.cancelGrantLabel', { item: order.item_name }));
        button.addEventListener('click', () => openGrantCancel(order));
        actions.append(button);
      }
      const action = orderAction(order, todayInWarsaw());
      const actionButton = (text: string, label: string, onClick: () => void) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button';
        button.textContent = text;
        button.setAttribute('aria-label', label);
        button.addEventListener('click', onClick);
        actions.append(button);
        return button;
      };
      const actionNote = (text: string) => {
        const p = document.createElement('p');
        p.textContent = text;
        actions.append(p);
      };
      if (action?.kind === 'refund') {
        actionButton(t('orders.refund'), t('orders.refundLabel', { item: order.item_name, amount: formatPrice(order.amount) }),
          () => openRefund(order, action.warning, action.noteRequired));
      } else if (action?.kind === 'used') {
        actionNote(t('orders.passUsed'));
      } else if (action?.kind === 'withdrawal' || action?.kind === 'done') {
        // SPEC-012 AC-15, AC-18: „Odstąpienie od umowy” (nieaktywne przy zwrocie 0 zł).
        const button = actionButton(t('orders.withdrawal'), t('orders.withdrawalLabel', { number: order.order_number }),
          () => openWithdrawal(order));
        if (action.kind === 'withdrawal') {
          actionNote(t('orders.withdrawalUntil', { date: shortDay(action.until) }));
        } else {
          button.disabled = true;
          actionNote(t('orders.withdrawalDone'));
        }
      } else if (action?.kind === 'request') {
        // SPEC-012 AC-49: zgłoszenie z konta — kwota z oświadczenia, bez edycji i ponownego anulowania.
        actionNote(t('orders.requestNote', { date: shortDay(action.submitted), until: shortDay(action.until) }));
        if (order.withdrawal_comment) actionNote(t('orders.requestComment', { comment: order.withdrawal_comment }));
        const amount = formatPrice(action.refund);
        const button = actionButton(t('orders.requestRefund'), t('orders.requestRefundLabel', { amount, number: order.order_number }),
          () => void withdraw(order, null, '', button));
      } else if (action?.kind === 'retry') {
        // SPEC-012 AC-52: Tpay odrzucił zwrot po odstąpieniu — ta sama kwota, bez ponownego wyliczenia.
        actionNote(t('orders.retryFailed'));
        const amount = formatPrice(action.refund);
        const button = actionButton(t('orders.retry'), t('orders.retryLabel', { amount, number: order.order_number }),
          () => void withdraw(order, null, '', button));
      }
      const invoice = invoiceAction(order);
      if (invoice === 'add') {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button';
        button.textContent = t('orders.addInvoice');
        button.setAttribute('aria-label', t('orders.addInvoiceLabel', { item: order.item_name, amount: formatPrice(order.amount) }));
        button.addEventListener('click', () => openInvoice(order));
        actions.append(button);
      } else if (invoice === 'requested') {
        const note = document.createElement('p');
        note.textContent = t('orders.invoiceRequested');
        actions.append(note);
      }
      rows.append(row);
    }
    query<HTMLElement>(root, '[data-table]').hidden = orders.length === 0;
    // SPEC-006 AC-10: wyszukiwanie po numerze — komunikat zamiast zwykłego „Brak zamówień…”.
    const numberKey = numberSearchKey(shownFilters.person, orders.length);
    const notice = query<HTMLElement>(root, '[data-number-notice]');
    notice.textContent = numberKey ? t(numberKey) : '';
    notice.hidden = !numberKey;
    query<HTMLElement>(root, '[data-empty]').hidden = orders.length > 0 || numberKey !== null;
    summary.textContent = t('orders.summary', { count: orders.length, amount: formatPrice(ordersTotal(orders)) });
    // SPEC-012 AC-20: zwroty osobno.
    const refunds = refundsTotal(orders);
    if (refunds > 0) summary.textContent += `. ${t('orders.summaryRefunds', { amount: formatPrice(refunds) })}`;
    exportButton.disabled = orders.length === 0;
  }

  async function load(): Promise<void> {
    const filters = readFilters();
    showError(null);
    summary.textContent = t('orders.loading');
    const { data, error } = await supabase.rpc('admin_list_orders', filterArgs(filters));
    if (error) {
      summary.textContent = '';
      showError('orders.loadError');
      return;
    }
    orders = (data ?? []) as AdminOrder[];
    shownFilters = filters;
    render();
  }

  async function loadItems(): Promise<void> {
    const [productsResult, eventsResult, competitionsResult] = await Promise.all([
      supabase.from('products').select('id, name').order('kind').order('position'),
      supabase.from('calendar_events').select('id, name, starts_on').eq('access_mode', 'paid').order('starts_on', { ascending: false }),
      // SPEC-018 AC-23: zawody z ceną (bez ceny nie mają zamówień).
      supabase.from('competitions').select('id, name, starts_on').not('ticket_price', 'is', null).order('starts_on', { ascending: false }),
    ]);
    for (const product of productsResult.data ?? []) itemSelect.add(new Option(product.name, `product:${product.id}`));
    for (const event of eventsResult.data ?? []) {
      itemSelect.add(new Option(t('offer.ticketName', { name: event.name }), `event:${event.id}`));
    }
    for (const competition of competitionsResult.data ?? []) {
      itemSelect.add(new Option(t('offer.ticketName', { name: competition.name }), `competition:${competition.id}`));
    }
  }

  // SPEC-012 AC-11: wpis `failed` → `pending` (licznik od zera, `audit_log` `email_resend` w bazie), wysyłka od razu.
  async function resendEmail(order: AdminOrder, button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    status.textContent = '';
    showError(null);
    let ok = false;
    try {
      const { error } = await supabase.rpc('admin_resend_email', { p_order_id: order.id });
      ok = !error;
    } catch {
      // błąd sieci — komunikat ogólny
    }
    status.textContent = ok ? t('orders.emailResent') : '';
    await load();
    if (!ok) showError('orders.emailResendError');
  }

  let pending: AdminOrder | null = null;
  let noteRequired = false;
  const lateWarning = query<HTMLElement>(dialog, '[data-late-warning]');
  const noteLabel = query<HTMLElement>(dialog, '[data-note-label]');

  // SPEC-012 AC-21, AC-22: po 14 dniach ostrzeżenie; notatka wymagana (3–300 znaków) po 14 dniach i przy sprzedaży na miejscu.
  function openRefund(order: AdminOrder, warning: boolean, required: boolean): void {
    pending = order;
    noteRequired = required;
    status.textContent = '';
    showError(null);
    note.value = '';
    note.required = required;
    note.minLength = required ? 3 : 0;
    lateWarning.hidden = !warning;
    noteLabel.textContent = t(required ? 'orders.noteRequired' : 'orders.note');
    const amount = formatPrice(order.amount);
    query<HTMLElement>(dialog, '[data-confirm-item]').textContent = t('orders.confirmItem', {
      number: order.order_number,
      item: order.item_name,
      person: personLabel(order) ?? t('orders.noAccount'),
      date: orderDateTime(order.created_at),
    });
    query<HTMLElement>(dialog, '[data-confirm-text]').textContent = t(
      order.payment_method === 'tpay' ? 'orders.confirmOnline' : 'orders.confirmOnSite',
      { amount },
    );
    dialog.showModal();
  }

  async function refund(order: AdminOrder, refundNote: string): Promise<void> {
    status.textContent = t('orders.refunding');
    let code: string | null = null;
    let ok = false;
    try {
      if (order.payment_method === 'tpay') {
        const result = await supabase.functions.invoke('payments-refund', {
          body: { order_id: order.id, refund_note: refundNote || null },
        });
        ok = !result.error;
        code = ok ? null : await functionErrorCode(result.error);
      } else {
        const { error } = await supabase.rpc('cancel_order', { p_order_id: order.id, p_refund_note: refundNote || null });
        ok = !error;
        code = error?.message ?? null;
      }
    } catch {
      // błąd sieci — komunikat ogólny
    }
    status.textContent = ok ? t(order.payment_method === 'tpay' ? 'orders.refundedOnline' : 'orders.refundedOnSite') : '';
    await load();
    if (!ok) showError(refundErrorKey(code));
  }

  dialog.addEventListener('close', () => {
    const order = pending;
    pending = null;
    if (!order || dialog.returnValue !== 'confirm') return;
    if (noteRequired && !isRefundNoteValid(note.value)) {
      showError('orders.refundNoteRequired');
      return;
    }
    void refund(order, note.value.trim());
  });

  // SPEC-012 AC-16…AC-19: „Odstąpienie od umowy” — dzień, wyliczenie z `withdrawal_quote`, notatka, „Zleć zwrot”.
  const withdrawalDialog = query<HTMLDialogElement>(root, '[data-withdrawal-dialog]');
  const withdrawalDay = query<HTMLInputElement>(withdrawalDialog, '[data-withdrawal-day]');
  const withdrawalQuote = query<HTMLElement>(withdrawalDialog, '[data-withdrawal-quote]');
  const withdrawalNote = query<HTMLTextAreaElement>(withdrawalDialog, '[data-withdrawal-note]');
  const withdrawalConfirm = query<HTMLButtonElement>(withdrawalDialog, '[data-withdrawal-confirm]');
  let withdrawalOrder: AdminOrder | null = null;
  let quoteRequest = 0;

  async function loadQuote(order: AdminOrder): Promise<void> {
    const request = ++quoteRequest;
    withdrawalConfirm.disabled = true;
    withdrawalQuote.textContent = t('orders.withdrawalQuoteLoading');
    const { data, error } = await supabase.rpc('withdrawal_quote', { p_order_id: order.id, p_day: withdrawalDay.value || null });
    if (request !== quoteRequest) return;
    const quote = (data as { amount: number; used: number; total: number; used_value: number; refund_amount: number; paid_on: string; last_day: string }[] | null)?.[0];
    if (error || !quote) {
      withdrawalQuote.textContent = t(error?.message === 'withdrawal_window_closed' ? 'orders.withdrawalWindowClosed' : 'orders.withdrawalQuoteError');
      return;
    }
    const today = todayInWarsaw();
    withdrawalDay.min = quote.paid_on;
    withdrawalDay.max = quote.last_day < today ? quote.last_day : today;
    withdrawalQuote.textContent = quote.refund_amount > 0 ? withdrawalQuoteText(quote) : t('orders.withdrawalDone');
    withdrawalConfirm.disabled = quote.refund_amount === 0;
  }

  function openWithdrawal(order: AdminOrder): void {
    withdrawalOrder = order;
    status.textContent = '';
    showError(null);
    withdrawalNote.value = '';
    withdrawalDay.value = todayInWarsaw();
    withdrawalDay.removeAttribute('min');
    withdrawalDay.removeAttribute('max');
    query<HTMLElement>(withdrawalDialog, '[data-withdrawal-item]').textContent = t('orders.confirmItem', {
      number: order.order_number,
      item: order.item_name,
      person: personLabel(order) ?? t('orders.noAccount'),
      date: orderDateTime(order.created_at),
    });
    withdrawalDialog.showModal();
    void loadQuote(order);
  }

  withdrawalDay.addEventListener('change', () => {
    if (withdrawalOrder) void loadQuote(withdrawalOrder);
  });

  // AC-19 / AC-52: `payments-refund` z `mode = 'withdrawal'` (ponowienie — bez dnia, ta sama kwota).
  async function withdraw(order: AdminOrder, day: string | null, refundNote: string, button?: HTMLButtonElement): Promise<void> {
    if (button) button.disabled = true;
    status.textContent = t('orders.refunding');
    showError(null);
    let code: string | null = null;
    let ok = false;
    try {
      const result = await supabase.functions.invoke('payments-refund', {
        body: { order_id: order.id, mode: 'withdrawal', withdrawal_on: day, refund_note: refundNote || null },
      });
      ok = !result.error;
      code = ok ? null : await functionErrorCode(result.error);
    } catch {
      // błąd sieci — komunikat ogólny
    }
    status.textContent = '';
    await load();
    const refunded = ok ? orders.find((row) => row.id === order.id)?.refund_amount : null;
    if (!ok) showError(refundErrorKey(code));
    else status.textContent = refunded ? t('orders.withdrawalRefunded', { amount: formatPrice(refunded) }) : t('orders.refundedOnline');
  }

  withdrawalDialog.addEventListener('close', () => {
    const order = withdrawalOrder;
    withdrawalOrder = null;
    quoteRequest++;
    if (order && withdrawalDialog.returnValue === 'confirm') {
      void withdraw(order, withdrawalDay.value, withdrawalNote.value.trim());
    }
  });

  // SPEC-010 AC-18…AC-21: anulowanie przyznania — bez zwrotu pieniędzy, zużycia zostają (wszystko w `cancel_pass_grant`).
  const grantDialog = query<HTMLDialogElement>(root, '[data-grant-dialog]');
  const grantNote = query<HTMLTextAreaElement>(grantDialog, '[data-grant-note]');
  let grantOrder: AdminOrder | null = null;

  function openGrantCancel(order: AdminOrder): void {
    grantOrder = order;
    status.textContent = '';
    showError(null);
    grantNote.value = '';
    query<HTMLElement>(grantDialog, '[data-grant-item]').textContent = t('orders.confirmItem', {
      number: order.order_number,
      item: order.item_name,
      person: personLabel(order) ?? t('orders.noAccount'),
      date: orderDateTime(order.created_at),
    });
    grantDialog.showModal();
  }

  async function cancelGrant(order: AdminOrder, cancelNote: string): Promise<void> {
    status.textContent = t('orders.grantCancelling');
    let code: string | null = null;
    let ok = false;
    try {
      const { error } = await supabase.rpc('cancel_pass_grant', { p_order_id: order.id, p_note: cancelNote || null });
      ok = !error;
      code = error?.message ?? null;
    } catch {
      // błąd sieci — komunikat ogólny
    }
    status.textContent = ok ? t('orders.grantCancelled') : '';
    await load();
    if (!ok) showError(grantCancelErrorKey(code));
  }

  grantDialog.addEventListener('close', () => {
    const order = grantOrder;
    grantOrder = null;
    if (order && grantDialog.returnValue === 'confirm') void cancelGrant(order, grantNote.value.trim());
  });

  // SPEC-004 AC-14: dane do faktury po zakupie — kroki AC-2…AC-5 bez nadpisywania `billing_details` klienta.
  const invoiceDialog = query<HTMLDialogElement>(root, '[data-invoice-dialog]');
  const invoiceSave = query<HTMLButtonElement>(invoiceDialog, '[data-invoice-save]');
  const invoiceError = query<HTMLElement>(invoiceDialog, '[data-invoice-error]');
  const invoiceFields = bindInvoiceFields(invoiceDialog, supabase, (control) => {
    invoiceSave.disabled = !control.value();
  });
  let invoiceOrder: AdminOrder | null = null;

  function openInvoice(order: AdminOrder): void {
    invoiceOrder = order;
    status.textContent = '';
    showError(null);
    invoiceError.hidden = true;
    invoiceFields.setSaved(null);
    query<HTMLElement>(invoiceDialog, '[data-invoice-item]').textContent = t('orders.confirmItem', {
      number: order.order_number,
      item: order.item_name,
      person: personLabel(order) ?? t('orders.noAccount'),
      date: orderDateTime(order.created_at),
    });
    invoiceDialog.showModal();
  }

  invoiceSave.addEventListener('click', async () => {
    const details = invoiceFields.value();
    if (!invoiceOrder || !details) return;
    invoiceSave.disabled = true;
    const { error } = await supabase.rpc('set_order_invoice_details', invoiceArgs(invoiceOrder.id, details, false));
    invoiceSave.disabled = false;
    if (error) {
      invoiceError.textContent = t(invoiceErrorKey(error.message));
      invoiceError.hidden = false;
      return;
    }
    invoiceDialog.close();
    status.textContent = t('orders.invoiceSaved');
    await load();
  });
  query<HTMLButtonElement>(invoiceDialog, '[data-invoice-close]').addEventListener('click', () => invoiceDialog.close());

  filtersForm.addEventListener('submit', (event) => {
    event.preventDefault();
    status.textContent = '';
    void load();
  });

  exportButton.addEventListener('click', () => {
    const blob = new Blob([ordersCsv(orders, (key) => t(key))], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = csvFileName(shownFilters);
    link.click();
    URL.revokeObjectURL(link.href);
  });

  await Promise.all([loadItems(), load()]);
}
