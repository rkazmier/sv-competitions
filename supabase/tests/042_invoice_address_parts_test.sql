-- SPEC-013 §5, §8 (AC-7…AC-9): adres nabywcy w częściach — rozdzielenie istniejących adresów, kod pocztowy,
-- `check` części w `billing_details` i `orders`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

-- ===== §8: rozdzielenie tekstu adresu (migracja istniejących danych) =====

select is((select row(street, postal_code, city)::text from public.split_company_address('UL. LĘBORSKA 22E/39, 80-387 GDAŃSK')),
  row('UL. LĘBORSKA 22E/39', '80-387', 'GDAŃSK')::text, '§8: przykład ze specyfikacji');
select is((select row(street, postal_code, city)::text from public.split_company_address(' ul. Krótka 2 30-001 Kraków ')),
  row('ul. Krótka 2', '30-001', 'Kraków')::text, '§8: bez przecinka przed kodem');
select is((select row(street, postal_code, city)::text from public.split_company_address('Al. Jana Pawła II 1, 00-828 Warszawa-Wola')),
  row('Al. Jana Pawła II 1', '00-828', 'Warszawa-Wola')::text, '§8: miasto z myślnikiem');
select is((select num_nonnulls(street, postal_code, city) from public.split_company_address('ul. Prosta 1, Warszawa')), 0,
  'AC-9: bez kodu pocztowego — części null');
select is((select num_nonnulls(street, postal_code, city) from public.split_company_address('U, 00-001 Warszawa')), 0,
  'AC-9: ulica poza limitem — części null');

-- ===== AC-8: kod pocztowy =====

select is(public.normalize_postal_code(' 80387 '), '80-387', 'AC-8: 00000 → 00-000');
select is(public.normalize_postal_code('80-387'), '80-387', 'AC-8: poprawny kod bez zmian');
select is(public.compose_company_address('ul. Prosta 1', '00-001', 'Warszawa'), 'ul. Prosta 1, 00-001 Warszawa',
  '§5: adres złożony <ulica>, <kod> <miejscowość>');

-- ===== §5: `check` części adresu =====

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000042c1', 'adres-czesci@example.test');
insert into public.products (id, kind, name, price, entries) values
  ('00000000-0000-0000-0000-0000000042f1', 'entries', 'Karnet A', 10000, 1);
insert into public.orders (id, user_id, product_id, item_name, amount, payment_method) values
  ('00000000-0000-0000-0000-0000000042e1', '00000000-0000-0000-0000-0000000042c1', '00000000-0000-0000-0000-0000000042f1',
   'Karnet A', 10000, 'tpay');

-- Wiersz sprzed zmiany (bez części) — wyzwalacz wyłączony jak w migracji.
alter table public.billing_details disable trigger billing_details_before_write;
select lives_ok($$insert into public.billing_details (user_id, nip, company_name, company_address, data_source, updated_at)
  values ('00000000-0000-0000-0000-0000000042c1', '5260250274', 'Stara Firma', 'ul. Prosta 1, Warszawa', 'manual', now())$$,
  'AC-9: billing_details sprzed zmiany bez części adresu');
select throws_ok($$update public.billing_details set street = 'ul. Prosta 1'
  where user_id = '00000000-0000-0000-0000-0000000042c1'$$, '23514', null, '§5: części adresu wszystkie albo żadna');
alter table public.billing_details enable trigger billing_details_before_write;
select throws_ok($$update public.billing_details set nip = '7770001111'
  where user_id = '00000000-0000-0000-0000-0000000042c1'$$, '23514', 'invalid_company_address',
  '§5: zmiana samego NIP-u w wierszu bez części adresu wymaga uzupełnienia adresu');

select lives_ok($$update public.orders set invoice_requested = true, invoice_nip = '5260250274', invoice_company_name = 'Stara',
  invoice_company_address = 'ul. Prosta 1, Warszawa', invoice_data_source = 'manual', invoice_country = 'PL'
  where id = '00000000-0000-0000-0000-0000000042e1'$$, 'AC-9: zamówienie sprzed zmiany bez części adresu');
select throws_ok($$update public.orders set invoice_country = null where id = '00000000-0000-0000-0000-0000000042e1'$$,
  '23514', null, '§5: kraj PL przy żądaniu faktury');
select throws_ok($$update public.orders set invoice_street = 'ul. Prosta 1', invoice_postal_code = '00001',
  invoice_city = 'Warszawa' where id = '00000000-0000-0000-0000-0000000042e1'$$, '23514', null,
  '§5: kod pocztowy w zamówieniu w formacie 00-000');
select lives_ok($$select public.set_order_invoice_details('00000000-0000-0000-0000-0000000042e1', '5260250274', 'Nowa',
  'ul. Prosta 1', '00001', 'Warszawa', 'manual')$$, 'AC-9: uzupełnienie adresu w częściach');

select * from finish();
rollback;
