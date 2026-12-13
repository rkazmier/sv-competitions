# Słownik pojęć

Nazwy w kodzie (EN) i w interfejsie (PL). Analityk uzupełnia słownik przy każdej specyfikacji.

| PL (UI) | EN (kod) | Definicja |
| --- | --- | --- |
| Kalendarz strzelnicy | `calendar` | Publiczna lista nadchodzących wpisów: zawodów i wydarzeń |
| Wpis w kalendarzu | `calendar_entry` | Zawody albo wydarzenie (`kind`: `competition` / `event`) |
| Wydarzenie | `calendar_event` | Wpis o czymś, co odbywa się na strzelnicy: nazwa, termin, opis, kategoria, link zewnętrzny ze szczegółami |
| Kategoria wydarzenia | `event_category` | Rodzaj wydarzenia z listy prowadzonej w panelu |
| Link do szczegółów | `external_url` | Adres strony organizatora wydarzenia (spoza aplikacji) |
| Zawody | `competition` | Wpis w kalendarzu organizowany przez Steel Valley: termin (data początku, opcjonalnie końca), dyscyplina, regulamin, matchbook, harmonogram; płatne — wejściówka przez Ofertę (SPEC-018); później także zapisy i wyniki |
| Szkic | `draft` | Stan zawodów lub wydarzenia widocznego tylko dla organizatora |
| Opublikowane | `published` | Stan zawodów lub wydarzenia widocznego publicznie |
| Regulamin | `rulebook` | Dokument PDF w bibliotece regulaminów; wybierany przy zawodach, wymagany do publikacji |
| Biblioteka regulaminów | `rulebooks` | Lista wcześniej wczytanych regulaminów |
| Matchbook | `matchbook` | Opcjonalny PDF zawodów z opisem torów/konkurencji |
| Harmonogram | `schedule` | Lista punktów zawodów |
| Punkt harmonogramu | `schedule_item` | Dzień, opcjonalna godzina i opis (np. „08:00 — rejestracja”) |
| Przebudowa strony | `site rebuild` | Ponowne wygenerowanie stron publicznych po zmianie danych |
| Dyscyplina | `discipline` | Rodzaj konkurencji z listy prowadzonej w panelu; wybrane dyscypliny mają ranking |
| Zgłoszenie | `registration` | Zapis zawodnika na konkretne zawody |
| Lista rezerwowa | `waitlist` | Zgłoszenia ponad limit miejsc, w kolejności zapisu |
| Zawodnik | `competitor` | Użytkownik zapisujący się na zawody (pojęcie przyszłej specyfikacji rejestracji; nie jest rolą konta) |
| Organizator | — | Dawna rola konta; od SPEC-002 = Admin (ADR-0004) |
| Opłata startowa | `entry_fee` | Kwota za start, w groszach (integer), waluta PLN |
| Płatność | `payment` | Transakcja Tpay lub wpłata oznaczona ręcznie |
| Wynik | `result` | Rezultat zawodnika w zawodach |
| Ranking | `ranking` | Klasyfikacja sezonowa dyscypliny wg zasad punktacji |
| Sezon | `season` | Okres, za który liczony jest ranking |

## Konta i role (SPEC-002)

| PL (UI) | EN (kod) | Definicja |
| --- | --- | --- |
| Użytkownik | `user` | Rola konta klienta strzelnicy: kupuje w Ofercie, uzupełnia dane, pokazuje kod QR |
| Obsługa strzelnicy | `staff` | Rola konta: skanuje kod QR, robi wpisy do książki, rejestruje sprzedaż na miejscu |
| Admin | `admin` | Rola konta: wszystko co obsługa + kalendarz, produkty i ceny, prowadzący, konta i role, przegląd książki |
| Panel użytkownika / Moje konto | `account` (`/konto/`) | Strona konta klienta: dane, kod QR, karnety, płatności, wejścia |
| Kod QR | `qr_token` | Losowy token konta zakodowany w QR; bez danych osobowych; można wygenerować nowy |
| Numer decyzji | `permit_number` | Numer decyzji (pozwolenia na broń) |
| Organ wydający | `permit_authority` | Organ, który wydał decyzję |
| Adres zamieszkania | `address` | Jedno pole tekstowe; alternatywa dla numeru decyzji przy wpisie do książki |
| Gotowy do wpisu do książki | `is_range_ready` | Ma imię i nazwisko oraz (numer decyzji + organ albo adres) |
| Dziennik zmian | `audit_log` | Zapis zmian danych użytkownika przez inne osoby, ról, usunięć kont, zwrotów, faktur, eksportów książki |

