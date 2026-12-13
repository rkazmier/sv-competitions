-- SPEC-018 US-5 (#262, AC-25, AC-26, AC-29): odwołanie zawodów — zwroty, e-maile, blokada edycji, nieważne wejściówki,
-- blokada karnetów, wspólna kolejka zwrotów.
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000048a1', 'ccancel-admin@example.test'),
  ('00000000-0000-0000-0000-0000000048c1', 'ccancel-client@example.test');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000048a1';
insert into public.disciplines (id, name) values ('00000000-0000-0000-0000-0000000048d0', 'Odwołania D');
insert into public.rulebooks (id, title, file_path, file_size)
  values ('00000000-0000-0000-0000-0000000048b0', 'Regulamin O', 'rulebooks/o.pdf', 1000);
-- c1: za 5–6 dni, blokuje karnety, limit 10; c2: szkic; c3: zakończone wczoraj; c4: dziś, bez sprzedaży.
insert into public.competitions (id, name, discipline_id, starts_on, ends_on, rulebook_id, status, ticket_price, capacity,
                                 blocks_passes) values
  ('00000000-0000-0000-0000-0000000048e1', 'Puchar O', '00000000-0000-0000-0000-0000000048d0', public.range_today() + 5,
   public.range_today() + 6, '00000000-0000-0000-0000-0000000048b0', 'published', 15000, 10, true),
  ('00000000-0000-0000-0000-0000000048e2', 'Szkic O', '00000000-0000-0000-0000-0000000048d0', public.range_today() + 5,
   null, '00000000-0000-0000-0000-0000000048b0', 'draft', 15000, null, false),
  ('00000000-0000-0000-0000-0000000048e3', 'Minione O', '00000000-0000-0000-0000-0000000048d0', public.range_today() - 2,
   public.range_today() - 1, '00000000-0000-0000-0000-0000000048b0', 'published', 15000, null, false),
  ('00000000-0000-0000-0000-0000000048e4', 'Liga O', '00000000-0000-0000-0000-0000000048d0', public.range_today(),
   null, '00000000-0000-0000-0000-0000000048b0', 'published', 9900, null, true);

-- o1: Tpay opłacone; o2: na miejscu z kontem (użyta); o3: prezent; o4: Tpay pending; o5: zwrócone przed odwołaniem;
-- o6: na miejscu bez konta.
insert into public.orders (id, user_id, competition_id, item_name, amount, payment_method, on_site_method, tpay_title,
                           tpay_transaction_id) values
  ('00000000-0000-0000-0000-0000000048f1', '00000000-0000-0000-0000-0000000048c1', '00000000-0000-0000-0000-0000000048e1',
   'Wejściówka: Puchar O', 15000, 'tpay', null, 'TR-48-1', '01TPAY48/1'),
  ('00000000-0000-0000-0000-0000000048f2', '00000000-0000-0000-0000-0000000048c1', '00000000-0000-0000-0000-0000000048e1',
   'Wejściówka: Puchar O', 15000, 'on_site', 'cash', null, null),
  ('00000000-0000-0000-0000-0000000048f3', '00000000-0000-0000-0000-0000000048c1', '00000000-0000-0000-0000-0000000048e1',
   'Wejściówka: Puchar O', 0, 'gift', null, null, null),
  ('00000000-0000-0000-0000-0000000048f4', '00000000-0000-0000-0000-0000000048c1', '00000000-0000-0000-0000-0000000048e1',
   'Wejściówka: Puchar O', 15000, 'tpay', null, 'TR-48-4', null),
  ('00000000-0000-0000-0000-0000000048f5', '00000000-0000-0000-0000-0000000048c1', '00000000-0000-0000-0000-0000000048e1',
   'Wejściówka: Puchar O', 15000, 'tpay', null, 'TR-48-5', '01TPAY48/5'),
  ('00000000-0000-0000-0000-0000000048f6', null, '00000000-0000-0000-0000-0000000048e1',
   'Wejściówka: Puchar O', 12000, 'on_site', 'terminal', null, null);
create temp table fulfilled as select public.fulfil_order(id) from public.orders
  where id in ('00000000-0000-0000-0000-0000000048f1', '00000000-0000-0000-0000-0000000048f2', '00000000-0000-0000-0000-0000000048f3',
               '00000000-0000-0000-0000-0000000048f5', '00000000-0000-0000-0000-0000000048f6');
update public.orders set status = 'refunded', refunded_at = now() - interval '1 day', refund_amount = 15000
  where id = '00000000-0000-0000-0000-0000000048f5';
update public.user_passes set status = 'cancelled' where order_id = '00000000-0000-0000-0000-0000000048f5';
update public.user_passes set status = 'used_up' where order_id = '00000000-0000-0000-0000-0000000048f2';

select is((select count(*)::integer from public.range_blocked_on(public.range_today() + 5)
           where id = '00000000-0000-0000-0000-0000000048e1'), 1, 'AC-26: przed odwołaniem zawody blokują karnety');

-- ===== AC-25: tylko admin, walidacja =====

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000048c1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select public.cancel_competition('00000000-0000-0000-0000-0000000048e1', 'Awaria kulochwytu')$$,
  '42501', null, 'AC-25: klient nie odwołuje zawodów');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000048a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select public.cancel_competition('00000000-0000-0000-0000-0000000048e1', ' ab ')$$,
  '22023', 'invalid_cancel_reason', 'AC-25: powód co najmniej 3 znaki');
