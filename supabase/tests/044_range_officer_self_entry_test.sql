-- SPEC-016 §5, ADR-0012 (#245): samodzielny wpis Prowadzącego z uprawnieniami (strona bazy: AC-9, AC-17…AC-22).
begin;
create extension if not exists pgtap with schema extensions;
select plan(90);

-- c1 — Prowadzący z uprawnieniami (approved, aktywny, gotowy, „Ukryj mnie dla innych”), c10 — drugi taki, bez uprawnień
-- na dziś. Odmowa: c3 pending, c4 rejected, c5 wycofane / ukryte przez admina, c7 bez kompletnych danych, c8 bez zgłoszenia.
-- c2 — osoba towarzysząca z kontem, c9 — z brakami w danych. b1 — Obsługa.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'staff@example.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'prowadzacy@example.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'towarzysz@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'pending@example.test'),
  ('00000000-0000-0000-0000-0000000000c4', 'rejected@example.test'),
  ('00000000-0000-0000-0000-0000000000c5', 'ukryty@example.test'),
  ('00000000-0000-0000-0000-0000000000c7', 'braki-prowadzacy@example.test'),
  ('00000000-0000-0000-0000-0000000000c8', 'user@example.test'),
  ('00000000-0000-0000-0000-0000000000c9', 'braki@example.test'),
  ('00000000-0000-0000-0000-0000000000ca', 'drugi@example.test');
update public.profiles set role = 'staff' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set permit_number = 'PR 1', permit_authority = 'KWP Katowice'
  where id in ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c3',
               '00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000c5',
               '00000000-0000-0000-0000-0000000000c8', '00000000-0000-0000-0000-0000000000ca');
update public.profiles set full_name = 'Paweł Prowadzący', qr_token = 'qr-pawel' where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set full_name = 'Tomasz Towarzysz', address = 'ul. Stalowa 1, Gliwice', qr_token = 'qr-tomasz'
  where id = '00000000-0000-0000-0000-0000000000c2';
update public.profiles set full_name = 'Celina Czekająca' where id = '00000000-0000-0000-0000-0000000000c3';
update public.profiles set full_name = 'Roman Odrzucony' where id = '00000000-0000-0000-0000-0000000000c4';
update public.profiles set full_name = 'Urszula Ukryta' where id = '00000000-0000-0000-0000-0000000000c5';
update public.profiles set full_name = 'Bartosz Braki' where id = '00000000-0000-0000-0000-0000000000c7';
update public.profiles set full_name = 'Zenon Zwykły' where id = '00000000-0000-0000-0000-0000000000c8';
update public.profiles set full_name = 'Barbara Braki', qr_token = 'qr-barbara' where id = '00000000-0000-0000-0000-0000000000c9';
update public.profiles set full_name = 'Dorota Druga', qr_token = 'qr-dorota' where id = '00000000-0000-0000-0000-0000000000ca';

insert into public.range_officers (id, full_name, profile_id, license_number, institution, status, is_active, hide_from_others)
values
  ('00000000-0000-0000-0000-0000000000e1', 'Paweł Prowadzący', '00000000-0000-0000-0000-0000000000c1', '1', 'PZSS', 'approved', true, true),
  ('00000000-0000-0000-0000-0000000000e3', 'Celina Czekająca', '00000000-0000-0000-0000-0000000000c3', '3', 'PZSS', 'pending', true, false),
  ('00000000-0000-0000-0000-0000000000e4', 'Roman Odrzucony', '00000000-0000-0000-0000-0000000000c4', '4', 'PZSS', 'rejected', true, false),
  ('00000000-0000-0000-0000-0000000000e5', 'Urszula Ukryta', '00000000-0000-0000-0000-0000000000c5', '5', 'PZSS', 'approved', false, false),
  ('00000000-0000-0000-0000-0000000000e7', 'Bartosz Braki', '00000000-0000-0000-0000-0000000000c7', '7', 'PZSS', 'approved', true, false),
  ('00000000-0000-0000-0000-0000000000ea', 'Dorota Druga', '00000000-0000-0000-0000-0000000000ca', '10', 'LOK', 'approved', true, false);

