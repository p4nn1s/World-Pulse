# WORLD PULSE · 全球、两岸与游戏中文情报阅读器

开源、免费、零后端服务器的全球与两岸新闻及前哨情报阅读器（PWA）。  
兼顾 **移动端日常速刷（支持 iPhone / Android 添加至主屏幕全屏使用）** 与 **桌面宽屏双栏编辑室阅读**；后台通过 **GitHub Actions 全自动定时抓取、深度去噪清洗、简体精编与归档**，无需任何付费服务器。

- **在线体验（打开即用，无需注册）**：<https://p4nn1s.github.io/World-Pulse/>
- **隐私与多用户隔离**：您的已读状态、收藏快照、主题与行情配色偏好以及个人设置**均保存在您的本地设备（`localStorage`）**，不上传任何服务器，多位读者同时访问完全互不干扰。

---

## 读者使用指南（打开网页即可畅读）

### 1. 添加至手机主屏幕（推荐，体验接近原生 App）
- **iPhone（Safari）**：打开网址 → 点击底部「分享」图标 → 选择 **「添加到主屏幕」** → 点击「添加」。
- **Android（Chrome / Edge）**：打开网址 → 点击右上角菜单 `⋮` → 选择 **「添加到主屏幕 / 安装应用」**。
- **手动同步最新简报**：您可随时点击页面右上角「刷新」图标，或在移动端页面顶部**下拉刷新**，立即同步云端最新一期简报。

### 2. 核心阅读与交互体验
- **桌面双栏编辑室 × 移动端准原生单列**
  - **桌面与平板宽屏（`≥ 960px`）**：自动展开为双栏阅读布局——左侧速刷简报流，右侧常驻深读面板（未选文章时展示「今日核心脉络导读」与未来 1~3 天观察焦点，点击左侧任意条目即可在右侧顺畅深读与切换上下篇）。
  - **手机竖屏与手势**：精简首屏导读高度，支持自然下拉刷新、抽屉下拉关闭、阅读器内**左右滑动切换上下篇**、**正文字号与行距调节**、**单篇阅读进度自动记忆**以及 **「听简报 / 朗读正文」** 语音播报。
  - **高效筛选与关注词**：支持「仅看未读」一键切换、「当前列表全标已读」、以及个人**关注关键词（Watchlist）**自动置顶并标亮命中报道。
  - **报刊级视觉与双主题统一**：大标题、头条卡片与人物引语采用衬线字体层次，搭配 **暗夜暖炭** 与 **日间暖纸** 双主题（含 3D 地球仪画布同步切换配色，离屏或关闭抽屉自动暂停动画省电）。
- **可交互全球行情条（5 日迷你走势 + 联动筛新闻）**
  - 顶部实时呈现标普 500、纳斯达克、现货黄金、WTI 原油、美元指数、比特币、美元/人民币及 **5 日迷你折线图**。
  - **点击任意行情胶囊**，即可一键筛选站内与该资产高度相关的今日及近期报道；默认遵循中文读者习惯的 **红涨绿跌**，您也可在「设置」中随时切换为美股「绿涨红跌」。
- **清晰频道架构 × 常驻两岸与海外视角**
  - 频道栏纯净聚焦 **推荐 / AI / 军事 / 政治 / 金融 / 游戏 / 科娱 / 全部**；下方常驻 **全区域 / 国内 / 台湾 / 华语 / 海外** 地区视角筛选，右侧独立设有 **历史 / 收藏** 快捷入口。
  - 各领域提供 **`权威报道` | `● 传闻风声`** 二级切换——权威通讯社报道与未证实前哨风声（赔率异动、OSINT 开源情报、社区爆料）严格隔离，所有未证实条目均带有琥珀色虚线边框与顶部警示说明。
- **合规公开摘要 × 可选私人加密全文（双视角架构）**
  - **公开访问默认合规**：列表呈现精炼速览，点进阅读器呈现高密度「事实概要」「背景与影响」「后续观察与推演」「同题多源」及「权威原文」直达链接，**公开 JSON 不存储第三方媒体完整全文**，充分尊重原媒体版权。
  - **自建所有者可选完整长文**：若您自行 Fork 部署并在 GitHub Secrets 中配置 `READER_PASSPHRASE` 私人阅读口令，云端会将经深度去噪（自动剔除媒体推荐列表、下载 App 引导、赞助与版权脚标）后的完整直译长文以 **PBKDF2-SHA256 + AES-256-GCM** 加密保存；您在个人设备「设置 → 高级与站点所有者选项」中填入同一口令后，浏览器即在本地解密呈现杂志级完整长文。
