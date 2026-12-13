-- SPEC-018 US-5 (#262, AC-25, AC-26, AC-29), ADR-0013: odwołanie zawodów — jak odwołanie wydarzenia (SPEC-012 US-5).
-- Kolumny odwołania w `competitions`; `cancel_competition`; blokada edycji odwołanych (`competitions_cancel_guard`);
-- odrzucanie zakupu (`competition_cancelled`); wejściówki odwołanych zawodów nieważne i zawsze `cancelled`; odwołane zawody
-- nie blokują karnetów; wspólna kolejka zwrotów Tpay (`event_refund_claim`); lista zwrotów `admin_competition_refunds`;
-- powód odwołania w `mail_outbox_claim`. Edge Function `event-cancel`, e-mail i UI — #263.

-- ===== Kolumny (§5) =====

alter table public.competitions
  add column cancelled_at timestamptz,
  add column cancel_reason text check (char_length(trim(cancel_reason)) between 3 and 200),
  add column cancelled_by uuid references public.profiles (id) on delete set null,
  add constraint competitions_cancel_reason check ((cancelled_at is null) = (cancel_reason is null));

comment on column public.competitions.cancelled_at is 'SPEC-018 US-5: odwołanie zawodów (nieodwracalne)';
comment on column public.competitions.cancel_reason is 'SPEC-018 AC-24: powód odwołania, publiczny (3–200 znaków)';
comment on column public.competitions.cancelled_by is 'SPEC-018 §5: kto odwołał — niepubliczne (jak created_by)';

-- §5 RLS: `cancelled_by` bez odczytu publicznego (uprawnienia kolumnowe jak `created_by`).
grant select (cancelled_at, cancel_reason) on public.competitions to anon, authenticated;

alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('profile_update', 'role_change', 'account_delete', 'order_refund', 'pass_usage_revert',
                    'range_log_export', 'invoice_issued', 'invoice_unmarked', 'range_officer_review',
                    'pass_grant', 'pass_grant_cancel', 'email_resend', 'event_cancel', 'range_closure',
                    'invoice_approved', 'invoice_retry', 'invoicing_enabled', 'competition_unpublish',
                    'competition_cancel'));

-- ===== Cel wejściówki (ADR-0013) =====

-- Jak w 20261214100000_competition_ticket_purchase.sql + odwołanie zawodów. Przez tę funkcję odwołanie zawodów
-- uwzględniają `pass_valid_on` (a więc `passes_valid_on`, `passes_for_range_entry`, `self_entry_passes`) i `fulfil_order`.
create or replace function public.ticket_target(p_event_id uuid, p_competition_id uuid)
returns table (entry_kind text, name text, starts_on date, ends_on date, cancelled boolean)
language sql stable security definer set search_path = ''
as $$
  select 'event', e.name, e.starts_on, coalesce(e.ends_on, e.starts_on), e.cancelled_at is not null
    from public.calendar_events e where e.id = p_event_id
  union all
  select 'competition', c.name, c.starts_on, coalesce(c.ends_on, c.starts_on), c.cancelled_at is not null
    from public.competitions c where c.id = p_competition_id;
$$;

-- Wejściówka (zamówienie lub uprawnienie) celu odwołanego — wydarzenia albo zawodów.
create function public.ticket_target_cancelled(p_event_id uuid, p_competition_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select bool_or(t.cancelled) from public.ticket_target(p_event_id, p_competition_id) t), false);
$$;
revoke execute on function public.ticket_target_cancelled(uuid, uuid) from public, anon, authenticated;

-- ===== Blokada edycji odwołanych (AC-27, §5) =====

-- `cancelled_at` / `cancelled_by` ustawia wyłącznie `cancel_competition` (flaga transakcji `app.competition_cancel`).
-- Odwołanych zawodów nie da się usunąć; zmienić można tylko opis i powód odwołania (cofnięcie publikacji też zablokowane).
-- Wyzerowanie `cancelled_by` / `duty_range_officer_id` przez `on delete set null` (usunięcie konta) jest dozwolone.
create function public.competitions_cancel_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  ignored text[] := array['description', 'cancel_reason', 'updated_at'];
begin
  if tg_op = 'DELETE' then
    if old.cancelled_at is not null then
      raise exception 'competition_cancelled' using errcode = 'P0001', hint = 'Zawody zostały odwołane.';
    end if;
    return old;
  end if;
  if (new.cancelled_at is distinct from old.cancelled_at
      or (new.cancelled_by is distinct from old.cancelled_by and new.cancelled_by is not null))
     and coalesce(current_setting('app.competition_cancel', true), '') <> 'on' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if new.cancelled_by is null then
    ignored := ignored || 'cancelled_by'::text;
  end if;
  if new.duty_range_officer_id is null then
    ignored := ignored || 'duty_range_officer_id'::text;
  end if;
  if old.cancelled_at is not null and to_jsonb(new) - ignored is distinct from to_jsonb(old) - ignored then
    raise exception 'competition_cancelled' using errcode = 'P0001', hint = 'Zawody zostały odwołane.';
  end if;
  return new;
