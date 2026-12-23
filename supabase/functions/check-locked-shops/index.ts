// Supabase Edge Function: check-locked-shops
// Finds shops where is_locked=true AND locked_at < now() - 12 hours.
// TODO: Wire cron schedule + WhatsApp Business API sender once approved.
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();

    const { data: shops, error } = await admin
      .from('shops')
      .select('id, slug, name, whatsapp, locked_at')
      .eq('is_locked', true)
      .lt('locked_at', twelveHoursAgo);

    if (error) {
      return new Response(
        JSON.stringify({ ok: false, error: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const reminders = (shops || []).map((shop) => ({
      shop_id: shop.id,
      slug: shop.slug,
      shop_name: shop.name,
      locked_at: shop.locked_at,
      message: "Your shop is still locked, tap Unlock if you're back?",
    }));

    console.log(`[check-locked-shops] Found ${reminders.length} shops locked > 12h.`);

    // TODO: Send WhatsApp reminders via WhatsApp Business API instead of just returning JSON.
    return new Response(
      JSON.stringify({ ok: true, count: reminders.length, reminders }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
