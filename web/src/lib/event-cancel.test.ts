import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import { competitionEntry, eventEntry, toCompetitionView } from './competition-page';
import { saleErrorKey } from './on-site-sales';
import { grantErrorKey } from './pass-grant';
import {
  CANCEL_TARGETS,
  cancelCounts,
  cancelErrorKey,
  canCancelEvent,
  isCancelReasonValid,
  REFUND_STATE_KEYS,
  refundState,
} from './event-cancel';

const event = { status: 'published' as const, starts_on: '2027-03-14', ends_on: '2027-03-15', cancelled_at: null };

describe('odwołanie wydarzenia (SPEC-012 US-5)', () => {
  it('AC-23, AC-29: „Odwołaj wydarzenie” tylko dla opublikowanego, nieodwołanego i niezakończonego', () => {
    expect(canCancelEvent(event, '2027-03-01')).toBe(true);
    expect(canCancelEvent(event, '2027-03-15')).toBe(true); // trwające — ostatni dzień
    expect(canCancelEvent(event, '2027-03-16')).toBe(false); // zakończone
    expect(canCancelEvent({ ...event, ends_on: null }, '2027-03-15')).toBe(false);
    expect(canCancelEvent({ ...event, status: 'draft' }, '2027-03-01')).toBe(false);
    expect(canCancelEvent({ ...event, cancelled_at: '2027-03-02T10:00:00Z' }, '2027-03-01')).toBe(false);
  });

  it('AC-23: powód odwołania 3–200 znaków po przycięciu', () => {
    expect(isCancelReasonValid('  ab ')).toBe(false);
    expect(isCancelReasonValid('abc')).toBe(true);
    expect(isCancelReasonValid('ż'.repeat(200))).toBe(true);
    expect(isCancelReasonValid('x'.repeat(201))).toBe(false);
  });

  it('AC-23: tekst okna z liczbą wejściówek online (N) i na miejscu (M)', () => {
    const counts = cancelCounts([
      { status: 'paid', payment_method: 'tpay' },
      { status: 'paid', payment_method: 'tpay' },
      { status: 'pending', payment_method: 'tpay' },
      { status: 'paid', payment_method: 'on_site' },
      { status: 'paid', payment_method: 'gift' },
      { status: 'refunded', payment_method: 'on_site' },
    ]);
    expect(counts).toEqual({ online: 2, onSite: 1 });
    expect(t('eventCancel.dialogText', counts)).toBe(
      'Wydarzenie zostanie oznaczone jako odwołane. Wszystkie wejściówki zostaną anulowane, a pieniądze zwrócone: ' +
        'online — automatycznie przez Tpay (2), na miejscu — lista do zwrotu (1). Kupujący z kontem dostaną e-mail. ' +
        'Tej operacji nie można cofnąć.',
    );
    expect(t('eventCancel.reasonLabel')).toBe('Powód odwołania (widoczny publicznie) *');
    expect(t('eventCancel.reasonHint')).toBe('Nie wpisuj danych osobowych.');
  });

  it('AC-26, AC-28, AC-51: stany listy „Zwroty po odwołaniu”', () => {
    const label = (payment_method: 'tpay' | 'on_site', status: 'paid' | 'refund_pending' | 'refunded') =>
      t(REFUND_STATE_KEYS[refundState({ payment_method, status })]);
    expect(label('tpay', 'refund_pending')).toBe('Zwrot w toku');
    expect(label('tpay', 'refunded')).toBe('Zwrócone');
    expect(label('on_site', 'refunded')).toBe('Do zwrotu na miejscu');
    expect(label('tpay', 'paid')).toBe('Zwrot Tpay nieudany');
    expect(refundState({ payment_method: 'tpay', status: 'paid' })).toBe('failed');
    expect(t('eventCancel.retry')).toBe('Ponów zwrot');
    expect(t('eventCancel.noAccount')).toBe('Osoba bez konta');
  });

  it('AC-23, AC-29: błędy odwołania → komunikaty', () => {
    expect(t(cancelErrorKey('event_already_cancelled'))).toBe('To wydarzenie jest już odwołane.');
    expect(t(cancelErrorKey('event_ended'))).toBe('Wydarzenie już się zakończyło — nie można go odwołać.');
    expect(t(cancelErrorKey('invalid_cancel_reason'))).toBe('Powód odwołania musi mieć od 3 do 200 znaków.');
    expect(t(cancelErrorKey(null))).toBe('Nie udało się odwołać wydarzenia. Spróbuj ponownie.');
    expect(t('eventCancel.eventCancelled')).toBe('Wydarzenie zostało odwołane.');
  });

  it('AC-25: karta odwołanego wydarzenia — powód zamiast ceny i limitu', () => {
    const row = {
      id: 'e1',
      name: 'Piknik',
      starts_on: '2027-03-14',
      ends_on: null,
      description: null,
      external_url: null,
      status: 'published' as const,
      access_mode: 'paid' as const,
      ticket_price: 5000,
      capacity: 10,
      category: { name: 'Pikniki' },
    };
    expect(eventEntry(row)).toMatchObject({ ticketPrice: 5000, capacity: 10 });
    const cancelled = eventEntry({ ...row, cancelled_at: '2027-03-01T10:00:00Z', cancel_reason: 'Awaria' });
    expect(cancelled.cancelReason).toBe('Awaria');
    expect(cancelled.ticketPrice).toBeUndefined();
    expect(cancelled.capacity).toBeUndefined();
    expect(t('calendarCard.cancelReason', { reason: 'Awaria' })).toBe('Powód: Awaria');
  });
});

