// Geometric & motion-aware ASL Fingerspelling (A-Z) + Starter Everyday Signs classifier
// Works directly on MediaPipe Hands 21 landmarks (normalized 0..1 coordinates).
(function (global) {
  'use strict';

  function dist(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = (a.z || 0) - (b.z || 0);
    return Math.hypot(dx, dy, dz * 0.5);
  }

  function dist2D(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function angle(a, b, c) {
    const abx = a.x - b.x, aby = a.y - b.y;
    const cbx = c.x - b.x, cby = c.y - b.y;
    const dot = abx * cbx + aby * cby;
    const mag = Math.hypot(abx, aby) * Math.hypot(cbx, cby) || 1e-6;
    const cos = Math.max(-1, Math.min(1, dot / mag));
    return Math.acos(cos) * (180 / Math.PI);
  }

  // Analyze individual finger states relative to palm scale
  function analyzeHand(lm) {
    const wrist = lm[0];
    const palmSize = Math.max(dist2D(wrist, lm[9]), 0.04);

    // Finger angles at PIP joints (straight ~ 165-180, curled < 115)
    const indexAng = angle(lm[5], lm[6], lm[8]);
    const middleAng = angle(lm[9], lm[10], lm[12]);
    const ringAng = angle(lm[13], lm[14], lm[16]);
    const pinkyAng = angle(lm[17], lm[18], lm[20]);
    const thumbAng = angle(lm[2], lm[3], lm[4]);

    // Tip-to-wrist vs MCP-to-wrist ratios
    const ext = {
      thumb: dist2D(lm[4], lm[17]) / palmSize > 1.02 && thumbAng > 142,
      index: indexAng > 150 && dist2D(lm[8], wrist) > dist2D(lm[6], wrist) * 1.08,
      middle: middleAng > 150 && dist2D(lm[12], wrist) > dist2D(lm[10], wrist) * 1.08,
      ring: ringAng > 148 && dist2D(lm[16], wrist) > dist2D(lm[14], wrist) * 1.06,
      pinky: pinkyAng > 148 && dist2D(lm[20], wrist) > dist2D(lm[18], wrist) * 1.05
    };

    const curled = {
      index: indexAng < 120 || dist2D(lm[8], wrist) < dist2D(lm[6], wrist) * 1.03,
      middle: middleAng < 120 || dist2D(lm[12], wrist) < dist2D(lm[10], wrist) * 1.03,
      ring: ringAng < 120 || dist2D(lm[16], wrist) < dist2D(lm[14], wrist) * 1.03,
      pinky: pinkyAng < 120 || dist2D(lm[20], wrist) < dist2D(lm[18], wrist) * 1.03
    };

    const hookedIndex = indexAng >= 85 && indexAng <= 148 && dist2D(lm[8], wrist) > dist2D(lm[5], wrist) * 1.05;

    // Pairwise distances normalized by palmSize
    const dThumbIndex = dist2D(lm[4], lm[8]) / palmSize;
    const dThumbMiddle = dist2D(lm[4], lm[12]) / palmSize;
    const dThumbRing = dist2D(lm[4], lm[16]) / palmSize;
    const dThumbPinky = dist2D(lm[4], lm[20]) / palmSize;
    const dIndexMiddle = dist2D(lm[8], lm[12]) / palmSize;
    const dMiddleRing = dist2D(lm[12], lm[16]) / palmSize;
    const dRingPinky = dist2D(lm[16], lm[20]) / palmSize;

    // Orientation vectors
    const palmDx = lm[9].x - wrist.x;
    const palmDy = lm[9].y - wrist.y;
    const indexDx = lm[8].x - lm[5].x;
    const indexDy = lm[8].y - lm[5].y;

    const pointingUp = palmDy < -0.05 && Math.abs(palmDy) > Math.abs(palmDx) * 0.9;
    const pointingDown = palmDy > 0.05 && Math.abs(palmDy) > Math.abs(palmDx) * 0.9;
    const pointingSide = Math.abs(indexDx) > Math.abs(indexDy) * 1.35;
    const indexDown = indexDy > 0.04 && Math.abs(indexDy) > Math.abs(indexDx) * 1.1;

    return {
      palmSize,
      ext,
      curled,
      hookedIndex,
      angles: { thumbAng, indexAng, middleAng, ringAng, pinkyAng },
      dThumbIndex,
      dThumbMiddle,
      dThumbRing,
      dThumbPinky,
      dIndexMiddle,
      dMiddleRing,
      dRingPinky,
      pointingUp,
      pointingDown,
      pointingSide,
      indexDown,
      wrist,
      lm
    };
  }

  // Classify static ASL fingerspelling letter (A-Z) + static everyday signs
  function classifyStatic(lm, motion) {
    const h = analyzeHand(lm);
    const { ext, curled, dThumbIndex, dThumbMiddle, dThumbRing, dIndexMiddle, dMiddleRing, dRingPinky } = h;
    const upCount = [ext.index, ext.middle, ext.ring, ext.pinky].filter(Boolean).length;

    // --- 1. Motion-assisted starter everyday signs (clearly labeled as signs) ---
    if (motion) {
      // HELLO: open 5-hand waving side-to-side near upper/mid frame
      if (upCount === 4 && ext.thumb && motion.oscillationsX >= 2 && motion.spanX > 0.07) {
        return { label: 'HELLO', kind: 'sign', confidence: 0.88 };
      }
      // THANK YOU: flat B-hand moving forward/downward from upper frame
      if (upCount === 4 && !ext.thumb && motion.dy > 0.08 && motion.startY < 0.55) {
        return { label: 'THANK YOU', kind: 'sign', confidence: 0.82 };
      }
      // PLEASE: flat open hand moving in a small circular motion in chest area
      if (upCount === 4 && motion.circular && motion.meanY > 0.42) {
        return { label: 'PLEASE', kind: 'sign', confidence: 0.80 };
      }
      // YES: closed fist nodding up and down
      if (upCount === 0 && motion.oscillationsY >= 2 && motion.spanY > 0.05) {
        return { label: 'YES', kind: 'sign', confidence: 0.84 };
      }
      // J: pinky extended moving downward in a J curve
      if (!ext.index && !ext.middle && !ext.ring && ext.pinky && motion.dy > 0.06 && motion.spanX > 0.03) {
        return { label: 'J', kind: 'letter', confidence: 0.83 };
      }
      // Z: index extended tracing a Z (horizontal + diagonal + horizontal)
      if (ext.index && !ext.middle && !ext.ring && !ext.pinky && motion.oscillationsX >= 2 && motion.dy > 0.04) {
        return { label: 'Z', kind: 'letter', confidence: 0.82 };
      }
    }

    // --- 2. Distinct static everyday signs ---
    // I LOVE YOU: thumb + index + pinky extended, middle & ring curled
    if (ext.thumb && ext.index && !ext.middle && !ext.ring && ext.pinky) {
      return { label: 'I LOVE YOU', kind: 'sign', confidence: 0.92 };
    }

    // GOOD (Thumbs up): thumb up high above wrist, all 4 fingers curled
    if (upCount === 0 && ext.thumb && lm[4].y < lm[3].y && lm[4].y < lm[5].y - h.palmSize * 0.15) {
      return { label: 'GOOD', kind: 'sign', confidence: 0.88 };
    }

    // STOP / OPEN PALM: all 5 fingers spread upright and held still
    if (upCount === 4 && ext.thumb && h.pointingUp && dIndexMiddle > 0.24 && dRingPinky > 0.22) {
      return { label: 'STOP', kind: 'sign', confidence: 0.82 };
    }

    // --- 3. Fingerspelling A-Z ---

    // F / OK: thumb & index touching in a circle, middle + ring + pinky extended
    if (!ext.index && ext.middle && ext.ring && ext.pinky && dThumbIndex < 0.36) {
      return { label: 'F', kind: 'letter', confidence: 0.88, altSign: 'OK' };
    }

    // B: 4 fingers straight up together, thumb folded across palm
    if (upCount === 4 && !ext.thumb && dIndexMiddle < 0.28 && dMiddleRing < 0.28) {
      return { label: 'B', kind: 'letter', confidence: 0.90 };
    }

    // W: index, middle, ring extended; pinky curled
    if (ext.index && ext.middle && ext.ring && !ext.pinky) {
      return { label: 'W', kind: 'letter', confidence: 0.90 };
    }

    // Y: thumb + pinky extended, others curled
    if (ext.thumb && !ext.index && !ext.middle && !ext.ring && ext.pinky) {
      return { label: 'Y', kind: 'letter', confidence: 0.91 };
    }

    // I: only pinky extended
    if (!ext.thumb && !ext.index && !ext.middle && !ext.ring && ext.pinky) {
      return { label: 'I', kind: 'letter', confidence: 0.90 };
    }

    // L: thumb out + index up, others curled
    if (ext.thumb && ext.index && !ext.middle && !ext.ring && !ext.pinky && !h.pointingSide && !h.indexDown) {
      return { label: 'L', kind: 'letter', confidence: 0.91 };
    }

    // Q: index & thumb pointing downward
    if (h.indexDown && !ext.middle && !ext.ring && !ext.pinky && dThumbIndex < 0.55) {
      return { label: 'Q', kind: 'letter', confidence: 0.82 };
    }

    // P: index & middle pointing downward
    if (h.pointingDown && ext.index && ext.middle && !ext.ring && !ext.pinky) {
      return { label: 'P', kind: 'letter', confidence: 0.82 };
    }

    // G: index pointing sideways, middle/ring/pinky curled
    if (h.pointingSide && ext.index && !ext.middle && !ext.ring && !ext.pinky) {
      return { label: 'G', kind: 'letter', confidence: 0.85 };
    }

    // H: index + middle pointing sideways together
    if (h.pointingSide && ext.index && ext.middle && !ext.ring && !ext.pinky) {
      return { label: 'H', kind: 'letter', confidence: 0.86 };
    }

    // Two-finger upright letters: R, U, V, K
    if (ext.index && ext.middle && !ext.ring && !ext.pinky) {
      // Crossed fingers -> R
      const crossed = (lm[8].x - lm[12].x) * (lm[5].x - lm[9].x) < 0 || dIndexMiddle < 0.14;
      if (crossed && dIndexMiddle < 0.18) {
        return { label: 'R', kind: 'letter', confidence: 0.83 };
      }
      // K: thumb tip wedged up between index & middle MCPs
      const thumbBetween = lm[4].y < lm[5].y && dThumbMiddle < 0.55 && dIndexMiddle > 0.20;
      if (thumbBetween) {
        return { label: 'K', kind: 'letter', confidence: 0.83 };
      }
      // U: index & middle pressed together
      if (dIndexMiddle < 0.24) {
        return { label: 'U', kind: 'letter', confidence: 0.87 };
      }
      // V: index & middle spread apart
      return { label: 'V', kind: 'letter', confidence: 0.90 };
    }

    // D: index straight up, thumb touches middle/ring tips
    if (ext.index && !ext.middle && !ext.ring && !ext.pinky) {
      if (dThumbMiddle < 0.45) {
        return { label: 'D', kind: 'letter', confidence: 0.88 };
      }
      return { label: 'D', kind: 'letter', confidence: 0.80 };
    }

    // X: index hooked, others curled
    if (h.hookedIndex && curled.middle && curled.ring && curled.pinky && dThumbIndex > 0.35) {
      return { label: 'X', kind: 'letter', confidence: 0.82 };
    }

    // NO (sign): index + middle tips tapping thumb tip, ring & pinky curled
    if (!ext.ring && !ext.pinky && dThumbIndex < 0.30 && dThumbMiddle < 0.34 && h.angles.indexAng > 110) {
      return { label: 'NO', kind: 'sign', confidence: 0.80 };
    }

    // O: all fingertips touching thumb in a round O
    if (dThumbIndex < 0.32 && dThumbMiddle < 0.36 && dThumbRing < 0.45 && h.angles.indexAng > 95) {
      return { label: 'O', kind: 'letter', confidence: 0.85 };
    }

    // C: curved hand (semi-bent fingers, clear gap between thumb and index)
    if (
      h.angles.indexAng > 100 && h.angles.indexAng < 160 &&
      h.angles.middleAng > 100 && h.angles.middleAng < 160 &&
      dThumbIndex >= 0.34 && dThumbIndex <= 0.95 &&
      dIndexMiddle < 0.35
    ) {
      return { label: 'C', kind: 'letter', confidence: 0.83 };
    }

    // Fist-family letters: A, E, S, T, N, M
    if (curled.index && curled.middle && curled.ring && curled.pinky) {
      const thumbTipX = lm[4].x;
      const idxMcpX = lm[5].x;
      const midMcpX = lm[9].x;
      const ringMcpX = lm[13].x;
      const pinkyMcpX = lm[17].x;
      const handRight = idxMcpX < pinkyMcpX; // orientation in frame

      // E: fingertips resting high/curled above thumb with thumb tucked across palm
      if (dThumbIndex < 0.32 && dThumbMiddle < 0.34 && lm[4].y > lm[8].y) {
        return { label: 'E', kind: 'letter', confidence: 0.80 };
      }

      // A: thumb resting upright beside index knuckle (outside fist)
      const thumbOutside = handRight ? thumbTipX < idxMcpX + 0.02 : thumbTipX > idxMcpX - 0.02;
      if (thumbOutside && lm[4].y < lm[6].y + 0.04) {
        return { label: 'A', kind: 'letter', confidence: 0.86 };
      }

      // T: thumb tip peeking between index & middle
      const betweenIdxMid = handRight
        ? thumbTipX >= idxMcpX && thumbTipX <= midMcpX
        : thumbTipX <= idxMcpX && thumbTipX >= midMcpX;
      if (betweenIdxMid && lm[4].y < lm[6].y + 0.03) {
        return { label: 'T', kind: 'letter', confidence: 0.78 };
      }

      // N: thumb between middle & ring
      const betweenMidRing = handRight
        ? thumbTipX > midMcpX && thumbTipX <= ringMcpX
        : thumbTipX < midMcpX && thumbTipX >= ringMcpX;
      if (betweenMidRing && lm[4].y > lm[10].y - 0.02) {
        return { label: 'N', kind: 'letter', confidence: 0.75 };
      }

      // M: thumb tucked far across past ring knuckle
      const pastRing = handRight ? thumbTipX > ringMcpX : thumbTipX < ringMcpX;
      if (pastRing && lm[4].y > lm[14].y - 0.02) {
        return { label: 'M', kind: 'letter', confidence: 0.75 };
      }

      // S: thumb wrapped across the front of the fist
      return { label: 'S', kind: 'letter', confidence: 0.84 };
    }

    return null;
  }

  // Tracks wrist & fingertip motion over a short sliding window (~15 frames)
  class MotionTracker {
    constructor(maxFrames = 18) {
      this.maxFrames = maxFrames;
      this.history = [];
    }

    reset() {
      this.history = [];
    }

    push(lm) {
      const now = performance.now();
      this.history.push({ t: now, x: lm[0].x, y: lm[0].y, ix: lm[8].x, iy: lm[8].y });
      if (this.history.length > this.maxFrames) this.history.shift();
      return this.summary();
    }

    summary() {
      if (this.history.length < 6) return null;
      const xs = this.history.map(p => p.x);
      const ys = this.history.map(p => p.y);
      const spanX = Math.max(...xs) - Math.min(...xs);
      const spanY = Math.max(...ys) - Math.min(...ys);
      const dx = xs[xs.length - 1] - xs[0];
      const dy = ys[ys.length - 1] - ys[0];
      const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;

      let oscillationsX = 0;
      let lastDirX = 0;
      let oscillationsY = 0;
      let lastDirY = 0;

      for (let i = 1; i < this.history.length; i++) {
        const vx = this.history[i].x - this.history[i - 1].x;
        const vy = this.history[i].y - this.history[i - 1].y;
        if (Math.abs(vx) > 0.012) {
          const dir = vx > 0 ? 1 : -1;
          if (lastDirX && dir !== lastDirX) oscillationsX++;
          lastDirX = dir;
        }
        if (Math.abs(vy) > 0.012) {
          const dir = vy > 0 ? 1 : -1;
          if (lastDirY && dir !== lastDirY) oscillationsY++;
          lastDirY = dir;
        }
      }

      const circular = spanX > 0.045 && spanY > 0.045 && oscillationsX >= 1 && oscillationsY >= 1;

      return {
        spanX,
        spanY,
        dx,
        dy,
        startY: ys[0],
        meanY,
        oscillationsX,
        oscillationsY,
        circular
      };
    }
  }

  // Sliding-window debouncer with hold-to-commit progress ring (0..1)
  class SignSmoother {
    constructor(opts = {}) {
      this.holdMs = opts.holdMs || 850;
      this.cooldownMs = opts.cooldownMs || 950;
      this.windowSize = opts.windowSize || 7;
      this.votes = [];
      this.currentLabel = null;
      this.currentKind = null;
      this.holdStart = 0;
      this.lastCommitted = { label: null, at: 0 };
    }

    reset() {
      this.votes = [];
      this.currentLabel = null;
      this.currentKind = null;
      this.holdStart = 0;
    }

    update(prediction) {
      const now = performance.now();
      if (!prediction) {
        this.votes.push(null);
        if (this.votes.length > this.windowSize) this.votes.shift();
        const nonNull = this.votes.filter(Boolean).length;
        if (nonNull === 0) {
          this.currentLabel = null;
          this.holdStart = 0;
        }
        return { stable: null, progress: 0, committed: null };
      }

      this.votes.push(prediction);
      if (this.votes.length > this.windowSize) this.votes.shift();

      // Majority vote
      const counts = new Map();
      for (const v of this.votes) {
        if (!v) continue;
        const entry = counts.get(v.label) || { count: 0, confSum: 0, kind: v.kind };
        entry.count++;
        entry.confSum += v.confidence;
        counts.set(v.label, entry);
      }

      let bestLabel = null;
      let best = null;
      for (const [label, data] of counts.entries()) {
        if (!best || data.count > best.count) {
          bestLabel = label;
          best = data;
        }
      }

      if (!best || best.count < Math.ceil(this.windowSize * 0.5)) {
        return { stable: null, progress: 0, committed: null };
      }

      const stable = {
        label: bestLabel,
        kind: best.kind,
        confidence: Math.round((best.confSum / best.count) * 100) / 100
      };

      if (this.currentLabel !== bestLabel) {
        this.currentLabel = bestLabel;
        this.currentKind = best.kind;
        this.holdStart = now;
      }

      const elapsed = now - this.holdStart;
      const progress = Math.min(1, elapsed / this.holdMs);
      let committed = null;

      const inCooldown = this.lastCommitted.label === bestLabel && (now - this.lastCommitted.at) < this.cooldownMs;
      if (progress >= 1 && !inCooldown) {
        committed = stable;
        this.lastCommitted = { label: bestLabel, at: now };
        this.holdStart = now + 250; // pause ring briefly after commit
      }

      return { stable, progress, committed };
    }
  }

  global.ASLClassifier = {
    classifyStatic,
    MotionTracker,
    SignSmoother
  };
})(typeof window !== 'undefined' ? window : globalThis);