-- Uprawnienia: c1 i c2 — karnet 10 wejść.
insert into public.products (id, kind, name, price, entries) values
  ('00000000-0000-0000-0000-00000000f001', 'entries', 'Karnet 10 wejść', 120000, 10);
create temp table t (name text primary key, id uuid);
grant all on t to public;
with o as (
  insert into public.orders (user_id, product_id, item_name, amount, payment_method)
    values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000f001', 'Karnet 10 wejść', 120000, 'tpay')
    returning id
)
insert into t select 'pass', public.fulfil_order(o.id) from o;
with o as (
  insert into public.orders (user_id, product_id, item_name, amount, payment_method)
    values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000f001', 'Karnet 10 wejść', 120000, 'tpay')
    returning id
)
insert into t select 'pass_c2', public.fulfil_order(o.id) from o;

create function pg_temp.as_user(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.sig(p_id uuid) returns text language plpgsql as $$
declare
  path text := to_char(now(), 'YYYY/MM/') || p_id || '.png';
begin
  insert into storage.objects (bucket_id, name) values ('signatures', path);
  return path;
end;
$$;
-- Ścieżka podpisu bez wysyłki (plik wgrany wcześniej przez kogoś z dostępem albo brak dostępu do wysyłki).
create function pg_temp.path(p_id uuid) returns text language sql as $$
  select to_char(now(), 'YYYY/MM/') || p_id || '.png';
$$;
create function pg_temp.own(p_id uuid) returns uuid language sql as $$
  select id from public.create_self_range_log_entry(p_id, pg_temp.sig(p_id), (select id from t where name = 'pass'));
$$;
grant execute on all functions in schema pg_temp to public;

-- Plik podpisu wgrany wcześniej (do sprawdzenia odmowy samego wpisu u osób bez dostępu).
insert into storage.objects (bucket_id, name) values ('signatures', pg_temp.path('20000000-0000-0000-0000-000000000099'));

-- ===== AC-19: odmowa dla osób bez uprawnień do samodzielnego wpisu =====

create function pg_temp.denied(p_id uuid, p_label text) returns setof text language plpgsql as $$
begin
  perform pg_temp.as_user(p_id);
  return next is(public.is_self_entry_officer(), false, 'AC-19: ' || p_label || ' — is_self_entry_officer = false');
  return next throws_ok(format($q$select * from public.create_self_range_log_entry('20000000-0000-0000-0000-000000000099',
    %L, %L)$q$, pg_temp.path('20000000-0000-0000-0000-000000000099'), (select id from t where name = 'pass')),
    '42501', 'forbidden', 'AC-19: ' || p_label || ' — create_self_range_log_entry forbidden');
  return next throws_ok($q$select * from public.self_entry_passes()$q$, '42501', 'forbidden',
    'AC-19: ' || p_label || ' — self_entry_passes forbidden');
  return next throws_ok($q$select * from public.self_find_companion_by_qr('qr-tomasz')$q$, '42501', 'forbidden',
    'AC-19: ' || p_label || ' — self_find_companion_by_qr forbidden');
  return next throws_ok($q$select * from public.self_companion_entry_data('00000000-0000-0000-0000-0000000000c2')$q$,
    '42501', 'forbidden', 'AC-19: ' || p_label || ' — self_companion_entry_data forbidden');
  return next throws_ok(format($q$insert into storage.objects (bucket_id, name) values ('signatures', %L)$q$,
    pg_temp.path('20000000-0000-0000-0000-000000000098')), '42501', null,
    'AC-19: ' || p_label || ' — brak wysyłki podpisu');
end;
$$;
grant execute on function pg_temp.denied(uuid, text) to public;

set local role authenticated;
select * from pg_temp.denied('00000000-0000-0000-0000-0000000000c3', 'zgłoszenie pending');
select * from pg_temp.denied('00000000-0000-0000-0000-0000000000c4', 'zgłoszenie rejected');
select * from pg_temp.denied('00000000-0000-0000-0000-0000000000c5', 'zgłoszenie wycofane / ukryte przez admina');
select * from pg_temp.denied('00000000-0000-0000-0000-0000000000c7', 'profil bez is_range_ready');
select * from pg_temp.denied('00000000-0000-0000-0000-0000000000c8', 'brak zgłoszenia');

-- Funkcje wewnętrzne niedostępne dla klientów.
select throws_ok($$select public.my_self_entry_officer_id()$$, '42501', null,
  '§5: my_self_entry_officer_id bez execute dla klientów');
select throws_ok($$select * from public.range_log_write_entry('20000000-0000-0000-0000-000000000099',
    'x', null, null, null, false, null, null, null, null)$$, '42501', null,
  'ADR-0012: range_log_write_entry bez execute dla klientów');

-- ===== Prowadzący z uprawnieniami: odczyt =====

select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select is(public.is_self_entry_officer(), true, 'AC-19: zatwierdzony, aktywny, gotowy (mimo „Ukryj mnie”) — dostęp');
select is((select array_agg(row(priority, item_name, entries_left)::text) from public.self_entry_passes()),
  array[row(1, 'Karnet 10 wejść', 10)::text], 'AC-9: self_entry_passes — własne uprawnienia ważne dziś');
select is((select row(full_name, is_range_ready, is_self)::text from public.self_find_companion_by_qr('qr-tomasz')),
  row('Tomasz Towarzysz', true, false)::text, 'AC-17: QR osoby towarzyszącej — imię, gotowość');
select is((select is_self from public.self_find_companion_by_qr('qr-pawel')), true, 'AC-20: własny kod — is_self');
select is((select is_range_ready from public.self_find_companion_by_qr('qr-barbara')), false,
  'AC-17: QR konta z brakami — is_range_ready = false');
select is_empty($$select * from public.self_find_companion_by_qr('qr-nieznany')$$, 'AC-17: nieznany kod — brak wiersza');
select is((select row(full_name, address)::text from public.self_companion_entry_data('00000000-0000-0000-0000-0000000000c2')),
  row('Tomasz Towarzysz', 'ul. Stalowa 1, Gliwice')::text, 'AC-17: dane wpisu osoby towarzyszącej');
select is_empty($$select * from public.self_companion_entry_data('00000000-0000-0000-0000-0000000000c9')$$,
  'AC-17: dane wpisu konta z brakami — brak wiersza');

-- ===== AC-18: osoba towarzysząca dopiero po własnym wpisie =====

select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000010',
    pg_temp.sig('10000000-0000-0000-0000-000000000010'), p_is_companion => true,
    p_profile_id => '00000000-0000-0000-0000-0000000000c2')$$,
  'P0001', 'self_entry_required', 'AC-18: osoba towarzysząca bez własnego wpisu — self_entry_required');

