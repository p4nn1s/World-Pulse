/**
 * WORLD PULSE v3 · Human-Centric Editorial Controller
 * - Compact above-the-fold Hero Digest (2 threads default, expands smoothly)
 * - Ultra-slim 1-row sticky nav + collapsible search/origin filter drawer
 * - Read state dimming (localStorage), human relative timestamps, and Bookmarks
 * - Clustered multi-source display (同题多源)
 * - Native iOS pull-down-to-dismiss gesture on all bottom sheets
 */
(async function initWorldPulse() {
  const CAT_LABELS = {
    military: '军事',
    politics: '政治',
    finance: '金融',
    gaming: '游戏',
    entertainment: '科娱',
  };

  const PAGE_SIZE = 10;
  const READ_KEY = 'wp_read_ids_v1';
  const LEGACY_SAVED_KEY = 'wp_saved_ids_v1';
  const SAVED_MAP_KEY = 'wp_saved_articles_v2';
  const UNSAVED_HISTORY_KEY = 'wp_unbookmarked_history_v1';
  const PASSPHRASE_KEY = 'wp_reader_passphrase_v1';

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  async function decryptPrivateVault(passphrase) {
    const clean = (passphrase || '').trim();
    if (!clean) {
      state.privateFullTexts = {};
      state.vaultUnlocked = false;
      return { ok: true, count: 0, mode: 'public' };
    }
    if (!window.crypto || !window.crypto.subtle) {
      return { ok: false, reason: '请通过 HTTPS 或 localhost 访问以启用本机加密解密' };
    }
    let vaultObj;
    try {
      const res = await fetch(`./data/fulltext.enc.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return { ok: false, reason: '当前站点未配置加密全文包' };
      vaultObj = await res.json();
    } catch {
      return { ok: false, reason: '暂无法读取加密全文包' };
    }
    try {
      const enc = new TextEncoder();
      const baseKey = await window.crypto.subtle.importKey(
        'raw',
        enc.encode(clean),
        'PBKDF2',
        false,
        ['deriveKey']
      );
      const aesKey = await window.crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: base64ToBytes(vaultObj.salt),
          iterations: Number(vaultObj.iterations || 120000),
          hash: 'SHA-256',
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
      const plainBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(vaultObj.iv) },
        aesKey,
        base64ToBytes(vaultObj.ct)
      );
      const parsed = JSON.parse(new TextDecoder().decode(plainBuf));
      const map = parsed && parsed.articles && typeof parsed.articles === 'object' ? parsed.articles : {};
      state.privateFullTexts = map;
      state.vaultUnlocked = true;
      return { ok: true, count: Object.keys(map).length, mode: 'unlocked' };
    } catch {
      state.privateFullTexts = {};
      state.vaultUnlocked = false;
      return { ok: false, reason: '口令不匹配，当前保持公开合规摘要模式' };
    }
  }

  const loadIdSet = (key) => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) || '[]'));
    } catch {
      return new Set();
    }
  };
  const saveIdSet = (key, set, maxSize = 400) => {
    try {
      const arr = Array.from(set).slice(-maxSize);
      localStorage.setItem(key, JSON.stringify(arr));
    } catch {}
  };
  const loadJsonMap = (key) => {
    try {
      const obj = JSON.parse(localStorage.getItem(key) || '{}');
      return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    } catch {
      return {};
    }
  };
  const saveJsonMap = (key, mapObj) => {
    try {
      localStorage.setItem(key, JSON.stringify(mapObj));
    } catch {
      try {
        const entries = Object.entries(mapObj).sort(
          (a, b) => (b[1].savedAt || b[1].unbookmarkedAt || 0) - (a[1].savedAt || a[1].unbookmarkedAt || 0)
        );
        const trimmed = Object.fromEntries(entries.slice(0, 120));
        localStorage.setItem(key, JSON.stringify(trimmed));
      } catch {}
    }
  };

  function snapshotArticle(a) {
    return {
      id: a.id,
      category: a.category,
      source: a.source,
      source_tier: a.source_tier || '',
      origin_tag: a.origin_tag || '国际',
      lang: a.lang || '',
      url: a.url,
      published_cst: a.published_cst || '',
      published_date: a.published_date || '',
      published_ts: a.published_ts || 0,
      region_zh: a.region_zh || '全球',
      lat: a.lat,
      lon: a.lon,
      title_en: a.title_en || '',
      title_zh: a.title_zh || a.title_en || '',
      tldr: a.tldr || '',
      fact_detail: a.fact_detail || a.summary_en || '',
      full_text_zh: (state.vaultUnlocked && state.privateFullTexts[a.id]) || a.full_text_zh || '',
      has_full_text: Boolean((state.vaultUnlocked && state.privateFullTexts[a.id]) || a.has_full_text),
      context_impact: a.context_impact || '',
      outlook_prediction: a.outlook_prediction || '',
      terms: Array.isArray(a.terms) ? a.terms : [],
      also_reported: Array.isArray(a.also_reported) ? a.also_reported : [],
      is_unverified: Boolean(a.is_unverified),
      signal_type: a.signal_type || (a.is_unverified ? 'rumor' : 'official'),
      signal_label: a.signal_label || '',
    };
  }

  const SUBTAB_CATS = new Set(['military', 'politics', 'finance', 'gaming', 'entertainment', 'all']);

  const SIGNAL_EXPLAIN_MAP = {
    prediction: '来自链上预测市场（Polymarket）的实时资金盘口异动，反映交易者对事件概率的押注预期，不代表官方声明或最终事实。',
    osint: '来自公开开源情报（OSINT）一线频道，通常早于传统通讯社发出，可能存在信息滞后、夸大或误传，请等待权威媒体交叉核实。',
    rumor: '来自行业爆料人、科技/游戏社区或另类快讯源，属于尚未获官方确认的小道传闻或泄密信息，谨防假瓜或反转。',
    anomaly: '来自公开网络/地质监测系统的自动告警，属客观技术先兆信号，具体成因与影响尚待官方通报。',
  };

  const state = {
    briefing: null,
    archive: { retention_days: 14, articles: [] },
    privateFullTexts: {},
    vaultUnlocked: false,
    readIds: loadIdSet(READ_KEY),
    savedMap: loadJsonMap(SAVED_MAP_KEY),
    unbookmarkedMap: loadJsonMap(UNSAVED_HISTORY_KEY),
    pendingFeedRefreshOnReaderClose: false,
    activeCat: 'featured',
    activeSubTab: 'official',
    activeOrigin: 'all',
    activeHistoryDate: 'all',
    searchQuery: '',
    toolsOpen: false,
    visibleLimit: PAGE_SIZE,
    filteredArticles: [],
    readerIndex: -1,
    globe: null,
    globeInitialized: false,
    issTimer: null,
    wave: null,
  };

  // 1. Detect iOS Home Screen standalone PWA + Theme init
  const isStandalone =
    window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  if (isStandalone) {
    document.documentElement.classList.add('is-standalone');
  }

  const savedTheme = localStorage.getItem('wp_theme_v2') || 'dark';
  applyTheme(savedTheme);

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('wp_theme_v2', theme);
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.content = theme === 'light' ? '#f5f3ef' : '#0f1014';
    document.getElementById('theme-icon-moon')?.classList.toggle('hidden', theme === 'light');
    document.getElementById('theme-icon-sun')?.classList.toggle('hidden', theme !== 'light');
    if (state.wave) state.wave.render();
  }

  document.getElementById('btn-toggle-theme')?.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  // 2. Signature flowing silk-wave canvas on Hero Digest
  state.wave = new AmbientWave(document.getElementById('ambient-wave-canvas'));

  // 3. Init offline glossary & term explainer
  const explainer = new TermExplainer();
  const glossaryCount = await explainer.init();
  const glBadge = document.getElementById('glossary-count-badge');
  if (glBadge && glossaryCount) glBadge.textContent = `词库 ${glossaryCount}`;
  const glSheetTag = document.getElementById('glossary-sheet-tag');
  if (glSheetTag && glossaryCount) glSheetTag.textContent = `离线内置 ${glossaryCount} 词条`;

  // 4. Service Worker (auto-update & reload once when a newer SW takes control)
  if ('serviceWorker' in navigator) {
    let swReloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swReloading) return;
      swReloading = true;
      window.location.reload();
    });
    navigator.serviceWorker
      .register('./sw.js?v=20', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  }

  // 5. Load briefing + 14-day history archive (+ silent local decrypt if owner passphrase is saved)
  try {
    const ts = Date.now();
    const [briefRes, archRes] = await Promise.all([
      fetch(`./data/briefing.json?t=${ts}`, { cache: 'no-store' }),
      fetch(`./data/archive.json?t=${ts}`, { cache: 'no-store' }).catch(() => null),
    ]);
    if (!briefRes.ok) throw new Error(`HTTP ${briefRes.status}`);
    state.briefing = await briefRes.json();
    if (archRes && archRes.ok) {
      state.archive = await archRes.json();
    }
    const savedPass = localStorage.getItem(PASSPHRASE_KEY) || '';
    if (savedPass) {
      await decryptPrivateVault(savedPass);
    }
  } catch (err) {
    document.getElementById('news-feed').innerHTML =
      `<div class="empty-state">暂时无法加载简报数据（${escapeHtml(err.message)}），请检查网络或本地服务。</div>`;
    return;
  }

  const articles = state.briefing.articles || [];
  const archiveArticles = state.archive.articles || [];
  migrateLegacySavedIds([...articles, ...archiveArticles]);
  pruneUnbookmarkedHistory();
  registerAllKnownTerms();

  renderHeader(state.briefing);
  renderExecSummary(state.briefing);
  renderMarkets(state.briefing);
  renderHistoryDatePills();
  updateTabCounts();
  updateUnreadHint();
  renderFeed();

  // 6. Bind interactions + manual refresh / pull-to-refresh + native swipe-down dismiss
  bindTabsAndFilters();
  bindReaderSheet();
  bindGlobeSheet();
  bindGlossarySheet();
  bindSettingsSheet();
  bindSwipeDismissSheets();
  bindScrollHelpers();
  bindManualRefresh();

  // ------------------------------------------------------------------------
  // Utilities (Relative Time, Saved, Read)
  // ------------------------------------------------------------------------

  function escapeHtml(s) {
    return explainer.escapeHtml(s);
  }

  function formatRelativeTime(a) {
    const ts = Number(a.published_ts);
    if (!ts || Number.isNaN(ts)) return a.published_cst || '';
    const diffSec = Math.floor(Date.now() / 1000) - ts;
    if (diffSec < 0) return a.published_cst || '刚刚';
    if (diffSec < 180) return '刚刚';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
    if (diffSec < 172800) {
      const hm = (a.published_cst || '').slice(6, 11);
      return hm ? `昨天 ${hm}` : '昨天';
    }
    const d = a.published_date || '';
    if (d.length === 10) return `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日`;
    return a.published_cst || '';
  }

  function markAsRead(articleId) {
    if (!articleId || state.readIds.has(articleId)) return;
    state.readIds.add(articleId);
    saveIdSet(READ_KEY, state.readIds);
    document.querySelectorAll(`.intel-card[data-article-id="${CSS.escape(articleId)}"]`).forEach((el) => {
      el.classList.add('is-read');
    });
    updateUnreadHint();
  }

  function migrateLegacySavedIds(knownList) {
    const legacy = loadIdSet(LEGACY_SAVED_KEY);
    if (!legacy.size) return;
    const byId = new Map(knownList.map((a) => [a.id, a]));
    let changed = false;
    legacy.forEach((id) => {
      if (!state.savedMap[id] && byId.has(id)) {
        state.savedMap[id] = { ...snapshotArticle(byId.get(id)), savedAt: Date.now() };
        changed = true;
      }
    });
    if (changed) saveJsonMap(SAVED_MAP_KEY, state.savedMap);
    try { localStorage.removeItem(LEGACY_SAVED_KEY); } catch {}
  }

  function pruneUnbookmarkedHistory() {
    const days = state.archive?.retention_days || 14;
    const windowMs = days * 86400 * 1000;
    const now = Date.now();
    let changed = false;
    for (const [id, item] of Object.entries(state.unbookmarkedMap)) {
      const ts = Number(item?.unbookmarkedAt || 0);
      if (!ts || now - ts > windowMs || state.savedMap[id]) {
        delete state.unbookmarkedMap[id];
        changed = true;
      }
    }
    if (changed) saveJsonMap(UNSAVED_HISTORY_KEY, state.unbookmarkedMap);
  }

  function registerAllKnownTerms() {
    explainer.registerArticleTerms([
      ...(state.briefing?.articles || []),
      ...(state.archive?.articles || []),
      ...Object.values(state.savedMap),
      ...Object.values(state.unbookmarkedMap),
    ]);
  }

  function findArticleById(articleId) {
    if (!articleId) return null;
    for (const a of state.briefing?.articles || []) if (a.id === articleId) return a;
    for (const a of state.archive?.articles || []) if (a.id === articleId) return a;
    if (state.savedMap[articleId]) return state.savedMap[articleId];
    if (state.unbookmarkedMap[articleId]) return state.unbookmarkedMap[articleId];
    return null;
  }

  function isArticleSaved(articleId) {
    return Boolean(articleId && state.savedMap[articleId]);
  }

  function toggleSaved(articleId, { fromReader = false } = {}) {
    if (!articleId) return false;
    const currentlySaved = isArticleSaved(articleId);
    const nowSaved = !currentlySaved;

    if (nowSaved) {
      const art = findArticleById(articleId);
      if (!art) return false;
      state.savedMap[articleId] = { ...snapshotArticle(art), savedAt: Date.now() };
      if (state.unbookmarkedMap[articleId]) {
        delete state.unbookmarkedMap[articleId];
        saveJsonMap(UNSAVED_HISTORY_KEY, state.unbookmarkedMap);
      }
      saveJsonMap(SAVED_MAP_KEY, state.savedMap);
    } else {
      const art = state.savedMap[articleId] || findArticleById(articleId);
      delete state.savedMap[articleId];
      saveJsonMap(SAVED_MAP_KEY, state.savedMap);
      if (art) {
        state.unbookmarkedMap[articleId] = { ...snapshotArticle(art), unbookmarkedAt: Date.now() };
        saveJsonMap(UNSAVED_HISTORY_KEY, state.unbookmarkedMap);
      }
    }

    registerAllKnownTerms();
    renderHistoryDatePills();
    updateTabCounts();

    document.querySelectorAll(`.card-save-btn[data-save-id="${CSS.escape(articleId)}"]`).forEach((btn) => {
      btn.classList.toggle('saved', nowSaved);
      btn.textContent = nowSaved ? '★' : '☆';
      btn.title = nowSaved ? '取消收藏' : '收藏稍后读';
    });

    if (fromReader) {
      state.pendingFeedRefreshOnReaderClose = true;
    } else if (state.activeCat === 'saved' || state.activeCat === 'history') {
      renderFeed();
    }
    return nowSaved;
  }

  function updateUnreadHint() {
    const el = document.getElementById('hero-unread-hint');
    if (!el) return;
    const total = (state.briefing?.articles || []).length;
    const unread = (state.briefing?.articles || []).filter((a) => !state.readIds.has(a.id)).length;
    el.textContent = unread === total ? `今日 ${total} 条待读` : `未读 ${unread} / ${total}`;
  }

  // ------------------------------------------------------------------------
  // Renderers
  // ------------------------------------------------------------------------

  function renderHeader(b) {
    const srcCnt = b.source_count || 40;
    const meta = document.getElementById('header-meta');
    if (meta) meta.textContent = `${b.updated_at_cst || '实时'} · ${srcCnt} 家信源`;
    const pill = document.getElementById('hero-source-pill');
    if (pill) pill.textContent = `${srcCnt} 信源 · ${(b.articles || []).length} 条`;
  }

  function renderThreadItem(th) {
    const aid = th.article_id ? ` data-jump-id="${escapeHtml(th.article_id)}"` : '';
    const cls = th.article_id ? 'hero-thread-item clickable' : 'hero-thread-item';
    const arrow = th.article_id ? '<span class="thread-arrow" aria-hidden="true">›</span>' : '';
    return `
      <div class="${cls}"${aid}>
        <span class="thread-tag">${escapeHtml(th.tag || '要闻')}</span>
        <div class="thread-text">${explainer.highlightText(th.text || '', th.article_id || null, 2)}</div>
        ${arrow}
      </div>
    `;
  }

  function renderExecSummary(b) {
    const exec = b.executive_summary || {};
    const dateEl = document.getElementById('exec-date');
    if (dateEl) dateEl.textContent = `今日核心脉络 · ${b.date_cst || ''}`;
    document.getElementById('exec-headline').textContent = exec.headline || '全球态势每日速览';

    const primaryEl = document.getElementById('exec-threads-primary');
    const extraEl = document.getElementById('exec-threads-extra');
    const moreWrap = document.getElementById('exec-more-wrap');
    const overviewEl = document.getElementById('exec-overview');
    const wpBlock = document.getElementById('exec-wp-block');
    const wpList = document.getElementById('exec-watchpoints');
    const toggleBtn = document.getElementById('btn-toggle-hero-more');
    const toggleLabel = document.getElementById('hero-more-label');

    const threads = Array.isArray(exec.threads) ? exec.threads : [];
    const watchpoints = Array.isArray(exec.watchpoints) ? exec.watchpoints : [];

    if (threads.length > 0) {
      overviewEl.classList.add('hidden');
      const headThreads = threads.slice(0, 2);
      const tailThreads = threads.slice(2);
      primaryEl.innerHTML = headThreads.map(renderThreadItem).join('');
      extraEl.innerHTML = tailThreads.map(renderThreadItem).join('');

      const onThreadClick = (e) => {
        if (e.target.closest('.term-chip')) return;
        const row = e.target.closest('.hero-thread-item[data-jump-id]');
        if (row && row.dataset.jumpId) openReaderById(row.dataset.jumpId);
      };
      primaryEl.addEventListener('click', onThreadClick);
      extraEl.addEventListener('click', onThreadClick);

      if (watchpoints.length > 0) {
        wpBlock.classList.remove('hidden');
        wpList.innerHTML = watchpoints.map((w) => `<li>${explainer.highlightText(w, null, 2)}</li>`).join('');
      } else {
        wpBlock.classList.add('hidden');
      }

      const hasMore = tailThreads.length > 0 || watchpoints.length > 0;
      if (!hasMore) {
        toggleBtn.classList.add('hidden');
      } else {
        const collapsedText = tailThreads.length
          ? `展开其余 ${tailThreads.length} 条脉络与观察焦点`
          : `展开未来 1~3 天观察焦点 (${watchpoints.length})`;
        toggleLabel.textContent = collapsedText;
        toggleBtn.addEventListener('click', () => {
          const expanded = toggleBtn.getAttribute('aria-expanded') === 'true';
          toggleBtn.setAttribute('aria-expanded', String(!expanded));
          moreWrap.classList.toggle('hidden', expanded);
          toggleLabel.textContent = expanded ? collapsedText : '收起脉络详情';
          setTimeout(() => state.wave?.resize(), 30);
        });
      }
    } else {
      primaryEl.classList.add('hidden');
      overviewEl.classList.remove('hidden');
      overviewEl.innerHTML = explainer.highlightText(exec.overview || '', null, 2);
      toggleBtn.classList.add('hidden');
    }
    setTimeout(() => state.wave?.resize(), 50);
  }

  function renderMarkets(b) {
    const strip = document.getElementById('market-strip');
    const quotes = b.markets || [];
    if (!quotes.length) {
      strip.parentElement.classList.add('hidden');
      return;
    }
    strip.innerHTML = quotes
      .map((m) => {
        const up = Number(m.change_pct) >= 0;
        const sign = up ? '+' : '';
        return `
          <div class="market-chip">
            <span class="m-name">${escapeHtml(m.name)}</span>
            <span class="m-price">${escapeHtml(m.price)}</span>
            <span class="m-chg ${up ? 'up' : 'down'}">${sign}${Number(m.change_pct).toFixed(2)}%</span>
          </div>
        `;
      })
      .join('');
  }

  function getSavedArticles() {
    const serverById = new Map();
    for (const a of [...(state.briefing?.articles || []), ...(state.archive?.articles || [])]) {
      if (a.id && !serverById.has(a.id)) serverById.set(a.id, a);
    }
    return Object.values(state.savedMap)
      .map((saved) => {
        const fresh = serverById.get(saved.id);
        return fresh ? { ...fresh, savedAt: saved.savedAt } : saved;
      })
      .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  }

  function getHistoryArticles() {
    pruneUnbookmarkedHistory();
    const activeIds = new Set((state.briefing?.articles || []).map((a) => a.id));
    const map = new Map();

    for (const a of state.archive?.articles || []) {
      if (!a.id || activeIds.has(a.id)) continue;
      map.set(a.id, { ...a });
    }

    for (const [id, item] of Object.entries(state.unbookmarkedMap)) {
      if (!id || activeIds.has(id) || state.savedMap[id]) continue;
      const existing = map.get(id);
      if (existing) {
        existing._unbookmarkedAt = item.unbookmarkedAt;
      } else {
        map.set(id, { ...item, _unbookmarkedAt: item.unbookmarkedAt });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      const ta = Math.max(Number(a.published_ts || 0), Math.floor((a._unbookmarkedAt || 0) / 1000));
      const tb = Math.max(Number(b.published_ts || 0), Math.floor((b._unbookmarkedAt || 0) / 1000));
      return tb - ta;
    });
  }

  function renderHistoryDatePills() {
    const ruleEl = document.getElementById('history-rule-text');
    const days = state.archive.retention_days || 14;
    if (ruleEl) ruleEl.textContent = `保留 2~${days} 天历史简报 · 取消收藏重置 ${days} 天找回期`;

    const wrap = document.getElementById('history-date-pills');
    if (!wrap) return;
    const list = getHistoryArticles();
    const dateCounts = new Map();
    for (const a of list) {
      const d = a.published_date || (a.published_cst ? a.published_cst.slice(0, 5) : '过往');
      dateCounts.set(d, (dateCounts.get(d) || 0) + 1);
    }
    const dates = Array.from(dateCounts.keys()).sort((a, b) => (a < b ? 1 : -1));
    if (state.activeHistoryDate !== 'all' && !dateCounts.has(state.activeHistoryDate)) {
      state.activeHistoryDate = 'all';
    }
    const pills = [
      `<button class="history-date-pill ${state.activeHistoryDate === 'all' ? 'active' : ''}" data-date="all">全部日期 ${list.length}</button>`,
      ...dates.map((dt) => {
        const label = dt.length === 10 ? `${Number(dt.slice(5, 7))}月${Number(dt.slice(8, 10))}日` : dt;
        return `<button class="history-date-pill ${state.activeHistoryDate === dt ? 'active' : ''}" data-date="${escapeHtml(dt)}">${escapeHtml(label)} ${dateCounts.get(dt)}</button>`;
      }),
    ];
    wrap.innerHTML = pills.join('');
    wrap.querySelectorAll('.history-date-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeHistoryDate = btn.dataset.date;
        state.visibleLimit = PAGE_SIZE;
        renderHistoryDatePills();
        renderFeed();
      });
    });
  }

  function updateTabCounts() {
    const list = state.briefing?.articles || [];
    const historyList = getHistoryArticles();
    const savedCount = Object.keys(state.savedMap).length;
    const counts = {
      featured: list.filter((a) => a.featured).length || Math.min(15, list.length),
      military: list.filter((a) => a.category === 'military').length,
      politics: list.filter((a) => a.category === 'politics').length,
      finance: list.filter((a) => a.category === 'finance').length,
      gaming: list.filter((a) => a.category === 'gaming').length,
      entertainment: list.filter((a) => a.category === 'entertainment').length,
      all: list.length,
      history: historyList.length,
      saved: savedCount,
    };
    const names = {
      featured: '推荐',
      military: '军事',
      politics: '政治',
      finance: '金融',
      gaming: '游戏',
      entertainment: '科娱',
      all: '全部',
      history: '历史',
      saved: '收藏',
    };
    document.querySelectorAll('#category-tabs .cat-tab').forEach((btn) => {
      const cat = btn.dataset.cat;
      const cnt = counts[cat] ?? 0;
      btn.textContent = cat === 'saved' && cnt === 0 ? '收藏' : `${names[cat]} ${cnt}`;
    });
  }

  function interleaveFeatured(list) {
    const official = list.filter((a) => !a.is_unverified);
    const signals = list.filter((a) => a.is_unverified);
    if (!signals.length) return official;
    if (!official.length) return signals;
    const out = [];
    let oi = 0;
    let si = 0;
    // Mix 2 official articles followed by 1 early-signal item for balanced discovery
    while (oi < official.length || si < signals.length) {
      if (oi < official.length) out.push(official[oi++]);
      if (oi < official.length) out.push(official[oi++]);
      if (si < signals.length) out.push(signals[si++]);
    }
    return out;
  }

  function syncSubTabs() {
    const wrap = document.getElementById('cat-subtabs');
    const offBtn = document.getElementById('subtab-official');
    const rumBtn = document.getElementById('subtab-rumor');
    const rumLbl = document.getElementById('subtab-rumor-label');
    const discBar = document.getElementById('rumor-disclaimer-bar');
    if (!wrap) return;

    const show = SUBTAB_CATS.has(state.activeCat);
    wrap.classList.toggle('hidden', !show);
    if (!show) {
      discBar?.classList.add('hidden');
      return;
    }

    const base = (state.briefing?.articles || []).filter((a) => {
      if (state.activeOrigin !== 'all' && (a.origin_tag || '国际') !== state.activeOrigin) return false;
      if (state.activeCat !== 'all' && a.category !== state.activeCat) return false;
      return true;
    });
    const offCnt = base.filter((a) => !a.is_unverified).length;
    const rumCnt = base.filter((a) => a.is_unverified).length;

    if (offBtn) {
      offBtn.textContent = `权威报道 ${offCnt}`;
      offBtn.classList.toggle('active', state.activeSubTab === 'official');
    }
    if (rumLbl) {
      rumLbl.textContent = `传闻风声 ${rumCnt}`;
    }
    if (rumBtn) {
      rumBtn.classList.toggle('active', state.activeSubTab === 'rumor');
    }
    discBar?.classList.toggle('hidden', state.activeSubTab !== 'rumor');
  }

  function getFilteredArticles() {
    const isHistory = state.activeCat === 'history';
    const isSaved = state.activeCat === 'saved';
    const hasSubTab = SUBTAB_CATS.has(state.activeCat);
    const list = isSaved
      ? getSavedArticles()
      : isHistory
      ? getHistoryArticles()
      : state.briefing.articles || [];
    const q = state.searchQuery.trim().toLowerCase();

    const filtered = list.filter((a) => {
      if (state.activeOrigin !== 'all') {
        if ((a.origin_tag || '国际') !== state.activeOrigin) return false;
      }
      if (isHistory) {
        if (state.activeHistoryDate !== 'all') {
          const d = a.published_date || (a.published_cst ? a.published_cst.slice(0, 5) : '过往');
          if (d !== state.activeHistoryDate) return false;
        }
      } else if (!isSaved && state.activeCat === 'featured') {
        if (!a.featured && !q && state.activeOrigin === 'all') return false;
      } else if (!isSaved && state.activeCat !== 'all' && a.category !== state.activeCat) {
        return false;
      }

      if (hasSubTab) {
        const isUnv = Boolean(a.is_unverified);
        if (state.activeSubTab === 'rumor' && !isUnv) return false;
        if (state.activeSubTab === 'official' && isUnv) return false;
      }

      if (!q) return true;
      const hay = `${a.title_zh || ''} ${a.title_en || ''} ${a.tldr || ''} ${a.fact_detail || ''} ${a.region_zh || ''} ${a.source || ''} ${a.origin_tag || ''} ${a.signal_label || ''}`.toLowerCase();
      return hay.includes(q);
    });

    return state.activeCat === 'featured' ? interleaveFeatured(filtered) : filtered;
  }

  function renderCardHtml(a, idx) {
    const catLabel = CAT_LABELS[a.category] || '综合';
    const title = a.title_zh || a.title_en;
    const tldr = a.tldr || (a.fact_detail || a.summary_en || '').slice(0, 72);
    const isRead = state.readIds.has(a.id);
    const isSaved = isArticleSaved(a.id);
    const isUnverified = Boolean(a.is_unverified);
    const origTag = a.origin_tag || '';
    const origCls = origTag === '国内' ? 'origin-badge-cn' : origTag === '台湾' ? 'origin-badge-tw' : '';
    const origBadge = origTag && origTag !== '国际'
      ? `<span class="origin-badge ${origCls}">${escapeHtml(origTag)}</span>`
      : '';
    const also = Array.isArray(a.also_reported) ? a.also_reported : [];
    const daysTotal = state.archive?.retention_days || 14;
    const leftParts = [];
    if (isUnverified) {
      leftParts.push(`<span class="unverified-badge">${escapeHtml(a.signal_label || '传闻 · 未经证实')}</span>`);
    }
    if (state.activeCat === 'history' && a._unbookmarkedAt) {
      const remDays = Math.max(1, Math.ceil((daysTotal * 86400 * 1000 - (Date.now() - a._unbookmarkedAt)) / (86400 * 1000)));
      leftParts.push(`<span class="recovery-badge">已取消收藏 · 剩余 ${remDays} 天可找回</span>`);
    } else if (state.activeCat === 'saved') {
      leftParts.push(`<span class="saved-perm-badge">永久保留</span>`);
    } else if (also.length) {
      leftParts.push(`<span class="also-reported-pill">同题 · ${escapeHtml(also.map((x) => x.source).slice(0, 2).join(' / '))}${also.length > 2 ? ` +${also.length - 2}` : ''}</span>`);
    } else if (isRead) {
      leftParts.push(`<span class="read-badge">已读</span>`);
    }
    const leftBadgeHtml = leftParts.join('');

    return `
      <article class="intel-card ${isRead ? 'is-read' : ''} ${isUnverified ? 'is-unverified' : ''}" data-article-id="${escapeHtml(a.id)}" data-idx="${idx}">
        <div class="card-meta-row">
          <div class="card-cat-group">
            <span class="cat-dot cat-dot-${escapeHtml(a.category)}"></span>
            <span class="card-cat-label">${catLabel}</span>
            ${origBadge}
            <span class="card-region">· ${escapeHtml(a.region_zh || '全球')}</span>
          </div>
          <span class="card-source-time">${escapeHtml(a.source)} · ${escapeHtml(formatRelativeTime(a))}</span>
        </div>
        <h2 class="card-title">${escapeHtml(title)}</h2>
        <p class="card-tldr">${escapeHtml(tldr)}</p>
        <div class="card-bottom-row">
          <div class="card-left-meta">${leftBadgeHtml}</div>
          <div class="card-right-links">
            <button class="card-save-btn ${isSaved ? 'saved' : ''}" data-save-id="${escapeHtml(a.id)}" title="${isSaved ? '取消收藏' : '收藏稍后读'}" aria-label="收藏">${isSaved ? '★' : '☆'}</button>
            <a class="card-src-link" href="${escapeHtml(a.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">原文 ↗</a>
          </div>
        </div>
      </article>
    `;
  }

  function syncActiveFilterStrip() {
    const hasFilter = state.activeOrigin !== 'all' || state.searchQuery.trim() !== '';
    document.getElementById('nav-tool-dot')?.classList.toggle('hidden', !hasFilter);
    const bar = document.getElementById('active-filter-bar');
    const txt = document.getElementById('active-filter-text');
    if (!bar || !txt) return;
    if (hasFilter && !state.toolsOpen) {
      const parts = [];
      if (state.activeOrigin !== 'all') parts.push(`区域：${state.activeOrigin}`);
      if (state.searchQuery.trim()) parts.push(`关键词：「${state.searchQuery.trim()}」`);
      txt.textContent = parts.join(' · ');
      bar.classList.remove('hidden');
    } else {
      bar.classList.add('hidden');
    }
  }

  function renderFeed() {
    const feed = document.getElementById('news-feed');
    const pagination = document.getElementById('feed-pagination');
    const loadMoreBtn = document.getElementById('btn-load-more');
    const countMeta = document.getElementById('feed-count-meta');
    const historyBanner = document.getElementById('history-banner');
    const isHistory = state.activeCat === 'history';
    const isSaved = state.activeCat === 'saved';

    historyBanner?.classList.toggle('hidden', !isHistory);
    syncSubTabs();
    syncActiveFilterStrip();

    const filtered = getFilteredArticles();
    state.filteredArticles = filtered;

    if (!filtered.length) {
      feed.innerHTML = isSaved
        ? `<div class="empty-state">还没有收藏任何简报。<br/>速刷时轻点卡片右下角的 ☆，即可存进这里稍后细读。</div>`
        : isHistory
        ? `<div class="empty-state">暂无匹配的历史归档内容，超过 48 小时的简报会自动沉淀于此（保留 ${state.archive.retention_days || 14} 天）。</div>`
        : SUBTAB_CATS.has(state.activeCat) && state.activeSubTab === 'rumor'
        ? `<div class="empty-state">该分类近 48 小时暂无未证实的传闻或前哨异动信号。<br/>可切换到「权威报道」或查看「全部 → 传闻风声」。</div>`
        : `<div class="empty-state">没有找到匹配的情报，试试清除筛选或切换其他分类。</div>`;
      pagination.classList.add('hidden');
      if (countMeta) countMeta.textContent = '0 条';
      return;
    }

    const shown = filtered.slice(0, state.visibleLimit);
    const remaining = filtered.length - shown.length;
    if (countMeta) countMeta.textContent = `${shown.length}/${filtered.length}`;

    if (isHistory) {
      let lastDate = null;
      const parts = [];
      shown.forEach((a, idx) => {
        const d = a.published_date || (a.published_cst ? a.published_cst.slice(0, 5) : '过往');
        if (d !== lastDate) {
          lastDate = d;
          const label = d.length === 10 ? `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日` : d;
          parts.push(`<div class="history-date-divider">${escapeHtml(label)}</div>`);
        }
        parts.push(renderCardHtml(a, idx));
      });
      feed.innerHTML = parts.join('');
    } else {
      feed.innerHTML = shown.map((a, idx) => renderCardHtml(a, idx)).join('');
    }

    if (remaining > 0) {
      pagination.classList.remove('hidden');
      loadMoreBtn.textContent = `展开更多（还有 ${remaining} 条）`;
    } else {
      pagination.classList.add('hidden');
    }
  }

  // ------------------------------------------------------------------------
  // Editorial Slide-Up Reader Sheet
  // ------------------------------------------------------------------------

  function openReaderByIndex(idx) {
    const list = state.filteredArticles;
    if (idx < 0 || idx >= list.length) return;
    state.readerIndex = idx;
    const a = list[idx];
    markAsRead(a.id);

    const backdrop = document.getElementById('reader-backdrop');
    const body = document.getElementById('reader-body');
    const metaPill = document.getElementById('reader-meta-pill');
    const srcBtn = document.getElementById('btn-reader-source');
    const saveBtn = document.getElementById('btn-reader-save');
    const prevBtn = document.getElementById('btn-reader-prev');
    const nextBtn = document.getElementById('btn-reader-next');

    const catLabel = CAT_LABELS[a.category] || '综合';
    metaPill.innerHTML = `<span class="cat-dot cat-dot-${escapeHtml(a.category)}"></span><span>${catLabel} · ${escapeHtml(a.region_zh || '全球')}</span>`;

    const isSaved = isArticleSaved(a.id);
    if (saveBtn) {
      saveBtn.classList.toggle('saved', isSaved);
      saveBtn.textContent = isSaved ? '★' : '☆';
      saveBtn.dataset.articleId = a.id;
    }

    const termsHtml = (a.terms || []).length
      ? `
        <div class="reader-terms-wrap">
          <div class="reader-sec-label">本篇相关词条（轻点秒懂，也可长按正文任意词）</div>
          <div class="reader-terms-pills">
            ${a.terms
              .map(
                (t) =>
                  `<button class="quick-term-btn" data-term="${escapeHtml(t.term)}" data-article-id="${escapeHtml(a.id)}">${escapeHtml(t.term)}</button>`
              )
              .join('')}
          </div>
        </div>
      `
      : '';

    const also = Array.isArray(a.also_reported) ? a.also_reported : [];
    const multiSrcHtml = also.length
      ? `
        <div class="reader-multi-sources">
          <div class="reader-sec-label">同题多源报道（可交叉核对各方视角）</div>
          <div class="reader-multi-links">
            <a class="multi-src-chip" href="${escapeHtml(a.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.source)} ↗</a>
            ${also
              .map(
                (m) =>
                  `<a class="multi-src-chip" href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(m.source)} ↗</a>`
              )
              .join('')}
          </div>
        </div>
      `
      : '';

    const contextHtml = a.context_impact
      ? `
        <div class="reader-section reader-block-muted">
          <div class="reader-sec-label">背景与影响</div>
          <p class="reader-prose">${explainer.highlightText(a.context_impact, a.id, 3)}</p>
        </div>
      `
      : '';

    const outlookHtml = a.outlook_prediction
      ? `
        <div class="reader-section reader-block-outlook">
          <div class="reader-sec-label">后续关注与客观推演</div>
          <p class="reader-prose">${explainer.highlightText(a.outlook_prediction, a.id, 2)}</p>
        </div>
      `
      : '';

    const unverifiedBannerHtml = a.is_unverified
      ? `
        <div class="reader-unverified-banner">
          <div class="reader-unverified-title">⚠ ${escapeHtml(a.signal_label || '前哨风声 · 未经证实')}</div>
          <div class="reader-unverified-desc">${escapeHtml(SIGNAL_EXPLAIN_MAP[a.signal_type] || SIGNAL_EXPLAIN_MAP.rumor)}</div>
        </div>
      `
      : '';

    function splitLongProseParagraph(text) {
      if (text.length <= 175) return [text];
      const out = [];
      let rem = text;
      while (rem.length > 175) {
        let cut = -1;
        for (let i = 95; i <= Math.min(168, rem.length - 36); i++) {
          if ('。！？'.includes(rem[i])) {
            cut = i + 1;
            break;
          }
        }
        if (cut === -1) break;
        out.push(rem.slice(0, cut).trim());
        rem = rem.slice(cut).trim();
      }
      if (rem) out.push(rem);
      return out;
    }

    function isImplicitSubheading(line, idx, allLines) {
      if (line.length < 4 || line.length > 52) return false;
      if (/^[■▪◆▎●]\s*\S/.test(line)) return true;
      if (/^【[^】]{2,28}】$/.test(line)) return true;
      if (/^(?:[一二三四五六七八九十]+[、.．]|\d{1,2}[、.]\s*[^0-9]|第[一二三四五六七八九十\d]+[部分章节条])/.test(line) && !/[。！？.!?]$/.test(line)) {
        return true;
      }
      // Short standalone section title between body paragraphs (no trailing sentence punctuation)
      if (idx > 0 && idx < allLines.length - 1 && line.length >= 6 && line.length <= 28) {
        const nextLen = (allLines[idx + 1] || '').length;
        if (nextLen >= 40 && !/[。！？.!?：；,;，]$/.test(line) && (line.match(/[，,、]/g) || []).length <= 1) {
          return true;
        }
      }
      return false;
    }

    function isSpeechQuoteParagraph(line) {
      if (line.length < 42 || line.length > 260) return false;
      return /^[“「『"]/.test(line) && (/[”」』"]/.test(line.slice(10)) || /(?:说|表示|坦言|笑称|指出|解释|回忆|透露)/.test(line));
    }

    function renderEditorialBody(rawText, article) {
      const rawLines = rawText
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/-->/g, '')
        .split(/\n+/)
        .map((p) => p.replace(/^(?:关闭窗口|關閉視窗)\s*/, '').trim())
        .filter(Boolean);

      const TAIL_STOP_RE = /^(?:相关文章|相关推荐|相关阅读|推荐阅读|推荐文章|更多相关新闻|延伸阅读|热门评论|网友评论|读者评论|评论|排序方式\s*最新的在上方|related articles?|more on this story|comments?)$/i;
      const NOISE_LINE_RE = /(?:使用原生工具分享|通过邮件分享|通过电邮分享|在新窗口中打开|复制到剪贴板|share using native|share on (?:mail|facebook|twitter|x|linkedin|whatsapp|reddit)|copied to clipboard|opens in new window|欢迎关注.{0,20}微信公众号|本文版权及著作权归原作者所有|matrix\s*是少数派的写作社区|^(?:图像来源|圖像來源|图片来源|image source)\s*[，,:：]|^(?:听友群|投稿邮箱|联系邮箱)\s*[：:]|^本文系用户投稿，不代表)/i;

      const cleanedLines = [];
      for (const p of rawLines) {
        const bare = p.replace(/^(?:#{2,4}|[-*•>])\s*/, '').trim();
        if (cleanedLines.length >= 1 && TAIL_STOP_RE.test(bare)) break;
        if (/^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}/.test(bare) && bare.length <= 28) continue;
        if ((bare.match(/\|/g) || []).length >= 5 || bare.startsWith('各地 ')) continue;
        if (/^https?:\/\/\S+(?:\s+\d{4}.*)?$/.test(bare)) continue;
        if (bare.includes('【铁律】') || bare.includes('严禁省略任何段落')) continue;
        if (NOISE_LINE_RE.test(bare)) continue;
        cleanedLines.push(p);
      }
      while (cleanedLines.length && /^#{2,4}\s+/.test(cleanedLines[cleanedLines.length - 1])) {
        cleanedLines.pop();
      }

      const hasExplicitHeadings = cleanedLines.some(
        (ln, i) => /^#{2,4}\s+/.test(ln) || (/^\*\*[^*]{2,40}\*\*$/.test(ln) && !/[。！？.!?]$/.test(ln.slice(2, -2))) || isImplicitSubheading(ln, i, cleanedLines)
      );
      const totalChars = cleanedLines.reduce((acc, s) => acc + s.length, 0);
      const enableRhythmBreaks = !hasExplicitHeadings && totalChars >= 850 && cleanedLines.length >= 8;

      const formatInlineBold = (htmlStr) => htmlStr.replace(/\*\*([^*\n]{1,40})\*\*/g, '<strong>$1</strong>');

      const blocks = [];
      let listBuf = [];
      let bodyParaCount = 0;
      let parasSinceBreak = 0;
      let charsSinceBreak = 0;

      const flushList = () => {
        if (!listBuf.length) return;
        blocks.push(
          `<ul class="reader-list">${listBuf
            .map((li) => `<li>${formatInlineBold(explainer.highlightText(li, article.id, 1))}</li>`)
            .join('')}</ul>`
        );
        listBuf = [];
      };

      for (let i = 0; i < cleanedLines.length; i++) {
        const ln = cleanedLines[i];
        // Explicit Markdown heading or standalone **Bold Subheading**
        if (/^#{2,4}\s+/.test(ln) || (/^\*\*[^*]{2,40}\*\*$/.test(ln) && !/[。！？.!?]$/.test(ln.slice(2, -2)))) {
          flushList();
          const hTxt = ln.replace(/^#{2,4}\s+/, '').replace(/^\*\*|\*\*$/g, '').trim();
          blocks.push(`<h3 class="reader-h3">${escapeHtml(hTxt)}</h3>`);
          parasSinceBreak = 0;
          charsSinceBreak = 0;
          continue;
        }
        // Implicit Chinese section heading (■ xxx / 一、xxx / 【xxx】 / short divider title)
        if (isImplicitSubheading(ln, i, cleanedLines)) {
          flushList();
          const hTxt = ln.replace(/^[■▪◆▎●]+\s*/, '').trim();
          blocks.push(`<h3 class="reader-h3">${escapeHtml(hTxt)}</h3>`);
          parasSinceBreak = 0;
          charsSinceBreak = 0;
          continue;
        }
        // Blockquote
        if (/^>\s+/.test(ln)) {
          flushList();
          const qTxt = ln.replace(/^>\s+/, '').trim();
          blocks.push(`<blockquote class="reader-quote">${formatInlineBold(explainer.highlightText(qTxt, article.id, 1))}</blockquote>`);
          parasSinceBreak++;
          charsSinceBreak += qTxt.length;
          continue;
        }
        // List item
        if (/^[-*•]\s+/.test(ln)) {
          listBuf.push(ln.replace(/^[-*•]\s+/, '').trim());
          continue;
        }
        flushList();

        // Direct interviewee quote block — breaks up monotonous walls of text in interviews/features
        if (isSpeechQuoteParagraph(ln)) {
          const innerQ = formatInlineBold(explainer.highlightText(ln, article.id, 1));
          blocks.push(`<blockquote class="reader-quote reader-quote-speech">${innerQ}</blockquote>`);
          parasSinceBreak++;
          charsSinceBreak += ln.length;
          bodyParaCount++;
          continue;
        }

        // Insert subtle magazine rhythm divider every ~4-5 paragraphs in headingless long articles
        if (enableRhythmBreaks && parasSinceBreak >= 4 && charsSinceBreak >= 440 && i < cleanedLines.length - 2) {
          blocks.push(`<div class="reader-section-break" aria-hidden="true">···</div>`);
          parasSinceBreak = 0;
          charsSinceBreak = 0;
        }

        const subParas = splitLongProseParagraph(ln);
        for (const sp of subParas) {
          const isLead = bodyParaCount === 0 && cleanedLines.length >= 4 && sp.length >= 24 && sp.length <= 130;
          const maxHi = bodyParaCount < 4 ? 2 : bodyParaCount < 8 ? 1 : 0;
          const inner = formatInlineBold(maxHi > 0 ? explainer.highlightText(sp, article.id, maxHi) : escapeHtml(sp));
          blocks.push(`<p class="reader-prose-p ${isLead ? 'reader-lead' : ''}">${inner}</p>`);
          bodyParaCount++;
          parasSinceBreak++;
          charsSinceBreak += sp.length;
        }
      }
      flushList();
      return blocks.join('');
    }

    const privateFull = (state.vaultUnlocked && state.privateFullTexts[a.id]) || a.full_text_zh || '';
    const rawFullBody = (privateFull || a.fact_detail || a.summary_en || '').trim();
    const isFullArticle = Boolean(privateFull && privateFull.trim().length >= 220);
    const bodyCharCount = rawFullBody.replace(/\s+/g, '').length;
    const estReadMin = Math.max(1, Math.round(bodyCharCount / 460));
    const bodyHtml = renderEditorialBody(rawFullBody, a);

    const briefBoxHtml = isFullArticle && bodyCharCount >= 650 && a.tldr
      ? `
        <div class="reader-brief-box">
          <div class="reader-brief-meta">
            <span>本篇核心速览</span>
            <span>约 ${bodyCharCount.toLocaleString()} 字 · 预计阅读 ${estReadMin} 分钟</span>
          </div>
          <p class="reader-brief-text">${escapeHtml(a.tldr)}</p>
        </div>
      `
      : '';

    const bodySecTitle = a.is_unverified
      ? (isFullArticle ? `风声全文（未经证实 · 约 ${bodyCharCount} 字）` : '风声内容（未经证实）')
      : isFullArticle
      ? (a.origin_tag === '国内'
          ? `完整原文 · 约 ${bodyCharCount} 字`
          : `完整中文译文 · 约 ${bodyCharCount} 字`)
      : '事实概要';

    let shortSourceNote = '';
    if (!isFullArticle && !a.is_unverified) {
      const isPodcast = /\/radios\/|podcast|audio/i.test(a.url || '');
      const reason = isPodcast
        ? '该条目为音频/播客节目，原页仅提供节目简介，可点击下方「权威原文」收听完整节目。'
        : !state.vaultUnlocked
        ? '为尊重原媒体版权，公开版仅呈现原创精炼摘要与深度解读；请点击下方「权威原文」直达原站阅读完整报道。'
        : a.lang === 'en'
        ? '当前展示为精炼摘要；下一次云端定时刷新将自动补齐本篇完整译文，也可点击下方「权威原文」直达。'
        : '该媒体原页受反爬或付费墙限制未能抓全完整正文，可点击下方「权威原文」直达查看。';
      shortSourceNote = `<div class="reader-short-note">${reason}</div>`;
    }

    body.dataset.articleId = a.id;
    body.innerHTML = `
      <h2 class="reader-article-title" id="reader-title">${escapeHtml(a.title_zh || a.title_en)}</h2>
      <div class="reader-article-sub">${escapeHtml(a.source)}（${escapeHtml(a.source_tier || (a.is_unverified ? '前哨信源' : '权威信源'))}） · ${escapeHtml(formatRelativeTime(a))}（${escapeHtml(a.published_cst || '')}）</div>
      ${unverifiedBannerHtml}
      ${briefBoxHtml}

      <div class="reader-section">
        <div class="reader-sec-label">${bodySecTitle}</div>
        <div class="reader-prose-body">${bodyHtml}</div>
        ${shortSourceNote}
      </div>

      ${contextHtml}
      ${outlookHtml}
      ${multiSrcHtml}
      ${termsHtml}

      ${a.title_en && a.title_en !== a.title_zh ? `<div class="reader-orig-en">原稿标题：${escapeHtml(a.title_en)}</div>` : ''}
    `;
    body.scrollTop = 0;
    const progFill = document.getElementById('reader-progress-fill');
    if (progFill) progFill.style.width = '0%';

    srcBtn.href = a.url || '#';
    prevBtn.disabled = idx <= 0;
    nextBtn.disabled = idx >= list.length - 1;

    backdrop.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function openReaderById(articleId) {
    let idx = state.filteredArticles.findIndex((a) => a.id === articleId);
    if (idx === -1) {
      const targetArt = (state.briefing?.articles || []).find((a) => a.id === articleId);
      state.activeCat = 'all';
      state.activeSubTab = targetArt?.is_unverified ? 'rumor' : 'official';
      state.activeOrigin = 'all';
      state.searchQuery = '';
      document.getElementById('search-input').value = '';
      document.querySelectorAll('#category-tabs .cat-tab').forEach((b) =>
        b.classList.toggle('active', b.dataset.cat === 'all')
      );
      document.querySelectorAll('#origin-filter-row .origin-pill').forEach((p) =>
        p.classList.toggle('active', p.dataset.origin === 'all')
      );
      renderFeed();
      idx = state.filteredArticles.findIndex((a) => a.id === articleId);
    }
    if (idx !== -1) openReaderByIndex(idx);
  }

  function closeSheet(backdropEl) {
    if (!backdropEl) return;
    backdropEl.classList.add('hidden');
    const anyOpen = document.querySelector('.sheet-backdrop:not(.hidden)');
    if (!anyOpen) document.body.style.overflow = '';
    if (backdropEl.id === 'reader-backdrop' && state.pendingFeedRefreshOnReaderClose) {
      state.pendingFeedRefreshOnReaderClose = false;
      if (state.activeCat === 'saved' || state.activeCat === 'history') {
        renderFeed();
      }
    }
  }

  function bindReaderSheet() {
    document.getElementById('news-feed').addEventListener('click', (e) => {
      const saveBtn = e.target.closest('.card-save-btn');
      if (saveBtn) {
        e.stopPropagation();
        toggleSaved(saveBtn.dataset.saveId);
        return;
      }
      if (e.target.closest('.term-chip, a')) return;
      const card = e.target.closest('.intel-card');
      if (!card) return;
      openReaderByIndex(Number(card.dataset.idx));
    });

    const backdrop = document.getElementById('reader-backdrop');
    document.getElementById('btn-close-reader').addEventListener('click', () => closeSheet(backdrop));
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSheet(backdrop);
    });
    document.getElementById('btn-reader-save')?.addEventListener('click', (e) => {
      const aid = e.currentTarget.dataset.articleId;
      const nowSaved = toggleSaved(aid, { fromReader: true });
      e.currentTarget.classList.toggle('saved', nowSaved);
      e.currentTarget.textContent = nowSaved ? '★' : '☆';
    });
    document.getElementById('btn-reader-prev').addEventListener('click', () => {
      if (state.readerIndex > 0) openReaderByIndex(state.readerIndex - 1);
    });
    document.getElementById('btn-reader-next').addEventListener('click', () => {
      if (state.readerIndex < state.filteredArticles.length - 1) openReaderByIndex(state.readerIndex + 1);
    });

    const readerScrollEl = document.getElementById('reader-body');
    const progFillEl = document.getElementById('reader-progress-fill');
    readerScrollEl?.addEventListener(
      'scroll',
      () => {
        if (!progFillEl) return;
        const max = Math.max(1, readerScrollEl.scrollHeight - readerScrollEl.clientHeight);
        const pct = Math.min(100, Math.max(0, (readerScrollEl.scrollTop / max) * 100));
        progFillEl.style.width = `${pct.toFixed(1)}%`;
      },
      { passive: true }
    );
  }

  // ------------------------------------------------------------------------
  // Tabs, On-Demand Filter Drawer, Search, Load More
  // ------------------------------------------------------------------------

  function bindTabsAndFilters() {
    const drawer = document.getElementById('filter-drawer');
    const toggleBtn = document.getElementById('btn-toggle-tools');
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('btn-clear-search');

    toggleBtn?.addEventListener('click', () => {
      state.toolsOpen = !state.toolsOpen;
      drawer.classList.toggle('hidden', !state.toolsOpen);
      toggleBtn.setAttribute('aria-expanded', String(state.toolsOpen));
      syncActiveFilterStrip();
      if (state.toolsOpen) setTimeout(() => searchInput?.focus(), 60);
    });

    document.querySelectorAll('#category-tabs .cat-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#category-tabs .cat-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.activeCat = btn.dataset.cat;
        state.activeSubTab = 'official';
        state.visibleLimit = PAGE_SIZE;
        renderFeed();
      });
    });

    document.querySelectorAll('#cat-subtabs .sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeSubTab = btn.dataset.subtab;
        state.visibleLimit = PAGE_SIZE;
        renderFeed();
      });
    });

    document.querySelectorAll('#origin-filter-row .origin-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('#origin-filter-row .origin-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        state.activeOrigin = pill.dataset.origin;
        state.visibleLimit = PAGE_SIZE;
        renderFeed();
      });
    });

    searchInput?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      clearSearchBtn?.classList.toggle('hidden', !state.searchQuery);
      state.visibleLimit = PAGE_SIZE;
      renderFeed();
    });

    clearSearchBtn?.addEventListener('click', () => {
      searchInput.value = '';
      state.searchQuery = '';
      clearSearchBtn.classList.add('hidden');
      state.visibleLimit = PAGE_SIZE;
      renderFeed();
    });

    document.getElementById('btn-reset-filters')?.addEventListener('click', () => {
      state.activeOrigin = 'all';
      state.searchQuery = '';
      if (searchInput) searchInput.value = '';
      clearSearchBtn?.classList.add('hidden');
      document.querySelectorAll('#origin-filter-row .origin-pill').forEach((p) =>
        p.classList.toggle('active', p.dataset.origin === 'all')
      );
      state.visibleLimit = PAGE_SIZE;
      renderFeed();
    });

    document.getElementById('btn-load-more').addEventListener('click', () => {
      state.visibleLimit += PAGE_SIZE;
      renderFeed();
    });
  }

  // ------------------------------------------------------------------------
  // Native iOS Pull-Down-to-Dismiss Gesture on ALL Bottom Sheets
  // ------------------------------------------------------------------------

  function bindSwipeDismissSheets() {
    document.querySelectorAll('.sheet-backdrop').forEach((backdrop) => {
      const panel = backdrop.querySelector('.sheet-panel');
      const dragZone = backdrop.querySelector('.sheet-drag-zone');
      if (!panel || !dragZone) return;

      let startY = 0;
      let startTime = 0;
      let currentDy = 0;
      let dragging = false;

      dragZone.addEventListener(
        'touchstart',
        (e) => {
          if (e.target.closest('button, a, input')) return;
          startY = e.touches[0].clientY;
          startTime = Date.now();
          currentDy = 0;
          dragging = true;
          panel.style.transition = 'none';
        },
        { passive: true }
      );

      dragZone.addEventListener(
        'touchmove',
        (e) => {
          if (!dragging) return;
          const dy = e.touches[0].clientY - startY;
          if (dy > 0) {
            currentDy = dy;
            panel.style.transform = `translateY(${dy}px)`;
          }
        },
        { passive: true }
      );

      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        const dt = Math.max(1, Date.now() - startTime);
        const velocity = currentDy / dt;
        panel.style.transition = 'transform 0.2s ease';
        if (currentDy > 90 || (currentDy > 36 && velocity > 0.45)) {
          panel.style.transform = 'translateY(100%)';
          setTimeout(() => {
            panel.style.transition = '';
            panel.style.transform = '';
            closeSheet(backdrop);
          }, 180);
        } else {
          panel.style.transform = '';
          setTimeout(() => {
            panel.style.transition = '';
          }, 200);
        }
      };

      dragZone.addEventListener('touchend', endDrag, { passive: true });
      dragZone.addEventListener('touchcancel', endDrag, { passive: true });
    });
  }

  // ------------------------------------------------------------------------
  // On-Demand Globe & Live Telemetry Sheet
  // ------------------------------------------------------------------------

  function bindGlobeSheet() {
    const backdrop = document.getElementById('globe-backdrop');
    const popup = document.getElementById('globe-pin-popup');
    const zoomReadout = document.getElementById('globe-zoom-readout');
    let latestIss = null;
    let activeNewsCatFilter = null;

    const PIN_TAG_META = {
      military: { label: '● 军事情报', color: '#ef5350' },
      politics: { label: '● 政治情报', color: '#5b9bff' },
      finance: { label: '● 金融情报', color: '#e6c25a' },
      gaming: { label: '● 游戏情报', color: '#3dd68c' },
      entertainment: { label: '● 科娱情报', color: '#c084fc' },
      earthquakes: { label: '◎ 地震监测', color: '#ff3d9a' },
      storms: { label: '◌ 台风 / 强风暴', color: '#22d3ee' },
      wildfires: { label: '▲ 自然野火', color: '#ff6b2b' },
      floods: { label: '▼ 洪水预警', color: '#38bdf8' },
      volcanoes: { label: '◆ 火山喷发', color: '#ff2e4c' },
      iss: { label: '✦ 国际空间站', color: '#67e8f9' },
    };

    async function ensureGlobe() {
      if (state.globeInitialized) {
        state.globe?.resize();
        return;
      }
      state.globeInitialized = true;
      const canvas = document.getElementById('globe-canvas');
      if (typeof TacticalGlobe !== 'function' || !canvas) return;

      state.globe = new TacticalGlobe(canvas, {
        onZoomChange: (z) => {
          if (zoomReadout) zoomReadout.textContent = `${z.toFixed(1)}×`;
        },
        onMarkerTap: (pin) => {
          if (!pin) {
            popup.classList.add('hidden');
            return;
          }
          popup.classList.remove('hidden');
          const tagMeta = PIN_TAG_META[pin.layer === 'news' ? pin.category : pin.layer] || { label: '全球事件', color: '#cbd5e1' };
          const subRight = pin.isUnverified
            ? '未证实前哨'
            : pin.subtitle || (pin.date ? `${pin.source || ''} · ${pin.date}`.replace(/^ · /, '') : (pin.source || ''));

          if (pin.layer === 'news' && pin.articleId) {
            popup.innerHTML = `
              <div class="globe-pin-tag-row">
                <span class="globe-pin-tag" style="color:${tagMeta.color}">${escapeHtml(tagMeta.label)}</span>
                <span class="globe-pin-sub">${escapeHtml(subRight)}</span>
              </div>
              <div class="globe-pin-title">${escapeHtml(pin.title)}</div>
              <button class="globe-pin-btn" id="btn-globe-read-art">打开完整中文解读</button>
            `;
            document.getElementById('btn-globe-read-art')?.addEventListener('click', () => {
              closeSheet(backdrop);
              openReaderById(pin.articleId);
            });
          } else {
            popup.innerHTML = `
              <div class="globe-pin-tag-row">
                <span class="globe-pin-tag" style="color:${tagMeta.color}">${escapeHtml(tagMeta.label)}</span>
                <span class="globe-pin-sub">${escapeHtml(subRight)}</span>
              </div>
              <div class="globe-pin-title">${escapeHtml(pin.title)}</div>
            `;
          }
        },
      });

      state.syncGlobeData = syncGlobeData;
      syncGlobeData();
      fetchISS();
      state.issTimer = setInterval(fetchISS, 12000);
    }

    function syncGlobeData() {
      if (!state.globe || !state.briefing) return;
      const snap = state.briefing.earth_snapshot || {};
      const newsPins = (state.briefing.articles || []).map((a) => ({
        layer: 'news',
        category: a.category,
        isUnverified: Boolean(a.is_unverified),
        source: a.source,
        lat: a.lat,
        lon: a.lon,
        title: `${a.region_zh} · ${a.title_zh || a.title_en}`,
        articleId: a.id,
      }));
      const quakePins = (snap.earthquakes || []).map((q) => ({
        layer: 'earthquakes',
        mag: q.mag,
        source: q.source || 'USGS',
        lat: q.lat,
        lon: q.lon,
        title: q.title,
      }));
      const stormPins = (snap.storms || []).map((s) => ({
        layer: 'storms',
        date: s.date,
        source: s.source || 'GDACS',
        lat: s.lat,
        lon: s.lon,
        title: s.title,
      }));
      const firePins = (snap.wildfires || []).map((w) => ({
        layer: 'wildfires',
        date: w.date,
        source: w.source || 'NASA EONET',
        lat: w.lat,
        lon: w.lon,
        title: w.title,
      }));
      const floodPins = (snap.floods || []).map((fl) => ({
        layer: 'floods',
        date: fl.date,
        source: fl.source || 'GDACS',
        lat: fl.lat,
        lon: fl.lon,
        title: fl.title,
      }));
      const volcPins = (snap.volcanoes || []).map((v) => ({
        layer: 'volcanoes',
        date: v.date,
        source: v.source || 'GDACS',
        lat: v.lat,
        lon: v.lon,
        title: v.title,
      }));

      const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
      setText('cnt-news', newsPins.length);
      setText('cnt-quakes', quakePins.length);
      setText('cnt-storms', stormPins.length);
      setText('cnt-fires', firePins.length);
      setText('cnt-floods', floodPins.length);
      setText('cnt-volcanoes', volcPins.length);

      state.globe.setMarkers([...newsPins, ...quakePins, ...stormPins, ...firePins, ...floodPins, ...volcPins]);
    }

    async function fetchISS() {
      const el = document.getElementById('iss-telemetry');
      try {
        const res = await fetch('https://api.wheretheiss.at/v1/satellites/25544');
        if (!res.ok) throw new Error();
        const d = await res.json();
        const lat = Number(d.latitude);
        const lon = Number(d.longitude);
        latestIss = { lat, lon };
        el.textContent = `高度 ${Math.round(d.altitude)} km · 速度 ${Math.round(d.velocity).toLocaleString()} km/h · ${lat.toFixed(1)}°, ${lon.toFixed(1)}°`;
        state.globe?.setISS(lat, lon);
      } catch {
        el.textContent = '空间站实时坐标暂不可达（不影响新闻阅读）';
      }
    }

    document.getElementById('btn-open-globe').addEventListener('click', () => {
      backdrop.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => ensureGlobe(), 40);
    });
    document.getElementById('btn-close-globe').addEventListener('click', () => closeSheet(backdrop));
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSheet(backdrop);
    });
    document.getElementById('btn-locate-iss')?.addEventListener('click', () => {
      if (latestIss) state.globe?.flyTo(latestIss.lat, latestIss.lon, 1.8);
    });
    document.getElementById('btn-globe-zoom-in')?.addEventListener('click', () => state.globe?.zoomIn());
    document.getElementById('btn-globe-zoom-out')?.addEventListener('click', () => state.globe?.zoomOut());
    document.getElementById('btn-globe-reset')?.addEventListener('click', () => {
      activeNewsCatFilter = null;
      document.querySelectorAll('#globe-cat-legend .cat-legend-chip').forEach((c) => c.classList.remove('active'));
      state.globe?.setActiveNewsCategory(null);
      state.globe?.resetView();
    });

    document.querySelectorAll('#globe-cat-legend .cat-legend-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const cat = chip.dataset.newsCat;
        if (activeNewsCatFilter === cat) {
          activeNewsCatFilter = null;
          chip.classList.remove('active');
        } else {
          activeNewsCatFilter = cat;
          document.querySelectorAll('#globe-cat-legend .cat-legend-chip').forEach((c) =>
            c.classList.toggle('active', c === chip)
          );
          // Ensure news layer is enabled when user clicks a news category filter
          const newsPill = document.querySelector('#layer-pills .layer-pill[data-layer="news"]');
          if (newsPill && !newsPill.classList.contains('active')) {
            newsPill.click();
          }
        }
        state.globe?.setActiveNewsCategory(activeNewsCatFilter);
      });
    });

    document.querySelectorAll('#layer-pills .layer-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        pill.classList.toggle('active');
        const activeLayers = new Set();
        document.querySelectorAll('#layer-pills .layer-pill.active').forEach((p) => activeLayers.add(p.dataset.layer));
        state.globe?.setVisibleLayers?.(activeLayers);
      });
    });
  }

  // ------------------------------------------------------------------------
  // Built-in Glossary Sheet
  // ------------------------------------------------------------------------

  function bindGlossarySheet() {
    const backdrop = document.getElementById('glossary-backdrop');
    const listEl = document.getElementById('glossary-list');
    const input = document.getElementById('glossary-search-input');

    function renderGlossaryList(query = '') {
      const q = query.trim().toLowerCase();
      const entries = Object.entries(explainer.glossary || {}).filter(([term, info]) => {
        if (!q) return true;
        return (
          term.toLowerCase().includes(q) ||
          (info.category || '').toLowerCase().includes(q) ||
          (info.summary || '').toLowerCase().includes(q)
        );
      });
      if (!entries.length) {
        listEl.innerHTML = `<div class="empty-state">词库中未找到「${escapeHtml(query)}」</div>`;
        return;
      }
      listEl.innerHTML = entries
        .slice(0, 80)
        .map(
          ([term, info]) => `
            <div class="glossary-row-item" data-term="${escapeHtml(term)}">
              <div class="gl-row-top">
                <span class="gl-row-term">${escapeHtml(term)}</span>
                <span class="gl-row-cat">${escapeHtml(info.category || '')}</span>
              </div>
              <div class="gl-row-sum">${escapeHtml(info.summary || '')}</div>
            </div>
          `
        )
        .join('');
    }

    document.getElementById('btn-open-glossary').addEventListener('click', () => {
      backdrop.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      renderGlossaryList(input.value);
    });
    document.getElementById('btn-close-glossary').addEventListener('click', () => closeSheet(backdrop));
    document.getElementById('btn-close-glossary-bottom')?.addEventListener('click', () => closeSheet(backdrop));
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSheet(backdrop);
    });
    input.addEventListener('input', (e) => renderGlossaryList(e.target.value));

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const order = ['explainer-backdrop', 'settings-backdrop', 'glossary-backdrop', 'globe-backdrop', 'reader-backdrop'];
      for (const id of order) {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) {
          closeSheet(el);
          break;
        }
      }
    });
  }

  // ------------------------------------------------------------------------
  // Settings Sheet
  // ------------------------------------------------------------------------

  function bindSettingsSheet() {
    const backdrop = document.getElementById('settings-backdrop');
    const selProvider = document.getElementById('cfg-provider');
    const gWorker = document.getElementById('group-worker-url');
    const gBase = document.getElementById('group-api-base');
    const gModel = document.getElementById('group-api-model');
    const gKey = document.getElementById('group-api-key');
    const msg = document.getElementById('settings-msg');

    function syncFields() {
      const p = selProvider.value;
      gWorker.classList.toggle('hidden', p !== 'worker');
      gBase.classList.toggle('hidden', p !== 'openai' && p !== 'siliconflow');
      gModel.classList.toggle('hidden', p === 'none' || p === 'worker');
      gKey.classList.toggle('hidden', p === 'none' || p === 'worker');
    }

    document.getElementById('btn-open-settings').addEventListener('click', () => {
      const cfg = explainer.getSettings();
      selProvider.value = cfg.provider || 'none';
      document.getElementById('cfg-worker-url').value = cfg.workerUrl || '';
      document.getElementById('cfg-api-base').value = cfg.apiBase || '';
      document.getElementById('cfg-api-model').value = cfg.model || '';
      document.getElementById('cfg-api-key').value = cfg.apiKey || '';
      const passInput = document.getElementById('cfg-reader-passphrase');
      if (passInput) passInput.value = localStorage.getItem(PASSPHRASE_KEY) || '';
      msg.textContent = state.vaultUnlocked
        ? `当前状态：已解锁私人完整全文（${Object.keys(state.privateFullTexts).length} 篇）`
        : '';
      syncFields();
      backdrop.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    });

    selProvider.addEventListener('change', syncFields);

    document.getElementById('btn-save-settings').addEventListener('click', async () => {
      explainer.saveSettings({
        provider: selProvider.value,
        workerUrl: document.getElementById('cfg-worker-url').value.trim(),
        apiBase: document.getElementById('cfg-api-base').value.trim(),
        model: document.getElementById('cfg-api-model').value.trim(),
        apiKey: document.getElementById('cfg-api-key').value.trim(),
      });
      const pass = (document.getElementById('cfg-reader-passphrase')?.value || '').trim();
      if (pass) {
        localStorage.setItem(PASSPHRASE_KEY, pass);
        msg.textContent = '正在本机验证并解密私人全文包…';
        const res = await decryptPrivateVault(pass);
        if (res.ok && res.mode === 'unlocked') {
          msg.textContent = `✓ 已保存，本机已解锁完整全文（共 ${res.count} 篇）`;
        } else {
          msg.textContent = `已保存（${res.reason || '口令不匹配'}）`;
        }
      } else {
        localStorage.removeItem(PASSPHRASE_KEY);
        await decryptPrivateVault('');
        msg.textContent = '已保存到本机浏览器（公开合规摘要模式）';
      }
    });

    document.getElementById('btn-clear-cache').addEventListener('click', () => {
      explainer.clearCache();
      msg.textContent = '本地词条缓存已清空';
    });

    document.getElementById('btn-close-settings').addEventListener('click', () => closeSheet(backdrop));
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSheet(backdrop);
    });
  }

  // ------------------------------------------------------------------------
  // Sticky Nav Shadow & Back-to-Top
  // ------------------------------------------------------------------------

  function bindScrollHelpers() {
    const sticky = document.getElementById('sticky-nav');
    const btt = document.getElementById('btn-back-to-top');
    window.addEventListener(
      'scroll',
      () => {
        const y = window.scrollY || 0;
        sticky?.classList.toggle('scrolled', y > 160);
        btt?.classList.toggle('hidden', y < 380);
      },
      { passive: true }
    );
    btt?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  // ------------------------------------------------------------------------
  // Manual Refresh Button + Mobile Pull-to-Refresh Gesture
  // ------------------------------------------------------------------------

  function bindManualRefresh() {
    const btn = document.getElementById('btn-refresh-data');
    const toast = document.getElementById('refresh-toast');
    let toastTimer = null;
    let isRefreshing = false;

    function showToast(msg, autoHideMs = 2400) {
      if (!toast) return;
      clearTimeout(toastTimer);
      toast.textContent = msg;
      toast.classList.remove('hidden');
      if (autoHideMs > 0) {
        toastTimer = setTimeout(() => toast.classList.add('hidden'), autoHideMs);
      }
    }

    async function runManualRefresh() {
      if (isRefreshing) return;
      isRefreshing = true;
      btn?.classList.add('is-spinning');
      showToast('正在同步最新简报与实时数据…', 0);

      // Also check if a newer Service Worker / frontend bundle is available
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistration().then((r) => r?.update().catch(() => {})).catch(() => {});
      }

      const prevUpdated = state.briefing?.updated_at_cst || '';
      const prevIds = new Set((state.briefing?.articles || []).map((a) => a.id));

      try {
        const ts = Date.now();
        const [briefRes, archRes] = await Promise.all([
          fetch(`./data/briefing.json?t=${ts}`, { cache: 'no-store' }),
          fetch(`./data/archive.json?t=${ts}`, { cache: 'no-store' }).catch(() => null),
        ]);
        if (!briefRes.ok) throw new Error(`HTTP ${briefRes.status}`);
        const newBrief = await briefRes.json();
        const newArch = archRes && archRes.ok ? await archRes.json() : state.archive;

        state.briefing = newBrief;
        if (newArch) state.archive = newArch;

        const savedPass = localStorage.getItem(PASSPHRASE_KEY) || '';
        if (savedPass) {
          await decryptPrivateVault(savedPass);
        }

        const newCount = (newBrief.articles || []).filter((a) => !prevIds.has(a.id)).length;
        pruneUnbookmarkedHistory();
        registerAllKnownTerms();

        renderHeader(state.briefing);
        renderExecSummary(state.briefing);
        renderMarkets(state.briefing);
        renderHistoryDatePills();
        updateTabCounts();
        updateUnreadHint();
        renderFeed();
        state.syncGlobeData?.();

        const curUpdated = state.briefing.updated_at_cst || '';
        if (newCount > 0) {
          showToast(`已更新至最新简报（新增 ${newCount} 条 · ${curUpdated}）`, 2800);
        } else if (curUpdated && curUpdated !== prevUpdated) {
          showToast(`已同步最新快照（${curUpdated}）`, 2400);
        } else {
          showToast(`已是最新简报（更新于 ${curUpdated || '刚刚'}）`, 2200);
        }
      } catch (err) {
        showToast(`刷新失败：请检查网络连接`, 2800);
      } finally {
        isRefreshing = false;
        btn?.classList.remove('is-spinning');
      }
    }

    btn?.addEventListener('click', runManualRefresh);

    // Native-feel pull-to-refresh at page top (ideal for iOS Home Screen PWA with no address bar)
    let ptrStartY = 0;
    let ptrArmed = false;
    let ptrReady = false;

    window.addEventListener(
      'touchstart',
      (e) => {
        if (isRefreshing || e.touches.length !== 1) return;
        const anySheetOpen = document.querySelector('.sheet-backdrop:not(.hidden)');
        if (anySheetOpen || (window.scrollY || 0) > 2) {
          ptrArmed = false;
          return;
        }
        ptrStartY = e.touches[0].clientY;
        ptrArmed = true;
        ptrReady = false;
      },
      { passive: true }
    );

    window.addEventListener(
      'touchmove',
      (e) => {
        if (!ptrArmed || e.touches.length !== 1) return;
        const dy = e.touches[0].clientY - ptrStartY;
        if (dy < 0 || (window.scrollY || 0) > 2) {
          ptrArmed = false;
          if (ptrReady) {
            ptrReady = false;
            toast?.classList.add('hidden');
          }
          return;
        }
        if (dy > 68) {
          if (!ptrReady) {
            ptrReady = true;
            showToast('松开立即刷新简报', 0);
          }
        } else if (dy > 26 && !ptrReady) {
          showToast('继续下拉刷新…', 0);
        }
      },
      { passive: true }
    );

    const endPtr = () => {
      if (!ptrArmed) return;
      ptrArmed = false;
      if (ptrReady) {
        ptrReady = false;
        runManualRefresh();
      } else if (!isRefreshing) {
        toast?.classList.add('hidden');
      }
    };
    window.addEventListener('touchend', endPtr, { passive: true });
    window.addEventListener('touchcancel', endPtr, { passive: true });
  }
})();
