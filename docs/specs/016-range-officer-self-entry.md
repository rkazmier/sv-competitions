# SPEC-016: Samodzielny wpis Prowadzącego do książki (z `/konto/`)

- Status: szkic (merge = zatwierdzenie)
- Issue z pomysłem: #244 (rozszerza SPEC-005, SPEC-007, SPEC-008, SPEC-014)
- Decyzje: ADR-0012 (dostęp do samodzielnego wpisu wynika z uprawnień prowadzącego, nie z roli ani dyżuru)
- Zadania: #245, #246, #247 (kolejność w sekcji 11)

## 1. Cel

Prowadzący strzelanie z zatwierdzonymi uprawnieniami (SPEC-007) może strzelać pod własnym nadzorem. Sam wpisuje się do książki
rejestru pobytu z `/konto/` — bez Obsługi i bez dyżurnego — oraz może dopisać osobę towarzyszącą, za którą odpowiada.
Prowadzącym obu wpisów jest on sam.

## 2. Zakres

**W zakresie:**
- Przycisk „Wpisz się do książki” w karcie karnetu w `/konto/` (pod „Pokaż kod na pełnym ekranie”, SPEC-014 AC-29).
- Tryb samodzielnego wpisu w `/panel/ksiazka/` (`?tryb=samodzielny`) — te same kroki i komponenty co wpis Obsługi:
  uprawnienie → podpis (z regulaminem) → potwierdzenie; Prowadzący = on sam, bez „Zmień”.
- Osoba towarzysząca Prowadzącego: z kontem (kod QR tej osoby) albo bez konta; własny podpis, bez zużycia uprawnienia.
- Sprawdzanie warunków w bazie (funkcje `security definer`), nie tylko w UI.
- Brak uprawnienia na dziś → link do Oferty (zakup online), bez wpisu bez opłaty (decyzja 1-A).

**Poza zakresem:**
- Wpisywanie innych osób niż on sam i jego osoba towarzysząca; wyszukiwarka osób (`staff_search_people`).
- Uzupełnianie danych innej osoby (`staff_complete_profile`) — osobę towarzyszącą z brakami wpisuje się jako osobę bez konta.
- Sprzedaż na miejscu, lista dzisiejszych wpisów, adnotacje, przegląd i eksport książki.
- Ograniczenie godzinami otwarcia (decyzja 2-A — jak SPEC-012 AC-39, godziny nie blokują wpisów).
- Zmiana dyżurnego; samodzielny wpis nie wpływa na dyżurnego dnia (SPEC-007 US-4).
- Link w nagłówku strony (wejście tylko z `/konto/`).

## 3. Role i uprawnienia

„Prowadzący z uprawnieniami” = zalogowany użytkownik (dowolna rola), którego zgłoszenie prowadzącego
(`range_officers.profile_id = auth.uid()`) jest „na liście” (`is_active and status = 'approved'`), a jego profil ma
`is_range_ready = true` (SPEC-002 AC-10). Stan liczony przy każdym wywołaniu — bez nowej roli i bez zapisu uprawnienia.
„Ukryj mnie dla innych” nie ma znaczenia.

| Rola | Widzi | Może zmienić |
| --- | --- | --- |
| Prowadzący z uprawnieniami | Własne dane wpisu (z profilu), własne uprawnienia ważne dziś, godzinę własnego dzisiejszego wpisu; dane osoby towarzyszącej z kontem po zeskanowaniu jej kodu QR (imię i nazwisko, decyzja z organem albo adres, gotowość do wpisu) | Tworzy własny wpis (z uprawnieniem) i wpisy osób towarzyszących (bez uprawnienia), w obu Prowadzący = on sam |
| Pozostali użytkownicy | Brak przycisku; `/panel/ksiazka/?tryb=samodzielny` → „Nie masz uprawnień do panelu.” | — |
| Obsługa, admin, dyżurny z konta | Bez zmian (SPEC-005, SPEC-008); jeśli sami są Prowadzącymi z uprawnieniami — mogą też użyć trybu samodzielnego | Bez zmian |

Prowadzący z uprawnieniami **nie** dostaje odczytu tabel `range_log` (poza `my_range_entries()`), `profiles` innych osób,
`range_officers`, `range_duty`, `user_passes` innych osób ani podpisów.