-- ===== AC-20: osoba = wywołujący, uprawnienie wymagane i własne =====

select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000011',
    pg_temp.sig('10000000-0000-0000-0000-000000000011'), (select id from t where name = 'pass_c2'),
    p_profile_id => '00000000-0000-0000-0000-0000000000c2')$$,
  '22023', 'invalid_person', 'AC-20: wpis z uprawnieniem z inną osobą — invalid_person');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000012',
    pg_temp.sig('10000000-0000-0000-0000-000000000012'), (select id from t where name = 'pass'),
    p_full_name => 'Ktoś Inny', p_address => 'ul. Inna 1')$$,
  '22023', 'invalid_person', 'AC-20: wpis z uprawnieniem z danymi ręcznymi — invalid_person');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000013',
    pg_temp.sig('10000000-0000-0000-0000-000000000013'))$$,
  '22023', 'pass_required', 'AC-20: własny wpis bez uprawnienia — pass_required');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000014',
    pg_temp.sig('10000000-0000-0000-0000-000000000014'), (select id from t where name = 'pass_c2'))$$,
  'P0001', 'pass_not_valid', 'AC-20: cudze uprawnienie — pass_not_valid');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000015',
    pg_temp.path('10000000-0000-0000-0000-000000000015'), (select id from t where name = 'pass'))$$,
  'P0001', 'signature_missing', 'AC-9: bez pliku podpisu — signature_missing');

-- ===== AC-9: własny wpis =====

