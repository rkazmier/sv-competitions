-- SPEC-016 §5, ADR-0012 (#245): samodzielny wpis Prowadzącego z uprawnieniami do książki rejestru pobytu.
-- Dostęp liczony przy każdym wywołaniu (zgłoszenie „na liście” + `is_range_ready`) — bez nowej roli, tabel i kolumn.
-- `can_keep_range_log()` bez zmian; osobne, wąskie funkcje, w których osoba i Prowadzący są ustalani w bazie.

-- ===== Dostęp =====

-- Wewnętrzna: `range_officers.id` wywołującego, gdy jest Prowadzącym z uprawnieniami; inaczej `null`.
-- „Ukryj mnie dla innych” (`hide_from_others`) nie ma znaczenia.
create function public.my_self_entry_officer_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select r.id from public.range_officers r join public.profiles p on p.id = r.profile_id
   where r.profile_id = auth.uid() and r.is_active and r.status = 'approved' and p.is_range_ready;
$$;
revoke execute on function public.my_self_entry_officer_id() from public, anon, authenticated;

-- Zwraca tylko informację o wywołującym (UI: `/konto/`, bramka panelu).
create function public.is_self_entry_officer()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.my_self_entry_officer_id() is not null;
$$;
revoke execute on function public.is_self_entry_officer() from public, anon;
grant execute on function public.is_self_entry_officer() to authenticated;

-- ===== Wspólny zapis wpisu i zużycia (wewnętrzna, ADR-0012) =====

-- Treść z 20261201100000_remove_time_passes.sql (`create_range_log_entry`) bez sprawdzenia dostępu — sprawdzają
-- je funkcje wywołujące. Zmiany reguł wpisu (np. ważność uprawnień) wprowadzać tutaj, nie w jednej ze ścieżek.
create function public.range_log_write_entry(
  p_id uuid,
  p_signature_path text,
  p_range_officer_id uuid,
  p_profile_id uuid,
  p_user_pass_id uuid,
  p_is_companion boolean,
  p_full_name text,
  p_permit_number text,
  p_permit_authority text,
  p_address text
)
returns table (id uuid, entered_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  today date := public.range_today();
  existing public.range_log;
  officer public.range_officers;
  person public.profiles;
  pass public.user_passes;
  usage_effect text;
  entry public.range_log;
begin
  select * into existing from public.range_log r where r.id = p_id;
  if found then
    if existing.created_by is distinct from auth.uid() then
      raise exception 'entry_exists' using errcode = '23505';
    end if;
    return query select existing.id, existing.entered_at;
    return;
  end if;
  if p_id is null or p_signature_path is null
     or p_signature_path !~ ('^[0-9]{4}/[0-9]{2}/' || p_id::text || '\.png$') then
    raise exception 'invalid_signature_path' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'signatures' and o.name = p_signature_path) then
    raise exception 'signature_missing' using errcode = 'P0001';
  end if;
  select * into officer from public.range_officers r
    where r.id = p_range_officer_id and r.is_active and r.status = 'approved';
  if not found then
    raise exception 'range_officer_inactive' using errcode = 'P0001';
  end if;

  if p_profile_id is not null then
    select * into person from public.profiles p where p.id = p_profile_id;
    if not found then
      raise exception 'person_not_found' using errcode = 'P0002';
    end if;
  else
    person.full_name := nullif(trim(p_full_name), '');
    person.permit_number := nullif(trim(p_permit_number), '');
    person.permit_authority := nullif(trim(p_permit_authority), '');
    person.address := nullif(trim(p_address), '');
  end if;
  if person.full_name is null or (person.permit_number is null and person.address is null)
     or (person.permit_number is null) <> (person.permit_authority is null) then
    raise exception 'person_data_incomplete' using errcode = 'P0001';
  end if;

  if not coalesce(p_is_companion, false) then
    if p_user_pass_id is null then
      raise exception 'pass_required' using errcode = '22023';
    end if;
    select * into pass from public.user_passes p where p.id = p_user_pass_id for update;
    if not found or pass.user_id is distinct from p_profile_id or not public.pass_valid_on(pass, today)
       -- Uprawnienie bez właściciela (SPEC-005 AC-19) zużywa się jednym wpisem.
       or (pass.user_id is null and public.pass_has_usage(pass.id)) then
      raise exception 'pass_not_valid' using errcode = 'P0001';
    end if;
    usage_effect := case pass.kind
      when 'event_ticket' then 'covered'
      when 'entries' then 'decremented'
      else 'consumed' end;
    update public.user_passes p set
        entries_left = case when usage_effect = 'decremented' then p.entries_left - 1 else p.entries_left end,
        status = case when usage_effect = 'consumed' then 'used_up' else p.status end
      where p.id = pass.id;
  elsif p_user_pass_id is not null then
    raise exception 'pass_not_allowed' using errcode = '22023';
  end if;

  insert into public.range_log (id, full_name, permit_number, permit_authority, address, range_officer_name,
                                range_officer_id, signature_path, profile_id, is_companion, created_by)
    values (p_id, person.full_name, person.permit_number, person.permit_authority, person.address, officer.full_name,
            officer.id, p_signature_path, p_profile_id, coalesce(p_is_companion, false), auth.uid())
    returning * into entry;
  if usage_effect is not null then
    insert into public.pass_usages (user_pass_id, range_log_entry_id, used_on, effect)
      values (pass.id, entry.id, today, usage_effect);
  end if;
  return query select entry.id, entry.entered_at;
end;
$$;
revoke execute on function public.range_log_write_entry(uuid, text, uuid, uuid, uuid, boolean, text, text, text, text)
  from public, anon, authenticated;

-- Jak w 20261201100000_remove_time_passes.sql — zachowanie bez zmian; zapis przeniesiony do `range_log_write_entry`.
create or replace function public.create_range_log_entry(
  p_id uuid,
  p_signature_path text,
  p_range_officer_id uuid,
  p_profile_id uuid default null,
  p_user_pass_id uuid default null,
  p_is_companion boolean default false,
  p_full_name text default null,
  p_permit_number text default null,
  p_permit_authority text default null,
  p_address text default null
)
returns table (id uuid, entered_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.can_keep_range_log() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select * from public.range_log_write_entry(p_id, p_signature_path, p_range_officer_id, p_profile_id,
    p_user_pass_id, p_is_companion, p_full_name, p_permit_number, p_permit_authority, p_address);
end;
$$;

-- ===== Samodzielny wpis (SPEC-016 AC-9, AC-17…AC-22) =====

-- Własne uprawnienia ważne dziś — jak `passes_for_range_entry(auth.uid())` (kolejność `priority`, nazwa z zamówienia).
create function public.self_entry_passes()
returns table (
  priority integer, id uuid, kind text, item_name text, entries_left integer, valid_until date, expires_on date
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_self_entry_officer() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select case p.kind when 'event_ticket' then 0 when 'entries' then 1 else 2 end,
           p.id, p.kind, o.item_name, p.entries_left, p.valid_until, p.expires_on
    from public.passes_valid_on(auth.uid(), public.range_today()) p
    join public.orders o on o.id = p.order_id
    order by 1, p.expires_on, p.created_at;
end;
$$;
revoke execute on function public.self_entry_passes() from public, anon;
grant execute on function public.self_entry_passes() to authenticated;

-- Osoba towarzysząca z kontem po kodzie QR — minimum danych (bez godzin wpisów i braków pól). Nieznany kod → brak wiersza.
create function public.self_find_companion_by_qr(p_token text)
returns table (id uuid, full_name text, is_range_ready boolean, is_self boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_self_entry_officer() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select p.id, p.full_name, p.is_range_ready, p.id = auth.uid()
    from public.profiles p where p.qr_token = p_token;
end;
$$;
revoke execute on function public.self_find_companion_by_qr(text) from public, anon;
grant execute on function public.self_find_companion_by_qr(text) to authenticated;

-- Dane wpisu osoby towarzyszącej do ekranu podpisu; tylko konto „Gotowe do wpisu do książki” (inaczej brak wiersza).
create function public.self_companion_entry_data(p_profile_id uuid)
returns table (full_name text, permit_number text, permit_authority text, address text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_self_entry_officer() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select p.full_name, p.permit_number, p.permit_authority, p.address
    from public.profiles p where p.id = p_profile_id and p.is_range_ready;
end;
$$;
revoke execute on function public.self_companion_entry_data(uuid) from public, anon;
grant execute on function public.self_companion_entry_data(uuid) to authenticated;

-- Osoba = wywołujący (wpis z uprawnieniem) albo osoba towarzysząca (bez uprawnienia); Prowadzący = zgłoszenie
-- wywołującego; `created_by = auth.uid()`. Godziny otwarcia nie są sprawdzane (decyzja 2-A).
create function public.create_self_range_log_entry(
  p_id uuid,
  p_signature_path text,
  p_user_pass_id uuid default null,
  p_is_companion boolean default false,
  p_profile_id uuid default null,
  p_full_name text default null,
  p_permit_number text default null,
  p_permit_authority text default null,
  p_address text default null
)
returns table (id uuid, entered_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  officer_id uuid := public.my_self_entry_officer_id();
  person_id uuid := p_profile_id;
begin
  if officer_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not coalesce(p_is_companion, false) then
    if p_profile_id is not null or p_full_name is not null or p_permit_number is not null
       or p_permit_authority is not null or p_address is not null then
      raise exception 'invalid_person' using errcode = '22023';
    end if;
    person_id := auth.uid();
  else
    if p_user_pass_id is not null then
      raise exception 'pass_not_allowed' using errcode = '22023';
    end if;
    if p_profile_id = auth.uid() then
      raise exception 'companion_is_self' using errcode = '22023';
    end if;
    -- Ponowienie zapisanego już wpisu (idempotencja) nie wymaga ponownego sprawdzenia własnego wpisu.
    if not exists (select 1 from public.range_log r where r.id = p_id)
       and not exists (
         select 1 from public.range_log r
          where r.profile_id = auth.uid() and not r.is_companion
            and (r.entered_at at time zone 'Europe/Warsaw')::date = public.range_today()) then
      raise exception 'self_entry_required' using errcode = 'P0001';
    end if;
  end if;
  return query select * from public.range_log_write_entry(p_id, p_signature_path, officer_id, person_id,
    p_user_pass_id, p_is_companion, p_full_name, p_permit_number, p_permit_authority, p_address);
end;
$$;
revoke execute on function public.create_self_range_log_entry(uuid, text, uuid, boolean, uuid, text, text, text, text)
  from public, anon;
grant execute on function public.create_self_range_log_entry(uuid, text, uuid, boolean, uuid, text, text, text, text)
  to authenticated;

-- ===== Podpisy: wysyłka także dla Prowadzącego z uprawnieniami (odczyt nadal tylko admin) =====

drop policy "signatures: staff insert" on storage.objects;
create policy "signatures: staff insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'signatures' and ((select public.can_keep_range_log()) or (select public.is_self_entry_officer()))
    and name ~ '^[0-9]{4}/[0-9]{2}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$'
  );
