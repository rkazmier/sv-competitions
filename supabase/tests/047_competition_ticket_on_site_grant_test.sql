-- SPEC-018 (#261): sprzedaż na miejscu, prezent i zamówienia w panelu dla wejściówki na zawody (AC-14, AC-21…AC-23).
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000004a7', 'admin-s@example.test'),
  ('00000000-0000-0000-0000-0000000004b7', 'staff-s@example.test'),
  ('00000000-0000-0000-0000-0000000004c7', 'klient-s@example.test');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000004a7';
update public.profiles set role = 'staff' where id = '00000000-0000-0000-0000-0000000004b7';
insert into public.disciplines (id, name) values ('00000000-0000-0000-0000-0000000470d0', 'Sprzedaż D');
insert into public.rulebooks (id, title, file_path, file_size)
  values ('00000000-0000-0000-0000-0000000470a9', 'Regulamin S', 'rulebooks/s.pdf', 1000);
-- c1: dziś i jutro, limit 2; c2: szkic; c3: zakończone wczoraj; c4: za tydzień, bez limitu.
insert into public.competitions (id, name, discipline_id, starts_on, ends_on, rulebook_id, status, ticket_price, capacity) values
  ('00000000-0000-0000-0000-0000000470c1', 'Puchar S', '00000000-0000-0000-0000-0000000470d0', public.range_today(),
   public.range_today() + 1, '00000000-0000-0000-0000-0000000470a9', 'published', 15000, 2),
  ('00000000-0000-0000-0000-0000000470c2', 'Szkic S', '00000000-0000-0000-0000-0000000470d0', public.range_today(),
   null, '00000000-0000-0000-0000-0000000470a9', 'draft', 15000, null),
  ('00000000-0000-0000-0000-0000000470c3', 'Minione S', '00000000-0000-0000-0000-0000000470d0', public.range_today() - 2,
   public.range_today() - 1, '00000000-0000-0000-0000-0000000470a9', 'published', 15000, null),
  ('00000000-0000-0000-0000-0000000470c4', 'Liga S', '00000000-0000-0000-0000-0000000470d0', public.range_today() + 7,
   null, '00000000-0000-0000-0000-0000000470a9', 'published', 9900, null);

create function pg_temp.sell(p_user uuid, p_competition uuid) returns uuid language sql as $$
  select public.create_on_site_order(p_user, null, 'cash', null, p_competition);
$$;
create function pg_temp.gift(p_competition uuid, p_key uuid, p_expires date default null) returns jsonb language sql as $$
  select public.grant_pass('00000000-0000-0000-0000-0000000004c7', null, null, 'Nagroda w konkursie', p_expires, p_key,
    p_competition);
$$;
grant execute on all functions in schema pg_temp to public;

-- ===== AC-21: sprzedaż na miejscu =====

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004b7","role":"authenticated"}', true);
set local role authenticated;
create temp table s (name text, id uuid) on commit drop;
insert into s values ('account', pg_temp.sell('00000000-0000-0000-0000-0000000004c7', '00000000-0000-0000-0000-0000000470c4'));
select is((select row(o.competition_id, o.item_name, o.amount, o.payment_method, o.status, o.created_by)::text
             from public.orders o where o.id = (select id from s where name = 'account')),
  row('00000000-0000-0000-0000-0000000470c4'::uuid, 'Wejściówka: Liga S', 9900, 'on_site', 'paid',
      '00000000-0000-0000-0000-0000000004b7'::uuid)::text,
  'AC-21: osoba z kontem — zamówienie on_site paid, cena i nazwa z bazy, created_by = obsługa');
select is((select row(p.kind, p.competition_id, p.calendar_event_id, p.valid_until, p.status)::text
             from public.user_passes p where p.order_id = (select id from s where name = 'account')),
  row('event_ticket', '00000000-0000-0000-0000-0000000470c4'::uuid, null::uuid, public.range_today() + 7, 'active')::text,
  'AC-21: uprawnienie event_ticket z competition_id, ważne do ostatniego dnia zawodów');
select throws_ok($$select pg_temp.sell(null, '00000000-0000-0000-0000-0000000470c4')$$, 'P0001', 'guest_product_not_allowed',
  'AC-21: osoba bez konta — zawody, które jeszcze się nie zaczęły, odrzucone');
insert into s values ('guest', pg_temp.sell(null, '00000000-0000-0000-0000-0000000470c1'));
select is((select row(o.user_id, o.competition_id)::text from public.orders o where o.id = (select id from s where name = 'guest')),
  row(null::uuid, '00000000-0000-0000-0000-0000000470c1'::uuid)::text, 'AC-21: osoba bez konta — zawody trwające dziś');
select throws_ok($$select pg_temp.sell('00000000-0000-0000-0000-0000000004c7', '00000000-0000-0000-0000-0000000470c2')$$,
  'P0001', 'competition_unavailable', 'AC-21: szkic — competition_unavailable');
select throws_ok($$select pg_temp.sell('00000000-0000-0000-0000-0000000004c7', '00000000-0000-0000-0000-0000000470c3')$$,
  'P0001', 'sales_closed', 'AC-21: po ostatnim dniu — sales_closed');
select throws_ok($$select public.create_on_site_order('00000000-0000-0000-0000-0000000004c7', null, 'cash',
    '00000000-0000-0000-0000-0000000470c4', '00000000-0000-0000-0000-0000000470c4')$$,
  '22023', 'invalid_request', 'AC-21: dwa cele naraz — invalid_request');
select throws_ok($$select public.grant_pass('00000000-0000-0000-0000-0000000004c7', null, null, 'Nagroda w konkursie', null,
    '00000000-0000-0000-0000-0000000471f9', '00000000-0000-0000-0000-0000000470c4')$$,
  '42501', 'forbidden', 'AC-22: prezent — tylko admin');
reset role;

-- ===== AC-22: prezent =====

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004a7","role":"authenticated"}', true);
set local role authenticated;
select is((pg_temp.gift('00000000-0000-0000-0000-0000000470c1', '00000000-0000-0000-0000-0000000471f1')->>'duplicate')::boolean,
  false, 'AC-22: admin przyznaje wejściówkę na zawody');
select is((pg_temp.gift('00000000-0000-0000-0000-0000000470c1', '00000000-0000-0000-0000-0000000471f1')->>'duplicate')::boolean,
  true, 'AC-22: ten sam request_key — bez drugiego zamówienia');
select throws_ok($$select pg_temp.gift('00000000-0000-0000-0000-0000000470c4', '00000000-0000-0000-0000-0000000471f2',
    public.range_today() + 30)$$, '22023', 'invalid_request', 'AC-22: wejściówka bez „Ważny do”');
select throws_ok($$select pg_temp.gift('00000000-0000-0000-0000-0000000470c3', '00000000-0000-0000-0000-0000000471f3')$$,
  'P0001', 'sales_closed', 'AC-22: zakończone zawody — sales_closed');
reset role;
select is((select row(o.competition_id, o.item_name, o.amount, o.payment_method, p.competition_id, p.valid_until)::text
             from public.orders o join public.user_passes p on p.order_id = o.id
            where o.request_key = '00000000-0000-0000-0000-0000000471f1'),
  row('00000000-0000-0000-0000-0000000470c1'::uuid, 'Wejściówka: Puchar S', 0, 'gift',
      '00000000-0000-0000-0000-0000000470c1'::uuid, public.range_today() + 1)::text,
  'AC-22: zamówienie gift 0 zł z competition_id i uprawnienie do ostatniego dnia zawodów');
select is((select changes->>'item_name' from public.audit_log where action = 'pass_grant'
            and changes->>'order_id' = (select id::text from public.orders where request_key = '00000000-0000-0000-0000-0000000471f1')),
  'Wejściówka: Puchar S', 'AC-22: audit_log pass_grant');

-- ===== AC-14: limit (sprzedaż + prezent = 2 z 2) =====

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004a7","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select pg_temp.sell('00000000-0000-0000-0000-0000000004c7', '00000000-0000-0000-0000-0000000470c1')$$,
  'P0001', 'sold_out', 'AC-14: create_on_site_order — sold_out po osiągnięciu limitu');
