const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (v, a, b) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

const passages = [
  ['Employees may work remotely for up to three days per week with manager approval.', 'Company Handbook.pdf, page 4'],
  ['A line manager reviews each request within two working days.', 'Company Handbook.pdf, page 5'],
  ['Requests are recorded in the team calendar before the end of the previous working day.', 'Company Handbook.pdf, page 4'],
];
const beats = [
  [0, 'Your documents arrive as pages.', ''],
  [0.15, 'Each page is split into passages.', ''],
  [0.35, 'Passages with similar meaning sit together.', 'Conceptual illustration, not your real data.'],
  [0.5, 'Your question finds the closest passages.', ''],
  [0.7, 'Only those passages are used.', ''],
  [0.87, 'Every claim keeps its source.', ''],
];
// Scroll position to Blender frame. Must match the beat ranges in assets-src/blender/story.py.
const track = [[0, 0], [0.15, 20], [0.35, 38], [0.5, 66], [0.7, 91], [1, 91]];
const frameAt = (p) => {
  const i = Math.max(1, track.findIndex(([at]) => p <= at));
  const [[a, fa], [b, fb]] = [track[i - 1], track[i]];
  return mix(fa, fb, clamp((p - a) / (b - a)));
};

const card = ([text, where]) => { const li = document.createElement('li'); li.className = 'card'; const b = document.createElement('b'); b.textContent = where; li.append(text, b); return li; };
const portrait = matchMedia('(max-aspect-ratio: 4/5), (max-width: 820px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const pins = await fetch('frames/pins.json').then((r) => r.json());

/* Hero: the question lights the ground. */
const hero = $('.hero'), lit = $('.lit'), found = $('.found');
const cover = (w, h, iw, ih, anchor) => { const s = Math.max(w / iw, h / ih); return { s, x: (w - iw * s) / 2, y: (h - ih * s) * anchor, w: iw * s, h: ih * s }; };
const art = () => (portrait.matches ? { set: 'tall', w: 720, h: 1280 } : { set: 'wide', w: 1600, h: 900 });
const loadLit = () => lit.classList.add('ready');
(window.requestIdleCallback ?? setTimeout)(loadLit);
hero.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || hero.classList.contains('on')) return;
  hero.classList.add('peek');
  lit.style.setProperty('--x', `${e.clientX}px`); lit.style.setProperty('--y', `${e.clientY - hero.getBoundingClientRect().top}px`);
});
hero.addEventListener('pointerleave', () => hero.classList.remove('peek'));
$('.ask').addEventListener('submit', (e) => {
  e.preventDefault(); loadLit();
  const box = e.currentTarget.getBoundingClientRect(), on = !hero.classList.contains('on');
  lit.style.setProperty('--x', `${box.left + box.width / 2}px`); lit.style.setProperty('--y', `${box.top + box.height / 2 - hero.getBoundingClientRect().top}px`);
  hero.classList.toggle('on', on); hero.classList.remove('peek');
  $('button', e.currentTarget).textContent = on ? 'Reset' : 'Ask';
  found.hidden = !on; found.replaceChildren();
  if (!on) return;
  const a = art(), f = cover(hero.clientWidth, hero.clientHeight, a.w, a.h, 1);
  // Pin order on screen is left, right, centre; show the two that have room beside them.
  [[0, 0], [2, 1]].forEach(([pin, text], i) => {
    const c = card(passages[text]), [x, y] = pins[a.set][pin].head;
    c.style.left = `${f.x + x * f.w + 24}px`; c.style.top = `${f.y + y * f.h - 14}px`; c.style.animationDelay = `${0.55 + i * 0.14}s`;
    found.append(c);
  });
});

/* Story */
const story = $('.story'), stage = $('.stage'), canvas = $('canvas'), ctx = canvas.getContext('2d', { alpha: false });
const mist = $('.mist'), caption = $('.caption'), question = $('.question'), sheet = $('.sheet'), cardList = $('.cards');
const cards = passages.map(card), chips = $$('.answer button'), slots = $$('.slots i'), dots = $$('.dots i');
cardList.append(...cards);
const order = [0, 2, 1]; // passage n uses this pin, so paths do not cross

const select = (n) => { chips.forEach((c) => c.setAttribute('aria-pressed', c.dataset.n === String(n))); cards.forEach((c, i) => c.classList.toggle('sel', i + 1 === n)); };
chips.forEach((c) => { c.setAttribute('aria-pressed', 'false'); c.addEventListener('click', () => select(Number(c.dataset.n))); });

