-- SPEC-013 §5 (AC-10…AC-12, AC-20, AC-23…AC-27, AC-29, AC-30), ADR-0010: kolejka wystawiania faktur w inFakt `invoice_jobs`
-- (jeden wiersz na zamówienie), przełącznik `invoicing_settings`, wyzwalacze, funkcje dla `invoice-issue` (klucz secret)
-- i dla admina, e-mail `invoice_alert` do adminów, wywołanie `invoice-issue` przez `pg_net` i `pg_cron`.

-- ===== Stałe (wzorem `range_log_retention()`, ADR-0006) =====

-- §5: jedyne miejsce stawki VAT (decyzja właściciela 2026-12-07); zmiana tylko przez PR i migrację.
create function public.invoice_vat_rate()
returns text
language sql immutable set search_path = ''
as $$ select '23' $$;
comment on function public.invoice_vat_rate() is 'SPEC-013 §5: stała stawka VAT wszystkich pozycji faktury (tax_symbol inFakt)';

-- §5: dzierżawa zadania pobranego przez `invoice-issue`.
create function public.invoice_claim_lease()
returns interval
language sql immutable set search_path = ''
as $$ select interval '15 minutes' $$;

-- AC-16: odstęp po kolejnych nieudanych próbach: 10 min, 30 min, 1 h, 3 h, 6 h; 6. nieudana próba → `failed`.
create function public.invoice_retry_delay(p_attempt integer)
returns interval
language sql immutable set search_path = ''
as $$
  select case p_attempt when 1 then interval '10 minutes' when 2 then interval '30 minutes' when 3 then interval '1 hour'
                        when 4 then interval '3 hours' when 5 then interval '6 hours' end;
$$;

create function public.invoice_max_attempts()
returns integer
language sql immutable set search_path = ''
as $$ select 6 $$;

-- ===== Tabele (§5) =====

create table public.invoicing_settings (
  id boolean primary key default true check (id),
  infakt_enabled_at timestamptz
);
insert into public.invoicing_settings (id) values (true);
comment on table public.invoicing_settings is
  'SPEC-013 §5: jeden wiersz; infakt_enabled_at null = tryb ręczny SPEC-004 (ustawia enable_infakt_invoicing)';