end;
$$;
revoke execute on function public.competitions_cancel_guard() from public, anon, authenticated;
create trigger competitions_cancel_guard before update or delete on public.competitions
  for each row execute function public.competitions_cancel_guard();

-- ===== Sprzedaż i ważność (AC-26, AC-29) =====

-- AC-26: `create_tpay_order`, `create_on_site_order` i `grant_pass` tworzą zamówienie przez `insert` — wejściówka
-- odwołanego wydarzenia (`event_cancelled`) albo zawodów (`competition_cancelled`) jest odrzucana. Wpłata za istniejące
-- zamówienie (AC-29) to `update` — przechodzi. Jak w 20261127100000_event_cancel.sql + zawody.
create or replace function public.orders_reject_cancelled_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  kind text;
begin
  if new.product_id is not null then
    return new;
  end if;
  select t.entry_kind into kind from public.ticket_target(new.calendar_event_id, new.competition_id) t where t.cancelled;
  if kind = 'competition' then
    raise exception 'competition_cancelled' using errcode = 'P0001', hint = 'Zawody zostały odwołane.';
  elsif kind = 'event' then
    raise exception 'event_cancelled' using errcode = 'P0001', hint = 'Wydarzenie zostało odwołane.';
  end if;
  return new;
end;
$$;

-- AC-26, AC-29: wejściówka odwołanego wydarzenia albo zawodów jest zawsze `cancelled` — także nowa (wpłata po
-- odwołaniu, `fulfil_order`) i po nieudanym zwrocie (`revert_order_refund` nie przywraca `active`).
create or replace function public.user_passes_cancelled_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.kind = 'event_ticket' and new.status <> 'cancelled'
     and public.ticket_target_cancelled(new.calendar_event_id, new.competition_id) then
    new.status := 'cancelled';
  end if;
  return new;
end;
$$;

-- AC-29: wpłata za wejściówkę odwołanego celu nie dostaje potwierdzenia zakupu. Jak w 20261127100000_event_cancel.sql + zawody.
create or replace function public.orders_after_paid_email()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'paid' and old.status in ('pending', 'cancelled')
     and new.payment_method = 'tpay' and new.terms_version is not null
     and not public.ticket_target_cancelled(new.calendar_event_id, new.competition_id) then
    insert into public.email_outbox (kind, order_id) values ('order_paid', new.id)
      on conflict (kind, order_id) do nothing;
  end if;
  return null;
end;
$$;

