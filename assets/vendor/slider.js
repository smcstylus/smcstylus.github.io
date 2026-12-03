/*!
 * SMCstylus Slider – carousel engine: layout, motion, gestures, controls, autoplay, events.
 *
 * @author    Mihai Calin Simion <simion.mihai.calin@gmail.com> | https://smcstylus.com
 * @copyright Copyright (c) 2026 Mihai Calin Simion
 * @license   MIT, see the LICENSE file
 * @link      https://github.com/smcstylus/smcstylus-slider
 */
const D = document;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const mod = (a, n) => ((a % n) + n) % n;
const now = () => performance.now();

export const icons = {
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>'
};

export function el(tag, cls, parent, html) {
  const e = D.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}

export const easings = {
  smooth: k => 1 - Math.pow(1 - k, 5),
  ios: k => 1 - Math.pow(1 - k, 3),
  snappy: k => (k === 1 ? 1 : 1 - Math.pow(2, -10 * k)),
  spring: k => 1 - Math.exp(-6 * k) * Math.cos(9 * k),
  back: k => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2),
  linear: k => k
};

export const defaults = {
  perView: null, gap: null, peek: null, // null = keep the CSS values (--ss-per, --ss-gap, --ss-peek)
  slideBy: 1, start: 0,
  loop: false, rewind: false, center: false, autoWidth: false, free: false,
  mode: 'slide', effect: 'none', axis: 'x',
  speed: 520, easing: 'smooth',
  drag: true, wheel: true, keyboard: true,
  arrows: 'inside', dots: 'dot', dotsMax: 0, counter: false,
  autoplay: 0, pauseOnHover: true, autoplayButton: false, // false | true | 'hover' (shown only on mouse over)
  videoResumeDelay: 3000, // a playing video holds autoplay; ms after it stops until autoplay resumes (0 = at once, false = stays paused)
  videoAutoplay: false,   // start a video when its slide becomes active, muted (the visitor can unmute it in the player)
  videoSound: false,      // with videoAutoplay: try with sound, muted if the browser refuses
  dotsPosition: 'below',  // below | over (dots, counter and play button over the bottom of the slides)
  showArrows: 'always',   // always | hover (fade in on mouse over, for a clean look; always shown on touch screens)
  showDots: 'always',     // always | hover (the dots bar, counter and play button)
  autoHeight: false, hash: false, breakpoints: null,
  clickToSlide: 'auto', // click on a non-active slide brings it to the front; auto = when neighbours are dimmed (effects, center)
  disable: false,       // true (usually inside breakpoints) = no slider, the slides stay a plain wrapping row/grid
  controls: null,       // external controls: { prev, next, dots, counter } as elements or selectors, anywhere in the page
  icons: null,          // { prev, next, play, pause }: your own SVG or text
  sync: null,           // other slider(s) that follow this one: element, selector, Slider or an array of them
  navFor: null,         // this slider is the thumbnail strip of another one (click picks, active follows)
  labels: { region: 'Carousel', prev: 'Previous', next: 'Next', slide: '%1 / %2', goto: 'Go to slide %1', play: 'Play', pause: 'Pause' }
};

const STRUCTURE = ['loop', 'mode', 'effect', 'axis', 'center', 'autoWidth', 'arrows', 'dots', 'counter', 'autoplayButton', 'autoHeight', 'disable', 'dotsPosition'];
const $el = x => (typeof x === 'string' ? D.querySelector(x) : x && x.root ? x.root : x);

// video players a slide can hold; messages are only believed from these origins (and from the player's own window)
const V_ORIGINS = { yt: ['https://www.youtube.com', 'https://www.youtube-nocookie.com'], vm: ['https://player.vimeo.com'] };
const vKind = p => {
  if (p.tagName === 'VIDEO') return p.loop && p.muted ? null : 'html'; // a muted loop is decoration, it never ends
  const u = p.src || '';
  return /^https?:\/\/(www\.)?youtube(-nocookie)?\.com\/embed\//.test(u) ? 'yt' : /^https?:\/\/player\.vimeo\.com\//.test(u) ? 'vm' : null;
};
// '*' on purpose: the payloads are protocol constants, and an exact origin logs an error while the frame is still loading
const vPost = (p, msg) => { try { p.contentWindow.postMessage(msg, '*'); } catch (e) { /* frame already gone */ } };

export class Slider {
  constructor(root, opts = {}) {
    root = typeof root === 'string' ? D.querySelector(root) : root;
    if (!root) throw new Error('SMCstylus Slider: root element not found');
    if (root.ssSlider) root.ssSlider.destroy();
    let data = {};
    try { data = JSON.parse(root.dataset.ss || '{}'); } catch (e) { /* invalid data-ss is ignored */ }
    // markup-bearing options are accepted from JavaScript only, never from a data attribute (CMS editors can write those)
    delete data.icons;
    if (data.breakpoints) Object.values(data.breakpoints).forEach(b => b && delete b.icons);
    this.root = root;
    this.base = { ...defaults, ...data, ...opts, labels: { ...defaults.labels, ...data.labels, ...opts.labels } };
    this.ev = {};
    this.holds = new Set();
    this.vids = new Map(); // player element -> { kind, on, played, alive, ready, want, tries }
    this.vNoStart = new Set(); // slides whose video the visitor paused: the slideshow does not restart it, only coming back does
    this._init(this.base.start);
  }

  // ---------- lifecycle ----------
  _init(start) {
    const r = this.root;
    r.ssSlider = this;
    this.ac = new AbortController();
    this.o = this._resolve();
    this.track = r.querySelector(':scope > .ss-track, :scope > .ss-viewport > .ss-track');
    if (!this.track) {
      this.track = el('div', 'ss-track');
      [...r.children].forEach(c => this.track.appendChild(c));
      r.appendChild(this.track);
    }
    this.viewport = this.track.parentElement !== r ? this.track.parentElement : null;
    if (!this.viewport) {
      this.viewport = el('div', 'ss-viewport');
      r.insertBefore(this.viewport, this.track);
      this.viewport.appendChild(this.track);
    }
    this.slides = [...this.track.children].filter(c => !c.classList.contains('ss-aside'));
    this.n = this.slides.length;
    this.pos = 0;
    this.index = 0;
    if (this.o.disable) return this._offMode(start);
    this._applyVars();
    this._classes(true);
    this._controls();
    this._a11y();
    this._bind();
    this.sig = this._measure();
    this._controls(true);
    let s = start;
    if (this.o.hash && location.hash) {
      const h = this.slides.findIndex(x => x.dataset.hash === location.hash.slice(1));
      if (h >= 0) s = h;
    }
    this.goTo(s, true);
    r.classList.add('ss-ready');
    this._autoplay();
    if (this.o.navFor) this._nav();
    this._emit('ready');
  }

