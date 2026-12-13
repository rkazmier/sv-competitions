# SPEC-018: Wejściówki na zawody — cena, limit miejsc, link i odwołanie zawodów

- Status: szkic (merge = zatwierdzenie)
- Issue z pomysłem: #256 (zmienia SPEC-001 — formularz i strona zawodów; rozszerza SPEC-003 US-4, SPEC-010, SPEC-012 US-5 i US-8)
- Zadania: #257, #258, #259, #260, #261, #262, #263 (kolejność w sekcji 11)
- Decyzje: ADR-0013 (wejściówka na zawody — `competition_id` w zamówieniu i uprawnieniu), ADR-0002 (Tpay), ADR-0003 (przebudowa strony)

## 1. Cel

Każde zawody Steel Valley są płatne: udział kupuje się przez Ofertę jako **wejściówkę na zawody** — tak samo jak wejściówkę
na płatne wydarzenie z kalendarza (SPEC-003 US-4). Organizator (admin) podaje w formularzu zawodów cenę, opcjonalny limit miejsc
i opcjonalny link; zawody z sprzedanymi wejściówkami można odwołać ze zwrotem pieniędzy, jak wydarzenie (SPEC-012 US-5).

## 2. Zakres

**W zakresie:**
1. Formularz zawodów (`/panel/zawody/nowe/`, `/panel/zawody/edytuj/?id=`): „Cena wejściówki (zł)*”, „Limit miejsc (opcjonalnie)” 1–1000, „Link (opcjonalnie)”.
2. Zasady jak dla płatnych wydarzeń: cena wymagana do publikacji, wolne miejsca, rezerwacja 30 min, sprzedaż do końca ostatniego dnia,
   blokada zmiany ceny / usunięcia / cofnięcia publikacji po sprzedaży, limit nie mniejszy niż liczba sprzedanych.
3. Zakup online (Tpay), sprzedaż na miejscu (z kontem i bez konta), przyznanie (prezent, SPEC-010), faktura (SPEC-004/013), e-mail potwierdzenia (SPEC-012 US-3).
4. Wejściówka ważna w dniach zawodów przy wpisie do książki rejestru pobytu (SPEC-005, SPEC-016).
5. Strona zawodów i karta w kalendarzu: cena, wolne miejsca, „Kup wejściówkę”, link.
6. „Odwołaj zawody” — jak „Odwołaj wydarzenie” (SPEC-012 US-5, decyzja 2B): plakietka „Odwołane”, zwroty Tpay, lista zwrotów na miejscu, e-maile.
7. Migracja istniejących zawodów: opublikowane bez ceny wracają do szkicu (decyzja 3B).

**Poza zakresem:**
- Zmiana regulaminu sprzedaży — obecny tekst wystarcza, zawody traktujemy jak wydarzenie (decyzja 1B).
- Zgłoszenia na zawody (`registration`), dane zawodnika, klasy, listy startowe, wyniki — przyszłe specyfikacje. Wejściówka nie jest zgłoszeniem.
- Tryb „bezpłatne” i „zewnętrzne” dla zawodów (zawody zawsze płatne przez Ofertę).
- Lista rezerwowa, różne ceny (np. ulgowe, klubowe), kody rabatowe, ilość > 1 (SPEC-003 9-A).
- Cofnięcie odwołania zawodów; automatyczny zwrot przy zmianie terminu (admin — „Anuluj i zwróć”, jak dla wydarzeń).

## 3. Role i uprawnienia

| Rola | Widzi | Może zmienić |
| --- | --- | --- |
| Gość | Cenę, wolne miejsca, link, „Odwołane” + powód na stronie zawodów i karcie | — (zakup wymaga logowania) |
| Użytkownik | Własne wejściówki na zawody i zamówienia | Kupuje wejściówkę online dla siebie |
| Obsługa | Wejściówki osoby obsługiwanej | Sprzedaż na miejscu (gotówka / terminal) |
| Admin (= organizator, `is_organizer()`) | Wszystko powyżej, listę zwrotów po odwołaniu | Cena, limit, link, publikacja, odwołanie zawodów, prezent, anulowanie i zwrot |