-- §5: odwołane zawody — bez liczby wolnych miejsc (`null`). Jak w 20261213100000_competition_tickets.sql.
create or replace function public.competition_seats_left(p_competition_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select greatest(c.capacity - (
    select count(*)::integer from public.orders o
    where o.competition_id = c.id
      and (o.status = 'paid' or (o.status = 'pending' and o.created_at > now() - public.ticket_reservation()))
  ), 0)
  from public.competitions c
  where c.id = p_competition_id and c.status = 'published' and c.capacity is not null and c.cancelled_at is null;
$$;

-- ===== Blokada karnetów (AC-26) =====

-- Jak w 20261127100000_event_cancel.sql + odwołane zawody nie blokują karnetów.
create or replace function public.range_blocked_on(p_date date)
returns table (kind text, id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  select 'competition', c.id, c.name from public.competitions c
    where c.status = 'published' and c.blocks_passes and c.cancelled_at is null
      and p_date between c.starts_on and coalesce(c.ends_on, c.starts_on)
  union all
  select 'event', e.id, e.name from public.calendar_events e
    where e.status = 'published' and e.blocks_passes and e.cancelled_at is null
      and p_date between e.starts_on and coalesce(e.ends_on, e.starts_on)
  order by 3, 2;
$$;

-- Jak w 20261129100000_opening_hours.sql + odwołane zawody nie blokują karnetów.
create or replace function public.range_blocked_between(p_from date, p_to date)
returns table (kind text, id uuid, name text, starts_on date, ends_on date)
language sql stable security definer set search_path = ''
as $$
  select * from (
    select 'competition', c.id, c.name, c.starts_on, coalesce(c.ends_on, c.starts_on) from public.competitions c
      where c.status = 'published' and c.blocks_passes and c.cancelled_at is null
    union all
    select 'event', e.id, e.name, e.starts_on, coalesce(e.ends_on, e.starts_on) from public.calendar_events e
      where e.status = 'published' and e.blocks_passes and e.cancelled_at is null
  ) b (kind, id, name, starts_on, ends_on)
  where p_to - p_from between 0 and 366 and b.starts_on <= p_to and b.ends_on >= p_from
  order by b.starts_on, b.name;
$$;

-- ===== cancel_competition (AC-25) =====

-- Tylko admin. Opublikowane, nieodwołane zawody, których ostatni dzień nie minął (Europe/Warsaw); powód 3–200 znaków.
-- W jednej transakcji, jak `cancel_calendar_event` (SPEC-012 AC-24) dla zamówień `competition_id`: oznaczenie;
-- `pending` → `cancelled`; `paid` Tpay → `refund_pending` (pełna kwota, zwrot zleca `event-cancel`); `paid` na miejscu →
-- `refunded` z adnotacją; `paid` prezent → `cancelled`; wszystkie wejściówki → `cancelled`; `email_outbox`
-- `event_cancelled` dla opłaconych zamówień z kontem; `audit_log` `competition_cancel` i `order_refund`
-- (`reason: competition_cancel`). `site-rebuild` wywołuje Edge Function `event-cancel` po zatwierdzeniu (#263).
create function public.cancel_competition(p_competition_id uuid, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c public.competitions;
  v_reason text := trim(p_reason);
  o public.orders;
  online integer := 0;
  on_site integer := 0;
  gifts integer := 0;
  unpaid integer := 0;
  emails integer := 0;
  refund_total integer := 0;
  summary jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) not between 3 and 200 then
    raise exception 'invalid_cancel_reason' using errcode = '22023';
  end if;
  select * into c from public.competitions where id = p_competition_id for update;
  if not found then
    raise exception 'competition_not_found' using errcode = 'P0002';
  end if;
  if c.cancelled_at is not null then
    raise exception 'competition_already_cancelled' using errcode = 'P0001';
  end if;
  if c.status <> 'published' then
    raise exception 'competition_not_published' using errcode = 'P0001';
  end if;
  if public.range_today() > coalesce(c.ends_on, c.starts_on) then
    raise exception 'competition_ended' using errcode = 'P0001';
  end if;

  perform set_config('app.competition_cancel', 'on', true);
  update public.competitions
     set cancelled_at = now(), cancel_reason = v_reason, cancelled_by = auth.uid()
   where id = c.id;
  perform set_config('app.competition_cancel', '', true);

  for o in select * from public.orders where competition_id = c.id and status in ('pending', 'paid')
           order by created_at for update loop
    if o.status = 'pending' then
      update public.orders set status = 'cancelled' where id = o.id;
      unpaid := unpaid + 1;
      continue;
    end if;
    if o.payment_method = 'tpay' then
      update public.orders
         set status = 'refund_pending', refund_amount = o.amount, refund_requested_at = null, refund_note = null
       where id = o.id;
      online := online + 1;
    elsif o.payment_method = 'on_site' then
      update public.orders
         set status = 'refunded', refunded_at = now(), refund_amount = o.amount,
             refund_note = 'Zwrot gotówki / na terminal — odwołanie zawodów'
       where id = o.id;
      on_site := on_site + 1;
    else
      update public.orders set status = 'cancelled' where id = o.id;
      gifts := gifts + 1;
    end if;
    if o.payment_method in ('tpay', 'on_site') then
      refund_total := refund_total + o.amount;
      insert into public.audit_log (actor_id, target_user_id, action, changes)
        values (auth.uid(), o.user_id, 'order_refund',
                jsonb_build_object('order_id', o.id, 'reason', 'competition_cancel', 'amount', o.amount,
                                   'refund_amount', o.amount,
                                   'status', jsonb_build_array('paid',
                                     case o.payment_method when 'tpay' then 'refund_pending' else 'refunded' end)));
    end if;
    if o.user_id is not null then
      insert into public.email_outbox (kind, order_id) values ('event_cancelled', o.id)
        on conflict (kind, order_id) do nothing;
      emails := emails + 1;
    end if;
  end loop;
  update public.user_passes set status = 'cancelled' where competition_id = c.id and status <> 'cancelled';

  summary := jsonb_build_object('competition_id', c.id, 'online', online, 'on_site', on_site, 'gifts', gifts,
                                'unpaid', unpaid, 'emails', emails, 'refund_total', refund_total);
  insert into public.audit_log (actor_id, target_user_id, action, changes)
    values (auth.uid(), null, 'competition_cancel', summary || jsonb_build_object('name', c.name, 'reason', v_reason));
  if emails > 0 then
    perform public.invoke_mail_send();
  end if;
  return summary;
end;
$$;
revoke execute on function public.cancel_competition(uuid, text) from public, anon;
grant execute on function public.cancel_competition(uuid, text) to authenticated;

-- ===== Zwroty Tpay po odwołaniu — wspólna kolejka (AC-25, §8) =====

-- Jak w 20261127100000_event_cancel.sql, dla zamówień odwołanych wydarzeń i zawodów.
create or replace function public.event_refund_claim()
returns table (id uuid, tpay_transaction_id text, amount integer)
language sql volatile security definer set search_path = ''
as $$
  with next as (
    select o.id from public.orders o
     where o.status = 'refund_pending' and o.payment_method = 'tpay' and o.refund_requested_at is null
       and public.ticket_target_cancelled(o.calendar_event_id, o.competition_id)
     order by o.created_at, o.id
     limit 1
     for update of o skip locked
  )
  update public.orders o set refund_requested_at = now()
    from next where o.id = next.id
  returning o.id, o.tpay_transaction_id, o.amount;
$$;

create or replace function public.invoke_event_refunds()
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  base_url text;
  secret text;
begin
  if not exists (select 1 from public.orders o
                  where o.status = 'refund_pending' and o.payment_method = 'tpay' and o.refund_requested_at is null
                    and public.ticket_target_cancelled(o.calendar_event_id, o.competition_id)) then
    return null;
  end if;
  select decrypted_secret into base_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'mail_invoke_secret';
  if base_url is null or secret is null then
    raise notice 'event-cancel: brak sekretów project_url / mail_invoke_secret w Vault';
    return null;
  end if;
  return net.http_post(
    url := rtrim(base_url, '/') || '/functions/v1/event-cancel',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

-- ===== cancel_order — „Ponów zwrot” (AC-29) =====

-- Jak w 20261127100000_event_cancel.sql; wejściówka odwołanych zawodów — pełny zwrot bez sprawdzania zużycia,
-- `audit_log` z `reason: competition_cancel`.
create or replace function public.cancel_order(p_order_id uuid, p_refund_note text default null)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.orders;
  pass_id uuid;
  note text := nullif(trim(p_refund_note), '');
  target_cancelled boolean;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if o.payment_method = 'gift' then
    raise exception 'order_is_gift' using errcode = 'P0001';
  end if;
  if o.status <> 'paid' then
    raise exception 'order_not_paid' using errcode = 'P0001';
  end if;
  target_cancelled := o.product_id is null and public.ticket_target_cancelled(o.calendar_event_id, o.competition_id);
  if o.product_id is not null and public.range_today() > public.withdrawal_last_day(o.paid_at)
     and coalesce(length(note), 0) not between 3 and 300 then
    raise exception 'refund_note_required' using errcode = 'P0001',
      hint = 'Minęło 14 dni od zakupu. Regulamin nie przewiduje zwrotu — zwróć tylko w uzasadnionym przypadku (np. reklamacja).';
  end if;
  select p.id into pass_id from public.user_passes p where p.order_id = o.id for update;
  if pass_id is not null and not target_cancelled and public.pass_has_usage(pass_id) then
    raise exception 'pass_used' using errcode = 'P0001', hint = 'Karnet był używany — zwrot poza systemem.';
  end if;
  update public.user_passes set status = 'cancelled' where id = pass_id;
  if o.payment_method = 'on_site' then
    update public.orders
      set status = 'refunded', refunded_at = now(), refund_amount = o.amount,
          refund_note = coalesce(note, 'Zwrot gotówki / na terminal')
      where id = o.id returning * into o;
  else
    update public.orders
      set status = 'refund_pending', refund_amount = o.amount, refund_requested_at = now(), refund_note = note
      where id = o.id returning * into o;
  end if;
  insert into public.audit_log (actor_id, target_user_id, action, changes)
    values (auth.uid(), o.user_id, 'order_refund',
            jsonb_build_object('order_id', o.id, 'amount', o.amount, 'refund_amount', o.amount,
                               'status', jsonb_build_array('paid', o.status))
            || case when target_cancelled then
                 jsonb_build_object('reason', case when o.competition_id is not null then 'competition_cancel'
                                                   else 'event_cancel' end, 'retry', true)
               else '{}'::jsonb end);
  return o.status;
end;
$$;

-- ===== admin_competition_refunds (AC-27, AC-29) =====

-- Lista „Zwroty po odwołaniu” — jak `admin_event_refunds` (20261127100000_event_cancel.sql), dla odwołanych zawodów.
create function public.admin_competition_refunds(p_competition_id uuid)
returns table (
  order_id uuid, order_number text, person_name text, has_account boolean, payment_method text,
  amount integer, refund_amount integer, status text, refund_requested_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select o.id, o.order_number, coalesce(nullif(trim(pr.full_name), ''), u.email::text), o.user_id is not null,
           o.payment_method, o.amount, o.refund_amount, o.status, o.refund_requested_at
      from public.orders o
      join public.competitions c on c.id = o.competition_id and c.cancelled_at is not null
      left join public.profiles pr on pr.id = o.user_id
      left join auth.users u on u.id = o.user_id
     where c.id = p_competition_id and o.payment_method in ('tpay', 'on_site')
       and (o.status in ('paid', 'refund_pending') or (o.status = 'refunded' and o.refunded_at >= c.cancelled_at))
     order by o.created_at, o.id;
end;
$$;
revoke execute on function public.admin_competition_refunds(uuid) from public, anon;
grant execute on function public.admin_competition_refunds(uuid) to authenticated;

-- ===== mail_outbox_claim — powód odwołania zawodów (AC-28) =====

-- `cancel_reason` z wydarzenia albo zawodów (`entry_kind` rozróżnia cel). Reszta jak w
-- 20261214100000_competition_ticket_purchase.sql.
create or replace function public.mail_outbox_claim(p_limit integer default 20)
returns table (
  id uuid, kind text, attempts integer, order_id uuid, order_number text, item_name text, amount integer,
  paid_at timestamptz, terms_version date, early_performance_consent_at timestamptz, pass_kind text, expires_on date,
  event_starts_on date, event_ends_on date, email text,
  payment_method text, refund_amount integer, event_name text, cancel_reason text,
  withdrawal_on date, withdrawal_submitted_at timestamptz, withdrawal_comment text,
  invoice_status text, invoice_error_code text, admin_emails text[], entry_kind text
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
           o.early_performance_consent_at, p.kind, p.expires_on, tt.starts_on, tt.ends_on,
           case when c.kind not in ('withdrawal_admin', 'invoice_alert') then u.email::text end, o.payment_method,
           o.refund_amount, tt.name, coalesce(ev.cancel_reason, cp.cancel_reason), o.withdrawal_on, r.submitted_at,
           case when c.kind = 'withdrawal_received' then r.comment end,
           case when c.kind = 'invoice_alert' then j.status end,
           case when c.kind = 'invoice_alert' then j.error_code end,
           case when c.kind = 'invoice_alert' then array(
             select a.email::text from public.profiles ap join auth.users a on a.id = ap.id
              where ap.role = 'admin' and a.email is not null order by a.email) end,
           tt.entry_kind
      from claimed c
      join public.orders o on o.id = c.order_id
      left join auth.users u on u.id = o.user_id
      left join public.user_passes p on p.order_id = o.id
      left join public.calendar_events ev on ev.id = o.calendar_event_id
      left join public.competitions cp on cp.id = o.competition_id
      left join lateral public.ticket_target(o.calendar_event_id, o.competition_id) tt on true
      left join public.withdrawal_requests r on r.order_id = o.id
      left join public.invoice_jobs j on j.order_id = o.id
     order by c.next_attempt_at, c.id;
end;
$$;