## 4. Historyjki i kryteria akceptacji

### US-1: Jako Prowadzący z uprawnieniami chcę wejść do samodzielnego wpisu z konta
- **AC-1**: Given jestem Prowadzącym z uprawnieniami When otwieram `/konto/` Then w karcie karnetu pod „Pokaż kod na pełnym ekranie” widzę przycisk-link „Wpisz się do książki” (→ `/panel/ksiazka/?tryb=samodzielny`), widoczny niezależnie od tego, czy mam aktywny karnet i kto jest dziś dyżurnym.
- **AC-2**: Given brak zgłoszenia, zgłoszenie `pending` / `rejected` / usunięte / ukryte przez admina albo profil bez „Gotowy do wpisu do książki” When otwieram `/konto/` Then przycisku z AC-1 nie ma (bez komunikatu w karcie).
- **AC-3**: Given warunki z AC-2 nie są spełnione When otwieram `/panel/ksiazka/?tryb=samodzielny` Then widzę „Nie masz uprawnień do panelu.” z dopiskiem „Samodzielny wpis wymaga zatwierdzonych uprawnień prowadzącego i kompletnych danych w „Twoje dane”.” i link „Wróć do konta”; nie widzę ekranu wyboru dyżurnego ani menu panelu.
- **AC-4**: Given jestem Prowadzącym z uprawnieniami When otwieram `/panel/ksiazka/?tryb=samodzielny` Then widzę nagłówek „Samodzielny wpis do książki”, link „Wróć do konta” i od razu krok wyboru uprawnienia dla siebie (bez skanu QR, wyszukiwarki, „Osoba bez konta”, menu panelu, listy dzisiejszych wpisów i „Kto prowadzi dziś strzelanie?”) — także gdy mam rolę Obsługi albo jestem dyżurnym.
- **AC-5**: Given mam już dziś wpis (dowolny, nie jako osoba towarzysząca) When wchodzę w tryb samodzielny Then widzę ostrzeżenie jak SPEC-005 AC-9: „Masz dziś wpis o 10:32. Kontynuować?”; „Kontynuuj” prowadzi do wyboru uprawnienia, „Dodaj osobę towarzyszącą” — do US-3 (bez nowego własnego wpisu).

### US-2: Jako Prowadzący z uprawnieniami chcę się wpisać, płacąc własnym uprawnieniem
- **AC-6**: Given mam uprawnienia ważne dziś (`pass_valid_on`, także blokada karnetów w dniu zawodów — SPEC-012 AC-41…AC-44) When jestem w kroku uprawnienia Then lista, kolejność, domyślny wybór i opisy skutku są jak SPEC-005 AC-10, AC-11.
- **AC-7**: Given nie mam uprawnienia ważnego dziś When jestem w kroku uprawnienia Then widzę „Brak ważnego karnetu lub wejścia na dziś.” i przycisk-link „Kup w Ofercie” (→ `/oferta/`) z podpowiedzią „Po opłaceniu wróć do konta i kliknij „Wpisz się do książki”.”; **nie** ma „Sprzedaj na miejscu” ani „Wpisz jako osobę towarzyszącą” (decyzja 1-A).
- **AC-8**: Given wybrane uprawnienie When przechodzę do podpisu Then widzę dane wpisu jak SPEC-005 AC-13 (data i godzina, moje imię i nazwisko, decyzja i organ albo adres), „Prowadzący: <moje imię i nazwisko>” **bez** przycisku „Zmień”, regulamin strzelnicy i pole podpisu z tymi samymi zasadami (AC-13, AC-14).
- **AC-9**: Given podpis When klikam „Zapisz wpis” Then podpis trafia do bucketu `signatures`, a `create_self_range_log_entry` w jednej transakcji tworzy wpis (osoba = ja, kopia danych z mojego profilu; Prowadzący = moje zgłoszenie; `created_by` = ja) i zużycie wybranego uprawnienia — jak SPEC-005 AC-15.
- **AC-10**: Given zapis się nie udał When wraca błąd Then komunikaty i zachowanie jak SPEC-005 AC-16; gdy w międzyczasie straciłem uprawnienia prowadzącego (`forbidden`) — „Nie masz już uprawnień do samodzielnego wpisu — wpis nie został zapisany.” i link „Wróć do konta”.
- **AC-11**: Given wpis zapisany When widzę „Wpisano do książki: <imię i nazwisko>, <godzina>.” Then mam przyciski „Dodaj osobę towarzyszącą” i „Wróć do konta” (bez „Następna osoba”).
- **AC-12**: Given wpis zapisany When otwieram `/konto/` Then wpis jest w „Historii wejść” z Prowadzącym = ja i wykorzystanym uprawnieniem (SPEC-005 AC-24); admin widzi go w przeglądzie i eksporcie jak każdy inny (SPEC-005 AC-26…AC-29).