select throws_ok($$select pg_temp.gift('00000000-0000-0000-0000-0000000470c1', '00000000-0000-0000-0000-0000000471f4')$$,
  'P0001', 'sold_out', 'AC-14: grant_pass — prezent wlicza się do limitu');
reset role;
select throws_ok($$select public.create_tpay_order('00000000-0000-0000-0000-0000000004c7', null, null,
    '00000000-0000-0000-0000-0000000471f5', public.current_sales_terms_version(), false, '00000000-0000-0000-0000-0000000470c1')$$,
  'P0001', 'sold_out', 'AC-14: create_tpay_order — sprzedaż na miejscu i prezent wliczone');

-- ===== AC-23: zamówienia w panelu =====

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004a7","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(item_name order by item_name)
             from public.admin_list_orders(p_competition_id => '00000000-0000-0000-0000-0000000470c1')),
  array['Wejściówka: Puchar S', 'Wejściówka: Puchar S'], 'AC-23: filtr po zawodach — tylko ich zamówienia');
select is((select count(*)::integer from public.admin_list_orders(p_competition_id => '00000000-0000-0000-0000-0000000470c4')),
  1, 'AC-23: filtr po innych zawodach');
select is(public.cancel_order((select id from s where name = 'account')), 'refunded',
  'AC-23: „Anuluj i zwróć” — na miejscu od razu refunded');
