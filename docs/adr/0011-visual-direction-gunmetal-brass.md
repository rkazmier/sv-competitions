# ADR-0011: Kierunek wizualny „Gunmetal & Brass” — dwa tryby powierzchni i nowe fonty

- Data: 2026-12-11
- Status: przyjęta (#222, SPEC-014); zmienia SPEC-001 §6.1 i `DESIGN.md`

## Kontekst
Dotychczasowy wygląd (jasna stal, jeden stalowy akcent, Inter / Inter Display 400/600, mosiądz tylko jako ozdobnik) jest poprawny,
ale płaski i mało charakterystyczny. Właściciel chce, by strona wyglądała jak marka strzelnicy długodystansowej, a części robocze
(formularze, panel, książka pobytu) zostały czytelne w słońcu i w rękawiczkach.

## Decyzja
- **Dwa tryby powierzchni**: ciemny (`ink` / `gunmetal`) tylko w częściach wizerunkowych — hero i nagłówek strony głównej, pasek statusu,
  wyróżnione karty Oferty, pasmo konta z kartą karnetu, stopka; jasny (jasna stal) wszędzie indziej. Tryb wynika z miejsca, nie z ustawień
  systemu (`prefers-color-scheme` nie jest obsługiwany).
- **Mosiądz jako tekst**: dozwolony w trzech odcieniach o sprawdzonym kontraście — `highlight` i `brass-light` na ciemnym, `brass-text` na jasnym.
  Czerwony `signal` i zielony `open` — tylko kropki, nigdy tekst.
- **Fonty** (self-hosted, OFL, podzbiór latin + latin-ext, WOFF2): Archivo (zmienny, osie `wght` i `wdth` — nagłówki 700 przy `font-stretch: 118%`),
  Inter 400/500/600 (tekst), JetBrains Mono 400/500 (liczby, daty, ceny, eyebrow). Inter Display przestaje być używany.
  Waga 700 dozwolona wyłącznie dla nagłówków Archivo.
- **Kształty**: promienie 6 / 10 / 20 px, filtry jako pigułki. Nadal bez cieni; jedyny gradient — karta karnetu w koncie.
- **Motywy dekoracyjne** (celownik, poziomice, linijka dystansu) jako inline SVG `aria-hidden`, tylko strona główna, wyróżnione karty Oferty
  i karta karnetu; nigdy w panelu i książce pobytu.
- Wartości tokenów: SPEC-014 §6.1–6.3; po wdrożeniu źródłem prawdy jest `DESIGN.md` + `tokens.css` (test zgodności).

## Konsekwencje
- Wszystkie strony zmieniają wygląd przez tokeny; panel i książka tylko kolory/fonty/promienie, bez zmian układu.
- Rozmiar fontów rośnie (Archivo zmienny ok. 100–150 kB, 2 pliki JetBrains Mono, Inter 500) — preload tylko Inter 400 i Archivo,
  reszta `font-display: swap`.
- Test kontrastu obejmuje pary tekstowe (≥ 4,5:1) i nietekstowe (kropki, obramowania pól ≥ 3:1).
- Zmiana wyglądu w przyszłości = zmiana `DESIGN.md` + `tokens.css` w jednym PR; nowy kolor/font = decyzja właściciela.