Status zamówienia Tpay zmienia wyłącznie `payments-notify` (CLAUDE.md, ADR-0002) — bez zmian.

## 4. Historyjki i kryteria akceptacji

### US-1: Jako admin chcę podać cenę, limit miejsc i link w formularzu zawodów
- **AC-1**: Given formularz zawodów When go oglądam Then pod „Data końca” widzę pola „Cena wejściówki (zł) *”, „Limit miejsc (opcjonalnie)” z podpowiedzią
  „Od 1 do 1000. Puste pole — bez limitu.” oraz „Link (opcjonalnie)” z podpowiedzią „Np. wydarzenie na Facebooku albo strona z dodatkowymi informacjami.”;
  bez wyboru trybu (zawody zawsze płatne).
- **AC-2**: Given zapisuję formularz (także szkic) When cena jest pusta Then „Podaj cenę wejściówki.”; niepoprawna (nie liczba, ≤ 0, więcej niż 2 miejsca po przecinku, > 10 000 zł)
  Then „Podaj cenę w złotych, np. 50 lub 49,99.”; nic nie jest zapisywane, fokus na pierwszym błędnym polu.
- **AC-3**: Given limit miejsc When nie jest liczbą całkowitą 1–1000 Then „Limit miejsc to liczba od 1 do 1000.”; puste pole zapisuje `capacity = null` (bez limitu).
- **AC-4**: Given link When nie zaczyna się od `http://` lub `https://` albo ma > 2000 znaków Then „Podaj pełny adres strony, np. https://…”; puste pole = brak linku; link nie jest warunkiem publikacji.
- **AC-5**: Given szkic bez ceny (np. po migracji — AC-30) When klikam „Opublikuj” Then „Aby opublikować zawody, podaj cenę wejściówki.” i stan się nie zmienia
  (wymuszone w bazie — `check`: opublikowane ⇒ `ticket_price` niepuste; obok istniejącego warunku regulaminu, SPEC-001 AC-26).
- **AC-6**: Given zawody mają co najmniej jedną opłaconą (`paid`) wejściówkę When admin zmienia cenę, usuwa zawody albo cofa publikację Then widzi
  „Zawody mają sprzedane wejściówki — zmiana niedostępna.” (`competition_has_tickets`); pole ceny jest nieaktywne z tą informacją pod polem.
  Nazwa, opis, daty, dyscyplina, regulamin, matchbook, harmonogram, link, blokada karnetów i limit — dozwolone.
- **AC-7**: Given zawody z opłaconymi wejściówkami When ustawiam limit mniejszy niż liczba opłaconych Then „Limit nie może być mniejszy niż liczba sprzedanych wejściówek.” (`capacity_below_sold`).
- **AC-8**: Given zmiana ceny, limitu lub linku opublikowanych zawodów When zapisuję Then uruchamia się `site-rebuild` (jak każdy zapis opublikowanych zawodów, SPEC-001 AC-28).

### US-2: Jako gość chcę zobaczyć cenę i kupić wejściówkę na zawody
- **AC-9**: Given opublikowane, nieodwołane zawody, których ostatni dzień nie minął When otwieram `/zawody/<slug>/` Then w nagłówku strony, pod „Termin” i „Dyscyplina”,
  widzę „Wejściówka” z ceną (`150,00 zł`), przy limicie „Wolne miejsca: 12” (pobierane w przeglądarce, nie przy budowaniu) i przycisk główny „Kup wejściówkę”
  (→ `/oferta/zamowienie/?competition=<id>`); „Regulamin (PDF)” i „Matchbook (PDF)” stają się przyciskami drugorzędnymi.
