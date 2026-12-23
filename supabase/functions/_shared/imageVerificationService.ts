// ROOM RUSH — Pluggable AI ImageVerificationService (server-side only).
// Providers: 'openai' (gpt-4o-mini) | 'gemini' (gemini-2.5-flash) | 'mock' (dev only — forces test_mode=true, NO ranked Elo).

export type ReasonCode =
  | 'MATCH'
  | 'WRONG_OBJECT'
  | 'LOW_IMAGE_QUALITY'
  | 'OBJECT_NOT_VISIBLE'
  | 'UNCERTAIN'
  | 'SCREEN_OR_PRINT_DETECTED'
  | 'REPEATED_IMAGE'
  | 'UNSAFE_IMAGE'
  | 'MULTIPLE_OBJECTS'
  | 'PROVIDER_ERROR';

export interface VerificationTarget {
  name_en: string;
  name_ru: string;
  aliases: string[];
  not_aliases: string[];
  description: string;
  verification_prompt: string;
}

export interface VerificationRequest {
  target: VerificationTarget;
  imageBase64: string;
  mimeType: string;
  acceptConfidence: number;
  uncertainConfidence: number;
  /** Optional test hint for local mock provider only (ignored by openai/gemini). */
  mockHint?: string | null;
}

export interface VerificationResponse {
  accepted: boolean;
  confidence: number;
  detected_object: string;
  target_object: string;
  reason_code: ReasonCode;
  message_key: string;
  provider: 'openai' | 'gemini' | 'mock';
  latency_ms: number;
  raw?: unknown;
}

const VALID_REASONS = new Set<ReasonCode>([
  'MATCH',
  'WRONG_OBJECT',
  'LOW_IMAGE_QUALITY',
  'OBJECT_NOT_VISIBLE',
  'UNCERTAIN',
  'SCREEN_OR_PRINT_DETECTED',
  'REPEATED_IMAGE',
  'UNSAFE_IMAGE',
  'MULTIPLE_OBJECTS',
  'PROVIDER_ERROR',
]);

export function messageKeyForReason(reason: ReasonCode): string {
  switch (reason) {
    case 'MATCH':
      return 'verify_accepted';
    case 'WRONG_OBJECT':
      return 'verify_wrong_object';
    case 'LOW_IMAGE_QUALITY':
      return 'verify_low_quality';
    case 'OBJECT_NOT_VISIBLE':
      return 'verify_not_visible';
    case 'MULTIPLE_OBJECTS':
      return 'verify_multiple_objects';
    case 'UNCERTAIN':
      return 'verify_uncertain';
    case 'SCREEN_OR_PRINT_DETECTED':
      return 'verify_screen_detected';
    case 'REPEATED_IMAGE':
      return 'verify_repeated_image';
    case 'UNSAFE_IMAGE':
      return 'verify_unsafe';
    default:
      return 'verify_error';
  }
}

function buildSystemPrompt(t: VerificationTarget): string {
  const aliases = t.aliases.length ? t.aliases.join(', ') : 'none';
  const notAliases = t.not_aliases.length ? t.not_aliases.join(', ') : 'none';
  return [
    'You are the strict anti-cheat image referee for ROOM RUSH, a real-world household item hunt game.',
    'Analyze the single photo and return ONLY valid JSON matching this schema:',
    '{"accepted":boolean,"confidence":number,"detected_object":string,"target_object":string,"reason_code":string}',
    `Target object: "${t.name_en}" (Russian: "${t.name_ru}").`,
    `Description: ${t.description}`,
    `Acceptable aliases (ACCEPT these): ${aliases}.`,
    `Strictly REJECT these lookalikes (reason_code="WRONG_OBJECT"): ${notAliases}.`,
    `Specific item guidance: ${t.verification_prompt}`,
    'Rules:',
    '1. If the image shows a phone/laptop/TV screen displaying the item, or a printed photo/drawing of it -> accepted=false, reason_code="SCREEN_OR_PRINT_DETECTED".',
    '2. If the photo contains sensitive personal documents, bank cards with visible numbers, or inappropriate/unsafe content -> accepted=false, reason_code="UNSAFE_IMAGE".',
    '3. If the photo is too blurry, dark, or overexposed to be sure -> accepted=false, reason_code="LOW_IMAGE_QUALITY".',
    '4. If the object is not visible -> accepted=false, reason_code="OBJECT_NOT_VISIBLE".',
    '5. If too many objects clutter the frame so the target cannot be clearly identified -> accepted=false, reason_code="MULTIPLE_OBJECTS".',
    '6. If you are moderately sure but ambiguous -> accepted=false, reason_code="UNCERTAIN".',
    '7. If the photo shows a different object (even similar, like a fork instead of a spoon) -> accepted=false, reason_code="WRONG_OBJECT".',
    '8. If the target object (or an acceptable alias) is clearly visible in real life (even alongside background clutter) -> accepted=true, reason_code="MATCH".',
    '9. Never determine a match winner or score. Output ONLY JSON, no markdown fences.',
  ].join('\n');
}