## Oferta (SPEC-003)

| PL (UI) | EN (kod) | Definicja |
| --- | --- | --- |
| Oferta | `offer` (`/oferta/`) | Sklep strzelnicy: karnety, wejścia, wejściówki |
| Produkt | `product` | Pozycja Oferty z ceną ustawianą przez admina |
| Karnet ilościowy | `entries` | Produkt na N wejść; każde wejście zmniejsza licznik o 1 |
| Wejście jednorazowe | `single_entry` | Jedno wejście w wariancie weekend (sob.–niedz.) lub dzień powszedni (pn–pt) |
| Wejściówka | `event_ticket` | Uprawnienie wejścia na płatne wydarzenie Steel Valley albo na zawody, ważne w ich dniach (zawody — `competition_id`, SPEC-018) |
| Cena wejściówki | `ticket_price` | Cena wejściówki na płatne wydarzenie lub zawody (grosze); przy zawodach wymagana do publikacji (SPEC-018) |
| Limit miejsc | `capacity` | Maksymalna liczba wejściówek (1–1000); puste — bez limitu |
| Tryb wydarzenia | `access_mode` | `external` (zewnętrzne), `free` (otwarte, bezpłatne), `paid` (płatne przez Ofertę) |
| Zamówienie | `order` | Zakup jednego produktu lub wejściówki; płatność Tpay albo na miejscu |
| Numer zamówienia | `order_number` | Czytelny numer zamówienia `SV-RRRR-NNNNNN` (rok utworzenia, licznik ciągły; SPEC-006); nie jest numerem faktury |
| Sprzedaż na miejscu | `on_site` | Zamówienie opłacone gotówką lub terminalem, rejestrowane przez obsługę |
| Uprawnienie (karnet w koncie) | `user_pass` | To, co powstaje z opłaconego zamówienia; ważne 1 rok od zakupu |
| Zużycie | `pass_usage` | Wykorzystanie uprawnienia przy wpisie do książki (historia karnetu) |
| Zwrot | `refund` | Anulowanie uprawnienia i zwrot pieniędzy: pełny (niewykorzystane, odwołanie wydarzenia) albo częściowy przy odstąpieniu (SPEC-012) |
| Przyznanie karnetu | `pass grant` (`grant_pass`) | Wydanie przez admina produktu lub wejściówki osobie z kontem bez płatności: zamówienie 0,00 zł z metodą „Prezent” (SPEC-010) |
| Prezent | `gift` | Metoda zamówienia przyznanego przez admina (`orders.payment_method`); bez faktury |
| Powód przyznania | `order_grants.reason` | Wymagany opis, dlaczego przyznano karnet; widoczny tylko dla admina |
| Anulowanie przyznania | `cancel_pass_grant` | Anulowanie prezentu przez admina, także częściowo wykorzystanego; bez zwrotu pieniędzy |

## Regulamin sprzedaży w Ofercie (SPEC-012)

| PL (UI) | EN (kod) | Definicja |
| --- | --- | --- |
| Wersja regulaminu | `terms_version` | Data obowiązywania regulaminu sprzedaży zaakceptowanego przy zamówieniu online; PDF `regulamin-sprzedazy-<data>.pdf` |
| Zgoda na korzystanie przed upływem 14 dni | `early_performance_consent` | Obowiązkowa przy zakupie online karnetu lub wejścia jednorazowego; data zapisana w zamówieniu |
| Odstąpienie od umowy | `withdrawal` | Oświadczenie klienta w ciągu 14 dni od opłacenia zamówienia online; karnet anulowany, zwrot proporcjonalny |
| Okno odstąpienia | `withdrawal window` | Od dnia opłacenia do dnia opłacenia + 14 dni włącznie (Europe/Warsaw) |
| Zwrot częściowy | `refund_amount` | Kwota zwrotu mniejsza niż cena: cena − wartość wykorzystanych wejść (zaokrąglona w dół) |
| Kolejka e-maili | `email_outbox` | E-maile aplikacji do wysłania przez SMTP sprzedawcy, z ponowieniami |
| Potwierdzenie zamówienia | `order_paid` (e-mail) | E-mail po opłaceniu zamówienia online z regulaminem w PDF (trwały nośnik) |
| Odwołane wydarzenie | `cancelled_at` | Wydarzenie oznaczone „Odwołane”; wszystkie wejściówki anulowane i zwrócone |
| Odwołane zawody | `competitions.cancelled_at` | Zawody oznaczone „Odwołane” (SPEC-018); wszystkie wejściówki anulowane i zwrócone jak przy wydarzeniu |
| Blokada karnetów | `blocks_passes` | Flaga zawodów/wydarzenia: w ich dniach karnety i wejścia jednorazowe nie obowiązują |
| Zamknięcie strzelnicy | `range_closure` | Okres ponad 7 dni zamknięcia z przyczyn sprzedawcy; przedłuża ważność uprawnień o liczbę dni |
| Godziny otwarcia | `opening_hours` | Godziny strzelnicy na dni tygodnia i wyjątki (`opening_hours_exceptions`); informacja publiczna |

