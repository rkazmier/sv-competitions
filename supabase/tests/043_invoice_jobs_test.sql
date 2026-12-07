-- SPEC-013 §5 (AC-10…AC-12, AC-20, AC-23…AC-27, AC-29, AC-30), ADR-0010: kolejka faktur inFakt `invoice_jobs`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(95);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000043a1', 'admin43@example.test'),
  ('00000000-0000-0000-0000-0000000043a2', 'admin43b@example.test'),
  ('00000000-0000-0000-0000-0000000043c1', 'user43@example.test');
update public.profiles set role = 'admin'
  where id in ('00000000-0000-0000-0000-0000000043a1', '00000000-0000-0000-0000-0000000043a2');
insert into public.products (id, kind, name, price, entries) values
  ('00000000-0000-0000-0000-0000000043f1', 'entries', 'Karnet 43', 10000, 3);

create temp table t (name text primary key, id uuid);
grant all on t to authenticated;

create function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '{}', true);
$$;
create function pg_temp.as_user(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;
-- Zamówienie Tpay (pending) z danymi faktury zapisanymi przez `payments-create` (klucz secret).
create function pg_temp.order_with_invoice(p_name text, p_source text) returns uuid language plpgsql as $$
declare
  oid uuid;
begin
  insert into public.orders (user_id, product_id, item_name, amount, payment_method)
    values ('00000000-0000-0000-0000-0000000043c1', '00000000-0000-0000-0000-0000000043f1', 'Karnet 43', 10000, 'tpay')
    returning id into oid;
  perform pg_temp.as_service();
  if p_source is not null then
    perform public.set_order_invoice_details(oid, '5260250274', 'Firma ' || p_name, 'ul. Prosta 1', '00-001', 'Warszawa',
                                             p_source);
  end if;
  insert into t values (p_name, oid);
  return oid;
end;
$$;
create function pg_temp.job(p_name text) returns public.invoice_jobs language sql as $$
  select j.* from public.invoice_jobs j join t on t.id = j.order_id where t.name = p_name;
$$;
create function pg_temp.st(p_name text) returns text language sql as $$ select (pg_temp.job(p_name)).status $$;
create function pg_temp.oid(p_name text) returns uuid language sql as $$ select id from t where name = p_name $$;

-- ===== §5: stałe, RLS =====

select is(public.invoice_vat_rate(), '23', '§5: invoice_vat_rate() = 23');
select is(array[public.invoice_retry_delay(1), public.invoice_retry_delay(2), public.invoice_retry_delay(3),
                 public.invoice_retry_delay(4), public.invoice_retry_delay(5)],
  array[interval '10 minutes', interval '30 minutes', interval '1 hour', interval '3 hours', interval '6 hours'],
  'AC-16: odstępy ponowień 10 min, 30 min, 1 h, 3 h, 6 h');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.invoice_jobs'::regclass,
                                                                       'public.invoicing_settings'::regclass)),
  '§5: RLS włączone na invoice_jobs i invoicing_settings');
select is((select count(*)::integer from public.invoicing_settings where infakt_enabled_at is null), 1,
  'AC-10: jeden wiersz ustawień, integracja domyślnie wyłączona');

-- ===== AC-10: integracja wyłączona =====

select pg_temp.order_with_invoice('off', 'vat_whitelist');
select is((select count(*)::integer from public.invoice_jobs where order_id = pg_temp.oid('off')), 0,
  '§5: zamówienie nieopłacone bez zadania');
select public.fulfil_order(pg_temp.oid('off'));
select is(pg_temp.st('off'), 'manual_todo', 'AC-10: opłacone przy wyłączonej integracji → manual_todo');
select public.fulfil_order(pg_temp.oid('off'));
select is((select count(*)::integer from public.invoice_jobs where order_id = pg_temp.oid('off')), 1,
  '§7: ponowne fulfil_order nie tworzy drugiego zadania');

select pg_temp.order_with_invoice('later_off', null);
select public.fulfil_order(pg_temp.oid('later_off'));
select is((select count(*)::integer from public.invoice_jobs where order_id = pg_temp.oid('later_off')), 0,
  'AC-10: opłacone bez żądania faktury — bez zadania');
select public.set_order_invoice_details(pg_temp.oid('later_off'), '5260250274', 'Firma', 'ul. Prosta 1', '00-001',
                                        'Warszawa', 'regon');
