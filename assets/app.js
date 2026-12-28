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
    ai: 'AI',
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
  const MARKET_COLOR_KEY = 'wp_market_color_v1';
  const TYPO_KEY = 'wp_reader_typo_v1';
  const WATCHLIST_KEY = 'wp_watchlist_v1';
  const SCROLL_POS_KEY = 'wp_scroll_pos_v1';

  const FONT_SIZE_ORDER = ['sm', 'md', 'lg', 'xl'];
  const FONT_SIZE_MAP = {
    sm: { px: '14.5px', label: '偏小' },
    md: { px: '15.5px', label: '标准' },
    lg: { px: '17px', label: '舒适大字' },
    xl: { px: '18.5px', label: '护眼特大' },
  };
  const LINE_HEIGHT_MAP = {
    tight: '1.72',
    normal: '1.9',
    loose: '2.08',
  };

  // Hoisted article sanitization & typography helpers (compiled once at startup, never per-tap)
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

  function stripInlineNoise(s) {
    if (!s) return '';
    return s
      .replace(/\s*The post .+? appeared first on [A-Za-z0-9\s.&'-]{2,40}\.?\s*$/i, '')
      .replace(/\s*(?:《[^》]+》这篇文章|该文章《[^》]+》)首先(?:出现|发布)在\s*[A-Za-z0-9\s]{2,30}上?[。.]?\s*$/, '')
      .replace(/\s*#?\s*欢迎关注.{0,24}(?:微信公众号|公众号)[^。！？\n]*[。！？]?\s*$/, '')
      .replace(/\s*\[\.{3,}\]\s*查看全文\s*本文为会员文章.*$/, '')
      .replace(/\s*（(?:編輯|編譯|编辑|编译|譯者|核稿)[：:][^）]{1,30}）\s*\d{6,8}\s*$/, '')
      .replace(/\s*(?:订阅|訂閱|Subscribe(?:\s+to)?)\s*@\w+[^。！？\n]{0,20}$/i, '')
      .replace(/\s*(?:Read\s+full\s+article|Continue\s+reading\.{0,3}|Read\s+the\s+full\s+story\s+at\s+The\s+Verge\.?|阅读完整故事请访问\s*The\s+Verge[。.]?)\s*$/i, '')
      .trim();
  }

  function looksLikeCodeOrCss(txt) {
    if (!txt) return false;
    const openBraces = (txt.match(/\{/g) || []).length;
    const semis = (txt.match(/;/g) || []).length;
    const colons = (txt.match(/:/g) || []).length;
    if (openBraces >= 2 && semis >= 4 && colons >= 4) return true;
    return /background-color:|margin-left:calc\(|window\.vanilla/i.test(txt);
  }

  const HARD_TAIL_STOP_PATTERNS = [
    /^.{0,14}(?:新闻|新聞|要闻|要聞|资讯|資訊)精[选選]\s*[:：]?$/,
    /^(?:请登录后发表评论|没有账号请注册|根据相关规定，无法对未认证)/,
    /^排序方式\s*(?:最新的在上方|最早的在上方)/,
    /^共\s*\d+\s*条\s*评论/,
    /^游研社是由多名资深媒体人创办/,
    /^软媒旗下(?:网站|软件)\s*[：:]/,
    /^(?:Breaking Defense\s*(?:Video|视频内容|视频)|Level Up Your Gaming News)$/i,
    /^(?:Related\s+(?:Topics?|Posts?|Articles?|Stories)|Read\s+this\s+next|More\s+on\s+this\s+story|More\s+in\s+[A-Z][\w\s&/-]{1,28}|More\s+from\s+(?:The\s+Verge|CNBC|BBC|IGN|Variety|PC\s+Gamer|Eurogamer)|Loading\s+comments|Comments?\s+couldn['’]t\s+be\s+loaded)/i,
    /^(?:相关话题|相關話題|更多相关新闻|更多相關新聞|更多关于这个故事的信息|本故事更多内容|更多内容|接下来阅读|相关文章|相關文章|相关推荐|相關推薦|相关阅读|相關閱讀|相关报道|相關報導|相关故事|相關故事|推荐文章|推薦文章|更多新闻|更多新聞|猜你喜欢|猜你喜歡|热门评论|熱門評論|网友评论|網友評論|读者评论|讀者評論|最新动态|最新動態|评论|評論|作者)$/,
    /^(?:选择与事实站在一起|選擇與事實站在一起)[，,]您的每一份[赞贊]助/,
    /^(?:请|請|欢迎|歡迎|立即|马上|點擊|点击|扫码|掃碼)?(?:下载|下載)中央社[「『“"]?一手新[闻聞][」』”"]?\s*APP/i,
    /^NEXT\s+STORY\s*:/i,
    /^Follow\s+.{1,40}\s+on\s+BBC\s+Sounds$/i,
  ];

  const SOFT_TAIL_STOP_PATTERNS = [
    /^下一篇\s*20\d\d/,
    /^上一篇\s*20\d\d/,
    /^(?:延伸阅读|延伸閱讀|相关推荐|相關推薦|相关阅读|相關閱讀|推荐文章|推薦文章|猜你喜欢|猜你喜歡|热门评论|熱門評論|网友评论|網友評論)(?:\s|$)/,
    /^(?:leave a comment|comments?)$/i,
    /^累计已发布\s*\d+/,
    /^[\w.\-]+@[\w.\-]+\.\w{2,}$/,
    /^©\s*20\d\d/,
    /^(?:游戏推荐|遊戲推薦)$/,
    /^20\d\d\s+games:\s+All\s+the\s+upcoming\s+games/i,
  ];

  const BOILERPLATE_SUBSTRINGS = [
    'share using native', 'copied to clipboard', 'opens in new window', 'opens in a new tab',
    'share on mail', 'share on facebook', 'share on twitter', 'share on x',
    'share on linkedin', 'share on whatsapp', 'share on reddit', 'click to share',
    'copy url to clipboard', 'loading comments', "comments couldn't be loaded", 'comments couldn’t be loaded',
    '使用原生工具分享', '通过邮件分享', '通過郵件分享', '在新窗口中打开', '复制到剪贴板', '复制链接',
    '欢迎关注爱范儿官方微信公众号', '本文版权及著作权归原作者所有',
    'matrix 是少数派的写作社区', '少数派仅对标题和排版略作修改', '关注少数派小红书', '少数派为你呈现',
    '本文为会员文章，出自', '订阅后可阅读全文',
    '下载中央社', '下載中央社', '一手新闻」app', '一手新聞」app',
    '选择与事实站在一起，您的每一份赞助', '選擇與事實站在一起，您的每一份贊助',
    '本網站之文字、圖片及影音', '本网站之文字、图片及影音', '未经授权禁止转载', '未經授權禁止轉載', '非经授权，不得转载', '非經授權，不得轉載',
    '下载客户端', '下載客戶端', '下载官方app', '下載官方app', '下载手机客户端',
    '免费下载app', '立即下载app', '点击下载客户端', '点击下载', '點擊下載', '扫码下载', '掃碼下載',
    '打开app阅读', '前往app查看', '在app中打开', 'app内查看',
    'get the app', 'download the app', 'download our app', 'in the guardian app',
    'dw中文有instagram', '欢迎搜寻dw.chinese', '歡迎搜尋dw.chinese',
    '本文原以英文撰写，我们使用了人工智能协助翻译', '本文原以英文撰寫，我們使用了人工智能協助翻譯',
    '由於這些内容會使用曲奇或小甜餅等科技', '由于这些内容会使用曲奇或小甜饼等科技',
    'ftc: we use income earning auto affiliate links', 'ftc：我们使用收入赚取的自动联盟链接',
    'check out 9to5mac on youtube', '在youtube上查看9to5mac',
    'vox media may earn a commission', 'the verge 可能会获得佣金', '请参阅我们的道德声明', 'see our ethics statement',
    'this is the title for the native ad', '这是原生广告的标题',
    'read the full story at the verge', '阅读完整故事请访问the verge',
    'appeared first on twz', 'appeared first on insider gaming',
    '这篇文章首先出现在twz', '首先发布在twz',
    'on the insider gaming discord', '在insider gaming discord服务器上',
    'make sure to stick with breaking defense for more coverage',
    '增值电信业务经营许可证', '出版物经营许可证', '广播电视节目制作经营许可证',
    '软媒旗下网站', '软媒旗下软件',
    '切勿把传闻夸大为官方定论', '隐私政策', '隱私政策', '免责声明', '免責聲明', '责任编辑', '責任編輯',
    '关注微信公众号', '關注微信公眾號', '扫描二维码', '掃描二維碼',
  ];

  const NOISE_LINE_PATTERNS = [
    /^(?:使用原生工具分享|通过邮件分享|通过电邮分享|分享到|复制链接|打印本文|点击分享)/,
    /^(?:share\s+(?:on|using|via|this)|email\s+this|copy\s+link|copied\s+to\s+clipboard|print\s+this)/i,
    /^(?:LinkedIn|X|Twitter|Facebook|Reddit|WhatsApp|Telegram|Threads|Bluesky|Email|Mail)\s*\(opens?\s+in\s+(?:a\s+)?new\s+(?:tab|window)\)$/i,
    /^(?:图像来源|圖像來源|图片来源|圖片說明|图源|image\s+source|image\s+caption|photo\s+credit)\s*[，,:：]/i,
    /^image\s+credit(?:\s*[:：]|[A-Z])/i,
    /^(?:Author|Role),\s*/i,
    /^(?:Published|Updated|发布于|發佈於)\s*(?:\d|a\s|an\s|just\s)/i,
    /^By\s+[A-Z][a-z]+(?:\s+[A-Z]\.?\s*)?[A-Z][a-z]+$/,
    /^Taken(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/,
    /^Size\d+x\d+px$/i,
    /^In\s+this\s+article$/i,
    /^(?:Read\s+full\s+article|Continue\s+reading\.{0,3}|阅读全文|繼續閱讀\.{0,3}|继续阅读\.{0,3}|查看全文)$/i,
    /^(?:听友群|听众群|加群|商务合作|投稿邮箱|联系邮箱|邮箱|联系作者|contact\s+the\s+author)\s*[：:]/i,
    /^本文系用户投稿，不代表/,
    /^#?\s*欢迎关注.{0,24}(?:微信公众号|公众号|小红书|微博|抖音|B站)/,
    /^(?:Matrix\s*首页推荐|Matrix\s*是少数派的写作社区)/i,
    /^(?:关联阅读|相關報導|相关报道)\s*[：:]/,
    /^(?:推荐阅读|推薦閱讀|Recommended\s+Stories|Latest)$/i,
    /^(?:订阅|訂閱)\s*@\w+/,
    /^subscribe\s+to\s+@\w+/i,
    /^[京沪粤浙苏鲁川渝津冀豫鄂湘皖闽赣桂琼晋蒙辽吉黑陕甘青宁新藏港澳](?:ICP[备備]|公网安[备備])\s*\d+/i,
    /^(?:请|請|欢迎|歡迎|立即|马上|點擊|点击|扫码|掃碼)?(?:下载|下載|安装|安裝|打开|打開).{0,22}(?:APP|App|客户端|客戶端|应用程序|應用程式|手机版)/i,
    /(?:下载|下載)[^，。,.]{0,18}(?:APP|App|客户端|客戶端)[，,]?(?:即时掌握|即時掌握|第一时间|第一時間|查看更多|阅读更多|看更多|获取更多|了解最新|掌握最新)/i,
    /^.{8,140}\s*(?:Published|发布于)\s*(?:\d+\s*(?:hours?|days?|mins?|minutes?)\s*ago|\d+\s*(?:小时|天|分钟)前|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+\d{4})?|\d{4}年\d{1,2}月\d{1,2}日)$/i,
    /^.{6,100}20\d\d\/\d{2}\/\d{2}\s+\d{2}:\d{2}$/,
    /\|\s*(?:机核\s*GCORES|4Gamers|PC\s*Gamer)$/i,
    /^（GNN\s*記者\s*[^）]{1,20}\s*報導）\s*20\d\d-/,
    /^Much\s+more\s+in\s+the\s+full\s+.{0,140}available\s+to\s+pro\s+subs\.?$/i,
    /^Guides:\s+If\s+you['’]re\s+playing\s+.{0,80}check\s+out\s+our\s+complete/i,
    /^Also,\s+you\s+can\s+buy\s+.{0,60}\s+here\s+if\s+you\s+haven['’]t\s+already!?$/i,
    /^.{0,80}(?:is\s+a\s+freelance\s+writer\s+with\s+IGN|is\s+Editor-in-Chief\s+of\s+Military\s+Times|Be\s+sure\s+to\s+give\s+(?:him|her|them)\s+a\s+follow\s+on\s+(?:Bluesky|Twitter|X))/i,
    /^.{0,40}(?:has\s+been\s+gaming\s+for\s+\d+\+?\s+years|已经游戏了\d+多年|是9to5Mac的高级编辑|carries\s+years\s+of\s+experience\s+as\s+a\s+journalist)/i,
    /^(?:\.[A-Za-z_][\w-]*\s*\{|window\.\w+\s*=|\/\/\s*For\s+AB\s+testing|\/\*)/,
    /^如果你想跟上.{0,30}请确保关注我们的\s*storystream/i,
    /^if\s+you\s+want\s+to\s+keep\s+up.{0,60}follow\s+our\s+storystream/i,
  ];

  function sanitizeArticleLines(rawText) {
    const rawLines = (rawText || '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/-->/g, '')
      .split(/\n+/)
      .map((p) => stripInlineNoise(p.replace(/^(?:关闭窗口|關閉視窗)\s*/, '').trim()))
      .filter(Boolean);

    const cleanedLines = [];
    for (const p of rawLines) {
      const bare = p.replace(/^(?:#{2,4}|[-*•>])\s*/, '').trim();
      if (!bare) continue;
      const low = bare.toLowerCase();
      if (HARD_TAIL_STOP_PATTERNS.some((re) => re.test(bare))) break;
      if (cleanedLines.length >= 1 && SOFT_TAIL_STOP_PATTERNS.some((re) => re.test(bare))) break;
      if (looksLikeCodeOrCss(bare)) continue;
      if (/^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}/.test(bare) && bare.length <= 28) continue;
      if ((bare.match(/\|/g) || []).length >= 5 || bare.startsWith('各地 ')) continue;
      if (/^https?:\/\/\S+(?:\s+\d{4}.*)?$/.test(bare)) continue;
      if (bare.includes('【铁律】') || bare.includes('严禁省略任何段落') || bare.includes('不要输出文章总标题') || bare.includes('请注意，此信息为未经官方核实')) continue;
      if (BOILERPLATE_SUBSTRINGS.some((sub) => low.includes(sub))) continue;
      if (NOISE_LINE_PATTERNS.some((re) => re.test(bare))) continue;
      if (/^[-*•]\s+/.test(p) && /\s+\S{2,16}\s+(?:\d+[天小时分钟]+前|20\d\d-\d{2}-\d{2})$/.test(bare)) continue;
      cleanedLines.push(p);
    }
    while (cleanedLines.length && /^#{2,4}\s+/.test(cleanedLines[cleanedLines.length - 1])) {
      cleanedLines.pop();
    }
    return cleanedLines;
  }

  let toastTimer = null;
  function showToast(msg, autoHideMs = 2400) {
    const toast = document.getElementById('refresh-toast');
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = msg;
    toast.classList.remove('hidden');
    if (autoHideMs > 0) {
      toastTimer = setTimeout(() => toast.classList.add('hidden'), autoHideMs);
    }
  }

  // iOS-safe chunked Web Speech API controller (avoids iOS 15s utterance cutoff bug)
  const speechCtrl = {
    activeKey: null,
    queue: [],
    speaking: false,
    supported() {
      return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
    },
    splitChunks(text) {
      const clean = String(text || '').replace(/#{2,4}\s+/g, '').replace(/[>*•]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!clean) return [];
      const sentences = clean.split(/(?<=[。！？!?；;\n])\s*/).filter(Boolean);
      const out = [];
      let buf = '';
      for (const s of sentences) {
        if (buf.length + s.length > 165 && buf) {
          out.push(buf);
          buf = s;
        } else {
          buf = buf ? `${buf} ${s}` : s;
        }
      }
      if (buf) out.push(buf);
      return out;
    },
    pickZhVoice() {
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      return voices.find((v) => /zh[-_]CN/i.test(v.lang)) || voices.find((v) => /^zh/i.test(v.lang)) || null;
    },
    syncButtons() {
      const heroBtn = document.getElementById('btn-hero-audio');
      const heroIcon = document.getElementById('hero-audio-icon');
      const heroLbl = document.getElementById('hero-audio-label');
      const isHero = this.speaking && this.activeKey === 'briefing';
      heroBtn?.classList.toggle('is-speaking', isHero);
      if (heroIcon) heroIcon.textContent = isHero ? '⏹' : '🔊';
      if (heroLbl) heroLbl.textContent = isHero ? '停止播报' : '听简报';

      const deskHeroBtn = document.getElementById('btn-desktop-audio');
      if (deskHeroBtn) {
        deskHeroBtn.classList.toggle('is-speaking', isHero);
        deskHeroBtn.textContent = isHero ? '⏹ 停止播报' : '🔊 听今日简报';
      }

      const isArt = this.speaking && this.activeKey && this.activeKey.startsWith('art:');
      ['btn-reader-tts', 'btn-desktop-tts'].forEach((id) => {
        const b = document.getElementById(id);
        if (!b) return;
        b.classList.toggle('is-speaking', isArt);
        b.textContent = isArt ? '⏹' : '🔊';
        b.title = isArt ? '停止朗读' : '语音朗读本篇';
      });
    },
    stop() {
      this.queue = [];
      this.speaking = false;
      this.activeKey = null;
      if (this.supported()) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
      this.syncButtons();
    },
    speakNext() {
      if (!this.speaking || !this.queue.length) {
        this.speaking = false;
        this.activeKey = null;
        this.syncButtons();
        return;
      }
      const chunk = this.queue.shift();
      const utt = new SpeechSynthesisUtterance(chunk);
      utt.lang = 'zh-CN';
      utt.rate = 1.05;
      const v = this.pickZhVoice();
      if (v) utt.voice = v;
      utt.onend = () => this.speakNext();
      utt.onerror = () => this.stop();
      window.speechSynthesis.speak(utt);
    },
    toggle(key, text) {
      if (!this.supported()) {
        showToast('当前浏览器不支持系统语音朗读', 2200);
        return;
      }
      if (this.speaking && this.activeKey === key) {
        this.stop();
        showToast('已停止语音播报', 1500);
        return;
      }
      this.stop();
      const chunks = this.splitChunks(text);
      if (!chunks.length) return;
      this.activeKey = key;
      this.queue = chunks;
      this.speaking = true;
      this.syncButtons();
      this.speakNext();
    },
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && speechCtrl.speaking) speechCtrl.stop();
  });

  const MARKET_LINK_META = {
    '^GSPC': { desc: '追踪今日美股大盘、华尔街及美国经济相关报道', keys: ['标普', 's&p', '美股', '华尔街', 'wall street', '美联储', '股市', '股票', '23/5', '交易'] },
    '^IXIC': { desc: '追踪今日科技股、芯片与 AI 板块相关报道', keys: ['纳斯达克', 'nasdaq', '英伟达', '辉达', 'nvidia', 'ai', '芯片', '晶片', '科技', '苹果', 'openai', 'anthropic'] },
    'GC=F': { desc: '追踪今日黄金、避险情绪及央行利率相关报道', keys: ['黄金', '金价', 'gold', '央行', '加息', '升息', '避险', '通胀', '利率'] },
    'CL=F': { desc: '追踪今日国际原油、霍尔木兹海峡与中东能源报道', keys: ['原油', '油价', 'oil', '石油', '霍尔木兹', '中东', '伊朗', 'opec', '能源', '海峡'] },
    'DX-Y.NYB': { desc: '追踪今日美元汇率、美联储与全球货币政策报道', keys: ['美元', '美联储', '央行', '汇率', '关税', '日银', '日圆', '利率', '加息', '升息'] },
    'BTC-USD': { desc: '追踪今日比特币、加密货币与密码学安全相关报道', keys: ['比特币', 'bitcoin', 'btc', '加密', 'crypto', '爆仓', '密码学', '量子'] },
    'CNY=X': { desc: '追踪今日人民币汇率、中美经贸与中国经济报道', keys: ['人民币', '中国经济', '外贸', '出口', '关税', '经贸', '供应链', '消费'] },
  };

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
      let plainBytes = new Uint8Array(plainBuf);
      const isGzip = vaultObj.enc === 'gzip' || (plainBytes.length >= 2 && plainBytes[0] === 0x1f && plainBytes[1] === 0x8b);
      if (isGzip) {
        if (typeof DecompressionStream !== 'function') {
          return { ok: false, reason: '当前浏览器版本不支持 gzip 流解压，请升级系统浏览器' };
        }
        const ds = new DecompressionStream('gzip');
        const decompressedStream = new Blob([plainBytes]).stream().pipeThrough(ds);
        plainBytes = new Uint8Array(await new Response(decompressedStream).arrayBuffer());
      }
      const parsed = JSON.parse(new TextDecoder().decode(plainBytes));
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

  const SUBTAB_CATS = new Set(['ai', 'military', 'politics', 'finance', 'gaming', 'entertainment', 'all']);

  const SIGNAL_EXPLAIN_MAP = {
    prediction: '来自链上预测市场（Polymarket）的实时资金盘口异动，反映交易者对事件概率的押注预期，不代表官方声明或最终事实。',
    osint: '来自公开开源情报（OSINT）一线频道，通常早于传统通讯社发出，可能存在信息滞后、夸大或误传，请等待权威媒体交叉核实。',
    rumor: '来自行业爆料人、科技/游戏社区或另类快讯源，属于尚未获官方确认的小道传闻或泄密信息，谨防假瓜或反转。',
    anomaly: '来自公开网络/地质监测系统的自动告警，属客观技术先兆信号，具体成因与影响尚待官方通报。',
    paper: '来自 Hugging Face Daily Papers 社区高赞前沿论文与开源预印本，代表学术与开源界最新探索，尚未经过同行评审或商业落地验证。',
  };

  function loadTypoSettings() {
    try {
      const obj = JSON.parse(localStorage.getItem(TYPO_KEY) || '{}');
      return {
        fontSize: FONT_SIZE_MAP[obj.fontSize] ? obj.fontSize : 'md',
        lineHeight: LINE_HEIGHT_MAP[obj.lineHeight] ? obj.lineHeight : 'normal',
      };
    } catch {
      return { fontSize: 'md', lineHeight: 'normal' };
    }
  }

  function applyTypography(typo) {
    const clean = {
      fontSize: FONT_SIZE_MAP[typo?.fontSize] ? typo.fontSize : 'md',
      lineHeight: LINE_HEIGHT_MAP[typo?.lineHeight] ? typo.lineHeight : 'normal',
    };
    document.documentElement.style.setProperty('--reader-font-size', FONT_SIZE_MAP[clean.fontSize].px);
    document.documentElement.style.setProperty('--reader-line-height', LINE_HEIGHT_MAP[clean.lineHeight]);
    try { localStorage.setItem(TYPO_KEY, JSON.stringify(clean)); } catch {}
    return clean;
  }

  function loadWatchlistConfig() {
    try {
      const obj = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '{}');
      const raw = typeof obj.raw === 'string' ? obj.raw : '';
      const keywords = raw
        .split(/[\s,，、;；]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)
        .slice(0, 20);
      return { raw, keywords, pin: obj.pin !== false };
    } catch {
      return { raw: '', keywords: [], pin: true };
    }
  }

  function saveWatchlistConfig(raw, pin) {
    const cleanRaw = String(raw || '').trim();
    const keywords = cleanRaw
      .split(/[\s,，、;；]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, 20);
    const cfg = { raw: cleanRaw, keywords, pin: Boolean(pin) };
    try { localStorage.setItem(WATCHLIST_KEY, JSON.stringify({ raw: cleanRaw, pin: cfg.pin })); } catch {}
    state.watchlist = cfg;
    renderWatchDrawerTags();
    return cfg;
  }

  function getWatchMatches(a) {
    const kws = state.watchlist?.keywords || [];
    if (!kws.length || !a) return [];
    const hay = `${a.title_zh || ''} ${a.title_en || ''} ${a.tldr || ''} ${a.fact_detail || ''} ${a.region_zh || ''} ${a.source || ''}`.toLowerCase();
    return kws.filter((kw) => hay.includes(kw.toLowerCase()));
  }

  function renderWatchDrawerTags() {
    const box = document.getElementById('drawer-watch-tags');
    if (!box) return;
    const kws = state.watchlist?.keywords || [];
    if (!kws.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = kws
      .slice(0, 8)
      .map((kw) => `<button type="button" class="watch-tag-chip" data-watch-kw="${escapeHtml(kw)}"># ${escapeHtml(kw)}</button>`)
      .join('');
    box.querySelectorAll('.watch-tag-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kw = btn.dataset.watchKw || '';
        const input = document.getElementById('search-input');
        state.searchQuery = kw;
        if (input) input.value = kw;
        document.getElementById('btn-clear-search')?.classList.toggle('hidden', !kw);
        state.visibleLimit = PAGE_SIZE;
        renderFeed();
      });
    });
  }

  const scrollPosMap = loadJsonMap(SCROLL_POS_KEY);
  let scrollSaveTimer = null;
  function saveArticleScrollPos(articleId, scrollTop, maxScroll) {
    if (!articleId) return;
    clearTimeout(scrollSaveTimer);
    scrollSaveTimer = setTimeout(() => {
      if (maxScroll > 100 && scrollTop / maxScroll > 0.94) {
        delete scrollPosMap[articleId];
      } else if (scrollTop > 40) {
        scrollPosMap[articleId] = { y: Math.round(scrollTop), t: Date.now() };
      } else {
        delete scrollPosMap[articleId];
      }
      const entries = Object.entries(scrollPosMap);
      if (entries.length > 100) {
        entries.sort((a, b) => (b[1]?.t || 0) - (a[1]?.t || 0));
        const trimmed = Object.fromEntries(entries.slice(0, 100));
        Object.keys(scrollPosMap).forEach((k) => { if (!trimmed[k]) delete scrollPosMap[k]; });
      }
      saveJsonMap(SCROLL_POS_KEY, scrollPosMap);
    }, 180);
  }

  function getArticleScrollPos(articleId) {
    return Number(scrollPosMap[articleId]?.y || 0);
  }

  const state = {
    briefing: null,
    archive: { retention_days: 14, articles: [] },
    privateFullTexts: {},
    vaultUnlocked: false,
    readIds: loadIdSet(READ_KEY),
    savedMap: loadJsonMap(SAVED_MAP_KEY),
    unbookmarkedMap: loadJsonMap(UNSAVED_HISTORY_KEY),
    typo: loadTypoSettings(),
    watchlist: loadWatchlistConfig(),
    unreadOnly: false,
    pendingFeedRefreshOnReaderClose: false,
    activeCat: 'featured',
    activeSubTab: 'official',
    activeOrigin: 'all',
    activeHistoryDate: 'all',
    activeMarketSymbol: null,
    searchQuery: '',
    toolsOpen: false,
    visibleLimit: PAGE_SIZE,
    filteredArticles: [],
    readerIndex: -1,
    desktopSelectedId: null,
    readerOpenedFromGlobe: false,
    globe: null,
    globeInitialized: false,
    issTimer: null,
    wave: null,
  };

  applyTypography(state.typo);

  function isDesktopSplit() {
    return window.innerWidth >= 960;
  }

  // 1. Detect iOS Home Screen standalone PWA + Theme & Market Color init
  const isStandalone =
    window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  if (isStandalone) {
    document.documentElement.classList.add('is-standalone');
  }

  const savedTheme = localStorage.getItem('wp_theme_v2') || 'dark';
  applyTheme(savedTheme);

  const savedMarketColor = localStorage.getItem(MARKET_COLOR_KEY) || 'cn';
  applyMarketColor(savedMarketColor);

  function applyMarketColor(mode) {
    const clean = mode === 'us' ? 'us' : 'cn';
    document.documentElement.setAttribute('data-market-color', clean);
    localStorage.setItem(MARKET_COLOR_KEY, clean);
  }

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
      .register('./sw.js?v=23', { updateViaCache: 'none' })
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
  renderDesktopDigest();
  renderMarkets(state.briefing);
  renderHistoryDatePills();
  renderWatchDrawerTags();
  updateTabCounts();
  updateUnreadHint();
  renderFeed();

  // Expose onsite term search hook for TermExplainer fallback
  window.__wpSearchTerm = (term) => {
    const clean = (term || '').trim();
    if (!clean) return;
    closeSheet(document.getElementById('reader-backdrop'));
    closeSheet(document.getElementById('glossary-backdrop'));
    state.activeMarketSymbol = null;
    state.activeCat = 'all';
    state.activeOrigin = 'all';
    state.searchQuery = clean;
    state.visibleLimit = PAGE_SIZE;
    const input = document.getElementById('search-input');
    if (input) input.value = clean;
    document.getElementById('btn-clear-search')?.classList.remove('hidden');
    syncNavSelectionUI();
    renderMarkets(state.briefing);
    renderFeed();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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

  function buildBriefingSpeechText(b) {
    const exec = b?.executive_summary || {};
    const parts = [`欢迎收听今日全球情报简报。${exec.headline || ''}`];
    if (Array.isArray(exec.threads) && exec.threads.length) {
      exec.threads.forEach((th, i) => {
        parts.push(`第${i + 1}条，${th.tag || '要闻'}：${th.text || ''}`);
      });
    } else if (exec.overview) {
      parts.push(exec.overview);
    }
    if (Array.isArray(exec.watchpoints) && exec.watchpoints.length) {
      parts.push(`未来观察焦点：${exec.watchpoints.join('；')}`);
    }
    return parts.join('。');
  }

  function renderExecSummary(b) {
    const exec = b.executive_summary || {};
    const dateEl = document.getElementById('exec-date');
    if (dateEl) dateEl.textContent = `今日核心脉络 · ${b.date_cst || ''}`;
    document.getElementById('exec-headline').textContent = exec.headline || '全球态势每日速览';
    const heroAudioBtn = document.getElementById('btn-hero-audio');
    if (heroAudioBtn) {
      heroAudioBtn.onclick = () => speechCtrl.toggle('briefing', buildBriefingSpeechText(state.briefing));
    }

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
      // Show only 1 concise thread above fold on mobile so real news cards appear immediately
      const headThreads = threads.slice(0, 1);
      const tailThreads = threads.slice(1);
      primaryEl.innerHTML = headThreads.map(renderThreadItem).join('');
      extraEl.innerHTML = tailThreads.map(renderThreadItem).join('');

      const onThreadClick = (e) => {
        if (e.target.closest('.term-chip')) return;
        const row = e.target.closest('.hero-thread-item[data-jump-id]');
        if (row && row.dataset.jumpId) openReaderById(row.dataset.jumpId);
      };
      primaryEl.onclick = onThreadClick;
      extraEl.onclick = onThreadClick;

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
        toggleBtn.onclick = () => {
          const expanded = toggleBtn.getAttribute('aria-expanded') === 'true';
          toggleBtn.setAttribute('aria-expanded', String(!expanded));
          moreWrap.classList.toggle('hidden', expanded);
          toggleLabel.textContent = expanded ? collapsedText : '收起脉络详情';
          setTimeout(() => state.wave?.resize(), 30);
        };
      }
    } else {
      primaryEl.classList.add('hidden');
      overviewEl.classList.remove('hidden');
      overviewEl.innerHTML = explainer.highlightText(exec.overview || '', null, 2);
      toggleBtn.classList.add('hidden');
    }
    setTimeout(() => state.wave?.resize(), 50);
  }

  function renderDesktopDigest() {
    const body = document.getElementById('desktop-reader-body');
    const topbar = document.getElementById('desktop-reader-topbar');
    const footer = document.getElementById('desktop-reader-footer');
    const prog = document.getElementById('desktop-progress-fill');
    if (!body || !state.briefing) return;

    state.desktopSelectedId = null;
    topbar?.classList.add('hidden');
    footer?.classList.add('hidden');
    if (prog) prog.style.width = '0%';
    document.querySelectorAll('#news-feed .intel-card.is-selected').forEach((el) => el.classList.remove('is-selected'));

    const b = state.briefing;
    const exec = b.executive_summary || {};
    const threads = Array.isArray(exec.threads) ? exec.threads : [];
    const watchpoints = Array.isArray(exec.watchpoints) ? exec.watchpoints : [];

    body.innerHTML = `
      <div class="desktop-digest-cover">
        <div class="hero-top-row">
          <span class="hero-kicker">今日核心脉络 · ${escapeHtml(b.date_cst || '')}</span>
          <span class="hero-stat-pill">${escapeHtml(String(b.source_count || 40))} 信源 · ${escapeHtml(b.updated_at_cst || '')}</span>
        </div>
        <h2 class="desktop-digest-headline">${escapeHtml(exec.headline || '全球态势每日速览')}</h2>
        ${exec.overview ? `<p class="desktop-digest-overview">${explainer.highlightText(exec.overview, null, 2)}</p>` : ''}
        <div class="desktop-digest-actions">
          <button class="btn-primary-sm" id="btn-desktop-open-globe">打开 3D 全球态势图</button>
          <button class="btn-outline-link" id="btn-desktop-audio" type="button">🔊 听今日简报</button>
          <button class="btn-outline-link" id="btn-desktop-read-first" type="button">深读头条 →</button>
        </div>
      </div>

      ${threads.length ? `
        <div class="desktop-digest-section">
          <div class="reader-sec-label">今日 4 条核心主线（轻点直达深读）</div>
          <div class="hero-threads">
            ${threads.map(renderThreadItem).join('')}
          </div>
        </div>
      ` : ''}

      ${watchpoints.length ? `
        <div class="desktop-digest-section">
          <div class="reader-sec-label">未来 1~3 天观察焦点</div>
          <ul class="hero-watchpoints">
            ${watchpoints.map((w) => `<li>${explainer.highlightText(w, null, 2)}</li>`).join('')}
          </ul>
        </div>
      ` : ''}

      <div class="desktop-digest-hint">点击左侧任意报道，即可在此右侧栏流畅阅读；带点状底线的专业词均可轻点秒懂。</div>
    `;
    body.scrollTop = 0;

    body.querySelectorAll('.hero-thread-item[data-jump-id]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.term-chip')) return;
        openReaderById(row.dataset.jumpId);
      });
    });
    document.getElementById('btn-desktop-open-globe')?.addEventListener('click', () => {
      document.getElementById('btn-open-globe')?.click();
    });
    document.getElementById('btn-desktop-audio')?.addEventListener('click', () => {
      speechCtrl.toggle('briefing', buildBriefingSpeechText(state.briefing));
    });
    document.getElementById('btn-desktop-read-first')?.addEventListener('click', () => {
      if (state.filteredArticles.length > 0) openReaderByIndex(0);
    });
    speechCtrl.syncButtons();
  }

  function renderSparklineSvg(points, isUp) {
    if (!Array.isArray(points) || points.length < 2) return '';
    const min = Math.min(...points);
    const max = Math.max(...points);
    const span = max - min || 1;
    const coords = points
      .map((v, i) => {
        const x = (i / (points.length - 1)) * 30 + 1;
        const y = 12 - ((v - min) / span) * 10 + 1;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const stroke = isUp ? 'var(--up)' : 'var(--down)';
    return `<svg class="m-spark" viewBox="0 0 32 14" aria-hidden="true"><polyline fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" points="${coords}"/></svg>`;
  }

  function renderMarkets(b) {
    const strip = document.getElementById('market-strip');
    const linkedBar = document.getElementById('market-linked-bar');
    const quotes = b.markets || [];
    if (!quotes.length) {
      strip.parentElement.classList.add('hidden');
      return;
    }
    strip.innerHTML = quotes
      .map((m) => {
        const up = Number(m.change_pct) >= 0;
        const sign = up ? '+' : '';
        const isActive = state.activeMarketSymbol === m.symbol;
        const spark = renderSparklineSvg(m.sparkline, up);
        return `
          <button type="button" class="market-chip ${isActive ? 'active' : ''}" data-symbol="${escapeHtml(m.symbol)}" title="点击筛选「${escapeHtml(m.name)}」相关新闻">
            <span class="m-name">${escapeHtml(m.name)}</span>
            <span class="m-price">${escapeHtml(m.price)}</span>
            <span class="m-chg ${up ? 'up' : 'down'}">${sign}${Number(m.change_pct).toFixed(2)}%</span>
            ${spark}
          </button>
        `;
      })
      .join('');

    strip.querySelectorAll('.market-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sym = btn.dataset.symbol;
        state.activeMarketSymbol = state.activeMarketSymbol === sym ? null : sym;
        state.visibleLimit = PAGE_SIZE;
        renderMarkets(state.briefing);
        renderFeed();
      });
    });

    if (state.activeMarketSymbol && linkedBar) {
      const qObj = quotes.find((x) => x.symbol === state.activeMarketSymbol);
      const meta = MARKET_LINK_META[state.activeMarketSymbol] || { desc: '相关财经与市场报道' };
      const up = Number(qObj?.change_pct || 0) >= 0;
      const sign = up ? '+' : '';
      document.getElementById('market-linked-title').textContent = qObj
        ? `行情联动 · ${qObj.name} ${qObj.price}（${sign}${Number(qObj.change_pct).toFixed(2)}%）`
        : '行情联动筛选';
      document.getElementById('market-linked-sub').textContent = meta.desc;
      linkedBar.classList.remove('hidden');
    } else {
      linkedBar?.classList.add('hidden');
    }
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

  function syncNavSelectionUI() {
    const isLib = state.activeCat === 'history' || state.activeCat === 'saved';
    document.querySelectorAll('#category-tabs .cat-tab').forEach((btn) => {
      btn.classList.toggle('active', !isLib && btn.dataset.cat === state.activeCat);
    });
    document.querySelectorAll('.library-pills .lib-pill').forEach((btn) => {
      btn.classList.toggle('active', isLib && btn.dataset.cat === state.activeCat);
    });
    document.querySelectorAll('#origin-filter-row .origin-pill').forEach((p) => {
      p.classList.toggle('active', p.dataset.origin === state.activeOrigin);
    });
  }

  function updateTabCounts() {
    const list = state.briefing?.articles || [];
    const historyList = getHistoryArticles();
    const savedCount = Object.keys(state.savedMap).length;
    const counts = {
      featured: list.filter((a) => a.featured).length || Math.min(15, list.length),
      ai: list.filter((a) => a.category === 'ai').length,
      military: list.filter((a) => a.category === 'military').length,
      politics: list.filter((a) => a.category === 'politics').length,
      finance: list.filter((a) => a.category === 'finance').length,
      gaming: list.filter((a) => a.category === 'gaming').length,
      entertainment: list.filter((a) => a.category === 'entertainment').length,
      all: list.length,
    };
    const names = {
      featured: '推荐',
      ai: 'AI',
      military: '军事',
      politics: '政治',
      finance: '金融',
      gaming: '游戏',
      entertainment: '科娱',
      all: '全部',
    };
    document.querySelectorAll('#category-tabs .cat-tab').forEach((btn) => {
      const cat = btn.dataset.cat;
      const cnt = counts[cat] ?? 0;
      btn.textContent = `${names[cat]} ${cnt}`;
    });
    const histBtn = document.getElementById('lib-tab-history');
    if (histBtn) histBtn.textContent = historyList.length ? `历史 ${historyList.length}` : '历史';
    const saveBtn = document.getElementById('lib-tab-saved');
    if (saveBtn) saveBtn.textContent = savedCount ? `收藏 ${savedCount}` : '收藏';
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

    const show = !state.activeMarketSymbol && SUBTAB_CATS.has(state.activeCat);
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
    // Market-chip linked filter searches active + recent archive for relevant financial/macro coverage
    if (state.activeMarketSymbol) {
      const meta = MARKET_LINK_META[state.activeMarketSymbol];
      const keys = (meta?.keys || []).map((k) => k.toLowerCase());
      const pool = [...(state.briefing?.articles || []), ...(state.archive?.articles || [])];
      const seen = new Set();
      const matched = [];
      for (const a of pool) {
        if (!a.id || seen.has(a.id)) continue;
        seen.add(a.id);
        const hay = `${a.title_zh || ''} ${a.title_en || ''} ${a.tldr || ''} ${a.fact_detail || ''} ${a.context_impact || ''}`.toLowerCase();
        if (keys.some((k) => hay.includes(k))) {
          matched.push(a);
        }
      }
      return matched;
    }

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

      if (state.unreadOnly && state.readIds.has(a.id)) {
        return false;
      }

      if (!q) return true;
      const hay = `${a.title_zh || ''} ${a.title_en || ''} ${a.tldr || ''} ${a.fact_detail || ''} ${a.region_zh || ''} ${a.source || ''} ${a.origin_tag || ''} ${a.signal_label || ''}`.toLowerCase();
      return hay.includes(q);
    });

    const ordered = state.activeCat === 'featured' ? interleaveFeatured(filtered) : filtered;
    if (state.watchlist?.pin && state.watchlist.keywords?.length && !isHistory) {
      const watched = [];
      const rest = [];
      for (const a of ordered) {
        if (getWatchMatches(a).length) watched.push(a);
        else rest.push(a);
      }
      return [...watched, ...rest];
    }
    return ordered;
  }

  function renderCardHtml(a, idx) {
    const catLabel = CAT_LABELS[a.category] || '综合';
    const title = a.title_zh || a.title_en;
    const tldr = a.tldr || (a.fact_detail || a.summary_en || '').slice(0, 72);
    const isRead = state.readIds.has(a.id);
    const isSaved = isArticleSaved(a.id);
    const isUnverified = Boolean(a.is_unverified);
    const isLead = idx === 0 && state.activeCat === 'featured' && !state.searchQuery && !state.activeMarketSymbol && state.activeOrigin === 'all';
    const isSelected = Boolean(state.desktopSelectedId && state.desktopSelectedId === a.id);
    const origTag = a.origin_tag || '';
    const origCls = origTag === '国内' ? 'origin-badge-cn' : origTag === '台湾' ? 'origin-badge-tw' : '';
    const origBadge = origTag && origTag !== '国际'
      ? `<span class="origin-badge ${origCls}">${escapeHtml(origTag)}</span>`
      : '';
    const also = Array.isArray(a.also_reported) ? a.also_reported : [];
    const watchMatches = getWatchMatches(a);
    const isWatched = watchMatches.length > 0;
    const daysTotal = state.archive?.retention_days || 14;
    const leftParts = [];
    if (isWatched) {
      leftParts.push(`<span class="watch-match-badge">关注 · ${escapeHtml(watchMatches.slice(0, 2).join(' / '))}</span>`);
    }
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
      <article class="intel-card ${isRead ? 'is-read' : ''} ${isUnverified ? 'is-unverified' : ''} ${isLead ? 'is-lead-card' : ''} ${isSelected ? 'is-selected' : ''} ${isWatched ? 'is-watched' : ''}" data-article-id="${escapeHtml(a.id)}" data-idx="${idx}">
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
    const hasSearch = state.searchQuery.trim() !== '';
    document.getElementById('nav-tool-dot')?.classList.toggle('hidden', !hasSearch);
    const bar = document.getElementById('active-filter-bar');
    const txt = document.getElementById('active-filter-text');
    if (!bar || !txt) return;
    if (hasSearch && !state.toolsOpen) {
      txt.textContent = `关键词：「${state.searchQuery.trim()}」`;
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
      feed.innerHTML = state.unreadOnly
        ? `<div class="empty-state">当前分类已全部读完！<br/>轻点右上角「未读」按钮即可查看全部报道。</div>`
        : isSaved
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

  function openReaderByIndex(idx, { fromGlobe = false, swipeDir = null } = {}) {
    const list = state.filteredArticles;
    if (idx < 0 || idx >= list.length) return;
    speechCtrl.stop();
    state.readerIndex = idx;
    state.readerOpenedFromGlobe = Boolean(fromGlobe);
    const a = list[idx];
    markAsRead(a.id);

    const desktopMode = isDesktopSplit();
    const backdrop = document.getElementById('reader-backdrop');
    const body = desktopMode ? document.getElementById('desktop-reader-body') : document.getElementById('reader-body');
    const metaPill = desktopMode ? document.getElementById('desktop-reader-meta') : document.getElementById('reader-meta-pill');
    const srcBtn = desktopMode ? document.getElementById('btn-desktop-source') : document.getElementById('btn-reader-source');
    const saveBtn = desktopMode ? document.getElementById('btn-desktop-save') : document.getElementById('btn-reader-save');
    const prevBtn = desktopMode ? document.getElementById('btn-desktop-prev') : document.getElementById('btn-reader-prev');
    const nextBtn = desktopMode ? document.getElementById('btn-desktop-next') : document.getElementById('btn-reader-next');

    const catLabel = CAT_LABELS[a.category] || '综合';
    if (metaPill) {
      metaPill.innerHTML = `<span class="cat-dot cat-dot-${escapeHtml(a.category)}"></span><span>${catLabel} · ${escapeHtml(a.region_zh || '全球')}</span>`;
    }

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

    function renderEditorialBody(cleanedLines, article) {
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

    const rawPrivateFull = (state.vaultUnlocked && state.privateFullTexts[a.id]) || a.full_text_zh || '';
    const cleanedPrivateLines = sanitizeArticleLines(rawPrivateFull);
    const cleanedPrivateText = cleanedPrivateLines.join('\n\n').trim();
    const isFullArticle = Boolean(cleanedPrivateText.length >= 220);
    const bodyLines = cleanedPrivateText.length >= 60
      ? cleanedPrivateLines
      : sanitizeArticleLines((a.fact_detail || a.summary_en || '').trim());
    const rawFullBody = bodyLines.join('\n\n').trim();
    const bodyCharCount = rawFullBody.replace(/\s+/g, '').length;
    const estReadMin = Math.max(1, Math.round(bodyCharCount / 460));
    const bodyHtml = renderEditorialBody(bodyLines, a);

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
    body.dataset.speechText = `${a.title_zh || a.title_en}。${rawFullBody}${a.context_impact ? '。背景与影响：' + a.context_impact : ''}${a.outlook_prediction ? '。后续关注：' + a.outlook_prediction : ''}`;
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
      ${!desktopMode ? '<div class="reader-swipe-hint">左右滑动可切换上一篇 / 下一篇</div>' : ''}
    `;

    if (swipeDir && !desktopMode) {
      body.classList.remove('swipe-anim-left', 'swipe-anim-right');
      void body.offsetWidth;
      body.classList.add(swipeDir === 'left' ? 'swipe-anim-left' : 'swipe-anim-right');
    }

    const savedY = getArticleScrollPos(a.id);
    body.scrollTop = savedY;
    requestAnimationFrame(() => {
      const max = Math.max(1, body.scrollHeight - body.clientHeight);
      const pct = Math.min(100, Math.max(0, (body.scrollTop / max) * 100));
      const progFill = document.getElementById(desktopMode ? 'desktop-progress-fill' : 'reader-progress-fill');
      if (progFill) progFill.style.width = `${pct.toFixed(1)}%`;
    });

    if (srcBtn) srcBtn.href = a.url || '#';
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx >= list.length - 1;

    if (desktopMode) {
      state.desktopSelectedId = a.id;
      document.getElementById('desktop-reader-topbar')?.classList.remove('hidden');
      document.getElementById('desktop-reader-footer')?.classList.remove('hidden');
      document.querySelectorAll('#news-feed .intel-card').forEach((card) => {
        card.classList.toggle('is-selected', card.dataset.articleId === a.id);
      });
    } else {
      const closeBtn = document.getElementById('btn-close-reader');
      if (closeBtn) closeBtn.textContent = fromGlobe ? '← 返回地图' : '← 返回列表';
      backdrop.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      state.wave?.setPaused(true);
    }
  }

  function openReaderById(articleId, opts = {}) {
    let idx = state.filteredArticles.findIndex((a) => a.id === articleId);
    if (idx === -1) {
      const targetArt = (state.briefing?.articles || []).find((a) => a.id === articleId);
      state.activeMarketSymbol = null;
      state.activeCat = 'all';
      state.activeSubTab = targetArt?.is_unverified ? 'rumor' : 'official';
      state.activeOrigin = 'all';
      state.searchQuery = '';
      document.getElementById('search-input').value = '';
      syncNavSelectionUI();
      renderMarkets(state.briefing);
      renderFeed();
      idx = state.filteredArticles.findIndex((a) => a.id === articleId);
    }
    if (idx !== -1) openReaderByIndex(idx, opts);
  }

  function closeSheet(backdropEl) {
    if (!backdropEl) return;
    backdropEl.classList.add('hidden');
    if (backdropEl.id === 'globe-backdrop') {
      state.globe?.setPaused(true);
      if (state.issTimer) {
        clearInterval(state.issTimer);
        state.issTimer = null;
      }
    }
    if (backdropEl.id === 'reader-backdrop') {
      speechCtrl.stop();
    }
    const anyOpen = document.querySelector('.sheet-backdrop:not(.hidden)');
    if (!anyOpen) {
      document.body.style.overflow = '';
      state.wave?.setPaused(false);
    }
    if (backdropEl.id === 'reader-backdrop' && state.pendingFeedRefreshOnReaderClose) {
      state.pendingFeedRefreshOnReaderClose = false;
      if (state.activeCat === 'saved' || state.activeCat === 'history' || state.unreadOnly) {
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
    document.getElementById('btn-close-reader').addEventListener('click', () => {
      const returnGlobe = state.readerOpenedFromGlobe;
      state.readerOpenedFromGlobe = false;
      closeSheet(backdrop);
      if (returnGlobe) {
        document.getElementById('btn-open-globe')?.click();
      }
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        state.readerOpenedFromGlobe = false;
        closeSheet(backdrop);
      }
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

    const cycleFontSize = () => {
      const curIdx = FONT_SIZE_ORDER.indexOf(state.typo.fontSize);
      const nextSize = FONT_SIZE_ORDER[(curIdx + 1) % FONT_SIZE_ORDER.length];
      state.typo = applyTypography({ ...state.typo, fontSize: nextSize });
      showToast(`正文字号：${FONT_SIZE_MAP[nextSize].label}（${FONT_SIZE_MAP[nextSize].px}）`, 1600);
    };

    const toggleArticleSpeech = (bodyEl) => {
      if (!bodyEl) return;
      const aid = bodyEl.dataset.articleId;
      const text = bodyEl.dataset.speechText || '';
      if (!aid || !text) return;
      speechCtrl.toggle(`art:${aid}`, text);
    };

    document.getElementById('btn-reader-font')?.addEventListener('click', cycleFontSize);
    document.getElementById('btn-desktop-font')?.addEventListener('click', cycleFontSize);
    document.getElementById('btn-reader-tts')?.addEventListener('click', () =>
      toggleArticleSpeech(document.getElementById('reader-body'))
    );
    document.getElementById('btn-desktop-tts')?.addEventListener('click', () =>
      toggleArticleSpeech(document.getElementById('desktop-reader-body'))
    );

    // Desktop right-pane controls
    document.getElementById('btn-desktop-back-digest')?.addEventListener('click', () => {
      speechCtrl.stop();
      renderDesktopDigest();
    });
    document.getElementById('btn-desktop-save')?.addEventListener('click', (e) => {
      const aid = e.currentTarget.dataset.articleId;
      const nowSaved = toggleSaved(aid);
      e.currentTarget.classList.toggle('saved', nowSaved);
      e.currentTarget.textContent = nowSaved ? '★' : '☆';
    });
    document.getElementById('btn-desktop-prev')?.addEventListener('click', () => {
      if (state.readerIndex > 0) openReaderByIndex(state.readerIndex - 1);
    });
    document.getElementById('btn-desktop-next')?.addEventListener('click', () => {
      if (state.readerIndex < state.filteredArticles.length - 1) openReaderByIndex(state.readerIndex + 1);
    });

    const wireScrollProgress = (scrollEl, fillEl) => {
      scrollEl?.addEventListener(
        'scroll',
        () => {
          const max = Math.max(1, scrollEl.scrollHeight - scrollEl.clientHeight);
          const pct = Math.min(100, Math.max(0, (scrollEl.scrollTop / max) * 100));
          if (fillEl) fillEl.style.width = `${pct.toFixed(1)}%`;
          if (scrollEl.dataset.articleId) {
            saveArticleScrollPos(scrollEl.dataset.articleId, scrollEl.scrollTop, max);
          }
        },
        { passive: true }
      );
    };
    const mobileReaderBody = document.getElementById('reader-body');
    wireScrollProgress(mobileReaderBody, document.getElementById('reader-progress-fill'));
    wireScrollProgress(document.getElementById('desktop-reader-body'), document.getElementById('desktop-progress-fill'));

    // Mobile horizontal swipe left/right to navigate prev/next article (never interferes with text selection)
    if (mobileReaderBody) {
      let swStartX = 0;
      let swStartY = 0;
      let swStartT = 0;
      mobileReaderBody.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches.length !== 1) return;
          swStartX = e.touches[0].clientX;
          swStartY = e.touches[0].clientY;
          swStartT = Date.now();
        },
        { passive: true }
      );
      mobileReaderBody.addEventListener(
        'touchend',
        (e) => {
          if (!e.changedTouches || !e.changedTouches.length) return;
          const sel = window.getSelection && window.getSelection();
          if (sel && !sel.isCollapsed) return;
          const dt = Date.now() - swStartT;
          if (dt > 520) return;
          const dx = e.changedTouches[0].clientX - swStartX;
          const dy = e.changedTouches[0].clientY - swStartY;
          if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
          if (dx < 0) {
            if (state.readerIndex < state.filteredArticles.length - 1) {
              openReaderByIndex(state.readerIndex + 1, { swipeDir: 'left' });
            } else {
              showToast('已是当前列表最后一篇', 1400);
            }
          } else {
            if (state.readerIndex > 0) {
              openReaderByIndex(state.readerIndex - 1, { swipeDir: 'right' });
            } else {
              showToast('已是当前列表第一篇', 1400);
            }
          }
        },
        { passive: true }
      );
    }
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

    const unreadBtn = document.getElementById('btn-unread-only');
    unreadBtn?.addEventListener('click', () => {
      state.unreadOnly = !state.unreadOnly;
      unreadBtn.classList.toggle('active', state.unreadOnly);
      unreadBtn.setAttribute('aria-pressed', String(state.unreadOnly));
      state.visibleLimit = PAGE_SIZE;
      renderFeed();
    });

    document.getElementById('btn-mark-all-read')?.addEventListener('click', () => {
      const targets = state.filteredArticles || [];
      let added = 0;
      for (const a of targets) {
        if (a.id && !state.readIds.has(a.id)) {
          state.readIds.add(a.id);
          added++;
        }
      }
      if (added > 0) {
        saveIdSet(READ_KEY, state.readIds);
        updateUnreadHint();
        renderFeed();
        showToast(`已将当前 ${added} 篇未读标记为已读`, 2000);
      } else {
        showToast('当前列表已全部为已读状态', 1800);
      }
    });

    document.getElementById('btn-open-watchlist-cfg')?.addEventListener('click', () => {
      document.getElementById('btn-open-settings')?.click();
      setTimeout(() => document.getElementById('cfg-watchlist')?.focus(), 180);
    });

    const selectChannel = (cat) => {
      state.activeMarketSymbol = null;
      state.activeCat = cat;
      state.activeSubTab = 'official';
      state.visibleLimit = PAGE_SIZE;
      syncNavSelectionUI();
      renderMarkets(state.briefing);
      renderFeed();
    };

    document.querySelectorAll('#category-tabs .cat-tab').forEach((btn) => {
      btn.addEventListener('click', () => selectChannel(btn.dataset.cat));
    });
    document.querySelectorAll('.library-pills .lib-pill').forEach((btn) => {
      btn.addEventListener('click', () => selectChannel(btn.dataset.cat));
    });

    document.getElementById('btn-clear-market-filter')?.addEventListener('click', () => {
      state.activeMarketSymbol = null;
      state.visibleLimit = PAGE_SIZE;
      renderMarkets(state.briefing);
      renderFeed();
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
        state.activeMarketSymbol = null;
        state.activeOrigin = pill.dataset.origin;
        state.visibleLimit = PAGE_SIZE;
        syncNavSelectionUI();
        renderMarkets(state.briefing);
        renderFeed();
      });
    });

    searchInput?.addEventListener('input', (e) => {
      state.activeMarketSymbol = null;
      state.searchQuery = e.target.value;
      clearSearchBtn?.classList.toggle('hidden', !state.searchQuery);
      state.visibleLimit = PAGE_SIZE;
      renderMarkets(state.briefing);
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
      state.activeMarketSymbol = null;
      state.activeOrigin = 'all';
      state.searchQuery = '';
      if (searchInput) searchInput.value = '';
      clearSearchBtn?.classList.add('hidden');
      syncNavSelectionUI();
      state.visibleLimit = PAGE_SIZE;
      renderMarkets(state.briefing);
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
      ai: { label: '● AI 前沿情报', color: 'var(--cat-ai)' },
      military: { label: '● 军事情报', color: 'var(--cat-military)' },
      politics: { label: '● 政治情报', color: 'var(--cat-politics)' },
      finance: { label: '● 金融情报', color: 'var(--cat-finance)' },
      gaming: { label: '● 游戏情报', color: 'var(--cat-gaming)' },
      entertainment: { label: '● 科娱情报', color: 'var(--cat-entertainment)' },
      earthquakes: { label: '◎ 地震监测', color: '#d87488' },
      storms: { label: '◌ 台风 / 强风暴', color: '#67a7be' },
      wildfires: { label: '▲ 近期野火', color: '#d88a52' },
      floods: { label: '▼ 洪水预警', color: '#6a9fd6' },
      volcanoes: { label: '◆ 火山活动', color: '#cf6358' },
      iss: { label: '✦ 国际空间站', color: 'var(--term-color)' },
    };

    async function ensureGlobe() {
      if (state.globeInitialized) {
        state.globe?.setPaused(false);
        if (!state.issTimer) {
          fetchISS();
          state.issTimer = setInterval(fetchISS, 12000);
        }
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
          const tagMeta = PIN_TAG_META[pin.layer === 'news' ? pin.category : pin.layer] || { label: '全球事件', color: 'var(--text-secondary)' };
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
              <div class="globe-pin-actions">
                <button class="globe-pin-btn" id="btn-globe-read-art">打开中文解读</button>
              </div>
            `;
            document.getElementById('btn-globe-read-art')?.addEventListener('click', () => {
              closeSheet(backdrop);
              openReaderById(pin.articleId, { fromGlobe: !isDesktopSplit() });
            });
          } else {
            const linkBtn = pin.url
              ? `<a class="globe-pin-btn" href="${escapeHtml(pin.url)}" target="_blank" rel="noopener noreferrer">查看官方监测详情 ↗</a>`
              : '';
            popup.innerHTML = `
              <div class="globe-pin-tag-row">
                <span class="globe-pin-tag" style="color:${tagMeta.color}">${escapeHtml(tagMeta.label)}</span>
                <span class="globe-pin-sub">${escapeHtml(subRight)}</span>
              </div>
              <div class="globe-pin-title">${escapeHtml(pin.title)}</div>
              ${linkBtn ? `<div class="globe-pin-actions">${linkBtn}</div>` : ''}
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
        title: q.title_zh || q.title,
        url: q.url || '',
      }));
      const stormPins = (snap.storms || []).map((s) => ({
        layer: 'storms',
        date: s.date,
        source: s.source || 'GDACS',
        lat: s.lat,
        lon: s.lon,
        title: s.title_zh || s.title,
        url: s.url || '',
      }));
      const firePins = (snap.wildfires || []).map((w) => ({
        layer: 'wildfires',
        date: w.date,
        source: w.source || 'NASA EONET',
        lat: w.lat,
        lon: w.lon,
        title: w.title_zh || w.title,
        url: w.url || '',
      }));
      const floodPins = (snap.floods || []).map((fl) => ({
        layer: 'floods',
        date: fl.date,
        source: fl.source || 'GDACS',
        lat: fl.lat,
        lon: fl.lon,
        title: fl.title_zh || fl.title,
        url: fl.url || '',
      }));
      const volcPins = (snap.volcanoes || []).map((v) => ({
        layer: 'volcanoes',
        date: v.date,
        source: v.source || 'GDACS',
        lat: v.lat,
        lon: v.lon,
        title: v.title_zh || v.title,
        url: v.url || '',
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
      state.wave?.setPaused(true);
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
      state.wave?.setPaused(true);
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

    const selMarketColor = document.getElementById('cfg-market-color');
    const selFontSize = document.getElementById('cfg-font-size');
    const selLineHeight = document.getElementById('cfg-line-height');
    const inpWatchlist = document.getElementById('cfg-watchlist');
    const chkWatchPin = document.getElementById('cfg-watchlist-pin');

    document.getElementById('btn-open-settings').addEventListener('click', () => {
      const cfg = explainer.getSettings();
      if (selMarketColor) selMarketColor.value = localStorage.getItem(MARKET_COLOR_KEY) || 'cn';
      if (selFontSize) selFontSize.value = state.typo.fontSize;
      if (selLineHeight) selLineHeight.value = state.typo.lineHeight;
      if (inpWatchlist) inpWatchlist.value = state.watchlist.raw || '';
      if (chkWatchPin) chkWatchPin.checked = state.watchlist.pin !== false;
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
      state.wave?.setPaused(true);
    });

    selProvider.addEventListener('change', syncFields);
    selMarketColor?.addEventListener('change', () => {
      applyMarketColor(selMarketColor.value);
      renderMarkets(state.briefing);
    });
    selFontSize?.addEventListener('change', () => {
      state.typo = applyTypography({ ...state.typo, fontSize: selFontSize.value });
    });
    selLineHeight?.addEventListener('change', () => {
      state.typo = applyTypography({ ...state.typo, lineHeight: selLineHeight.value });
    });

    document.getElementById('btn-save-settings').addEventListener('click', async () => {
      if (selMarketColor) {
        applyMarketColor(selMarketColor.value);
        renderMarkets(state.briefing);
      }
      if (selFontSize || selLineHeight) {
        state.typo = applyTypography({
          fontSize: selFontSize?.value || state.typo.fontSize,
          lineHeight: selLineHeight?.value || state.typo.lineHeight,
        });
      }
      if (inpWatchlist) {
        saveWatchlistConfig(inpWatchlist.value, chkWatchPin ? chkWatchPin.checked : true);
        renderFeed();
      }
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
        msg.textContent = '阅读偏好已保存到本机浏览器';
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
    let isRefreshing = false;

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
        if (!state.desktopSelectedId) renderDesktopDigest();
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