describe('odwołanie zawodów (SPEC-018 US-5)', () => {
  const competition = { status: 'published' as const, starts_on: '2027-06-14', ends_on: '2027-06-15', cancelled_at: null };

  it('AC-24: „Odwołaj zawody” tylko dla opublikowanych zawodów, których ostatni dzień nie minął', () => {
    expect(canCancelEvent(competition, '2027-06-15')).toBe(true);
    expect(canCancelEvent(competition, '2027-06-16')).toBe(false);
    expect(canCancelEvent({ ...competition, status: 'draft' }, '2027-06-01')).toBe(false);
    expect(canCancelEvent({ ...competition, cancelled_at: '2027-06-01T10:00:00Z' }, '2027-06-01')).toBe(false); // AC-27
  });

  it('AC-24: okno — tekst z N i M, pole powodu z podpowiedzią, „Odwołaj zawody” / „Wróć”', () => {
    expect(t(CANCEL_TARGETS.competition.dialogText, { online: 2, onSite: 1 })).toBe(
      'Zawody zostaną oznaczone jako odwołane. Wszystkie wejściówki zostaną anulowane, a pieniądze zwrócone: ' +
        'online — automatycznie przez Tpay (2), na miejscu — lista do zwrotu (1). Kupujący z kontem dostaną e-mail. ' +
        'Tej operacji nie można cofnąć.',
    );
    expect(t('competitionCancel.open')).toBe('Odwołaj zawody');
    expect(t('competitionCancel.confirm')).toBe('Odwołaj zawody');
    expect(t('eventCancel.back')).toBe('Wróć');
    expect(t('eventCancel.reasonLabel')).toBe('Powód odwołania (widoczny publicznie) *');
    expect(t('eventCancel.reasonHint')).toBe('Nie wpisuj danych osobowych.');
  });

  it('AC-24, AC-27: `event-cancel` z `competition_id`, liczby i lista zwrotów z funkcji zawodów', () => {
    expect(CANCEL_TARGETS.competition).toMatchObject({
      bodyKey: 'competition_id',
      ordersParam: 'p_competition_id',
      refundsRpc: 'admin_competition_refunds',
      refundsParam: 'p_competition_id',
    });
    expect(CANCEL_TARGETS.event.refundsRpc).toBe('admin_event_refunds');
  });

  it('AC-24: błędy odwołania zawodów → komunikaty; ogólny „Nie udało się odwołać zawodów…”', () => {
    expect(t(cancelErrorKey('competition_already_cancelled', 'competition'))).toBe('Te zawody są już odwołane.');
    expect(t(cancelErrorKey('competition_ended', 'competition'))).toBe('Zawody już się zakończyły — nie można ich odwołać.');
    expect(t(cancelErrorKey('competition_not_published', 'competition'))).toBe('Odwołać można tylko opublikowane zawody.');
    expect(t(cancelErrorKey(null, 'competition'))).toBe('Nie udało się odwołać zawodów. Spróbuj ponownie.');
    expect(t(cancelErrorKey(null))).toBe('Nie udało się odwołać wydarzenia. Spróbuj ponownie.');
  });

  it('AC-26: zakup, sprzedaż na miejscu i prezent — `competition_cancelled` → „Zawody zostały odwołane.”', () => {
    const message = 'Zawody zostały odwołane.';
    expect(t(saleErrorKey({ message: 'competition_cancelled' }))).toBe(message);
    expect(t(grantErrorKey({ message: 'competition_cancelled' }, 'competition:c1'))).toBe(message);
    expect(t('competitionCancel.competitionCancelled')).toBe(message);
  });

  it('AC-26: karta i strona odwołanych zawodów — powód zamiast ceny i limitu', () => {
    const row = {
      id: 'c1',
      slug: 'puchar',
      name: 'Puchar',
      starts_on: '2027-06-14',
      ends_on: null,
      description: null,
      matchbook_path: null,
      status: 'published' as const,
      ticket_price: 15000,
      capacity: 12,
      external_url: null,
      discipline: null,
      rulebook: null,
      schedule_items: [],
    };
    expect(competitionEntry(row)).toMatchObject({ ticketPrice: 15000, capacity: 12 });
    expect(toCompetitionView(row, (p) => p).cancelReason).toBeNull();
    const cancelled = { ...row, cancelled_at: '2027-06-01T10:00:00Z', cancel_reason: 'Awaria' };
    const entry = competitionEntry(cancelled);
    expect(entry.cancelReason).toBe('Awaria');
    expect(entry.ticketPrice).toBeUndefined();
    expect(entry.capacity).toBeUndefined();
    expect(toCompetitionView(cancelled, (p) => p)).toMatchObject({ cancelReason: 'Awaria', ticketPrice: null, capacity: null });
  });
});