select is(pg_temp.st('later_off'), 'manual_todo', 'AC-10: dane faktury po zakupie, integracja wyłączona → manual_todo');

-- ===== AC-29: włączenie inFakt =====

select pg_temp.as_user('00000000-0000-0000-0000-0000000043c1');
set local role authenticated;
select throws_ok($$select public.enable_infakt_invoicing()$$, '42501', 'forbidden', 'AC-29: tylko admin włącza inFakt');
select is((select count(*)::integer from public.invoice_jobs), 0, '§5 RLS: klient nie widzi invoice_jobs');
select is((select count(*)::integer from public.invoicing_settings), 0, '§5 RLS: klient nie widzi invoicing_settings');
select throws_ok($$update public.invoice_jobs set status = 'cancelled'$$, '42501', null, '§5: klient nie zapisuje invoice_jobs');
select throws_ok($$select * from public.invoice_jobs_claim(10)$$, '42501', null, '§5: invoice_jobs_claim tylko klucz secret');
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000043a1');
set local role authenticated;
select is((select count(*)::integer from public.invoice_jobs), 2, '§5 RLS: admin widzi invoice_jobs');
select throws_ok($$update public.invoice_jobs set status = 'cancelled'$$, '42501', null,
  '§5: admin nie zapisuje invoice_jobs bezpośrednio');
select lives_ok($$select public.enable_infakt_invoicing()$$, 'AC-29: admin włącza automatyczne wystawianie');
select throws_ok($$select public.enable_infakt_invoicing()$$, 'P0001', 'invoicing_already_enabled',
  'AC-29: ponowne włączenie — błąd');
reset role;
select ok((select infakt_enabled_at is not null from public.invoicing_settings), 'AC-29: infakt_enabled_at ustawione');
select is((select count(*)::integer from public.audit_log where action = 'invoicing_enabled'
             and actor_id = '00000000-0000-0000-0000-0000000043a1'), 1, 'AC-29: audit_log invoicing_enabled');
select is(pg_temp.st('off'), 'manual_todo', '6A: zadanie sprzed włączenia zostaje w trybie ręcznym');

-- ===== AC-11, AC-12 =====

select pg_temp.order_with_invoice('reg', 'vat_whitelist');
select public.fulfil_order(pg_temp.oid('reg'));
select is(pg_temp.st('reg'), 'queued', 'AC-11: dane z rejestru → queued w transakcji opłacenia');
select ok((pg_temp.job('reg')).next_attempt_at <= now(), 'AC-11: zadanie do przetworzenia od razu');
select is((select count(*)::integer from public.email_outbox where order_id = pg_temp.oid('reg') and kind = 'invoice_alert'), 0,
  'AC-30: queued — bez e-maila');

select pg_temp.order_with_invoice('man', 'manual');
select public.fulfil_order(pg_temp.oid('man'));
select is(pg_temp.st('man'), 'awaiting_approval', 'AC-12: dane ręczne → awaiting_approval');
select results_eq(
  $$select status, attempts from public.email_outbox where order_id = pg_temp.oid('man') and kind = 'invoice_alert'$$,
  $$values ('pending'::text, 0)$$, 'AC-12, AC-30: e-mail invoice_alert do adminów');

select pg_temp.order_with_invoice('later_on', null);
select public.fulfil_order(pg_temp.oid('later_on'));
select public.set_order_invoice_details(pg_temp.oid('later_on'), '5260250274', 'Firma', 'ul. Prosta 1', '00-001',
                                        'Warszawa', 'regon');
select is(pg_temp.st('later_on'), 'queued', 'AC-11: dane z rejestru dodane po zakupie → queued');

-- ===== AC-23: zatwierdzenie =====

select pg_temp.as_user('00000000-0000-0000-0000-0000000043c1');
set local role authenticated;
select throws_ok($$select public.approve_invoice(pg_temp.oid('man'))$$, '42501', 'forbidden', 'AC-23: tylko admin zatwierdza');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000043a1');
set local role authenticated;
select lives_ok($$select public.approve_invoice(pg_temp.oid('man'))$$, 'AC-23: admin zatwierdza');
select throws_ok($$select public.approve_invoice(pg_temp.oid('man'))$$, 'P0001', 'invoice_invalid_state',
  'AC-23: zatwierdzenie tylko z awaiting_approval');