select throws_ok($$select public.cancel_competition('00000000-0000-0000-0000-0000000048e1', repeat('x', 201))$$,
  '22023', 'invalid_cancel_reason', 'AC-25: powód najwyżej 200 znaków');
select throws_ok($$select public.cancel_competition('00000000-0000-0000-0000-0000000048e2', 'Brak chętnych')$$,
  'P0001', 'competition_not_published', 'AC-25: szkicu nie odwołujemy');
select throws_ok($$select public.cancel_competition('00000000-0000-0000-0000-0000000048e3', 'Brak chętnych')$$,
  'P0001', 'competition_ended', 'AC-25: zakończonych zawodów nie odwołujemy');
select throws_ok($$select public.cancel_competition(gen_random_uuid(), 'Brak chętnych')$$,
  'P0002', 'competition_not_found', 'AC-25: nieznane zawody');
select throws_ok($$update public.competitions set cancelled_at = now(), cancel_reason = 'Bez funkcji'
  where id = '00000000-0000-0000-0000-0000000048e4'$$,
  '42501', 'forbidden', 'AC-25: oznaczenie tylko przez cancel_competition (nie bezpośrednim zapisem)');

-- ===== AC-25: odwołanie =====

select is(public.cancel_competition('00000000-0000-0000-0000-0000000048e1', ' Awaria kulochwytu '),
  jsonb_build_object('competition_id', '00000000-0000-0000-0000-0000000048e1'::uuid, 'online', 1, 'on_site', 2, 'gifts', 1,
                     'unpaid', 1, 'emails', 3, 'refund_total', 42000),
  'AC-25: liczby i suma zwrotów (Tpay 1, na miejscu 2, prezent 1, niezapłacone 1; e-maile tylko z kontem)');
select is((select row(status, refund_amount, refund_requested_at)::text from public.orders where id = '00000000-0000-0000-0000-0000000048f1'),
  row('refund_pending', 15000, null::timestamptz)::text, 'AC-25: Tpay paid → refund_pending z pełną kwotą, zwrot jeszcze nie zlecony');
select is((select row(status, refund_amount, refund_note)::text from public.orders where id = '00000000-0000-0000-0000-0000000048f2'),
  row('refunded', 15000, 'Zwrot gotówki / na terminal — odwołanie zawodów')::text,
  'AC-25: na miejscu → refunded z adnotacją „odwołanie zawodów” (także użyta wejściówka)');
select is((select status from public.orders where id = '00000000-0000-0000-0000-0000000048f3'), 'cancelled', 'AC-25: prezent → cancelled');
select is((select status from public.orders where id = '00000000-0000-0000-0000-0000000048f4'), 'cancelled', 'AC-25: pending → cancelled');
select is((select row(status, refunded_at < now())::text from public.orders where id = '00000000-0000-0000-0000-0000000048f5'),
  row('refunded', true)::text, 'AC-25: zwrócone wcześniej — bez zmian');
select is((select count(*)::integer from public.user_passes
           where competition_id = '00000000-0000-0000-0000-0000000048e1' and status <> 'cancelled'), 0,
  'AC-25: wszystkie wejściówki → cancelled');
reset role;
select is((select row(cancelled_at is not null, cancel_reason, cancelled_by, status)::text from public.competitions
           where id = '00000000-0000-0000-0000-0000000048e1'),
  row(true, 'Awaria kulochwytu', '00000000-0000-0000-0000-0000000048a1'::uuid, 'published')::text,
  'AC-25: cancelled_at, cancel_reason (przycięty), cancelled_by; zawody zostają opublikowane');
select is((select array_agg(order_id order by order_id)::text from public.email_outbox
           where kind = 'event_cancelled' and order_id::text like '%48f_'),
  array['00000000-0000-0000-0000-0000000048f1', '00000000-0000-0000-0000-0000000048f2',
        '00000000-0000-0000-0000-0000000048f3']::uuid[]::text,
  'AC-25: e-mail event_cancelled dla opłaconych zamówień z kontem');