function normalizeModelResult(
  rawText: string,
  req: VerificationRequest,
  provider: 'openai' | 'gemini',
  latencyMs: number,
): VerificationResponse {
  let parsed: Record<string, unknown>;
  try {
    const cleaned = rawText.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      accepted: false,
      confidence: 0,
      detected_object: 'unknown',
      target_object: req.target.name_en.toLowerCase(),
      reason_code: 'PROVIDER_ERROR',
      message_key: messageKeyForReason('PROVIDER_ERROR'),
      provider,
      latency_ms: latencyMs,
      raw: rawText.slice(0, 400),
    };
  }

  let conf = Number(parsed.confidence ?? 0);
  if (!Number.isFinite(conf)) conf = 0;
  conf = Math.max(0, Math.min(1, conf));

  const detected = String(parsed.detected_object ?? 'unknown').toLowerCase().trim();
  const rawReason = String(parsed.reason_code ?? 'UNCERTAIN').toUpperCase() as ReasonCode;
  let reason: ReasonCode = VALID_REASONS.has(rawReason) ? rawReason : 'UNCERTAIN';
  let accepted = Boolean(parsed.accepted);

  // Guard against lookalike not_aliases sneaking through
  const matchesForbidden = req.target.not_aliases.some(
    (bad) => bad.trim().length > 0 && detected === bad.toLowerCase().trim(),
  );
  if (matchesForbidden) {
    accepted = false;
    reason = 'WRONG_OBJECT';
  }

  // Enforce server-configured confidence thresholds
  if (accepted) {
    if (conf >= req.acceptConfidence) {
      reason = 'MATCH';
    } else if (conf >= req.uncertainConfidence) {
      accepted = false;
      reason = 'UNCERTAIN';
    } else {
      accepted = false;
      reason = 'WRONG_OBJECT';
    }
  } else if (reason === 'MATCH') {
    reason = conf >= req.uncertainConfidence ? 'UNCERTAIN' : 'WRONG_OBJECT';
  }

  return {
    accepted,
    confidence: Math.round(conf * 1000) / 1000,
    detected_object: detected,
    target_object: req.target.name_en.toLowerCase(),
    reason_code: reason,
    message_key: messageKeyForReason(reason),
    provider,
    latency_ms: latencyMs,
    raw: parsed,
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function verifyWithOpenAI(req: VerificationRequest, apiKey: string): Promise<VerificationResponse> {
  const started = Date.now();
  const model = Deno.env.get('OPENAI_VISION_MODEL') ?? 'gpt-4o-mini';
  const prompt = buildSystemPrompt(req.target);

  const res = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 200,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: prompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: `Is there a real "${req.target.name_en}" in this photo? Reply strictly in JSON.` },
            {
              type: 'image_url',
              image_url: { url: `data:${req.mimeType};base64,${req.imageBase64}`, detail: 'low' },
            },
          ],
        },
      ],
    }),
  });

  const latency = Date.now() - started;
  if (!res.ok) {
    return {
      accepted: false,
      confidence: 0,
      detected_object: 'error',
      target_object: req.target.name_en.toLowerCase(),
      reason_code: 'PROVIDER_ERROR',
      message_key: messageKeyForReason('PROVIDER_ERROR'),
      provider: 'openai',
      latency_ms: latency,
      raw: { http_status: res.status },
    };
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content ?? '';
  return normalizeModelResult(text, req, 'openai', latency);
}

