-- ============================================================================
-- MyShop — Subscription Lifecycle, Billing Settings & Payment Claim RPCs
-- Additive SQL migration — REVIEW BEFORE RUNNING. Do NOT auto-apply.
-- ============================================================================

-- 1. Add subscription & payment claim columns on public.shops
alter table public.shops
  add column if not exists activated_at timestamptz default now(),
  add column if not exists intro_ends_at timestamptz,
  add column if not exists renewal_date date,
  add column if not exists platform_status text default 'active',
  add column if not exists pending_payment_utr text,
  add column if not exists pending_payment_plan text,
  add column if not exists pending_payment_amount numeric,
  add column if not exists pending_payment_note text,
  add column if not exists pending_payment_at timestamptz;

-- 2. Platform Billing Settings (managed by Dominion HQ / Governance)
create table if not exists public.platform_billing_settings (
  id int primary key default 1,
  payee_name text default 'Hornbill AI Studio / Tribal Harvest',
  upi_id text default '',
  upi_qr_url text default '',
  bank_name text default '',
  account_number text default '',
  ifsc_code text default '',
  support_email text default 'hornbillaistudio@gmail.com',
  updated_at timestamptz not null default now()
);

alter table public.platform_billing_settings enable row level security;

drop policy if exists "Public read platform billing settings" on public.platform_billing_settings;
create policy "Public read platform billing settings"
  on public.platform_billing_settings for select
  to anon, authenticated
  using (true);

grant select on public.platform_billing_settings to anon, authenticated;

-- 3. Secure RPC: get_shop_subscription_admin
create or replace function public.get_shop_subscription_admin(
  p_shop_id uuid,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop record;
begin
  if not public._verify_shop_admin_credential(p_shop_id, p_password) then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  select
    plan,
    activated_at,
    created_at,
    intro_ends_at,
    renewal_date,
    platform_status,
    pending_payment_utr,
    pending_payment_plan,
    pending_payment_amount,
    pending_payment_at
  into v_shop
  from public.shops
  where id = p_shop_id
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Shop not found');
  end if;

  return jsonb_build_object(
    'ok', true,
    'plan', coalesce(v_shop.plan, 'Free'),
    'activated_at', coalesce(v_shop.activated_at, v_shop.created_at),
    'intro_ends_at', coalesce(v_shop.intro_ends_at, coalesce(v_shop.activated_at, v_shop.created_at) + interval '6 months'),
    'renewal_date', coalesce(v_shop.renewal_date, (coalesce(v_shop.activated_at, v_shop.created_at) + interval '6 months')::date),
    'platform_status', coalesce(v_shop.platform_status, 'active'),
    'pending_payment_utr', v_shop.pending_payment_utr,
    'pending_payment_plan', v_shop.pending_payment_plan,
    'pending_payment_amount', v_shop.pending_payment_amount,
    'pending_payment_at', v_shop.pending_payment_at
  );
end;
$$;

revoke all on function public.get_shop_subscription_admin(uuid, text) from public;
grant execute on function public.get_shop_subscription_admin(uuid, text) to anon, authenticated;

-- 4. Secure RPC: submit_shop_payment_claim
create or replace function public.submit_shop_payment_claim(
  p_shop_id uuid,
  p_password text,
  p_requested_plan text,
  p_amount numeric,
  p_utr text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_utr text;
  v_now timestamptz := now();
begin
  if not public._verify_shop_admin_credential(p_shop_id, p_password) then
    return jsonb_build_object('ok', false, 'error', 'Incorrect admin password. Please log in again.');
  end if;

  v_clean_utr := upper(trim(coalesce(p_utr, '')));
  if length(v_clean_utr) < 6 then
    return jsonb_build_object('ok', false, 'error', 'Please enter a valid UPI UTR / Reference number.');
  end if;

  update public.shops
  set pending_payment_utr = v_clean_utr,
      pending_payment_plan = trim(coalesce(p_requested_plan, 'Basic')),
      pending_payment_amount = greatest(0, coalesce(p_amount, 0)),
      pending_payment_note = nullif(trim(coalesce(p_note, '')), ''),
      pending_payment_at = v_now
  where id = p_shop_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Shop not found.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'pending_payment_utr', v_clean_utr,
    'pending_payment_plan', trim(coalesce(p_requested_plan, 'Basic')),
    'pending_payment_amount', greatest(0, coalesce(p_amount, 0)),
    'pending_payment_at', v_now
  );
end;
$$;

revoke all on function public.submit_shop_payment_claim(uuid, text, text, numeric, text, text) from public;
grant execute on function public.submit_shop_payment_claim(uuid, text, text, numeric, text, text) to anon, authenticated;
