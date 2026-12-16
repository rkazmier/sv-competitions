# ADR-0014: Logowanie Google na stronach konta — przycisk GSI i ID token zamiast przekierowania OAuth

- Data: 2026-12-16
- Status: proponowana (zatwierdzenie = merge SPEC-019, decyzja A w #273)

## Kontekst
Na `/logowanie/` i `/rejestracja/` „Kontynuuj z Google” to zwykły `.button`, który wywołuje `signInWithOAuth`
(przekierowanie Supabase → Google → `/konto/`). Właściciel chce oficjalnego przycisku Google (#273). Oficjalny wygląd
z personalizacją „Kontynuuj jako …” daje tylko biblioteka Google Identity Services (GSI), która zwraca ID token w callbacku.

## Rozważane opcje
1. **GSI `renderButton` + `supabase.auth.signInWithIdToken` z nonce**, przekierowanie OAuth jako ścieżka awaryjna.
2. Własny przycisk zgodny z wytycznymi marki Google (logo G w SVG) + dotychczasowe przekierowanie — bez skryptu Google,
   bez „Kontynuuj jako …”, bez zmian w tekstach prawnych (wariant B w #273, odrzucony przez właściciela).
3. GSI z przekierowaniem (`ux_mode: 'redirect'`, `login_uri`) — wymaga endpointu POST po naszej stronie; statyczny hosting go nie ma.

## Decyzja
Opcja 1. Skrypt `https://accounts.google.com/gsi/client` wczytywany tylko na `/logowanie/` i `/rejestracja/`, tylko gdy
zbudowano stronę z `PUBLIC_GOOGLE_CLIENT_ID`. `ux_mode: 'popup'`, `use_fedcm_for_button: true`, bez One Tap i `prompt()`.
Nonce: surowy do Supabase, `hex(SHA-256)` do Google. Przy każdym problemie z GSI — dotychczasowy przycisk z `signInWithOAuth`.
Panel (`PanelLayout`) zostaje przy przekierowaniu OAuth.

## Konsekwencje
- Google (odrębny administrator) dostaje IP i dane przeglądarki każdego, kto otworzy te dwie strony, i może czytać swoje
  cookies — zmiana polityki prywatności i klauzuli (SPEC-019 §12). Serwis przestaje być „bez cookies” w ścisłym sensie.
- Dwie ścieżki logowania Google do utrzymania (GSI i OAuth); obie kończą się na `/konto/` z `?next=`.
- Nowa konfiguracja: „Authorized JavaScript origins” w Google Cloud dla każdego środowiska i `PUBLIC_GOOGLE_CLIENT_ID`
  w buildzie; brak zmiennej = dotychczasowe zachowanie (bezpieczne wdrożenie kodu przed konfiguracją).
- Wygląd przycisku narzuca Google (wyjątek w `DESIGN.md`); wysokość 40 px zamiast 44 px.
- Przyszła Content-Security-Policy musi dopuścić `https://accounts.google.com/gsi/` (script, frame, connect, style).