### US-3: Jako Prowadzący z uprawnieniami chcę wpisać osobę towarzyszącą, za którą odpowiadam
- **AC-13**: Given mam dziś własny wpis (nie jako osoba towarzysząca; zrobiony samodzielnie, przez Obsługę lub dyżurnego) When klikam „Dodaj osobę towarzyszącą” (AC-5 lub AC-11) Then wybieram „Skanuj kod QR” (konto osoby towarzyszącej) albo „Osoba bez konta”; wyszukiwarki osób nie ma.
- **AC-14**: Given skanuję kod QR When kod należy do konta „Gotowego do wpisu do książki” Then widzę imię i nazwisko tej osoby i przechodzę do podpisu; nieznany kod — „Nie znaleziono konta dla tego kodu.”; mój własny kod — „To Twój kod. Zeskanuj kod osoby towarzyszącej.”; konto z brakami — „Ta osoba ma niekompletne dane. Niech uzupełni je w swoim koncie albo wpisz ją jako osobę bez konta.” (bez „Uzupełnij dane”).
- **AC-15**: Given „Osoba bez konta” When wpisuję Imię i nazwisko* oraz (Numer decyzji + Organ wydający) albo Adres zamieszkania Then walidacja i klauzula informacyjna RODO przed podpisem jak SPEC-005 AC-18.
- **AC-16**: Given osoba towarzysząca wybrana When przechodzę do podpisu Then widzę jej dane wpisu, „Prowadzący: <moje imię i nazwisko>” bez „Zmień”, regulamin i pole podpisu; podpis składa osobiście osoba towarzysząca (tryb „podaj urządzenie”, SPEC-005 §6); kroku uprawnienia nie ma.
- **AC-17**: Given podpis osoby towarzyszącej When klikam „Zapisz wpis” Then `create_self_range_log_entry` z `is_companion = true` tworzy wpis bez zużycia (Prowadzący = ja, `created_by` = ja, `profile_id` = konto osoby albo brak); potwierdzenie jak AC-11 („Dodaj osobę towarzyszącą” pozwala dodać kolejną).
- **AC-18**: Given nie mam dziś własnego wpisu (np. otworzyłem spreparowane żądanie) When próbuję zapisać wpis osoby towarzyszącej Then baza odrzuca (`self_entry_required`), a UI pokazuje „Najpierw wpisz siebie — osobę towarzyszącą dodasz po własnym wpisie.”.

### US-4: Jako właściciel chcę, żeby baza pilnowała zasad samodzielnego wpisu
- **AC-19**: Given użytkownik niebędący Prowadzącym z uprawnieniami (w tym `pending` / `rejected` / usunięty / ukryty przez admina / profil bez `is_range_ready`) When wywołuje `create_self_range_log_entry`, `self_entry_passes`, `self_find_companion_by_qr` albo wgrywa plik do `signatures` Then baza odrzuca (`forbidden`).
- **AC-20**: Given Prowadzący z uprawnieniami When wywołuje `create_self_range_log_entry` Then nie może podać innego Prowadzącego ani innej osoby niż on sam przy wpisie z uprawnieniem (funkcja nie ma tych parametrów; osoba = `auth.uid()`, Prowadzący = jego zgłoszenie); przy wpisie osoby towarzyszącej `profile_id = auth.uid()` jest odrzucane (`companion_is_self`), a podanie uprawnienia — `pass_not_allowed`.
- **AC-21**: Given Prowadzący z uprawnieniami When wywołuje funkcje Obsługi i dyżurnego (`staff_find_by_qr`, `staff_search_people`, `staff_person_by_id`, `staff_complete_profile`, `create_range_log_entry`, `passes_for_range_entry` dla innej osoby, `create_on_site_order`) albo czyta tabele z §3 Then dostaje odmowę / zero wierszy jak dotąd (chyba że ma rolę Obsługi lub jest dziś dyżurnym).
- **AC-22**: Given dwa urządzenia jednocześnie zużywają moje ostatnie wejście When oba zapisują Then drugie dostaje `pass_not_valid` (blokada `for update`, jak SPEC-005 §7).

