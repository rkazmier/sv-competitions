-- SPEC-013 §5, §8 (AC-6…AC-9): adres nabywcy w częściach — ulica z numerem, kod pocztowy, miejscowość — w `billing_details`
-- i w kopii danych faktury w `orders`. `company_address` / `invoice_company_address` zostają jako adres złożony
-- `<ulica>, <kod> <miejscowość>` (lista, CSV, panel). Istniejące adresy rozdzielone wyrażeniem z §8; gdy się nie da — części `null`.

-- ===== Funkcje pomocnicze =====

-- AC-8: `00000` → `00-000`; inne wartości bez zmian (sprawdza je `check`).
create function public.normalize_postal_code(p_code text)
returns text
language sql immutable set search_path = ''
as $$
  select regexp_replace(trim(p_code), '^([0-9]{2})([0-9]{3})$', '\1-\2');
$$;

-- §5: `<ulica>, <kod> <miejscowość>`; brak którejś części → null.
create function public.compose_company_address(p_street text, p_postal_code text, p_city text)
returns text
language sql immutable set search_path = ''
as $$
  select p_street || ', ' || p_postal_code || ' ' || p_city;
$$;

-- §8: rozdzielenie tekstu adresu (Biała lista, adresy sprzed zmiany) — `^(.+?),?\s+(\d{2}-\d{3})\s+(.+)$`.
-- Brak dopasowania albo części poza limitami (ulica 2–200, miejscowość 2–100) → wszystkie części null (AC-7, AC-9).
create function public.split_company_address(p_address text, out street text, out postal_code text, out city text)
language plpgsql immutable set search_path = ''
as $$
declare
  m text[] := regexp_match(trim(p_address), '^(.+?),?\s+([0-9]{2}-[0-9]{3})\s+(.+)$');
begin
  if m is null then
    return;
  end if;
  street := rtrim(trim(m[1]), ',');
  city := trim(m[3]);
  if length(street) not between 2 and 200 or length(city) not between 2 and 100 then
    street := null;
    city := null;
    return;
  end if;
  postal_code := m[2];
end;
$$;

-- ===== billing_details =====

alter table public.billing_details
  add column street text,
  add column postal_code text,
  add column city text,
  drop constraint billing_details_company_address_check,
  -- 200 + 2 + 6 + 1 + 100 = 309 znaków adresu złożonego.
  add constraint billing_details_company_address_check check (length(company_address) between 5 and 310),
  -- §5: części razem — wszystkie albo żadna (żadna tylko w nierozdzielonych wierszach sprzed zmiany, AC-9; zapis wymaga części).
  -- `coalesce`: `check` z wynikiem null przechodzi, a część adresu może być null.
  add constraint billing_details_address_parts check (coalesce(
    num_nonnulls(street, postal_code, city) = 0
    or (length(street) between 2 and 200 and postal_code ~ '^[0-9]{2}-[0-9]{3}$' and length(city) between 2 and 100),
    false
  ));

-- Migracja danych bez wyzwalacza (bez zmiany `updated_at`).
alter table public.billing_details disable trigger billing_details_before_write;
update public.billing_details b
  set street = s.street, postal_code = s.postal_code, city = s.city
  from public.billing_details x cross join lateral public.split_company_address(x.company_address) s
  where b.user_id = x.user_id and s.street is not null;
alter table public.billing_details enable trigger billing_details_before_write;

-- Zapis (klient w `/konto/dane/`, `set_order_invoice_details`) wymaga części; `company_address` składany z nich.
create or replace function public.billing_details_before_write()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.nip := public.normalize_nip(new.nip);
  new.company_name := trim(new.company_name);
  new.street := trim(new.street);
  new.postal_code := public.normalize_postal_code(new.postal_code);
  new.city := trim(new.city);
  if new.street is null or new.postal_code is null or new.city is null then
    raise exception 'invalid_company_address' using errcode = '23514';
  end if;
  new.company_address := public.compose_company_address(new.street, new.postal_code, new.city);
  new.updated_at := now();
  return new;
end;
$$;

comment on column public.billing_details.street is 'SPEC-013 §5: ulica z numerem; null tylko w nierozdzielonych wierszach sprzed zmiany (AC-9)';
comment on column public.billing_details.company_address is 'SPEC-013 §5: adres złożony z części (wyzwalacz)';

-- ===== orders =====

alter table public.orders
  add column invoice_street text,
  add column invoice_postal_code text,
  add column invoice_city text,
  add column invoice_country text,
  drop constraint orders_invoice_details,
  add constraint orders_invoice_details check (
    case when invoice_requested then
      public.is_valid_nip(invoice_nip)
      and length(invoice_company_name) between 2 and 250
      and length(invoice_company_address) between 5 and 310
      and invoice_data_source is not null
    else
      num_nonnulls(invoice_nip, invoice_company_name, invoice_company_address, invoice_data_source, invoice_fetched_at) = 0
    end
  );

