/**
 * Self-contained 60fps Orthographic 3D Tactical Globe on HTML5 Canvas
 * Zero CDN dependencies — smooth touch drag, inertia, live ISS & pulsing event pins
 */
class TacticalGlobe {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onMarkerTap = options.onMarkerTap || (() => {});

    // Center view over East Asia / Eurasia initially (like user's screenshot)
    this.rotLon = 104;
    this.rotLat = 26;
    this.velLon = 0;
    this.velLat = 0;
    this.targetRot = null;

    this.landPolygons = [];
    this.markers = [];
    this.visibleLayers = new Set(['news', 'wildfires', 'earthquakes']);
    this.issPos = null;

    this.isDragging = false;
    this.dragMoved = false;
    this.lastX = 0;
    this.lastY = 0;
    this.lastInteractTime = 0;
    this.projectedMarkers = [];

    this.labels = [
      { name: '中国', lat: 35.5, lon: 104.0 },
      { name: '俄罗斯', lat: 61.5, lon: 96.0 },
      { name: '美国', lat: 39.5, lon: -98.5 },
      { name: '欧洲', lat: 50.5, lon: 12.0 },
      { name: '乌克兰', lat: 49.0, lon: 31.5 },
      { name: '中东', lat: 28.5, lon: 44.5 },
      { name: '印度', lat: 21.5, lon: 79.0 },
      { name: '日本', lat: 36.2, lon: 138.2 },
      { name: '韩国', lat: 36.5, lon: 127.8 },
      { name: '东南亚', lat: 13.0, lon: 104.5 },
      { name: '澳大利亚', lat: -25.2, lon: 134.0 },
      { name: '伊朗', lat: 32.4, lon: 53.6 },
      { name: '英国', lat: 54.0, lon: -2.0 },
      { name: '巴西', lat: -14.2, lon: -51.9 },
      { name: '非洲', lat: 5.0, lon: 20.0 }
    ];

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.bindEvents();
    this.loadLand();
    this.startLoop();
  }

  async loadLand() {
    try {
      const res = await fetch('./assets/world-land.json');
      if (res.ok) {
        this.landPolygons = await res.json();
      }
    } catch (e) {
      console.warn('Land geometry fallback:', e);
    }
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.max(1, Math.floor(this.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cx = this.width / 2;
    this.cy = this.height / 2;
    this.radius = Math.min(this.width, this.height) * 0.44;
  }

  setMarkers(markers) {
    this.markers = markers;
  }

  setVisibleLayers(layerSet) {
    this.visibleLayers = new Set(layerSet);
  }

  setISS(lat, lon) {
    this.issPos = { lat, lon };
  }

  flyTo(lat, lon) {
    this.targetRot = { lat: Math.max(-68, Math.min(68, lat)), lon };
    this.velLon = 0;
    this.velLat = 0;
    this.lastInteractTime = performance.now();
  }

  bindEvents() {
    const getXY = (e) => {
      if (e.touches && e.touches.length) {
        return { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
      return { x: e.clientX, y: e.clientY };
    };

    const onDown = (e) => {
      const { x, y } = getXY(e);
      this.isDragging = true;
      this.dragMoved = false;
      this.lastX = x;
      this.lastY = y;
      this.velLon = 0;
      this.velLat = 0;
      this.targetRot = null;
      this.lastInteractTime = performance.now();
    };

    const onMove = (e) => {
      if (!this.isDragging) return;
      const { x, y } = getXY(e);
      const dx = x - this.lastX;
      const dy = y - this.lastY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) this.dragMoved = true;
      const sensitivity = 0.34;
      this.rotLon -= dx * sensitivity;
      this.rotLat = Math.max(-72, Math.min(72, this.rotLat + dy * sensitivity));
      this.velLon = -dx * sensitivity * 0.65;
      this.velLat = dy * sensitivity * 0.45;
      this.lastX = x;
      this.lastY = y;
      this.lastInteractTime = performance.now();
    };

    const onUp = (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      if (!this.dragMoved) {
        const rect = this.canvas.getBoundingClientRect();
        const pt = e.changedTouches ? e.changedTouches[0] : e;
        this.handleTap(pt.clientX - rect.left, pt.clientY - rect.top);
      }
    };

    this.canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    this.canvas.addEventListener('touchstart', onDown, { passive: true });
    this.canvas.addEventListener('touchmove', onMove, { passive: true });
    this.canvas.addEventListener('touchend', onUp, { passive: true });
  }

  handleTap(x, y) {
    let best = null;
    let bestDist = 26;
    for (const pm of this.projectedMarkers) {
      const d = Math.hypot(pm.x - x, pm.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = pm.marker;
      }
    }
    if (best) {
      this.onMarkerTap(best);
    }
  }

  project(lat, lon) {
    const toRad = Math.PI / 180;
    const phi = lat * toRad;
    const lam = (lon - this.rotLon) * toRad;
    const phi0 = this.rotLat * toRad;

    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);
    const cosPhi0 = Math.cos(phi0);
    const sinPhi0 = Math.sin(phi0);
    const cosLam = Math.cos(lam);
    const sinLam = Math.sin(lam);

    const z = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosLam;
    const x = this.cx + this.radius * cosPhi * sinLam;
    const y = this.cy - this.radius * (cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosLam);
    return { x, y, z };
  }

  drawGraticule(ctx) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 0.7;

    // Parallels
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath();
      let started = false;
      for (let lon = -180; lon <= 180; lon += 6) {
        const p = this.project(lat, lon);
        if (p.z > 0) {
          if (!started) { ctx.moveTo(p.x, p.y); started = true; }
          else ctx.lineTo(p.x, p.y);
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }

    // Meridians
    for (let lon = -180; lon < 180; lon += 30) {
      ctx.beginPath();
      let started = false;
      for (let lat = -84; lat <= 84; lat += 6) {
        const p = this.project(lat, lon);
        if (p.z > 0) {
          if (!started) { ctx.moveTo(p.x, p.y); started = true; }
          else ctx.lineTo(p.x, p.y);
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }
  }

  drawLand(ctx) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.radius, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = 'rgba(20, 40, 74, 0.88)';
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.28)';
    ctx.lineWidth = 0.8;

    for (const ring of this.landPolygons) {
      let visibleCount = 0;
      const pts = [];
      for (let i = 0; i < ring.length; i++) {
        const p = this.project(ring[i][1], ring[i][0]);
        if (p.z > -0.08) visibleCount++;
        pts.push(p);
      }
      if (visibleCount < 3) continue;

      ctx.beginPath();
      let started = false;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p.z >= -0.02) {
          if (!started) {
            ctx.moveTo(p.x, p.y);
            started = true;
          } else {
            ctx.lineTo(p.x, p.y);
          }
        } else {
          started = false;
        }
      }
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  drawLabels(ctx) {
    ctx.font = '500 10.5px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const lb of this.labels) {
      const p = this.project(lb.lat, lb.lon);
      if (p.z > 0.24) {
        const alpha = Math.min(0.82, (p.z - 0.2) * 1.35);
        ctx.fillStyle = `rgba(203, 213, 225, ${alpha.toFixed(2)})`;
        ctx.fillText(lb.name, p.x, p.y);
      }
    }
  }

  drawMarkers(ctx, now) {
    this.projectedMarkers = [];
    const pulse = (Math.sin(now / 420) + 1) / 2;

    const colorMap = {
      military: '#f43f5e',
      politics: '#38bdf8',
      finance: '#10b981',
      entertainment: '#a78bfa',
      wildfires: '#fb923c',
      volcanoes: '#ef4444',
      storms: '#38bdf8',
      earthquakes: '#eab308'
    };

    for (const m of this.markers) {
      const layerKey = m.layer === 'news' ? 'news' : m.layer;
      if (!this.visibleLayers.has(layerKey)) continue;
      if (typeof m.lat !== 'number' || typeof m.lon !== 'number') continue;

      const p = this.project(m.lat, m.lon);
      if (p.z <= 0.06) continue;

      const color = colorMap[m.category || m.layer] || '#fbbf24';
      const baseR = m.layer === 'news' ? 4.3 : 3.2;

      // Glow ring
      ctx.beginPath();
      ctx.arc(p.x, p.y, baseR + 3 + pulse * 3.8, 0, Math.PI * 2);
      ctx.fillStyle = color + '33';
      ctx.fill();

      // Core dot
      ctx.beginPath();
      ctx.arc(p.x, p.y, baseR, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      this.projectedMarkers.push({ x: p.x, y: p.y, marker: m });
    }

    // Draw Live ISS marker on top
    if (this.issPos) {
      const p = this.project(this.issPos.lat, this.issPos.lon);
      if (p.z > 0.02) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8 + pulse * 5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.font = '700 9.5px ui-monospace, monospace';
        ctx.fillStyle = '#67e8f9';
        ctx.fillText('ISS', p.x, p.y - 12);

        this.projectedMarkers.push({
          x: p.x,
          y: p.y,
          marker: {
            layer: 'iss',
            title: '国际空间站 (ISS) 实时位置',
            subtitle: `北/南纬 ${this.issPos.lat.toFixed(2)}° · 东/西经 ${this.issPos.lon.toFixed(2)}°`
          }
        });
      }
    }
  }

  render(now) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Smooth flyTo interpolation
    if (this.targetRot) {
      let dLon = ((this.targetRot.lon - this.rotLon + 540) % 360) - 180;
      const dLat = this.targetRot.lat - this.rotLat;
      this.rotLon += dLon * 0.1;
      this.rotLat += dLat * 0.1;
      if (Math.abs(dLon) < 0.25 && Math.abs(dLat) < 0.25) {
        this.targetRot = null;
      }
    } else if (!this.isDragging) {
      this.rotLon += this.velLon;
      this.rotLat = Math.max(-72, Math.min(72, this.rotLat + this.velLat));
      this.velLon *= 0.92;
      this.velLat *= 0.92;

      // Subtle slow spin after idle
      if (now - this.lastInteractTime > 5500) {
        this.rotLon += 0.045;
      }
    }

    // Outer atmosphere halo
    const halo = ctx.createRadialGradient(
      this.cx, this.cy, this.radius * 0.88,
      this.cx, this.cy, this.radius * 1.15
    );
    halo.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
    halo.addColorStop(0.6, 'rgba(30, 64, 175, 0.08)');
    halo.addColorStop(1, 'rgba(5, 9, 20, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.radius * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Ocean sphere
    const sphereGrad = ctx.createRadialGradient(
      this.cx - this.radius * 0.3, this.cy - this.radius * 0.3, this.radius * 0.1,
      this.cx, this.cy, this.radius
    );
    sphereGrad.addColorStop(0, '#10284c');
    sphereGrad.addColorStop(0.65, '#09172e');
    sphereGrad.addColorStop(1, '#050d1d');
    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.radius, 0, Math.PI * 2);
    ctx.fill();

    // Sphere rim
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    this.drawGraticule(ctx);
    this.drawLand(ctx);
    this.drawLabels(ctx);
    this.drawMarkers(ctx, now);
  }

  startLoop() {
    const tick = (now) => {
      this.render(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

window.TacticalGlobe = TacticalGlobe;