- **AC-10**: Given zawody mają link When otwieram stronę zawodów Then w rzędzie dokumentów jest `<a class="button">` „Więcej informacji” z dopiskiem dla czytników
  „(otwiera się w nowej karcie)”, `target="_blank" rel="noopener noreferrer"`. Bez linku — przycisku nie ma (bez tekstu zastępczego).
- **AC-11**: Given karta zawodów w kalendarzu When ją oglądam Then oprócz „Szczegóły zawodów” widzę „Wejściówka: 150,00 zł”, przy limicie „Wolne miejsca: 12”
  i przycisk „Kup wejściówkę” — jak karta płatnego wydarzenia (SPEC-003 AC-17); link zawodów nie jest pokazywany na karcie (jest na stronie zawodów).
- **AC-12**: Given niezalogowany When klikam „Kup wejściówkę” Then trafiam do `/logowanie/?next=/oferta/zamowienie/?competition=<id>`; zalogowany — podsumowanie zamówienia:
  „Wejściówka: <nazwa zawodów>”, cena, „Ważna w dniach zawodów: 14–15.06.2027”, checkbox regulaminu z SPEC-012 AC-1 (bez zgody na 14 dni), pod nim
  „Wejściówki na zawody nie podlegają odstąpieniu od umowy.”, „Potrzebuję faktury” (SPEC-004) i „Zamawiam i płacę 150,00 zł”.
- **AC-13**: Given „Zamawiam i płacę” When `payments-create` (parametr `competition_id`) wywoła `create_tpay_order` Then powstaje zamówienie `pending`
  z `competition_id`, `item_name` = „Wejściówka: <nazwa zawodów>”, `amount` = `ticket_price` z bazy, `terms_version`, bez `early_performance_consent_at`;
  tytuł Tpay „<numer zamówienia> — Wejściówka: <nazwa zawodów>”; dalej jak SPEC-003 AC-8…AC-10.
- **AC-14**: Given limit miejsc When liczba zamówień `paid` + `pending` młodszych niż 30 min (`ticket_reservation()`) osiągnie limit Then na stronie i karcie zamiast przycisku
  jest „Wyprzedane”, a `create_tpay_order`, `create_on_site_order` i `grant_pass` odrzucają nowe zamówienie (`sold_out`, z blokadą wiersza zawodów `for update`).
- **AC-15**: Given ostatni dzień zawodów minął (Europe/Warsaw) When ktoś próbuje kupić Then „Sprzedaż zakończona.” (`sales_closed`); przycisku nie ma.
- **AC-16**: Given zawody nieopublikowane albo bez ceny When ktoś otwiera `/oferta/zamowienie/?competition=<id>` Then „Ta wejściówka nie jest już dostępna.” (`competition_unavailable`).
- **AC-17**: Given `payments-notify` przyjmie wpłatę When `fulfil_order` realizuje zamówienie Then powstaje uprawnienie `kind = 'event_ticket'` z `competition_id`,
  `valid_until` = ostatni dzień zawodów, `expires_on` = ostatni dzień zawodów; e-mail `order_paid` ma ważność „Ważna w dniach zawodów: 14–15.06.2027”.

### US-3: Jako klient chcę wejść na zawody z wejściówką
- **AC-18**: Given dzień D w dniach zawodów (`starts_on ≤ D ≤ coalesce(ends_on, starts_on)`) When liczona jest ważność (`pass_valid_on`, `passes_valid_on`,
  `passes_for_range_entry`, `self_entry_passes`) Then wejściówka na te zawody jest ważna (także w dniu blokady karnetów, SPEC-012 AC-41); poza dniami — nieważna.
- **AC-19**: Given wpis do książki z wejściówką na zawody When obsługa lub Prowadzący go zapisuje Then zużycie jak dla wejściówki na wydarzenie (każdy dzień osobno, bez `used_up`, SPEC-003 §7).
- **AC-20**: Given `/konto/` „Twoje karnety” When mam wejściówkę na zawody Then widzę „Wejściówka: <nazwa zawodów>” i „Ważna w dniach zawodów: 14–15.06.2027”; po ostatnim dniu — w „Historia karnetów”.