select lives_ok($$insert into storage.objects (bucket_id, name)
  values ('signatures', pg_temp.path('10000000-0000-0000-0000-000000000097'))$$, 'AC-19: Prowadzący wysyła plik podpisu');
select is((select count(*)::int from storage.objects where bucket_id = 'signatures'), 0, 'AC-21: Prowadzący nie czyta podpisów');
select is(pg_temp.own('10000000-0000-0000-0000-000000000001'), '10000000-0000-0000-0000-000000000001'::uuid,
  'AC-9: create_self_range_log_entry tworzy własny wpis');
select is((select id from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000001',
    pg_temp.path('10000000-0000-0000-0000-000000000001'), (select id from t where name = 'pass'))),
  '10000000-0000-0000-0000-000000000001'::uuid, 'AC-9: ponowienie (idempotencja) zwraca ten sam wpis');
select is((select array_agg(pass_name) from public.my_range_entries()), array['Karnet 10 wejść'],
  'AC-9: wpis w my_range_entries z uprawnieniem');
reset role;
select is((select row(profile_id, full_name, permit_number, range_officer_id, range_officer_name, is_companion, created_by)::text
             from public.range_log where id = '10000000-0000-0000-0000-000000000001'),
  row('00000000-0000-0000-0000-0000000000c1'::uuid, 'Paweł Prowadzący', 'PR 1', '00000000-0000-0000-0000-0000000000e1'::uuid,
      'Paweł Prowadzący', false, '00000000-0000-0000-0000-0000000000c1'::uuid)::text,
  'AC-9: osoba = wywołujący (kopia danych), Prowadzący = jego zgłoszenie, created_by = on');
select is((select array_agg(row(u.effect, p.entries_left)::text) from public.pass_usages u
             join public.user_passes p on p.id = u.user_pass_id where p.id = (select id from t where name = 'pass')),
  array[row('decremented', 9)::text], 'AC-9: jedno zużycie mimo ponowienia');

-- ===== AC-17, AC-20: osoba towarzysząca =====

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000020',
    pg_temp.sig('10000000-0000-0000-0000-000000000020'), (select id from t where name = 'pass'), true,
    '00000000-0000-0000-0000-0000000000c2')$$,
  '22023', 'pass_not_allowed', 'AC-20: osoba towarzysząca z uprawnieniem — pass_not_allowed');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000021',
    pg_temp.sig('10000000-0000-0000-0000-000000000021'), p_is_companion => true,
    p_profile_id => '00000000-0000-0000-0000-0000000000c1')$$,
  '22023', 'companion_is_self', 'AC-20: osoba towarzysząca = wywołujący — companion_is_self');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000022',
    pg_temp.sig('10000000-0000-0000-0000-000000000022'), p_is_companion => true,
    p_profile_id => '00000000-0000-0000-0000-0000000000c9')$$,
  'P0001', 'person_data_incomplete', 'AC-17: konto osoby towarzyszącej z brakami — person_data_incomplete');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000023',
    pg_temp.sig('10000000-0000-0000-0000-000000000023'), p_is_companion => true, p_full_name => 'Bez Danych')$$,
  'P0001', 'person_data_incomplete', 'AC-17: osoba bez konta bez decyzji i adresu — person_data_incomplete');
select is((select id from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000002',
    pg_temp.sig('10000000-0000-0000-0000-000000000002'), p_is_companion => true,
    p_profile_id => '00000000-0000-0000-0000-0000000000c2')),
  '10000000-0000-0000-0000-000000000002'::uuid, 'AC-17: osoba towarzysząca z kontem wpisana');
select is((select id from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000003',
    pg_temp.sig('10000000-0000-0000-0000-000000000003'), p_is_companion => true,
    p_full_name => 'Olga Bezkonta', p_permit_number => 'XY 9', p_permit_authority => 'KWP Kraków')),
  '10000000-0000-0000-0000-000000000003'::uuid, 'AC-17: osoba towarzysząca bez konta wpisana');
