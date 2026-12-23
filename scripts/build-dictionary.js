'use strict';
const fs = require('fs');
const path = require('path');

const wlasl = JSON.parse(fs.readFileSync('/tmp/wlasl.json', 'utf8'));
const preferredSources = ['spreadthesign', 'startasl', 'asldeafined'];

const SOURCE_META = {
  spreadthesign: {
    name: 'SpreadTheSign (via WLASL v0.3)',
    attribution: 'SpreadTheSign / European Sign Language Center (indexed by WLASL)',
    license: 'Educational / Publicly accessible ASL dictionary video'
  },
  startasl: {
    name: 'Start ASL (via WLASL v0.3)',
    attribution: 'Start ASL Dictionary (indexed by WLASL)',
    license: 'Educational / Publicly accessible ASL dictionary video'
  },
  asldeafined: {
    name: 'ASLdeafined (via WLASL v0.3)',
    attribution: 'ASLdeafined Vocabulary (indexed by WLASL)',
    license: 'Educational / Publicly accessible ASL dictionary video'
  }
};

// Priority everyday words to guarantee at the top
const PRIORITY = new Set([
  'hello','hi','goodbye','bye','thank you','please','sorry','yes','no','help','water','food','eat','drink',
  'family','friend','love','name','good','bad','happy','sad','book','home','house','school','work','time',
  'today','tomorrow','yesterday','man','woman','child','baby','mother','father','mom','dad','brother','sister',
  'dog','cat','go','come','want','need','like','know','understand','morning','afternoon','night','evening',
  'how','what','where','who','why','when','which','i','me','you','we','us','they','them','he','she','my','your',
  'fine','nice','meet','more','stop','wait','sit','stand','walk','run','sleep','play','read','write','learn',
  'sign','language','deaf','hearing','beautiful','big','small','hot','cold','fast','slow','new','old','right','wrong',
  'open','close','start','finish','give','take','make','see','look','hear','listen','speak','talk','ask','answer',
  'buy','sell','pay','money','car','bus','train','airplane','travel','city','country','world','sun','rain','snow',
  'red','blue','green','yellow','black','white','orange','purple','pink','brown',
  'one','two','three','four','five','six','seven','eight','nine','ten',
  'monday','tuesday','wednesday','thursday','friday','saturday','sunday',
  'coffee','tea','milk','bread','apple','pizza','breakfast','lunch','dinner','hungry','thirsty','tired','sick','doctor','hospital',
  'music','movie','game','phone','computer','internet','email','picture','video','question','problem','idea','important','easy','hard'
]);

// Build candidate list: priority words first, then WLASL order up to 650 candidates
const candidates = [];
const seen = new Set();

function extractMatches(entry) {
  const matches = [];
  for (const pref of preferredSources) {
    const inst =
      entry.instances.find(i => i.source === pref && i.url && i.url.startsWith('https://') && i.url.toLowerCase().endsWith('.mp4') && (!i.frame_end || i.frame_end === -1)) ||
      entry.instances.find(i => i.source === pref && i.url && i.url.startsWith('https://') && i.url.toLowerCase().endsWith('.mp4'));
    if (inst) matches.push({ source: pref, url: inst.url });
  }
  return matches;
}

for (const entry of wlasl) {
  const word = String(entry.gloss || '').toLowerCase().trim();
  if (!word || seen.has(word) || !PRIORITY.has(word)) continue;
  const matches = extractMatches(entry);
  if (matches.length) {
    seen.add(word);
    candidates.push({ word, matches });
  }
}

for (const entry of wlasl) {
  if (candidates.length >= 650) break;
  const word = String(entry.gloss || '').toLowerCase().trim();
  if (!word || seen.has(word)) continue;
  const matches = extractMatches(entry);
  if (matches.length) {
    seen.add(word);
    candidates.push({ word, matches });
  }
}

async function checkUrl(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: { Referer: 'https://sign-language-neil.onrender.com/' },
      signal: ctrl.signal
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const len = Number(res.headers.get('content-length') || 0);
    return res.status === 200 && ct.startsWith('video/') && len > 1000;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyCandidate(c) {
  for (const m of c.matches) {
    if (await checkUrl(m.url)) {
      return {
        word: c.word,
        url: m.url,
        source: m.source,
        attribution: SOURCE_META[m.source].attribution,
        license: SOURCE_META[m.source].license
      };
    }
  }
  return null;
}

async function main() {
  const verified = [];
  const CONCURRENCY = 20;
  let idx = 0;
  let failed = 0;

  async function worker() {
    while (idx < candidates.length) {
      const i = idx++;
      const res = await verifyCandidate(candidates[i]);
      if (res) verified.push(res);
      else failed++;
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  verified.sort((a, b) => a.word.localeCompare(b.word));

  const bySource = {};
  for (const v of verified) bySource[v.source] = (bySource[v.source] || 0) + 1;

  const out = {
    version: 1,
    generatedAt: new Date().toISOString(),
    dataset: 'WLASL v0.3 verified subset',
    count: verified.length,
    sources: SOURCE_META,
    aliases: {
      hi: 'hello',
      hey: 'hello',
      thanks: 'thank you',
      ty: 'thank you',
      bye: 'goodbye',
      mom: 'mother',
      dad: 'father',
      kid: 'child',
      kids: 'child',
      ok: 'fine',
      okay: 'fine',
      yeah: 'yes',
      yep: 'yes',
      nope: 'no',
      greetings: 'hello'
    },
    entries: verified
  };

  const outPath = path.join('/workspace/sign-language/data/dictionary.json');
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log('Verified:', verified.length, 'Failed:', failed, 'By source:', bySource);
}

main().catch(err => { console.error(err); process.exit(1); });