reset role;
select is(pg_temp.st('man'), 'queued', 'AC-23: awaiting_approval → queued');
select is((select changes ->> 'order_id' from public.audit_log where action = 'invoice_approved'), pg_temp.oid('man')::text,
  'AC-23: audit_log invoice_approved');

-- ===== §5, §7: pobieranie zadań =====

select pg_temp.as_service();
select pg_temp.order_with_invoice('rp', 'regon');
select public.fulfil_order(pg_temp.oid('rp'));
update public.orders set status = 'refund_pending', refund_requested_at = now() where id = pg_temp.oid('rp');

create temp table claimed as select * from public.invoice_jobs_claim(10);
select is((select count(*)::integer from claimed), 3, '§5: claim zwraca zadania queued (reg, later_on, man)');
select ok(not exists (select 1 from claimed where order_id = pg_temp.oid('rp')), 'AC-20: refund_pending nie jest pobierane');
select is((select array_agg(distinct vat_rate) from claimed), array['23'], '§5: claim zwraca stawkę invoice_vat_rate()');
select results_eq($$select invoice_street, invoice_postal_code, invoice_city, invoice_country, order_number is not null
                      from claimed where order_id = pg_temp.oid('reg')$$,
  $$values ('ul. Prosta 1'::text, '00-001'::text, 'Warszawa'::text, 'PL'::text, true)$$, '§8: dane nabywcy w częściach');
select ok((pg_temp.job('reg')).locked_until > now() + interval '14 minutes', '§5: dzierżawa 15 min');
select is((select count(*)::integer from public.invoice_jobs_claim(10)), 0, '§7: zadania w dzierżawie nie są pobierane drugi raz');

-- ===== AC-13…AC-15: przejścia invoice_jobs_result =====

select is(public.invoice_jobs_result(pg_temp.oid('reg'), 'create', 'started'), 'creating', 'AC-13: queued → creating');
select ok((pg_temp.job('reg')).create_started_at is not null, 'AC-13: create_started_at przed POST');
select throws_ok($$select public.set_order_invoice_details(pg_temp.oid('reg'), '5260250274', 'Inna', 'ul. Prosta 1', '00-001',
  'Warszawa', 'regon')$$, 'P0001', 'invoice_locked', '§5: dane faktury zablokowane w creating');
select is(public.invoice_jobs_result(pg_temp.oid('reg'), 'create', 'task_created', p_task_ref => 'task-1'), 'creating',
  'AC-13: zapis identyfikatora zadania inFakt');
select is(public.invoice_jobs_result(pg_temp.oid('reg'), 'poll', 'waiting'), 'creating', 'AC-13: zadanie inFakt w toku');
select ok((pg_temp.job('reg')).locked_until is null and (pg_temp.job('reg')).next_attempt_at > now(),
  'AC-13: kolejne odpytanie za 1 min, dzierżawa zdjęta');
select is(public.invoice_jobs_result(pg_temp.oid('reg'), 'poll', 'issued', p_invoice_uuid => 'uuid-reg',
                                     p_invoice_number => 'FV 1/12/2026'), 'issued', 'AC-13: creating → issued');
select results_eq($$select invoice_number, invoice_issued_at is not null, invoice_issued_by from public.orders
                     where id = pg_temp.oid('reg')$$,
  $$values ('FV 1/12/2026'::text, true, null::uuid)$$, 'AC-13: numer faktury w orders (invoice_issued_by null)');
select is(public.invoice_jobs_result(pg_temp.oid('reg'), 'ksef_send', 'ksef_sent'), 'ksef_pending', 'AC-14: issued → ksef_pending');
select is(public.invoice_job_mark_ksef_due('uuid-reg'), 1, 'AC-18: webhook ustawia termin odczytu zadania');
select is(public.invoice_jobs_result(pg_temp.oid('reg'), 'ksef_status', 'waiting'), 'ksef_pending', 'AC-15: KSeF w toku');
select ok((pg_temp.job('reg')).next_attempt_at between now() + interval '9 minutes' and now() + interval '11 minutes',
  'AC-15: odczyt co 10 min w pierwszej godzinie');
select throws_ok($$select public.invoice_jobs_result(pg_temp.oid('reg'), 'poll', 'issued')$$, 'P0001', 'invalid_transition',
  '§5: niedozwolone przejście');