### US-4: Jako obsługa / admin chcę sprzedać lub przyznać wejściówkę na zawody
- **AC-21**: Given `/panel/sprzedaz/` When wybieram osobę z kontem Then lista „Wejściówki” zawiera opublikowane, nieodwołane zawody w sprzedaży (z ceną i „wolne: N” / „wyprzedane”)
  obok wydarzeń; sprzedaż jak SPEC-003 AC-21. Osoba bez konta — tylko zawody trwające dziś (SPEC-003 AC-22); w dniu blokady przez zawody
  „Sprzedaj na miejscu” proponuje wejściówkę tych zawodów (SPEC-012 AC-42).
- **AC-22**: Given `/panel/zamowienia/przyznaj/` When admin wybiera wejściówkę Then lista zawiera także zawody (jak wydarzenia, SPEC-010); limit liczony z blokadą.
- **AC-23**: Given `/panel/zamowienia/` When filtruję po produkcie Then lista zawiera zawody („Wejściówka: <nazwa>”); „Anuluj i zwróć” dla wejściówki na zawody działa jak dla wydarzenia
  (SPEC-003 AC-25, AC-26; SPEC-012 AC-22 — bez „Odstąpienia od umowy”).

### US-5: Jako admin chcę odwołać zawody i zwrócić pieniądze (decyzja 2B)
- **AC-24**: Given opublikowane zawody, których ostatni dzień nie minął When klikam w `/panel/zawody/edytuj/?id=` „Odwołaj zawody” Then widzę okno
  „Zawody zostaną oznaczone jako odwołane. Wszystkie wejściówki zostaną anulowane, a pieniądze zwrócone: online — automatycznie przez Tpay (N), na miejscu — lista do zwrotu (M).
  Kupujący z kontem dostaną e-mail. Tej operacji nie można cofnąć.”, wymagane pole „Powód odwołania (widoczny publicznie)” (3–200 znaków) z podpowiedzią
  „Nie wpisuj danych osobowych.” i „Odwołaj zawody” / „Wróć”.
- **AC-25**: Given potwierdzam When `event-cancel` wywoła `rpc/cancel_competition(competition_id, reason)` Then w jednej transakcji działa wszystko z SPEC-012 AC-24 dla zamówień
  `competition_id` (pending → cancelled, Tpay → `refund_pending`, na miejscu → `refunded` z adnotacją „Zwrot gotówki / na terminal — odwołanie zawodów”, prezent → `cancelled`,
  uprawnienia → `cancelled`, `email_outbox` `event_cancelled`, `audit_log` `competition_cancel` i `order_refund` z `reason: competition_cancel`), ustawia
  `competitions.cancelled_at`, `cancel_reason`, `cancelled_by` i wywołuje `site-rebuild`; zwroty Tpay zleca ta sama kolejka co dla wydarzeń (`event_refund_claim`).
- **AC-26**: Given zawody odwołane When ktoś ogląda kartę w kalendarzu lub `/zawody/<slug>/` Then widzi `.tag` „Odwołane” i „Powód: <treść>”, bez ceny, „Kup wejściówkę” i liczby miejsc;
  zakup, sprzedaż na miejscu i prezent odrzucają wejściówkę (`competition_cancelled`, „Zawody zostały odwołane.”); wejściówki są nieważne (AC-18), także gdyby któraś była `active`;
  odwołane zawody nie blokują karnetów (`range_blocked_on`, `range_blocked_between`).
- **AC-27**: Given zawody odwołane When admin otwiera je w panelu Then widzi listę „Zwroty po odwołaniu” jak SPEC-012 AC-26 (`admin_competition_refunds(competition_id)`), w liście `/panel/`
  stan „Odwołane”; edytować może tylko opis i powód odwołania; „Usuń zawody”, „Cofnij publikację” i „Odwołaj zawody” nie występują.
