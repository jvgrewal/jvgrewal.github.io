// An endless ASCII range, seen as if from a passing train: near hills move faster than far
// ones. It starts from the ridges below, then continues with new ones in the same style.
// With reduced motion it stays on that first view.
(() => {
  const canvas = document.querySelector('.mountains');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const hash = (n) => {
    let h = Math.imul(n ^ 0x65ab7, 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = x => {
    const i = Math.floor(x), f = x-i;
    return (1-f)*hash(i) + f*hash(i+1) - .5;
  };
  const ranges = [
    [[0,.54],[.08,.77],[.12,.68],[.17,.79],[.24,.52],[.31,.73],[.35,.63],[.39,.68],[.47,.42],[.54,.65],[.58,.58],[.66,.82],[.7,.77],[.74,.6],[.8,.78],[.87,.46],[.95,.71],[1,.62]],
    [[0,.50],[.06,.40],[.14,.65],[.166,.61],[.225,.94],[.246,.83],[.265,.80],[.34,.45],[.375,.55],[.46,.28],[.52,.43],[.55,.37],[.61,.59],[.635,.56],[.68,.71],[.71,.65],[.766,.88],[.79,.82],[.84,.52],[.88,.59],[.95,.34],[1,.51]],
    [[0,.36],[.08,.22],[.15,.32],[.22,.17],[.295,.31],[.33,.24],[.4,.16],[.47,.24],[.54,.14],[.62,.27],[.69,.18],[.76,.26],[.83,.17],[.91,.33],[.94,.29],[1,.43]]
  ];
  const SPEED = [5, 12, 21]; // px per second, far to near
  const PIECE = 48; // columns drawn at a time
  const ramp = '  ..::-=~+*xX#%@';
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // Neighboring stretches meet at these heights; the first stretch keeps its own ends.
  const meet = (k, n) => n === 0 ? ranges[k][0][1] : n === 1 ? ranges[k][ranges[k].length - 1][1] : [.58, .5, .4][k];

  // Stretch n of ridge k. Stretch 0 is the original; the rest move, resize and sometimes
  // mirror its peaks, so the range never repeats but always looks like itself.
  const stretches = new Map();
  function stretch(k, n) {
    if (n === 0) return ranges[k];
    const key = `${k}:${n}`;
    if (stretches.has(key)) return stretches.get(key);
    const base = [.42, .28, .14][k], limit = [.84, .92, .36][k];
    const mirrored = hash(n * 577 + k * 41) > .5;
    const from = mirrored ? ranges[k].map(([x, y]) => [1 - x, y]).reverse() : ranges[k];
    const end = from.length - 1;
    const points = from.map(([x, y], i) => {
      if (i === 0) return [0, meet(k, n)];
      if (i === end) return [1, meet(k, n + 1)];
      const slide = (hash(n * 911 + k * 77 + i * 13) - .5) * .62;
      const room = slide < 0 ? x - from[i - 1][0] : from[i + 1][0] - x;
      const size = .78 + .62 * (noise(i / 2.6 + n * 17.3 + k * 5) + .5);
      return [x + slide * room, Math.min(limit, base + (y - base) * size)];
    });
    if (k === 1) {
      // Every stretch keeps at least one real summit.
      const top = points.reduce((best, point, i) => point[1] > points[best][1] ? i : best, 1);
      if (points[top][1] < .84) points[top][1] = .84 + .07 * hash(n * 37);
    }
    if (stretches.size > 24) stretches.clear();
    stretches.set(key, points);
    return points;
  }

  let view = null, shown = true, frame = null, last = 0, time = 0, speed = 0, drawn = '';

  function measure() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) { view = null; return; }
    const dpr = Math.min(devicePixelRatio, 2);
    const ink = getComputedStyle(canvas).color;
    // An initial ResizeObserver callback must not clear a freshly drawn frame.
    if (view && view.w === w && view.h === h && view.dpr === dpr && view.ink === ink) return;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const size = w < 520 ? 7.5 : Math.min(11, Math.max(9, h / 30));
    const cols = Math.ceil(w / (size * .60)), rows = Math.ceil(h / (size * .91));
    view = {
      w, h, dpr, size, rows, dx: w / cols, dy: h / rows,
      span: Math.min(w, Math.max(1440, h * 5.5)), // width of one stretch
      pace: Math.max(.55, Math.min(1, w / 1100)), // gentler on narrow screens
      ink,
      ridges: ranges.map(() => ({heights: new Map(), pieces: new Map()}))
    };
    drawn = '';
    draw();
  }

  // Height of ridge k at any column of the endless range.
  function height(k, i) {
    const {heights} = view.ridges[k];
    let value = heights.get(i);
    if (value === undefined) {
      const x = .5 + ((i + .5) * view.dx - view.w / 2) / view.span;
      const n = Math.floor(x), points = stretch(k, n), p = i + .5 + 111 * k;
      let j = 1;
      while (j < points.length - 1 && points[j][0] < x - n) j++;
      const [a, ha] = points[j - 1], [b, hb] = points[j];
      value = ha + (hb - ha) * (x - n - a) / (b - a) + .087 * noise(p / 5) + .048 * noise(p / 2) + .036 * noise(p);
      if (heights.size > 4000) heights.clear();
      heights.set(i, value);
    }
    return value;
  }

  // Draw one piece of a ridge, once. Scrolling only moves finished pieces.
  function piece(k, s) {
    const {pieces} = view.ridges[k];
    if (pieces.has(s)) return pieces.get(s);
    const {h, dpr, dx, dy, rows, size, ink} = view;
    const at = j => height(k, Math.round(j));
    const margin = 4, sheet = document.createElement('canvas');
    // Start on a whole pixel so the characters stay sharp.
    const left = Math.floor(s * PIECE * dx) - margin;
    sheet.width = Math.ceil((PIECE * dx + 2 * margin + 1) * dpr); sheet.height = canvas.height;
    const pen = sheet.getContext('2d');
    pen.scale(dpr, dpr);
    pen.font = size + 'px Menlo, monospace';
    pen.textAlign = 'center'; pen.textBaseline = 'middle';
    pen.fillStyle = ink;
    const outline = [];
    for (let i = s * PIECE; i < (s + 1) * PIECE; i++) {
      const crest = at(i);
      let r = 0;
      for (; r < rows && crest >= (r + .5) / rows; r++) {
        const depth = (crest - (r + .5) / rows) * rows;
        const t = hash(239 * r + 1973 * i), u = hash(859 * i + 17 * r);
        const tilt = noise(i / 17 + 7 * k) * .9 + .35;
        const q = i + depth * tilt + noise(r / 3 + i / 8) * 2;
        const slope = (at(q + 3) - at(q - 3)) * rows / 5;
        const fold = noise(q / 3 + 71 * k) + noise(q / 7 + 19 * k) * .8;
        let shade = .39 - .5 * slope + .48 * fold + .25 * (t - .5);
        if (k === 2) shade = .52 + .34 * fold + .2 * u - .18 * slope;
        shade = Math.min(.99, Math.max(0, shade));
        let char = ramp[Math.floor(shade * ramp.length)];
        if (depth < 1) char = at(i + 1) - at(i - 1) > .035 ? '/' : at(i - 1) - at(i + 1) > .035 ? '\\' : u > .5 ? '^' : '-';
        else if (shade < .42 && u > .65) char = slope > 0 ? '/' : '\\';
        const fade = Math.max(0, 1 - depth / (rows * (k === 2 ? .46 : .67)));
        if (char === ' ' || !fade) continue;
        pen.globalAlpha = [.32, .79, .6][k] * fade * (.75 + .25 * u);
        pen.fillText(char, (i + .5) * dx - left, h - (r + .5) * dy);
      }
      outline.push([i * dx - left, r * dy]);
    }
    const result = {sheet, left, outline};
    pieces.set(s, result);
    return result;
  }

  // Stack the ridges far to near; each one hides what stands behind it.
  function draw() {
    const {w, h, dpr, dx, pace, ridges} = view;
    const offsets = SPEED.map(speed => Math.round(time * speed * pace * dpr));
    const key = offsets.join();
    if (key === drawn) return;
    drawn = key;
    const wide = PIECE * dx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    offsets.forEach((offset, k) => {
      const first = Math.floor((offset / dpr - 8) / wide), final = Math.floor((offset / dpr + w + 8) / wide);
      for (const s of ridges[k].pieces.keys()) if (s < first) ridges[k].pieces.delete(s);
      const parts = [];
      for (let s = first; s <= final; s++) parts.push(piece(k, s));
      if (k) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        for (const {left, outline} of parts) for (const [x, tall] of outline)
          ctx.rect((left + x) * dpr - offset, (h - tall) * dpr, dx * dpr, tall * dpr);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      for (const {sheet, left} of parts) ctx.drawImage(sheet, left * dpr - offset, 0);
    });
  }

  const moving = () => view && shown && !document.hidden && !still.matches;
  function step(now) {
    frame = null;
    if (!moving()) return;
    // Pull away gently, and never jump after a pause.
    const gone = Math.max(0, Math.min(100, now - last)) / 1000;
    last = now;
    speed += (1 - speed) * (1 - Math.exp(-gone / 1.2));
    time += gone * speed;
    draw();
    frame = requestAnimationFrame(step);
  }
  function wake() {
    if (frame !== null || !moving()) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  }
  // Paint the opening range as soon as the canvas is parsed.
  measure();
  new ResizeObserver(() => { measure(); wake(); }).observe(canvas);
  new IntersectionObserver(entries => { shown = entries[entries.length - 1].isIntersecting; wake(); }).observe(canvas);
  document.addEventListener('visibilitychange', wake);
  still.addEventListener('change', () => { if (still.matches) { time = speed = 0; if (view) draw(); } wake(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { measure(); wake(); });
})();