## 5. Model danych

Bez nowych tabel i kolumn. Samodzielny wpis rozpoznaje się po `range_log.created_by = range_log.profile_id` (własny wpis)
albo `created_by` = konto Prowadzącego wpisu (osoba towarzysząca) — bez nowej kolumny; widok książki i eksport bez zmian.

### Nowe funkcje (wszystkie `security definer`, `set search_path = ''`, `execute` dla `authenticated`)
- `is_self_entry_officer()` → `boolean`, `stable` — `true`, gdy istnieje `range_officers` z `profile_id = auth.uid()`,
  `is_active`, `status = 'approved'` i `profiles.is_range_ready` wywołującego. Zwraca tylko informację o wywołującym.
- `my_self_entry_officer_id()` (wewnętrzna, bez `execute` dla klientów) — `range_officers.id` z powyższego warunku albo `null`.
- `self_entry_passes()` — `is_self_entry_officer()`, inaczej `forbidden`; to samo co `passes_for_range_entry(auth.uid())`
  (kolejność `priority`, nazwa z zamówienia), bez zmiany `passes_for_range_entry`.
- `self_find_companion_by_qr(token)` — `is_self_entry_officer()`; minimum danych jak `staff_find_by_qr`: `id`, imię i nazwisko,
  `is_range_ready`, `is_self` (kod wywołującego); bez godzin wpisów i braków poszczególnych pól. Nieznany kod → brak wiersza.
- `self_companion_entry_data(profile_id)` — `is_self_entry_officer()`; dane wpisu osoby (imię i nazwisko, decyzja z organem
  albo adres) do ekranu podpisu — tylko dla konta odczytanego w tej samej sesji kodem QR (UI), baza sprawdza `is_range_ready`.
- `create_self_range_log_entry(p_id, p_signature_path, p_user_pass_id?, p_is_companion?, p_profile_id?, p_full_name?,
  p_permit_number?, p_permit_authority?, p_address?)` → `(id, entered_at)`:
  - `is_self_entry_officer()`, inaczej `forbidden`; Prowadzący = `my_self_entry_officer_id()` (kopia `full_name`);
  - idempotencja, ścieżka i istnienie pliku podpisu, kompletność danych, `for update` i `pass_valid_on(dziś)` — jak `create_range_log_entry`
    (wspólna logika wydzielona do funkcji wewnętrznej, bez zmiany zachowania `create_range_log_entry`);
  - `p_is_companion = false`: osoba = `auth.uid()` (`p_profile_id` i dane ręczne ignorowane → błąd `invalid_person`, gdy podane),
    uprawnienie wymagane i należące do wywołującego (`pass_required`, `pass_not_valid`);
  - `p_is_companion = true`: uprawnienie zabronione (`pass_not_allowed`), `p_profile_id <> auth.uid()` (`companion_is_self`),
    wywołujący ma dziś wpis `profile_id = auth.uid() and not is_companion` (`self_entry_required`);
  - `created_by = auth.uid()`; godziny otwarcia nie są sprawdzane (2-A).

### Zmiany istniejących obiektów
| Obiekt | Zmiana |
| --- | --- |
| `storage.objects` — „signatures: staff insert” | `can_keep_range_log() or is_self_entry_officer()` (odczyt nadal tylko admin) |

Bez zmian: `can_keep_range_log()`, `create_range_log_entry`, `passes_for_range_entry`, polityki `range_log`,
`range_log_annotations`, `profiles`, `range_officers`, `user_passes`, `pass_usages`; `my_range_entries()` (już zwraca własne wpisy z Prowadzącym).

## 6. Interfejs użytkownika

Skill `awesome-design`: bez nowych wzorców — wyłącznie istniejące komponenty z `DESIGN.md`.

