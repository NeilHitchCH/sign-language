(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = 'asl_sign_studio_keys_v1';

  const state = {
    serverProviders: { gemini: false, openai: false, xai: false },
    dictionaryCount: 0,
    // Text -> ASL player
    sequence: [],
    seqIdx: 0,
    playing: false,
    speed: 1,
    loop: false,
    fsTimer: null,
    // Live camera / MediaPipe
    hands: null,
    stream: null,
    facingMode: 'user',
    liveMode: 'idle', // 'idle' | 'camera' | 'video'
    liveRaf: 0,
    liveBusy: false,
    motionTracker: new window.ASLClassifier.MotionTracker(18),
    smoother: new window.ASLClassifier.SignSmoother({ holdMs: 850, cooldownMs: 950 }),
    // Clip analysis
    clipFrames: [],
    recStream: null,
    mediaRecorder: null,
    recChunks: [],
    recInterval: null,
    recStart: 0,
    // Dictionary browser
    dictQuery: '',
    dictOffset: 0,
    dictEntries: [],
    dictMatched: 0
  };

  // --- Helpers ---
  function loadKeys() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function saveKeys(obj) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    updateProviderKeyStatus();
  }

  function speakText(text) {
    const clean = String(text || '').trim();
    if (!clean || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'en-US';
    window.speechSynthesis.speak(u);
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.panel').forEach((p) => {
      p.classList.toggle('active', p.id === 'panel-' + tabName);
    });
    if (tabName === 'dictionary' && state.dictEntries.length === 0) {
      fetchDictionary(true);
    }
  }

  function sendToTextToAsl(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    $('tts-input').value = clean;
    switchTab('text-to-asl');
    translateAndPlay(clean);
  }

  // --- Init health & PWA ---
  async function initHealth() {
    try {
      const res = await fetch('/healthz');
      const data = await res.json();
      state.dictionaryCount = data.dictionaryCount || 0;
      state.serverProviders = data.providersConfigured || {};
      $('dict-badge').textContent = `${state.dictionaryCount} verified ASL video signs + A–Z live reader`;
      updateProviderKeyStatus();
    } catch {
      $('dict-badge').textContent = 'Offline / connecting…';
    }
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  // --- Tab navigation ---
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // =========================================================================
  // FEATURE B: TEXT -> ASL PLAYER (Real Video Clips + Fingerspelling Fallback)
  // =========================================================================
  const aslVideo = $('asl-video');
  const aslFs = $('asl-fingerspell');
  const aslPlaceholder = $('asl-placeholder');
  const stagePill = $('stage-overlay-pill');
  const stageCaption = $('stage-caption');

  function clearFsTimer() {
    if (state.fsTimer) {
      clearTimeout(state.fsTimer);
      state.fsTimer = null;
    }
  }

  function stopAslPlayer() {
    state.playing = false;
    clearFsTimer();
    aslVideo.pause();
    $('btn-play-pause').textContent = '▶ Play';
  }

  function renderSequenceStrip() {
    const strip = $('sequence-strip');
    strip.innerHTML = '';
    state.sequence.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `seq-token ${item.type}${idx === state.seqIdx ? ' active' : ''}`;
      btn.textContent = item.type === 'video' ? `🎬 ${item.display}` : `✋ ${item.display}`;
      btn.addEventListener('click', () => {
        state.seqIdx = idx;
        state.playing = true;
        playCurrentSequenceItem();
      });
      strip.appendChild(btn);
    });
  }

  function updateTransportButtons() {
    const hasItems = state.sequence.length > 0;
    $('btn-play-pause').disabled = !hasItems;
    $('btn-prev').disabled = !hasItems;
    $('btn-next').disabled = !hasItems;
    $('btn-play-pause').textContent = state.playing ? '⏸ Pause' : '▶ Play';
  }

  function advanceSequence() {
    if (!state.playing) return;
    if (state.seqIdx + 1 < state.sequence.length) {
      state.seqIdx++;
      playCurrentSequenceItem();
    } else if (state.loop && state.sequence.length > 0) {
      state.seqIdx = 0;
      playCurrentSequenceItem();
    } else {
      stopAslPlayer();
    }
  }

  function playFingerspellItem(item) {
    aslVideo.pause();
    aslVideo.classList.add('hidden');
    aslPlaceholder.classList.add('hidden');
    aslFs.classList.remove('hidden');

    stagePill.textContent = 'FINGERSPELLING';
    stagePill.classList.remove('hidden');
    stageCaption.classList.remove('hidden');
    $('caption-word').textContent = item.display.toUpperCase();
    $('caption-meta').textContent = ` • ${item.letters.length} letters`;
    $('caption-source').textContent = 'Illustrated ASL Alphabet';

    let letterIdx = 0;
    const stepMs = Math.round(780 / state.speed);

    function showLetter() {
      const ch = item.letters[letterIdx];
      const rendered = window.ASLFingerspell.render(ch);
      const lettersHtml = item.letters
        .map((l, i) => `<span class="fs-char${i === letterIdx ? ' active' : ''}">${l}</span>`)
        .join('');
      aslFs.innerHTML = `
        ${rendered.svg}
        <div class="fs-word-letters">${lettersHtml}</div>
        <div class="fs-hint">${rendered.hint}</div>
      `;

      if (!state.playing) return;
      clearFsTimer();
      state.fsTimer = setTimeout(() => {
        if (!state.playing) return;
        if (letterIdx + 1 < item.letters.length) {
          letterIdx++;
          showLetter();
        } else {
          advanceSequence();
        }
      }, stepMs);
    }

    showLetter();
  }

  function playVideoItem(item) {
    clearFsTimer();
    aslFs.classList.add('hidden');
    aslPlaceholder.classList.add('hidden');
    aslVideo.classList.remove('hidden');

    stagePill.textContent = 'ASL VIDEO CLIP';
    stagePill.classList.remove('hidden');
    stageCaption.classList.remove('hidden');
    $('caption-word').textContent = item.display;
    $('caption-meta').textContent = item.matchedWord !== item.display.toLowerCase() ? ` (sign: ${item.matchedWord})` : '';
    $('caption-source').textContent = item.attribution || item.source || '';

    aslVideo.src = item.url;
    aslVideo.playbackRate = state.speed;
    aslVideo.currentTime = 0;

    if (state.playing) {
      aslVideo.play().catch(() => {
        // If browser blocks autoplay, fall back gracefully to paused state
        stopAslPlayer();
      });
    }
  }

  function playCurrentSequenceItem() {
    clearFsTimer();
    renderSequenceStrip();
    updateTransportButtons();
    const item = state.sequence[state.seqIdx];
    if (!item) return;
    if (item.type === 'video') playVideoItem(item);
    else playFingerspellItem(item);
  }

  aslVideo.addEventListener('ended', () => {
    if (state.playing) {
      setTimeout(advanceSequence, 220);
    }
  });

  aslVideo.addEventListener('error', () => {
    // Fallback automatically to fingerspelling if a video stream fails to load
    const item = state.sequence[state.seqIdx];
    if (item && item.type === 'video') {
      const letters = item.display.toUpperCase().replace(/[^A-Z0-9]/g, '').split('');
      if (letters.length) {
        playFingerspellItem({ type: 'fingerspell', display: item.display, letters });
      }
    }
  });

  async function translateAndPlay(text) {
    stopAslPlayer();
    try {
      const res = await fetch('/api/translate-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Could not translate text.');
        return;
      }
      state.sequence = data.sequence || [];
      state.seqIdx = 0;
      if (state.sequence.length > 0) {
        state.playing = true;
        playCurrentSequenceItem();
      }
    } catch (err) {
      alert('Network error: ' + err.message);
    }
  }

  $('tts-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('tts-input').value.trim();
    if (text) translateAndPlay(text);
  });

  document.querySelectorAll('.chip[data-sample]').forEach((chip) => {
    chip.addEventListener('click', () => {
      $('tts-input').value = chip.dataset.sample;
      translateAndPlay(chip.dataset.sample);
    });
  });

  $('btn-play-pause').addEventListener('click', () => {
    if (!state.sequence.length) return;
    if (state.playing) {
      stopAslPlayer();
    } else {
      if (state.seqIdx >= state.sequence.length) state.seqIdx = 0;
      state.playing = true;
      playCurrentSequenceItem();
    }
  });

  $('btn-prev').addEventListener('click', () => {
    if (!state.sequence.length) return;
    state.seqIdx = (state.seqIdx - 1 + state.sequence.length) % state.sequence.length;
    playCurrentSequenceItem();
  });

  $('btn-next').addEventListener('click', () => {
    if (!state.sequence.length) return;
    state.seqIdx = (state.seqIdx + 1) % state.sequence.length;
    playCurrentSequenceItem();
  });

  $('sel-speed').addEventListener('change', (e) => {
    state.speed = Number(e.target.value) || 1;
    aslVideo.playbackRate = state.speed;
  });

  $('chk-loop').addEventListener('change', (e) => {
    state.loop = e.target.checked;
  });

  // =========================================================================
  // FEATURE A1: FREE LIVE BROWSER MODE (MediaPipe Hands)
  // =========================================================================
  const liveVideo = $('live-video');
  const liveCanvas = $('live-canvas');
  const liveCtx = liveCanvas.getContext('2d');
  const RING_CIRC = 201.06;

  const HAND_CONNECTIONS = [
    [0,1],[1,2],[2,3],[3,4],
    [0,5],[5,6],[6,7],[7,8],
    [5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],
    [13,17],[17,18],[18,19],[19,20],[0,17]
  ];

  function updateHud(stable, progress) {
    const ring = $('hold-ring');
    const offset = RING_CIRC * (1 - Math.max(0, Math.min(1, progress)));
    ring.style.strokeDashoffset = String(offset);

    if (!stable) {
      $('detected-label').textContent = '—';
      $('detected-kind').textContent = state.liveMode === 'idle' ? 'READY' : 'SEARCHING';
      $('detected-kind').className = 'badge muted';
      $('detected-conf').textContent = '0%';
      return;
    }

    $('detected-label').textContent = stable.label;
    $('detected-kind').textContent = stable.kind === 'sign' ? 'SIGN' : 'LETTER';
    $('detected-kind').className = `badge ${stable.kind}`;
    $('detected-conf').textContent = Math.round(stable.confidence * 100) + '%';
  }

  function appendCommitted(item) {
    const box = $('live-transcript');
    if (item.kind === 'sign') {
      const needsSpace = box.value.length > 0 && !box.value.endsWith(' ');
      box.value += (needsSpace ? ' ' : '') + item.label + ' ';
    } else {
      box.value += item.label;
    }
    box.scrollTop = box.scrollHeight;
  }

  function drawHandSkeleton(landmarks) {
    const w = liveCanvas.width;
    const h = liveCanvas.height;
    liveCtx.clearRect(0, 0, w, h);
    if (!$('chk-skeleton').checked || !landmarks) return;

    liveCtx.lineWidth = 3;
    liveCtx.strokeStyle = '#2dd4bf';
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = landmarks[a];
      const pb = landmarks[b];
      liveCtx.beginPath();
      liveCtx.moveTo(pa.x * w, pa.y * h);
      liveCtx.lineTo(pb.x * w, pb.y * h);
      liveCtx.stroke();
    }

    for (let i = 0; i < landmarks.length; i++) {
      const p = landmarks[i];
      liveCtx.beginPath();
      liveCtx.arc(p.x * w, p.y * h, i % 4 === 0 ? 5.5 : 4, 0, Math.PI * 2);
      liveCtx.fillStyle = i % 4 === 0 ? '#f59e0b' : '#f0fdfa';
      liveCtx.fill();
    }
  }

  function ensureMediaPipeHands() {
    if (state.hands) return state.hands;
    if (typeof window.Hands !== 'function') {
      throw new Error('MediaPipe Hands library is still loading. Please wait a second and try again.');
    }
    const hands = new window.Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
    });
    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.65,
      minTrackingConfidence: 0.6
    });
    hands.onResults((results) => {
      const lms = results.multiHandLandmarks && results.multiHandLandmarks[0];
      if (!lms) {
        liveCtx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
        const out = state.smoother.update(null);
        updateHud(out.stable, out.progress);
        return;
      }
      drawHandSkeleton(lms);
      const motion = state.motionTracker.push(lms);
      const pred = window.ASLClassifier.classifyStatic(lms, motion);
      const out = state.smoother.update(pred);
      updateHud(out.stable, out.progress);
      if (out.committed) {
        appendCommitted(out.committed);
      }
    });
    state.hands = hands;
    return hands;
  }

  function stopLiveMode() {
    if (state.liveRaf) cancelAnimationFrame(state.liveRaf);
    state.liveRaf = 0;
    state.liveMode = 'idle';
    if (state.stream) {
      state.stream.getTracks().forEach((t) => t.stop());
      state.stream = null;
    }
    liveVideo.pause();
    liveVideo.srcObject = null;
    liveVideo.removeAttribute('src');
    liveCtx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
    $('live-placeholder').classList.remove('hidden');
    $('btn-start-cam').textContent = 'Start Camera';
    $('btn-flip-cam').disabled = true;
    $('live-status').textContent = 'Camera stopped.';
    state.motionTracker.reset();
    state.smoother.reset();
    updateHud(null, 0);
  }

  async function processLiveFrame() {
    if (state.liveMode === 'idle') return;
    if (liveVideo.readyState >= 2 && !liveVideo.paused && !state.liveBusy) {
      if (liveCanvas.width !== liveVideo.videoWidth || liveCanvas.height !== liveVideo.videoHeight) {
        liveCanvas.width = liveVideo.videoWidth || 640;
        liveCanvas.height = liveVideo.videoHeight || 480;
      }
      state.liveBusy = true;
      try {
        await state.hands.send({ image: liveVideo });
      } catch {
        // ignore transient frame errors
      } finally {
        state.liveBusy = false;
      }
    }
    state.liveRaf = requestAnimationFrame(processLiveFrame);
  }

  async function startCamera() {
    stopLiveMode();
    $('live-status').textContent = 'Starting camera & loading MediaPipe Hands…';
    try {
      ensureMediaPipeHands();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: state.facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      state.stream = stream;
      state.liveMode = 'camera';
      liveVideo.srcObject = stream;
      const mirror = state.facingMode === 'user';
      liveVideo.classList.toggle('mirrored', mirror);
      liveCanvas.classList.toggle('mirrored', mirror);
      await liveVideo.play();
      $('live-placeholder').classList.add('hidden');
      $('btn-start-cam').textContent = '⏹ Stop Camera';
      $('btn-flip-cam').disabled = false;
      $('live-status').textContent = 'Live tracking active — hold a letter or sign steady to commit.';
      processLiveFrame();
    } catch (err) {
      $('live-status').textContent = 'Camera error: ' + err.message;
    }
  }

  $('btn-start-cam').addEventListener('click', () => {
    if (state.liveMode === 'camera') stopLiveMode();
    else startCamera();
  });

  $('btn-flip-cam').addEventListener('click', () => {
    state.facingMode = state.facingMode === 'user' ? 'environment' : 'user';
    if (state.liveMode === 'camera') startCamera();
  });

  $('live-video-file').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    stopLiveMode();
    $('live-status').textContent = `Loading "${file.name}" for on-device recognition…`;
    try {
      ensureMediaPipeHands();
      const url = URL.createObjectURL(file);
      state.liveMode = 'video';
      liveVideo.classList.remove('mirrored');
      liveCanvas.classList.remove('mirrored');
      liveVideo.src = url;
      liveVideo.loop = false;
      liveVideo.controls = true;
      await liveVideo.play();
      $('live-placeholder').classList.add('hidden');
      $('btn-start-cam').textContent = '⏹ Stop Video';
      $('live-status').textContent = `Tracking uploaded video: ${file.name}`;
      processLiveFrame();
    } catch (err) {
      $('live-status').textContent = 'Video error: ' + err.message;
    }
    e.target.value = '';
  });

  $('sel-hold').addEventListener('change', (e) => {
    state.smoother.holdMs = Number(e.target.value) || 850;
  });

  $('btn-space').addEventListener('click', () => { $('live-transcript').value += ' '; });
  $('btn-backspace').addEventListener('click', () => {
    const el = $('live-transcript');
    el.value = el.value.slice(0, -1);
  });
  $('btn-clear-text').addEventListener('click', () => { $('live-transcript').value = ''; });
  $('btn-speak').addEventListener('click', () => speakText($('live-transcript').value));
  $('btn-live-to-asl').addEventListener('click', () => sendToTextToAsl($('live-transcript').value));

  // =========================================================================
  // FEATURE A2: CLOUD VISION CLIP ANALYSIS
  // =========================================================================
  function updateProviderKeyStatus() {
    const provider = $('sel-provider').value;
    const keys = loadKeys();
    const badge = $('provider-key-status');
    if (keys[provider]) {
      badge.textContent = 'Browser key ready';
      badge.className = 'badge ok';
    } else if (state.serverProviders[provider]) {
      badge.textContent = 'Server key ready';
      badge.className = 'badge ok';
    } else {
      badge.textContent = 'No API key set';
      badge.className = 'badge muted';
    }
  }

  $('sel-provider').addEventListener('change', updateProviderKeyStatus);

  async function extractKeyframesFromBlob(blob, count) {
    const url = URL.createObjectURL(blob);
    const vid = document.createElement('video');
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.src = url;

    await new Promise((resolve, reject) => {
      vid.onloadedmetadata = resolve;
      vid.onerror = () => reject(new Error('Could not decode video file in this browser.'));
    });

    const duration = isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 4;
    const canvas = document.createElement('canvas');
    const maxW = 512;
    const scale = Math.min(1, maxW / (vid.videoWidth || 512));
    canvas.width = Math.max(160, Math.round((vid.videoWidth || 512) * scale));
    canvas.height = Math.max(120, Math.round((vid.videoHeight || 384) * scale));
    const ctx = canvas.getContext('2d');

    const frames = [];
    for (let i = 0; i < count; i++) {
      const t = Math.min(duration - 0.05, Math.max(0, ((i + 0.5) / count) * duration));
      await new Promise((resolve) => {
        vid.onseeked = resolve;
        vid.currentTime = t;
      });
      ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL('image/jpeg', 0.78));
    }

    URL.revokeObjectURL(url);
    return frames;
  }

  function renderClipThumbs(frames) {
    const strip = $('clip-thumbs');
    strip.innerHTML = '';
    frames.forEach((src, i) => {
      const img = document.createElement('img');
      img.src = src;
      img.alt = `Keyframe ${i + 1}`;
      strip.appendChild(img);
    });
    $('btn-analyze-clip').disabled = frames.length === 0;
  }

  $('clip-file-input').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const count = Number($('sel-frame-count').value) || 8;
    $('clip-status').textContent = `Extracting ${count} keyframes from ${file.name}…`;
    try {
      state.clipFrames = await extractKeyframesFromBlob(file, count);
      renderClipThumbs(state.clipFrames);
      $('clip-status').textContent = `Ready: ${state.clipFrames.length} keyframes extracted.`;
    } catch (err) {
      $('clip-status').textContent = 'Error: ' + err.message;
    }
    e.target.value = '';
  });

  // In-browser clip recorder
  $('btn-record-clip').addEventListener('click', async () => {
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      $('clip-status').textContent = 'Video recording is not supported in this browser; please choose a video file instead.';
      return;
    }
    try {
      state.recStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      $('rec-preview').srcObject = state.recStream;
      $('recorder-box').classList.remove('hidden');
      state.recChunks = [];
      state.mediaRecorder = new MediaRecorder(state.recStream);
      state.mediaRecorder.ondataavailable = (ev) => { if (ev.data && ev.data.size) state.recChunks.push(ev.data); };
      state.mediaRecorder.onstop = async () => {
        clearInterval(state.recInterval);
        if (state.recStream) state.recStream.getTracks().forEach((t) => t.stop());
        $('recorder-box').classList.add('hidden');
        const blob = new Blob(state.recChunks, { type: state.mediaRecorder.mimeType || 'video/webm' });
        const count = Number($('sel-frame-count').value) || 8;
        $('clip-status').textContent = 'Extracting keyframes from recording…';
        try {
          state.clipFrames = await extractKeyframesFromBlob(blob, count);
          renderClipThumbs(state.clipFrames);
          $('clip-status').textContent = `Ready: ${state.clipFrames.length} keyframes extracted from recording.`;
        } catch (err) {
          $('clip-status').textContent = 'Error: ' + err.message;
        }
      };
      state.recStart = Date.now();
      state.recInterval = setInterval(() => {
        const s = Math.floor((Date.now() - state.recStart) / 1000);
        $('rec-timer').textContent = `00:${String(s).padStart(2, '0')}`;
        if (s >= 15 && state.mediaRecorder && state.mediaRecorder.state === 'recording') {
          state.mediaRecorder.stop();
        }
      }, 250);
      state.mediaRecorder.start();
    } catch (err) {
      $('clip-status').textContent = 'Could not start camera recorder: ' + err.message;
    }
  });

  $('btn-stop-record').addEventListener('click', () => {
    if (state.mediaRecorder && state.mediaRecorder.state === 'recording') {
      state.mediaRecorder.stop();
    }
  });

  $('btn-analyze-clip').addEventListener('click', async () => {
    if (!state.clipFrames.length) return;
    const provider = $('sel-provider').value;
    const keys = loadKeys();
    const headers = { 'Content-Type': 'application/json' };
    if (keys[provider]) headers['x-api-key'] = keys[provider];

    $('btn-analyze-clip').disabled = true;
    $('clip-status').textContent = `Sending ${state.clipFrames.length} frames to ${provider.toUpperCase()}…`;

    try {
      const res = await fetch('/api/analyze-clip', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          provider,
          frames: state.clipFrames,
          context: $('clip-context').value.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) {
        $('clip-status').textContent = data.error || 'Analysis failed.';
        return;
      }

      $('clip-result-card').classList.remove('hidden');
      $('clip-translation').textContent = data.translation;
      $('clip-conf-badge').textContent = `Confidence: ${data.confidence || 'medium'}`;
      $('clip-conf-badge').className = 'badge sign';
      $('clip-notes').textContent = data.notes ? `Notes: ${data.notes}` : '';

      const glossBox = $('clip-glosses');
      glossBox.innerHTML = '';
      (data.glosses || []).forEach((g) => {
        const div = document.createElement('div');
        div.className = 'gloss-chip';
        div.innerHTML = `<strong>${g.gloss}</strong><span>${g.meaning || ''}</span>`;
        glossBox.appendChild(div);
      });
      $('clip-status').textContent = `Done (${data.model}, ${data.frameCount} frames).`;
    } catch (err) {
      $('clip-status').textContent = 'Request error: ' + err.message;
    } finally {
      $('btn-analyze-clip').disabled = state.clipFrames.length === 0;
    }
  });

  $('btn-clip-speak').addEventListener('click', () => speakText($('clip-translation').textContent));
  $('btn-clip-sign-back').addEventListener('click', () => sendToTextToAsl($('clip-translation').textContent));

  // =========================================================================
  // DICTIONARY BROWSER
  // =========================================================================
  function buildAlphaBar() {
    const bar = $('dict-alpha');
    const letters = ['ALL', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];
    bar.innerHTML = '';
    letters.forEach((ch) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'alpha-btn' + (ch === 'ALL' ? ' active' : '');
      btn.textContent = ch;
      btn.addEventListener('click', () => {
        bar.querySelectorAll('.alpha-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.dictQuery = ch === 'ALL' ? '' : ch.toLowerCase();
        $('dict-search').value = state.dictQuery;
        fetchDictionary(true);
      });
      bar.appendChild(btn);
    });
  }

  async function fetchDictionary(reset = false) {
    if (reset) {
      state.dictOffset = 0;
      state.dictEntries = [];
    }
    const url = `/api/dictionary?q=${encodeURIComponent(state.dictQuery)}&limit=60&offset=${state.dictOffset}`;
    try {
      const res = await fetch(url);
      const data = await res.json();
      state.dictMatched = data.matched || 0;
      state.dictEntries.push(...(data.entries || []));
      state.dictOffset = state.dictEntries.length;
      renderDictionaryGrid(data.total || 0);
    } catch {
      $('dict-summary').textContent = 'Could not load dictionary.';
    }
  }

  function renderDictionaryGrid(total) {
    $('dict-summary').textContent = `Showing ${state.dictEntries.length} of ${state.dictMatched} matching signs (${total} total verified MP4 clips)`;
    const grid = $('dict-grid');
    grid.innerHTML = '';
    state.dictEntries.forEach((entry) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'dict-card';
      card.innerHTML = `<strong>${entry.word}</strong><span>🎬 ${entry.source}</span>`;
      card.addEventListener('click', () => openPreview(entry));
      grid.appendChild(card);
    });
    $('btn-dict-more').classList.toggle('hidden', state.dictEntries.length >= state.dictMatched);
  }

  let searchTimer = null;
  $('dict-search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.dictQuery = e.target.value.trim();
      fetchDictionary(true);
    }, 180);
  });

  $('btn-dict-more').addEventListener('click', () => fetchDictionary(false));

  // Preview dialog
  let previewEntry = null;
  function openPreview(entry) {
    previewEntry = entry;
    $('preview-word').textContent = entry.word.toUpperCase();
    $('preview-attr').textContent = `Source: ${entry.attribution || entry.source}`;
    const vid = $('preview-video');
    vid.src = entry.url;
    vid.play().catch(() => {});
    $('preview-dialog').showModal();
  }

  $('btn-close-preview').addEventListener('click', () => {
    $('preview-video').pause();
    $('preview-dialog').close();
  });

  $('btn-preview-sign').addEventListener('click', () => {
    $('preview-video').pause();
    $('preview-dialog').close();
    if (previewEntry) sendToTextToAsl(previewEntry.word);
  });

  // =========================================================================
  // SETTINGS MODAL
  // =========================================================================
  function openSettings() {
    const keys = loadKeys();
    $('key-gemini').value = keys.gemini || '';
    $('key-openai').value = keys.openai || '';
    $('key-xai').value = keys.xai || '';
    $('settings-dialog').showModal();
  }

  $('btn-settings').addEventListener('click', openSettings);
  $('btn-open-settings-inline').addEventListener('click', openSettings);

  $('btn-save-keys').addEventListener('click', () => {
    saveKeys({
      gemini: $('key-gemini').value.trim(),
      openai: $('key-openai').value.trim(),
      xai: $('key-xai').value.trim()
    });
    $('settings-dialog').close();
  });

  $('btn-clear-keys').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEY);
    $('key-gemini').value = '';
    $('key-openai').value = '';
    $('key-xai').value = '';
    updateProviderKeyStatus();
  });

  // Boot
  buildAlphaBar();
  initHealth();
})();
