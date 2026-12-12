# ADR-0012: Samodzielny wpis Prowadzącego — dostęp z uprawnień prowadzącego, osobne funkcje

- Data: 2026-12-12
- Status: proponowana (zatwierdzenie = merge SPEC-016, decyzje 1-A, 2-A w #244)

## Kontekst
SPEC-016 pozwala Prowadzącemu z zatwierdzonymi uprawnieniami (SPEC-007) wpisać do książki siebie i osobę towarzyszącą,
bez Obsługi i bez dyżuru. Dotychczasowe funkcje wpisu (`create_range_log_entry`, `staff_*`, `passes_for_range_entry`)
chroni `can_keep_range_log()` (Obsługa lub dyżurny, ADR-0007) i pozwalają wpisać dowolną osobę z dowolnym Prowadzącym.

## Decyzja
- Bez nowej roli i bez zapisu uprawnienia. `public.is_self_entry_officer()` liczona przy każdym wywołaniu: zgłoszenie
  z konta wywołującego „na liście” (`is_active and status = 'approved'`) i `profiles.is_range_ready`.
- **Nie** rozszerzamy `can_keep_range_log()`. Samodzielny wpis ma osobne, wąskie funkcje `security definer`
  (`create_self_range_log_entry`, `self_entry_passes`, `self_find_companion_by_qr`, `self_companion_entry_data`), w których
  osoba (`auth.uid()`) i Prowadzący (zgłoszenie wywołującego) są ustalane w bazie, a nie przekazywane z klienta.
  Wspólna logika zapisu wpisu i zużycia — w funkcji wewnętrznej używanej przez obie ścieżki.
- Jedyna zmiana polityki: `insert` do bucketu `signatures` = `can_keep_range_log() or is_self_entry_officer()`.
- Interfejs: stan bramki panelu `self` na `/panel/ksiazka/?tryb=samodzielny` (dowolna rola + `rpc/is_self_entry_officer`).

## Konsekwencje
- Prowadzący z uprawnieniami nie dostaje wyszukiwarki osób, uzupełniania cudzych danych, listy dzisiejszych wpisów ani adnotacji —
  rozszerzenie `can_keep_range_log()` dałoby mu je wszystkie.
- Ukrycie lub cofnięcie zgłoszenia albo wyczyszczenie danych profilu odcina dostęp od razu, bez zadań w tle.
- Dwie ścieżki zapisu wpisu: zmiany reguł wpisu (np. ważność uprawnień) trzeba robić w funkcji wspólnej, nie w jednej ze ścieżek.
