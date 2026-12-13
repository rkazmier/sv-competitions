# ADR-0013: Wejściówka na zawody — `competition_id` w zamówieniu i uprawnieniu

- Data: 2026-12-13
- Status: proponowana (zatwierdzenie = merge SPEC-018, decyzje 1B, 2B, 3B w #256)

## Kontekst
SPEC-018 wprowadza sprzedaż wejściówek na zawody przez Ofertę, na tych samych zasadach co wejściówki na płatne wydarzenia
(SPEC-003 US-4, SPEC-012 US-5). Zawody (`competitions`) i wydarzenia (`calendar_events`) to osobne tabele (SPEC-001),
a zamówienia i uprawnienia wskazują wejściówkę przez `calendar_event_id`. Trzeba zdecydować, jak zamówienie i uprawnienie
wskażą zawody.

## Rozważane opcje
1. **Kolumna `competition_id`** w `orders` i `user_passes` (FK, `on delete restrict`), rodzaj uprawnienia `event_ticket` bez zmian.
2. Nowy rodzaj uprawnienia `competition_ticket` + kolumna — dubluje każdą gałąź `kind = 'event_ticket'` w funkcjach ważności, zwrotów i UI.
3. Połączenie zawodów i wydarzeń w jedną tabelę wpisów kalendarza — duża migracja wszystkich funkcji SPEC-001/005/007/012, poza zakresem pomysłu.
4. Ogólna kolumna „cel” (`target_kind`, `target_id`) bez FK — traci integralność referencyjną i `on delete restrict`.

## Decyzja
Opcja 1.
- `orders`: dokładnie jedno z `product_id`, `calendar_event_id`, `competition_id` (zmiana `check`).
- `user_passes`: `kind = 'event_ticket'` ⇒ dokładnie jedno z `calendar_event_id`, `competition_id`.
- Funkcje sprzedaży (`create_tpay_order`, `create_on_site_order`, `grant_pass`) dostają cel `competition_id`; ważność i odwołanie
  (`pass_valid_on`, `passes_*`, `self_entry_passes`, `cancel_order`, `revert_order_refund`, wyzwalacze odwołania) liczą daty i `cancelled_at`
  z tabeli celu. Wspólna logika „daty i stan celu wejściówki” w jednej funkcji wewnętrznej, używanej przez wszystkie powyższe.
- Odwołanie zawodów korzysta z tej samej kolejki zwrotów (`event_refund_claim`, Edge Function `event-cancel`) i tego samego rodzaju e-maila
  (`event_cancelled`) z treścią zależną od celu.

## Konsekwencje
- UI i e-maile rozróżniają „wydarzenie” i „zawody” po tym, która kolumna jest ustawiona; rodzaj uprawnienia pozostaje jeden (słownik: „Wejściówka”).
- Kolejny rodzaj wpisu z wejściówką wymagałby kolejnej kolumny — wtedy warto wrócić do opcji 3.
- Zgłoszenia na zawody (przyszła specyfikacja) mogą powiązać się z uprawnieniem (`user_passes.competition_id`) bez zmiany tego modelu.