- **245+ 离线大白话词库 × 轻点/划词秒懂**
  - 正文中的专业术语以柔和暖琥珀色与极细点状底线标出，轻点即可 0 延迟查看「一句话大白话 + 生活化比喻 + 现实影响」。
  - 长按选中词库外的任意词汇，可一键**站内检索相关报道**或直达维基百科 / 百度百科；若您希望启用联网 AI 实时讲解，可在「设置 → 高级选项」中选填个人免费接口（仅保存于您的本机浏览器）。
- **永久收藏 + 14 天防误删找回 + 14 天历史归档**
  - 近 48 小时最新内容展示于活跃简报，2～14 天前的历史简报自动沉淀至 **「历史」** 按日回溯。
  - 点击 `☆` 收藏后，完整文章快照将永久保存在您的本机；即使误点取消收藏，也会进入「历史」并享有 14 天防误删找回期。
- **双主题 3D 全球实时态势地球仪**
  - 点击顶栏 **「态势」** 按钮即可开启 60fps 交互地球仪，支持**双指捏合 / 鼠标滚轮 / 按钮缩放（最高 `3.2×`）**及同坐标防重叠微散开。
  - 情报圆点按 5 大领域着色并经过地标二次精准校准；默认清爽开启 **情报、地震、台风/风暴** 三层，**近 10 天野火、洪水、火山** 可按需点亮，轻点灾害标记即可查看中文说明并直达官方监测详情，同步集成 **ISS 国际空间站** 实时轨道遥测。

---

## 收录信源一览

### 50 家 AI、两岸及海外权威媒体
- **AI**：量子位 QbitAI、OpenAI News、Google DeepMind、Google AI Blog、Hugging Face Blog、TechCrunch AI、The Verge AI、Ars Technica AI、MIT Tech Review AI、The Decoder（外加 Hugging Face Daily Papers、Simon Willison、MarkTechPost、Ethan Mollick 及 Polymarket/HN AI 前哨）
- **军事**：Defense News、Breaking Defense、USNI News、The War Zone、Defense One、Military Times
- **政治**：中新网、中央社 CNA（政治 / 国际）、BBC 中文、德国之声中文、BBC World、The Guardian、Al Jazeera、France 24
- **金融**：中新网财经、FT 中文网、中央社 CNA 财经、CNBC（Top / Markets / Economy）、BBC Business、Financial Times + 全球 7 大市场指数/大宗商品/汇率实时快照
- **游戏**：游研社、触乐、机核 GCORES、巴哈姆特 GNN、4Gamers TW、IGN、PC Gamer、Eurogamer、Gematsu
- **科娱**：IT之家、爱范儿、少数派、The Verge、Ars Technica、Variety、BBC Sport、NASA 每日天文

### 4 类未证实前哨风声（均明确标注「未经证实 / 待核实」）
- **预测市场资金异动**：Polymarket 高成交量地缘 / 宏观 / 科技事件盘口
- **OSINT 开源情报频道**：Clash Report、OSINTdefender、Bellum Acta、Disclose.tv、Watcher.Guru、OSINTtechnical、Liveuamap、BNO News
- **游戏与科技爆料社区**：Insider Gaming、Jason Schreier、Tom Warren、VGC、Hacker News、9to5Mac、Unusual Whales、ZeroHedge
- **网络与地质异常先兆**：IODA 国家级断网告警、USGS M5.5+ 显著地震速报

### 全球实时灾害与遥测
- 联合国/欧盟 **GDACS**（台风/热带气旋、洪水、火山）、**NASA EONET**（近 10 天活跃野火与强风暴，已过滤人工计划烧除与陈旧火点）、**USGS**（全球 M4.5+ 地震）、**WhereTheISS**（国际空间站实时坐标）。

---

## 自建免费部署指南（面向希望 Fork 独立运行的读者）