## Faktury (SPEC-004, SPEC-013)

| PL (UI) | EN (kod) | Definicja |
| --- | --- | --- |
| Dane do faktury | `billing_details` | NIP, nazwa i adres firmy (ulica i numer, kod pocztowy, miejscowość) zapisane w profilu |
| Faktura | `invoice` | Od SPEC-013 wystawiana automatycznie w inFakt i wysyłana do KSeF; w aplikacji numer faktury i numer KSeF |
| Do wystawienia ręcznie | `manual_todo` | Faktura do zamówienia opłaconego przed włączeniem inFakt — admin wystawia i oznacza ręcznie (SPEC-004) |
| inFakt | `infakt` | Serwis księgowy z API, w którym aplikacja wystawia faktury i wysyła je do KSeF (ADR-0010) |
| KSeF | `ksef` | Krajowy System e-Faktur Ministerstwa Finansów; numer KSeF potwierdza przyjęcie faktury |
| Zadanie faktury | `invoice_job` | Wpis kolejki wystawiania faktury dla zamówienia, ze stanem (`invoice_jobs.status`) |
| Stan faktury | `invoice_jobs.status` | `manual_todo`, `awaiting_approval`, `queued`, `creating`, `issued`, `ksef_pending`, `ksef_accepted`, `ksef_rejected`, `needs_review`, `failed`, `issued_manually`, `cancelled` (SPEC-013 §5) |
| Do zatwierdzenia | `awaiting_approval` | Faktura z danymi niezweryfikowanymi; czeka na „Zatwierdź i wystaw” admina |
| Do sprawdzenia | `needs_review` | Stan niepewny lub błąd danych; ponowienie tylko przez admina |
| Do działania | `action` (zakładka) | Faktury wymagające działania admina; liczba w menu „Faktury (n)” |
| Oznaczona ręcznie | `issued_manually` | Faktura oznaczona przez admina jako wystawiona poza automatem (tryb ręczny albo awaryjny z notatką) |
| Stawka VAT | `invoice_vat_rate()` | Stała stawka 23% dla każdej pozycji faktury; jedno miejsce w kodzie (funkcja SQL), zmiana przez PR |
| Dane niezweryfikowane | `manual` | Dane firmy wpisane ręcznie, bez potwierdzenia w rejestrze |

## Książka rejestru pobytu (SPEC-005)

