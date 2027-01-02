/**
 * Self-contained 60fps Orthographic 3D Tactical Globe on HTML5 Canvas
 * - Smooth pinch-to-zoom (touch) + mouse wheel zoom + programmatic zoomIn/zoomOut/reset
 * - Deterministic golden-angle anti-clumping spiral for co-located pins
 * - Crisp, compact markers with distinct shapes & non-colliding colors per layer/category
 * - Live ISS telemetry & optional per-category news filtering
 */
class TacticalGlobe {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onMarkerTap = options.onMarkerTap || (() => {});
    this.onZoomChange = options.onZoomChange || (() => {});

    // Center view over East Asia / Eurasia initially
    this.defaultRotLon = 104;
    this.defaultRotLat = 26;
    this.rotLon = this.defaultRotLon;
    this.rotLat = this.defaultRotLat;
    this.velLon = 0;
    this.velLat = 0;
    this.targetRot = null;

    // Zoom state (1.0x .. 3.2x)
    this.minZoom = 1.0;
    this.maxZoom = 3.2;
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this._lastReportedZoom = '1.0';

    this.landPolygons = [];
    this.markers = [];
    // Clean uncluttered default layers: news + earthquakes + storms (wildfires/floods/volcanoes on demand)
    this.visibleLayers = new Set(['news', 'earthquakes', 'storms']);
    this.activeNewsCategory = null; // null = all categories
    this.selectedMarker = null;
    this.issPos = null;

    this.isDragging = false;
    this.isPinching = false;
    this.pinchStartDist = 0;
    this.pinchStartZoom = 1.0;
    this.dragMoved = false;
    this.lastX = 0;
    this.lastY = 0;
    this.lastInteractTime = 0;
    this.projectedMarkers = [];

    this.labels = [
      { name: '中国', lat: 35.5, lon: 104.0, minZ: 1.0 },
      { name: '台湾', lat: 23.8, lon: 121.0, minZ: 1.35 },
      { name: '俄罗斯', lat: 61.5, lon: 96.0, minZ: 1.0 },
      { name: '美国', lat: 39.5, lon: -98.5, minZ: 1.0 },
      { name: '欧洲', lat: 50.5, lon: 12.0, minZ: 1.0 },
      { name: '乌克兰', lat: 49.0, lon: 31.5, minZ: 1.1 },
      { name: '中东', lat: 28.5, lon: 44.5, minZ: 1.0 },
      { name: '霍尔木兹', lat: 26.6, lon: 56.3, minZ: 1.65 },
      { name: '红海', lat: 20.0, lon: 38.5, minZ: 1.55 },
      { name: '印度', lat: 21.5, lon: 79.0, minZ: 1.0 },
      { name: '日本', lat: 36.2, lon: 138.2, minZ: 1.0 },
      { name: '韩国', lat: 36.5, lon: 127.8, minZ: 1.35 },
      { name: '南海', lat: 14.5, lon: 114.5, minZ: 1.45 },
      { name: '东南亚', lat: 13.0, lon: 103.5, minZ: 1.0 },
      { name: '澳大利亚', lat: -25.2, lon: 134.0, minZ: 1.0 },
      { name: '伊朗', lat: 32.4, lon: 53.6, minZ: 1.2 },
      { name: '英国', lat: 54.0, lon: -2.0, minZ: 1.2 },
      { name: '法国', lat: 46.8, lon: 2.4, minZ: 1.55 },
      { name: '巴西', lat: -14.2, lon: -51.9, minZ: 1.0 },
      { name: '非洲', lat: 5.0, lon: 20.0, minZ: 1.0 }
    ];