- **AC-28**: Given e-mail `event_cancelled` dla wejściówki na zawody When jest wysyłany Then temat: „Zawody odwołane: <nazwa> — Steel Valley”; treść:
  „Zawody <nazwa> (<daty>) zostały odwołane. Powód: <powód>.” i zdanie zależne od metody jak SPEC-012 AC-27 („…za wejściówkę kupioną na strzelnicy…”); stopka z numerem zamówienia.
- **AC-29**: Given wpłata Tpay po odwołaniu albo zwrot odrzucony przez Tpay When `payments-notify` / `revert_order_refund` Then jak SPEC-012 AC-28, AC-51 (uprawnienie zostaje `cancelled`, „Zwrot Tpay nieudany — Ponów zwrot”).

### US-6: Jako właściciel chcę, by istniejące zawody nie były w sprzedaży bez ceny (decyzja 3B)
- **AC-30**: Given migracja `competition_tickets` When w bazie są opublikowane zawody bez ceny (wszystkie istniejące) Then migracja zmienia je na `draft`
  (`published_at` i `slug` bez zmian — adres strony wróci po ponownej publikacji) i zapisuje `audit_log` `competition_unpublish` (`changes`: `reason: ticket_price_missing`) dla każdych;
  pierwsze wdrożenie po migracji buduje stronę bez nich (ich strony zwracają 404 do ponownej publikacji).
- **AC-31**: Given `/panel/` When zawody są szkicem bez ceny Then w wierszu obok „Szkic” jest `.tag` „Uzupełnij cenę wejściówki”.

## 5. Model danych

Kwoty w groszach. Wejściówka na zawody to ten sam rodzaj uprawnienia co na wydarzenie (`event_ticket`) — różni się celem (ADR-0013).

| Tabela | Kolumna | Typ | Wymagane | Dane osobowe | Uwagi |
| --- | --- | --- | --- | --- | --- |
| `competitions` (zmiana) | `ticket_price` | `integer` check 1–1 000 000 | do publikacji | nie | grosze; `check competitions_published_needs_price`: `status = 'draft' or ticket_price is not null`; formularz wymaga przy każdym zapisie |
| | `capacity` | `integer` check 1–1000 | nie | nie | `null` = bez limitu |
| | `external_url` | `text` check `^https?://`, ≤ 2000 | nie | nie | link „Więcej informacji” |
| | `cancelled_at` | `timestamptz` | nie | nie | odwołanie (US-5); ustawiane tylko przez `cancel_competition` |
| | `cancel_reason` | `text` 3–200 | gdy odwołane | nie | publiczny |
| | `cancelled_by` | `uuid` FK → `profiles.id` on delete set null | nie | tak | niepubliczne (uprawnienia kolumnowe jak `created_by`) |
| `orders` (zmiana) | `competition_id` | `uuid` FK → `competitions.id` on delete restrict | nie | nie | dokładnie jedno z `product_id`, `calendar_event_id`, `competition_id` (zmiana `check`); indeks |
| `user_passes` (zmiana) | `competition_id` | `uuid` FK → `competitions.id` | dla wejściówki na zawody | nie | `kind = 'event_ticket'` ⇒ dokładnie jedno z `calendar_event_id`, `competition_id` |
| `email_outbox` | `kind` | bez zmian | | | `event_cancelled` także dla zawodów; `mail_outbox_claim` zwraca `entry_kind` (`event` / `competition`) i nazwę wpisu |
| `audit_log` (zmiana) | `action` | + `competition_cancel`, `competition_unpublish` | | | |

