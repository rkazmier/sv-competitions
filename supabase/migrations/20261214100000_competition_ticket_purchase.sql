-- SPEC-018 (#259, AC-12…AC-20), ADR-0013: zakup online wejściówki na zawody i jej ważność.
-- Wspólna funkcja „daty i stan celu wejściówki”; `create_tpay_order` z `p_competition_id`; `fulfil_order` tworzy
-- uprawnienie z `competition_id`; `pass_valid_on` (a przez nią `passes_valid_on`, `passes_for_range_entry`,
-- `self_entry_passes`) liczy ważność z dat zawodów; `mail_outbox_claim` zwraca daty i rodzaj celu (`entry_kind`).
-- Sprzedaż na miejscu i prezent — #261; odwołanie zawodów (`competitions.cancelled_at`) — #262.

-- ===== Cel wejściówki (ADR-0013) =====

-- Jeden wiersz dla wydarzenia albo zawodów: rodzaj, nazwa, pierwszy i ostatni dzień, odwołanie.
-- Zawody nie mają jeszcze odwołania (#262 zmieni `false` na `cancelled_at is not null`).
create function public.ticket_target(p_event_id uuid, p_competition_id uuid)
returns table (entry_kind text, name text, starts_on date, ends_on date, cancelled boolean)
language sql stable security definer set search_path = ''
as $$
  select 'event', e.name, e.starts_on, coalesce(e.ends_on, e.starts_on), e.cancelled_at is not null
    from public.calendar_events e where e.id = p_event_id
  union all
  select 'competition', c.name, c.starts_on, coalesce(c.ends_on, c.starts_on), false
    from public.competitions c where c.id = p_competition_id;
$$;
revoke execute on function public.ticket_target(uuid, uuid) from public, anon, authenticated;

-- ===== create_tpay_order (AC-13…AC-16) =====

-- Nowy argument `p_competition_id` (na końcu — dotychczasowe wywołania bez zmian). Zawody: opublikowane z ceną,
-- inaczej `competition_unavailable`; sprzedaż do ostatniego dnia (`sales_closed`); limit z blokadą wiersza zawodów
-- (`sold_out`). Kwota i nazwa z bazy, bez zgody na 14 dni (jak wejściówka na wydarzenie).
-- Reszta jak w 20261123100000_sales_terms_consent.sql.
drop function public.create_tpay_order(uuid, uuid, uuid, uuid, date, boolean);
create function public.create_tpay_order(
  p_user_id uuid,
  p_product_id uuid,
  p_event_id uuid,
  p_request_key uuid,
  p_terms_version date default null,
  p_consent boolean default false,
  p_competition_id uuid default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.orders;
  prod public.products;
  t_name text;
  t_last date;
  t_price integer;
  t_capacity integer;
  taken integer;
begin
  if p_user_id is null or p_request_key is null or num_nonnulls(p_product_id, p_event_id, p_competition_id) <> 1 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  select * into o from public.orders where user_id = p_user_id and request_key = p_request_key;
  if found then
    return jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'amount', o.amount,
                              'item_name', o.item_name, 'duplicate', true);
  end if;
  if p_product_id is not null then
    select * into prod from public.products where id = p_product_id and is_active;
    if not found then
      raise exception 'product_unavailable' using errcode = 'P0001';
    end if;
    if not coalesce(p_consent, false) then
      raise exception 'consent_required' using errcode = '22023';
    end if;
    if p_terms_version is distinct from public.current_sales_terms_version() then
      raise exception 'terms_changed' using errcode = 'P0001';
    end if;
    insert into public.orders (user_id, product_id, item_name, amount, payment_method, request_key,
                               terms_version, early_performance_consent_at)
      values (p_user_id, prod.id, prod.name, prod.price, 'tpay', p_request_key, p_terms_version, now())
      returning * into o;
  else
    if p_event_id is not null then
      select e.name, coalesce(e.ends_on, e.starts_on), e.ticket_price, e.capacity
        into t_name, t_last, t_price, t_capacity
        from public.calendar_events e
       where e.id = p_event_id and e.status = 'published' and e.access_mode = 'paid' for update;
      if not found then
        raise exception 'event_unavailable' using errcode = 'P0001';
      end if;
    else
      select c.name, coalesce(c.ends_on, c.starts_on), c.ticket_price, c.capacity
        into t_name, t_last, t_price, t_capacity
        from public.competitions c
       where c.id = p_competition_id and c.status = 'published' and c.ticket_price is not null for update;
      if not found then
        raise exception 'competition_unavailable' using errcode = 'P0001';
      end if;
    end if;
    if (now() at time zone 'Europe/Warsaw')::date > t_last then
      raise exception 'sales_closed' using errcode = 'P0001';
    end if;
    if t_capacity is not null then
      select count(*) into taken from public.orders
        where (calendar_event_id = p_event_id or competition_id = p_competition_id)
          and (status = 'paid' or (status = 'pending' and created_at > now() - public.ticket_reservation()));
      if taken >= t_capacity then
        raise exception 'sold_out' using errcode = 'P0001';
      end if;
    end if;
    if p_terms_version is distinct from public.current_sales_terms_version() then
      raise exception 'terms_changed' using errcode = 'P0001';
    end if;
    insert into public.orders (user_id, calendar_event_id, competition_id, item_name, amount, payment_method,
                               request_key, terms_version)
      values (p_user_id, p_event_id, p_competition_id, 'Wejściówka: ' || t_name, t_price, 'tpay',
              p_request_key, p_terms_version)
      returning * into o;
  end if;
  return jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'amount', o.amount,
                            'item_name', o.item_name, 'duplicate', false);
end;
$$;
revoke execute on function public.create_tpay_order(uuid, uuid, uuid, uuid, date, boolean, uuid) from public, anon, authenticated;
grant execute on function public.create_tpay_order(uuid, uuid, uuid, uuid, date, boolean, uuid) to service_role;

-- ===== fulfil_order (AC-17) =====

-- Wejściówka z celu zamówienia: `valid_until` = ostatni dzień; zawody — także `expires_on` = ostatni dzień.
-- Wejściówka na wydarzenie bez zmian. Reszta jak w 20261201100000_remove_time_passes.sql.
create or replace function public.fulfil_order(p_order_id uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.orders;
  prod public.products;
  expires date;
  pass_id uuid;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if o.status not in ('pending', 'cancelled') then
    select p.id into pass_id from public.user_passes p where p.order_id = o.id;
    return pass_id;
  end if;
  update public.orders set status = 'paid', paid_at = now() where id = o.id returning * into o;
  expires := (o.paid_at at time zone 'Europe/Warsaw')::date;
  if o.user_id is not null then
    expires := public.pass_expires_on(expires);
  end if;
  if o.product_id is not null then
    select * into prod from public.products where id = o.product_id;
    insert into public.user_passes (user_id, order_id, kind, entries_total, entries_left, day_type, expires_on)
      values (o.user_id, o.id, prod.kind, prod.entries, prod.entries, prod.day_type, expires)
      returning id into pass_id;
  else
    insert into public.user_passes (user_id, order_id, kind, calendar_event_id, competition_id, valid_until, expires_on)
      select o.user_id, o.id, 'event_ticket', o.calendar_event_id, o.competition_id, t.ends_on,
             case when o.competition_id is null then expires else t.ends_on end
        from public.ticket_target(o.calendar_event_id, o.competition_id) t
      returning id into pass_id;
  end if;
  return pass_id;
end;
$$;

-- ===== pass_valid_on (AC-18) =====

-- Wejściówka na zawody: ważna w dniach zawodów z bazy (`starts_on ≤ D ≤ coalesce(ends_on, starts_on)`, §7 — zmiana
-- terminu przenosi ważność), także w dniu blokady karnetów. Wydarzenie — jak w 20261201100000_remove_time_passes.sql.
create or replace function public.pass_valid_on(p public.user_passes, p_date date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p.status = 'active'
    and (p.kind = 'event_ticket' or not exists (select 1 from public.range_blocked_on(p_date)))
    and case p.kind
      when 'single_entry' then
        p_date <= p.expires_on and (extract(isodow from p_date) in (6, 7)) = (p.day_type = 'weekend')
      when 'event_ticket' then
        coalesce((select not t.cancelled and p_date >= t.starts_on
                    and case when p.competition_id is null then p_date <= p.expires_on and p_date <= p.valid_until
                             else p_date <= t.ends_on end
                    from public.ticket_target(p.calendar_event_id, p.competition_id) t), false)
      else p_date <= p.expires_on
    end;
$$;

-- ===== mail_outbox_claim (AC-17) =====

-- Daty i nazwa z celu wejściówki (wydarzenie albo zawody) + `entry_kind` (`event` / `competition`).
-- Treść jak w 20261207110000_invoice_jobs.sql.
drop function public.mail_outbox_claim(integer);
create function public.mail_outbox_claim(p_limit integer default 20)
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
           o.refund_amount, tt.name, ev.cancel_reason, o.withdrawal_on, r.submitted_at,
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
      left join lateral public.ticket_target(o.calendar_event_id, o.competition_id) tt on true
      left join public.withdrawal_requests r on r.order_id = o.id
      left join public.invoice_jobs j on j.order_id = o.id
     order by c.next_attempt_at, c.id;
end;
$$;
revoke execute on function public.mail_outbox_claim(integer) from public, anon, authenticated;
grant execute on function public.mail_outbox_claim(integer) to service_role;