  // thumbnail strip for another slider: a click picks the slide there, the active mark follows it
  _nav() {
    const target = $el(this.o.navFor);
    if (!target) return;
    const mark = i => {
      this.slides.forEach((s, j) => s.classList.toggle('ss-nav-on', j === i));
      this.loop ? this.goTo(i) : this.reveal(i);
    };
    target.addEventListener('ss:change', e => mark(e.detail.value), { signal: this.ac.signal });
    this.viewport.addEventListener('click', e => {
      if (this.dragged) return;
      const i = this.slides.findIndex(s => s.contains(e.target));
      if (i < 0 || !target.ssSlider) return;
      e.preventDefault();
      target.ssSlider.goTo(i);
    }, { signal: this.ac.signal });
    if (target.ssSlider) mark(target.ssSlider.current);
  }

  // disabled (e.g. by a breakpoint): no motion, no controls; wake up when the width says so
  _offMode(start) {
    const r = this.root;
    this.isOff = true;
    this._startOff = start;
    this._applyVars();
    r.classList.add('ss', 'ss-off', 'ss-ready');
    this.ro = new ResizeObserver(() => { if (!this._resolve().disable) this.update(); });
    this.ro.observe(r);
    this._emit('ready');
  }

  destroy(keep) {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    clearTimeout(this.vTimer);
    clearInterval(this.vGreet);
    this.vTimer = this.vGreet = 0;
    clearTimeout(this.vSound);
    clearTimeout(this.vDog);
    if (!keep) { this.vids.clear(); this.holds.delete('video'); this.vNoStart.clear(); this.vLast = null; }
    this.ac.abort();
    this.ro && this.ro.disconnect();
    this.io && this.io.disconnect();
    (this.ctrl || []).forEach(c => c.remove());
    (this.extCls || []).forEach(([e, c]) => e.classList.remove(c));
    (this.extOff || []).forEach(e => { e.disabled = false; e.classList.remove('ss-disabled'); });
    if (this.extCounter) this.extCounter.textContent = '';
    this.ctrl = this.extCls = this.extOff = this.extCounter = null;
    this.isOff = false;
    this.root.classList.remove('ss-off');
    this._classes(false);
    this.track.style.transform = '';
    this.viewport.style.height = '';
    this.slides.forEach(s => {
      ['translate', 'zIndex', '--ss-p', '--ss-a'].forEach(p => s.style.removeProperty(p.replace(/[A-Z]/g, m => '-' + m.toLowerCase())));
      s.classList.remove('ss-active', 'ss-visible');
      s.removeAttribute('inert');
      ['role', 'aria-roledescription', 'aria-label', 'aria-hidden'].forEach(a => s.removeAttribute(a));
    });
    if (!keep) {
      ['role', 'aria-roledescription', 'aria-label'].forEach(a => this.root.removeAttribute(a));
      this._emit('destroy');
      delete this.root.ssSlider;
    }
  }

  update(opts = {}) {
    const cur = this.isOff ? this._startOff || 0 : this.current;
    this.base = { ...this.base, ...opts, labels: { ...this.base.labels, ...opts.labels } };
    this.destroy(true);
    this._init(cur);
    return this;
  }

  refresh() {
    const next = this._resolve();
    if (STRUCTURE.some(k => next[k] !== this.o[k]) || next.autoplay !== this.o.autoplay || next.videoAutoplay !== this.o.videoAutoplay) return this.update();
    this.o = next;
    this._applyVars();
    this._relayout(true);
  }

  _relayout(force) {
    const before = this.sig;
    this.sig = this._measure();
    if (!force && before === this.sig) return;
    if (!this.loop) this.index = clamp(this.index, 0, this.maxIndex);
    const rebuilt = this._controls(true);
    this._animate(this._snap(this.index), true);
    if (rebuilt || force) this._changed();
    else this._visibility();
  }

