// Supabase Edge Function: create-order-secure
// Computes prices strictly server-side, blocks banned items, enforces 3 pending orders cap.
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { corsHeaders, 'Content-Type': 'application/json' } });
  }

  try {
    const body = await req.json();
    const {
      shop_slug,
      items,
      buyer_name,
      buyer_phone,
      buyer_address,
      fulfilment_mode = 'Delivery',
      client_total,
    } = body;

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data, error } = await admin.rpc('create_order_secure', {
      p_shop_slug: shop_slug,
      p_items: items,
      p_buyer_name: buyer_name,
      p_buyer_phone: buyer_phone,
      p_buyer_address: buyer_address,
      p_fulfilment_mode: fulfilment_mode,
    });

    if (error) {
      return new Response(
        JSON.stringify({ ok: false, error: error.message }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (
      data?.ok &&
      typeof client_total === 'number' &&
      Math.round(client_total) !== Math.round(Number(data.total))
    ) {
      console.warn(
        `[PriceTamper] shop=${shop_slug} client_total=${client_total} server_total=${data.total}`
      );
    }

    const status = data?.ok ? 200 : 400;
    return new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
