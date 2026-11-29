import { fmtMoney } from '../engine/util.js';
import { audio } from '../engine/audio.js';

// ============================================================================
//  Win celebrations (2D layer).
//   pop(amount)        every win: a big "+$X" that punches in, with a sparkle burst
//   win(tier, amount)  BIG / MEGA / JACKPOT: light rays, a rolling count-up that
//                      upgrades BIG -> MEGA -> JACKPOT, coin and confetti rain
//  Everything is placed in the screen area the game panel leaves free (the
//  --free-* CSS variables / ui.free), so it scales with the screen and never
//  covers the buttons. Particles are drawn on one canvas that only runs while
//  something is on screen.
// ============================================================================
const TIERS = ['big', 'mega', 'jackpot'];
const TITLES = { big: 'BIG WIN!', mega: 'MEGA WIN!', jackpot: 'JACKPOT!' };
const COUNT_S = { big: 1.5, mega: 2.6, jackpot: 3.6 }; // count-up length per final tier
const HOLD_S = 1.4;
const CONFETTI = ['#ff4a7a', '#ffd36a', '#4dff9a', '#5bc8ff', '#b07aff', '#ff9a3a', '#ffffff'];
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const rnd = (a, b) => a + Math.random() * (b - a);

export class Celebration {
  constructor(ui) {
    this.ui = ui;
    this.canvas = h('canvas', 'fx-canvas');
    this.g = this.canvas.getContext('2d');
    ui.root.append(this.canvas);
    this.parts = [];
    this.emitters = [];
    this.running = false;
    this.busyUntil = 0;
    this.onPeak = null; // (tier) => void, for 3D effects (shake, light, coin fountain)
    this._resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.dpr = dpr;
      this.canvas.width = Math.round(window.innerWidth * dpr);
      this.canvas.height = Math.round(window.innerHeight * dpr);
    };
    this._resize();
    window.addEventListener('resize', this._resize);
  }

  free() {
    const f = this.ui.free;
    return f && f.w > 10 ? f : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
  }
  /** Particle budget scales with the free area: phones get fewer, big screens more. */
  scale() { const f = this.free(); return Math.min(1.4, Math.max(0.35, (f.w * f.h) / (1280 * 620))); }
  busyFor() { return Math.max(0, this.busyUntil - performance.now()); }

  // ------------------------------------------------------------ small wins
  pop(amount) {
    if (!(amount > 0)) return;
    const now = performance.now();
    // rapid wins (auto-spin, Plinko balls) add up in one pop instead of stacking
    if (this._pop && now - this._popT < 700) { this._popSum += amount; this._pop.textContent = '+' + fmtMoney(this._popSum); this._restart(this._pop, 'fx-pop'); }
    else {
      if (this._pop) this._pop.remove();
      this._popSum = amount;
      this._pop = h('div', 'fx-pop', '+' + fmtMoney(amount));
      this.ui.root.append(this._pop);
    }
    this._popT = now;
    const el = this._pop;
    clearTimeout(this._popTimer);
    this._popTimer = setTimeout(() => { el.remove(); if (this._pop === el) this._pop = null; }, 1300);
    const f = this.free();
    this.burst(f.x + f.w / 2, f.y + f.h * 0.42, Math.round(22 * this.scale() + 6), 0.8);
  }

  // ------------------------------------------------------------ big wins
  /** BIG / MEGA / JACKPOT sequence. Returns its length in ms. */
  win(tier, amount) {
    this.clearWin();
    const steps = TIERS.slice(0, TIERS.indexOf(tier) + 1);
    const count = COUNT_S[tier] * 1000, total = count + HOLD_S * 1000;
    this.busyUntil = performance.now() + total + 300;
    const el = h('div', 'fx-win ' + steps[0], `<div class="rays"></div><div class="glow"></div><div class="stack"><div class="tier"></div><div class="amt">$0</div></div>`);
    const tierEl = el.querySelector('.tier'), amtEl = el.querySelector('.amt');
    this.ui.root.append(el);
    this._win = el;
    const t0 = performance.now();
    let step = -1, lastTick = 0;
    const setStep = (i) => {
      step = i;
      const name = steps[i];
      el.className = 'fx-win ' + name;
      tierEl.textContent = TITLES[name];
      this._restart(tierEl, 'tier');
      const f = this.free();
      this.burst(f.x + f.w / 2, f.y + f.h * 0.44, Math.round((name === 'big' ? 55 : name === 'mega' ? 85 : 120) * this.scale()), name === 'jackpot' ? 1.5 : 1.15);
      this.rain(name, count - (performance.now() - t0) + 600);
      if (i > 0) audio.play('tierUp');
      if (this.onPeak) this.onPeak(name, i === steps.length - 1);
    };
    setStep(0);
    const tick = () => {
      if (this._win !== el) return;
      const t = performance.now() - t0;
      const k = Math.min(1, t / count);
      const shown = amount * (1 - Math.pow(1 - k, 2.2)); // ease-out roll-up
      amtEl.textContent = '+' + fmtMoney(Math.round(shown));
      const want = Math.min(steps.length - 1, Math.floor(k * steps.length * 0.999));
      if (want > step) setStep(want);
      if (k < 1 && t - lastTick > 75) { lastTick = t; audio.play('countTick', { k }); }
      if (k >= 1 && !el._done) { el._done = true; amtEl.classList.add('done'); this._restart(amtEl, 'amt done'); audio.play('cash', { vol: 0.8 }); }
      if (t < total) requestAnimationFrame(tick);
      else { el.classList.add('out'); setTimeout(() => el.remove(), 520); if (this._win === el) this._win = null; }
    };
    requestAnimationFrame(tick);
    return total;
  }
  clearWin() { if (this._win) { this._win.remove(); this._win = null; } }

  // ------------------------------------------------------------ particles
  /** Radial burst of sparkles and coins from a screen point. */
  burst(x, y, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(180, 720) * power;
      const coin = Math.random() < 0.45;
      this.parts.push({
        kind: coin ? 'coin' : 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - rnd(80, 260) * power,
        g: coin ? 900 : 380, drag: coin ? 0.6 : 2.4, r: coin ? rnd(7, 13) : rnd(2, 4.5), spin: rnd(0, 6), vs: rnd(6, 14),
        life: coin ? rnd(1.1, 1.8) : rnd(0.5, 1.0), t: 0, col: coin ? null : Math.random() < 0.7 ? '#fff3b0' : '#ffd36a',
      });
    }
    this.start();
  }
  /** Coins (and confetti for MEGA/JACKPOT) raining over the free area for `ms`. */
  rain(tier, ms) {
    const s = this.scale();
    const rate = (tier === 'big' ? 38 : tier === 'mega' ? 70 : 110) * s; // per second
    this.emitters.push({ until: performance.now() + Math.max(400, ms), rate, confetti: tier !== 'big', acc: 0 });
    this.start();
  }
  start() {
    if (this.running) return;
    this.running = true;
    this.canvas.style.display = 'block';
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.step(dt, now);
      if (this.parts.length || this.emitters.length) requestAnimationFrame(loop);
      else { this.running = false; this.g.clearRect(0, 0, this.canvas.width, this.canvas.height); this.canvas.style.display = 'none'; }
    };
    requestAnimationFrame(loop);
  }
  step(dt, now) {
    const f = this.free();
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      e.acc += e.rate * dt;
      while (e.acc >= 1) {
        e.acc -= 1;
        const conf = e.confetti && Math.random() < 0.45;
        this.parts.push({
          kind: conf ? 'conf' : 'coin', x: f.x + Math.random() * f.w, y: f.y - 20, vx: rnd(-40, 40), vy: rnd(120, 300),
          g: conf ? 160 : 700, drag: conf ? 1.2 : 0.25, r: conf ? rnd(5, 9) : rnd(8, 15), spin: rnd(0, 6), vs: conf ? rnd(4, 10) : rnd(5, 12),
          life: 6, t: 0, col: conf ? CONFETTI[(Math.random() * CONFETTI.length) | 0] : null, sway: rnd(0, 6), floor: f.y + f.h + 30,
        });
      }
      if (now > e.until) this.emitters.splice(i, 1);
    }
    const g = this.g, d = this.dpr;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, this.canvas.width / d, this.canvas.height / d);
    // rain stays inside the free area so the panel stays readable
    g.save();
    g.beginPath(); g.rect(f.x, f.y, f.w, f.h); g.clip();
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.t += dt;
      p.vx *= 1 - p.drag * dt; p.vy = p.vy * (1 - p.drag * dt) + p.g * dt;
      if (p.kind === 'conf') p.vx += Math.sin(p.t * 3 + p.sway) * 120 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.spin += p.vs * dt;
      const fade = Math.min(1, (p.life - p.t) / 0.35);
      if (p.t > p.life || (p.floor && p.y > p.floor) || p.y > window.innerHeight + 40) { this.parts.splice(i, 1); continue; }
      g.globalAlpha = Math.max(0, fade);
      if (p.kind === 'coin') {
        const w = Math.max(0.15, Math.abs(Math.cos(p.spin))) * p.r;
        g.fillStyle = '#a86a0a'; g.beginPath(); g.ellipse(p.x, p.y, w + 1.2, p.r + 1.2, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = Math.cos(p.spin) > 0 ? '#ffc23a' : '#e8a020'; g.beginPath(); g.ellipse(p.x, p.y, w, p.r, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,248,190,.85)'; g.beginPath(); g.ellipse(p.x - w * 0.3, p.y - p.r * 0.35, w * 0.32, p.r * 0.28, 0, 0, Math.PI * 2); g.fill();
      } else if (p.kind === 'conf') {
        g.save(); g.translate(p.x, p.y); g.rotate(p.spin * 0.6); g.scale(1, Math.cos(p.spin));
        g.fillStyle = p.col; g.fillRect(-p.r * 0.5, -p.r * 0.25, p.r, p.r * 0.5); g.restore();
      } else {
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, p.r * (1 - p.t / p.life * 0.6), 0, Math.PI * 2); g.fill();
        g.globalCompositeOperation = 'source-over';
      }
    }
    g.restore();
    g.globalAlpha = 1;
  }
  _restart(el, cls) { el.className = ''; void el.offsetWidth; el.className = cls; }
}
