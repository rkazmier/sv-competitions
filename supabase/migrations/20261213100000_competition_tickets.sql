-- SPEC-018 (#257, AC-5, AC-6, AC-7, AC-30, §5), ADR-0013: wejściówki na zawody — model.
-- Cena, limit miejsc i link zawodów; `competition_id` w zamówieniu i uprawnieniu; warunek publikacji;
-- wolne miejsca dla przeglądarki; blokady zmian po sprzedaży; migracja 3B (opublikowane bez ceny → szkic).
-- Sprzedaż, ważność i odwołanie zawodów — kolejne zadania (#259, #261, #262).

-- ===== competitions: cena, limit, link (§5) =====

alter table public.competitions
  add column ticket_price integer check (ticket_price between 1 and 1000000),
  add column capacity integer check (capacity between 1 and 1000),
  add column external_url text check (external_url ~ '^https?://' and length(external_url) <= 2000);
comment on column public.competitions.ticket_price is 'Cena wejściówki w groszach; wymagana do publikacji (SPEC-018)';
comment on column public.competitions.capacity is 'Limit miejsc 1–1000; null — bez limitu (SPEC-018)';
comment on column public.competitions.external_url is 'Link „Więcej informacji” (SPEC-018)';

-- RLS bez zmian (opublikowane — wszyscy, szkice — organizator); nowe kolumny bez danych osobowych.
grant select (ticket_price, capacity, external_url) on public.competitions to anon, authenticated;

-- ===== audit_log: nowa akcja =====

alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('profile_update', 'role_change', 'account_delete', 'order_refund', 'pass_usage_revert',
                    'range_log_export', 'invoice_issued', 'invoice_unmarked', 'range_officer_review',
                    'pass_grant', 'pass_grant_cancel', 'email_resend', 'event_cancel', 'range_closure',
                    'invoice_approved', 'invoice_retry', 'invoicing_enabled', 'competition_unpublish'));

-- ===== AC-30 (decyzja 3B): opublikowane zawody bez ceny wracają do szkicu =====
-- `published_at` i `slug` zostają (`set_audit_fields`, `set_competition_slug`) — adres wróci po ponownej publikacji.

with unpublished as (
  update public.competitions set status = 'draft'
   where status = 'published' and ticket_price is null
  returning id, name
)
insert into public.audit_log (actor_id, target_user_id, action, changes)
select null, null, 'competition_unpublish',
       jsonb_build_object('competition_id', id, 'name', name, 'reason', 'ticket_price_missing',
                          'status', jsonb_build_array('published', 'draft'))
  from unpublished;

-- AC-5: opublikowane ⇒ cena. Szkic bez ceny jest poprawny (założenie 2). UI mapuje nazwę ograniczenia
-- na „Aby opublikować zawody, podaj cenę wejściówki.”.
alter table public.competitions
  add constraint competitions_published_needs_price check (status = 'draft' or ticket_price is not null);

-- ===== orders, user_passes: cel wejściówki (ADR-0013) =====

alter table public.orders
  add column competition_id uuid references public.competitions (id) on delete restrict,
  drop constraint orders_one_item,
  add constraint orders_one_item check (num_nonnulls(product_id, calendar_event_id, competition_id) = 1);
create index orders_competition_idx on public.orders (competition_id);

alter table public.user_passes
  add column competition_id uuid references public.competitions (id) on delete restrict,
  drop constraint user_passes_kind_details,
  add constraint user_passes_kind_details check (
    (entries_total is not null) = (kind = 'entries')
    and (entries_left is not null) = (kind = 'entries')
    and (day_type is not null) = (kind = 'single_entry')
    and num_nonnulls(calendar_event_id, competition_id) = case when kind = 'event_ticket' then 1 else 0 end
  );
create index user_passes_competition_idx on public.user_passes (competition_id);
comment on column public.user_passes.valid_until is 'Wejściówka: ostatni dzień wydarzenia albo zawodów';

-- ===== Wolne miejsca (AC-9, AC-11, AC-14) =====

-- `capacity` − (`paid` + `pending` młodsze niż `ticket_reservation()`), nie mniej niż 0.
-- `null` — bez limitu albo zawody nieopublikowane. Bez danych osobowych — dostępna dla `anon`.
create function public.competition_seats_left(p_competition_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select greatest(c.capacity - (
    select count(*)::integer from public.orders o
    where o.competition_id = c.id
      and (o.status = 'paid' or (o.status = 'pending' and o.created_at > now() - public.ticket_reservation()))
  ), 0)
  from public.competitions c
  where c.id = p_competition_id and c.status = 'published' and c.capacity is not null;
$$;
revoke execute on function public.competition_seats_left(uuid) from public;
grant execute on function public.competition_seats_left(uuid) to anon, authenticated;

-- ===== Blokady po sprzedaży (AC-6, AC-7) =====

-- Opłacone wejściówki blokują zmianę ceny, usunięcie i cofnięcie publikacji (`competition_has_tickets`);
-- limit nie może spaść poniżej liczby opłaconych (`capacity_below_sold`). Pozostałe pola — bez zmian w zasadach.
create function public.competitions_tickets_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  sold integer;
begin
  select count(*) into sold from public.orders where competition_id = old.id and status = 'paid';
  if sold = 0 then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE'
    or new.ticket_price is distinct from old.ticket_price
    or (old.status = 'published' and new.status = 'draft') then
    raise exception 'competition_has_tickets' using errcode = 'P0001',
      hint = 'Zawody mają sprzedane wejściówki — zmiana niedostępna.';
  end if;
  if new.capacity is not null and new.capacity < sold then
    raise exception 'capacity_below_sold' using errcode = 'P0001',
      hint = 'Limit nie może być mniejszy niż liczba sprzedanych wejściówek.';
  end if;
  return new;
end;
$$;
revoke execute on function public.competitions_tickets_guard() from public, anon, authenticated;
create trigger competitions_tickets_guard before update or delete on public.competitions
  for each row execute function public.competitions_tickets_guard();