class Frames {
  constructor(set) {
    this.numbers = set === 'tall' ? Array.from({ length: 46 }, (_, i) => i * 2 + 1) : Array.from({ length: 92 }, (_, i) => i);
    this.set = set; this.blobs = new Map(); this.bitmaps = new Map(); this.busy = new Set(); this.want = 0; this.active = 0; this.failed = 0; this.closed = false;
  }
  index(frame) { return this.set === 'tall' ? clamp(Math.round((frame - 1) / 2), 0, 45) : clamp(Math.round(frame), 0, 91); }
  near() { return this.numbers.map((_, i) => i).sort((a, b) => Math.abs(a - this.want) - Math.abs(b - this.want)); }
  pump() {
    while (!this.closed && this.active < 6) {
      const i = this.near().find((k) => !this.blobs.has(k) && !this.busy.has(k));
      if (i === undefined) return;
      this.busy.add(i); this.active++;
      fetch(`frames/${this.set}/${String(this.numbers[i]).padStart(4, '0')}.webp`)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then((b) => { this.blobs.set(i, b); this.decode(); }, () => { this.blobs.set(i, null); if (++this.failed > 8) { this.close(); stillMode(true); } })
        .finally(() => { this.busy.delete(i); this.active--; this.pump(); });
    }
  }
  // Only a window of frames stays decoded: all 92 at full size would hold about 530 MB.
  decode() {
    for (const [i, b] of this.bitmaps) if (Math.abs(i - this.want) > 14) { b?.close?.(); this.bitmaps.delete(i); }
    for (let d = 0; d <= 9; d++) for (const i of [this.want + d, this.want - d]) {
      const blob = this.blobs.get(i); if (!blob || this.bitmaps.has(i)) continue;
      this.bitmaps.set(i, null);
      createImageBitmap(blob).then((bmp) => { if (this.closed || !this.bitmaps.has(i)) return bmp.close(); this.bitmaps.set(i, bmp); wake(); });
    }
  }
  get(frame) {
    const i = this.index(frame); if (i !== this.want) { this.want = i; this.decode(); }
    for (let d = 0; d < this.numbers.length; d++) { const b = this.bitmaps.get(i - d) ?? this.bitmaps.get(i + d); if (b) { canvas.dataset.lag = d; return b; } }
  }
  close() { this.closed = true; this.bitmaps.forEach((b) => b?.close?.()); this.bitmaps.clear(); }
}

let frames, view, at = 0, goal = 0, running = false, visible = false, last = 0, drawn, beat = -1, still = reduced.matches;

function measure() {
  const w = stage.clientWidth, h = stage.clientHeight, dpr = Math.min(devicePixelRatio, 2), a = art();
  const scale = Math.min(dpr, Math.max(a.w / w, a.h / h)); // no sharper than the source frames
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale); drawn = null;
  if (frames?.set !== a.set) { frames?.close(); frames = new Frames(a.set); if (visible) frames.pump(); }
  const fit = cover(w, h, a.w, a.h, 1), heights = cards.map((c) => c.offsetHeight), cw = cards[0].offsetWidth;
  sheet.style.transform = 'none';
  slots.forEach((s, i) => s.style.setProperty('--h', `${heights[i]}px`));
  const origin = stage.getBoundingClientRect(), rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }; };
  const tall = portrait.matches, lift = tall ? 14 : 28;
  view = { w, h, fit, cw, heights,
    from: order.map((p) => { const [x, y] = pins[a.set][p].head; return { x: fit.x + x * fit.w, y: fit.y + y * fit.h }; }),
    mid: cards.map((_, i) => (tall ? { x: (w - cw) / 2, y: h * 0.2 + heights.slice(0, i).reduce((s, v) => s + v + lift, 0) } : { x: w / 2 + (i - 1) * (cw + lift) - cw / 2, y: h * 0.3 })),
    slot: slots.map(rect), chip: chips.map(rect) };
}