    // Editorial theme-matched palettes (Dark warm-slate & Light warm-parchment)
    this.darkNewsColors = {
      ai: '#68b5c9',
      military: '#cf7d72',
      politics: '#8fa0d4',
      finance: '#c4a96e',
      gaming: '#74bc9f',
      entertainment: '#b392c4',
    };
    this.lightNewsColors = {
      ai: '#26788e',
      military: '#b0564b',
      politics: '#4c629c',
      finance: '#967730',
      gaming: '#2e8465',
      entertainment: '#7f5794',
    };
    this.darkDisasterColors = {
      earthquakes: '#d87488',
      storms: '#67a7be',
      wildfires: '#d88a52',
      floods: '#6a9fd6',
      volcanoes: '#cf6358',
    };
    this.lightDisasterColors = {
      earthquakes: '#a6495d',
      storms: '#2f748c',
      wildfires: '#b86228',
      floods: '#376ea8',
      volcanoes: '#b2443a',
    };
    this.newsColors = this.darkNewsColors;
    this.disasterColors = this.darkDisasterColors;

    this.resize();
    this.rafId = null;
    this.paused = false;
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopLoop();
      else if (!this.paused) this.startLoop();
    });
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
    this.baseRadius = Math.min(this.width, this.height) * 0.44;
    this.radius = this.baseRadius * this.zoom;
  }

  /**
   * Spread co-located or tightly clustered markers along a tiny golden-angle spiral
   * so overlapping country-centroid pins never fuse into one unclickable blob.
   */
  spreadOverlappingMarkers(markers) {
    const goldenAngle = 2.399963229728653; // ~137.508 deg
    const buckets = new Map();
    const out = markers.map((m) => ({ ...m, _dispLat: m.lat, _dispLon: m.lon }));

    for (const m of out) {
      if (typeof m.lat !== 'number' || typeof m.lon !== 'number') continue;
      // Group markers within ~1.5 deg grid cells
      const key = `${Math.round(m.lat / 1.5)}_${Math.round(m.lon / 1.5)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(m);
    }

    for (const list of buckets.values()) {
      if (list.length <= 1) continue;
      for (let i = 0; i < list.length; i++) {
        if (i === 0) continue;
        const m = list[i];
        const angle = i * goldenAngle;
        const stepDeg = 1.15 * Math.sqrt(i); // compact 1.1°..3.4° cluster
        const cosLat = Math.max(0.35, Math.cos((m.lat * Math.PI) / 180));
        m._dispLat = Math.max(-80, Math.min(80, m.lat + Math.sin(angle) * stepDeg));
        m._dispLon = m.lon + (Math.cos(angle) * stepDeg) / cosLat;
      }
    }
    return out;
  }

  setMarkers(markers) {
    this.markers = this.spreadOverlappingMarkers(markers || []);
  }

  setVisibleLayers(layerSet) {
    this.visibleLayers = new Set(layerSet);
  }

  setActiveNewsCategory(catOrNull) {
    this.activeNewsCategory = catOrNull || null;
  }

  setISS(lat, lon) {
    this.issPos = { lat, lon };
  }

  setZoom(nextZoom) {
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, nextZoom));
    this.lastInteractTime = performance.now();
  }

  zoomIn() {
    this.setZoom(this.targetZoom * 1.35);
  }

  zoomOut() {
    this.setZoom(this.targetZoom / 1.35);
  }

  resetView() {
    this.targetZoom = 1.0;
    this.selectedMarker = null;
    this.onMarkerTap(null);
    this.flyTo(this.defaultRotLat, this.defaultRotLon);
  }

  flyTo(lat, lon, optionalZoom = null) {
    this.targetRot = { lat: Math.max(-68, Math.min(68, lat)), lon };
    if (typeof optionalZoom === 'number') {
      this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, optionalZoom));
    }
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
    const getPinchDist = (touches) => {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.hypot(dx, dy);
    };

    const onDown = (e) => {
      if (e.touches && e.touches.length === 2) {
        this.isPinching = true;
        this.isDragging = false;
        this.dragMoved = true;
        this.pinchStartDist = Math.max(10, getPinchDist(e.touches));
        this.pinchStartZoom = this.targetZoom;
        this.targetRot = null;
        this.lastInteractTime = performance.now();
        return;
      }
      const { x, y } = getXY(e);
      this.isDragging = true;
      this.isPinching = false;
      this.dragMoved = false;
      this.lastX = x;
      this.lastY = y;
      this.velLon = 0;
      this.velLat = 0;
      this.targetRot = null;
      this.lastInteractTime = performance.now();
    };

    const onMove = (e) => {
      if (e.touches && e.touches.length === 2) {
        if (!this.isPinching) {
          this.isPinching = true;
          this.isDragging = false;
          this.pinchStartDist = Math.max(10, getPinchDist(e.touches));
          this.pinchStartZoom = this.targetZoom;
        }
        e.preventDefault();
        const dist = getPinchDist(e.touches);
        const ratio = dist / this.pinchStartDist;
        this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.pinchStartZoom * ratio));
        this.dragMoved = true;
        this.lastInteractTime = performance.now();
        return;
      }
      if (!this.isDragging) return;
      const { x, y } = getXY(e);
      const dx = x - this.lastX;
      const dy = y - this.lastY;
      if (Math.abs(dx) > 2.5 || Math.abs(dy) > 2.5) this.dragMoved = true;
      // Scale drag sensitivity inversely with zoom so zoomed inspection feels steady
      const sensitivity = 0.34 / Math.max(1, this.zoom);
      this.rotLon -= dx * sensitivity;
      this.rotLat = Math.max(-74, Math.min(74, this.rotLat + dy * sensitivity));
      this.velLon = -dx * sensitivity * 0.6;
      this.velLat = dy * sensitivity * 0.4;
      this.lastX = x;
      this.lastY = y;
      this.lastInteractTime = performance.now();
    };

    const onUp = (e) => {
      if (this.isPinching) {
        if (!e.touches || e.touches.length < 2) {
          this.isPinching = false;
        }
        return;
      }
      if (!this.isDragging) return;
      this.isDragging = false;
      if (!this.dragMoved) {
        const rect = this.canvas.getBoundingClientRect();
        const pt = e.changedTouches ? e.changedTouches[0] : e;
        this.handleTap(pt.clientX - rect.left, pt.clientY - rect.top);
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      this.setZoom(this.targetZoom * factor);
    };

    this.canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    this.canvas.addEventListener('touchstart', onDown, { passive: true });
    this.canvas.addEventListener('touchmove', onMove, { passive: false });
    this.canvas.addEventListener('touchend', onUp, { passive: true });
    this.canvas.addEventListener('wheel', onWheel, { passive: false });
  }

  handleTap(x, y) {
    let best = null;
    let bestDist = 18;
    for (const pm of this.projectedMarkers) {
      const d = Math.hypot(pm.x - x, pm.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = pm.marker;
      }
    }
    this.selectedMarker = best;
    this.onMarkerTap(best);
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

  isLight() {
    return document.documentElement.getAttribute('data-theme') === 'light';
  }

  drawGraticule(ctx) {
    ctx.strokeStyle = this.isLight() ? 'rgba(36, 33, 36, 0.07)' : 'rgba(236, 234, 231, 0.055)';
    ctx.lineWidth = 0.65;
    const step = this.zoom > 1.7 ? 15 : 30;

    for (let lat = -60; lat <= 60; lat += step) {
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

    for (let lon = -180; lon < 180; lon += step) {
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

    const light = this.isLight();
    ctx.fillStyle = light ? 'rgba(210, 202, 187, 0.94)' : 'rgba(42, 46, 58, 0.92)';
    ctx.strokeStyle = light ? 'rgba(92, 86, 82, 0.42)' : 'rgba(186, 184, 194, 0.26)';
    ctx.lineWidth = 0.85;

    const R = this.radius;
    const cx = this.cx;
    const cy = this.cy;

    // Project a point onto the outer horizon rim circle
    const rimAngle = (dx, dy) => Math.atan2(dy, dx);
    const rimPoint = (dx, dy) => {
      const len = Math.hypot(dx, dy) || 1;
      return { x: cx + (R * dx) / len, y: cy + (R * dy) / len, ang: Math.atan2(dy, dx) };
    };
    const horizonIntersect = (a, b) => {
      const t = a.z / (a.z - b.z);
      const dx = (a.x - cx) + ((b.x - cx) - (a.x - cx)) * t;
      const dy = (a.y - cy) + ((b.y - cy) - (a.y - cy)) * t;
      return rimPoint(dx, dy);
    };
    const traceArcShort = (a0, a1) => {
      let d = a1 - a0;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) > 0.002) {
        ctx.arc(cx, cy, R, a0, a0 + d, d < 0);
      }
    };

    for (const ring of this.landPolygons) {
      const n = ring.length;
      if (n < 3) continue;

      let frontCount = 0;
      const pts = new Array(n);
      for (let i = 0; i < n; i++) {
        const p = this.project(ring[i][1], ring[i][0]);
        if (p.z > 0) frontCount++;
        pts[i] = p;
      }
      if (frontCount === 0) continue;

      // 1. Exact horizon-clipped closed fill path (traces globe rim arcs for back-side segments — zero distortion)
      ctx.beginPath();
      const first = pts[0];
      if (first.z >= 0) {
        ctx.moveTo(first.x, first.y);
      } else {
        const rp = rimPoint(first.x - cx, first.y - cy);
        ctx.moveTo(rp.x, rp.y);
      }

      for (let i = 0; i < n; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) % n];
        if (p0.z >= 0 && p1.z >= 0) {
          ctx.lineTo(p1.x, p1.y);
        } else if (p0.z >= 0 && p1.z < 0) {
          const h = horizonIntersect(p0, p1);
          ctx.lineTo(h.x, h.y);
          const r1 = rimPoint(p1.x - cx, p1.y - cy);
          traceArcShort(h.ang, r1.ang);
        } else if (p0.z < 0 && p1.z >= 0) {
          const r0 = rimPoint(p0.x - cx, p0.y - cy);
          const h = horizonIntersect(p0, p1);
          traceArcShort(r0.ang, h.ang);
          ctx.lineTo(p1.x, p1.y);
        } else {
          const a0 = rimAngle(p0.x - cx, p0.y - cy);
          const a1 = rimAngle(p1.x - cx, p1.y - cy);
          traceArcShort(a0, a1);
        }
      }
      ctx.closePath();
      ctx.fill();

      // 2. Crisp coastline stroke strictly on front hemisphere segments
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) % n];
        if (p0.z >= 0 && p1.z >= 0) {
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
        } else if (p0.z >= 0 && p1.z < 0) {
          const h = horizonIntersect(p0, p1);
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(h.x, h.y);
        } else if (p0.z < 0 && p1.z >= 0) {
          const h = horizonIntersect(p0, p1);
          ctx.moveTo(h.x, h.y);
          ctx.lineTo(p1.x, p1.y);
        }
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  drawLabels(ctx) {
    const fontSize = this.zoom > 1.8 ? 11 : 10;
    ctx.font = `500 ${fontSize}px -apple-system, "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const light = this.isLight();
    for (const lb of this.labels) {
      if (this.zoom < (lb.minZ || 1.0)) continue;
      const p = this.project(lb.lat, lb.lon);
      if (p.z > 0.24 && p.x > -20 && p.x < this.width + 20 && p.y > -20 && p.y < this.height + 20) {
        const alpha = Math.min(0.76, (p.z - 0.2) * 1.3);
        ctx.fillStyle = light
          ? `rgba(48, 44, 48, ${alpha.toFixed(2)})`
          : `rgba(222, 220, 216, ${alpha.toFixed(2)})`;
        ctx.fillText(lb.name, p.x, p.y);
      }
    }
  }

  _drawDisasterPin(ctx, layer, x, y, pulse, marker) {
    const light = this.isLight();
    const color = (light ? this.lightDisasterColors : this.darkDisasterColors)[layer] || '#ffffff';
    const rimColor = light ? 'rgba(252, 251, 249, 0.92)' : 'rgba(14, 16, 22, 0.88)';

    if (layer === 'earthquakes') {
      const mag = Number(marker.mag || 4.8);
      const rCore = mag >= 6.0 ? 3.2 : 2.3;
      const rWave = rCore + 2.4 + pulse * (mag >= 5.5 ? 4.8 : 3.2);
      const rgb = light ? '166, 73, 93' : '216, 116, 136';

      ctx.beginPath();
      ctx.arc(x, y, rWave, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${rgb}, ${(0.62 - pulse * 0.42).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, y, rCore + 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${rgb}, 0.5)`;
      ctx.lineWidth = 0.9;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, y, rCore, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      return;
    }

    if (layer === 'storms') {
      const spin = (performance.now() / 700) % (Math.PI * 2);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(spin);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.arc(0, 0, 4.6, 0.2, Math.PI * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 4.6, Math.PI + 0.2, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 1.9, 0, Math.PI * 2);
      ctx.fillStyle = light ? '#faf8f4' : '#e6eff2';
      ctx.fill();
      ctx.restore();
      return;
    }

    if (layer === 'wildfires') {
      const s = 3.8;
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s * 0.92, y + s * 0.78);
      ctx.lineTo(x - s * 0.92, y + s * 0.78);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 0.85;
      ctx.stroke();
      return;
    }

    if (layer === 'floods') {
      const s = 3.8;
      ctx.beginPath();
      ctx.moveTo(x, y + s);
      ctx.lineTo(x + s * 0.9, y - s * 0.75);
      ctx.lineTo(x - s * 0.9, y - s * 0.75);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 0.85;
      ctx.stroke();
      return;
    }

    if (layer === 'volcanoes') {
      const s = 4.4;
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s * 0.85, y);
      ctx.lineTo(x, y + s);
      ctx.lineTo(x - s * 0.85, y);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
  }

  drawMarkers(ctx, now) {
    this.projectedMarkers = [];
    const pulse = (Math.sin(now / 450) + 1) / 2;
    // Slightly compact pins at 1x, crisp & clear when zoomed in
    const newsR = this.zoom > 1.8 ? 3.2 : 2.75;

    // Draw news pins first, then disasters on top so natural events aren't buried
    const ordered = [
      ...this.markers.filter((m) => m.layer === 'news'),
      ...this.markers.filter((m) => m.layer !== 'news'),
    ];

    for (const m of ordered) {
      const layerKey = m.layer === 'news' ? 'news' : m.layer;
      if (!this.visibleLayers.has(layerKey)) continue;
      if (layerKey === 'news' && this.activeNewsCategory && m.category !== this.activeNewsCategory) continue;

      const lat = typeof m._dispLat === 'number' ? m._dispLat : m.lat;
      const lon = typeof m._dispLon === 'number' ? m._dispLon : m.lon;
      if (typeof lat !== 'number' || typeof lon !== 'number') continue;

      const p = this.project(lat, lon);
      if (p.z <= 0.06) continue;
      if (p.x < -12 || p.x > this.width + 12 || p.y < -12 || p.y > this.height + 12) continue;

      if (layerKey === 'news') {
        const light = this.isLight();
        const palette = light ? this.lightNewsColors : this.darkNewsColors;
        const color = palette[m.category] || '#94a3b8';

        ctx.beginPath();
        ctx.arc(p.x, p.y, newsR + 1.8, 0, Math.PI * 2);
        ctx.fillStyle = color + (light ? '33' : '2b');
        ctx.fill();

        if (m.isUnverified) {
          ctx.save();
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.arc(p.x, p.y, newsR + 2.6, 0, Math.PI * 2);
          ctx.strokeStyle = light ? 'rgba(168, 100, 22, 0.82)' : 'rgba(216, 155, 86, 0.82)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
          ctx.restore();
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, newsR, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = light ? 'rgba(252, 251, 249, 0.92)' : 'rgba(14, 16, 22, 0.85)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        this._drawDisasterPin(ctx, layerKey, p.x, p.y, pulse, m);
      }

      if (this.selectedMarker && this.selectedMarker === m) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7.5 + pulse * 1.5, 0, Math.PI * 2);
        ctx.strokeStyle = this.isLight() ? '#222022' : '#eceae7';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      this.projectedMarkers.push({ x: p.x, y: p.y, marker: m });
    }

    if (this.issPos) {
      const light = this.isLight();
      const p = this.project(this.issPos.lat, this.issPos.lon);
      if (p.z > 0.02 && p.x > -20 && p.x < this.width + 20 && p.y > -20 && p.y < this.height + 20) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7 + pulse * 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = light ? 'rgba(140, 100, 46, 0.55)' : 'rgba(214, 182, 132, 0.58)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = light ? '#8c642e' : '#eceae7';
        ctx.fill();

        ctx.font = '700 9px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = light ? '#8c642e' : '#d6b684';
        ctx.fillText('ISS', p.x, p.y - 10);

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
    const light = this.isLight();
    ctx.clearRect(0, 0, this.width, this.height);

    // Smooth zoom interpolation
    if (Math.abs(this.targetZoom - this.zoom) > 0.002) {
      this.zoom += (this.targetZoom - this.zoom) * 0.18;
      this.radius = this.baseRadius * this.zoom;
      const zStr = this.zoom.toFixed(1);
      if (zStr !== this._lastReportedZoom) {
        this._lastReportedZoom = zStr;
        this.onZoomChange(this.zoom);
      }
    } else if (this.zoom !== this.targetZoom) {
      this.zoom = this.targetZoom;
      this.radius = this.baseRadius * this.zoom;
    }

    // Smooth flyTo interpolation
    if (this.targetRot) {
      let dLon = ((this.targetRot.lon - this.rotLon + 540) % 360) - 180;
      const dLat = this.targetRot.lat - this.rotLat;
      this.rotLon += dLon * 0.1;
      this.rotLat += dLat * 0.1;
      if (Math.abs(dLon) < 0.25 && Math.abs(dLat) < 0.25) {
        this.targetRot = null;
      }
    } else if (!this.isDragging && !this.isPinching) {
      this.rotLon += this.velLon;
      this.rotLat = Math.max(-74, Math.min(74, this.rotLat + this.velLat));
      this.velLon *= 0.92;
      this.velLat *= 0.92;

      if (this.zoom <= 1.15 && now - this.lastInteractTime > 5500) {
        this.rotLon += 0.04;
      }
    }

    // Outer atmosphere halo (restrained editorial rose/amber aura)
    const halo = ctx.createRadialGradient(
      this.cx, this.cy, this.radius * 0.88,
      this.cx, this.cy, this.radius * 1.15
    );
    if (light) {
      halo.addColorStop(0, 'rgba(166, 73, 93, 0.10)');
      halo.addColorStop(0.6, 'rgba(140, 100, 46, 0.045)');
      halo.addColorStop(1, 'rgba(245, 243, 239, 0)');
    } else {
      halo.addColorStop(0, 'rgba(216, 116, 136, 0.12)');
      halo.addColorStop(0.6, 'rgba(143, 160, 212, 0.05)');
      halo.addColorStop(1, 'rgba(15, 16, 20, 0)');
    }
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.radius * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Ocean sphere (warm slate in dark mode, warm parchment in light mode)
    const sphereGrad = ctx.createRadialGradient(
      this.cx - this.radius * 0.3, this.cy - this.radius * 0.3, this.radius * 0.1,
      this.cx, this.cy, this.radius
    );
    if (light) {
      sphereGrad.addColorStop(0, '#f3efe6');
      sphereGrad.addColorStop(0.68, '#e8e1d3');
      sphereGrad.addColorStop(1, '#dcd3c2');
    } else {
      sphereGrad.addColorStop(0, '#1f232e');
      sphereGrad.addColorStop(0.65, '#151821');
      sphereGrad.addColorStop(1, '#0e1017');
    }
    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.radius, 0, Math.PI * 2);
    ctx.fill();

    // Sphere rim
    ctx.strokeStyle = light ? 'rgba(92, 86, 82, 0.28)' : 'rgba(214, 182, 132, 0.22)';
    ctx.lineWidth = 1.15;
    ctx.stroke();

    this.drawGraticule(ctx);
    this.drawLand(ctx);
    this.drawLabels(ctx);
    this.drawMarkers(ctx, now);
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) {
      this.stopLoop();
    } else {
      this.resize();
      this.startLoop();
    }
  }

  startLoop() {
    if (this.rafId || this.paused || document.hidden) return;
    const tick = (now) => {
      if (this.paused || document.hidden) {
        this.rafId = null;
        return;
      }
      this.render(now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}

window.TacticalGlobe = TacticalGlobe;