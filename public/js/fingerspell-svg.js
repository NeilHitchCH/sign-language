// Crisp illustrated ASL fingerspelling SVG hand cards for A-Z and 0-9
(function (global) {
  'use strict';

  // Spec per character: [thumb, index, middle, ring, pinky, modifier, hint]
  // finger states: 'up', 'curl', 'half', 'side', 'down', 'cross', 'o', 'pinch'
  const CHAR_SPECS = {
    A: { f: ['side', 'curl', 'curl', 'curl', 'curl'], hint: 'Closed fist, thumb rests on side' },
    B: { f: ['across', 'up', 'up', 'up', 'up'], hint: 'Four fingers up together, thumb across palm' },
    C: { f: ['curve', 'curve', 'curve', 'curve', 'curve'], mod: 'c-curve', hint: 'Curved hand forming a C shape' },
    D: { f: ['o', 'up', 'o', 'o', 'o'], hint: 'Index finger up; other fingers touch thumb' },
    E: { f: ['across', 'curl', 'curl', 'curl', 'curl'], mod: 'e-curl', hint: 'Fingertips curled down onto thumb' },
    F: { f: ['pinch', 'pinch', 'up', 'up', 'up'], hint: 'Thumb & index touch; three fingers up' },
    G: { f: ['side', 'side', 'curl', 'curl', 'curl'], mod: 'point-side', hint: 'Index & thumb parallel pointing sideways' },
    H: { f: ['side', 'side', 'side', 'curl', 'curl'], mod: 'two-side', hint: 'Index & middle extended sideways together' },
    I: { f: ['across', 'curl', 'curl', 'curl', 'up'], hint: 'Pinky finger straight up, fist closed' },
    J: { f: ['across', 'curl', 'curl', 'curl', 'up'], mod: 'motion-j', hint: 'Pinky up, trace a J curve downward' },
    K: { f: ['mid-wedge', 'up', 'up-tilt', 'curl', 'curl'], hint: 'Index & middle up in V, thumb between them' },
    L: { f: ['out', 'up', 'curl', 'curl', 'curl'], hint: 'Thumb & index form an L shape' },
    M: { f: ['tuck3', 'curl', 'curl', 'curl', 'curl'], hint: 'Three fingers folded over tucked thumb' },
    N: { f: ['tuck2', 'curl', 'curl', 'curl', 'curl'], hint: 'Two fingers folded over tucked thumb' },
    O: { f: ['o', 'o', 'o', 'o', 'o'], mod: 'o-shape', hint: 'All fingertips touch thumb in an O' },
    P: { f: ['mid-wedge', 'down', 'down', 'curl', 'curl'], mod: 'point-down', hint: 'K handshape angled downward' },
    Q: { f: ['down', 'down', 'curl', 'curl', 'curl'], mod: 'point-down', hint: 'G handshape pointing downward' },
    R: { f: ['across', 'cross', 'cross', 'curl', 'curl'], hint: 'Index & middle fingers crossed' },
    S: { f: ['front', 'curl', 'curl', 'curl', 'curl'], hint: 'Closed fist, thumb wrapped across front' },
    T: { f: ['tuck1', 'curl', 'curl', 'curl', 'curl'], hint: 'Thumb tucked under index finger' },
    U: { f: ['across', 'up-tight', 'up-tight', 'curl', 'curl'], hint: 'Index & middle up pressed together' },
    V: { f: ['across', 'up-v', 'up-v', 'curl', 'curl'], hint: 'Index & middle spread in a V' },
    W: { f: ['across', 'up-v', 'up', 'up-v', 'curl'], hint: 'Index, middle & ring spread in a W' },
    X: { f: ['across', 'hook', 'curl', 'curl', 'curl'], hint: 'Index finger bent like a hook' },
    Y: { f: ['out', 'curl', 'curl', 'curl', 'up'], hint: 'Thumb & pinky extended (hang loose)' },
    Z: { f: ['across', 'up', 'curl', 'curl', 'curl'], mod: 'motion-z', hint: 'Index finger traces a Z in the air' },
    '0': { f: ['o', 'o', 'o', 'o', 'o'], mod: 'o-shape', hint: 'Fingertips touch thumb in a 0' },
    '1': { f: ['across', 'up', 'curl', 'curl', 'curl'], hint: 'Index finger straight up' },
    '2': { f: ['across', 'up-v', 'up-v', 'curl', 'curl'], hint: 'Index & middle in a V' },
    '3': { f: ['out', 'up-v', 'up-v', 'curl', 'curl'], hint: 'Thumb, index & middle extended' },
    '4': { f: ['across', 'up-v', 'up', 'up', 'up-v'], hint: 'Four fingers spread up, thumb tucked' },
    '5': { f: ['out', 'up-v', 'up', 'up', 'up-v'], hint: 'All five fingers spread wide' },
    '6': { f: ['pinch-p', 'up', 'up', 'up', 'pinch-p'], hint: 'Thumb touches pinky; three fingers up' },
    '7': { f: ['pinch-r', 'up', 'up', 'pinch-r', 'up'], hint: 'Thumb touches ring finger' },
    '8': { f: ['pinch-m', 'up', 'pinch-m', 'up', 'up'], hint: 'Thumb touches middle finger' },
    '9': { f: ['pinch', 'pinch', 'up', 'up', 'up'], hint: 'Thumb touches index; three fingers up' }
  };

  function fingerPath(idx, state) {
    // Base x positions for index(0), middle(1), ring(2), pinky(3)
    const xs = [74, 96, 118, 138];
    const heights = [76, 84, 78, 62];
    const x = xs[idx];
    const h = heights[idx];
    const baseY = 122;

    if (state === 'up' || state === 'up-tight') {
      const dx = state === 'up-tight' ? (idx === 0 ? 4 : -4) : 0;
      return `<rect x="${x - 8 + dx}" y="${baseY - h}" width="16" height="${h + 8}" rx="8" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'up-v') {
      const angle = idx === 0 ? -12 : idx === 1 ? 10 : idx === 2 ? 12 : 18;
      return `<rect x="${x - 8}" y="${baseY - h}" width="16" height="${h + 8}" rx="8" transform="rotate(${angle} ${x} ${baseY})" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'up-tilt') {
      return `<rect x="${x - 8}" y="${baseY - h + 6}" width="16" height="${h}" rx="8" transform="rotate(18 ${x} ${baseY})" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'cross') {
      const angle = idx === 0 ? 11 : -11;
      const dx = idx === 0 ? 7 : -7;
      return `<rect x="${x - 8 + dx}" y="${baseY - h + 4}" width="16" height="${h + 4}" rx="8" transform="rotate(${angle} ${x} ${baseY})" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'hook') {
      return `<path d="M ${x - 7} ${baseY + 4} L ${x - 7} ${baseY - 46} Q ${x - 7} ${baseY - 64} ${x + 12} ${baseY - 58} L ${x + 18} ${baseY - 42} L ${x + 4} ${baseY - 38} L ${x + 8} ${baseY + 4} Z" fill="#fef3c7" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>`;
    }
    if (state === 'side') {
      const sy = 96 + idx * 18;
      return `<rect x="34" y="${sy}" width="64" height="16" rx="8" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'down') {
      return `<rect x="${x - 8}" y="${baseY + 2}" width="16" height="58" rx="8" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'pinch' || state === 'pinch-m' || state === 'pinch-r' || state === 'pinch-p' || state === 'o') {
      return `<path d="M ${x - 7} ${baseY} Q ${x - 14} ${baseY - 26} ${x - 2} ${baseY - 30} Q ${x + 10} ${baseY - 26} ${x + 7} ${baseY} Z" fill="#fde68a" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'curve') {
      return `<path d="M ${x - 7} ${baseY} Q ${x - 20} ${baseY - 48} ${x - 30} ${baseY - 40}" fill="none" stroke="#fef3c7" stroke-width="15" stroke-linecap="round"/><path d="M ${x - 7} ${baseY} Q ${x - 20} ${baseY - 48} ${x - 30} ${baseY - 40}" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>`;
    }
    // Default curled knuckle
    return `<rect x="${x - 9}" y="${baseY - 18}" width="18" height="32" rx="9" fill="#fde68a" stroke="#0f172a" stroke-width="3"/>`;
  }

  function thumbPath(state) {
    if (state === 'out') {
      return `<rect x="30" y="128" width="46" height="17" rx="8.5" transform="rotate(-28 66 136)" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'side') {
      return `<rect x="50" y="96" width="17" height="44" rx="8.5" transform="rotate(-8 58 118)" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'front') {
      return `<rect x="64" y="114" width="60" height="17" rx="8.5" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'across') {
      return `<rect x="66" y="122" width="52" height="16" rx="8" transform="rotate(-8 92 130)" fill="#fde68a" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'mid-wedge') {
      return `<rect x="76" y="96" width="16" height="44" rx="8" transform="rotate(14 84 118)" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'tuck1' || state === 'tuck2' || state === 'tuck3') {
      const tx = state === 'tuck1' ? 80 : state === 'tuck2' ? 98 : 116;
      return `<circle cx="${tx}" cy="126" r="9" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    if (state === 'o' || state === 'pinch' || state === 'pinch-m' || state === 'pinch-r' || state === 'pinch-p' || state === 'curve') {
      return `<path d="M 64 148 Q 42 126 68 106" fill="none" stroke="#fef3c7" stroke-width="15" stroke-linecap="round"/><path d="M 64 148 Q 42 126 68 106" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>`;
    }
    if (state === 'down') {
      return `<rect x="52" y="132" width="16" height="44" rx="8" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>`;
    }
    return `<rect x="56" y="118" width="42" height="16" rx="8" fill="#fde68a" stroke="#0f172a" stroke-width="3"/>`;
  }

  function motionOverlay(mod) {
    if (mod === 'motion-j') {
      return `<path d="M 156 76 L 156 126 Q 156 150 132 146" fill="none" stroke="#2dd4bf" stroke-width="4" stroke-dasharray="6 4" stroke-linecap="round"/>
              <polygon points="124,145 136,138 135,152" fill="#2dd4bf"/>`;
    }
    if (mod === 'motion-z') {
      return `<path d="M 50 42 L 106 42 L 56 80 L 112 80" fill="none" stroke="#2dd4bf" stroke-width="4" stroke-dasharray="6 4" stroke-linecap="round" stroke-linejoin="round"/>
              <polygon points="118,80 106,73 106,87" fill="#2dd4bf"/>`;
    }
    if (mod === 'c-curve') {
      return `<path d="M 122 68 C 72 68 62 152 122 152" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-dasharray="5 5" opacity="0.7"/>`;
    }
    if (mod === 'o-shape') {
      return `<ellipse cx="94" cy="112" rx="28" ry="26" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-dasharray="5 5" opacity="0.7"/>`;
    }
    return '';
  }

  function renderFingerspellSvg(char) {
    const key = String(char || '').toUpperCase();
    const spec = CHAR_SPECS[key] || CHAR_SPECS.A;
    const [thumb, i, m, r, p] = spec.f;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 210" class="fs-svg" role="img" aria-label="ASL fingerspelling letter ${key}">
      <defs>
        <radialGradient id="fsBg-${key}" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </radialGradient>
      </defs>
      <rect width="210" height="210" rx="24" fill="url(#fsBg-${key})"/>
      <!-- Wrist -->
      <rect x="82" y="162" width="48" height="36" rx="14" fill="#fde68a" stroke="#0f172a" stroke-width="3"/>
      <!-- Fingers behind palm -->
      ${fingerPath(0, i)}
      ${fingerPath(1, m)}
      ${fingerPath(2, r)}
      ${fingerPath(3, p)}
      <!-- Palm -->
      <rect x="64" y="114" width="84" height="62" rx="24" fill="#fef3c7" stroke="#0f172a" stroke-width="3"/>
      <!-- Thumb in front -->
      ${thumbPath(thumb)}
      ${motionOverlay(spec.mod)}
      <!-- Letter badge -->
      <rect x="148" y="14" width="48" height="48" rx="14" fill="#0f766e" stroke="#2dd4bf" stroke-width="2"/>
      <text x="172" y="47" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" fill="#f0fdfa">${key}</text>
    </svg>`;

    return { char: key, svg, hint: spec.hint };
  }

  global.ASLFingerspell = {
    render: renderFingerspellSvg,
    specs: CHAR_SPECS
  };
})(typeof window !== 'undefined' ? window : globalThis);
