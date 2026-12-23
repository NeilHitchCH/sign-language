'use strict';

const PROVIDERS = {
  gemini: {
    envKey: 'GEMINI_API_KEY',
    defaultModel: 'gemini-2.5-flash',
    label: 'Google Gemini'
  },
  openai: {
    envKey: 'OPENAI_API_KEY',
    defaultModel: 'gpt-4o-mini',
    label: 'OpenAI'
  },
  xai: {
    envKey: 'XAI_API_KEY',
    defaultModel: 'grok-2-vision-latest',
    label: 'xAI (Grok)'
  }
};

const SYSTEM_PROMPT = `You are an expert American Sign Language (ASL) interpreter analyzing a chronological sequence of keyframes extracted from a short video clip.
Examine handshapes, hand locations, movement across consecutive frames, and facial expressions/non-manual markers.
Respond ONLY with valid JSON (no markdown fences) matching this exact schema:
{
  "translation": "Natural English translation of what is signed",
  "glosses": [
    { "gloss": "ASL-GLOSS", "meaning": "brief English meaning", "confidence": "high|medium|low" }
  ],
  "confidence": "high|medium|low",
  "notes": "Brief helpful notes about handshapes, motion, or any ambiguity/lighting issues"
}
If no clear ASL signing is visible, say so honestly in translation and notes with low confidence.`;

function extractBase64(frame) {
  const s = String(frame || '').trim();
  const match = s.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (match) {
    return { mime: 'image/' + (match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase()), data: match[2].replace(/\s+/g, '') };
  }
  if (/^[A-Za-z0-9+/=]+$/.test(s) && s.length > 100) {
    return { mime: 'image/jpeg', data: s };
  }
  return null;
}

function parseJsonResponse(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    return {
      translation: String(parsed.translation || '').trim() || 'Could not determine translation.',
      glosses: Array.isArray(parsed.glosses) ? parsed.glosses.map(g => ({
        gloss: String(g.gloss || '').toUpperCase(),
        meaning: String(g.meaning || ''),
        confidence: String(g.confidence || 'medium').toLowerCase()
      })) : [],
      confidence: String(parsed.confidence || 'medium').toLowerCase(),
      notes: String(parsed.notes || '').trim()
    };
  } catch {
    return {
      translation: cleaned || 'No response returned.',
      glosses: [],
      confidence: 'low',
      notes: 'Model returned non-JSON text; displaying raw response.'
    };
  }
}

async function callGemini(apiKey, model, parsedFrames, context) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const parts = [
    { text: SYSTEM_PROMPT + (context ? `\nAdditional user context: ${context}` : '') + `\nFrames (${parsedFrames.length} chronological keyframes):` }
  ];
  for (const f of parsedFrames) {
    parts.push({ inlineData: { mimeType: f.mime, data: f.data } });
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
    })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `Gemini API error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status >= 400 && res.status < 500 ? res.status : 502;
    throw err;
  }
  const text = body?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  return parseJsonResponse(text);
}

async function callOpenAICompatible(endpoint, apiKey, model, parsedFrames, context, label) {
  const userContent = [
    { type: 'text', text: `Analyze these ${parsedFrames.length} chronological ASL keyframes.` + (context ? ` Context: ${context}` : '') }
  ];
  for (const f of parsedFrames) {
    userContent.push({
      type: 'image_url',
      image_url: { url: `data:${f.mime};base64,${f.data}`, detail: 'low' }
    });
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent }
      ]
    })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `${label} API error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status >= 400 && res.status < 500 ? res.status : 502;
    throw err;
  }
  const text = body?.choices?.[0]?.message?.content || '';
  return parseJsonResponse(text);
}

async function analyzeClip({ provider, apiKey, frames, context }) {
  const p = String(provider || 'gemini').toLowerCase().trim();
  const cfg = PROVIDERS[p];
  if (!cfg) {
    const err = new Error(`Unsupported provider "${provider}". Use gemini, openai, or xai.`);
    err.status = 400;
    throw err;
  }

  const effectiveKey = String(apiKey || '').trim() || String(process.env[cfg.envKey] || '').trim();
  if (!effectiveKey) {
    const err = new Error(
      `No API key configured for ${cfg.label}. Add your key in Settings (stored only in your browser) or set ${cfg.envKey} on the server.`
    );
    err.status = 400;
    throw err;
  }

  if (!Array.isArray(frames) || frames.length === 0) {
    const err = new Error('Provide 1 to 12 video keyframes to analyze.');
    err.status = 400;
    throw err;
  }
  if (frames.length > 12) {
    const err = new Error('Maximum 12 keyframes per request.');
    err.status = 400;
    throw err;
  }

  const parsedFrames = frames.map(extractBase64);
  if (parsedFrames.some(f => !f)) {
    const err = new Error('One or more keyframes are not valid base64 JPEG/PNG/WebP images.');
    err.status = 400;
    throw err;
  }

  let result;
  if (p === 'gemini') {
    result = await callGemini(effectiveKey, cfg.defaultModel, parsedFrames, context);
  } else if (p === 'openai') {
    result = await callOpenAICompatible('https://api.openai.com/v1/chat/completions', effectiveKey, cfg.defaultModel, parsedFrames, context, 'OpenAI');
  } else {
    result = await callOpenAICompatible('https://api.x.ai/v1/chat/completions', effectiveKey, cfg.defaultModel, parsedFrames, context, 'xAI');
  }

  return {
    provider: p,
    model: cfg.defaultModel,
    frameCount: parsedFrames.length,
    ...result
  };
}

function getConfiguredProviders() {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY),
    xai: Boolean(process.env.XAI_API_KEY)
  };
}

module.exports = {
  PROVIDERS,
  analyzeClip,
  getConfiguredProviders
};
