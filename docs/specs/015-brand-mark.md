# SPEC-015: Nowy znak marki — wieniec z bruzd i dno pocisku

- Status: szkic (merge = zatwierdzenie)
- Issue z pomysłem: #238
- Zadania: # (sekcja 11)
- Zmienia: SPEC-014 §2 („Nowy logotyp / znak — poza zakresem”) i §7 („ten sam plik na ciemnym i jasnym tle”), `DESIGN.md` (Nawigacja, nowa sekcja „Znak”, Don't)

## 1. Cel

Stara szara tarcza z krzyżem nie pasuje do kierunku „Gunmetal & Brass” (SPEC-014, ADR-0011). Zastępujemy ją nowym znakiem —
wieńcem z sześciu skręconych mosiężnych elementów (jak bruzdy gwintu w lufie) z dnem pocisku w środku — we wszystkich miejscach,
w dwóch plikach: osobno na ciemne i na jasne tło, oraz w wersji favicon na małe rozmiary.

## 2. Zakres

**W zakresie:**
- Nowe pliki znaku w `web/src/assets/logo/`: `steel-valley-znak-ciemne-tlo.svg` (nowy) i `steel-valley-znak-jasne-tlo.svg` (zastępuje obecny) — treść 1:1 z Załącznika A.
- `SiteHeader`: wariant `light` — plik na jasne tło, wariant `dark` — plik na ciemne tło (§6.1).
- `SiteFooter`: znak (plik na ciemne tło) obok nazwy „Steel Valley Long Range” — dziś stopka nie ma znaku; issue wymienia stopkę wśród miejsc znaku (§6.2).
- Favicon: `web/public/favicon.svg` (1:1 z Załącznika A) i `web/public/favicon.ico` wygenerowany z `favicon.svg` (32×32).
- `DESIGN.md`: zasady użycia znaku (zmiana w tym PR specyfikacji, §6.4).
- Testy jednostkowe (§4, AC-1…AC-9).

**Poza zakresem:**
- Logotyp obok znaku — bez zmian (Archivo „Steel Valley” + Mono „LONG RANGE”).
- `og-default.png` — zostaje (osobny temat, decyzja w issue).
- `apple-touch-icon` / manifest aplikacji — dziś nie istnieją (sprawdzone: brak `apple-touch-icon`, `manifest`, `webmanifest` w `web/`), więc nic nie podmieniamy i nie dodajemy.
- Animacje znaku, wersje monochromatyczne, warianty bez kropki.
- Zmiany tokenów w `tokens.css`, baza danych, Edge Functions, RLS — brak.

## 3. Role i uprawnienia

| Rola | Widzi | Może zmienić |
| --- | --- | --- |
| Gość, użytkownik, obsługa, admin | Znak w nagłówku, stopce i na karcie przeglądarki | — (plik statyczny) |

## 4. Historyjki i kryteria akceptacji

### US-1: Jako właściciel chcę, aby nowy znak był dokładnie taki, jak zaprojektowałem
- **AC-1**: Given repozytorium po wdrożeniu, When porównam `web/src/assets/logo/steel-valley-znak-ciemne-tlo.svg`, `web/src/assets/logo/steel-valley-znak-jasne-tlo.svg` i `web/public/favicon.svg` z Załącznikiem A, Then treść jest identyczna (dopuszczalny jedynie końcowy znak nowej linii).
- **AC-2**: Given pliki znaku, When sprawdzę kolory, Then plik na ciemne tło ma wypełnienia `#C9A15A`, `#D9DEE3`, `#E0482E`, plik na jasne tło `#C9A15A`, `#2C343D`, `#FFFFFF`; oba mają `viewBox="0 0 120 120"` i `<title>`; żaden nie zawiera `<style>`, `filter` ani `prefers-color-scheme`.
- **AC-3**: Given repozytorium, When wyszukam starą tarczę (wypełnienie `#7A848D`) w `web/src/assets/` i `web/public/`, Then nie ma jej nigdzie.

### US-2: Jako gość chcę widzieć znak dobrze widoczny na każdym tle
- **AC-4**: Given dowolna strona poza `/` (nagłówek `light`, także panel), When się wczyta, Then nagłówek pokazuje `steel-valley-znak-jasne-tlo.svg`.
- **AC-5**: Given strona główna `/` (nagłówek `dark`), When się wczyta, Then nagłówek pokazuje `steel-valley-znak-ciemne-tlo.svg` — na telefonie i od 48rem.
- **AC-6**: Given dowolna strona, When przewinę do stopki, Then obok nazwy „Steel Valley Long Range” jest `steel-valley-znak-ciemne-tlo.svg` (stopka jest zawsze ciemna).
- **AC-7**: Given znak w nagłówku lub stopce, When sprawdzę styl, Then ma wysokość `2.5rem` (40 px), szerokość `auto` (znak jest kwadratowy), nie ma `filter` ani zmiany kolorów w CSS i nigdzie w interfejsie nie jest mniejszy niż 24 px (`1.5rem`).

### US-3: Jako gość chcę rozpoznać kartę strzelnicy w przeglądarce
- **AC-8**: Given `web/public/favicon.ico`, When odczytam nagłówek pliku ICO, Then zawiera dokładnie jeden obraz 32×32 wygenerowany z `favicon.svg` (grafitowe zaokrąglone tło, mosiężny wieniec, czerwona kropka).
- **AC-9**: Given dowolna strona, When sprawdzę `<head>`, Then linki do ikon są jak dziś: `/favicon.ico` (`sizes="32x32"`) i `/favicon.svg` (`type="image/svg+xml"`) — bez nowych plików ikon.

### US-4: Dostępność
- **AC-10**: Given znak w nagłówku, When czytnik ekranu dojdzie do linku marki, Then słyszy tylko etykietę linku (`layout.homeLabel`, jak dziś); `<img>` znaku ma `alt=""`. Znak w stopce — też `alt=""` (nazwa marki jest obok tekstem).
- **AC-11**: Given `<img>` znaku, When strona się renderuje, Then ma atrybuty `width` i `height` (z importu Astro), więc nie przesuwa układu (CLS).

## 5. Model danych

Bez zmian w bazie. Pliki statyczne:

| Plik | Tło | Dno | Kropka | Gdzie |
| --- | --- | --- | --- | --- |
| `web/src/assets/logo/steel-valley-znak-ciemne-tlo.svg` | `ink` / `gunmetal` / `header-bg-dark` | `#D9DEE3` | `signal` `#E0482E` | `SiteHeader` `dark`, `SiteFooter` |
| `web/src/assets/logo/steel-valley-znak-jasne-tlo.svg` | `bg` / `surface` / `header-bg` | `#2C343D` | biała `#FFFFFF` | `SiteHeader` `light` (strony publiczne i panel) |
| `web/public/favicon.svg` | własne (`#0E1114`, `rx=26`) | `#D9DEE3`, głębsze wyciski | `signal`, większa | karta przeglądarki |
| `web/public/favicon.ico` | jak wyżej, raster 32×32 | | | starsze przeglądarki |

## 6. Interfejs użytkownika

Skill `awesome-design`: nie powstaje nowy komponent ani token — zmieniamy zasób graficzny i dwa istniejące komponenty (`SiteHeader`, `SiteFooter`).
Kolory znaku to wyjątek od zasady „surowe kolory tylko w `tokens.css`”, jak dotąd dla `assets/logo/` (test `no-raw-colors.test.ts` nie skanuje SVG).

### 6.1 Nagłówek (`SiteHeader.astro`)
- Import obu plików; `src` zależnie od `variant`: `dark` → `…-ciemne-tlo.svg`, `light` → `…-jasne-tlo.svg`.
- `.brand-mark` bez zmian (`height: 2.5rem; width: auto`); znak staje się kwadratem 40×40 (stara tarcza była węższa) — sprawdzić, że na 320 px nagłówek nadal mieści znak + logotyp w jednym wierszu marki (bez poziomego przewijania).
- Zaktualizować komentarz w nagłówku pliku (dziś: „znak ten sam plik na obu tłach”).

### 6.2 Stopka (`SiteFooter.astro`)
- W `.footer-brand` przed nazwą: `<img class="footer-mark" src=… width height alt="">` (plik na ciemne tło), w jednym wierszu z `.footer-name` (`display: flex; align-items: center; gap: var(--space-3)`), wysokość `2.5rem`.
- Telefon (320 px) i desktop — układ kolumn bez zmian (SPEC-014 §6.6). Przy druku stopka zachowuje się jak dziś.

### 6.3 Favicon
- `favicon.svg` zastępuje obecny (stary zawiera `prefers-color-scheme` — nowy go nie ma, bo ma własne ciemne tło czytelne na jasnych i ciemnych kartach przeglądarki).
- `favicon.ico`: jednorazowo wygenerować z `favicon.svg` do 32×32 (np. `rsvg-convert -w 32 -h 32` + ImageMagick `convert … favicon.ico` albo jednorazowe `npx`), zatwierdzić plik binarny. **Nie** dodawać zależności do `package.json` ani kroku do buildu. Komendę podać w opisie PR.

### 6.4 `DESIGN.md` (zmienione w tym PR)
Nowa podsekcja „Znak” w „Components” (zasady z issue), poprawka opisu `SiteHeader`/`SiteFooter` w „Nawigacji” i punkt w „Don't”.

### 6.5 Stany
Zasób statyczny — brak stanów wczytywania/błędu. Jeśli obraz się nie wczyta: `alt=""` nie pokazuje tekstu zastępczego, logotyp tekstowy i etykieta linku zostają.

### 6.6 Teksty
Brak nowych tekstów w `pl.ts`. `<title>` w plikach SVG jest częścią zasobu (1:1 z Załącznika A) i nie trafia do UI (`alt=""`).

## 7. Przypadki brzegowe
- Nagłówek `dark` przyklejony nad jasną treścią (półprzezroczyste `header-bg-dark`): zostaje plik na ciemne tło — tło nagłówka jest ciemne (70 % `dark`), a bez `backdrop-filter` nieprzezroczyste `gunmetal`.
- Druk: nagłówek/stopka jak dziś; kolorów znaku nie zmieniamy.
- Wysoki kontrast (`forced-colors`): `<img>` SVG nie jest przekolorowywany — akceptowalne (logotyp tekstowy jest obok).
- Cache przeglądarki: `favicon.ico` i `favicon.svg` mają te same ścieżki — stara ikona może być widoczna do odświeżenia cache; nie zmieniamy nazw.
- Rozmiar < 24 px w interfejsie: zabroniony; do takich rozmiarów służy tylko `favicon.svg`.

## 8. Integracje
Brak.

## 9. RODO
Brak danych osobowych.

## 10. Decyzje i pytania

| Pytanie | Decyzja właściciela | Data |
| --- | --- | --- |
| Kształt i kolory znaku, dwa pliki zamiast jednego, wersja favicon | Pliki z issue #238 (plansza „Logo — S2 z kropką”, wariant U1), 1:1 | 2026-12-12 |
| Miejsca znaku | Nagłówek (oba warianty), stopka, favicon (svg + ico 32 px); apple-touch-icon — tylko jeśli istnieje (nie istnieje) | 2026-12-12 |
| `og-default.png` | Zostaje, osobny temat | 2026-12-12 |

Pytania otwarte: brak.

## 11. Zadania (kolejność realizacji)

1. # — Nowy znak: pliki SVG, `SiteHeader` (2 pliki), znak w `SiteFooter`, favicon.svg/.ico, testy (AC-1…AC-11).

## Załącznik A — pliki znaku (treść 1:1)

`web/src/assets/logo/steel-valley-znak-ciemne-tlo.svg`:
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img"><title>Steel Valley — znak (na ciemne tło)</title><path fill="#C9A15A" d="M60.00 22.00 L84.43 30.89 L110.33 33.24 L81.35 7.15ZM92.91 41.00 L97.42 66.60 L108.34 90.21 L116.45 52.07ZM92.91 79.00 L73.00 95.71 L58.01 116.97 L95.09 104.92ZM60.00 98.00 L35.57 89.11 L9.67 86.76 L38.65 112.85ZM27.09 79.00 L22.58 53.40 L11.66 29.79 L3.55 67.93ZM27.09 41.00 L47.00 24.29 L61.99 3.03 L24.91 15.08Z"/><path fill="#D9DEE3" d="M53.76 34.76 L53.07 38.59 A22.5 22.5 0 0 1 68.45 39.15 L71.44 36.65 A26 26 0 0 1 78.74 41.97 L75.07 43.29 A22.5 22.5 0 0 1 82.28 56.89 L85.94 58.23 A26 26 0 0 1 84.98 67.21 L82.00 64.70 A22.5 22.5 0 0 1 73.84 77.74 L74.50 81.58 A26 26 0 0 1 66.24 85.24 L66.93 81.41 A22.5 22.5 0 0 1 51.55 80.85 L48.56 83.35 A26 26 0 0 1 41.26 78.03 L44.93 76.71 A22.5 22.5 0 0 1 37.72 63.11 L34.06 61.77 A26 26 0 0 1 35.02 52.79 L38.00 55.30 A22.5 22.5 0 0 1 46.16 42.26 L45.50 38.42 A26 26 0 0 1 53.76 34.76Z"/><circle cx="60" cy="60" r="5" fill="#E0482E"/></svg>
```

`web/src/assets/logo/steel-valley-znak-jasne-tlo.svg`:
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img"><title>Steel Valley — znak (na jasne tło)</title><path fill="#C9A15A" d="M60.00 22.00 L84.43 30.89 L110.33 33.24 L81.35 7.15ZM92.91 41.00 L97.42 66.60 L108.34 90.21 L116.45 52.07ZM92.91 79.00 L73.00 95.71 L58.01 116.97 L95.09 104.92ZM60.00 98.00 L35.57 89.11 L9.67 86.76 L38.65 112.85ZM27.09 79.00 L22.58 53.40 L11.66 29.79 L3.55 67.93ZM27.09 41.00 L47.00 24.29 L61.99 3.03 L24.91 15.08Z"/><path fill="#2C343D" d="M53.76 34.76 L53.07 38.59 A22.5 22.5 0 0 1 68.45 39.15 L71.44 36.65 A26 26 0 0 1 78.74 41.97 L75.07 43.29 A22.5 22.5 0 0 1 82.28 56.89 L85.94 58.23 A26 26 0 0 1 84.98 67.21 L82.00 64.70 A22.5 22.5 0 0 1 73.84 77.74 L74.50 81.58 A26 26 0 0 1 66.24 85.24 L66.93 81.41 A22.5 22.5 0 0 1 51.55 80.85 L48.56 83.35 A26 26 0 0 1 41.26 78.03 L44.93 76.71 A22.5 22.5 0 0 1 37.72 63.11 L34.06 61.77 A26 26 0 0 1 35.02 52.79 L38.00 55.30 A22.5 22.5 0 0 1 46.16 42.26 L45.50 38.42 A26 26 0 0 1 53.76 34.76Z"/><circle cx="60" cy="60" r="5" fill="#FFFFFF"/></svg>
```

`web/public/favicon.svg`:
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="32" height="32" role="img"><title>Steel Valley</title><rect width="120" height="120" rx="26" fill="#0E1114"/><g transform="translate(60 60) scale(0.84) translate(-60 -60)"><path fill="#C9A15A" d="M60.00 22.00 L84.43 30.89 L110.33 33.24 L81.35 7.15ZM92.91 41.00 L97.42 66.60 L108.34 90.21 L116.45 52.07ZM92.91 79.00 L73.00 95.71 L58.01 116.97 L95.09 104.92ZM60.00 98.00 L35.57 89.11 L9.67 86.76 L38.65 112.85ZM27.09 79.00 L22.58 53.40 L11.66 29.79 L3.55 67.93ZM27.09 41.00 L47.00 24.29 L61.99 3.03 L24.91 15.08Z"/><path fill="#D9DEE3" d="M53.76 34.76 L52.88 41.31 A20 20 0 0 1 66.56 41.11 L71.44 36.65 A26 26 0 0 1 78.74 41.97 L72.63 44.49 A20 20 0 0 1 79.64 56.24 L85.94 58.23 A26 26 0 0 1 84.98 67.21 L79.75 63.18 A20 20 0 0 1 73.08 75.13 L74.50 81.58 A26 26 0 0 1 66.24 85.24 L67.12 78.69 A20 20 0 0 1 53.44 78.89 L48.56 83.35 A26 26 0 0 1 41.26 78.03 L47.37 75.51 A20 20 0 0 1 40.36 63.76 L34.06 61.77 A26 26 0 0 1 35.02 52.79 L40.25 56.82 A20 20 0 0 1 46.92 44.87 L45.50 38.42 A26 26 0 0 1 53.76 34.76Z"/><circle cx="60" cy="60" r="8" fill="#E0482E"/></g></svg>
```