select is((select count(*)::integer from public.audit_log where action = 'order_refund' and changes ->> 'reason' = 'competition_cancel'),
  3, 'AC-25: order_refund z reason competition_cancel dla każdego zwrotu (Tpay i na miejscu)');
select is((select row(changes ->> 'name', changes ->> 'reason', (changes ->> 'refund_total')::integer, actor_id)::text
           from public.audit_log where action = 'competition_cancel'),
  row('Puchar O', 'Awaria kulochwytu', 42000, '00000000-0000-0000-0000-0000000048a1'::uuid)::text,
  'AC-25: audit_log competition_cancel');

-- ===== AC-25 (AC-28): dane e-maila =====

select is((select row(payment_method, refund_amount, event_name, cancel_reason, event_starts_on, event_ends_on, entry_kind)::text
           from public.mail_outbox_claim(100) where order_id = '00000000-0000-0000-0000-0000000048f1'),
  row('tpay', 15000, 'Puchar O', 'Awaria kulochwytu', public.range_today() + 5, public.range_today() + 6, 'competition')::text,
  'AC-25: mail_outbox_claim podaje nazwę, daty, powód, metodę, kwotę zwrotu i entry_kind = competition');

-- ===== AC-26: publicznie, sprzedaż, ważność, karnety =====

set local role anon;
select is((select row(cancelled_at is not null, cancel_reason)::text from public.competitions
           where id = '00000000-0000-0000-0000-0000000048e1'),
  row(true, 'Awaria kulochwytu')::text, 'AC-26: gość widzi oznaczenie i powód');
select throws_ok($$select cancelled_by from public.competitions$$, '42501', null, 'AC-26 §5: cancelled_by niepubliczne');
select is(public.competition_seats_left('00000000-0000-0000-0000-0000000048e1'), null::integer,
  'AC-26: odwołane zawody — bez liczby wolnych miejsc');
select is((select count(*)::integer from public.range_blocked_on(public.range_today() + 5)
           where id = '00000000-0000-0000-0000-0000000048e1'), 0, 'AC-26: odwołane zawody nie blokują karnetów (range_blocked_on)');
select is((select count(*)::integer from public.range_blocked_between(public.range_today(), public.range_today() + 10)
           where id = '00000000-0000-0000-0000-0000000048e1'), 0,
  'AC-26: odwołane zawody nie blokują karnetów (range_blocked_between)');
select is((select count(*)::integer from public.range_blocked_between(public.range_today(), public.range_today() + 10)
           where id = '00000000-0000-0000-0000-0000000048e4'), 1, 'AC-26: nieodwołane zawody nadal blokują');
reset role;

select throws_ok($$select public.create_tpay_order('00000000-0000-0000-0000-0000000048c1', null, null, gen_random_uuid(),
  public.current_sales_terms_version(), false, '00000000-0000-0000-0000-0000000048e1')$$,
  'P0001', 'competition_cancelled', 'AC-26: create_tpay_order odrzuca wejściówkę (competition_cancelled)');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000048a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select public.create_on_site_order('00000000-0000-0000-0000-0000000048c1', null, 'cash', null,
  '00000000-0000-0000-0000-0000000048e1')$$, 'P0001', 'competition_cancelled', 'AC-26: create_on_site_order odrzuca wejściówkę');
select throws_ok($$select public.grant_pass('00000000-0000-0000-0000-0000000048c1', null, null, 'Nagroda w konkursie', null,
  gen_random_uuid(), '00000000-0000-0000-0000-0000000048e1')$$, 'P0001', 'competition_cancelled',
  'AC-26: grant_pass odrzuca wejściówkę');
reset role;

update public.user_passes set status = 'active' where order_id = '00000000-0000-0000-0000-0000000048f1';
select is((select status from public.user_passes where order_id = '00000000-0000-0000-0000-0000000048f1'), 'cancelled',
  'AC-26: wejściówka odwołanych zawodów nie wraca do active');
select is((select public.pass_valid_on(jsonb_populate_record(p, '{"status":"active"}'), public.range_today() + 5)
           from public.user_passes p where p.order_id = '00000000-0000-0000-0000-0000000048f1'), false,
  'AC-26: wejściówka odwołanych zawodów nieważna, nawet gdyby była active');

-- ===== AC-27 (§5): edycja odwołanych =====

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000048a1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$update public.competitions set description = 'Nowy termin wkrótce', cancel_reason = 'Awaria osłon'
  where id = '00000000-0000-0000-0000-0000000048e1'$$, '§5: opis i powód odwołania można zmienić');
select throws_ok($$update public.competitions set name = 'Inna nazwa' where id = '00000000-0000-0000-0000-0000000048e1'$$,
  'P0001', 'competition_cancelled', '§5: inne pola zablokowane');
