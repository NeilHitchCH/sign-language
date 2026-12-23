'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { startServer } = require('../server');

let srv;
let baseUrl;

test.before(async () => {
  srv = await startServer({ port: 0 });
  baseUrl = `http://127.0.0.1:${srv.port}`;
});

test.after(async () => {
  if (srv && srv.server) {
    await new Promise((resolve) => srv.server.close(resolve));
  }
});

test('GET /healthz and /version return 200 JSON', async () => {
  const [hRes, vRes] = await Promise.all([
    fetch(`${baseUrl}/healthz`),
    fetch(`${baseUrl}/version`)
  ]);
  assert.equal(hRes.status, 200);
  const health = await hRes.json();
  assert.equal(health.ok, true);
  assert.ok(health.dictionaryCount >= 600, `expected >= 600 dictionary entries, got ${health.dictionaryCount}`);
  assert.equal(typeof health.providersConfigured.gemini, 'boolean');

  assert.equal(vRes.status, 200);
  const version = await vRes.json();
  assert.equal(version.name, 'sign-language');
  assert.ok(version.version);
});

test('GET /api/dictionary supports search and pagination with verified structure', async () => {
  const res = await fetch(`${baseUrl}/api/dictionary?q=hel&limit=20`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.total >= 600);
  assert.ok(data.entries.length > 0);
  assert.ok(data.entries.some(e => e.word === 'hello'));
  for (const entry of data.entries) {
    assert.ok(entry.word && entry.url.startsWith('https://') && entry.url.endsWith('.mp4'));
    assert.ok(entry.source && entry.attribution);
  }
});

test('POST /api/translate-text matches phrases, lemmatizes, and falls back to fingerspelling', async () => {
  const res = await fetch(`${baseUrl}/api/translate-text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Hello thank you Neil eating books' })
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.sequence[0].type, 'video');
  assert.equal(data.sequence[0].matchedWord, 'hello');
  assert.equal(data.sequence[1].type, 'video');
  assert.equal(data.sequence[1].matchedWord, 'thank you');
  assert.equal(data.sequence[2].type, 'fingerspell');
  assert.deepEqual(data.sequence[2].letters, ['N', 'E', 'I', 'L']);
  assert.equal(data.sequence[3].type, 'video');
  assert.equal(data.sequence[3].matchedWord, 'eat');
  assert.equal(data.sequence[4].type, 'video');
  assert.equal(data.sequence[4].matchedWord, 'book');
});

test('POST /api/analyze-clip validates input and returns clean 400 when no API key is provided', async () => {
  // Missing key (make sure env key isn't set during this check)
  const savedGemini = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const res1 = await fetch(`${baseUrl}/api/analyze-clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'gemini', frames: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='] })
    });
    assert.equal(res1.status, 400);
    const body1 = await res1.json();
    assert.match(body1.error, /No API key configured/i);

    // Unsupported provider
    const res2 = await fetch(`${baseUrl}/api/analyze-clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': 'dummy' },
      body: JSON.stringify({ provider: 'unknown-provider', frames: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='] })
    });
    assert.equal(res2.status, 400);

    // Empty frames
    const res3 = await fetch(`${baseUrl}/api/analyze-clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': 'dummy' },
      body: JSON.stringify({ provider: 'openai', frames: [] })
    });
    assert.equal(res3.status, 400);
  } finally {
    if (savedGemini) process.env.GEMINI_API_KEY = savedGemini;
  }
});

test('Spot-check sample dictionary.json video URLs return HTTP 200 video/*', async () => {
  const dict = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'dictionary.json'), 'utf8'));
  const sampleWords = ['hello', 'thank you', 'water', 'book', 'family', 'friend', 'good', 'help', 'love', 'please'];
  const sample = sampleWords
    .map(w => dict.entries.find(e => e.word === w))
    .filter(Boolean);
  assert.equal(sample.length, sampleWords.length, 'all sample words should exist in dictionary');

  const results = await Promise.all(sample.map(async (entry) => {
    const r = await fetch(entry.url, { method: 'HEAD' });
    return { word: entry.word, status: r.status, contentType: r.headers.get('content-type') || '' };
  }));

  for (const r of results) {
    assert.equal(r.status, 200, `Expected 200 for ${r.word}, got ${r.status}`);
    assert.match(r.contentType, /^video\//i, `Expected video/* for ${r.word}, got ${r.contentType}`);
  }
});

test('Frontend fingerspelling SVG renders all A-Z and 0-9 cleanly', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'fingerspell-svg.js'), 'utf8');
  const sandbox = {};
  vm.runInNewContext(code, sandbox);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
  for (const ch of chars) {
    const out = sandbox.ASLFingerspell.render(ch);
    assert.equal(out.char, ch);
    assert.match(out.svg, /^<svg /);
    assert.ok(out.hint.length > 5);
  }
});
