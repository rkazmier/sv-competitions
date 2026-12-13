-- SPEC-018 (#257): wejściówki na zawody — model, warunek publikacji, wolne miejsca, blokady po sprzedaży (AC-5…AC-7, AC-30, §5).
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

insert into public.disciplines (id, name) values ('00000000-0000-0000-0000-0000000450d0', 'Wejściówki D');
insert into public.products (id, kind, name, price, entries) values
  ('00000000-0000-0000-0000-0000000450e1', 'entries', 'Karnet W', 120000, 10);
insert into public.event_categories (id, name) values ('00000000-0000-0000-0000-0000000450e0', 'Wejściówki K');
insert into public.calendar_events (id, name, category_id, starts_on, status, access_mode, ticket_price) values
  ('00000000-0000-0000-0000-0000000450e2', 'Piknik W', '00000000-0000-0000-0000-0000000450e0', current_date + 5, 'draft', 'paid', 5000);
insert into public.rulebooks (id, title, file_path, file_size)
  values ('00000000-0000-0000-0000-0000000450a9', 'Regulamin W', 'rulebooks/w.pdf', 1000);
-- c1: opublikowane z limitem 3; c2: opublikowane bez limitu; c3: szkic z limitem; c4: szkic bez ceny.
insert into public.competitions (id, name, discipline_id, starts_on, rulebook_id, status, ticket_price, capacity) values
  ('00000000-0000-0000-0000-0000000450c1', 'Puchar W', '00000000-0000-0000-0000-0000000450d0', current_date + 5,
   '00000000-0000-0000-0000-0000000450a9', 'published', 15000, 3),
  ('00000000-0000-0000-0000-0000000450c2', 'Liga W', '00000000-0000-0000-0000-0000000450d0', current_date + 5,
   '00000000-0000-0000-0000-0000000450a9', 'published', 15000, null),
  ('00000000-0000-0000-0000-0000000450c3', 'Szkic W', '00000000-0000-0000-0000-0000000450d0', current_date + 5,
   '00000000-0000-0000-0000-0000000450a9', 'draft', 15000, 3),
  ('00000000-0000-0000-0000-0000000450c4', 'Bez ceny W', '00000000-0000-0000-0000-0000000450d0', current_date + 5,
   '00000000-0000-0000-0000-0000000450a9', 'draft', null, null);

-- ===== §5: kolumny i ograniczenia =====

select col_type_is('public', 'competitions', 'ticket_price', 'integer', '§5: competitions.ticket_price (grosze)');
select col_type_is('public', 'competitions', 'capacity', 'integer', '§5: competitions.capacity');
select col_type_is('public', 'competitions', 'external_url', 'text', '§5: competitions.external_url');
select throws_ok($$update public.competitions set ticket_price = 0 where id = '00000000-0000-0000-0000-0000000450c4'$$,
  '23514', null, '§5: cena co najmniej 1 grosz');
select throws_ok($$update public.competitions set ticket_price = 1000001 where id = '00000000-0000-0000-0000-0000000450c4'$$,
  '23514', null, '§5: cena najwyżej 10 000 zł');
select throws_ok($$update public.competitions set capacity = 0 where id = '00000000-0000-0000-0000-0000000450c4'$$,
  '23514', null, '§5: limit miejsc od 1');
select throws_ok($$update public.competitions set capacity = 1001 where id = '00000000-0000-0000-0000-0000000450c4'$$,
  '23514', null, '§5: limit miejsc do 1000');
select throws_ok($$update public.competitions set external_url = 'example.com' where id = '00000000-0000-0000-0000-0000000450c4'$$,
  '23514', null, '§5: link zaczyna się od http:// lub https://');
select throws_ok($$update public.competitions set external_url = 'https://' || repeat('a', 1993) where id = '00000000-0000-0000-0000-0000000450c4'$$,
  '23514', null, '§5: link najwyżej 2000 znaków');
select lives_ok($$update public.competitions set external_url = 'https://www.facebook.com/events/1' where id = '00000000-0000-0000-0000-0000000450c4'$$,
  '§5: poprawny link zapisany; link nie jest warunkiem publikacji');

-- ===== AC-5: opublikowane ⇒ cena =====

select throws_ok($$update public.competitions set status = 'published' where id = '00000000-0000-0000-0000-0000000450c4'$$,
  '23514', 'new row for relation "competitions" violates check constraint "competitions_published_needs_price"',
  'AC-5: publikacja szkicu bez ceny odrzucona (competitions_published_needs_price)');
select is((select status from public.competitions where id = '00000000-0000-0000-0000-0000000450c4'), 'draft',
  'AC-5: stan szkicu bez zmian');
select lives_ok($$update public.competitions set name = 'Bez ceny W2' where id = '00000000-0000-0000-0000-0000000450c4'$$,
  'AC-5: szkic bez ceny pozostaje poprawny (założenie 2)');

-- ===== AC-30: migracja 3B =====

select is((select count(*)::int from public.competitions where status = 'published' and ticket_price is null), 0,
  'AC-30: po migracji nie ma opublikowanych zawodów bez ceny');
select lives_ok($$insert into public.audit_log (action, changes)
  values ('competition_unpublish', '{"reason": "ticket_price_missing"}')$$,
  'AC-30: audit_log przyjmuje akcję competition_unpublish');

-- ===== §5 RLS: odczyt nowych kolumn =====

set local role anon;
select is((select row(ticket_price, capacity, external_url)::text from public.competitions
  where id = '00000000-0000-0000-0000-0000000450c1'), row(15000, 3, null::text)::text,
  '§5 RLS: gość czyta cenę, limit i link opublikowanych zawodów');
select is((select count(*)::int from public.competitions where id = '00000000-0000-0000-0000-0000000450c3'), 0,
  '§5 RLS: gość nie widzi szkicu');
reset role;

-- ===== §5: orders.competition_id, user_passes.competition_id (ADR-0013) =====

select throws_ok($$insert into public.orders (competition_id, calendar_event_id, item_name, amount, payment_method)
  select '00000000-0000-0000-0000-0000000450c1', id, 'W', 15000, 'tpay' from public.calendar_events where id = '00000000-0000-0000-0000-0000000450e2'$$,
  '23514', null, 'ADR-0013: zamówienie wskazuje dokładnie jeden cel (zawody i wydarzenie naraz — odrzucone)');
select throws_ok($$insert into public.orders (competition_id, product_id, item_name, amount, payment_method)
  select '00000000-0000-0000-0000-0000000450c1', id, 'W', 15000, 'tpay' from public.products where id = '00000000-0000-0000-0000-0000000450e1'$$,
  '23514', null, 'ADR-0013: zamówienie nie łączy zawodów i produktu');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000450b1', 'ticket-w@example.test');
insert into public.orders (id, user_id, competition_id, item_name, amount, payment_method, on_site_method, status, paid_at) values
  ('00000000-0000-0000-0000-0000000450f1', '00000000-0000-0000-0000-0000000450b1', '00000000-0000-0000-0000-0000000450c2',
   'Wejściówka: Liga W', 15000, 'on_site', 'cash', 'paid', now()),
  ('00000000-0000-0000-0000-0000000450f2', '00000000-0000-0000-0000-0000000450b1', '00000000-0000-0000-0000-0000000450c2',
   'Wejściówka: Liga W', 15000, 'on_site', 'cash', 'paid', now()),
  ('00000000-0000-0000-0000-0000000450f3', null, '00000000-0000-0000-0000-0000000450c3',
   'Wejściówka: Szkic W', 15000, 'tpay', null, 'pending', null);
select is((select count(*)::int from public.orders where competition_id = '00000000-0000-0000-0000-0000000450c2'), 2,
  '§5: zamówienie wejściówki na zawody z competition_id');
select throws_ok($$delete from public.competitions where id = '00000000-0000-0000-0000-0000000450c3'$$,
  '23503', null, '§5: zawodów z zamówieniem nie da się usunąć (on delete restrict)');

select lives_ok($$insert into public.user_passes (user_id, order_id, kind, competition_id, valid_until, expires_on)
  values ('00000000-0000-0000-0000-0000000450b1', '00000000-0000-0000-0000-0000000450f1', 'event_ticket',
          '00000000-0000-0000-0000-0000000450c2', current_date + 5, current_date + 5)$$,
  'ADR-0013: wejściówka (event_ticket) na zawody z competition_id');
select throws_ok($$insert into public.user_passes (user_id, order_id, kind, competition_id, calendar_event_id, valid_until, expires_on)
  select '00000000-0000-0000-0000-0000000450b1', '00000000-0000-0000-0000-0000000450f2', 'event_ticket',
         '00000000-0000-0000-0000-0000000450c2', id, current_date + 5, current_date + 5 from public.calendar_events where id = '00000000-0000-0000-0000-0000000450e2'$$,
  '23514', null, 'ADR-0013: wejściówka wskazuje zawody albo wydarzenie, nie oba');
select throws_ok($$insert into public.user_passes (user_id, order_id, kind, valid_until, expires_on)
  values ('00000000-0000-0000-0000-0000000450b1', '00000000-0000-0000-0000-0000000450f2', 'event_ticket',
          current_date + 5, current_date + 5)$$,
  '23514', null, 'ADR-0013: wejściówka bez celu odrzucona');
select throws_ok($$insert into public.user_passes (user_id, order_id, kind, entries_total, entries_left, competition_id, expires_on)
  values ('00000000-0000-0000-0000-0000000450b1', '00000000-0000-0000-0000-0000000450f2', 'entries', 10, 10,
          '00000000-0000-0000-0000-0000000450c2', current_date + 365)$$,
  '23514', null, 'ADR-0013: karnet nie wskazuje zawodów');

-- ===== competition_seats_left (anon) =====

insert into public.orders (competition_id, item_name, amount, payment_method, status, created_at) values
  ('00000000-0000-0000-0000-0000000450c1', 'W', 15000, 'tpay', 'pending', now()),
  ('00000000-0000-0000-0000-0000000450c1', 'W', 15000, 'tpay', 'pending', now() - interval '31 minutes'),
  ('00000000-0000-0000-0000-0000000450c1', 'W', 15000, 'tpay', 'cancelled', now());

set local role anon;
select is(public.competition_seats_left('00000000-0000-0000-0000-0000000450c1'), 2,
  '§5: gość widzi wolne miejsca; liczy się tylko świeże pending (30 min)');
select is(public.competition_seats_left('00000000-0000-0000-0000-0000000450c2'), null, '§5: bez limitu → null');
select is(public.competition_seats_left('00000000-0000-0000-0000-0000000450c3'), null, '§5: szkic nie zdradza danych');
reset role;
insert into public.orders (competition_id, item_name, amount, payment_method, status, created_at) values
  ('00000000-0000-0000-0000-0000000450c1', 'W', 15000, 'tpay', 'pending', now()),
  ('00000000-0000-0000-0000-0000000450c1', 'W', 15000, 'tpay', 'pending', now());
select is(public.competition_seats_left('00000000-0000-0000-0000-0000000450c1'), 0, '§5: limit osiągnięty → 0, nie mniej');

-- ===== AC-6, AC-7: blokady po sprzedaży =====

select lives_ok($$update public.competitions set ticket_price = 12000 where id = '00000000-0000-0000-0000-0000000450c1'$$,
  'AC-6: bez opłaconych wejściówek (tylko pending) cenę można zmienić');
-- c2 ma 2 opłacone wejściówki.
select throws_ok($$update public.competitions set ticket_price = 16000 where id = '00000000-0000-0000-0000-0000000450c2'$$,
  'P0001', 'competition_has_tickets', 'AC-6: zmiana ceny zablokowana');
select throws_ok($$update public.competitions set status = 'draft' where id = '00000000-0000-0000-0000-0000000450c2'$$,
  'P0001', 'competition_has_tickets', 'AC-6: cofnięcie publikacji zablokowane');
select throws_ok($$delete from public.competitions where id = '00000000-0000-0000-0000-0000000450c2'$$,
  'P0001', 'competition_has_tickets', 'AC-6: usunięcie zablokowane');
select lives_ok($$update public.competitions set name = 'Liga W2', description = 'Opis', starts_on = current_date + 6,
  external_url = 'https://example.test/liga', blocks_passes = false, capacity = 2
  where id = '00000000-0000-0000-0000-0000000450c2'$$,
  'AC-6: nazwa, opis, daty, link, blokada karnetów i limit ≥ sprzedanych — dozwolone');
select throws_ok($$update public.competitions set capacity = 1 where id = '00000000-0000-0000-0000-0000000450c2'$$,
  'P0001', 'capacity_below_sold', 'AC-7: limit nie poniżej liczby opłaconych (2)');

select * from finish();
rollback;
