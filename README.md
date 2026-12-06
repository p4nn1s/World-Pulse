# WORLD PULSE · 全球、两岸与游戏中文情报阅读器

开源、免费、零后端服务器的全球与两岸新闻及前哨情报阅读器（PWA）。  
专为手机日常速刷与深度长文阅读打造，支持 **iPhone / Android 添加到主屏幕全屏使用**，也适配桌面浏览器；后台通过 **GitHub Actions 全自动定时抓取、完整直译并归档**，无需任何付费服务器。

- **在线体验（打开即用，无需注册）**：<https://p4nn1s.github.io/World-Pulse/>
- **隐私与多用户隔离**：你的已读状态、收藏快照、主题偏好与自定义设置**全部保存在你自己的设备本地（`localStorage`）**，不上传服务器，多人同时访问完全互不干扰。

---

## 读者使用指南（直接打开就能用）

### 1. 安装到手机主屏幕（推荐，体验接近原生 App）
- **iPhone（Safari）**：打开网址 → 点击底部「分享」图标 → 选择 **「添加到主屏幕」** → 点击「添加」。
- **Android（Chrome / Edge）**：打开网址 → 点击右上角菜单 `⋮` → 选择 **「添加到主屏幕 / 安装应用」**。
- **手动同步最新简报**：点击页面右上角「刷新」图标，或在页面顶部直接**下拉刷新**，即可立即拉取云端最新一期简报。

### 2. 核心阅读体验
- **合规公开摘要 × 可选私人加密全文（双视角架构）**
  - **公开访问默认合规**：列表页呈现精炼速览，点进阅读器呈现原创「事实概要」「背景与影响」「后续观察与推演」「同题多源」及「权威原文」跳转按钮，**公开 JSON 不存储第三方媒体完整全文**，充分尊重原媒体版权。
  - **自建所有者可选完整长文**：若你自行 Fork 部署并在 GitHub Secrets 配置 `READER_PASSPHRASE` 私人阅读口令，云端会将完整直译长文用 **PBKDF2-SHA256 + AES-256-GCM** 加密保存；你在自己设备的「设置」中输入口令后，浏览器会在本地解密呈现完整不缩写长文与杂志级排版（含顶部速览卡、预计阅读时长、阅读进度条、小标题分层与引语卡片）。
- **权威报道 × 未证实前哨风声（清晰分层，绝不混淆）**
  - **「推荐」栏位**：将重磅权威报道与高价值前哨风声（赔率异动、OSINT 开源情报、游戏/科技爆料）交错混排，一眼把握全局。
  - **「军事 / 政治 / 金融 / 游戏 / 科娱 / 全部」栏位**：顶部提供 **`权威报道` | `● 传闻风声`** 二级切换按钮——默认呈现干净的正规通讯社报道，想看早于官媒流出的一线风声时一键切换。
  - 所有未证实条目均带有**琥珀色虚线边框、来源类型徽章及阅读器顶部免责警示条**，避免将传闻误当官宣事实。
- **245+ 离线大白话词库 + 轻点/划词秒懂**
  - 正文中的专业术语以柔和暖琥珀色标出，轻点即可 0 延迟弹出「一句话大白话 + 生活化比喻 + 现实影响」。
  - 遇到词库之外的生僻词，长按选中文字即可唤出底部「生动讲解」浮窗（可在右上角「设置」中填入你自己的免费 API Key 开启联网实时讲解，Key 仅保存在你本机浏览器）。
- **永久收藏 + 取消收藏 14 天防误删找回 + 14 天历史归档**
  - **活跃简报**：保留近 48 小时最新内容；2～14 天前的过往简报自动沉淀至 **「历史」** 按日期回溯，超 14 天自动清理保持轻快。
  - **永久收藏**：点击卡片或阅读器里的 `☆` 收藏后，会在本机保存完整文章快照，**即使服务器 14 天后清理归档也不会丢失**。
  - **14 天找回保护**：取消收藏的文章不会立刻消失，而是重新进入「历史」并重置 14 天找回倒计时，随时可以重新收藏回来。
- **可缩放 3D 全球实时态势地球仪**
  - 点击顶栏「地球」图标打开 60fps 3D 交互地球仪，支持**双指捏合 / 鼠标滚轮 / 右上角按钮缩放（最高 `3.2×`）**及同坐标防重叠微散开。
  - 情报圆点按 5 大领域着色（红=军事、蓝=政治、金=金融、绿=游戏、紫=科娱，轻点下方图例可单选过滤）；5 大自然灾害以不同几何形状清晰区分：**◎ 地震、◌ 台风/风暴、▲ 野火、▼ 洪水、◆ 火山**，并集成 **ISS 国际空间站** 实时轨道遥测。

---

## 收录信源一览

### 40 家两岸及海外权威媒体
- **军事**：Defense News、Breaking Defense、USNI News、The War Zone、Defense One、Military Times
- **政治**：中新网、中央社 CNA（政治 / 国际）、BBC 中文、德国之声中文、BBC World、The Guardian、Al Jazeera、France 24
- **金融**：中新网财经、FT 中文网、中央社 CNA 财经、CNBC（Top / Markets / Economy）、BBC Business、Financial Times + 标普 500 / 纳指 / 黄金 / 原油 / 美元指数 / 比特币 / 汇率实时快照
- **游戏**：游研社、触乐、机核 GCORES、巴哈姆特 GNN、4Gamers TW、IGN、PC Gamer、Eurogamer、Gematsu
- **科娱**：IT之家、爱范儿、少数派、The Verge、Ars Technica、Variety、BBC Sport、NASA 每日天文

