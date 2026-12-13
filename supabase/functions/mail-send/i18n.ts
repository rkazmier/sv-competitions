/**
 * Teksty e-maili aplikacji (SPEC-012 §6: klucze `email.*`, gotowe pod tłumaczenie). Parametry `{nazwa}`.
 * Edge Function nie importuje plików z `web/` (osobny bundel), więc słownik e-maili jest tutaj.
 */
export const pl = {
  email: {
    senderName: 'Steel Valley',
    orderPaid: {
      subject: 'Potwierdzenie zamówienia {number} — Steel Valley',
      heading: 'Potwierdzenie zamówienia {number}',
      intro: 'Dziękujemy za zakup. Zamówienie zostało opłacone.',
      number: 'Numer zamówienia: {number}',
      item: 'Produkt: {item}',
      amount: 'Kwota brutto: {amount}',
      paidAt: 'Data zakupu: {date}',
      validUntil: 'Ważny do {date}',
      ticketDays: 'Ważna w dniach wydarzenia: {dates}',
      competitionDays: 'Ważna w dniach zawodów: {dates}',
      consentHeading: 'Zgoda na korzystanie przed upływem 14 dni, wyrażona przy akceptacji regulaminu sprzedaży (złożona {date}):',
      // Treść checkboxa z SPEC-012 AC-6 (bez daty wersji regulaminu) — ta sama co w web/src/i18n/pl.ts.
      consent:
        'Akceptuję regulamin sprzedaży i chcę korzystać z karnetu przed upływem 14 dni na odstąpienie od umowy. Wiem, że po wykorzystaniu usługi w całości tracę prawo odstąpienia.',
      terms: 'W załączniku regulamin sprzedaży obowiązujący od {date}, zaakceptowany przy zakupie.',
      account: 'Twoje karnety i historia płatności: {url}',
      footer: 'Steel Valley',
    },
    // SPEC-012 AC-27: odwołanie wydarzenia.
    eventCancelled: {
      subject: 'Wydarzenie odwołane: {name} — Steel Valley',
      heading: 'Wydarzenie odwołane',
      intro: 'Wydarzenie {name} ({dates}) zostało odwołane. Powód: {reason}.',
      refundOnline: 'Zwrot {amount} zlecony na rachunek lub kartę, z której zapłacono.',
      refundOnSite: 'W sprawie zwrotu {amount} za wejściówkę kupioną na strzelnicy odpowiedz na tę wiadomość.',
      gift: 'Wejściówka została anulowana.',
      footer: 'Zamówienie {number} — Steel Valley',
    },
    // SPEC-018 AC-28: odwołanie zawodów (zdanie o zwrocie i stopka — jak `eventCancelled`).
    competitionCancelled: {
      subject: 'Zawody odwołane: {name} — Steel Valley',
      heading: 'Zawody odwołane',
      intro: 'Zawody {name} ({dates}) zostały odwołane. Powód: {reason}.',
    },
    // SPEC-012 AC-48: potwierdzenie oświadczenia o odstąpieniu (do klienta).
    withdrawalReceived: {
      subject: 'Odstąpienie od umowy — zamówienie {number} — Steel Valley',
      heading: 'Otrzymaliśmy Twoje oświadczenie o odstąpieniu od umowy',
      statement: 'Odstępuję od umowy zakupu {item} (zamówienie {number}, opłacone {date}).',
      submittedAt: 'Data złożenia oświadczenia: {date}',
      comment: 'Uwagi: {comment}',
      passCancelled: 'Karnet przestał działać z chwilą wysłania oświadczenia.',
      refund: 'Zwrot {amount} otrzymasz w ciągu 14 dni na rachunek lub kartę, z której zapłacono.',
      footer: 'Zamówienie {number} — Steel Valley',
    },
    // SPEC-012 AC-48, §9: powiadomienie dla sprzedawcy (na MAIL_FROM) — bez danych osoby.
    withdrawalAdmin: {
      subject: 'Zgłoszone odstąpienie — zamówienie {number}',
      intro: 'Klient złożył w koncie oświadczenie o odstąpieniu od umowy (zamówienie {number}).',
      refund: 'Kwota do zwrotu: {amount}. Zleć zwrot w ciągu 14 dni (do {date}).',
      link: 'Zamówienie w panelu: {url}',
    },
    // SPEC-013 AC-30, §6: faktura wymaga działania (do adminów) — bez NIP-u, nazwy i adresu firmy.
    invoiceAlert: {
      subject: 'Faktura wymaga działania — {number}',
      intro: 'Faktura do zamówienia {number} wymaga działania w panelu.',
      status: 'Stan: {status}',
      error: 'Opis błędu: {error}',
      errorCode: 'Kod błędu: {code}',
      link: 'Faktura w panelu: {url}',
    },
    // SPEC-013 §6: stany zadania faktury.
    invoiceStatus: {
      manual_todo: 'Do wystawienia ręcznie',
      awaiting_approval: 'Do zatwierdzenia — dane niezweryfikowane',
      queued: 'W kolejce',
      creating: 'Wystawianie w inFakt…',
      issued: 'Wystawiona — wysyłka do KSeF',
      ksef_pending: 'Wysłana do KSeF — czeka na numer',
      ksef_accepted: 'Przyjęta w KSeF',
      ksef_rejected: 'Odrzucona przez KSeF',
      needs_review: 'Do sprawdzenia',
      failed: 'Błąd — wyczerpane próby',
      issued_manually: 'Oznaczona ręcznie',
      cancelled: 'Anulowana — zwrot przed wystawieniem',
    },
    // SPEC-013 §6: opisy kodów błędów.
    invoiceError: {
      create_uncertain: 'Nie wiemy, czy inFakt utworzył fakturę. Sprawdź w inFakt (uwaga „Zamówienie SV-…”).',
      infakt_rejected: 'inFakt odrzucił dane faktury — popraw dane i ponów.',
      infakt_auth: 'Klucz API inFakt jest nieprawidłowy albo nie ma uprawnień.',
      address_incomplete: 'Niepełny adres nabywcy — popraw dane i ponów.',
      ksef_timeout: 'KSeF nie odpowiedział od 7 dni — sprawdź fakturę w inFakt.',
      partial_refund: 'Zwrot częściowy przed wystawieniem — wystaw fakturę ręcznie w inFakt i oznacz ją.',
      transient: 'Chwilowy błąd inFakt — kolejna próba automatycznie.',
    },
  },
} as const;

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

export type EmailKey = Paths<typeof pl>;

/** Tekst dla klucza z podstawionymi parametrami `{nazwa}`. */
export function t(key: EmailKey, params: Record<string, string | number> = {}): string {
  const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], pl);
  if (typeof value !== 'string') throw new Error(`Brak tekstu e-maila: ${key}`);
  return value.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}