select throws_ok($$update public.competitions set status = 'draft' where id = '00000000-0000-0000-0000-0000000048e1'$$,
  'P0001', 'competition_cancelled', '§5: cofnięcie publikacji odwołanych zablokowane');
reset role;
select throws_ok($$delete from public.competitions where id = '00000000-0000-0000-0000-0000000048e1'$$,
  'P0001', 'competition_cancelled', '§5: odwołanych nie usuwamy');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000048a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select public.cancel_competition('00000000-0000-0000-0000-0000000048e1', 'Jeszcze raz')$$,
  'P0001', 'competition_already_cancelled', 'AC-25: drugi raz nie odwołujemy');
select is(public.cancel_competition('00000000-0000-0000-0000-0000000048e4', 'Burza') ->> 'emails', '0',
  'AC-25: zawody bez sprzedaży — tylko oznaczenie, bez e-maili');
reset role;

-- ===== AC-25, AC-29: zwroty Tpay (wspólna kolejka) =====

set local role service_role;
select is((select id from public.event_refund_claim()), '00000000-0000-0000-0000-0000000048f1'::uuid,
  'AC-25: event_refund_claim zwraca zamówienie odwołanych zawodów');
select is((select count(*)::integer from public.event_refund_claim()), 0, 'AC-25: zlecone zamówienie nie jest pobierane ponownie');
select ok(public.revert_order_refund('00000000-0000-0000-0000-0000000048f1', null), 'AC-29: Tpay odrzucił — revert');
reset role;
select is((select row(o.status, p.status)::text from public.orders o join public.user_passes p on p.order_id = o.id
           where o.id = '00000000-0000-0000-0000-0000000048f1'),
  row('paid', 'cancelled')::text, 'AC-29: zamówienie → paid, wejściówka zostaje cancelled');

-- AC-29: wpłata po odwołaniu za anulowane zamówienie (z wersją regulaminu — bez odwołania byłby e-mail order_paid).
update public.orders set terms_version = public.current_sales_terms_version()
  where id = '00000000-0000-0000-0000-0000000048f4';
select ok(public.fulfil_order('00000000-0000-0000-0000-0000000048f4') is not null, 'AC-29: wpłata realizuje zamówienie');
select is((select row(o.status, p.status)::text from public.orders o join public.user_passes p on p.order_id = o.id
           where o.id = '00000000-0000-0000-0000-0000000048f4'),
  row('paid', 'cancelled')::text, 'AC-29: zamówienie paid, wejściówka od razu cancelled');
select is((select count(*)::integer from public.email_outbox
           where kind = 'order_paid' and order_id = '00000000-0000-0000-0000-0000000048f4'), 0,
  'AC-29: wpłata po odwołaniu — bez potwierdzenia zakupu (order_paid)');

-- ===== AC-29 (AC-27): lista „Zwroty po odwołaniu” i „Ponów zwrot” =====

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000048c1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select * from public.admin_competition_refunds('00000000-0000-0000-0000-0000000048e1')$$,
  '42501', null, 'AC-29: lista zwrotów tylko dla admina');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000048a1","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(row(order_id, status, has_account)::text order by order_id)
           from public.admin_competition_refunds('00000000-0000-0000-0000-0000000048e1')),
  array[row('00000000-0000-0000-0000-0000000048f1'::uuid, 'paid', true)::text,
        row('00000000-0000-0000-0000-0000000048f2'::uuid, 'refunded', true)::text,
        row('00000000-0000-0000-0000-0000000048f4'::uuid, 'paid', true)::text,
        row('00000000-0000-0000-0000-0000000048f6'::uuid, 'refunded', false)::text],
  'AC-29: lista zwrotów — bez prezentu i zwróconych przed odwołaniem');
select is(public.cancel_order('00000000-0000-0000-0000-0000000048f1'), 'refund_pending',
  'AC-29: „Ponów zwrot” — pełny zwrot bez sprawdzania zużycia');
reset role;
select is((select row(o.status, o.refund_amount, o.refund_requested_at is not null, p.status)::text
           from public.orders o join public.user_passes p on p.order_id = o.id where o.id = '00000000-0000-0000-0000-0000000048f1'),
  row('refund_pending', 15000, true, 'cancelled')::text, 'AC-29: ponowienie — zlecony zwrot pełnej kwoty, wejściówka cancelled');
select is((select changes ->> 'reason' from public.audit_log
           where action = 'order_refund' and changes ->> 'retry' = 'true'
             and changes ->> 'order_id' = '00000000-0000-0000-0000-0000000048f1'), 'competition_cancel',
  'AC-29: audit_log ponowienia z reason competition_cancel');

select * from finish();
rollback;