| Adres | Zmiana |
| --- | --- |
| `/konto/` — pasmo `dark`, karta karnetu (SPEC-014 §6.10) | Pod `.button-primary` „Pokaż kod na pełnym ekranie” — `<a class="button">` (drugorzędny na ciemnym: tekst `on-dark`, linia `line-dark-strong`, min. 44 px, pełna szerokość jak przycisk nad nim) „Wpisz się do książki”; widoczny po `rpc/is_self_entry_officer` = `true`. Jeden przycisk główny w sekcji zostaje. W czasie wczytywania przycisku nie ma (bez skoku układu: przycisk dochodzi pod istniejącym) |
| Bramka panelu (`web/src/lib/panel.ts`) | Nowy stan `self`: parametr `tryb=samodzielny` na `/panel/ksiazka/` + `rpc/is_self_entry_officer` = `true` (dla każdej roli); bez parametru — dotychczasowe stany. Z parametrem i `false` → `forbidden` z dopiskiem AC-3. Inne strony z parametrem — ignorują go |
| `/panel/ksiazka/` (stan `self`) | Bez menu panelu; H1 „Samodzielny wpis do książki”, link „Wróć do konta” (`/konto/`); kroki: (ostrzeżenie AC-5) → uprawnienie → podpis → potwierdzenie → (osoba towarzysząca: QR / bez konta → podpis → potwierdzenie). Komponenty kroków, pola podpisu, regulaminu i trybu „podaj urządzenie” — te same co wpis Obsługi |

Stany: wczytywanie („Wczytywanie…” jak książka), brak uprawnienia na dziś (AC-7), błąd sieci / zapisu (SPEC-005 AC-16),
utrata uprawnień (AC-10), brak dostępu (AC-3), sukces (AC-11). Komunikaty błędów w `role="alert"`, potwierdzenie w `role="status"`;
po zmianie kroku focus na nagłówek kroku (jak w książce dziś). Na 320 px bez poziomego przewijania.

Komunikaty (i18n, `rangeSelfEntry.*`):
- „Wpisz się do książki”
- „Samodzielny wpis do książki”
- „Wróć do konta”
- „Samodzielny wpis wymaga zatwierdzonych uprawnień prowadzącego i kompletnych danych w „Twoje dane”.”
- „Masz dziś wpis o {time}. Kontynuować?” / „Kontynuuj” / „Dodaj osobę towarzyszącą”
- „Brak ważnego karnetu lub wejścia na dziś.” / „Kup w Ofercie” / „Po opłaceniu wróć do konta i kliknij „Wpisz się do książki”.”
- „Nie masz już uprawnień do samodzielnego wpisu — wpis nie został zapisany.”
- „To Twój kod. Zeskanuj kod osoby towarzyszącej.”
- „Ta osoba ma niekompletne dane. Niech uzupełni je w swoim koncie albo wpisz ją jako osobę bez konta.”
- „Najpierw wpisz siebie — osobę towarzyszącą dodasz po własnym wpisie.”
- Pozostałe (potwierdzenie, błędy zapisu, „Skanuj kod QR”, „Osoba bez konta”, „Nie znaleziono konta dla tego kodu.”) — istniejące klucze książki.

## 7. Przypadki brzegowe

- Admin ukrywa zgłoszenie / zgłoszenie wraca do `pending` / użytkownik czyści dane w profilu w trakcie wpisu → zapis `forbidden` (AC-10); plik podpisu usuwa zadanie retencji po 24 h (SPEC-005 AC-31).
- Prowadzący jest też dziś dyżurnym → w `/konto/` widzi oba przyciski (SPEC-008 AC-1 i AC-1 tutaj); tryb samodzielny wpisuje tylko jego i jego osobę towarzyszącą.
- Dzień zawodów z blokadą karnetów → ważne tylko wejściówki (AC-6); bez wejściówki — AC-7.
- Wpis poza godzinami otwarcia → dozwolony (2-A); godziny są tylko informacją (SPEC-012 AC-39).
- Dwa własne wpisy jednego dnia → dozwolone z ostrzeżeniem (AC-5); drugi zużywa kolejne uprawnienie, chyba że wejściówka obejmuje dziś.
- Osoba towarzysząca, która sama jest Prowadzącym z uprawnieniami → wpisana jako towarzysząca (Prowadzący = wpisujący); może też wpisać się sama.
- Ta sama osoba towarzysząca dwa razy dziennie → dozwolone (jak SPEC-005 §7).
- Wpis około północy → dzień liczony z `range_today()` bazy; osoba towarzysząca po północy wymaga własnego wpisu z nowego dnia (AC-18).
- Utrata sesji w trakcie → stan `signedOut` jak na innych stronach panelu; po zalogowaniu Prowadzący wraca przyciskiem z `/konto/` (podpis nie jest zapisany jako wpis). *(Od SPEC-020: brak sesji przy wczytaniu strony → przekierowanie na `/logowanie/?next=%2Fpanel%2Fksiazka%2F%3Ftryb%3Dsamodzielny` i powrót do trybu samodzielnego po zalogowaniu.)*