Funkcje (nowe / zmienione):
- `competition_seats_left(competition_id)` — `anon`, `security definer`; jak `event_seats_left` (`null` — bez limitu, nieopublikowane, odwołane).
- `competitions_tickets_guard` (wyzwalacz) — przy opłaconych wejściówkach: `competition_has_tickets` dla zmiany `ticket_price`, usunięcia i `published → draft`;
  `capacity_below_sold`. `competitions_cancel_guard` — `cancelled_at`/`cancel_reason`/`cancelled_by` tylko przez `cancel_competition`; odwołane — zmiana tylko `description`, `cancel_reason`, bez usuwania i cofania publikacji.
- `create_tpay_order`, `create_on_site_order`, `grant_pass` — nowy argument celu (`competition_id`) obok `product_id` / `event_id`; błędy `competition_unavailable`, `competition_cancelled`, `sales_closed`, `sold_out`.
- `fulfil_order`, `pass_valid_on`, `passes_valid_on`, `passes_for_range_entry`, `self_entry_passes`, `revert_order_refund`, `cancel_order`, `user_passes_cancelled_event`,
  `orders_reject_cancelled_event`, `range_blocked_on`, `range_blocked_between` — uwzględniają `competition_id` i `competitions.cancelled_at`.
- `cancel_competition(competition_id, reason)`, `admin_competition_refunds(competition_id)` — admin; `event_refund_claim` obejmuje zamówienia obu rodzajów.
- `admin_list_orders`, `staff_*` listy sprzedaży, `my`-widoki `/konto/` — zwracają `competition_id` i daty zawodów.

Stany zamówienia i uprawnienia — bez zmian (SPEC-003 §5, SPEC-012 §5). Stan zawodów: `draft ⇄ published`, `published → odwołane` (`cancelled_at`, nieodwracalne);
`published → draft` zablokowane przy opłaconych wejściówkach.

### RLS
- `competitions`: bez zmian polityk; `select` kolumn `ticket_price`, `capacity`, `external_url`, `cancelled_at`, `cancel_reason` dla `anon`/`authenticated` (tylko opublikowane, jak dziś);
  `cancelled_by` — bez odczytu publicznego. Zapis — `is_organizer()` (admin), z wyzwalaczami powyżej.
- `orders`, `user_passes` — bez zmian (własne + `is_staff()`); zapis tylko funkcjami `security definer` i Edge Functions.

## 6. Interfejs użytkownika

Skill `awesome-design`: wszystkie elementy składają się z istniejących wzorców `DESIGN.md` (formularz panelu, `.button` / `.button-primary`, `.tag` „Odwołane”,
wiersz kalendarza `CalendarCard`, okno dialogowe akcji nieodwracalnej) — bez zmian `DESIGN.md`. Telefon najpierw (320 px), pola dotyku ≥ 44 px.

| Adres | Zmiana |
| --- | --- |
| `/panel/zawody/nowe/`, `/panel/zawody/edytuj/?id=` | Pola z AC-1 (jak `CalendarEventForm`: `.field-label`, `.input`, `inputmode="decimal"` / `"numeric"` / `type="url"`, `autocomplete="off"`, błędy `aria-invalid` + `aria-describedby`); sekcja „Odwołanie” z „Odwołaj zawody” (`<dialog>`, AC-24) i „Zwroty po odwołaniu” (AC-27) |
| `/panel/` | `.tag` „Uzupełnij cenę wejściówki” (AC-31), stan „Odwołane” |
| `/zawody/<slug>/` | Blok „Wejściówka” w nagłówku (cena Mono `tabular-nums`), wolne miejsca w `role="status"` (wczytywanie: bez liczby, bez skoku układu), primary „Kup wejściówkę” / tekst „Wyprzedane” / „Sprzedaż zakończona.”, „Więcej informacji”; odwołane — `.tag` „Odwołane” + powód |
| Kalendarz `/` (`CalendarCard`) | Cena, wolne miejsca, `.button` „Kup wejściówkę” (jak płatne wydarzenie) |
| `/oferta/zamowienie/?competition=` | Podsumowanie (AC-12) |
| `/panel/sprzedaz/`, `/panel/zamowienia/`, `/panel/zamowienia/przyznaj/`, `/konto/` | Zawody na listach wejściówek (AC-20…AC-23) |