本项目后端仅依赖 **Python 3 标准库**，前端为**零构建纯静态页面**，约 3 分钟即可在您的个人账号下零成本上线，无需保持电脑开机即可自动运行。

### 第一步：Fork 本仓库
请点击页面右上角 **Fork**，将本仓库复制至您的个人 GitHub 账号下（`<您的用户名>/World-Pulse`）。

### 第二步：开启免费静态托管（任选其一）
- **方式 A · GitHub Pages（推荐，零仓库膨胀）**
  1. 进入您 Fork 后的仓库 **Settings → Pages**。
  2. Source 选择 `Deploy from a branch`，Branch 选择 **`gh-pages`** / `/(root)`，点击 **Save**（工作流每次会自动维护单提交滚动的 `gh-pages` 分支，`main` 分支保持纯代码不膨胀）。
  3. 约 1 分钟后，您即可通过 `https://<您的用户名>.github.io/World-Pulse/` 访问。
- **方式 B · Cloudflare Workers / Pages（全球加速，绑定域名可直连）**
  1. 登录免费的 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create application → Connect GitHub**，选择您 Fork 后的仓库并将生产分支设为 **`gh-pages`**（仓库根目录已附带 `wrangler.jsonc`，开箱即用）。
  2. 若需免代理直连访问，您可在项目 **Domains → Add Domain** 绑定个人域名。

### 第三步：配置免费 AI 自动更新（每日 4 次，多模型容灾）
后台脚本内置**可配置信源表（`data/sources.json`）**、**前置去重与 48h 过滤**、**增量缓存**、**多模型自动容灾回退**、`gzip + AES-256-GCM` 私人全文压缩加密与 **7 分钟超时保护**，使用免费模型即可稳定运行：

1. 请前往以下任意一家（或多家组合容灾）免费注册并获取 API Key：
   - **智谱 BigModel（推荐，国内直连，`glm-4-flash` 永久免费）**：[智谱开放平台](https://open.bigmodel.cn/) → Secret 名称填写 `ZHIPU_API_KEY`
   - **Google Gemini**：[Google AI Studio](https://aistudio.google.com/apikey) → Secret 名称填写 `GEMINI_API_KEY`
   - **硅基流动 SiliconFlow**：Secret 名称填写 `SILICONFLOW_API_KEY`（默认免费 `Qwen/Qwen2.5-7B-Instruct`）
   - **Groq**：Secret 名称填写 `GROQ_API_KEY`
   - **任意 OpenAI 兼容接口**：同时配置 `LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`（另可选配 `EXEC_LLM_MODEL` 为每日核心脉络单独指定更强模型）
2. 打开您仓库的 **Settings → Secrets and variables → Actions → New repository secret**，填入上述 Key。
   - *(可选 · 私人完整全文模式)*：若您希望在保持公开页面合规的同时，为个人设备解锁完整不缩写中文译文，可额外新增 Secret `READER_PASSPHRASE`（自定义私人解锁口令），随后在网页右上角「设置 → 高级与站点所有者选项」中输入同一口令即可本机 AES-256 解密阅读；不配置则默认保持纯合规摘要模式。
3. 前往仓库顶部 **Actions → Update Global Intelligence Briefing → Run workflow** 手动触发一次试跑。此后系统将在每日北京时间 **07:30 / 12:30 / 18:30 / 23:30** 全自动抓取、去噪清洗、更新地球态势并维护 14 天归档。

---

## 本地预览与调试

```bash
# 1. 启动本地静态预览服务
python -m http.server 8080

# 2. 手动运行一次抓取（可选：在环境变量中设置 ZHIPU_API_KEY 等以启用 AI 精编）
python scripts/fetch_and_analyze.py
```

随后在浏览器中访问 `http://localhost:8080` 即可预览。

---

## 免责声明与开源协议

- 所有正规报道均摘编或直译自公开权威媒体并附原始链接，版权归原媒体所有；
- 所有标有「未经证实 / 待核实 / 赔率异动 / 开源情报 / 小道爆料 / 异常先兆」的条目均来自公开市场、开源频道或社区讨论，不代表本项目的立场或事实背书，敬请各位读者交叉核实、理性甄别；
- 文中「背景与影响」「后续观察与推演」由 AI 基于公开信息自动整理，仅供客观参考，不构成任何投资或决策建议。

MIT License © 2026