## 8. Integracje

Brak nowych. Storage `signatures` — rozszerzenie polityki `insert` (§5). Zakup w Ofercie — istniejący przepływ Tpay (SPEC-003).

## 9. RODO

- Nowy krąg odbiorców: Prowadzący z uprawnieniami widzi dane osoby towarzyszącej z kontem (imię i nazwisko, decyzja z organem
  albo adres) wyłącznie po zeskanowaniu jej kodu QR, okazanego przez nią osobiście — ten sam zakres co Obsługa przy wpisie.
  Brak wyszukiwania osób, brak odczytu cudzych uprawnień, wpisów i podpisów.
- Dane osoby towarzyszącej bez konta trafiają tylko do wpisu (jak SPEC-005 AC-18), z klauzulą informacyjną przed podpisem.
- Cel i przechowywanie bez zmian (SPEC-005 §9: obowiązek prowadzenia książki, 1 rok). Kto wpisał — `range_log.created_by`.

## 10. Decyzje i pytania

| Pytanie | Decyzja właściciela | Data |
| --- | --- | --- |
| Kto może się wpisać samodzielnie | Z issue: zatwierdzone, aktywne uprawnienia prowadzącego + „Gotowy do wpisu do książki”; niezależnie od dyżuru; sprawdzanie w bazie | 2026-12-12 (#244) |
| Kogo wpisuje | Uzupełnienie właściciela: siebie i osobę towarzyszącą (z kontem lub bez, z jej podpisem); Prowadzący = on sam, bez „Zmień”; innych osób nie | 2026-12-12 (#244) |
| Brak ważnego uprawnienia na dziś | 1-A: komunikat i „Kup w Ofercie”; bez wpisu siebie jako osoby towarzyszącej — każde samodzielne wejście opłacone | 2026-12-12 (#244) |
| Godziny otwarcia | 2-A: bez ograniczenia godzinami (jak SPEC-012 AC-39) | 2026-12-12 (#244) |

Założenia analityka (zatwierdzane razem ze specyfikacją): wybór uprawnienia, regulamin i podpis palcem jak SPEC-005;
osobę towarzyszącą dodaje dopiero po własnym wpisie z tego dnia (baza: `self_entry_required`) — wejście Prowadzącego jest opłacone, zanim
odpowiada za kogoś; osoba towarzysząca z kontem tylko przez jej kod QR (bez wyszukiwarki osób) i bez uzupełniania jej danych —
minimalizacja danych; tryb na tej samej stronie `/panel/ksiazka/` z parametrem `?tryb=samodzielny`; przycisk drugorzędny
(jeden przycisk główny w sekcji); bez nowej kolumny w `range_log` i bez nowej akcji w `audit_log` (jak pozostałe wpisy — `created_by`).

Otwarte: brak.

## 11. Zadania

1. #245 Baza: `is_self_entry_officer()`, `self_entry_passes()`, `self_find_companion_by_qr()`, `self_companion_entry_data()`,
   `create_self_range_log_entry()`, polityka `signatures`, testy pgTAP (AC-9, AC-17…AC-22 po stronie bazy).
2. #246 UI: przycisk w `/konto/`, stan `self` w bramce panelu, własny wpis w trybie samodzielnym, testy Vitest i E2E (AC-1…AC-12).
3. #247 UI: osoba towarzysząca w trybie samodzielnym (QR / bez konta), testy Vitest i E2E (AC-13…AC-18).