async function verifyWithGemini(req: VerificationRequest, apiKey: string): Promise<VerificationResponse> {
  const started = Date.now();
  const primary = (Deno.env.get('GEMINI_VISION_MODEL') ?? 'gemini-2.5-flash').trim();
  const configuredFallbacks = (Deno.env.get('GEMINI_FALLBACK_MODELS') ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  const fallbackList = configuredFallbacks.length
    ? configuredFallbacks
    : ['gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];
  const modelsToTry = Array.from(new Set([primary, ...fallbackList]));
  const prompt = buildSystemPrompt(req.target);

  let lastStatus = 0;
  let lastModel = primary;

  for (const model of modelsToTry) {
    lastModel = model;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: req.mimeType, data: req.imageBase64 } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          response_mime_type: 'application/json',
          maxOutputTokens: 120,
          ...(model.includes('2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      return normalizeModelResult(text, req, 'gemini', Date.now() - started);
    }

    lastStatus = res.status;
    // Retry next free-tier model on rate limit (429), model unavailable (404), or transient server error (5xx)
    if (res.status === 429 || res.status === 404 || res.status >= 500) {
      continue;
    }
    break;
  }

  return {
    accepted: false,
    confidence: 0,
    detected_object: 'error',
    target_object: req.target.name_en.toLowerCase(),
    reason_code: 'PROVIDER_ERROR',
    message_key: messageKeyForReason('PROVIDER_ERROR'),
    provider: 'gemini',
    latency_ms: Date.now() - started,
    raw: { http_status: lastStatus, model: lastModel, tried: modelsToTry },
  };
}

function verifyWithMock(req: VerificationRequest): VerificationResponse {
  // Deterministic local dev validator. ALWAYS returns provider='mock' so DB sets matches.test_mode=true
  // and refuses to award ranked Elo rating points.
  const hint = (req.mockHint ?? '').toUpperCase().trim();
  const target = req.target.name_en.toLowerCase();

  if (hint === 'WRONG' || hint === 'WRONG_OBJECT') {
    return {
      accepted: false,
      confidence: 0.18,
      detected_object: req.target.not_aliases[0] ?? 'other_object',
      target_object: target,
      reason_code: 'WRONG_OBJECT',
      message_key: messageKeyForReason('WRONG_OBJECT'),
      provider: 'mock',
      latency_ms: 45,
      raw: { mock: true, hint },
    };
  }
  if (hint === 'BLURRY' || hint === 'LOW_IMAGE_QUALITY') {
    return {
      accepted: false,
      confidence: 0.25,
      detected_object: 'unknown',
      target_object: target,
      reason_code: 'LOW_IMAGE_QUALITY',
      message_key: messageKeyForReason('LOW_IMAGE_QUALITY'),
      provider: 'mock',
      latency_ms: 40,
      raw: { mock: true, hint },
    };
  }
  if (hint === 'SCREEN' || hint === 'SCREEN_OR_PRINT_DETECTED') {
    return {
      accepted: false,
      confidence: 0.91,
      detected_object: target,
      target_object: target,
      reason_code: 'SCREEN_OR_PRINT_DETECTED',
      message_key: messageKeyForReason('SCREEN_OR_PRINT_DETECTED'),
      provider: 'mock',
      latency_ms: 42,
      raw: { mock: true, hint },
    };
  }
  if (hint === 'MULTIPLE' || hint === 'MULTIPLE_OBJECTS') {
    return {
      accepted: false,
      confidence: 0.55,
      detected_object: target,
      target_object: target,
      reason_code: 'MULTIPLE_OBJECTS',
      message_key: messageKeyForReason('MULTIPLE_OBJECTS'),
      provider: 'mock',
      latency_ms: 42,
      raw: { mock: true, hint },
    };
  }

  return {
    accepted: true,
    confidence: 0.94,
    detected_object: target,
    target_object: target,
    reason_code: 'MATCH',
    message_key: messageKeyForReason('MATCH'),
    provider: 'mock',
    latency_ms: 50,
    raw: { mock: true, note: 'Mock verification active — ranked Elo disabled' },
  };
}

export class ImageVerificationService {
  static resolveProvider(): { provider: 'openai' | 'gemini' | 'mock'; key: string | null } {
    const forced = (Deno.env.get('VISION_PROVIDER') ?? '').toLowerCase().trim();
    const openaiKey = Deno.env.get('OPENAI_API_KEY') ?? '';
    const geminiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
    const allowMock = (Deno.env.get('ALLOW_MOCK_VERIFICATION') ?? '').toLowerCase() === 'true';

    if (forced === 'openai' && openaiKey) return { provider: 'openai', key: openaiKey };
    if (forced === 'gemini' && geminiKey) return { provider: 'gemini', key: geminiKey };
    if (forced === 'mock' && allowMock) return { provider: 'mock', key: null };

    if (openaiKey) return { provider: 'openai', key: openaiKey };
    if (geminiKey) return { provider: 'gemini', key: geminiKey };
    if (allowMock) return { provider: 'mock', key: null };

    return { provider: 'mock', key: null };
  }

  static async verify(req: VerificationRequest): Promise<VerificationResponse> {
    const { provider, key } = this.resolveProvider();
    try {
      if (provider === 'openai' && key) return await verifyWithOpenAI(req, key);
      if (provider === 'gemini' && key) return await verifyWithGemini(req, key);
      return verifyWithMock(req);
    } catch (err) {
      return {
        accepted: false,
        confidence: 0,
        detected_object: 'error',
        target_object: req.target.name_en.toLowerCase(),
        reason_code: 'PROVIDER_ERROR',
        message_key: messageKeyForReason('PROVIDER_ERROR'),
        provider,
        latency_ms: 0,
        raw: { error: err instanceof Error ? err.message : 'unknown' },
      };
    }
  }
}