select is(public.invoice_jobs_result(pg_temp.oid('reg'), 'ksef_status', 'ksef_accepted',
                                     p_ksef_number => '5260250274-20261207-0100A0B1C2D3-E4'), 'ksef_accepted',
  'AC-15: ksef_pending → ksef_accepted');
select is((select ksef_number from public.orders where id = pg_temp.oid('reg')), '5260250274-20261207-0100A0B1C2D3-E4',
  'AC-15: numer KSeF w orders');

-- AC-16: 429 przy tworzeniu → queued; błędy przejściowe do 6. próby → failed.
select public.invoice_jobs_result(pg_temp.oid('later_on'), 'create', 'started');
select is(public.invoice_jobs_result(pg_temp.oid('later_on'), 'create', 'retry'), 'queued', 'AC-16: 429 przy tworzeniu → queued');
select results_eq($$select attempts, create_started_at, error_code, next_attempt_at > now() + interval '9 minutes'
                     from public.invoice_jobs where order_id = pg_temp.oid('later_on')$$,
  $$values (1, null::timestamptz, 'transient'::text, true)$$, 'AC-16: próba +1, wyczyszczony znacznik, termin za 10 min');
update public.invoice_jobs set status = 'issued', attempts = 5, infakt_invoice_uuid = 'uuid-lo'
  where order_id = pg_temp.oid('later_on');
select is(public.invoice_jobs_result(pg_temp.oid('later_on'), 'ksef_send', 'retry'), 'failed', 'AC-16: 6. nieudana próba → failed');
select is((select count(*)::integer from public.email_outbox where order_id = pg_temp.oid('later_on') and kind = 'invoice_alert'),
  1, 'AC-30: failed → e-mail');

-- AC-17: `creating` bez identyfikatora zadania po dzierżawie → needs_review create_uncertain.
select public.invoice_jobs_result(pg_temp.oid('man'), 'create', 'started');
update public.invoice_jobs set locked_until = now() - interval '1 second' where order_id = pg_temp.oid('man');
select is((select count(*)::integer from public.invoice_jobs_claim(10)), 0, 'AC-17: zadanie niepewne nie jest pobierane');
select results_eq($$select status, error_code from public.invoice_jobs where order_id = pg_temp.oid('man')$$,
  $$values ('needs_review'::text, 'create_uncertain'::text)$$, 'AC-17: creating po dzierżawie → needs_review create_uncertain');

-- ===== AC-24, AC-25: „Ponów”, „Wyślij ponownie do KSeF” =====

select pg_temp.as_user('00000000-0000-0000-0000-0000000043c1');
set local role authenticated;
select throws_ok($$select public.retry_invoice(pg_temp.oid('man'))$$, '42501', 'forbidden', 'AC-24: tylko admin ponawia');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000043a1');
set local role authenticated;
select throws_ok($$select public.retry_invoice(pg_temp.oid('man'))$$, 'P0001', 'invoice_retry_unconfirmed',
  'AC-24: create_uncertain bez zaznaczenia — nie można ponowić');
select is(public.retry_invoice(pg_temp.oid('man'), true), 'queued', 'AC-24: zaznaczone „Sprawdziłem w inFakt” → queued');
select is(public.retry_invoice(pg_temp.oid('later_on')), 'issued', 'AC-24: failed z fakturą bez wysyłki do KSeF → issued');
reset role;
select results_eq($$select infakt_task_ref, create_started_at, attempts, error_code from public.invoice_jobs
                     where order_id = pg_temp.oid('man')$$,
  $$values (null::text, null::timestamptz, 0, null::text)$$, 'AC-24: wyczyszczone task_ref, create_started_at, próby = 0');
select is((select count(*)::integer from public.audit_log where action = 'invoice_retry'), 2, 'AC-24: audit_log invoice_retry');

update public.invoice_jobs set status = 'needs_review', ksef_sent_at = now(), error_code = 'infakt_http_404'
  where order_id = pg_temp.oid('later_on');
update public.invoice_jobs set status = 'failed', create_started_at = now(), infakt_task_ref = 'task-m', error_code = 'transient'
  where order_id = pg_temp.oid('man');
