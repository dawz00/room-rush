// ROOM RUSH — delete-account Edge Function
// Deletes user's stored photos and permanently removes the auth.users row (cascading profile data).

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonRes({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return jsonRes({ error: 'UNAUTHENTICATED' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return jsonRes({ error: 'UNAUTHENTICATED' }, 401);
  const uid = userData.user.id;

  // Cancel any active queue entry & leave/forfeit any active match cleanly
  await adminClient.from('matchmaking_queue').update({ status: 'cancelled' }).eq('user_id', uid).eq('status', 'waiting');

  // Remove stored round photos uploaded by this user
  const { data: subs } = await adminClient
    .from('submissions')
    .select('storage_path')
    .eq('user_id', uid)
    .not('storage_path', 'is', null);

  const paths = (subs ?? []).map((s) => s.storage_path).filter((p): p is string => Boolean(p));
  if (paths.length > 0) {
    await adminClient.storage.from('round-photos').remove(paths);
  }

  // Delete auth user (cascades profiles, friendships, notifications, etc.)
  const { error: delErr } = await adminClient.auth.admin.deleteUser(uid);
  if (delErr) return jsonRes({ error: delErr.message }, 500);

  return jsonRes({ deleted: true });
});