select is((select id from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000004',
    pg_temp.sig('10000000-0000-0000-0000-000000000004'), p_is_companion => true,
    p_profile_id => '00000000-0000-0000-0000-0000000000ca')),
  '10000000-0000-0000-0000-000000000004'::uuid, 'AC-17: osoba towarzysząca będąca Prowadzącym — wpisana jako towarzysząca');
reset role;
select is((select array_agg(row(profile_id, full_name, range_officer_id, is_companion, created_by)::text order by id)
             from public.range_log where id in ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003')),
  array[row('00000000-0000-0000-0000-0000000000c2'::uuid, 'Tomasz Towarzysz', '00000000-0000-0000-0000-0000000000e1'::uuid,
            true, '00000000-0000-0000-0000-0000000000c1'::uuid)::text,
        row(null::uuid, 'Olga Bezkonta', '00000000-0000-0000-0000-0000000000e1'::uuid,
            true, '00000000-0000-0000-0000-0000000000c1'::uuid)::text],
  'AC-17: wpisy osób towarzyszących — Prowadzący = wpisujący, created_by = on, profile_id = konto albo brak');
select is((select count(*)::int from public.pass_usages where range_log_entry_id in
             ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003',
              '10000000-0000-0000-0000-000000000004')), 0, 'AC-17: osoba towarzysząca bez zużycia');
select is((select entries_left from public.user_passes where id = (select id from t where name = 'pass_c2')), 10,
  'AC-17: uprawnienie osoby towarzyszącej nietknięte');

-- AC-18: wpis jako osoba towarzysząca nie jest własnym wpisem; brak uprawnień na dziś — pusta lista.
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ca');
select is(public.is_self_entry_officer(), true, 'AC-19: drugi Prowadzący z uprawnieniami — dostęp');
select is_empty($$select * from public.self_entry_passes()$$, 'AC-9: brak uprawnień na dziś — pusta lista');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000030',
    pg_temp.sig('10000000-0000-0000-0000-000000000030'), p_is_companion => true,
    p_full_name => 'Olga Bezkonta', p_address => 'ul. Polna 2')$$,
  'P0001', 'self_entry_required', 'AC-18: dziś tylko jako osoba towarzysząca — self_entry_required');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000004',
    pg_temp.path('10000000-0000-0000-0000-000000000004'), p_is_companion => true,
    p_full_name => 'Olga Bezkonta', p_address => 'ul. Polna 2')$$,
  '23505', 'entry_exists', 'AC-9: identyfikator cudzego wpisu — entry_exists');

-- ===== AC-21: brak dostępu do funkcji i tabel Obsługi =====

select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select is(public.can_keep_range_log(), false, 'AC-21: Prowadzący z uprawnieniami nie prowadzi książki');
select throws_ok($$select * from public.staff_find_by_qr('qr-tomasz')$$, '42501', 'forbidden', 'AC-21: staff_find_by_qr');
select throws_ok($$select * from public.staff_search_people('towarz')$$, '42501', 'forbidden', 'AC-21: staff_search_people');
select throws_ok($$select * from public.staff_person_by_id('00000000-0000-0000-0000-0000000000c2')$$, '42501', 'forbidden',
  'AC-21: staff_person_by_id');
select throws_ok($$select * from public.staff_complete_profile('00000000-0000-0000-0000-0000000000c9', 'X')$$, '42501',
  'forbidden', 'AC-21: staff_complete_profile');
select throws_ok($$select * from public.create_range_log_entry('10000000-0000-0000-0000-000000000040',
    pg_temp.sig('10000000-0000-0000-0000-000000000040'), '00000000-0000-0000-0000-0000000000e1',
    '00000000-0000-0000-0000-0000000000c2', (select id from t where name = 'pass_c2'))$$,
  '42501', 'forbidden', 'AC-21: create_range_log_entry');
select throws_ok($$select * from public.passes_for_range_entry('00000000-0000-0000-0000-0000000000c2')$$, '42501', 'forbidden',
  'AC-21: passes_for_range_entry dla innej osoby');
select throws_ok($$select public.create_on_site_order('00000000-0000-0000-0000-0000000000c2',
    '00000000-0000-0000-0000-00000000f001', 'cash')$$, '42501', 'forbidden', 'AC-21: create_on_site_order');
