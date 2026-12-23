'use strict';
const fs = require('fs');
const path = require('path');

const DICT_PATH = path.join(__dirname, '..', 'data', 'dictionary.json');

let raw = { version: 1, count: 0, sources: {}, aliases: {}, entries: [] };
try {
  raw = JSON.parse(fs.readFileSync(DICT_PATH, 'utf8'));
} catch (err) {
  console.error('Failed to load dictionary.json:', err.message);
}

const byWord = new Map();
for (const entry of raw.entries || []) {
  byWord.set(entry.word.toLowerCase(), entry);
}

const aliases = raw.aliases || {};

// Common English irregulars / contractions / lemmatization helpers
const IRREGULARS = {
  am: 'be', is: 'be', are: 'be', was: 'be', were: 'be',
  went: 'go', going: 'go', goes: 'go', gone: 'go',
  ate: 'eat', eating: 'eat', eats: 'eat',
  drank: 'drink', drinking: 'drink', drinks: 'drink',
  came: 'come', coming: 'come', comes: 'come',
  saw: 'see', seeing: 'see', sees: 'see', seen: 'see',
  gave: 'give', giving: 'give', gives: 'give',
  took: 'take', taking: 'take', takes: 'take',
  made: 'make', making: 'make', makes: 'make',
  knew: 'know', knows: 'know', knowing: 'know',
  understood: 'understand', understanding: 'understand',
  slept: 'sleep', sleeping: 'sleep', sleeps: 'sleep',
  ran: 'run', running: 'run', runs: 'run',
  sat: 'sit', sitting: 'sit', sits: 'sit',
  stood: 'stand', standing: 'stand', stands: 'stand',
  children: 'child', men: 'man', women: 'woman',
  people: 'person', better: 'good', best: 'good',
  worse: 'bad', worst: 'bad',
  loving: 'love', loved: 'love', loves: 'love',
  liking: 'like', liked: 'like', likes: 'like',
  wanting: 'want', wanted: 'want', wants: 'want',
  needing: 'need', needed: 'need', needs: 'need',
  helping: 'help', helped: 'help', helps: 'help',
  working: 'work', worked: 'work', works: 'work',
  playing: 'play', played: 'play', plays: 'play',
  reading: 'read', reads: 'read',
  writing: 'write', wrote: 'write', writes: 'write',
  learning: 'learn', learned: 'learn', learns: 'learn',
  signing: 'sign', signed: 'sign', signs: 'sign',
  talking: 'talk', talked: 'talk', talks: 'talk',
  walking: 'walk', walked: 'walk', walks: 'walk',
  stopping: 'stop', stopped: 'stop', stops: 'stop',
  waiting: 'wait', waited: 'wait', waits: 'wait',
  "i'm": 'i', "don't": 'not', "can't": 'can', "won't": 'will'
};

// Digits to word lookup if in dictionary
const DIGIT_WORDS = {
  '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four',
  '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten'
};

function lookupWord(token) {
  const clean = token.toLowerCase().trim();
  if (!clean) return null;

  if (byWord.has(clean)) return byWord.get(clean);
  if (aliases[clean] && byWord.has(aliases[clean])) return byWord.get(aliases[clean]);
  if (DIGIT_WORDS[clean] && byWord.has(DIGIT_WORDS[clean])) return byWord.get(DIGIT_WORDS[clean]);
  if (IRREGULARS[clean] && byWord.has(IRREGULARS[clean])) return byWord.get(IRREGULARS[clean]);

  // Simple suffix stripping for plurals / -ing / -ed / -s
  const candidates = [];
  if (clean.endsWith('ies') && clean.length > 4) candidates.push(clean.slice(0, -3) + 'y');
  if (clean.endsWith('es') && clean.length > 3) candidates.push(clean.slice(0, -2));
  if (clean.endsWith('s') && clean.length > 2) candidates.push(clean.slice(0, -1));
  if (clean.endsWith('ing') && clean.length > 5) {
    candidates.push(clean.slice(0, -3));
    candidates.push(clean.slice(0, -3) + 'e');
  }
  if (clean.endsWith('ed') && clean.length > 4) {
    candidates.push(clean.slice(0, -2));
    candidates.push(clean.slice(0, -1));
  }
  for (const c of candidates) {
    if (byWord.has(c)) return byWord.get(c);
    if (aliases[c] && byWord.has(aliases[c])) return byWord.get(aliases[c]);
  }
  return null;
}

function tokenize(text) {
  return String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-zA-Z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .map(t => t.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

// Build a playable sign sequence from English text
function buildSequence(text) {
  const tokens = tokenize(text);
  const sequence = [];
  let i = 0;

  while (i < tokens.length) {
    // Try 2-word phrase match first (e.g. "thank you", "good morning", "ice cream")
    if (i + 1 < tokens.length) {
      const bigram = (tokens[i] + ' ' + tokens[i + 1]).toLowerCase();
      const phraseEntry = byWord.get(bigram) || (aliases[bigram] ? byWord.get(aliases[bigram]) : null);
      if (phraseEntry) {
        sequence.push({
          type: 'video',
          display: tokens[i] + ' ' + tokens[i + 1],
          matchedWord: phraseEntry.word,
          url: phraseEntry.url,
          source: phraseEntry.source,
          attribution: phraseEntry.attribution
        });
        i += 2;
        continue;
      }
    }

    const tok = tokens[i];
    const entry = lookupWord(tok);
    if (entry) {
      sequence.push({
        type: 'video',
        display: tok,
        matchedWord: entry.word,
        url: entry.url,
        source: entry.source,
        attribution: entry.attribution
      });
    } else {
      const letters = tok.toUpperCase().replace(/[^A-Z0-9]/g, '').split('');
      if (letters.length > 0) {
        sequence.push({
          type: 'fingerspell',
          display: tok,
          letters
        });
      }
    }
    i += 1;
  }

  return {
    input: String(text || ''),
    totalItems: sequence.length,
    videoCount: sequence.filter(s => s.type === 'video').length,
    fingerspellCount: sequence.filter(s => s.type === 'fingerspell').length,
    sequence
  };
}

function searchDictionary(query = '', limit = 60, offset = 0) {
  const q = String(query || '').toLowerCase().trim();
  const entries = raw.entries || [];
  let filtered = entries;
  if (q) {
    // Exact/prefix matches first, then substring matches
    const prefix = [];
    const sub = [];
    for (const e of entries) {
      if (e.word.startsWith(q)) prefix.push(e);
      else if (e.word.includes(q)) sub.push(e);
    }
    filtered = [...prefix, ...sub];
  }
  const safeLimit = Math.min(Math.max(1, Number(limit) || 60), 200);
  const safeOffset = Math.max(0, Number(offset) || 0);
  return {
    total: entries.length,
    matched: filtered.length,
    offset: safeOffset,
    limit: safeLimit,
    sources: raw.sources || {},
    entries: filtered.slice(safeOffset, safeOffset + safeLimit)
  };
}

module.exports = {
  count: byWord.size,
  sources: raw.sources || {},
  lookupWord,
  buildSequence,
  searchDictionary
};