Stany: błąd pobrania wolnych miejsc → przycisk „Kup wejściówkę” zostaje bez liczby miejsc (ostateczne sprawdzenie robi baza); zapis formularza — „Zapisywanie…”;
błąd odwołania — `role="alert"` „Nie udało się odwołać zawodów. Spróbuj ponownie.”.

Teksty (nowe w `i18n/pl.ts`): „Cena wejściówki (zł) *”, „Limit miejsc (opcjonalnie)”, „Od 1 do 1000. Puste pole — bez limitu.”, „Link (opcjonalnie)”,
„Np. wydarzenie na Facebooku albo strona z dodatkowymi informacjami.”, „Aby opublikować zawody, podaj cenę wejściówki.”,
„Zawody mają sprzedane wejściówki — zmiana niedostępna.”, „Uzupełnij cenę wejściówki”, „Wejściówka”, „Więcej informacji”, „Ważna w dniach zawodów: {dates}.”,
„Wejściówki na zawody nie podlegają odstąpieniu od umowy.”, „Ta wejściówka nie jest już dostępna.”, „Zawody zostały odwołane.”, „Odwołaj zawody” + okno (AC-24),
„Zwrot gotówki / na terminal — odwołanie zawodów”, e-mail (AC-28). Pozostałe — istniejące klucze wydarzeń (`priceRequired`, `priceInvalid`, `capacityInvalid`, `urlInvalid`, `capacityBelowSold`, `calendarCard.*`).

Dostępność: każde pole z `<label for>`; błędy ogłaszane i fokus na pierwszym błędnym; okno odwołania z `aria-labelledby`, Esc zamyka, fokus wraca na „Odwołaj zawody”;
„Odwołane” to tekst, nie tylko kolor; link „Więcej informacji” z informacją o nowej karcie.

## 7. Przypadki brzegowe

- Dwa zakupy o ostatnie miejsce → blokada wiersza zawodów; drugi dostaje `sold_out` („Wejściówki zostały wyprzedane.”).
- Zmiana terminu zawodów z sprzedanymi wejściówkami → dozwolona; `valid_until`/`expires_on` uprawnień **nie** zmieniają się automatycznie — ważność liczona jest
  z dat zawodów w chwili sprawdzenia (AC-18), więc wejściówka obowiązuje w nowych dniach; kto nie może przyjść — „Anuluj i zwróć” (SPEC-012 AC-22).
  `valid_until` w `/konto/` i e-mailu pokazuje daty zawodów z bazy, nie kopię.
- Skrócenie zawodów tak, że harmonogram wypada poza zakres — jak dziś (SPEC-001 AC-22).
- Odwołanie zawodów trwających (dzień 2 z 3) → zwrot pełnej kwoty, także za wejściówki użyte (jak SPEC-012 §7).
- Zawody z `blocks_passes = false` → karnety działają, wejściówka i tak jest potrzebna do udziału w zawodach (książka pokazuje oba rodzaje uprawnień).
- Szkic bez ceny utworzony przed migracją → przy edycji wymaga ceny (AC-2), publikacja zablokowana (AC-5).
- Wpłata Tpay za zamówienie anulowane po 24 h, a zawody wyprzedane → `paid` i uprawnienie powstaje, oznaczenie do decyzji admina (jak SPEC-003 §5).

## 8. Integracje

- **Tpay** (ADR-0002): `payments-create` przyjmuje `competition_id`; `payments-notify`, `payments-refund` bez zmian (działają na zamówieniu).
- **Edge Function `event-cancel`**: nowa akcja `competition` → `rpc/cancel_competition`; zwroty z kolejki `event_refund_claim` (wspólnej).
- **`mail-send`**: szablon `event_cancelled` dla zawodów (AC-28); `order_paid` — ważność „w dniach zawodów” (AC-17).
- **Faktury** (SPEC-004, SPEC-013): bez zmian — pozycja z `item_name`.
- **Przebudowa strony** (ADR-0003): zapis opublikowanych zawodów i odwołanie → `site-rebuild`; wolne miejsca pobierane w przeglądarce.