select is((select count(*)::int from public.range_log), 0, 'AC-21: Prowadzący nie czyta range_log');
select is((select array_agg(id) from public.profiles), array['00000000-0000-0000-0000-0000000000c1'::uuid],
  'AC-21: Prowadzący czyta tylko własny profil');
select is((select count(*)::int from public.range_officers), 0, 'AC-21: Prowadzący nie czyta range_officers');
select is((select count(*)::int from public.range_duty), 0, 'AC-21: Prowadzący nie czyta range_duty');
select is((select array_agg(user_id) from public.user_passes), array['00000000-0000-0000-0000-0000000000c1'::uuid],
  'AC-21: Prowadzący czyta tylko własne uprawnienia');

-- ===== AC-22: wyścig o ostatnie wejście (blokada `for update`) =====

reset role;
update public.user_passes set entries_left = 1 where id = (select id from t where name = 'pass');
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select is(pg_temp.own('10000000-0000-0000-0000-000000000005'), '10000000-0000-0000-0000-000000000005'::uuid,
  'AC-22: pierwsze urządzenie zużywa ostatnie wejście');
select throws_ok($$select pg_temp.own('10000000-0000-0000-0000-000000000006')$$, 'P0001', 'pass_not_valid',
  'AC-22: drugie urządzenie — pass_not_valid');
reset role;
select is((select status from public.user_passes where id = (select id from t where name = 'pass')), 'used_up',
  'AC-22: karnet wykorzystany');

-- ===== AC-10, AC-19: utrata uprawnień w trakcie =====

update public.range_officers set is_active = false where id = '00000000-0000-0000-0000-0000000000e1';
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select is(public.is_self_entry_officer(), false, 'AC-19: zgłoszenie ukryte — dostęp odcięty od razu');
select throws_ok($$select * from public.create_self_range_log_entry('10000000-0000-0000-0000-000000000007',
    pg_temp.path('10000000-0000-0000-0000-000000000097'), p_is_companion => true,
    p_full_name => 'Olga Bezkonta', p_address => 'ul. Polna 2')$$,
  '42501', 'forbidden', 'AC-19: zapis po utracie uprawnień — forbidden');

-- ===== Obsługa bez zmian =====

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select is(public.is_self_entry_officer(), false, 'AC-19: Obsługa bez zgłoszenia nie jest Prowadzącym z uprawnieniami');
select throws_ok($$select * from public.self_entry_passes()$$, '42501', 'forbidden', 'AC-19: Obsługa — self_entry_passes forbidden');
reset role;
update public.range_officers set is_active = true where id = '00000000-0000-0000-0000-0000000000e1';
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select id from public.create_range_log_entry('10000000-0000-0000-0000-000000000008',
    pg_temp.sig('10000000-0000-0000-0000-000000000008'), '00000000-0000-0000-0000-0000000000e1',
    '00000000-0000-0000-0000-0000000000c2', (select id from t where name = 'pass_c2'))),
  '10000000-0000-0000-0000-000000000008'::uuid, 'ADR-0012: create_range_log_entry Obsługi działa jak dotąd');
select throws_ok($$select * from public.create_range_log_entry('10000000-0000-0000-0000-000000000009',
    pg_temp.sig('10000000-0000-0000-0000-000000000009'), '00000000-0000-0000-0000-0000000000e3',
    '00000000-0000-0000-0000-0000000000c2', (select id from t where name = 'pass_c2'))$$,
  'P0001', 'range_officer_inactive', 'ADR-0012: create_range_log_entry — nadal sprawdza Prowadzącego');
reset role;
select is((select row(range_officer_id, created_by, (select entries_left from public.user_passes
             where id = (select id from t where name = 'pass_c2')))::text
             from public.range_log where id = '10000000-0000-0000-0000-000000000008'),
  row('00000000-0000-0000-0000-0000000000e1'::uuid, '00000000-0000-0000-0000-0000000000b1'::uuid, 9)::text,
  'ADR-0012: wpis Obsługi z wybranym Prowadzącym i zużyciem');

select * from finish();
rollback;