function render(p) {
  const img = frames.get(frameAt(p));
  if (img && img !== drawn) { const f = cover(canvas.width, canvas.height, img.width, img.height, 1); ctx.drawImage(img, f.x, f.y, f.w, f.h); drawn = img; }
  const b = Math.max(0, beats.findLastIndex(([s]) => p >= s));
  if (b !== beat) { beat = b; $('p', caption).textContent = beats[b][1]; $('small', caption).textContent = beats[b][2]; }
  const sheetIn = span(p, 0.84, 0.92);
  mist.style.opacity = Math.max(1 - span(p, -0.15, -0.01), sheetIn * 0.82);
  caption.style.opacity = portrait.matches ? 1 - span(p, 0.7, 0.74) : 1 - span(p, 0.94, 0.98);
  question.style.opacity = span(p, 0.49, 0.53) * (1 - sheetIn);
  sheet.style.opacity = sheetIn; sheet.style.transform = `translateY(${(1 - sheetIn) * 60}px)`;
  cards.forEach((c, i) => {
    const up = span(p, 0.69 + i * 0.018, 0.79 + i * 0.018), down = span(p, 0.84 + (2 - i) * 0.018, 0.915 + (2 - i) * 0.018), s = mix(0.16, 1, up);
    const { from, mid, slot, chip, cw, heights } = view;
    // The card grows out of the pin head: its top-left corner starts there.
    const x = mix(mix(from[i].x, mid[i].x, up), slot[i].x, down), y = mix(mix(from[i].y, mid[i].y, up), slot[i].y, down);
    c.style.opacity = span(p, 0.69 + i * 0.018, 0.72 + i * 0.018);
    c.style.transform = `translate(${x}px,${y}px) scale(${s})`; c.style.transformOrigin = '0 0';
    const fly = span(p, 0.93 + i * 0.012, 0.972 + i * 0.012), dx = mix(x, chip[i].x + chip[i].w / 2, fly), dy = mix(y, chip[i].y + chip[i].h / 2, fly) - Math.sin(fly * Math.PI) * 40;
    dots[i].style.opacity = span(p, 0.68, 0.69) * (1 - span(fly, 0.85, 1));
    dots[i].style.transform = `translate(${dx}px,${dy}px)`;
    chips[i].classList.toggle('set', fly > 0.9);
  });
  const done = p > 0.985; if (sheet.inert === done) { sheet.inert = cardList.inert = !done; if (!done) select(0); }
}

const readGoal = () => { const r = story.getBoundingClientRect(); goal = clamp(-r.top / (r.height - stage.clientHeight), -0.2, 1); };
function tick(now) {
  if (still) { running = false; return; }
  const dt = clamp(now - last, 0, 50); last = now; // a rAF timestamp can predate wake()
  at += (goal - at) * (1 - Math.exp(-dt / 70)); if (Math.abs(goal - at) < 0.0002) at = goal;
  render(at); running = at !== goal;
  if (running) requestAnimationFrame(tick);
}
function wake() { if (running || still || !view) return; running = true; last = performance.now(); requestAnimationFrame(tick); }

function stillMode(on) {
  still = on; document.documentElement.classList.toggle('still', on);
  if (on) {
    const set = art().set, picks = [1, 37, 67, 91];
    $('.stills').replaceChildren(...picks.map((f, i) => { const li = document.createElement('li'), img = new Image(), t = document.createElement('p'); img.loading = 'lazy'; [img.width, img.height] = [art().w, art().h]; img.alt = ['Loose document pages settling', 'Pages cut into separate passages', 'Passages forming a layered landscape', 'Three pins marking lit passages'][i]; img.src = `frames/${set}/${String(f).padStart(4, '0')}.webp`; t.textContent = [beats[i][1], beats[i][2]].join(' '); li.append(img, t); return li; }));
    chips.forEach((c) => c.classList.add('set')); sheet.inert = cardList.inert = false; sheet.style.transform = '';
  } else { $('.stills').replaceChildren(); measure(); readGoal(); at = goal; render(at); }
}

new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !still) frames?.pump(); }, { rootMargin: '60% 0px' }).observe(story);
addEventListener('scroll', () => { if (!still) { readGoal(); wake(); } }, { passive: true });
let size = innerWidth;
new ResizeObserver(() => { if (still) return; measure(); readGoal(); if (innerWidth !== size) { size = innerWidth; at = goal; } wake(); }).observe(stage);
reduced.addEventListener('change', () => stillMode(reduced.matches));
stillMode(reduced.matches);
// Text heights change when the web font arrives, so card and slot positions are measured again.
document.fonts.addEventListener('loadingdone', () => { if (!still) { measure(); wake(); } });
document.documentElement.dataset.ready = 'true';
