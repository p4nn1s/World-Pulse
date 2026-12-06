/**
 * Smart Term Highlighter (Color-Only, Zero Dashed Underline) & iOS Long-Press Vivid Explainer
 * Tier 1: Article pre-generated terms (0ms, free, context-aware)
 * Tier 2: Built-in 245+ military/finance/politics/tech glossary (0ms, free)
 * Tier 3: Local cache in localStorage (0ms, free)
 * Tier 4: Optional free AI API (Cloudflare Worker / Gemini / SiliconFlow / Groq)
 */
class TermExplainer {
  constructor() {
    this.glossary = {};
    this.sortedGlossaryKeys = [];
    this.articleTermsMap = new Map();
    this.cacheKey = 'wp_term_ai_cache_v2';
    this.settingsKey = 'wp_ai_settings_v1';

    this.dock = document.getElementById('selection-dock');
    this.dockPreview = document.getElementById('selection-text-preview');
    this.btnExplainSel = document.getElementById('btn-explain-selection');
    this.btnDismissSel = document.getElementById('btn-dismiss-selection');

    this.backdrop = document.getElementById('explainer-backdrop');
    this.termTitle = document.getElementById('explainer-term');
    this.termCategory = document.getElementById('explainer-category');
    this.termContent = document.getElementById('explainer-content');
    this.btnClose = document.getElementById('btn-close-explainer');

    this.pendingSelection = { text: '', context: '', articleId: null };
    this.selectionTimer = null;

    this.bindEvents();
  }

  async init() {
    try {
      const res = await fetch(`./data/glossary.json?t=${Date.now()}`);
      if (res.ok) {
        this.glossary = await res.json();
        this.sortedGlossaryKeys = Object.keys(this.glossary)
          .filter((t) => t && t.length >= 2)
          .sort((a, b) => b.length - a.length);
      }
    } catch (e) {
      console.warn('Glossary load warning:', e);
    }
    return Object.keys(this.glossary).length;
  }

  registerArticleTerms(articles) {
    this.articleTermsMap.clear();
    for (const art of articles || []) {
      if (Array.isArray(art.terms)) {
        const map = {};
        for (const t of art.terms) {
          if (t && t.term) map[t.term] = t;
        }
        this.articleTermsMap.set(art.id, map);
      }
    }
  }

  getSettings() {
    try {
      return JSON.parse(localStorage.getItem(this.settingsKey) || '{}');
    } catch {
      return {};
    }
  }

  saveSettings(settings) {
    localStorage.setItem(this.settingsKey, JSON.stringify(settings));
  }

  getCache() {
    try {
      return JSON.parse(localStorage.getItem(this.cacheKey) || '{}');
    } catch {
      return {};
    }
  }

  saveCacheEntry(term, data) {
    const cache = this.getCache();
    cache[term] = { ...data, cachedAt: Date.now() };
    const keys = Object.keys(cache);
    if (keys.length > 150) {
      keys.sort((a, b) => (cache[a].cachedAt || 0) - (cache[b].cachedAt || 0));
      for (let i = 0; i < keys.length - 150; i++) delete cache[keys[i]];
    }
    localStorage.setItem(this.cacheKey, JSON.stringify(cache));
  }

  clearCache() {
    localStorage.removeItem(this.cacheKey);
  }

  escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Restrained color-only term tinting (max 3 distinct terms per paragraph so prose stays clean)
   */
  highlightText(rawText, articleId = null, maxTerms = 3) {
    const safe = this.escapeHtml(rawText);
    const artTerms = articleId ? this.articleTermsMap.get(articleId) : null;
    const prioritySet = new Set(artTerms ? Object.keys(artTerms).filter((k) => k && k.length >= 2) : []);
    const allTerms = new Set(this.sortedGlossaryKeys);
    prioritySet.forEach((k) => allTerms.add(k));
    if (allTerms.size === 0 || maxTerms <= 0) return safe;

    // Sort priority article terms first, then longest terms first
    const sorted = Array.from(allTerms).sort((a, b) => {
      const pa = prioritySet.has(a) ? 1 : 0;
      const pb = prioritySet.has(b) ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return b.length - a.length;
    });

    const pattern = new RegExp(`(${sorted.map((t) => this.escapeRegex(t)).join('|')})`, 'g');
    const seen = new Set();

    return safe.replace(pattern, (match) => {
      if (seen.has(match) || seen.size >= maxTerms) return match;
      seen.add(match);
      const artAttr = articleId ? ` data-article-id="${this.escapeHtml(articleId)}"` : '';
      return `<span class="term-chip" data-term="${this.escapeHtml(match)}"${artAttr}>${match}</span>`;
    });
  }

