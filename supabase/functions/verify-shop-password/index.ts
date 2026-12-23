// Supabase Edge Function: verify-shop-password
// Verifies shop password server-side using service_role. NEVER returns password_hash.
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { slug, password } = await req.json();
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const plain = String(password || '');

    if (!cleanSlug || !plain) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Missing slug or password' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: shop, error } = await admin
      .from('shops')
      .select('id, slug, password_hash')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (error || !shop || !shop.password_hash) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Wrong password' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const stored = String(shop.password_hash).trim();
    let match = false;
    if (/^[a-f0-9]{64}$/i.test(stored)) {
      const computed = await sha256Hex(plain);
      match = computed.toLowerCase() === stored.toLowerCase();
    } else {
      match = plain === stored;
    }

    if (!match) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Wrong password' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Issue ephemeral session token (move to full Supabase Auth JWT when migrated)
    const exp = Date.now() + 30 * 60 * 1000;
    const tokenPayload = btoa(JSON.stringify({ shop_id: shop.id, slug: shop.slug, exp }));

    return new Response(
      JSON.stringify({
        ok: true,
        shop_id: shop.id,
        slug: shop.slug,
        session_token: tokenPayload,
        expires_at: exp,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