## 9. RODO

- Nowe kolumny zawodów nie zawierają danych osobowych poza `cancelled_by` (niepubliczne, `on delete set null`).
- `cancel_reason` publiczny — podpowiedź „Nie wpisuj danych osobowych.”.
- Wejściówka na zawody nie zbiera żadnych danych zawodnika poza powiązaniem z kontem (jak SPEC-003 §9). Zgłoszenie z danymi zawodnika — przyszła specyfikacja.

## 10. Decyzje i pytania

| Pytanie | Decyzja właściciela | Data |
| --- | --- | --- |
| Czy wejściówki na zawody wymagają zmiany regulaminu sprzedaży? | 1B: nie — obecny tekst wystarcza, zawody traktujemy jak wydarzenie | 2026-12-13 |
| Odwołanie zawodów ze sprzedanymi wejściówkami | 2B: w zakresie — „Odwołaj zawody” jak dla wydarzeń (zwroty, e-maile, „Odwołane”) | 2026-12-13 |
| Istniejące zawody bez ceny | 3B: migracja cofa publikację (szkic) do czasu podania ceny | 2026-12-13 |
| Pola, zakres limitu, link opcjonalny, brak trybu bezpłatnego/zewnętrznego | Z issue #256 | 2026-12-13 |

Założenia analityka (zatwierdzane razem ze specyfikacją):
1. Wejściówka na zawody działa jak na płatne wydarzenie: zakup online i na miejscu, prezent, faktura, bez odstąpienia, rezerwacja 30 min, sprzedaż do końca ostatniego dnia.
2. Cena wymagana przy każdym zapisie formularza (także szkicu); w bazie — tylko do publikacji (istniejące szkice bez ceny pozostają poprawne).
3. Cofnięcie publikacji zawodów z opłaconymi wejściówkami zablokowane (zawody znikałyby z kalendarza kupującym) — do odwołania służy „Odwołaj zawody”.
4. Link pokazywany jako „Więcej informacji” na stronie zawodów, nie na karcie kalendarza.
5. Model: `competition_id` w `orders` i `user_passes`, rodzaj uprawnienia `event_ticket` (ADR-0013).

Otwarte: brak.

## 11. Zadania

Kolejność realizacji (każde ≤ ok. 400 linii):
1. #257 Baza: kolumny `competitions`, `orders.competition_id`, `user_passes.competition_id`, warunki publikacji, `competition_seats_left`, `competitions_tickets_guard`, migracja 3B, testy pgTAP (AC-5…AC-7, AC-30, §5).
2. #258 Formularz zawodów w panelu: pola, walidacja, blokady, tag w `/panel/` (AC-1…AC-8, AC-31).
3. #259 Zakup online: `create_tpay_order`, `fulfil_order`, ważność (`pass_valid_on`, `passes_*`, `self_entry_passes`), `payments-create`, podsumowanie `?competition=`, e-mail `order_paid`, `/konto/` (AC-12…AC-20).
4. #260 Strona zawodów i karta w kalendarzu: cena, wolne miejsca, „Kup wejściówkę”, „Więcej informacji” (AC-9…AC-11).
5. #261 Sprzedaż na miejscu, prezent i zamówienia w panelu (AC-21…AC-23).
6. #262 Odwołanie zawodów — baza: kolumny, `cancel_competition`, wyzwalacze, `admin_competition_refunds`, blokada karnetów, kolejka zwrotów, testy pgTAP (AC-25, AC-26, AC-29).
7. #263 Odwołanie zawodów — UI i funkcje: `event-cancel`, `mail-send`, okno, lista zwrotów, „Odwołane” na stronie i karcie (AC-24, AC-26…AC-28).