  bindEvents() {
    document.addEventListener('click', (e) => {
      const chip = e.target.closest('.term-chip, .quick-term-btn, .glossary-row-item');
      if (chip) {
        e.stopPropagation();
        const term = chip.dataset.term || chip.textContent.trim();
        const articleId = chip.dataset.articleId || null;
        const container = chip.closest('.reader-sheet, .intel-card, .exec-card');
        const context = container ? container.innerText.slice(0, 420) : '';
        this.explain(term, { articleId, context });
      }
    });

    const checkSelection = () => {
      clearTimeout(this.selectionTimer);
      this.selectionTimer = setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
          this.hideDock();
          return;
        }
        const text = sel.toString().trim().replace(/\s+/g, ' ');
        if (!text || text.length < 1 || text.length > 28) {
          this.hideDock();
          return;
        }

        const anchorNode = sel.anchorNode;
        const el = anchorNode && anchorNode.nodeType === 3 ? anchorNode.parentElement : anchorNode;
        const readable = el && el.closest ? el.closest('.readable-area') : null;
        if (!readable) {
          this.hideDock();
          return;
        }

        const holder = readable.closest('[data-article-id], .intel-card, .exec-card');
        const articleId = holder ? holder.dataset.articleId || null : null;
        const context = readable.innerText.slice(0, 420);

        this.pendingSelection = { text, context, articleId };
        this.dockPreview.textContent = `「${text}」`;
        this.dock.classList.remove('hidden');
      }, 140);
    };

    document.addEventListener('selectionchange', checkSelection);
    document.addEventListener('mouseup', checkSelection);
    document.addEventListener('touchend', checkSelection, { passive: true });

    this.btnExplainSel.addEventListener('click', () => {
      const { text, context, articleId } = this.pendingSelection;
      if (!text) return;
      this.hideDock();
      try { window.getSelection().removeAllRanges(); } catch {}
      this.explain(text, { articleId, context });
    });

    this.btnDismissSel.addEventListener('click', () => {
      this.hideDock();
      try { window.getSelection().removeAllRanges(); } catch {}
    });

    this.btnClose.addEventListener('click', () => this.closeModal());
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.closeModal();
    });
  }

  hideDock() {
    this.dock.classList.add('hidden');
  }

  openModal(term, category, htmlBody) {
    this.termTitle.textContent = term;
    this.termCategory.textContent = category || '词条解读';
    this.termContent.innerHTML = htmlBody;
    if (this.btnClose) {
      const readerOpen = !document.getElementById('reader-backdrop')?.classList.contains('hidden');
      const glossOpen = !document.getElementById('glossary-backdrop')?.classList.contains('hidden');
      this.btnClose.textContent = readerOpen ? '← 返回正文' : glossOpen ? '← 返回词库' : '← 返回简报';
    }
    this.backdrop.classList.remove('hidden');
  }

  closeModal() {
    this.backdrop.classList.add('hidden');
  }

  lookupLocal(term, articleId) {
    const clean = term.trim();
    const low = clean.toLowerCase();

    if (articleId && this.articleTermsMap.has(articleId)) {
      const artMap = this.articleTermsMap.get(articleId);
      if (artMap[clean]) return { ...artMap[clean], origin: '本篇语境预解' };
      for (const [k, v] of Object.entries(artMap)) {
        if (k.toLowerCase() === low || k.includes(clean) || clean.includes(k)) {
          return { ...v, origin: '本篇语境预解' };
        }
      }
    }

    if (this.glossary[clean]) return { ...this.glossary[clean], origin: '内置离线词库' };
    for (const [k, v] of Object.entries(this.glossary)) {
      if (k.toLowerCase() === low) return { ...v, origin: '内置离线词库' };
    }
    if (clean.length >= 2) {
      for (const [k, v] of Object.entries(this.glossary)) {
        if (k.includes(clean) || clean.includes(k)) {
          return { ...v, matchedTerm: k, origin: '内置词库关联' };
        }
      }
    }

    const cache = this.getCache();
    if (cache[clean]) return { ...cache[clean], origin: '本地缓存' };

    return null;
  }

  renderExplainHtml(data) {
    const matchedHint = data.matchedTerm
      ? `<div class="ex-matched-note">关联词条：${this.escapeHtml(data.matchedTerm)}</div>`
      : '';
    return `
      ${matchedHint}
      <div class="ex-block">
        <div class="ex-label">一句话大白话</div>
        <div class="ex-text">${this.escapeHtml(data.summary)}</div>
      </div>
      <div class="ex-block ex-block-analogy">
        <div class="ex-label">生活化比喻</div>
        <div class="ex-text">${this.escapeHtml(data.analogy)}</div>
      </div>
      <div class="ex-block">
        <div class="ex-label">在新闻里为什么重要</div>
        <div class="ex-text">${this.escapeHtml(data.impact)}</div>
      </div>
      <div class="ex-origin-note">来源：${this.escapeHtml(data.origin || '内置词库')}</div>
    `;
  }

  async explain(term, { articleId = null, context = '' } = {}) {
    const clean = term.trim();
    if (!clean) return;

    const local = this.lookupLocal(clean, articleId);
    if (local) {
      this.openModal(clean, local.category || '专业词条', this.renderExplainHtml(local));
      return;
    }

    const cfg = this.getSettings();
    const hasLiveProvider =
      (cfg.provider === 'worker' && cfg.workerUrl) ||
      ((cfg.provider === 'gemini' || cfg.provider === 'siliconflow' || cfg.provider === 'openai') && cfg.apiKey);

    if (!hasLiveProvider) {
      const wikiUrl = `https://zh.wikipedia.org/wiki/${encodeURIComponent(clean)}`;
      const baikeUrl = `https://baike.baidu.com/item/${encodeURIComponent(clean)}`;
      this.openModal(
        clean,
        '词库外词条',
        `
          <div class="ex-block">
            <div class="ex-label">暂未收录于内置离线词库</div>
            <div class="ex-text">你可以一键检索本站与「${this.escapeHtml(clean)}」相关的全部报道，或直接前往百科查阅背景释义：</div>
          </div>
          <div class="ex-fallback-links">
            <button class="btn-primary-sm" id="btn-search-term-onsite">站内搜「${this.escapeHtml(clean)}」</button>
            <a class="btn-outline-link" href="${wikiUrl}" target="_blank" rel="noopener noreferrer">维基百科 ↗</a>
            <a class="btn-outline-link" href="${baikeUrl}" target="_blank" rel="noopener noreferrer">百度百科 ↗</a>
          </div>
        `
      );
      const searchBtn = document.getElementById('btn-search-term-onsite');
      if (searchBtn) {
        searchBtn.addEventListener('click', () => {
          this.closeModal();
          if (typeof window.__wpSearchTerm === 'function') {
            window.__wpSearchTerm(clean);
          }
        });
      }
      return;
    }

    this.openModal(
      clean,
      '实时解析中',
      `<div class="ex-loading"><div class="spinner"></div><div>正在结合本篇语境用大白话拆解「${this.escapeHtml(clean)}」…</div></div>`
    );

    try {
      const aiResult = await this.fetchLiveAIExplanation(clean, context, cfg);
      this.saveCacheEntry(clean, aiResult);
      this.openModal(clean, aiResult.category || '实时解读', this.renderExplainHtml({ ...aiResult, origin: '实时 AI（已缓存在本机）' }));
    } catch (err) {
      this.openModal(
        clean,
        '请求未成功',
        `<div class="ex-block"><div class="ex-label">说明</div><div class="ex-text">${this.escapeHtml(err.message || '网络或 API Key 配置异常')}</div></div>`
      );
    }
  }

  async fetchLiveAIExplanation(term, context, cfg) {
    const prompt = `请用通俗、生动的大白话解释术语「${term}」。结合语境：${context.slice(0, 260)}。
仅返回 JSON：{"category":"2-5字领域","summary":"50字内大白话含义","analogy":"70字内生活比喻","impact":"65字内说明在新闻中为什么重要"}`;

    let rawText = '';
    if (cfg.provider === 'worker') {
      const res = await fetch(cfg.workerUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ term, context }),
      });
      if (!res.ok) throw new Error(`Worker HTTP ${res.status}`);
      const json = await res.json();
      if (json.summary) return json;
      rawText = JSON.stringify(json);
    } else if (cfg.provider === 'gemini') {
      const model = cfg.model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
        }),
      });
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = await res.json();
      rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else {
      const base = (cfg.apiBase || (cfg.provider === 'siliconflow' ? 'https://api.siliconflow.cn/v1' : 'https://api.openai.com/v1')).replace(/\/+$/, '');
      const model = cfg.model || (cfg.provider === 'siliconflow' ? 'Qwen/Qwen2.5-7B-Instruct' : 'gpt-4o-mini');
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          messages: [
            { role: 'system', content: '你是极擅长用生活比喻讲懂专业名词的科普编辑，只输出合法 JSON。' },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!res.ok) throw new Error(`API HTTP ${res.status}`);
      const data = await res.json();
      rawText = data?.choices?.[0]?.message?.content || '';
    }

    const parsed = this.parseJsonLoose(rawText);
    return {
      category: parsed.category || '实时解读',
      summary: parsed.summary || rawText.slice(0, 120),
      analogy: parsed.analogy || '可结合上下文理解其实际作用。',
      impact: parsed.impact || '有助于把握新闻背后的关键动向。',
    };
  }

  parseJsonLoose(str) {
    const cleaned = String(str || '').replace(/```json|```/gi, '').trim();
    try { return JSON.parse(cleaned); } catch {}
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('返回格式无法解析');
  }
}

window.TermExplainer = TermExplainer;