reset role;
select is((select row(o.refund_note, p.status)::text from public.orders o join public.user_passes p on p.order_id = o.id
            where o.id = (select id from s where name = 'account')),
  row('Zwrot gotówki / na terminal', 'cancelled')::text, 'AC-23: adnotacja zwrotu, uprawnienie cancelled');

-- Online: opłacona wejściówka → „Anuluj i zwróć” → refund_pending → zwrot odrzucony przez Tpay → paid, uprawnienie active.
select public.create_tpay_order('00000000-0000-0000-0000-0000000004c7', null, null, '00000000-0000-0000-0000-0000000471f6',
  public.current_sales_terms_version(), false, '00000000-0000-0000-0000-0000000470c4');
select public.fulfil_order(id) from public.orders where request_key = '00000000-0000-0000-0000-0000000471f6';
set local role authenticated;
select is(public.cancel_order((select id from public.orders where request_key = '00000000-0000-0000-0000-0000000471f6')),
  'refund_pending', 'AC-23: „Anuluj i zwróć” — Tpay refund_pending');
reset role;
select is(public.revert_order_refund((select id from public.orders where request_key = '00000000-0000-0000-0000-0000000471f6'), null),
  true, 'AC-23: revert_order_refund — zwrot odrzucony');
select is((select row(o.status, p.status)::text from public.orders o join public.user_passes p on p.order_id = o.id
            where o.request_key = '00000000-0000-0000-0000-0000000471f6'),
  row('paid', 'active')::text, 'AC-23: zamówienie paid, wejściówka znowu aktywna');

-- Bez regresji: zamówienie wejściówki z użyciem nie podlega „Anuluj i zwróć” (SPEC-003 AC-26).
insert into public.pass_usages (user_pass_id, used_on, effect)
  select p.id, public.range_today(), 'covered' from public.user_passes p join public.orders o on o.id = p.order_id
   where o.request_key = '00000000-0000-0000-0000-0000000471f6';
set local role authenticated;
select throws_ok($$select public.cancel_order((select id from public.orders where request_key = '00000000-0000-0000-0000-0000000471f6'))$$,
  'P0001', 'pass_used', 'AC-23: wejściówka użyta — pass_used');
reset role;

select * from finish();
rollback;
