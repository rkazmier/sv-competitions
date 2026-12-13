-- SPEC-018 (#261, AC-14, AC-21…AC-23), ADR-0013: wejściówka na zawody — sprzedaż na miejscu, prezent, zamówienia w panelu.
-- Wspólna kontrola celu wejściówki (`ticket_for_sale`); `create_on_site_order` i `grant_pass` z `p_competition_id`;
-- `admin_list_orders` z filtrem `p_competition_id`. `cancel_order` i `revert_order_refund` działają na zamówieniu
-- (bez zmian — wejściówka na zawody jak na wydarzenie). Odwołanie zawodów (`competition_cancelled`) — #262.

-- ===== ticket_for_sale (AC-14) =====

-- Dokładnie jedno z `p_event_id` / `p_competition_id`. Blokuje wiersz celu (`for update`), sprawdza dostępność
-- (wydarzenie: opublikowane, płatne — `event_unavailable`; zawody: opublikowane z ceną — `competition_unavailable`),
-- sprzedaż do ostatniego dnia w Europe/Warsaw (`sales_closed`) i limit miejsc: `paid` + `pending` młodsze niż
-- `ticket_reservation()` (`sold_out`). Zwraca nazwę, cenę i pierwszy dzień. Odwołane wydarzenie — wyzwalacz
-- `orders_reject_cancelled_event` przy wstawieniu zamówienia.
create function public.ticket_for_sale(p_event_id uuid, p_competition_id uuid)
returns table (target_name text, price integer, first_day date)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  t_name text;
  t_first date;
  t_last date;
  t_price integer;
  t_capacity integer;
  taken integer;
begin
  if num_nonnulls(p_event_id, p_competition_id) <> 1 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if p_event_id is not null then
    select e.name, e.starts_on, coalesce(e.ends_on, e.starts_on), e.ticket_price, e.capacity
      into t_name, t_first, t_last, t_price, t_capacity
      from public.calendar_events e
     where e.id = p_event_id and e.status = 'published' and e.access_mode = 'paid' for update;
    if not found then
      raise exception 'event_unavailable' using errcode = 'P0001';
    end if;
  else
    select c.name, c.starts_on, coalesce(c.ends_on, c.starts_on), c.ticket_price, c.capacity
      into t_name, t_first, t_last, t_price, t_capacity
      from public.competitions c
     where c.id = p_competition_id and c.status = 'published' and c.ticket_price is not null for update;
    if not found then
      raise exception 'competition_unavailable' using errcode = 'P0001';
    end if;
  end if;
  if public.range_today() > t_last then
    raise exception 'sales_closed' using errcode = 'P0001';
  end if;
  if t_capacity is not null then
    select count(*) into taken from public.orders o
      where (o.calendar_event_id = p_event_id or o.competition_id = p_competition_id)
        and (o.status = 'paid' or (o.status = 'pending' and o.created_at > now() - public.ticket_reservation()));
    if taken >= t_capacity then
      raise exception 'sold_out' using errcode = 'P0001';
    end if;
  end if;
  return query select t_name, t_price, t_first;
end;
$$;
revoke execute on function public.ticket_for_sale(uuid, uuid) from public, anon, authenticated;

-- ===== create_on_site_order (AC-21) =====

-- Nowy argument `p_competition_id` (na końcu). Wejściówka (wydarzenie albo zawody): `ticket_for_sale`;
-- osobie bez konta — tylko w dniach wydarzenia / zawodów (`guest_product_not_allowed`, SPEC-003 AC-22).
-- Produkt — jak w 20261126100000_pass_blocking.sql.
drop function public.create_on_site_order(uuid, uuid, text, uuid);
create function public.create_on_site_order(
  p_user_id uuid,
  p_product_id uuid,
  p_on_site_method text,
  p_event_id uuid default null,
  p_competition_id uuid default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  prod public.products;
  tgt record;
  today date := public.range_today();
  new_id uuid;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_on_site_method is null or p_on_site_method not in ('cash', 'terminal') then
    raise exception 'invalid_on_site_method' using errcode = '22023';
  end if;
  if num_nonnulls(p_product_id, p_event_id, p_competition_id) <> 1 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if p_user_id is not null and not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;

  if p_product_id is not null then
    select * into prod from public.products where id = p_product_id;
    if not found then
      raise exception 'product_not_found' using errcode = 'P0002';
    end if;
    if p_user_id is null and (prod.kind <> 'single_entry'
        or (extract(isodow from today) in (6, 7)) <> (prod.day_type = 'weekend')) then
      raise exception 'guest_product_not_allowed' using errcode = 'P0001';
    end if;
    if p_user_id is null and exists (select 1 from public.range_blocked_on(today)) then
      raise exception 'range_blocked' using errcode = 'P0001';
    end if;
    insert into public.orders (user_id, product_id, item_name, amount, payment_method, on_site_method, created_by)
      values (p_user_id, prod.id, prod.name, prod.price, 'on_site', p_on_site_method, auth.uid())
      returning id into new_id;
  else
    select * into tgt from public.ticket_for_sale(p_event_id, p_competition_id);
    if p_user_id is null and today < tgt.first_day then
      raise exception 'guest_product_not_allowed' using errcode = 'P0001';
    end if;
    insert into public.orders (user_id, calendar_event_id, competition_id, item_name, amount, payment_method,
                               on_site_method, created_by)
      values (p_user_id, p_event_id, p_competition_id, 'Wejściówka: ' || tgt.target_name, tgt.price, 'on_site',
              p_on_site_method, auth.uid())
      returning id into new_id;
  end if;
  perform public.fulfil_order(new_id);
  return new_id;
end;
$$;
revoke execute on function public.create_on_site_order(uuid, uuid, text, uuid, uuid) from public, anon;
grant execute on function public.create_on_site_order(uuid, uuid, text, uuid, uuid) to authenticated;

-- ===== grant_pass (AC-22) =====

-- Nowy argument `p_competition_id` (na końcu). Wejściówka (wydarzenie albo zawody): `ticket_for_sale` — prezent
-- wlicza się do limitu, `p_expires_on` = null (ważność jak przy zakupie). Reszta jak w 20261121100000_pass_grant.sql.
drop function public.grant_pass(uuid, uuid, uuid, text, date, uuid);
create function public.grant_pass(
  p_user_id uuid,
  p_product_id uuid,
  p_event_id uuid,
  p_reason text,
  p_expires_on date,
  p_request_key uuid,
  p_competition_id uuid default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.orders;
  prod public.products;
  tgt record;
  pass public.user_passes;
  pass_id uuid;
  today date := public.range_today();
  v_reason text := trim(p_reason);
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user_id is null or p_request_key is null or num_nonnulls(p_product_id, p_event_id, p_competition_id) <> 1
     or (p_product_id is null and p_expires_on is not null) then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  select * into o from public.orders where user_id = p_user_id and request_key = p_request_key;
  if found then
    if o.payment_method <> 'gift' then
      raise exception 'invalid_request' using errcode = '22023';
    end if;
    return jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'duplicate', true);
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  if v_reason is null or length(v_reason) not between 3 and 300 then
    raise exception 'invalid_grant_reason' using errcode = '22023';
  end if;

  if p_product_id is not null then
    select * into prod from public.products where id = p_product_id;
    if not found then
      raise exception 'product_not_found' using errcode = 'P0002';
    end if;
    if p_expires_on is null or p_expires_on < today or p_expires_on > (today + interval '5 years')::date then
      raise exception 'invalid_expires_on' using errcode = '22023';
    end if;
    insert into public.orders (user_id, product_id, item_name, amount, payment_method, request_key, created_by)
      values (p_user_id, prod.id, prod.name, 0, 'gift', p_request_key, auth.uid())
      returning * into o;
  else
    select * into tgt from public.ticket_for_sale(p_event_id, p_competition_id);
    insert into public.orders (user_id, calendar_event_id, competition_id, item_name, amount, payment_method,
                               request_key, created_by)
      values (p_user_id, p_event_id, p_competition_id, 'Wejściówka: ' || tgt.target_name, 0, 'gift',
              p_request_key, auth.uid())
      returning * into o;
  end if;

  insert into public.order_grants (order_id, reason) values (o.id, v_reason);
  pass_id := public.fulfil_order(o.id);
  select * into pass from public.user_passes where id = pass_id;
  if p_product_id is not null then
    update public.user_passes set expires_on = p_expires_on where id = pass.id returning * into pass;
  end if;
  insert into public.audit_log (actor_id, target_user_id, action, changes)
    values (auth.uid(), p_user_id, 'pass_grant',
            jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'item_name', o.item_name,
                               'expires_on', coalesce(pass.valid_until, pass.expires_on), 'reason', v_reason));
  return jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'duplicate', false);
