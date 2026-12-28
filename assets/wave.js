/**
 * Ambient Flowing Silk-Wave Canvas
 * Eye-friendly, low-glare velvety plum-rose silk ribbons + subtle drifting particles.
 * Inspired by warm dark ambient gradients — smooth, organic, never harsh.
 */
class AmbientWave {
  constructor(canvas) {
    this.canvas = canvas;
    if (!canvas) return;
    this.ctx = canvas.getContext('2d');
    this.t = 0;
    this.rafId = null;
    this.paused = false;
    this.inView = true;
    this.reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.particles = Array.from({ length: 18 }, (_, i) => ({
      x: (i * 0.061 + 0.04) % 1,
      y: 0.18 + ((i * 37) % 68) / 100,
      r: 1.1 + (i % 3) * 0.9,
      speed: 0.00018 + (i % 4) * 0.00009,
      phase: i * 1.1,
      alpha: 0.14 + (i % 4) * 0.07,
    }));

    this.resize();
    window.addEventListener('resize', () => {
      this.resize();
      this.syncActive();
    });
    document.addEventListener('visibilitychange', () => this.syncActive());
    if (typeof IntersectionObserver === 'function') {
      const obs = new IntersectionObserver(
        (entries) => {
          this.inView = Boolean(entries[0]?.isIntersecting);
          this.syncActive();
        },
        { threshold: 0.02 }
      );
      obs.observe(this.canvas);
    }
    this.syncActive();
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(260, rect.width || 360);
    this.h = Math.max(120, rect.height || 170);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.reducedMotion) this.render();
  }

  isLight() {
    return document.documentElement.getAttribute('data-theme') === 'light';
  }

  render() {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    const light = this.isLight();

    ctx.clearRect(0, 0, w, h);

    // Base velvety eye-friendly gradient
    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (light) {
      bg.addColorStop(0, '#f4e9ec');
      bg.addColorStop(0.55, '#f0dfe4');
      bg.addColorStop(1, '#ece3e8');
    } else {
      bg.addColorStop(0, '#27121d');
      bg.addColorStop(0.45, '#461a2e');
      bg.addColorStop(0.82, '#64283b');
      bg.addColorStop(1, '#261b26');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft glow on right-center (calm, warm, low-glare)
    const orb = ctx.createRadialGradient(w * 0.72, h * 0.42, 8, w * 0.72, h * 0.42, w * 0.65);
    if (light) {
      orb.addColorStop(0, 'rgba(205, 118, 134, 0.22)');
      orb.addColorStop(1, 'rgba(205, 118, 134, 0)');
    } else {
      orb.addColorStop(0, 'rgba(218, 108, 126, 0.28)');
      orb.addColorStop(0.6, 'rgba(136, 48, 78, 0.12)');
      orb.addColorStop(1, 'rgba(20, 14, 22, 0)');
    }
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, w, h);

    // 3 interwoven translucent silk sine waves
    const waves = [
      { amp: h * 0.14, freq: 0.0115, speed: 0.62, yOff: h * 0.56, lw: 2.1, alpha: light ? 0.34 : 0.32, blur: 6 },
      { amp: h * 0.11, freq: 0.0145, speed: -0.48, yOff: h * 0.50, lw: 1.6, alpha: light ? 0.24 : 0.24, blur: 4 },
      { amp: h * 0.08, freq: 0.009, speed: 0.34, yOff: h * 0.62, lw: 1.1, alpha: light ? 0.18 : 0.16, blur: 2 },
    ];

    for (let idx = 0; idx < waves.length; idx++) {
      const wave = waves[idx];
      ctx.save();
      ctx.beginPath();
      for (let x = -6; x <= w + 6; x += 6) {
        const y =
          wave.yOff +
          Math.sin(x * wave.freq + this.t * wave.speed + idx * 1.9) * wave.amp +
          Math.cos(x * wave.freq * 0.5 - this.t * 0.35) * (wave.amp * 0.28);
        if (x === -6) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const strokeGrad = ctx.createLinearGradient(0, 0, w, 0);
      if (light) {
        strokeGrad.addColorStop(0, `rgba(168, 72, 92, ${wave.alpha * 0.35})`);
        strokeGrad.addColorStop(0.5, `rgba(186, 86, 106, ${wave.alpha})`);
        strokeGrad.addColorStop(1, `rgba(148, 66, 86, ${wave.alpha * 0.25})`);
      } else {
        strokeGrad.addColorStop(0, `rgba(246, 206, 214, ${wave.alpha * 0.35})`);
        strokeGrad.addColorStop(0.5, `rgba(255, 226, 232, ${wave.alpha})`);
        strokeGrad.addColorStop(1, `rgba(230, 148, 164, ${wave.alpha * 0.2})`);
      }
      ctx.strokeStyle = strokeGrad;
      ctx.lineWidth = wave.lw;
      ctx.shadowColor = light ? 'rgba(184, 82, 102, 0.22)' : 'rgba(255, 198, 210, 0.35)';
      ctx.shadowBlur = wave.blur;
      ctx.stroke();
      ctx.restore();
    }

    // Soft floating dust bokeh dots
    for (const p of this.particles) {
      const px = ((p.x + this.t * p.speed * 14) % 1) * w;
      const py = p.y * h + Math.sin(this.t * 0.8 + p.phase) * 5;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fillStyle = light
        ? `rgba(168, 74, 94, ${p.alpha * 0.55})`
        : `rgba(255, 224, 230, ${p.alpha})`;
      ctx.fill();
    }

    // Subtle dark readability veil at bottom so text is always crisp
    const veil = ctx.createLinearGradient(0, 0, 0, h);
    if (light) {
      veil.addColorStop(0, 'rgba(255, 250, 250, 0.14)');
      veil.addColorStop(1, 'rgba(248, 242, 244, 0.52)');
    } else {
      veil.addColorStop(0, 'rgba(15, 16, 21, 0.18)');
      veil.addColorStop(1, 'rgba(15, 16, 21, 0.62)');
    }
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, w, h);
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    this.syncActive();
  }

  syncActive() {
    if (!this.canvas) return;
    const isVisible = !document.hidden && !this.paused && this.inView && this.canvas.offsetParent !== null;
    if (isVisible) this.start();
    else this.stop();
  }

  start() {
    if (!this.canvas || this.rafId) return;
    if (this.reducedMotion) {
      this.render();
      return;
    }
    const tick = () => {
      this.t += 0.014;
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}

window.AmbientWave = AmbientWave;