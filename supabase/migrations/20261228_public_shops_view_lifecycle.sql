-- ============================================================================
-- MyShop — Expose Platform Lifecycle Columns on public.public_shops (Additive)
-- REVIEW BEFORE RUNNING in Supabase SQL Editor. Do NOT auto-apply.
-- ============================================================================

-- 1. Ensure optional platform lifecycle columns exist on public.shops first
alter table public.shops
  add column if not exists plan_tier text default 'free',
  add column if not exists care_plan_active boolean default false,
  add column if not exists renewal_date date,
  add column if not exists platform_status text default 'active',
  add column if not exists deletion_requested_at timestamptz,
  add column if not exists deletion_request_reason text;

-- 2. Replace public.public_shops view to include lifecycle columns while
--    continuing to exclude sensitive fields (password_hash, bank_account,
--    gst_number, trade_licence, owner_phone, owner_address, etc.)
create or replace view public.public_shops as
select
  id,
  slug,
  name as shop_name,
  location,
  village,
  shop_photo,
  delivery_note,
  payment_note,
  status_text,
  delivery_fee,
  free_delivery_above,
  delivery_areas,
  delivery_time,
  pickup_available,
  delivery_available,
  pickup_address,
  map_lat,
  map_lng,
  map_address,
  plan,
  shop_status,
  open_time,
  close_time,
  closed_days,
  is_locked,
  locked_at,
  reopen_at,
  closed_reason,
  allow_preorder,
  preorder_note,
  is_verified,
  shop_type,
  fssai_number,
  watermark_enabled,
  donate_qr_url,
  donate_upi,
  created_at,
  plan_tier,
  care_plan_active,
  renewal_date,
  platform_status,
  deletion_requested_at,
  deletion_request_reason
from public.shops
where coalesce(is_active, true) = true;

grant select on public.public_shops to anon, authenticated;
