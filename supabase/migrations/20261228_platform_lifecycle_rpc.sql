-- ============================================================================
-- MyShop — Platform Lifecycle Columns & Seller Deletion Request RPC (Additive)
-- REVIEW BEFORE RUNNING in Supabase SQL Editor. Do NOT auto-apply.
-- ============================================================================

alter table public.shops
  add column if not exists platform_status text default 'active',
  add column if not exists renewal_date date,
  add column if not exists deletion_requested_at timestamptz,
  add column if not exists deletion_request_reason text;

-- ----------------------------------------------------------------------------
-- Secure RPC: request_shop_deletion
-- Verifies shop admin credential via _verify_shop_admin_credential (defined
-- in 20261228_admin_orders_rpc.sql) and records a deletion request WITHOUT
-- hard-deleting the shop.
-- ----------------------------------------------------------------------------
create or replace function public.request_shop_deletion(
  p_shop_id uuid,
  p_password text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_requested_at timestamptz := now();
begin
  if not public._verify_shop_admin_credential(p_shop_id, p_password) then
    return jsonb_build_object('ok', false, 'error', 'Incorrect admin password.');
  end if;

  update public.shops
  set deletion_requested_at = v_requested_at,
      deletion_request_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_shop_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Shop not found.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'deletion_requested_at', v_requested_at
  );
end;
$$;

revoke all on function public.request_shop_deletion(uuid, text, text) from public;
grant execute on function public.request_shop_deletion(uuid, text, text) to anon, authenticated;
