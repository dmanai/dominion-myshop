-- ============================================================================
-- Fix RLS for invite_requests (Public Request Invite) + secure shop signup RPC
-- Run in Supabase SQL Editor
-- ============================================================================

-- 1. invite_requests: Public INSERT ONLY (no anon SELECT / UPDATE / DELETE)
alter table public.invite_requests enable row level security;

drop policy if exists "Anon insert invite requests" on public.invite_requests;
drop policy if exists "Public can request invite" on public.invite_requests;
drop policy if exists "Admin read invite requests" on public.invite_requests;
drop policy if exists "Admin update invite requests" on public.invite_requests;

create policy "Public can request invite"
  on public.invite_requests
  for insert
  to anon, authenticated
  with check (true);

create policy "Admin read invite requests"
  on public.invite_requests
  for select
  to authenticated
  using (true);

create policy "Admin update invite requests"
  on public.invite_requests
  for update
  to authenticated
  using (true)
  with check (true);

-- Explicit defense in depth: ensure anon cannot SELECT, UPDATE, or DELETE
revoke select, update, delete on public.invite_requests from anon;
grant insert on public.invite_requests to anon, authenticated;

-- 2. shops: Keep anon INSERT BLOCKED (do NOT open shops to public insert).
--    Instead, use SECURITY DEFINER RPC create_shop_with_invite which validates
--    & consumes the invite code atomically and checks for duplicate phone.
drop policy if exists "Public insert shops" on public.shops;
revoke insert on public.shops from anon;

create or replace function public.create_shop_with_invite(
  p_slug text,
  p_name text,
  p_whatsapp text,
  p_password_hash text,
  p_invite_code text,
  p_village text default 'Chumoukedima',
  p_shop_type text default 'General',
  p_fssai_number text default null,
  p_shop_photo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_slug text;
  v_clean_code text;
  v_clean_wa text;
  v_inv record;
  v_existing_slug uuid;
  v_existing_wa uuid;
  v_new_id uuid;
begin
  v_clean_slug := lower(trim(coalesce(p_slug, '')));
  v_clean_code := upper(trim(coalesce(p_invite_code, '')));
  v_clean_wa := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');

  if v_clean_slug = '' or trim(coalesce(p_name, '')) = '' then
    return jsonb_build_object('ok', false, 'error', 'Shop name and slug are required.');
  end if;

  if v_clean_code = '' then
    return jsonb_build_object('ok', false, 'error', 'Invite code is required.');
  end if;

  -- Check slug availability
  select id into v_existing_slug
  from public.shops
  where lower(slug) = v_clean_slug
  limit 1;

  if found then
    return jsonb_build_object('ok', false, 'error', 'Taken, try another');
  end if;

  -- Anti-clone: block same WhatsApp number creating a 2nd shop
  select id into v_existing_wa
  from public.shops
  where whatsapp = v_clean_wa
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', false,
      'error', 'This WhatsApp number already has a shop. Contact admin for approval.'
    );
  end if;

  -- Atomically verify & consume invite code
  update public.invite_codes
  set used_count = used_count + 1
  where code = v_clean_code
    and is_active = true
    and used_count < max_uses
  returning code, village into v_inv;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Invalid, paused, or already used invite code.');
  end if;

  -- Insert new shop in SETUP mode on Free plan
  insert into public.shops (
    slug,
    name,
    whatsapp,
    password_hash,
    plan,
    is_active,
    shop_status,
    is_verified,
    village,
    shop_type,
    fssai_number,
    invite_code_used,
    shop_photo
  ) values (
    v_clean_slug,
    trim(p_name),
    v_clean_wa,
    p_password_hash,
    'Free',
    true,
    'SETUP',
    false,
    coalesce(nullif(trim(p_village), ''), v_inv.village, 'Chumoukedima'),
    coalesce(nullif(trim(p_shop_type), ''), 'General'),
    nullif(trim(coalesce(p_fssai_number, '')), ''),
    v_inv.code,
    nullif(trim(coalesce(p_shop_photo, '')), '')
  )
  returning id into v_new_id;

  return jsonb_build_object('ok', true, 'shop_id', v_new_id, 'slug', v_clean_slug);
end;
$$;

grant execute on function public.create_shop_with_invite(
  text, text, text, text, text, text, text, text, text
) to anon, authenticated;