| PL (UI) | EN (kod) | Definicja |
| --- | --- | --- |
| Książka rejestru pobytu na strzelnicy | `range_log` | Elektroniczna książka wejść; wpisy niezmienne, przechowywane 1 rok |
| Wpis do książki | `range_log entry` | Data i godzina, imię i nazwisko, numer decyzji z organem lub adres, prowadzący, podpis |
| Prowadzący strzelanie | `range_officer` | Osoba z listy admina albo zatwierdzony użytkownik z konta (imię i nazwisko, nr legitymacji, instytucja), wskazywana przy wpisie do książki |
| Uprawnienia prowadzącego (zgłoszenie z konta) | `range_officer` z `profile_id` | Zgłoszenie użytkownika w „Twoje dane”; statusy: czeka na zatwierdzenie (`pending`), zatwierdzone (`approved`), odrzucone (`rejected`) — SPEC-007 |
| Ukryj mnie dla innych | `hide_from_others` | Zatwierdzony Prowadzący z konta nie jest na listach wyboru; Obsługa znajdzie go tylko wyszukiwarką; przy własnym wpisie jest pierwszy |
| Dyżurny Prowadzący | `range_duty` | Prowadzący na dany dzień dla całej strzelnicy; domyślny Prowadzący każdego wpisu. Wynika ze zmiany w książce, dyżurnego zawodów / wydarzenia albo grafiku (w tej kolejności) |
| Grafik dyżurów | `range_duty` (`source = schedule`) | Dyżurni ustawieni z wyprzedzeniem na kolejne dni (do 90), `/panel/dyzury/` |
| Dostęp dyżurnego do książki | `can_keep_range_log` | Dyżurny Prowadzący z konta prowadzi wpisy w `/panel/ksiazka/` tylko w czasie dyżuru, bez zmiany dyżurnego i sprzedaży (SPEC-008) |
| Samodzielny wpis Prowadzącego | `self_entry` (`is_self_entry_officer`) | Prowadzący z zatwierdzonymi uprawnieniami i „Gotowy do wpisu” wpisuje z `/konto/` siebie (z uprawnieniem) i osobę towarzyszącą; Prowadzący = on sam; bez dyżuru (SPEC-016) |
| Dyżurny Prowadzący zawodów / wydarzenia | `duty_range_officer_id` | Opcjonalny dyżurny na wszystkie dni zawodów lub wydarzenia; ma pierwszeństwo przed grafikiem |
| Nr legitymacji | `license_number` | Numer legitymacji prowadzącego strzelanie |
| Instytucja | `institution` | Wydawca legitymacji prowadzącego: PZSS, LOK, PZŁ, Inne (z nazwą wpisaną ręcznie — `institution_other`) |
| Osoba towarzysząca | `companion` | Osoba wpisywana do książki bez zużycia uprawnienia |
| Podpis | `signature` | Obraz podpisu odręcznego złożonego palcem na ekranie, w prywatnym buckecie |
| Adnotacja | `range_log_annotation` | Korekta wpisu: kto, kiedy, treść; wpis pozostaje bez zmian |
| Retencja | `retention` | Automatyczne usuwanie wpisów i podpisów starszych niż okres przechowywania |

## Teksty prawne (SPEC-011)

| PL (UI) | EN (kod) | Definicja |
| --- | --- | --- |
| Informacja o przetwarzaniu danych osobowych (klauzula) | `privacy notice` (`privacy.body`) | Skrócona informacja RODO przy rejestracji, pierwszym logowaniu i wpisie bez konta; zgodna z polityką prywatności |
| Polityka prywatności | `privacy policy` (`privacyPolicy`) | Pełny opis przetwarzania danych w serwisie pod `/polityka-prywatnosci/`, z datą „Obowiązuje od” |
| Regulamin strzelnicy | `range rules` (`/regulamin-strzelnicy/`) | Regulamin użytkowania strzelnicy; publiczna strona i ta sama treść przed podpisem w książce pobytu (SPEC-014) |

## Wygląd (SPEC-014, ADR-0011)

| PL (UI) | EN (kod) | Definicja |
| --- | --- | --- |
| Pasek statusu strzelnicy | `range status bar` | Pasek pod hero strony głównej: dziś otwarte/zamknięte z godzinami, adres, liczba wydarzeń w miesiącu, link do regulaminu strzelnicy |
| Najbliższe zawody | `next competition` | Karta w hero: najbliższe opublikowane zawody (nazwa, dyscyplina, data, start) z linkiem do strony zawodów |
| Karta karnetu | `pass card` | Ciemna karta w Moim koncie: uprawnienie wygasające najwcześniej, licznik wejść, ważność, kod QR konta |
| Filtr kategorii | `category filter` (`.chip`) | Pigułka nad kalendarzem zawężająca wpisy do zawodów Steel Valley albo jednej kategorii wydarzeń |
| Powierzchnia ciemna / jasna | `on-dark` / domyślna | Tryb wyglądu wynikający z miejsca: ciemny w częściach wizerunkowych, jasny w roboczych |
| Znak (marki) | `brand mark` (`.brand-mark`, `assets/logo/`) | Graficzny symbol Steel Valley (wieniec z bruzd i dno pocisku, SPEC-015) obok logotypu; osobny plik na ciemne i na jasne tło |