select pg_temp.as_user('00000000-0000-0000-0000-0000000043a1');
set local role authenticated;
select is(public.retry_invoice(pg_temp.oid('later_on')), 'ksef_pending', 'AC-24: z fakturą po wysyłce do KSeF → ksef_pending');
select is(public.retry_invoice(pg_temp.oid('man')), 'creating', 'AC-24: z task_ref bez zaznaczenia → creating (odpytywanie)');
reset role;
select is((pg_temp.job('man')).infakt_task_ref, 'task-m', 'AC-24: creating bez ponownego POST — task_ref zostaje');

update public.invoice_jobs set status = 'needs_review', error_code = 'infakt_rejected' where order_id = pg_temp.oid('man');
update public.invoice_jobs set status = 'ksef_rejected', error_code = 'ksef_rejected', error_message = 'Błąd KSeF'
  where order_id = pg_temp.oid('later_on');
select pg_temp.as_user('00000000-0000-0000-0000-0000000043a1');
set local role authenticated;
select is(public.retry_invoice(pg_temp.oid('man')), 'queued', 'AC-24: infakt_rejected → queued bez zaznaczenia');
select is(public.retry_invoice(pg_temp.oid('later_on')), 'issued', 'AC-25: ksef_rejected → issued (ponowna wysyłka)');
select throws_ok($$select public.retry_invoice(pg_temp.oid('later_on'))$$, 'P0001', 'invoice_invalid_state',
  'AC-24: Ponów tylko z failed / needs_review / ksef_rejected');
reset role;
select ok((pg_temp.job('later_on')).ksef_sent_at is null, 'AC-25: ponowna wysyłka do KSeF');

-- ===== AC-26, AC-27: oznaczenie ręczne =====

update public.invoice_jobs set status = 'failed', error_code = 'transient' where order_id = pg_temp.oid('man');
select pg_temp.as_user('00000000-0000-0000-0000-0000000043a1');
set local role authenticated;
select lives_ok($$select public.mark_invoice_issued(pg_temp.oid('off'), 'FV R/1')$$, 'AC-26: manual_todo bez notatki');
select throws_ok($$select public.mark_invoice_issued(pg_temp.oid('man'), 'FV R/2')$$, '22023', 'invalid_note',
  'AC-26: tryb awaryjny wymaga notatki');
select throws_ok($$select public.mark_invoice_issued(pg_temp.oid('man'), 'FV R/2', null, 'ab')$$, '22023', 'invalid_note',
  'AC-26: notatka 3–300 znaków');
select lives_ok($$select public.mark_invoice_issued(pg_temp.oid('man'), 'FV R/2', null, 'Wystawiona ręcznie w inFakt — awaria API')$$,
  'AC-26: tryb awaryjny z notatką');
select throws_ok($$select public.mark_invoice_issued(pg_temp.oid('reg'), 'FV R/3', null, 'Notatka')$$, 'P0001',
  'invoice_invalid_state', 'AC-26: nie z ksef_accepted');
reset role;
select results_eq($$select status, status_before_manual, manual_note from public.invoice_jobs where order_id = pg_temp.oid('man')$$,
  $$values ('issued_manually'::text, 'failed'::text, 'Wystawiona ręcznie w inFakt — awaria API'::text)$$,
  'AC-26: issued_manually ze stanem sprzed oznaczenia');
select is((select changes ->> 'mode' from public.audit_log where action = 'invoice_issued'
             and changes ->> 'order_id' = pg_temp.oid('man')::text), 'emergency', 'AC-26: audit_log mode emergency');
select is(pg_temp.st('off'), 'issued_manually', 'AC-26: manual_todo → issued_manually');

select pg_temp.as_user('00000000-0000-0000-0000-0000000043a1');
set local role authenticated;
select lives_ok($$select public.unmark_invoice(pg_temp.oid('man'))$$, 'AC-27: cofnięcie oznaczenia');
select throws_ok($$select public.unmark_invoice(pg_temp.oid('man'))$$, 'P0001', 'invoice_not_issued',
  'AC-27: tylko issued_manually');
reset role;
select results_eq($$select j.status, j.manual_note, o.invoice_number, o.ksef_number from public.invoice_jobs j
                     join public.orders o on o.id = j.order_id where j.order_id = pg_temp.oid('man')$$,
  $$values ('failed'::text, null::text, null::text, null::text)$$, 'AC-27: stan sprzed oznaczenia, numery wyczyszczone');

-- ===== AC-20: zwrot =====

