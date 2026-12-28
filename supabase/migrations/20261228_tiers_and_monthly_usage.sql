-- ============================================================================
-- MyShop — Tier System, Verified by Tribal Harvest & Monthly Usage Quotas
-- Additive SQL migration — REVIEW BEFORE RUNNING. Do NOT auto-apply.
-- ============================================================================

-- 1. Add HQ-controlled verified_by_tribal_harvest seal column on public.shops
alter table public.shops
  add column if not exists verified_by_tribal_harvest boolean default false;

-- 2. Monthly usage tracking table (auto-scoped by IST month_key YYYY-MM)
create table if not exists public.shop_monthly_usage (
  shop_id uuid not null references public.shops(id) on delete cascade,
  month_key text not null,
  metric text not null check (metric in ('status_cards', 'order_kits', 'ask_myshop')),
  count int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (shop_id, month_key, metric)
);

alter table public.shop_monthly_usage enable row level security;

drop policy if exists "Anon read own shop usage" on public.shop_monthly_usage;
create policy "Anon read own shop usage"
  on public.shop_monthly_usage for select
  to anon, authenticated
  using (true);

grant select on public.shop_monthly_usage to anon, authenticated;

-- 3. SECURITY DEFINER RPC: atomically increment monthly usage counter
create or replace function public.increment_shop_monthly_usage(
  p_shop_id uuid,
  p_metric text,
  p_month_key text
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  if p_shop_id is null or p_metric not in ('status_cards', 'order_kits', 'ask_myshop') then
    return 0;
  end if;

  insert into public.shop_monthly_usage (shop_id, month_key, metric, count, updated_at)
  values (p_shop_id, trim(coalesce(p_month_key, to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM'))), p_metric, 1, now())
  on conflict (shop_id, month_key, metric)
  do update set
    count = public.shop_monthly_usage.count + 1,
    updated_at = now()
  returning count into v_count;

  return v_count;
end;
$$;

revoke all on function public.increment_shop_monthly_usage(uuid, text, text) from public;
grant execute on function public.increment_shop_monthly_usage(uuid, text, text) to anon, authenticated;
