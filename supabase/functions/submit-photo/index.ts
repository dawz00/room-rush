// ROOM RUSH — submit-photo Edge Function
// Authenticates user, validates round eligibility & size, hashes image (SHA-256),
// uploads compressed JPEG to private bucket `round-photos`, invokes ImageVerificationService,
// and persists result atomically via `record_submission_internal`.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { ImageVerificationService } from '../_shared/imageVerificationService.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-mock-hint',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes(',') ? b64.split(',')[1] : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'verify_error' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'err_unauthenticated' }, 401);
  }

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
  if (userErr || !userData?.user) {
    return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'err_unauthenticated', detail: userErr?.message }, 401);
  }
  const userId = userData.user.id;

  let body: {
    round_id?: string;
    daily_challenge_date?: string;
    daily_item_index?: number;
    captured_elapsed_ms?: number;
    image_base64?: string;
    admin_skip_ai?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'verify_error' }, 400);
  }

  const roundId = String(body.round_id ?? '').trim();
  const dailyDate = String(body.daily_challenge_date ?? '').trim();
  const dailyIndex = typeof body.daily_item_index === 'number' ? body.daily_item_index : -1;
  const capturedMs = Number(body.captured_elapsed_ms ?? -1);
  const imageBase64Raw = String(body.image_base64 ?? '').trim();
  const wantsAdminSkip = body.admin_skip_ai === true;

  // --- Branch A: Daily Challenge verification ---
  if (dailyDate && dailyIndex >= 0 && dailyIndex <= 2) {
    if (!Number.isFinite(capturedMs) || !imageBase64Raw || imageBase64Raw.length > 2_000_000) {
      return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'verify_error' }, 400);
    }
    const cleanB64 = imageBase64Raw.includes(',') ? imageBase64Raw.split(',')[1] : imageBase64Raw;
    const { data: dc } = await adminClient
      .from('daily_challenges')
      .select('item_ids')
      .eq('challenge_date', dailyDate)
      .maybeSingle();

    const targetItemId = dc?.item_ids?.[dailyIndex];
    if (!targetItemId) {
      return jsonRes({ status: 'error', reason_code: 'ROUND_CLOSED', message_key: 'verify_round_closed' }, 404);
    }

    const { data: itemRow } = await adminClient
      .from('items')
      .select('name_en, name_ru, aliases, not_aliases, description, verification_prompt')
      .eq('id', targetItemId)
      .single();

    if (!itemRow) {
      return jsonRes({ status: 'error', reason_code: 'PROVIDER_ERROR', message_key: 'verify_error' }, 500);
    }

    const { data: cfgRows } = await adminClient
      .from('app_config')
      .select('key, value')
      .in('key', ['accept_confidence', 'uncertain_confidence']);
    const cfgMap = new Map<string, number>();
    for (const row of cfgRows ?? []) cfgMap.set(row.key, Number(row.value));

    const aiRes = await ImageVerificationService.verify({
      target: itemRow,
      imageBase64: cleanB64,
      mimeType: 'image/jpeg',
      acceptConfidence: cfgMap.get('accept_confidence') ?? 0.75,
      uncertainConfidence: cfgMap.get('uncertain_confidence') ?? 0.45,
      mockHint: req.headers.get('x-mock-hint'),
    });

    if (aiRes.accepted) {
      await adminClient.rpc('record_daily_submission_internal', {
        p_challenge_date: dailyDate,
        p_item_index: dailyIndex,
        p_user_id: userId,
        p_item_id: targetItemId,
        p_elapsed_ms: Math.round(capturedMs),
        p_accepted: true,
      });
    }

    return jsonRes({
      status: aiRes.reason_code === 'PROVIDER_ERROR' ? 'error' : aiRes.accepted ? 'accepted' : 'rejected',
      reason_code: aiRes.reason_code,
      message_key: aiRes.message_key,
      confidence: aiRes.confidence,
      detected_object: aiRes.detected_object,
      effective_ms: aiRes.accepted ? Math.round(capturedMs) : null,
      attempts_used: 1,
      attempts_left: aiRes.accepted ? 0 : 2,
      provider: aiRes.provider,
    });
  }

  if (!roundId || !Number.isFinite(capturedMs) || (!imageBase64Raw && !wantsAdminSkip)) {
    return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'verify_error' }, 400);
  }

  // Admin sandbox quick-pass (verified server-side: caller must be in public.admins AND match must be test_mode=true)
  if (wantsAdminSkip) {
    const { data: isAdm } = await adminClient.from('admins').select('user_id').eq('user_id', userId).maybeSingle();
    const { data: rr } = await adminClient.from('rounds').select('id, match_id, item_id').eq('id', roundId).maybeSingle();
    if (!isAdm || !rr) {
      return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'err_forbidden' }, 403);
    }
    const { data: mm } = await adminClient.from('matches').select('test_mode').eq('id', rr.match_id).maybeSingle();
    if (!mm?.test_mode) {
      return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'err_forbidden' }, 403);
    }
    const { data: quickRes } = await adminClient.rpc('record_submission_internal', {
      p_round_id: roundId,
      p_user_id: userId,
      p_storage_path: null,
      p_image_sha256: null,
      p_captured_elapsed_ms: Math.max(500, Math.round(capturedMs)),
      p_verification_status: 'accepted',
      p_confidence: 1,
      p_detected_object: 'admin_sandbox',
      p_reason_code: 'MATCH',
      p_rejection_reason: null,
      p_provider: 'mock',
      p_provider_latency_ms: 1,
      p_raw_result: { admin_sandbox: true },
    });
    return jsonRes(quickRes);
  }

  // Max ~1.5 MB base64 (~1.1 MB decoded image)
  if (imageBase64Raw.length > 2_000_000) {
    return jsonRes({
      status: 'rejected',
      reason_code: 'LOW_IMAGE_QUALITY',
      message_key: 'verify_low_quality',
      confidence: null,
      detected_object: null,
      effective_ms: null,
      attempts_used: 0,
      attempts_left: 0,
      provider: 'server',
    }, 413);
  }

  const cleanBase64 = imageBase64Raw.includes(',') ? imageBase64Raw.split(',')[1] : imageBase64Raw;
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(cleanBase64);
  } catch {
    return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'verify_error' }, 400);
  }
  const imageHash = await sha256Hex(bytes);

  // Load round, item, and verify player participates
  const { data: roundRow, error: roundErr } = await adminClient
    .from('rounds')
    .select('id, match_id, item_id, status, started_at, deadline_at')
    .eq('id', roundId)
    .maybeSingle();

  if (roundErr) {
    console.error('round lookup error:', roundErr);
    return jsonRes({ status: 'error', reason_code: 'PROVIDER_ERROR', message_key: 'verify_error', detail: roundErr.message }, 500);
  }
  if (!roundRow) {
    return jsonRes({ status: 'error', reason_code: 'ROUND_CLOSED', message_key: 'verify_round_closed' }, 404);
  }

  const { data: participant } = await adminClient
    .from('match_players')
    .select('id')
    .eq('match_id', roundRow.match_id)
    .eq('user_id', userId)
    .maybeSingle();

  if (!participant) {
    return jsonRes({ status: 'error', reason_code: 'BAD_REQUEST', message_key: 'err_forbidden' }, 403);
  }

  const { data: itemRow } = await adminClient
    .from('items')
    .select('name_en, name_ru, aliases, not_aliases, description, verification_prompt')
    .eq('id', roundRow.item_id)
    .single();

  if (!itemRow) {
    return jsonRes({ status: 'error', reason_code: 'PROVIDER_ERROR', message_key: 'verify_error' }, 500);
  }

  // Read config thresholds
  const { data: cfgRows } = await adminClient
    .from('app_config')
    .select('key, value')
    .in('key', ['accept_confidence', 'uncertain_confidence', 'max_attempts']);

  const cfgMap = new Map<string, number>();
  for (const row of cfgRows ?? []) cfgMap.set(row.key, Number(row.value));
  const acceptConf = cfgMap.get('accept_confidence') ?? 0.75;
  const uncertainConf = cfgMap.get('uncertain_confidence') ?? 0.45;
  const maxAttempts = cfgMap.get('max_attempts') ?? 3;

  // Check quick duplicate hash before spending an AI API call
  const { data: dupRow } = await adminClient
    .from('submissions')
    .select('id')
    .eq('user_id', userId)
    .eq('image_sha256', imageHash)
    .in('verification_status', ['accepted', 'rejected'])
    .limit(1)
    .maybeSingle();

  if (dupRow) {
    const { data: rpcRes } = await adminClient.rpc('record_submission_internal', {
      p_round_id: roundId,
      p_user_id: userId,
      p_storage_path: null,
      p_image_sha256: imageHash,
      p_captured_elapsed_ms: Math.round(capturedMs),
      p_verification_status: 'rejected',
      p_confidence: 0,
      p_detected_object: 'duplicate',
      p_reason_code: 'REPEATED_IMAGE',
      p_rejection_reason: 'Duplicate image already submitted previously',
      p_provider: 'server',
      p_provider_latency_ms: 0,
      p_raw_result: { duplicate_of: dupRow.id },
    });
    return jsonRes(rpcRes);
  }

  // Check existing attempts before calling AI API
  const { count: usedCount } = await adminClient
    .from('submissions')
    .select('id', { count: 'exact', head: true })
    .eq('round_id', roundId)
    .eq('user_id', userId)
    .in('verification_status', ['accepted', 'rejected']);

  if ((usedCount ?? 0) >= maxAttempts) {
    return jsonRes({
      status: 'rejected',
      reason_code: 'NO_ATTEMPTS_LEFT',
      message_key: 'verify_no_attempts',
      confidence: null,
      detected_object: null,
      effective_ms: null,
      attempts_used: usedCount ?? maxAttempts,
      attempts_left: 0,
      provider: 'server',
    });
  }

  // Upload photo to private storage bucket
  const storagePath = `${roundRow.match_id}/${roundId}/${userId}_${Date.now()}.jpg`;
  const { error: uploadErr } = await adminClient.storage
    .from('round-photos')
    .upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: false });

  if (uploadErr) {
    return jsonRes({
      status: 'error',
      reason_code: 'PROVIDER_ERROR',
      message_key: 'verify_error',
      confidence: null,
      detected_object: null,
      effective_ms: null,
      attempts_used: usedCount ?? 0,
      attempts_left: Math.max(0, maxAttempts - (usedCount ?? 0)),
      provider: 'storage',
    }, 500);
  }

  // Call ImageVerificationService (OpenAI / Gemini / dev Mock)
  const mockHint = req.headers.get('x-mock-hint');
  const aiResult = await ImageVerificationService.verify({
    target: itemRow,
    imageBase64: cleanBase64,
    mimeType: 'image/jpeg',
    acceptConfidence: acceptConf,
    uncertainConfidence: uncertainConf,
    mockHint,
  });

  const verificationStatus =
    aiResult.reason_code === 'PROVIDER_ERROR'
      ? 'error'
      : aiResult.accepted
      ? 'accepted'
      : 'rejected';

  const { data: finalRes, error: rpcErr } = await adminClient.rpc('record_submission_internal', {
    p_round_id: roundId,
    p_user_id: userId,
    p_storage_path: storagePath,
    p_image_sha256: imageHash,
    p_captured_elapsed_ms: Math.round(capturedMs),
    p_verification_status: verificationStatus,
    p_confidence: aiResult.confidence,
    p_detected_object: aiResult.detected_object,
    p_reason_code: aiResult.reason_code,
    p_rejection_reason: aiResult.accepted ? null : aiResult.reason_code,
    p_provider: aiResult.provider,
    p_provider_latency_ms: aiResult.latency_ms,
    p_raw_result: aiResult.raw ?? {},
  });

  if (rpcErr) {
    return jsonRes({
      status: 'error',
      reason_code: 'PROVIDER_ERROR',
      message_key: 'verify_error',
      confidence: null,
      detected_object: null,
      effective_ms: null,
      attempts_used: usedCount ?? 0,
      attempts_left: Math.max(0, maxAttempts - (usedCount ?? 0)),
      provider: aiResult.provider,
    }, 500);
  }

  return jsonRes(finalRes);
});