-- Backfill przed `orders_invoice_address`: istniejące zamówienia z fakturą nie mają jeszcze `invoice_country`.
update public.orders o
  set invoice_country = 'PL', invoice_street = s.street, invoice_postal_code = s.postal_code, invoice_city = s.city
  from public.orders x cross join lateral public.split_company_address(x.invoice_company_address) s
  where o.id = x.id and x.invoice_requested;

alter table public.orders
  -- §5: kraj `PL` przy żądaniu faktury; części wszystkie albo żadna (żadna — zamówienia sprzed zmiany bez rozdzielenia).
  add constraint orders_invoice_address check (coalesce(
    case when invoice_requested then
      invoice_country = 'PL'
      and (
        num_nonnulls(invoice_street, invoice_postal_code, invoice_city) = 0
        or (length(invoice_street) between 2 and 200 and invoice_postal_code ~ '^[0-9]{2}-[0-9]{3}$'
            and length(invoice_city) between 2 and 100)
      )
    else
      num_nonnulls(invoice_street, invoice_postal_code, invoice_city, invoice_country) = 0
    end,
    false
  ));

comment on column public.orders.invoice_street is 'SPEC-013 §5: ulica z numerem nabywcy; null tylko w zamówieniach sprzed zmiany';
comment on column public.orders.invoice_company_address is 'SPEC-013 §5: adres złożony `<ulica>, <kod> <miejscowość>`';

-- ===== set_order_invoice_details =====

-- SPEC-013 §5: części adresu zamiast `p_company_address`; adres złożony zapisywany obok części, kraj `PL`.
-- Reguły dostępu i stanu jak w 20261121100000_pass_grant.sql. Błędna część adresu → `invalid_company_address`.
drop function public.set_order_invoice_details(uuid, text, text, text, text, timestamptz, boolean);
create function public.set_order_invoice_details(
  p_order_id uuid,
  p_nip text,
  p_company_name text,
  p_street text,
  p_postal_code text,
  p_city text,
  p_data_source text,
  p_fetched_at timestamptz default null,
  p_save_billing_details boolean default false
)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  is_service boolean := auth.uid() is null;
  o public.orders;
  v_nip text := public.normalize_nip(p_nip);
  v_name text := trim(p_company_name);
  v_street text := trim(p_street);
  v_postal text := public.normalize_postal_code(p_postal_code);
  v_city text := trim(p_city);
  fetched timestamptz;
begin
  if not is_service and not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_save_billing_details and not is_service and not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if not is_service and not public.is_admin()
     and (o.payment_method <> 'on_site' or o.created_by is distinct from caller) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if o.payment_method = 'gift' then
    raise exception 'invoice_not_available' using errcode = 'P0001';
  end if;
  if o.invoice_number is not null then
    raise exception 'invoice_already_issued' using errcode = 'P0001';
  end if;
  if o.status in ('refund_pending', 'refunded') then
    raise exception 'order_refunded' using errcode = 'P0001';
  end if;
  if not public.is_valid_nip(v_nip) then
    raise exception 'invalid_nip' using errcode = '22023';
  end if;
  if v_name is null or length(v_name) not between 2 and 250 then
    raise exception 'invalid_company_name' using errcode = '22023';
  end if;
  if v_street is null or length(v_street) not between 2 and 200
     or v_postal is null or v_postal !~ '^[0-9]{2}-[0-9]{3}$'
     or v_city is null or length(v_city) not between 2 and 100 then
    raise exception 'invalid_company_address' using errcode = '22023';
  end if;
  if p_data_source is null or p_data_source not in ('vat_whitelist', 'regon', 'manual') then
    raise exception 'invalid_data_source' using errcode = '22023';
  end if;
  fetched := case when p_data_source = 'manual' then null else coalesce(p_fetched_at, now()) end;

  update public.orders
    set invoice_requested = true, invoice_nip = v_nip, invoice_company_name = v_name,
        invoice_company_address = public.compose_company_address(v_street, v_postal, v_city),
        invoice_street = v_street, invoice_postal_code = v_postal, invoice_city = v_city, invoice_country = 'PL',
        invoice_data_source = p_data_source, invoice_fetched_at = fetched
    where id = o.id;

  if p_save_billing_details and o.user_id is not null then
    insert into public.billing_details (user_id, nip, company_name, company_address, street, postal_code, city,
                                        data_source, fetched_at)
      values (o.user_id, v_nip, v_name, public.compose_company_address(v_street, v_postal, v_city), v_street, v_postal,
              v_city, p_data_source, fetched)
      on conflict (user_id) do update
        set nip = excluded.nip, company_name = excluded.company_name, street = excluded.street,
            postal_code = excluded.postal_code, city = excluded.city,
            data_source = excluded.data_source, fetched_at = excluded.fetched_at;
  end if;
end;
$$;
revoke execute on function public.set_order_invoice_details(uuid, text, text, text, text, text, text, timestamptz, boolean)
  from public, anon;
grant execute on function public.set_order_invoice_details(uuid, text, text, text, text, text, text, timestamptz, boolean)
  to authenticated, service_role;
