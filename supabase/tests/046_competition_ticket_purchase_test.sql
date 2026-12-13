-- SPEC-018 (#259): zakup online wejściówki na zawody i jej ważność (AC-13…AC-19), ADR-0013.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000004b1', 'staff-w@example.test'),
  ('00000000-0000-0000-0000-0000000004c1', 'kupujacy-w@example.test');
update public.profiles set role = 'staff' where id = '00000000-0000-0000-0000-0000000004b1';
update public.profiles set full_name = 'Jan Kupujący', permit_number = 'AB 1', permit_authority = 'KWP Katowice'
  where id = '00000000-0000-0000-0000-0000000004c1';
insert into public.range_officers (id, full_name) values ('00000000-0000-0000-0000-0000000004d1', 'Piotr W');
insert into public.disciplines (id, name) values ('00000000-0000-0000-0000-0000000460d0', 'Zakup D');
insert into public.rulebooks (id, title, file_path, file_size)
  values ('00000000-0000-0000-0000-0000000460a9', 'Regulamin Z', 'rulebooks/z.pdf', 1000);
-- c1: dziś i jutro, limit 1 (blokuje karnety); c2: szkic; c3: zakończone wczoraj; c4: za tydzień, bez limitu.
insert into public.competitions (id, name, discipline_id, starts_on, ends_on, rulebook_id, status, ticket_price, capacity) values
  ('00000000-0000-0000-0000-0000000460c1', 'Puchar Z', '00000000-0000-0000-0000-0000000460d0', public.range_today(),
   public.range_today() + 1, '00000000-0000-0000-0000-0000000460a9', 'published', 15000, 1),
  ('00000000-0000-0000-0000-0000000460c2', 'Szkic Z', '00000000-0000-0000-0000-0000000460d0', public.range_today(),
   null, '00000000-0000-0000-0000-0000000460a9', 'draft', 15000, null),
  ('00000000-0000-0000-0000-0000000460c3', 'Minione Z', '00000000-0000-0000-0000-0000000460d0', public.range_today() - 2,
   public.range_today() - 1, '00000000-0000-0000-0000-0000000460a9', 'published', 15000, null),
  ('00000000-0000-0000-0000-0000000460c4', 'Liga Z', '00000000-0000-0000-0000-0000000460d0', public.range_today() + 7,
   null, '00000000-0000-0000-0000-0000000460a9', 'published', 9900, null);
insert into public.products (id, kind, name, price, entries) values
  ('00000000-0000-0000-0000-0000000460e1', 'entries', 'Karnet Z', 120000, 10);

create function pg_temp.buy(p_competition uuid, p_key uuid) returns jsonb language sql as $$
  select public.create_tpay_order('00000000-0000-0000-0000-0000000004c1', null, null, p_key,
    public.current_sales_terms_version(), false, p_competition);
$$;
grant execute on all functions in schema pg_temp to public;

-- ===== Wspólna funkcja celu (ADR-0013) =====

select is((select row(entry_kind, name, starts_on, ends_on, cancelled)::text
             from public.ticket_target(null, '00000000-0000-0000-0000-0000000460c4')),
  row('competition', 'Liga Z', public.range_today() + 7, public.range_today() + 7, false)::text,
  'ADR-0013: ticket_target — zawody: nazwa, dni (bez ends_on — jeden dzień), bez odwołania');
set local role authenticated;
select throws_ok($$select * from public.ticket_target(null, null)$$, '42501', null,
  'ADR-0013: ticket_target niedostępna dla klientów');
reset role;

-- ===== AC-13: zamówienie pending =====

select is(pg_temp.buy('00000000-0000-0000-0000-0000000460c1', '00000000-0000-0000-0000-0000000461a1')->>'item_name',
  'Wejściówka: Puchar Z', 'AC-13: create_tpay_order z p_competition_id — item_name „Wejściówka: <nazwa zawodów>”');
select is((select row(status, competition_id, calendar_event_id, product_id, amount, payment_method,
                      terms_version is not distinct from public.current_sales_terms_version(),
                      early_performance_consent_at)::text
             from public.orders where request_key = '00000000-0000-0000-0000-0000000461a1'),
  row('pending', '00000000-0000-0000-0000-0000000460c1'::uuid, null::uuid, null::uuid, 15000, 'tpay', true, null::timestamptz)::text,
  'AC-13: pending, competition_id, kwota = ticket_price z bazy, terms_version, bez zgody na 14 dni');
select is((pg_temp.buy('00000000-0000-0000-0000-0000000460c1', '00000000-0000-0000-0000-0000000461a1')->>'duplicate')::boolean,
  true, 'AC-13: ten sam request_key — to samo zamówienie (idempotencja)');
select throws_ok($$select public.create_tpay_order('00000000-0000-0000-0000-0000000004c1', null,
    '00000000-0000-0000-0000-0000000460c1', gen_random_uuid(), null, false, '00000000-0000-0000-0000-0000000460c1')$$,
  '22023', 'invalid_request', 'AC-13: dokładnie jeden cel zamówienia');

-- ===== AC-14…AC-16: odmowy =====

select throws_ok($$select pg_temp.buy('00000000-0000-0000-0000-0000000460c1', gen_random_uuid())$$,
  'P0001', 'sold_out', 'AC-14: limit 1 zajęty przez świeże pending — sold_out');
update public.orders set created_at = now() - interval '31 minutes'
  where request_key = '00000000-0000-0000-0000-0000000461a1';
select lives_ok($$select pg_temp.buy('00000000-0000-0000-0000-0000000460c1', '00000000-0000-0000-0000-0000000461a2')$$,
  'AC-14: pending starsze niż 30 min nie zajmuje miejsca');
select throws_ok($$select pg_temp.buy('00000000-0000-0000-0000-0000000460c3', gen_random_uuid())$$,
  'P0001', 'sales_closed', 'AC-15: po ostatnim dniu zawodów — sales_closed');
select throws_ok($$select pg_temp.buy('00000000-0000-0000-0000-0000000460c2', gen_random_uuid())$$,
  'P0001', 'competition_unavailable', 'AC-16: zawody nieopublikowane — competition_unavailable');
select throws_ok($$select pg_temp.buy('00000000-0000-0000-0000-0000000460ff', gen_random_uuid())$$,
  'P0001', 'competition_unavailable', 'AC-16: nieistniejące zawody — competition_unavailable');
select lives_ok($$select pg_temp.buy('00000000-0000-0000-0000-0000000460c4', '00000000-0000-0000-0000-0000000461a4')$$,
  'AC-14: bez limitu — zakup możliwy');

-- ===== AC-17: realizacja zamówienia =====

create temp table t (name text primary key, id uuid);
grant all on t to public;
insert into t select 'today', public.fulfil_order(id) from public.orders where request_key = '00000000-0000-0000-0000-0000000461a2';
insert into t select 'later', public.fulfil_order(id) from public.orders where request_key = '00000000-0000-0000-0000-0000000461a4';
select is((select row(p.kind, p.status, p.competition_id, p.calendar_event_id, p.valid_until, p.expires_on)::text
             from public.user_passes p where p.id = (select id from t where name = 'today')),
  row('event_ticket', 'active', '00000000-0000-0000-0000-0000000460c1'::uuid, null::uuid,
      public.range_today() + 1, public.range_today() + 1)::text,
  'AC-17: fulfil_order — event_ticket z competition_id, valid_until i expires_on = ostatni dzień zawodów');
select is((select status from public.orders where request_key = '00000000-0000-0000-0000-0000000461a2'), 'paid',
  'AC-17: zamówienie opłacone');
-- Wpis `order_paid` powstaje przy `terms_version` (w bazie testowej brak wersji regulaminu) — dodany ręcznie.
insert into public.email_outbox (kind, order_id)
  select 'order_paid', id from public.orders where request_key = '00000000-0000-0000-0000-0000000461a2'
  on conflict (kind, order_id) do nothing;
select is((select row(entry_kind, event_name, event_starts_on, event_ends_on, pass_kind)::text
             from public.mail_outbox_claim(100) where kind = 'order_paid' and order_number =
               (select order_number from public.orders where request_key = '00000000-0000-0000-0000-0000000461a2')),
  row('competition', 'Puchar Z', public.range_today(), public.range_today() + 1, 'event_ticket')::text,
  'AC-17: mail_outbox_claim — order_paid z rodzajem celu i dniami zawodów');

-- ===== AC-18: ważność w dniach zawodów =====

create function pg_temp.valid(p_name text, p_date date) returns boolean language sql as $$
  select public.pass_valid_on(p, p_date) from public.user_passes p where p.id = (select id from t where name = p_name);
$$;
grant execute on function pg_temp.valid(text, date) to public;
select is(pg_temp.valid('today', public.range_today()), true, 'AC-18: pierwszy dzień zawodów — ważna');
select is(pg_temp.valid('today', public.range_today() + 1), true, 'AC-18: ostatni dzień zawodów — ważna');
select is(pg_temp.valid('today', public.range_today() - 1), false, 'AC-18: przed zawodami — nieważna');
select is(pg_temp.valid('today', public.range_today() + 2), false, 'AC-18: po zawodach — nieważna');
select is(pg_temp.valid('later', public.range_today()), false, 'AC-18: zawody za tydzień — dziś nieważna');
select isnt_empty($$select 1 from public.range_blocked_on(public.range_today())
                     where id = '00000000-0000-0000-0000-0000000460c1'$$, 'AC-18: zawody blokują dziś karnety');
select is((select array_agg(p.id) from public.passes_valid_on('00000000-0000-0000-0000-0000000004c1', public.range_today()) p),
  array[(select id from t where name = 'today')], 'AC-18: passes_valid_on — wejściówka ważna w dniu blokady karnetów');

-- §7: zmiana terminu przenosi ważność (liczona z dat zawodów w chwili sprawdzenia).
update public.competitions set starts_on = public.range_today() + 8, ends_on = public.range_today() + 9
  where id = '00000000-0000-0000-0000-0000000460c4';
select is(pg_temp.valid('later', public.range_today() + 9), true, '§7, AC-18: nowy termin — wejściówka ważna w nowych dniach');
select is(pg_temp.valid('later', public.range_today() + 7), false, '§7, AC-18: stary termin — nieważna');

-- ===== AC-18, AC-19: obsługa i książka =====

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004b1","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(row(priority, kind, item_name)::text) from public.passes_for_range_entry('00000000-0000-0000-0000-0000000004c1')),
  array[row(0, 'event_ticket', 'Wejściówka: Puchar Z')::text], 'AC-18: passes_for_range_entry — wejściówka na zawody pierwsza');