  _resolve() {
    const b = this.base;
    let o = { ...b };
    if (b.breakpoints) {
      Object.keys(b.breakpoints).map(Number).sort((x, y) => x - y)
        .forEach(w => { if (this._bw() >= w) o = { ...o, ...b.breakpoints[w] }; });
    }
    if (o.mode === 'fade' || o.effect === 'cards') { o.mode = 'fade'; o.perView = 1; o.center = false; o.autoWidth = false; }
    if (typeof o.easing === 'string') o.ease = easings[o.easing] || easings.smooth;
    else o.ease = typeof o.easing === 'function' ? o.easing : easings.smooth;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) o.speed = Math.min(o.speed, 1);
    o.videoAutoplay = !!o.videoAutoplay && !still;
    return o;
  }

  // width used for breakpoints: the slider's own width, or the window with breakpointsBase: 'window'
  _bw() { return this.base.breakpointsBase === 'window' ? innerWidth : this.root.clientWidth || innerWidth; }

  _applyVars() {
    const s = this.root.style, o = this.o, px = v => (typeof v === 'number' ? v + 'px' : v);
    o.perView != null ? s.setProperty('--ss-per', o.perView) : s.removeProperty('--ss-per');
    o.gap != null ? s.setProperty('--ss-gap', px(o.gap)) : s.removeProperty('--ss-gap');
    o.peek != null ? s.setProperty('--ss-peek', px(o.peek)) : s.removeProperty('--ss-peek');
    s.setProperty('--ss-speed', o.speed + 'ms');
    s.setProperty('--ss-autoplay', (o.autoplay || 0) + 'ms');
  }

  _classes(on) {
    const o = this.o, c = this.root.classList;
    c.add('ss');
    const list = ['ss--' + o.mode, 'ss--' + o.axis, 'ss-fx-' + o.effect, 'ss-dots-' + o.dots, 'ss-arrows-' + o.arrows];
    if (o.autoWidth) list.push('ss--auto');
    if (o.center) list.push('ss--center');
    if (o.autoHeight) list.push('ss--autoheight');
    if (o.dotsPosition === 'over') list.push('ss-bar-over');
    if (o.autoplayButton === 'hover') list.push('ss-play-hover');
    if (o.showArrows === 'hover') list.push('ss-arrows-onhover');
    if (o.showDots === 'hover') list.push('ss-bar-onhover');
    if (on) { this._cls = list; c.add(...list); } else { c.remove(...(this._cls || []), 'ss-ready', 'ss-static', 'ss-dragging', 'ss-playing', 'ss-at-start', 'ss-at-end'); }
  }

  // ---------- controls ----------
  _controls(rebuildDots) {
    const o = this.o, L = o.labels, r = this.root;
    let rebuilt = false;
    if (!rebuildDots) {
      this.ctrl = [];
      this.prevBtn = this.nextBtn = this.dotsEl = this.counterEl = this.playBtn = this.dots = this.pageIdx = null;
      const bar = this.bar = el('div', 'ss-bar' + (o.dots && o.dots !== 'none' ? ' ss-dots-' + o.dots : ''));
      const ext = k => o.controls && $el(o.controls[k]);
      const ic = k => (o.icons && o.icons[k]) || icons[k];
      this.extCls = [];
      this.extOff = [];
      if (ext('prev') || ext('next')) {
        [['prev', () => this.prev()], ['next', () => this.next()]].forEach(([k, f]) => {
          const b = ext(k);
          if (!b) return;
          b.addEventListener('click', f, { signal: this.ac.signal });
          if (!b.hasAttribute('aria-label') && !b.textContent.trim()) b.setAttribute('aria-label', L[k]);
          this[k + 'Btn'] = b;
          this.extOff.push(b);
        });
      } else if (o.arrows && o.arrows !== 'none') {
        const mk = (k, f) => {
          const b = el('button', 'ss-arrow ss-' + k, null, ic(k));
          b.type = 'button';
          b.setAttribute('aria-label', L[k]);
          b.addEventListener('click', f, { signal: this.ac.signal });
          return b;
        };
        this.prevBtn = mk('prev', () => this.prev());
        this.nextBtn = mk('next', () => this.next());
        if (o.arrows === 'bottom') { bar.append(this.prevBtn); } else { r.append(this.prevBtn, this.nextBtn); this.ctrl.push(this.prevBtn, this.nextBtn); }
      }
      if (o.dots && o.dots !== 'none') {
        const host = ext('dots');
        if (host) { host.classList.add('ss-dots-' + o.dots); this.extCls.push([host, 'ss-dots-' + o.dots]); }
        this.dotsEl = el('div', 'ss-dots', host || bar);
        if (host) this.ctrl.push(this.dotsEl);
        this.dotsEl.addEventListener('click', e => {
          const b = e.target.closest('.ss-dot');
          if (b) this.loop ? this.goTo(+b.dataset.i) : this._go(+b.dataset.i);
        }, { signal: this.ac.signal });
      }
      if (o.arrows === 'bottom' && !ext('next') && this.nextBtn) bar.append(this.nextBtn);
      if (ext('counter')) { this.counterEl = this.extCounter = ext('counter'); this.counterEl.classList.add('ss-counter'); this.extCls.push([this.counterEl, 'ss-counter']); }
      else if (o.counter) this.counterEl = el('div', 'ss-counter', bar);
      if (o.autoplay && o.autoplayButton) {
        this.playBtn = el('button', 'ss-play', bar);
        this.playBtn.type = 'button';
        this.playBtn.addEventListener('click', e => { e.stopPropagation(); this.holds.has('user') || this.holds.has('video') ? this.play() : this.pause(); }, { signal: this.ac.signal }); // the handler swaps the icon: a listener further up would see a detached target
      }
      if (bar.children.length) { r.append(bar); this.ctrl.push(bar); }
    }
    if (this.dotsEl) {
      const pages = this._pages();
      if (pages.join() !== (this.pageIdx || []).join()) {
        rebuilt = true;
        this.dotsW = 0;
        this.dotsEl.style.width = '';
        this.dotsEl.classList.remove('ss-dots--max');
        this.pageIdx = pages;
        this.dotsEl.innerHTML = '';
        this.ind = el('span', 'ss-ind', this.dotsEl);
        this.dots = pages.map((p, k) => {
          const b = el('button', 'ss-dot', this.dotsEl), lab = this.slides[p] && this.slides[p].dataset.ssLabel;
          el('span', null, b).textContent = lab || String(k + 1).padStart(2, '0');
          b.type = 'button';
          b.dataset.i = p;
          b.setAttribute('aria-label', L.goto.replace('%1', k + 1));
          return b;
        });
      }
    }
    return rebuilt;
  }

  _a11y() {
    const r = this.root, L = this.o.labels;
    r.setAttribute('role', 'region');
    r.setAttribute('aria-roledescription', 'carousel');
    if (!r.hasAttribute('aria-label')) r.setAttribute('aria-label', L.region);
    this.slides.forEach((s, i) => {
      if (s.matches('button,a')) return;
      s.setAttribute('role', 'group');
      s.setAttribute('aria-roledescription', 'slide');
      s.setAttribute('aria-label', L.slide.replace('%1', i + 1).replace('%2', this.n));
    });
  }

  // ---------- geometry ----------
  _measure() {
    const o = this.o, y = o.axis === 'y', vp = this.viewport, cs = getComputedStyle(vp);
    this.rtl = !y && getComputedStyle(this.root).direction === 'rtl';
    this.dir = this.rtl ? 1 : -1;
    const pad = y ? parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) : parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    this.W = (y ? vp.clientHeight : vp.clientWidth) - pad;
    this.gap = parseFloat(getComputedStyle(this.track)[y ? 'rowGap' : 'columnGap']) || 0;
    const tw = this.track.offsetWidth;
    this.s = []; this.w = [];
    this.slides.forEach(s => {
      const size = y ? s.offsetHeight : s.offsetWidth;
      this.s.push(y ? s.offsetTop : this.rtl ? tw - s.offsetLeft - size : s.offsetLeft);
      this.w.push(size);
    });
    if (o.mode === 'fade') { this.gap = 0; this.s = this.slides.map((_, i) => i * this.W); this.w = this.slides.map(() => this.W); }
    const n = this.n, end = n ? this.s[n - 1] + this.w[n - 1] : 0;
    this.L = end + this.gap;
    this.max = Math.max(0, end - this.W);
    this.loop = o.loop && n > 1 && (o.mode === 'fade' || this.L - Math.max(...this.w) >= this.W + 1);
    this.align = this.w.map(w => (o.center ? (this.W - w) / 2 : 0));
    if (o.mode === 'fade' || o.center || this.loop) this.maxIndex = n - 1;
    else { const m = this.s.findIndex(v => v >= this.max - 1); this.maxIndex = m < 0 ? n - 1 : m; }
    let fit = 0;
    for (let i = 0; i < n && this.s[i] - this.s[0] + this.w[i] <= this.W + 1; i++) fit++;
    this.page = Math.max(1, o.mode === 'fade' ? 1 : fit);
    this.isStatic = n < 2 || (o.mode !== 'fade' && !o.center && !this.loop && this.max < 1);
    this.root.classList.toggle('ss-static', this.isStatic);
    return [this.W, this.gap, ...this.s, ...this.w].join();
  }

  _step() { return this.o.slideBy === 'page' ? this.page : Math.max(1, +this.o.slideBy || 1); }

  _pages() {
    const st = this._step(), last = this.loop ? this.n - 1 : this.maxIndex, p = [];
    for (let i = 0; i <= last; i += st) p.push(i);
    if (!this.loop && p[p.length - 1] !== last) p.push(last);
    return this.isStatic ? [] : p;
  }

  _snap(i) {
    if (this.loop) { const r = mod(i, this.n); return this.s[r] - this.align[r] + Math.floor(i / this.n) * this.L; }
    i = clamp(i, 0, this.n - 1);
    const p = this.s[i] - this.align[i];
    return this.o.center || this.o.mode === 'fade' ? p : Math.min(p, this.max);
  }

  // continuous index for a position (used by dots, gallery frame, snapping)
  frac(p = this.pos) {
    const n = this.n;
    if (!n) return 0;
    if (this.loop) {
      const a0 = this._snap(0), base = Math.floor((p - a0) / this.L), q = p - base * this.L;
      for (let i = 0; i < n; i++) {
        const a = this._snap(i), b = this._snap(i + 1);
        if (q < b || i === n - 1) return base * n + i + (q - a) / (b - a || 1);
      }
    }
    const m = this.maxIndex;
    if (p <= this._snap(0)) return (p - this._snap(0)) / (this.w[0] + this.gap || 1);
    for (let i = 0; i < m; i++) {
      const a = this._snap(i), b = this._snap(i + 1);
      if (p < b) return i + (p - a) / (b - a || 1);
    }
    return m + (p - this._snap(m)) / (this.w[m] + this.gap || 1);
  }

  get current() { return this.n ? mod(this.index, this.n) : 0; }

  // add slides (element, array or HTML string) before position `at` (default: the end)
  add(content, at = this.n) {
    let nodes = content;
    if (typeof content === 'string') { const t = D.createElement('template'); t.innerHTML = content.trim(); nodes = [...t.content.children]; }
    const ref = this.slides[at] || null;
    [].concat(nodes).forEach(nd => (ref ? this.track.insertBefore(nd, ref) : this.track.insertBefore(nd, this.track.querySelector(':scope > .ss-aside'))));
    return this.update();
  }

  remove(i) {
    const s = this.slides[i];
    if (s) { s.remove(); this.update(); }
    return this;
  }

  // ---------- movement ----------
  // public: real slide index (0..n-1)
  goTo(i, instant) {
    if (!this.n) return;
    i = Math.round(+i || 0);
    this._go(this.loop ? this._near(i) : i, instant);
  }

  // nearest unbounded index that shows real slide r (loop mode)
  _near(r) {
    const n = this.n, d = mod(mod(r, n) - this.current + Math.floor(n / 2), n) - Math.floor(n / 2);
    return this.index + d;
  }

  _go(i, instant) {
    if (this.isOff || !this.n) return;
    const o = this.o;
    if (!this.loop) {
      if (i > this.maxIndex) i = o.rewind && this.index >= this.maxIndex && !instant ? 0 : this.maxIndex;
      else if (i < 0) i = o.rewind && this.index <= 0 && !instant ? this.maxIndex : 0;
    }
    const changed = i !== this.index || instant;
    this.index = i;
    this._animate(this._snap(i), instant);
    if (changed) this._changed();
  }

  next() { this._go(this.index + this._step()); }
  prev() { this._go(this.index - this._step()); }

  // minimal move so slide i is fully visible (used by gallery thumbs)
  reveal(i) {
    if (this.isOff) return;
    if (this.loop || this.isStatic) return this.goTo(i);
    const a = this.s[i], b = a + this.w[i];
    let p = this.pos;
    if (a < p) p = a; else if (b > p + this.W) p = b - this.W;
    p = clamp(p, 0, this.max);
    this.index = Math.round(this.frac(p));
    this._animate(p);
  }

  _animate(to, instant) {
    cancelAnimationFrame(this.raf);
    const from = this.pos, d = to - from, dur = this.o.speed, ease = this.o.ease;
    this._anim = false;
    if (instant || !d || dur < 2) { this._render(to); this._settle(); return; }
    this._anim = true;
    const t0 = now();
    const step = () => {
      const k = Math.min(1, (now() - t0) / dur);
      this._render(k < 1 ? from + d * ease(k) : to);
      if (k < 1) this.raf = requestAnimationFrame(step); else { this._anim = false; this._settle(); }
    };
    this.raf = requestAnimationFrame(step);
  }

  _render(p) {
    this.pos = p;
    const o = this.o, y = o.axis === 'y', fx = o.effect !== 'none' || o.mode === 'fade';
    if (o.mode !== 'fade') {
      const disp = this.loop ? mod(p, this.L) : p, v = this.dir * disp;
      this.track.style.transform = y ? `translate3d(0,${-disp}px,0)` : `translate3d(${v}px,0,0)`;
      if (this.loop || fx) {
        this.slides.forEach((s, j) => {
          let x = this.s[j] - disp, sh = 0;
          if (this.loop) {
            if (x + this.w[j] < -this.W / 2 && x + this.L < this.W * 1.5) sh = this.L;
            else if (x > this.W * 1.5 && x - this.L + this.w[j] > -this.W / 2) sh = -this.L;
            if (s._sh !== sh) { s._sh = sh; s.style.translate = sh ? (y ? `0 ${sh}px` : `${-this.dir * sh}px 0`) : ''; }
            x += sh;
          }
          if (fx) this._fx(s, (x - this.align[j]) / (this.w[j] + this.gap || 1));
        });
      }
    } else {
      const f = p / (this.W || 1), n = this.n;
      this.slides.forEach((s, j) => {
        let q = j - f;
        if (this.loop) q = mod(q + n / 2, n) - n / 2;
        this._fx(s, q);
      });
    }
    this._renderDots();
    this._emit('move', this.frac(p));
  }

  _fx(s, q) {
    q = clamp(q, -4, 4);
    s.style.setProperty('--ss-p', q.toFixed(4));
    s.style.setProperty('--ss-a', Math.min(1, Math.abs(q)).toFixed(4));
    s.style.zIndex = Math.round(20 - Math.abs(q) * 4);
  }

  _renderDots() {
    if (!this.dots || !this.dots.length) return;
    const pages = this.pageIdx, n = this.n;
    let f = this.frac();
    if (this.loop) f = mod(f, n);
    // continuous dot position: interpolate between page indices
    let k = 0;
    while (k < pages.length - 1 && f >= pages[k + 1]) k++;
    const a = pages[k], b = k + 1 < pages.length ? pages[k + 1] : this.loop ? n : a + 1;
    let t = clamp((f - a) / (b - a || 1), 0, 1);
    if (this.loop && k === pages.length - 1 && t > 0) { if (t > 0.5) { k = 0; t = 0; } else t = 0; }
    if (!this.loop && k === pages.length - 1) t = 0;
    const d0 = this.dots[k], d1 = this.dots[Math.min(k + 1, pages.length - 1)];
    this.dots.forEach((d, j) => d.style.setProperty('--ss-dp', j === k ? 1 - t : j === k + 1 ? t : 0));
    let x = d0.offsetLeft + (d1.offsetLeft - d0.offsetLeft) * t, w = d0.offsetWidth + (d1.offsetWidth - d0.offsetWidth) * t;
    const max = this.o.dotsMax, cnt = this.dots.length;
    if (max > 2 && cnt > max) {
      // only `max` dots are visible; the window glides with the active one and the edge dots shrink
      const fd = k + t, start = clamp(fd - (max - 1) / 2, 0, cnt - max), step = this.dots[1].offsetLeft - this.dots[0].offsetLeft;
      if (!this.dotsW) {
        const cs = getComputedStyle(this.dotsEl), pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + (cs.boxSizing === 'border-box' ? parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth) : 0);
        this.dotsW = step * (max - 1) + this.dots[0].offsetWidth + (cs.boxSizing === 'border-box' ? pad : 0);
        this.dotsEl.style.width = this.dotsW + 'px';
        this.dotsEl.classList.add('ss-dots--max');
      }
      const sh = start * step;
      this.dotsEl.style.setProperty('--ss-dsh', sh + 'px');
      this.dots.forEach((d, j) => {
        const e = Math.min(j - start, start + max - 1 - j);
        const atEnd = (j - start < 1 && start < 0.01) || (start + max - 1 - j < 1 && start > cnt - max - 0.01);
        d.style.setProperty('--ss-ds', e >= 1 || atEnd ? 1 : e <= -1 ? 0 : (0.5 + 0.5 * Math.max(0, e)).toFixed(3));
      });
      x -= sh;
    }
    this.ind.style.transform = `translateX(${x}px)`;
    this.ind.style.width = w + 'px';
  }

  _settle() {
    if (this.loop && Math.abs(this.index) >= this.n * 50) {
      const k = Math.trunc(this.index / this.n);
      this.index -= k * this.n;
      this.pos -= k * this.L;
    }
    this._visibility();
    this._emit('settle', this.current);
  }

  _changed() {
    const o = this.o, c = this.current;
    this.slides.forEach((s, i) => s.classList.toggle('ss-active', i === c));
    if (this.dots) {
      let k = 0;
      this.pageIdx.forEach((p, j) => { if (p <= c) k = j; });
      if (!this.loop && this.index >= this.maxIndex) k = this.pageIdx.length - 1;
      this.dots.forEach((d, j) => { d.classList.toggle('ss-on', j === k); d.classList.toggle('ss-past', j < k); d.setAttribute('aria-current', j === k); });
    }
    this.root.classList.toggle('ss-at-start', !this.loop && this.index <= 0);
    this.root.classList.toggle('ss-at-end', !this.loop && this.index >= this.maxIndex);
    if (this.prevBtn && this.nextBtn && !this.loop && !o.rewind) {
      this.prevBtn.disabled = this.index <= 0;
      this.nextBtn.disabled = this.index >= this.maxIndex;
      this.prevBtn.classList.toggle('ss-disabled', this.prevBtn.disabled);
      this.nextBtn.classList.toggle('ss-disabled', this.nextBtn.disabled);
    }
    if (this.counterEl) this.counterEl.innerHTML = `<b>${c + 1}</b><i>/</i><span>${this.n}</span>`;
    if (o.hash && this.slides[c].dataset.hash) history.replaceState(null, '', '#' + this.slides[c].dataset.hash);
    this._lazy();
    if (o.autoHeight) this._height();
    this._visibility(true);
    this._autoplay(true);
    this._emit('change', c);
    if ((o.autoplay || o.videoAutoplay) && this.vids.size) this._vLeave();
    this._vEnter();
    if (o.sync) [].concat(o.sync).forEach(t => { const x = $el(t), sl = x && x.ssSlider; if (sl && sl !== this && sl.current !== c) sl.goTo(c); });
  }

  _visibility(pre) {
    const o = this.o, tgt = pre ? this._snap(this.index) : this.pos;
    const disp = this.loop ? mod(tgt, this.L) : tgt;
    this.slides.forEach((s, j) => {
      let vis;
      if (o.mode === 'fade') vis = j === this.current;
      else {
        let x = this.s[j] - disp;
        if (this.loop) { if (x + this.w[j] < 1) x += this.L; else if (x > this.W - 1) x -= this.L; }
        vis = x > -this.w[j] / 2 && x + this.w[j] / 2 < this.W + 1;
      }
      s.classList.toggle('ss-visible', vis);
      if (!pre) {
        vis ? s.removeAttribute('inert') : s.setAttribute('inert', '');
        s.setAttribute('aria-hidden', !vis);
      }
    });
  }

  _lazy() {
    const c = this.current, span = this.page + 1;
    for (let d = -1; d <= span; d++) {
      const s = this.slides[this.loop ? mod(c + d, this.n) : c + d];
      if (!s) continue;
      const sizes = Math.ceil(s.getBoundingClientRect().width || this.W) + 'px';
      s.querySelectorAll('[data-ss-src],[data-ss-srcset]').forEach(m => {
        // sizes from the slide's real width, so the browser picks the right srcset candidate
        if (m.dataset.ssSrcset && (!m.getAttribute('sizes') || m.dataset.ssSizes === 'auto')) m.sizes = sizes;
        if (m.dataset.ssSrcset) m.srcset = m.dataset.ssSrcset;
        if (m.dataset.ssSrc) m.src = m.dataset.ssSrc;
        delete m.dataset.ssSrcset;
        delete m.dataset.ssSrc;
        if (m.tagName === 'IMG') {
          const done = () => { m.classList.add('ss-loaded'); this.o.autoHeight && this._height(); };
          m.complete ? done() : m.addEventListener('load', done, { once: true });
        }
      });
    }
  }

  _height() {
    let h = 0;
    const c = this.current;
    for (let j = 0; j < Math.max(1, this.page); j++) {
      const s = this.slides[this.loop ? mod(c + j, this.n) : c + j];
      if (s) h = Math.max(h, s.offsetHeight);
    }
    if (h) this.viewport.style.height = h + 'px';
  }

  // ---------- input ----------
  _bind() {
    const sig = { signal: this.ac.signal }, vp = this.viewport, r = this.root, o = this.o;
    vp.addEventListener('pointerdown', e => this._down(e), sig);
    vp.addEventListener('pointermove', e => this._move(e), sig);
    vp.addEventListener('pointerup', e => this._up(e), sig);
    vp.addEventListener('pointercancel', e => this._up(e), sig);
    // touch pointers start implicitly captured by the touched child; that capture moving to us is not the end of the gesture
    vp.addEventListener('lostpointercapture', e => e.target === vp && this._up(e), sig);
    vp.addEventListener('dragstart', e => e.preventDefault(), sig);
    vp.addEventListener('click', e => {
      if (this.dragged) { e.preventDefault(); e.stopPropagation(); return; }
      const c = o.clickToSlide === 'auto' ? o.center || o.effect !== 'none' : o.clickToSlide;
      const i = c && !this.isStatic && !o.navFor ? this.slides.findIndex(x => x.contains(e.target)) : -1;
      if (i >= 0 && i !== this.current) { e.preventDefault(); e.stopPropagation(); this.goTo(i); }
    }, { capture: true, signal: this.ac.signal });
    if (o.wheel) vp.addEventListener('wheel', e => this._wheel(e), { passive: false, signal: this.ac.signal });
    if (o.keyboard) {
      if (!r.hasAttribute('tabindex')) r.tabIndex = 0;
      r.addEventListener('keydown', e => this._key(e), sig);
    }
    if (o.autoplay) {
      if (o.pauseOnHover) {
        r.addEventListener('pointerenter', e => e.pointerType !== 'touch' && !this.hoverOk && this._hold('hover'), sig);
        r.addEventListener('pointerleave', () => { this.hoverOk = false; this._release('hover'); }, sig);
      }
      r.addEventListener('focusin', e => e.target.matches(':focus-visible') && this._hold('focus'), sig);
      r.addEventListener('focusout', e => !r.contains(e.relatedTarget) && this._release('focus'), sig);
    }
    if (o.autoplay || o.videoAutoplay) {
      D.addEventListener('visibilitychange', () => { D.hidden ? this._hold('hidden') : (this._release('hidden'), this._vEnter()); }, sig);
      this.vSeen = false;
      this.io = new IntersectionObserver(([en]) => {
        en.isIntersecting ? this._release('offscreen') : this._hold('offscreen');
        this.vSeen = true;
        this._vEnter(); // no video starts below the fold: the first call waits for this answer
      });
      this.io.observe(r);
      this._vBind(sig);
    }
    if (o.hash) addEventListener('hashchange', () => {
      const h = this.slides.findIndex(x => x.dataset.hash === location.hash.slice(1));
      if (h >= 0) this.goTo(h);
    }, sig);
    let lastW = this._bw(), pend;
    const onResize = () => {
      cancelAnimationFrame(pend);
      pend = requestAnimationFrame(() => {
        if (!this.root.isConnected) return;
        const bw = this._bw(), bpChanged = this.base.breakpoints && bw !== lastW;
        lastW = bw;
        bpChanged ? this.refresh() : this._relayout();
      });
    };
    if (window.ResizeObserver) {
      let first = true;
      this.ro = new ResizeObserver(() => (first ? (first = false) : onResize()));
      this.ro.observe(vp);
      this.slides.forEach(s => this.ro.observe(s));
    } else addEventListener('resize', onResize, sig);
  }

  _axisDelta(e) {
    const d = this.d, dx = e.clientX - d.x, dy = e.clientY - d.y;
    return this.o.axis === 'y' ? [dy, dx] : [dx, dy];
  }

  _down(e) {
    if (!this.o.drag || this.locked || this.isStatic || e.button > 0 || !e.isPrimary) return;
    if (e.target.closest('.ss-viewport') !== this.viewport) return; // a nested slider handles its own drag
    if (e.target.closest('input,textarea,select,[contenteditable],.ss-nodrag')) return;
    this.d = { type: e.pointerType, x: e.clientX, y: e.clientY, id: e.pointerId, pos: this.pos, on: false, smp: [[e.timeStamp, this.pos]] };
    this.dragged = false;
  }

  // VirtualBox / remote desktops: the button comes from the mouse but the moves from a second "pen"
  // pointer (the absolute tablet), with another id. While the button is held, accept any non-touch pointer.
  _same(e) {
    const d = this.d;
    return d && (e.pointerId === d.id || (d.type !== 'touch' && e.pointerType !== 'touch' && (e.buttons & 1) === 1));
  }

  _move(e) {
    const d = this.d;
    if (!this._same(e)) return;
    const [main, cross] = this._axisDelta(e);
    if (!d.on) {
      if (Math.abs(main) < 6 && Math.abs(cross) < 6) return;
      if (Math.abs(cross) > Math.abs(main)) { this.d = null; this._animate(this._snap(this.index)); return; }
      d.on = true;
      d.m0 = main;
      cancelAnimationFrame(this.raf);
      this._anim = false;
      d.pos = this.pos;
      try { this.viewport.setPointerCapture(d.id); } catch (err) { /* pointer already gone */ }
      this.root.classList.add('ss-dragging');
      this._hold('drag');
    }
    const k = this.rtl ? -1 : 1;
    let p = d.pos - (main - d.m0) * k;
    if (!this.loop) {
      const lo = this._snap(0), hi = this.o.center || this.o.mode === 'fade' ? this._snap(this.n - 1) : this.max;
      if (p < lo) p = lo - (lo - p) * 0.35; else if (p > hi) p = hi + (p - hi) * 0.35;
    }
    d.smp.push([e.timeStamp, p]);
    while (d.smp.length > 2 && e.timeStamp - d.smp[0][0] > 100) d.smp.shift();
    this._render(p);
  }

  _up(e) {
    const d = this.d;
    if (!d || (e.pointerId !== d.id && !(d.type !== 'touch' && e.pointerType !== 'touch' && e.type === 'pointerup'))) return;
    this.d = null;
    if (!d.on) return;
    this.root.classList.remove('ss-dragging');
    this._release('drag');
    this.dragged = true;
    setTimeout(() => (this.dragged = false), 0);
    const [t0, p0] = d.smp[0], v = (this.pos - p0) / Math.max(16, e.timeStamp - t0);
    const moved = this.pos - d.pos, o = this.o;
    if (o.free && o.mode !== 'fade') {
      let to = this.pos + v * 320;
      if (!this.loop) to = clamp(to, this._snap(0), o.center ? this._snap(this.n - 1) : this.max);
      this.index = Math.round(this.frac(to));
      this._animate(to);
      this._changed();
      return;
    }
    const start = this.index;
    let i = Math.round(this.frac(this.pos + v * 120));
    if (i === start && (Math.abs(moved) > 30 || Math.abs(v) > 0.3)) i = start + Math.sign(moved);
    if (!this.loop) i = clamp(i, 0, this.maxIndex);
    this._go(i);
  }

  cancelDrag() {
    if (!this.d) return;
    const on = this.d.on;
    this.d = null;
    if (on) { this.root.classList.remove('ss-dragging'); this._release('drag'); this._animate(this._snap(this.index)); }
  }

  _wheel(e) {
    if (this.locked || this.isStatic || e.target.closest('.ss-viewport') !== this.viewport) return;
    const y = this.o.axis === 'y', main = y ? e.deltaY : e.deltaX, cross = y ? e.deltaX : e.deltaY;
    if (Math.abs(main) <= Math.abs(cross)) return;
    e.preventDefault();
    clearTimeout(this.wt);
    this.wt = setTimeout(() => (this.wlock = false, this.wacc = 0), 160);
    if (this.wlock) return;
    this.wacc = (this.wacc || 0) + main * (this.rtl ? -1 : 1);
    if (Math.abs(this.wacc) > 40) { this.wlock = true; this.wacc > 0 ? this.next() : this.prev(); }
  }

  _key(e) {
    if (e.target.closest('input,textarea,select,[contenteditable]')) return;
    const own = e.target.closest('.ss.ss-ready');
    if (own && own !== this.root) return; // keys inside a nested slider belong to it
    const y = this.o.axis === 'y', k = e.key;
    const back = y ? 'ArrowUp' : this.rtl ? 'ArrowRight' : 'ArrowLeft', fwd = y ? 'ArrowDown' : this.rtl ? 'ArrowLeft' : 'ArrowRight';
    if (k === back) this.prev(); else if (k === fwd) this.next();
    else if (k === 'Home') this.goTo(0); else if (k === 'End') this.goTo(this.loop ? this.n - 1 : this.maxIndex);
    else return;
    e.preventDefault();
  }

  // ---------- autoplay ----------
  play() {
    // an explicit play wins over a video: the video pauses, so nothing talks over the slideshow
    this.vids.forEach((v, p) => { if (v.on) { this._vCmd(p, v, 'pause'); v.on = false; } });
    clearTimeout(this.vTimer);
    this.vTimer = 0;
    ['user', 'hover', 'focus', 'video'].forEach(h => this.holds.delete(h));
    this.hoverOk = true;
    this._autoplay(true);
  }
  pause() { this._hold('user'); }

  _hold(r) { if (!this.holds.has(r)) { this.holds.add(r); this._autoplay(); } }
  _release(r) { if (this.holds.delete(r)) this._autoplay(); }

  _autoplay(reset) {
    const o = this.o;
    if (!o.autoplay || this.isStatic) return;
    if (this.running) { this.remain -= now() - this.t0; clearTimeout(this.timer); this.running = false; }
    if (reset || !(this.remain > 0)) this.remain = o.autoplay;
    const run = this.holds.size === 0;
    if (run) {
      this.t0 = now();
      this.running = true;
      this.timer = setTimeout(() => {
        this.running = false;
        this.remain = 0;
        this.vAuto = true;
        !this.loop && this.index >= this.maxIndex ? this._go(0) : this.next();
        this.vAuto = false;
      }, this.remain);
    }
    this.root.classList.toggle('ss-playing', run);
    if (this.dotsEl) this.dotsEl.classList.toggle('ss-run', run);
    this.viewport.setAttribute('aria-live', run ? 'off' : 'polite');
    if (this.playBtn) {
      const user = this.holds.has('user') || this.holds.has('video');
      this.playBtn.innerHTML = user ? (o.icons && o.icons.play) || icons.play : (o.icons && o.icons.pause) || icons.pause;
      this.playBtn.setAttribute('aria-label', user ? o.labels.play : o.labels.pause);
    }
    if (reset && this.dotsEl) {
      // restart the CSS progress animation of the active dot
      const on = this.dotsEl.querySelector('.ss-on');
      if (on) { on.classList.remove('ss-on'); void on.offsetWidth; on.classList.add('ss-on'); }
    }
  }

  // ---------- video: while one plays autoplay holds; it resumes videoResumeDelay ms after the last one stopped ----------
  _vBind(sig) {
    const r = this.root, cap = { ...sig, capture: true };
    // media and load events do not bubble, but they do pass the capture phase, also for players added later
    const media = (e, on) => {
      if (e.target.tagName !== 'VIDEO') return;
      const v = this.vids.get(e.target) || this._vAdd(e.target);
      if (!v) return;
      if (on) v.played = true;
      else if (e.type === 'pause' && v.on && !e.target.ended) this._vVisitorPaused(e.target);
      v.on = on;
      this._vSync();
    };
    ['play', 'playing'].forEach(n => r.addEventListener(n, e => media(e, true), cap));
    ['pause', 'ended', 'error'].forEach(n => r.addEventListener(n, e => media(e, false), cap));
    r.addEventListener('load', e => {
      if (e.target.tagName !== 'IFRAME') return;
      const v = this.vids.get(e.target) || this._vAdd(e.target);
      if (v) this._vHello(v);
    }, cap);
    addEventListener('message', e => this._vMessage(e), sig);
    D.addEventListener('fullscreenchange', () => this._vSync(), sig);
    r.addEventListener('webkitendfullscreen', () => this._vSync(), cap); // iPhone: its own video fullscreen
    r.querySelectorAll('iframe,video').forEach(p => this._vAdd(p));
    this._vSync();
  }

  _vAdd(p, on) {
    const kind = vKind(p);
    if (!kind) return null;
    const v = this.vids.get(p) || { kind, on: kind === 'html' && !p.paused && !p.ended };
    if (on) v.on = true;
    if (this.vids.get(p) === v) return v;
    this.vids.set(p, v);
    // the player only talks with enablejsapi=1 and our origin; this reloads a frame that lacks them (its load event greets it)
    if (kind === 'yt' && !/[?&]enablejsapi=1/.test(p.src)) {
      const u = new URL(p.src);
      u.searchParams.set('enablejsapi', '1');
      u.searchParams.set('origin', location.origin);
      p.src = u.href;
    } else this._vHello(v);
    return v;
  }

  // a player this library just put on the page after a click: it counts as playing until it says otherwise, so a
  // blocked autoplay or a slow player is not swiped away before the visitor can press its own play button
  videoStarted(p) {
    if (!this.o.autoplay && !this.o.videoAutoplay) return;
    this._vAdd(p, true);
    this._vSync();
  }

  // ask each player for its events, again and again until it answers: its script may start after the load event
  _vHello(v) {
    if (v.kind === 'html') return;
    v.alive = v.ready = false;
    v.tries = 0;
    const tick = () => {
      let wait = 0;
      this.vids.forEach((x, p) => {
        if (x.kind === 'html' || x.alive || x.tries >= 40) return;
        x.tries++;
        wait++;
        this._vListen(p, x);
      });
      if (!wait) { clearInterval(this.vGreet); this.vGreet = 0; }
    };
    if (!this.vGreet) this.vGreet = setInterval(tick, 500);
    tick();
  }

  _vListen(p, v) {
    if (v.kind === 'yt') vPost(p, JSON.stringify({ event: 'listening', id: 'ss', channel: 'widget' }));
    else ['play', 'pause', 'ended'].forEach(value => vPost(p, { method: 'addEventListener', value }));
  }

  // cmd: pause | play | mute | unmute
  _vCmd(p, v, cmd) {
    if (v.kind === 'html') { if (cmd === 'pause') p.pause(); }
    else if (v.kind === 'yt') vPost(p, JSON.stringify({ event: 'command', func: { pause: 'pauseVideo', play: 'playVideo', mute: 'mute', unmute: 'unMute' }[cmd], args: [], id: 'ss', channel: 'widget' }));
    else vPost(p, { pause: { method: 'pause' }, play: { method: 'play' }, mute: { method: 'setVolume', value: 0 }, unmute: { method: 'setVolume', value: 1 } }[cmd]);
  }

  // the active slide changed (or the slider came into view): start its video, once per visit
  _vEnter() {
    const c = this.current;
    if (!this.o.videoAutoplay || this.isOff || !this.vSeen || this.vLast === c || this.holds.has('offscreen') || this.holds.has('hidden')) return;
    this.vLast = c;
    // came back by the slideshow to a video the visitor paused: leave it; a visit of their own clears that
    if (this.vAuto && this.vNoStart.has(c)) return;
    this.vNoStart.delete(c);
    this._emit('videoenter', c); // the gallery creates its player here, so nothing heavy loads before the slide is active
    this.slides[c].querySelectorAll('iframe,video').forEach(p => {
      const v = this.vids.get(p) || this._vAdd(p);
      if (v) this._vStart(p, v);
    });
  }

  _vStart(p, v) {
    const sound = this.o.videoSound;
    v.on = true; // holds the slideshow while the player loads
    v.played = false;
    const giveUp = () => { if (this.vids.get(p) === v && !v.played && v.on) { v.on = false; this._vSync(); } };
    // a player that never starts (blocked, offline) must not stop the slideshow for good
    clearTimeout(this.vDog);
    this.vDog = setTimeout(giveUp, 10000);
    if (v.kind === 'html') {
      p.muted = !sound;
      const muted = () => { p.muted = true; p.play().catch(giveUp); };
      p.play().catch(sound ? muted : giveUp);
    } else {
      v.want = true;
      if (v.ready) this._vGo(p, v);
    }
    this._vSync();
  }

  _vGo(p, v) {
    const sound = this.o.videoSound;
    v.want = false;
    this._vCmd(p, v, sound ? 'unmute' : 'mute'); // only here, at the start: after this the sound is the visitor's
    this._vCmd(p, v, 'play');
    if (!sound) return;
    // a refused start gives no message at all: no playing state soon after the command means refused
    clearTimeout(this.vSound);
    const check = () => {
      if (this.vids.get(p) !== v || v.played || !v.on) return;
      if (v.buffering) { this.vSound = setTimeout(check, 1000); return; } // slow network, not a refusal
      this._vCmd(p, v, 'mute');
      this._vCmd(p, v, 'play');
    };
    this.vSound = setTimeout(check, 2500);
  }

  _vVisitorPaused(p) {
    const i = this.slides.findIndex(s => s.contains(p));
    if (i >= 0) this.vNoStart.add(i);
  }

  _vMessage(e) {
    if (!this.vids.size || !e.source) return;
    let p, v;
    this.vids.forEach((x, k) => { if (x.kind !== 'html' && k.contentWindow === e.source) { p = k; v = x; } });
    if (!v || !V_ORIGINS[v.kind].includes(e.origin)) return;
    let d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (err) { return; } }
    if (!d || typeof d !== 'object') return;
    v.alive = true;
    if (!v.ready && (v.kind === 'vm' || d.event === 'onReady')) {
      v.ready = true;
      if (v.want) this._vGo(p, v);
    }
    let on, st;
    if (v.kind === 'yt') {
      st = d.event === 'onStateChange' ? d.info : (d.event === 'infoDelivery' || d.event === 'initialDelivery') && d.info ? d.info.playerState : null;
      if (st === 1 || st === 3) on = true; // 3 = buffering, still watching
      else if (st === 0 || st === 2) on = false; // ended, paused; -1 and 5 (not started, cued) say nothing
      if (st === 1) v.played = true; // not on 3: a refused start passes through buffering too
      if (st != null) v.buffering = st === 3;
    } else if (d.event === 'ready') this._vListen(p, v);
    else if (d.event === 'play' || d.event === 'playing') on = true;
    else if (d.event === 'pause' || d.event === 'ended') on = false;
    if (on && v.kind === 'vm') v.played = true;
    if (on !== undefined && on !== v.on) {
      // a pause we did not ask for (ours set v.on first) is the visitor's
      if (!on && (v.kind === 'yt' ? st === 2 : d.event === 'pause')) this._vVisitorPaused(p);
      v.on = on;
      this._vSync();
    }
  }

  // after a slide change: a player that left the view is paused and counts as stopped at once
  _vLeave() {
    this.vids.forEach((v, p) => {
      if (v.on && p.isConnected && !this.slides.some(s => s.classList.contains('ss-visible') && s.contains(p))) { this._vCmd(p, v, 'pause'); v.on = false; }
    });
    this._vSync();
  }

  _vSync() {
    this.vids.forEach((_, p) => { if (!p.isConnected) this.vids.delete(p); });
    // a player in its own fullscreen holds too: resuming could move the slide (and remove the player) under the viewer
    if ([...this.vids].some(([p, v]) => v.on || D.fullscreenElement === p || p.webkitDisplayingFullscreen)) {
      clearTimeout(this.vTimer);
      this.vTimer = 0;
      this._hold('video');
    } else if (this.holds.has('video') && !this.vTimer && this.o.videoResumeDelay !== false) {
      this.vTimer = setTimeout(() => this._vResume(), +this.o.videoResumeDelay || 0);
    }
  }

  _vResume() {
    this.vTimer = 0;
    this.holds.delete('video');
    // the pointer (and the focus, after a click in the player) usually still sits on the video just stopped; like play()
    if (this.holds.delete('hover')) this.hoverOk = true;
    if (this.vids.has(D.activeElement)) this.holds.delete('focus');
    this._autoplay(true);
  }

  // ---------- events ----------
  on(name, fn) { (this.ev[name] = this.ev[name] || []).push(fn); return this; }
  off(name, fn) { this.ev[name] = (this.ev[name] || []).filter(f => f !== fn); return this; }
  _emit(name, detail) {
    (this.ev[name] || []).forEach(f => f(detail, this));
    if (name !== 'move') this.root.dispatchEvent(new CustomEvent('ss:' + name, { detail: { slider: this, value: detail } }));
  }

  static initAll(sel = '[data-ss]', scope = D) {
    return [...scope.querySelectorAll(sel)].map(r => r.ssSlider || new Slider(r));
  }
}

export default Slider;