create table public.invoice_jobs (
  order_id uuid primary key references public.orders (id) on delete cascade,
  status text not null check (status in ('manual_todo', 'awaiting_approval', 'queued', 'creating', 'issued', 'ksef_pending',
                                         'ksef_accepted', 'ksef_rejected', 'needs_review', 'failed', 'issued_manually',
                                         'cancelled')),
  status_before_manual text check (status_before_manual in ('manual_todo', 'awaiting_approval', 'needs_review', 'failed',
                                                            'ksef_rejected')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz,
  locked_until timestamptz,
  create_started_at timestamptz,
  infakt_task_ref text check (char_length(infakt_task_ref) between 1 and 200),
  infakt_invoice_uuid text unique check (char_length(infakt_invoice_uuid) between 1 and 100),
  ksef_sent_at timestamptz,
  ksef_checked_at timestamptz,
  error_code text check (char_length(error_code) <= 50),
  error_message text check (char_length(error_message) <= 500),
  manual_note text check (char_length(manual_note) between 3 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invoice_jobs_due_idx on public.invoice_jobs (next_attempt_at)
  where status in ('queued', 'creating', 'issued', 'ksef_pending');
create index invoice_jobs_status_idx on public.invoice_jobs (status);

comment on table public.invoice_jobs is
  'SPEC-013 §5, ADR-0010: kolejka faktur inFakt; error_message i manual_note mogą zawierać dane — tylko admin, nie do logów';

-- §5 RLS: odczyt tylko admin, zapis wyłącznie funkcjami `security definer`.
alter table public.invoicing_settings enable row level security;
alter table public.invoice_jobs enable row level security;
create policy "invoicing_settings: admin read" on public.invoicing_settings for select to authenticated
  using ((select public.is_admin()));
create policy "invoice_jobs: admin read" on public.invoice_jobs for select to authenticated
  using ((select public.is_admin()));
revoke all on public.invoicing_settings, public.invoice_jobs from anon, authenticated;
grant select on public.invoicing_settings, public.invoice_jobs to authenticated;

-- ===== Migracja istniejących żądań faktury (§5) =====

-- Z numerem → `issued_manually`; bez numeru: opłacone / w trakcie zwrotu → `manual_todo`, zwrócone → `cancelled` (AC-20).
-- Zamówienia nieopłacone dostaną zadanie przy opłaceniu (wyzwalacz niżej).
insert into public.invoice_jobs (order_id, status)
  select o.id, case when o.invoice_number is not null then 'issued_manually'
                    when o.status = 'refunded' then 'cancelled'
                    else 'manual_todo' end
    from public.orders o
   where o.invoice_requested and (o.invoice_number is not null or o.status in ('paid', 'refund_pending', 'refunded'));

-- ===== Wywołanie `invoice-issue` (pg_net, ADR-0006, ADR-0010) =====

-- Jak `invoke_mail_send()`: Vault `project_url`, `invoice_invoke_secret` (= `INVOICE_INVOKE_SECRET` funkcji).
-- Bez sekretów (lokalnie, CI) — tylko komunikat. Żądanie wychodzi po zatwierdzeniu transakcji.
create function public.invoke_invoice_issue()
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  base_url text;
  secret text;
begin
  select decrypted_secret into base_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'invoice_invoke_secret';
  if base_url is null or secret is null then
    raise notice 'invoice-issue: brak sekretów project_url / invoice_invoke_secret w Vault';
    return null;
  end if;
  return net.http_post(
    url := rtrim(base_url, '/') || '/functions/v1/invoice-issue',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 125000
  );
end;
$$;
revoke execute on function public.invoke_invoice_issue() from public, anon, authenticated;

-- §5: co 10 min (UTC), tylko gdy są zadania do przetworzenia.
select cron.schedule('invoice-issue-retry', '*/10 * * * *',
  $$select public.invoke_invoice_issue() where exists (select 1 from public.invoice_jobs
      where status in ('queued', 'creating', 'issued', 'ksef_pending'))$$);

-- ===== Wyzwalacze =====

-- AC-10…AC-12: zamówienie z żądaniem faktury opłacone (`fulfil_order`, online i na miejscu) albo dane faktury dodane
-- do opłaconego (`set_order_invoice_details`, SPEC-004 AC-14) → zadanie w tej samej transakcji (PK — bez duplikatu).
-- AC-20: zwrot pełny → `cancelled`, częściowy (`refund_amount < amount`) → `needs_review` `partial_refund`;
-- tylko zadania bez faktury w inFakt i poza `creating`.
create function public.orders_after_invoice_job()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  st text;
  partial boolean := new.refund_amount is not null and new.refund_amount < new.amount;
begin
  if new.status = 'paid' and new.invoice_requested and new.payment_method <> 'gift'
     and not exists (select 1 from public.invoice_jobs where order_id = new.id) then
    select case when s.infakt_enabled_at is null then 'manual_todo'
                when new.invoice_data_source = 'manual' then 'awaiting_approval'
                else 'queued' end
      into st from public.invoicing_settings s;
    insert into public.invoice_jobs (order_id, status, next_attempt_at)
      values (new.id, st, case when st = 'queued' then now() end);
    if st = 'queued' then
      perform public.invoke_invoice_issue();
    end if;
  elsif new.status = 'refunded' and old.status is distinct from 'refunded' then
    update public.invoice_jobs
       set status = case when partial then 'needs_review' else 'cancelled' end,
           error_code = case when partial then 'partial_refund' end, error_message = null,
           next_attempt_at = null, locked_until = null
     where order_id = new.id and infakt_invoice_uuid is null
       and status in ('manual_todo', 'awaiting_approval', 'queued', 'failed', 'needs_review')
       and not (partial and status = 'needs_review' and error_code = 'partial_refund');
  end if;
  return null;
end;
$$;
revoke execute on function public.orders_after_invoice_job() from public, anon, authenticated;

create trigger orders_after_invoice_job
  after update of status, invoice_requested on public.orders
  for each row execute function public.orders_after_invoice_job();

-- §5: dane faktury można zmienić tylko w `manual_todo`, `awaiting_approval`, `queued`, `needs_review`, `failed`,
-- bez faktury w inFakt i gdy `invoice-issue` nie trzyma zadania (dzierżawa) → inaczej `invoice_locked`.
create function public.orders_before_invoice_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.invoice_jobs j where j.order_id = new.id
              and (j.status not in ('manual_todo', 'awaiting_approval', 'queued', 'needs_review', 'failed')
                   or j.infakt_invoice_uuid is not null or j.locked_until > now())) then
    raise exception 'invoice_locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.orders_before_invoice_change() from public, anon, authenticated;

create trigger orders_before_invoice_change
  before update of invoice_nip, invoice_company_name, invoice_company_address, invoice_street, invoice_postal_code,
                   invoice_city, invoice_country, invoice_data_source on public.orders
  for each row
  when ((old.invoice_nip, old.invoice_company_name, old.invoice_company_address, old.invoice_street,
         old.invoice_postal_code, old.invoice_city, old.invoice_country, old.invoice_data_source)
        is distinct from
        (new.invoice_nip, new.invoice_company_name, new.invoice_company_address, new.invoice_street,
         new.invoice_postal_code, new.invoice_city, new.invoice_country, new.invoice_data_source))
  execute function public.orders_before_invoice_change();

create function public.invoice_jobs_before_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger invoice_jobs_before_update
  before update on public.invoice_jobs
  for each row execute function public.invoice_jobs_before_update();

-- AC-30: wejście w stan wymagający działania → wpis `invoice_alert` (nowy albo ponownie `pending`) i wysyłka po zatwierdzeniu.
create function public.invoice_jobs_after_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status in ('awaiting_approval', 'needs_review', 'failed', 'ksef_rejected')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    insert into public.email_outbox (kind, order_id) values ('invoice_alert', new.order_id)
      on conflict (kind, order_id) do update
        set status = 'pending', attempts = 0, next_attempt_at = now(), sent_at = null, last_error = null;
    perform public.invoke_mail_send();
  end if;
  return null;
end;
$$;
revoke execute on function public.invoice_jobs_after_status() from public, anon, authenticated;

create trigger invoice_jobs_after_status
  after insert or update of status on public.invoice_jobs
  for each row execute function public.invoice_jobs_after_status();

-- ===== Funkcje `invoice-issue` (klucz secret) =====

-- §5, §7: zadania do przetworzenia (najstarszy termin pierwszy) z danymi faktury i stawką `invoice_vat_rate()`.
-- Najpierw porządki: `creating` bez `infakt_task_ref` po dzierżawie → `needs_review` `create_uncertain` (AC-17);
-- `ksef_pending` 7 dni od wysyłki → `needs_review` `ksef_timeout` (AC-15); `queued` bez części adresu →
-- `needs_review` `address_incomplete` (§5). Pomija zamówienia `refund_pending` (AC-20) i zadania w dzierżawie.
create function public.invoice_jobs_claim(p_limit integer default 10)
returns table (
  order_id uuid, status text, attempts integer, create_started_at timestamptz, infakt_task_ref text,
  infakt_invoice_uuid text, ksef_sent_at timestamptz, order_number text, item_name text, amount integer,
  paid_at timestamptz, payment_method text, on_site_method text, invoice_nip text, invoice_company_name text,
  invoice_street text, invoice_postal_code text, invoice_city text, invoice_country text, vat_rate text
)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  update public.invoice_jobs j
     set status = 'needs_review', error_code = 'create_uncertain', error_message = null,
         next_attempt_at = null, locked_until = null
   where j.status = 'creating' and j.infakt_task_ref is null and coalesce(j.locked_until, '-infinity') <= now();
  update public.invoice_jobs j
     set status = 'needs_review', error_code = 'ksef_timeout', error_message = null,
         next_attempt_at = null, locked_until = null
   where j.status = 'ksef_pending' and j.ksef_sent_at <= now() - interval '7 days'
     and coalesce(j.locked_until, '-infinity') <= now();
  update public.invoice_jobs j
     set status = 'needs_review', error_code = 'address_incomplete', error_message = null,
         next_attempt_at = null, locked_until = null
    from public.orders o
   where o.id = j.order_id and j.status = 'queued' and coalesce(j.locked_until, '-infinity') <= now()
     and num_nonnulls(o.invoice_street, o.invoice_postal_code, o.invoice_city) < 3;

  return query
    with due as (
      select j.order_id from public.invoice_jobs j
        join public.orders o on o.id = j.order_id
       where j.status in ('queued', 'creating', 'issued', 'ksef_pending') and j.next_attempt_at <= now()
         and coalesce(j.locked_until, '-infinity') <= now() and o.status <> 'refund_pending'
       order by j.next_attempt_at, j.created_at
       limit greatest(1, least(coalesce(p_limit, 10), 50))
       for update of j skip locked
    ), claimed as (
      update public.invoice_jobs j set locked_until = now() + public.invoice_claim_lease()
        from due where j.order_id = due.order_id
      returning j.*
    )
    select c.order_id, c.status, c.attempts, c.create_started_at, c.infakt_task_ref, c.infakt_invoice_uuid, c.ksef_sent_at,
           o.order_number, o.item_name, o.amount, o.paid_at, o.payment_method, o.on_site_method, o.invoice_nip,
           o.invoice_company_name, o.invoice_street, o.invoice_postal_code, o.invoice_city, o.invoice_country,
           public.invoice_vat_rate()
      from claimed c
      join public.orders o on o.id = c.order_id
     order by c.next_attempt_at, c.order_id;
end;
$$;
revoke execute on function public.invoice_jobs_claim(integer) from public, anon, authenticated;
grant execute on function public.invoice_jobs_claim(integer) to service_role;

-- Wynik kroku `invoice-issue` (§5, AC-13…AC-17). Kroki i wyniki (stan wymagany → nowy):
--   każdy krok: `released` — zdjęta dzierżawa, bez zmiany stanu i prób; `needs_review` (z `p_error_code`) → `needs_review`;
--     `retry` — błąd przejściowy: próby +1, termin `invoice_retry_delay`, 6. próba → `failed` (krok `create` → `queued`);
--   `create`: `started` (`queued` → `creating`, `create_started_at`), `task_created` (`creating`, zapis `infakt_task_ref`);
--   `poll`: `waiting` (`creating`, za 1 min), `issued` (`creating` → `issued`, uuid i numer faktury w `orders`);
--   `ksef_send`: `ksef_sent` (`issued` → `ksef_pending`);
--   `ksef_status`: `waiting` (co 10 min w 1. godzinie, potem co godzinę), `ksef_accepted` (numer KSeF w `orders`), `ksef_rejected`.
-- Zwraca nowy stan; niedozwolone przejście → `invalid_transition`. `p_error_message` przycinany do 500 znaków.
create function public.invoice_jobs_result(
  p_order_id uuid,
  p_step text,
  p_outcome text,
  p_error_code text default null,
  p_error_message text default null,
  p_task_ref text default null,
  p_invoice_uuid text default null,
  p_invoice_number text default null,
  p_ksef_number text default null
)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  j public.invoice_jobs;
  expected text := case p_step when 'create' then 'queued' when 'poll' then 'creating'
                                when 'ksef_send' then 'issued' when 'ksef_status' then 'ksef_pending' end;
  msg text := left(nullif(trim(p_error_message), ''), 500);
  tries integer;
begin
  select * into j from public.invoice_jobs where order_id = p_order_id for update;
  if not found then
    raise exception 'invoice_job_not_found' using errcode = 'P0002';
  end if;
  if expected is null then
    raise exception 'invalid_step' using errcode = '22023';
  end if;
  -- Krok `create`: po `started` zadanie jest już `creating`.
  if j.status <> expected and not (p_step = 'create' and j.status = 'creating' and p_outcome <> 'started') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  if p_outcome = 'released' then
    update public.invoice_jobs set locked_until = null where order_id = j.order_id;
  elsif p_outcome = 'needs_review' then
    if nullif(trim(p_error_code), '') is null then
      raise exception 'invalid_error_code' using errcode = '22023';
    end if;
    update public.invoice_jobs
       set status = 'needs_review', error_code = left(trim(p_error_code), 50), error_message = msg,
           infakt_task_ref = coalesce(nullif(trim(p_task_ref), ''), infakt_task_ref),
           next_attempt_at = null, locked_until = null
     where order_id = j.order_id;
  elsif p_outcome = 'retry' then
    tries := j.attempts + 1;
    update public.invoice_jobs
       set status = case when tries >= public.invoice_max_attempts() then 'failed'
                         when p_step = 'create' then 'queued' else j.status end,
           create_started_at = case when p_step = 'create' then null else create_started_at end,
           attempts = tries, error_code = left(coalesce(nullif(trim(p_error_code), ''), 'transient'), 50),
           error_message = msg,
           next_attempt_at = case when tries >= public.invoice_max_attempts() then null
                                  else now() + public.invoice_retry_delay(tries) end,
           locked_until = null
     where order_id = j.order_id;
  elsif p_step = 'create' and p_outcome = 'started' then
    update public.invoice_jobs set status = 'creating', create_started_at = now() where order_id = j.order_id;
  elsif p_step = 'create' and p_outcome = 'task_created' and nullif(trim(p_task_ref), '') is not null then
    update public.invoice_jobs set infakt_task_ref = trim(p_task_ref) where order_id = j.order_id;
  elsif p_step = 'poll' and p_outcome = 'waiting' then
    update public.invoice_jobs set next_attempt_at = now() + interval '1 minute', locked_until = null
     where order_id = j.order_id;
  elsif p_step = 'poll' and p_outcome = 'issued'
        and nullif(trim(p_invoice_uuid), '') is not null and nullif(trim(p_invoice_number), '') is not null then
    update public.invoice_jobs
       set status = 'issued', infakt_invoice_uuid = trim(p_invoice_uuid), attempts = 0, error_code = null,
           error_message = null, next_attempt_at = now(), locked_until = null
     where order_id = j.order_id;
    update public.orders
       set invoice_number = left(trim(p_invoice_number), 50), invoice_issued_at = now(), invoice_issued_by = null
     where id = j.order_id;
  elsif p_step = 'ksef_send' and p_outcome = 'ksef_sent' then
    update public.invoice_jobs
       set status = 'ksef_pending', ksef_sent_at = coalesce(ksef_sent_at, now()), attempts = 0, error_code = null,
           error_message = null, next_attempt_at = now() + interval '10 minutes', locked_until = null
     where order_id = j.order_id;
  elsif p_step = 'ksef_status' and p_outcome = 'waiting' then
    update public.invoice_jobs
       set ksef_checked_at = now(), locked_until = null,
           next_attempt_at = now() + case when now() - ksef_sent_at < interval '1 hour' then interval '10 minutes'
                                          else interval '1 hour' end
     where order_id = j.order_id;
  elsif p_step = 'ksef_status' and p_outcome = 'ksef_accepted'
        and public.is_valid_ksef_number(upper(trim(p_ksef_number))) then
    update public.invoice_jobs
       set status = 'ksef_accepted', ksef_checked_at = now(), error_code = null, error_message = null,
           next_attempt_at = null, locked_until = null
     where order_id = j.order_id;
    update public.orders set ksef_number = upper(trim(p_ksef_number)) where id = j.order_id;
  elsif p_step = 'ksef_status' and p_outcome = 'ksef_rejected' then
    update public.invoice_jobs
       set status = 'ksef_rejected', ksef_checked_at = now(), error_code = 'ksef_rejected', error_message = msg,
           next_attempt_at = null, locked_until = null
     where order_id = j.order_id;
  else
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  return (select status from public.invoice_jobs where order_id = j.order_id);
end;
$$;
revoke execute on function public.invoice_jobs_result(uuid, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.invoice_jobs_result(uuid, text, text, text, text, text, text, text, text) to service_role;

-- AC-18: webhook inFakt → odczyt statusu od razu. Bez `invoice_uuid` — wszystkie `ksef_pending`. Zwraca liczbę zadań.
create function public.invoice_job_mark_ksef_due(p_invoice_uuid text default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  n integer;
begin
  update public.invoice_jobs
     set next_attempt_at = now()
   where case when nullif(trim(p_invoice_uuid), '') is null then status = 'ksef_pending'
              else infakt_invoice_uuid = trim(p_invoice_uuid) and status in ('issued', 'ksef_pending') end;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.invoice_job_mark_ksef_due(text) from public, anon, authenticated;
grant execute on function public.invoice_job_mark_ksef_due(text) to service_role;

-- ===== Funkcje admina =====

alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('profile_update', 'role_change', 'account_delete', 'order_refund', 'pass_usage_revert',
                    'range_log_export', 'invoice_issued', 'invoice_unmarked', 'range_officer_review',
                    'pass_grant', 'pass_grant_cancel', 'email_resend', 'event_cancel', 'range_closure',
                    'invoice_approved', 'invoice_retry', 'invoicing_enabled'));

-- Zadanie zamówienia zablokowane do zmiany (tylko admin). Brak → `invoice_job_not_found`.
create function public.invoice_job_for_admin(p_order_id uuid)
returns public.invoice_jobs
language plpgsql volatile security definer set search_path = ''
as $$
declare
  j public.invoice_jobs;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into j from public.invoice_jobs where order_id = p_order_id for update;
  if not found then
    raise exception 'invoice_job_not_found' using errcode = 'P0002';
  end if;
  return j;
end;
$$;
revoke execute on function public.invoice_job_for_admin(uuid) from public, anon, authenticated;

-- AC-29: włączenie inFakt (bez cofania w panelu); zadania już istniejące bez zmian (6A).
create function public.enable_infakt_invoicing()
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  enabled timestamptz;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.invoicing_settings set infakt_enabled_at = now() where id and infakt_enabled_at is null
    returning infakt_enabled_at into enabled;
  if enabled is null then
    raise exception 'invoicing_already_enabled' using errcode = 'P0001';
  end if;
  insert into public.audit_log (actor_id, action, changes)
    values (auth.uid(), 'invoicing_enabled', jsonb_build_object('infakt_enabled_at', jsonb_build_array(null, enabled)));
  return enabled;
end;
$$;
revoke execute on function public.enable_infakt_invoicing() from public, anon;
grant execute on function public.enable_infakt_invoicing() to authenticated;

-- AC-23: „Zatwierdź i wystaw” — `awaiting_approval` → `queued`, wywołanie `invoice-issue`.
create function public.approve_invoice(p_order_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  j public.invoice_jobs := public.invoice_job_for_admin(p_order_id);
begin
  if j.status <> 'awaiting_approval' then
    raise exception 'invoice_invalid_state' using errcode = 'P0001';
  end if;
  update public.invoice_jobs set status = 'queued', next_attempt_at = now() where order_id = j.order_id;
  insert into public.audit_log (actor_id, target_user_id, action, changes)
    select auth.uid(), o.user_id, 'invoice_approved',
           jsonb_build_object('order_id', o.id, 'order_number', o.order_number,
                              'status', jsonb_build_array(j.status, 'queued'))
      from public.orders o where o.id = j.order_id;
  perform public.invoke_invoice_issue();
end;
$$;
revoke execute on function public.approve_invoice(uuid) from public, anon;
grant execute on function public.approve_invoice(uuid) to authenticated;

-- AC-24: „Ponów” (`failed`, `needs_review`) — powrót do kroku, na którym zadanie stanęło; AC-25: „Wyślij ponownie do KSeF”
-- (`ksef_rejected` → `issued`). Ponowne tworzenie faktury po `create_started_at` wymaga `p_confirmed_absent`
-- (poza `infakt_rejected` / `infakt_auth`) → inaczej `invoice_retry_unconfirmed`. `partial_refund` — tylko ręcznie.
-- Licznik prób = 0, wywołanie `invoice-issue`, `audit_log` `invoice_retry`. Zwraca nowy stan.
create function public.retry_invoice(p_order_id uuid, p_confirmed_absent boolean default false)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  j public.invoice_jobs := public.invoice_job_for_admin(p_order_id);
  confirmed boolean := coalesce(p_confirmed_absent, false);
  st text;
begin
  if j.status = 'ksef_rejected' then
    st := 'issued';
  elsif j.status not in ('failed', 'needs_review') or j.error_code is not distinct from 'partial_refund' then
    raise exception 'invoice_invalid_state' using errcode = 'P0001';
  elsif j.infakt_invoice_uuid is not null then
    st := case when j.ksef_sent_at is null then 'issued' else 'ksef_pending' end;
  elsif j.error_code in ('infakt_rejected', 'infakt_auth') or j.create_started_at is null or confirmed then
    st := 'queued';
  elsif j.infakt_task_ref is not null then
    st := 'creating';
  else
    raise exception 'invoice_retry_unconfirmed' using errcode = 'P0001',
      hint = 'Sprawdź w inFakt, czy faktura nie powstała.';
  end if;

  update public.invoice_jobs
     set status = st, attempts = 0, error_code = null, error_message = null, next_attempt_at = now(), locked_until = null,
         infakt_task_ref = case when st = 'queued' then null else infakt_task_ref end,
         create_started_at = case when st = 'queued' then null else create_started_at end,
         ksef_sent_at = case when j.status = 'ksef_rejected' then null else ksef_sent_at end
   where order_id = j.order_id;
  insert into public.audit_log (actor_id, target_user_id, action, changes)
    select auth.uid(), o.user_id, 'invoice_retry',
           jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'status', jsonb_build_array(j.status, st),
                              'error_code', j.error_code, 'confirmed_absent', confirmed)
      from public.orders o where o.id = j.order_id;
  perform public.invoke_invoice_issue();
  return st;
end;
$$;
revoke execute on function public.retry_invoice(uuid, boolean) from public, anon;
grant execute on function public.retry_invoice(uuid, boolean) to authenticated;

-- AC-26: „Oznacz jako wystawioną” — `manual_todo` (jak SPEC-004 AC-12, zamówienie opłacone) albo tryb awaryjny
-- (`awaiting_approval`, `needs_review`, `failed`, `ksef_rejected`) z „Notatką” 3–300 znaków. → `issued_manually`;
-- `audit_log` `invoice_issued` (tryb awaryjny: `mode: emergency` i notatka). Zastępuje wersję z 20261119010000_invoices.sql.
drop function public.mark_invoice_issued(uuid, text, text);
create function public.mark_invoice_issued(
  p_order_id uuid,
  p_invoice_number text,
  p_ksef_number text default null,
  p_note text default null
)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.orders;
  j public.invoice_jobs;
  num text := trim(p_invoice_number);
  ksef text := nullif(upper(trim(p_ksef_number)), '');
  note text := nullif(trim(p_note), '');
  emergency boolean;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if not o.invoice_requested then
    raise exception 'invoice_not_requested' using errcode = 'P0001';
  end if;
  -- Bez zadania: zamówienie nieopłacone (zadanie powstaje przy opłaceniu).
  select * into j from public.invoice_jobs where order_id = o.id for update;
  if not found then
    raise exception 'order_not_paid' using errcode = 'P0001';
  end if;
  if j.status = 'issued_manually' then
    raise exception 'invoice_already_issued' using errcode = 'P0001';
  end if;
  if j.status not in ('manual_todo', 'awaiting_approval', 'needs_review', 'failed', 'ksef_rejected') then
    raise exception 'invoice_invalid_state' using errcode = 'P0001';
  end if;
  emergency := j.status <> 'manual_todo';
  if not emergency and o.status <> 'paid' then
    raise exception 'order_not_paid' using errcode = 'P0001';
  end if;
  if num is null or length(num) not between 1 and 50 then
    raise exception 'invalid_invoice_number' using errcode = '22023';
  end if;
  if ksef is not null and not public.is_valid_ksef_number(ksef) then
    raise exception 'invalid_ksef_number' using errcode = '22023';
  end if;
  if emergency and (note is null or length(note) not between 3 and 300) then
    raise exception 'invalid_note' using errcode = '22023';
  end if;
  update public.orders
    set invoice_number = num, ksef_number = ksef, invoice_issued_at = now(), invoice_issued_by = auth.uid()
    where id = o.id;
  update public.invoice_jobs
     set status = 'issued_manually', status_before_manual = j.status,
         manual_note = case when emergency then note end, next_attempt_at = null, locked_until = null
   where order_id = j.order_id;
  insert into public.audit_log (actor_id, target_user_id, action, changes)
    values (auth.uid(), o.user_id, 'invoice_issued',
            jsonb_build_object('order_id', o.id, 'invoice_number', jsonb_build_array(o.invoice_number, num),
                               'ksef_number', jsonb_build_array(o.ksef_number, ksef))
            || case when emergency then jsonb_build_object('mode', 'emergency', 'note', note, 'status', j.status)
                    else '{}'::jsonb end);
end;
$$;
revoke execute on function public.mark_invoice_issued(uuid, text, text, text) from public, anon;
grant execute on function public.mark_invoice_issued(uuid, text, text, text) to authenticated;

-- AC-27: „Cofnij oznaczenie” — `issued_manually` → stan sprzed oznaczenia (zadania z migracji → `manual_todo`);
-- numer i KSeF czyszczone; `audit_log` `invoice_unmarked`. Zastępuje wersję z 20261119010000_invoices.sql.
create or replace function public.unmark_invoice(p_order_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.orders;
  j public.invoice_jobs;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  j := public.invoice_job_for_admin(p_order_id);
  if j.status <> 'issued_manually' then
    raise exception 'invoice_not_issued' using errcode = 'P0001';
  end if;
  update public.orders
    set invoice_number = null, ksef_number = null, invoice_issued_at = null, invoice_issued_by = null
    where id = o.id;
  update public.invoice_jobs
     set status = coalesce(j.status_before_manual, 'manual_todo'), status_before_manual = null, manual_note = null
   where order_id = j.order_id;
  insert into public.audit_log (actor_id, target_user_id, action, changes)
    values (auth.uid(), o.user_id, 'invoice_unmarked',
            jsonb_build_object('order_id', o.id, 'invoice_number', jsonb_build_array(o.invoice_number, null),
                               'ksef_number', jsonb_build_array(o.ksef_number, null)));
end;
$$;

-- AC-21, AC-22, AC-28: zakładki `action` (od najstarszej płatności), `in_progress` (jw.), `done` (od najnowszej zmiany);
-- `todo` / `issued` — dotychczasowe zakładki SPEC-004 (panel do czasu #199). Wynik + adres w częściach, stan zadania,
-- próby, błąd, uuid inFakt, notatka, stawka `invoice_vat_rate()`. Treść jak w 20261119040000_order_number.sql.
drop function public.admin_list_invoices(text, date, date);
create function public.admin_list_invoices(p_tab text, p_from date default null, p_to date default null)
returns table (
  id uuid, order_number text, paid_at timestamptz, item_name text, amount integer, payment_method text,
  on_site_method text, status text,
  invoice_nip text, invoice_company_name text, invoice_company_address text, invoice_data_source text,
  invoice_number text, ksef_number text, invoice_issued_at timestamptz, issued_by_name text,
  invoice_street text, invoice_postal_code text, invoice_city text, invoice_status text, invoice_updated_at timestamptz,
  attempts integer, error_code text, error_message text, create_started_at timestamptz, infakt_task_ref text,
  infakt_invoice_uuid text, manual_note text, vat_rate text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  tab_states text[] := case p_tab
    when 'action' then array['awaiting_approval', 'needs_review', 'failed', 'ksef_rejected', 'manual_todo']
    when 'in_progress' then array['queued', 'creating', 'issued', 'ksef_pending']
    when 'done' then array['ksef_accepted', 'issued_manually', 'cancelled'] end;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_tab is null or p_tab not in ('action', 'in_progress', 'done', 'todo', 'issued') then
    raise exception 'invalid_tab' using errcode = '22023';
  end if;
  return query
    select o.id, o.order_number, o.paid_at, o.item_name, o.amount, o.payment_method, o.on_site_method, o.status,
           o.invoice_nip, o.invoice_company_name, o.invoice_company_address, o.invoice_data_source,
           o.invoice_number, o.ksef_number, o.invoice_issued_at, coalesce(nullif(pr.full_name, ''), u.email::text),
           o.invoice_street, o.invoice_postal_code, o.invoice_city, j.status, j.updated_at, j.attempts, j.error_code,
           j.error_message, j.create_started_at, j.infakt_task_ref, j.infakt_invoice_uuid, j.manual_note,
           public.invoice_vat_rate()
    from public.orders o
    left join public.invoice_jobs j on j.order_id = o.id
    left join public.profiles pr on pr.id = o.invoice_issued_by
    left join auth.users u on u.id = o.invoice_issued_by
    where o.invoice_requested
      and case p_tab when 'todo' then o.invoice_number is null and o.status = 'paid'
                     when 'issued' then o.invoice_number is not null
                     else j.status = any (tab_states) end
      and (p_from is null or o.paid_at >= (p_from::timestamp at time zone 'Europe/Warsaw'))
      and (p_to is null or o.paid_at < ((p_to + 1)::timestamp at time zone 'Europe/Warsaw'))
    order by case when p_tab in ('todo', 'action', 'in_progress') then o.paid_at end asc,
             case when p_tab = 'issued' then o.invoice_issued_at end desc,
             case when p_tab = 'done' then j.updated_at end desc,
             o.id;
end;
$$;
revoke execute on function public.admin_list_invoices(text, date, date) from public, anon;
grant execute on function public.admin_list_invoices(text, date, date) to authenticated;

-- ===== E-mail `invoice_alert` (AC-30) =====

alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check
  check (kind in ('order_paid', 'event_cancelled', 'withdrawal_received', 'withdrawal_admin', 'invoice_alert'));

-- Wynik + `invoice_status`, `invoice_error_code`, `admin_emails` (adresy kont z rolą admin — tylko `invoice_alert`).
-- `invoice_alert` nie jest pomijany po usunięciu konta klienta; zadanie, które przed wysyłką przestało wymagać działania
-- → `skipped`. Treść jak w 20261130100000_withdrawal_requests.sql.
drop function public.mail_outbox_claim(integer);
create function public.mail_outbox_claim(p_limit integer default 20)
returns table (
  id uuid, kind text, attempts integer, order_id uuid, order_number text, item_name text, amount integer,
  paid_at timestamptz, terms_version date, early_performance_consent_at timestamptz, pass_kind text, expires_on date,
  event_starts_on date, event_ends_on date, email text,
  payment_method text, refund_amount integer, event_name text, cancel_reason text,
  withdrawal_on date, withdrawal_submitted_at timestamptz, withdrawal_comment text,
  invoice_status text, invoice_error_code text, admin_emails text[]
)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.email_outbox e set status = 'skipped', next_attempt_at = null
    from public.orders o
   where o.id = e.order_id and e.status = 'pending' and o.user_id is null
     and e.kind not in ('withdrawal_admin', 'invoice_alert');
  update public.email_outbox e set status = 'skipped', next_attempt_at = null
   where e.status = 'pending' and e.kind = 'invoice_alert'
     and not exists (select 1 from public.invoice_jobs j where j.order_id = e.order_id
                      and j.status in ('awaiting_approval', 'needs_review', 'failed', 'ksef_rejected'));

  return query
    with due as (
      select e.id from public.email_outbox e
       where e.status = 'pending' and e.next_attempt_at <= now()
       order by e.next_attempt_at, e.created_at
       limit greatest(1, least(coalesce(p_limit, 20), 100))
       for update skip locked
    ), claimed as (
      update public.email_outbox e set next_attempt_at = now() + public.mail_claim_lease()
        from due where e.id = due.id
      returning e.id, e.kind, e.attempts, e.order_id, e.next_attempt_at
    )
    select c.id, c.kind, c.attempts, o.id, o.order_number, o.item_name, o.amount, o.paid_at, o.terms_version,
           o.early_performance_consent_at, p.kind, p.expires_on, ev.starts_on, coalesce(ev.ends_on, ev.starts_on),
           case when c.kind not in ('withdrawal_admin', 'invoice_alert') then u.email::text end, o.payment_method,
           o.refund_amount, ev.name, ev.cancel_reason, o.withdrawal_on, r.submitted_at,
           case when c.kind = 'withdrawal_received' then r.comment end,
           case when c.kind = 'invoice_alert' then j.status end,
           case when c.kind = 'invoice_alert' then j.error_code end,
           case when c.kind = 'invoice_alert' then array(
             select a.email::text from public.profiles ap join auth.users a on a.id = ap.id
              where ap.role = 'admin' and a.email is not null order by a.email) end
      from claimed c
      join public.orders o on o.id = c.order_id
      left join auth.users u on u.id = o.user_id
      left join public.user_passes p on p.order_id = o.id
      left join public.calendar_events ev on ev.id = o.calendar_event_id
      left join public.withdrawal_requests r on r.order_id = o.id
      left join public.invoice_jobs j on j.order_id = o.id
     order by c.next_attempt_at, c.id;
end;
$$;
revoke execute on function public.mail_outbox_claim(integer) from public, anon, authenticated;
grant execute on function public.mail_outbox_claim(integer) to service_role;