reset role;

insert into storage.objects (bucket_id, name) values ('signatures', to_char(now(), 'YYYY/MM/') || '20000000-0000-0000-0000-000000000461.png');
set local role authenticated;
select lives_ok($$select public.create_range_log_entry('20000000-0000-0000-0000-000000000461',
    to_char(now(), 'YYYY/MM/') || '20000000-0000-0000-0000-000000000461.png', '00000000-0000-0000-0000-0000000004d1',
    '00000000-0000-0000-0000-0000000004c1', (select id from t where name = 'today'))$$,
  'AC-19: wpis do książki z wejściówką na zawody');
reset role;
select is((select row(u.used_on, u.effect)::text from public.pass_usages u where u.user_pass_id = (select id from t where name = 'today')),
  row(public.range_today(), 'covered')::text, 'AC-19: zużycie dnia — jak wejściówka na wydarzenie');
select is((select status from public.user_passes where id = (select id from t where name = 'today')), 'active',
  'AC-19: bez used_up — wejściówka ważna w kolejnym dniu');
select is(pg_temp.valid('today', public.range_today() + 1), true, 'AC-19: drugi dzień zawodów — nadal ważna');

-- ===== Bez regresji: wejściówka na wydarzenie =====

insert into public.event_categories (id, name) values ('00000000-0000-0000-0000-0000000460e0', 'Kat Z');
insert into public.calendar_events (id, name, category_id, starts_on, status, access_mode, ticket_price) values
  ('00000000-0000-0000-0000-0000000460e2', 'Piknik Z', '00000000-0000-0000-0000-0000000460e0', public.range_today() + 3, 'published', 'paid', 5000);
select is(public.create_tpay_order('00000000-0000-0000-0000-0000000004c1', null, '00000000-0000-0000-0000-0000000460e2',
    '00000000-0000-0000-0000-0000000461e1', public.current_sales_terms_version())->>'item_name',
  'Wejściówka: Piknik Z', 'Wydarzenie: create_tpay_order bez p_competition_id działa jak dotąd');
insert into t select 'event', public.fulfil_order(id) from public.orders where request_key = '00000000-0000-0000-0000-0000000461e1';
select is((select row(calendar_event_id, competition_id, valid_until)::text from public.user_passes where id = (select id from t where name = 'event')),
  row('00000000-0000-0000-0000-0000000460e2'::uuid, null::uuid, public.range_today() + 3)::text,
  'Wydarzenie: fulfil_order — uprawnienie z calendar_event_id');
select is(pg_temp.valid('event', public.range_today() + 3), true, 'Wydarzenie: ważna w dniu wydarzenia');
select is(pg_temp.valid('event', public.range_today() + 2), false, 'Wydarzenie: nieważna przed wydarzeniem');

select * from finish();
rollback;