### 4 类未证实前哨风声（均明确标注「未经证实 / 待核实」）
- **预测市场资金异动**：Polymarket 高成交量地缘 / 宏观 / 科技事件盘口
- **OSINT 开源情报频道**：Clash Report、OSINTdefender、Bellum Acta、Disclose.tv、Watcher.Guru、OSINTtechnical、Liveuamap、BNO News
- **游戏与科技爆料社区**：Insider Gaming、Jason Schreier、Tom Warren、VGC、Hacker News、9to5Mac、Unusual Whales、ZeroHedge
- **网络与地质异常先兆**：IODA 国家级断网告警、USGS M5.5+ 显著地震速报

### 全球实时灾害与遥测
- 联合国/欧盟 **GDACS**（台风/热带气旋、洪水、火山）、**NASA EONET**（野火、风暴，已过滤人工计划烧除）、**USGS**（全球 M4.5+ 地震）、**WhereTheISS**（国际空间站实时坐标）。

---

## 自己免费部署一份（面向想 Fork 自建的用户）

本项目后端仅依赖 **Python 3 标准库**，前端为**零构建纯静态页面**，3 分钟即可在自己账号下 0 成本上线，电脑关机也会自动更新。

### 第一步：Fork 仓库
点击右上角 **Fork**，将本仓库复制到你自己的 GitHub 账号下（`<你的用户名>/World-Pulse`）。

### 第二步：开启免费静态托管（二选一）
- **方式 A · GitHub Pages（最简单）**
  1. 进入你 Fork 后的仓库 **Settings → Pages**。
  2. Source 选择 `Deploy from a branch`，Branch 选择 `main` / `/(root)`，点击 **Save**。
  3. 约 1 分钟后即可通过 `https://<你的用户名>.github.io/World-Pulse/` 访问。
- **方式 B · Cloudflare Workers / Pages（全球加速，绑自定义域名可免梯子直连）**
  1. 登录免费的 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create application → Connect GitHub**，选择你 Fork 的仓库（仓库根目录已自带 `wrangler.jsonc`，开箱即用）。
  2. 如需在中国大陆免梯子直连，可在项目 **Domains → Add Domain** 绑定一个自己的域名。

### 第三步：配置免费 AI 自动更新（每天 4 次，0 费用）
本脚本内置**增量缓存**（已处理旧新闻 0 重复消耗）、**3 路并发全文直译**与 **7 分钟时间预算保护**，免费模型即可稳定运行：

1. 免费注册并获取以下**任意一个** API Key：
   - **智谱 BigModel（推荐，国内直连，`glm-4-flash` 永久免费）**：[智谱开放平台](https://open.bigmodel.cn/) → Secret 名称填 `ZHIPU_API_KEY`
   - **Google Gemini**：[Google AI Studio](https://aistudio.google.com/apikey) → Secret 名称填 `GEMINI_API_KEY`
   - **硅基流动 SiliconFlow**：Secret 名称填 `SILICONFLOW_API_KEY`（默认免费 `Qwen/Qwen2.5-7B-Instruct`）
   - **Groq**：Secret 名称填 `GROQ_API_KEY`
   - **任意 OpenAI 兼容接口**：同时配置 `LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`
2. 打开你仓库的 **Settings → Secrets and variables → Actions → New repository secret**，填入上述 Key。
   - *(可选 · 个人完整全文模式)*：如希望自己阅读完整不缩写译文同时保持公开页面合规，可额外新增 Secret `READER_PASSPHRASE`（任选私人解锁口令），并在你自己手机/电脑网页右上角「设置」中填入同一口令即可本机 AES-256 解密阅读；不填则默认纯合规摘要模式。
3. 前往仓库顶部 **Actions → Update Global Intelligence Briefing → Run workflow** 手动试跑一次。之后系统会在每天北京时间 **07:30 / 12:30 / 18:30 / 23:30** 全自动抓取、分析、更新地球灾害并维护 14 天归档。

---

## 本地运行与调试

```bash
# 1. 启动本地静态预览服务
python -m http.server 8080

# 2. 手动运行一次抓取（可选：在环境变量中设置 ZHIPU_API_KEY 等以启用 AI 翻译）
python scripts/fetch_and_analyze.py
```

浏览器打开 `http://localhost:8080` 即可预览。

---

## 免责声明与开源协议

- 所有正规报道均摘编或直译自公开权威媒体并附原始链接，版权归原媒体所有；
- 所有标有「未经证实 / 待核实 / 赔率异动 / 开源情报 / 小道爆料 / 异常先兆」的条目均来自公开市场、开源频道或社区讨论，不代表本项目的立场或事实背书，请读者交叉核实、理性甄别；
- 文中「背景与影响」「后续观察与推演」由 AI 基于公开信息自动整理，仅供客观参考，不构成任何投资或决策建议。

MIT License © 2026
