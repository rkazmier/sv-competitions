---
name: awesome-design
description: Projektowanie i zmiany wyglądu UI w web/ na podstawie DESIGN.md projektu (format awesome-design-md / Google Stitch). Użyj PRZED budową lub zmianą każdego ekranu, komponentu, stylu albo tekstów w interfejsie, przy pisaniu sekcji UI w specyfikacji oraz przy recenzji PR zmieniających web/. Gdy potrzebny jest nowy wzorzec wizualny, którego DESIGN.md nie opisuje — sięga po referencyjne DESIGN.md z VoltAgent/awesome-design-md jako inspirację.
---

# Awesome Design — wygląd zgodny z DESIGN.md

`DESIGN.md` w katalogu głównym repo to źródło prawdy o wyglądzie (kolory, typografia, odstępy, komponenty, zasady „rób / nie rób”).
Format pochodzi z [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) (licencja MIT): YAML z tokenami + opis.
Tokeny w `DESIGN.md` są lustrem `web/src/styles/tokens.css` — test `web/src/styles/design-md.test.ts` pilnuje zgodności.

## Kiedy

- Analityk: pisząc sekcję UI specyfikacji (ekrany, stany, teksty).
- Implementator: przed pierwszą linią kodu w `web/` (komponenty, strony, CSS, teksty w `i18n/pl.ts`).
- Recenzent: przy PR zmieniającym `web/`.

## Kroki — budowa / zmiana UI

1. Przeczytaj `DESIGN.md` w całości (krótki). Zapamiętaj: telefon najpierw (320 px), tylko tokeny, jeden przycisk główny na sekcję, mosiądz nie jest kolorem tekstu.
2. Znajdź istniejący komponent lub klasę (`web/src/styles/base.css`, `web/src/components/`). Użyj go, zanim stworzysz nowy.
3. Zaprojektuj wszystkie stany: wczytywanie, pusto, błąd, sukces, brak uprawnień.
4. Pisz CSS wyłącznie na tokenach (`var(--color-…)`, `var(--space-…)`, `var(--radius-…)`, `var(--text-…)`). Żadnych surowych kolorów, pikseli „na oko”, nowych fontów.
5. Teksty tylko w `web/src/i18n/pl.ts`, z polską typografią z sekcji „Teksty” w DESIGN.md.
6. Po implementacji uruchom skill `web-design-guidelines` na zmienionych plikach `web/` i popraw znalezione problemy.

## Nowy wzorzec, którego DESIGN.md nie opisuje

Np. pierwsza tabela wyników, kalendarz miesięczny, kroki zakupu, odznaki statusu.

1. Sprawdź, czy da się to złożyć z istniejących komponentów. Jeśli tak — zrób tak i zakończ.
2. Jeśli nie — pobierz katalog referencji (tylko do odczytu, poza repo):
   ```bash
   git clone --depth 1 https://github.com/VoltAgent/awesome-design-md /tmp/awesome-design-md
   ```
   Przeczytaj 1–2 pasujące pliki `/tmp/awesome-design-md/design-md/<marka>/DESIGN.md` (lista w [references/catalog.md](references/catalog.md)) — sekcje „Components” i „Do's and Don'ts”.
3. Przenieś **wzorzec** (układ, zachowanie, hierarchię), NIE identyfikację marki: kolory, fonty, promienie i odstępy zawsze z naszych tokenów. Nie kopiuj logotypów, nazw, ilustracji.
4. Dopisz nowy komponent do `DESIGN.md` (sekcja „Components”; YAML `components:` jeśli ma stałe tokeny) w tym samym PR. W opisie PR podaj, z jakiej referencji skorzystałeś.
5. Nowy kolor, font, cień lub zmiana charakteru wyglądu = decyzja właściciela. Zadaj pytanie zgodnie z CLAUDE.md, nie zgaduj.

## Zmiana tokenów

Zmieniasz wartość w `tokens.css` → zmień ją w YAML `DESIGN.md` (i odwrotnie) w tym samym commicie. Nowa para tekst/tło → asercja kontrastu w `tokens.test.ts`.

## Recenzja (checklista)

- Wartości tylko z tokenów; brak nowych kolorów/fontów/cieni poza DESIGN.md.
- Mobile-first, brak poziomego przewijania na 320 px, pola dotyku ≥ 44 px.
- Komponenty z DESIGN.md użyte zgodnie z opisem (np. jeden `button-primary` na sekcję, stany puste z komunikatem).
- Nowy wzorzec opisany w DESIGN.md.