end;
$$;
revoke execute on function public.grant_pass(uuid, uuid, uuid, text, date, uuid, uuid) from public, anon;
grant execute on function public.grant_pass(uuid, uuid, uuid, text, date, uuid, uuid) to authenticated;

-- ===== admin_list_orders (AC-23) =====

-- Nowy argument `p_competition_id` (na końcu) — filtr „Produkt” dla wejściówek na zawody.
-- Wynik i treść jak w 20261130100000_withdrawal_requests.sql.
drop function public.admin_list_orders(date, date, text, text, uuid, uuid, text);
create function public.admin_list_orders(
  p_from date default null,
  p_to date default null,
  p_status text default null,
  p_method text default null,
  p_product_id uuid default null,
  p_event_id uuid default null,
  p_person text default null,
  p_competition_id uuid default null
)
returns table (
  id uuid, order_number text, created_at timestamptz, item_name text, amount integer, payment_method text,
  on_site_method text, status text, refund_note text, user_id uuid, person_name text, person_email text,
  seller_name text, pass_used boolean, invoice_requested boolean, grant_reason text,
  grant_cancel_note text, terms_version date, early_performance_consent_at timestamptz,
  email_status text, email_sent_at timestamptz,
  refund_amount integer, withdrawal_on date, pass_kind text, refund_window_until date, withdrawal_refund integer,
  withdrawal_submitted_at timestamptz, withdrawal_processed_at timestamptz, withdrawal_comment text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  number text := public.normalize_order_number(p_person);
  person text := case when number is null then lower(nullif(trim(p_person), '')) end;
  requests boolean := p_status = 'withdrawal_requested';
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select o.id, o.order_number, o.created_at, o.item_name, o.amount, o.payment_method, o.on_site_method, o.status,
           o.refund_note, o.user_id, pr.full_name, u.email::text, s.full_name,
           coalesce(public.pass_has_usage(p.id), false), o.invoice_requested, g.reason, g.cancel_note,
           o.terms_version, o.early_performance_consent_at, m.status, m.sent_at,
           o.refund_amount, o.withdrawal_on, p.kind,
           case when o.product_id is not null and o.paid_at is not null then public.withdrawal_last_day(o.paid_at) end,
           case when o.payment_method = 'tpay' and o.status = 'paid' and o.withdrawal_on is null
                     and p.kind in ('entries', 'single_entry')
                     and public.range_today() <= public.withdrawal_last_day(o.paid_at)
                then public.withdrawal_refund(o.amount, (public.withdrawal_usage(p)).used, (public.withdrawal_usage(p)).total)
           end,
           r.submitted_at, r.processed_at, r.comment
    from public.orders o
    left join public.profiles pr on pr.id = o.user_id
    left join auth.users u on u.id = o.user_id
    left join public.profiles s on s.id = o.created_by
    left join public.user_passes p on p.order_id = o.id
    left join public.order_grants g on g.order_id = o.id
    left join public.email_outbox m on m.order_id = o.id and m.kind = 'order_paid'
    left join public.withdrawal_requests r on r.order_id = o.id and r.status = 'new'
    where case when number is not null then o.order_number = number
          when requests then r.order_id is not null
          else (p_from is null or o.created_at >= (p_from::timestamp at time zone 'Europe/Warsaw'))
           and (p_to is null or o.created_at < ((p_to + 1)::timestamp at time zone 'Europe/Warsaw'))
           and (p_status is null or o.status = p_status)
           and (p_method is null or o.payment_method = p_method)
           and (p_product_id is null or o.product_id = p_product_id)
           and (p_event_id is null or o.calendar_event_id = p_event_id)
           and (p_competition_id is null or o.competition_id = p_competition_id)
           and (person is null or strpos(lower(coalesce(pr.full_name, '') || ' ' || coalesce(u.email, '')), person) > 0)
          end
    order by o.created_at desc, o.id;
end;
$$;
revoke execute on function public.admin_list_orders(date, date, text, text, uuid, uuid, text, uuid) from public, anon;
grant execute on function public.admin_list_orders(date, date, text, text, uuid, uuid, text, uuid) to authenticated;