select pg_temp.order_with_invoice('ref_full', 'regon');
select public.fulfil_order(pg_temp.oid('ref_full'));
update public.orders set status = 'refunded', refunded_at = now() where id = pg_temp.oid('ref_full');
select is(pg_temp.st('ref_full'), 'cancelled', 'AC-20: pełny zwrot przed wystawieniem → cancelled');

select pg_temp.order_with_invoice('ref_part', 'manual');
select public.fulfil_order(pg_temp.oid('ref_part'));
update public.orders set status = 'refunded', refunded_at = now(), refund_amount = 4000 where id = pg_temp.oid('ref_part');
select results_eq($$select status, error_code from public.invoice_jobs where order_id = pg_temp.oid('ref_part')$$,
  $$values ('needs_review'::text, 'partial_refund'::text)$$, 'AC-20: zwrot częściowy → needs_review partial_refund');
select pg_temp.as_user('00000000-0000-0000-0000-0000000043a1');
set local role authenticated;
select throws_ok($$select public.retry_invoice(pg_temp.oid('ref_part'), true)$$, 'P0001', 'invoice_invalid_state',
  'AC-20: partial_refund nie jest ponawiany');
reset role;

update public.orders set status = 'refunded', refunded_at = now() where id = pg_temp.oid('reg');
select is(pg_temp.st('reg'), 'ksef_accepted', 'AC-20: zadanie z fakturą w inFakt bez zmian');
update public.invoice_jobs set status = 'creating', create_started_at = now() where order_id = pg_temp.oid('rp');
update public.orders set status = 'refunded', refunded_at = now() where id = pg_temp.oid('rp');
select is(pg_temp.st('rp'), 'creating', 'AC-20: zadanie creating bez zmian');

-- ===== AC-30: e-mail invoice_alert =====

update public.email_outbox set status = 'sent' where kind = 'invoice_alert';
update public.invoice_jobs set status = 'ksef_pending' where order_id = pg_temp.oid('later_on');
update public.invoice_jobs set status = 'ksef_rejected', error_code = 'ksef_rejected' where order_id = pg_temp.oid('later_on');
select results_eq($$select status, attempts from public.email_outbox where order_id = pg_temp.oid('later_on')
                     and kind = 'invoice_alert'$$,
  $$values ('pending'::text, 0)$$, 'AC-30: kolejny problem — wpis wraca do pending');
update public.email_outbox set status = 'sent' where kind = 'invoice_alert' and order_id <> pg_temp.oid('later_on');
select results_eq($$select kind, email, invoice_status, invoice_error_code, admin_emails from public.mail_outbox_claim(20)
                     where order_id = pg_temp.oid('later_on')$$,
  $$values ('invoice_alert'::text, null::text, 'ksef_rejected'::text, 'ksef_rejected'::text,
            array['admin43@example.test', 'admin43b@example.test'])$$,
  'AC-30: mail_outbox_claim — stan, kod błędu i adresy kont admin, bez adresu klienta');
update public.invoice_jobs set status = 'manual_todo' where order_id = pg_temp.oid('ref_part');
update public.email_outbox set status = 'pending', next_attempt_at = now() where order_id = pg_temp.oid('ref_part')
  and kind = 'invoice_alert';
select is((select count(*)::integer from public.mail_outbox_claim(20) where order_id = pg_temp.oid('ref_part')), 0,
  'AC-30: zadanie, które nie wymaga już działania — e-mail pominięty');

-- ===== AC-21: lista faktur =====

select pg_temp.as_user('00000000-0000-0000-0000-0000000043a1');
set local role authenticated;
select is((select array_agg(invoice_status order by invoice_status) from public.admin_list_invoices('action')),
  array['failed', 'ksef_rejected', 'manual_todo', 'manual_todo'], 'AC-21: zakładka „Do działania”');
select is((select array_agg(invoice_status order by invoice_status) from public.admin_list_invoices('in_progress')),
  array['creating'], 'AC-21: zakładka „W toku”');
select is((select array_agg(invoice_status order by invoice_status) from public.admin_list_invoices('done')),
  array['cancelled', 'issued_manually', 'ksef_accepted'], 'AC-21: zakładka „Zakończone”');
select throws_ok($$select * from public.admin_list_invoices('x')$$, '22023', 'invalid_tab', 'AC-21: nieznana zakładka');
reset role;

select * from finish();
rollback;
