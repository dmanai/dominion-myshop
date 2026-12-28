-- ============================================================================
-- MyShop — Invite Code Pre-Fill RPC & HQ-only initial_password (Additive)
-- REVIEW BEFORE RUNNING in Supabase SQL Editor. Do NOT auto-apply.
-- ============================================================================

-- 1. Add HQ-only initial_password column to public.shops
--    (Strictly excluded from public.public_shops view and anon SELECT)
alter table public.shops
  add column if not exists initial_password text;

revoke select (initial_password) on public.shops from anon;

-- 2. Helper RPC: fetch approved seller details for an active MS-XXXXXX code
create or replace function public.get_invite_request_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_code text;
  v_inv record;
  v_req record;
  v_raw_name text;
  v_shop_name text := '';
  v_owner_name text := '';
  v_digits text := '';
  v_wa text := '';
begin
  v_clean_code := upper(trim(coalesce(p_code, '')));
  if v_clean_code = '' then
    return jsonb_build_object('ok', false, 'error', 'Invite code is required.');
  end if;

  select code, village, is_active, used_count, max_uses
  into v_inv
  from public.invite_codes
  where upper(trim(code)) = v_clean_code
  limit 1;

  if not found or not coalesce(v_inv.is_active, false) or v_inv.used_count >= v_inv.max_uses then
    return jsonb_build_object('ok', false, 'error', 'Invalid, paused, or already used invite code.');
  end if;

  select name, village, phone, status, generated_code
  into v_req
  from public.invite_requests
  where upper(trim(coalesce(generated_code, ''))) = v_clean_code
  order by created_at desc nulls last
  limit 1;

  if found then
    v_raw_name := trim(coalesce(v_req.name, ''));
    -- Invite requests store "Shop Name (Owner Name)" when submitted from /join
    if v_raw_name ~ '^.+\s*\([^)]+\)\s*$' then
      v_shop_name := trim(regexp_replace(v_raw_name, '\s*\([^)]+\)\s*$', ''));
      v_owner_name := trim(regexp_replace(v_raw_name, '^.*\(([^)]+)\)\s*$', '\1'));
    else
      v_shop_name := v_raw_name;
      v_owner_name := v_raw_name;
    end if;

    v_digits := regexp_replace(coalesce(v_req.phone, ''), '\D', '', 'g');
    if length(v_digits) = 10 then
      v_wa := '91' || v_digits;
    elsif length(v_digits) > 10 then
      v_wa := '91' || right(v_digits, 10);
    else
      v_wa := v_digits;
    end if;

    return jsonb_build_object(
      'ok', true,
      'code', v_inv.code,
      'shop_name', v_shop_name,
      'owner_name', v_owner_name,
      'town', coalesce(nullif(trim(v_req.village), ''), nullif(trim(v_inv.village), ''), ''),
      'whatsapp', v_wa
    );
  end if;

  -- Active code exists without a linked invite_requests row
  return jsonb_build_object(
    'ok', true,
    'code', v_inv.code,
    'shop_name', '',
    'owner_name', '',
    'town', coalesce(nullif(trim(v_inv.village), ''), ''),
    'whatsapp', ''
  );
end;
$$;

revoke all on function public.get_invite_request_by_code(text) from public;
grant execute on function public.get_invite_request_by_code(text) to anon, authenticated;

-- 3. Update create_shop_with_invite to store HQ-only initial_password and
--    normalize 10-digit Indian WhatsApp numbers consistently with 91 prefix
create or replace function public.create_shop_with_invite(
  p_slug text,
  p_name text,
  p_whatsapp text,
  p_password_hash text,
  p_invite_code text,
  p_village text default 'Chumoukedima',
  p_shop_type text default 'General',
  p_fssai_number text default null,
  p_shop_photo text default null,
  p_initial_password text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_slug text;
  v_clean_code text;
  v_digits text;
  v_clean_wa text;
  v_inv record;
  v_existing_slug uuid;
  v_existing_wa uuid;
  v_new_id uuid;
begin
  v_clean_slug := lower(trim(coalesce(p_slug, '')));
  v_clean_code := upper(trim(coalesce(p_invite_code, '')));
  v_digits := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');

  if length(v_digits) = 10 then
    v_clean_wa := '91' || v_digits;
  elsif length(v_digits) > 10 then
    v_clean_wa := '91' || right(v_digits, 10);
  else
    v_clean_wa := v_digits;
  end if;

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
  where right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = right(v_clean_wa, 10)
    and length(v_clean_wa) >= 10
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
  where upper(trim(code)) = v_clean_code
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
    initial_password,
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
    nullif(coalesce(p_initial_password, ''), ''),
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
  text, text, text, text, text, text, text, text, text, text
) to anon, authenticated;
