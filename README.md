# WORLD PULSE · 全球、两岸与游戏每日中文简报（iOS PWA）

免费、开源、无需第三方付费平台的个人情报阅读器，专为 **iPhone Safari（添加到主屏幕）** 与移动端日常速刷打造。支持 **GitHub Actions 全自动云端定时更新**，上线后完全不依赖电脑开机，手机随时随地独立访问。

---

## 核心特性

- **40 家国内外、台湾与海外权威信源（同题自动聚合去重）**
  - **军事**：Defense News、Breaking Defense、USNI News、The War Zone、Defense One、Military Times
  - **政治**：中新网、中央社 CNA（政治/国际）、BBC 中文、德国之声中文、BBC World、The Guardian、Al Jazeera、France 24
  - **金融**：中新网财经、FT 中文网、中央社 CNA 财经、CNBC、BBC Business、Financial Times + 标普 500 / 纳指 / 黄金 / 原油 / 美元 / 比特币 / 汇率快照
  - **游戏**：游研社、触乐、机核 GCORES、巴哈姆特 GNN、4Gamers TW、IGN、PC Gamer、Eurogamer、Gematsu
  - **科娱**：IT之家、爱范儿、少数派、The Verge、Ars Technica、Variety、BBC Sport、NASA 每日天文
- **护眼克制美学 + 流畅速刷体验**
  - 顶部柔和暖霞丝带动态「今日核心脉络」（直给具体事实与数据，默认紧凑展示首屏即见新闻）。
  - 单行清爽吸顶导航、按需展开搜索与地区筛选（全区域 / 国内 / 台湾 / 华语国际 / 海外外媒）。
  - 完整人类阅读反馈：已读变灰、相对时间、收藏稍后读、同题多源交叉核对、暗夜 / 暖纸日间切换、iOS 抽屉下拉关闭手势。
- **245+ 离线大白话词库 + iOS 长按划词讲解**
  - 轻点正文柔和暖琥珀色术语（无干扰虚线），0 延迟弹出「一句话大白话 + 生活化比喻 + 现实影响」。
  - 长按选中任意陌生词汇，底部安全区浮出「生动讲解」浮窗，并支持绑定免费 Gemini / 硅基流动 / Cloudflare Worker 实时解析。
- **48 小时活跃 + 14 天「历史归档」自动清理**
  - 近两天新闻留在主速刷区，2 天前至 14 天内的过往情报自动沉淀进 `data/archive.json` 按日期归档，超过 14 天自动清理保持轻快。
- **按需全球实时态势**
  - 顶栏「态势」按钮按需呼出零依赖 60fps 3D 交互地球仪，集成 ISS 国际空间站实时遥测、NASA 自然野火/风暴（已过滤人工计划烧荒）与 USGS M4.5+ 地震监测。

---

## 3 分钟免费上线到 iPhone（上线后电脑关机也自动更新）

### 第一步：开启页面托管（二选一，均 0 成本）
- **方式 A · GitHub Pages（最快捷）**：
  1. 打开仓库 **Settings → Pages** → Source 选 `Deploy from a branch` → Branch 选 `main` / `/(root)` → **Save**。
  2. 约 1 分钟后生效：`https://p4nn1s.github.io/World-Pulse/`。
- **方式 B · Cloudflare Pages（推荐，国内手机访问更稳）**：
  1. 登录免费 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create → Pages → Connect to Git**。
  2. 选择 `p4nn1s/World-Pulse` 仓库，Build command 留空、Output directory 留空，直接点击 **Save and Deploy** 即可，后续每次更新自动同步。

### 第二步：开启云端每天 4 次免费自动抓取与中文深读
1. 免费获取以下**任意一个** AI API Key：
   - **Google Gemini（推荐）**：[Google AI Studio](https://aistudio.google.com/apikey) 创建 `GEMINI_API_KEY`
   - **硅基流动 SiliconFlow（国内直连）**：获取 `SILICONFLOW_API_KEY`
   - **Groq**：获取 `GROQ_API_KEY`
2. 打开仓库 **Settings → Secrets and variables → Actions → New repository secret**，填入对应名称与 Key。
3. 前往仓库顶部 **Actions → Update Global Intelligence Briefing → Run workflow** 手动触发一次验证。此后每天北京时间 **07:30 / 12:30 / 18:30 / 23:30** 全自动更新并自动维护 14 天历史归档。

### 第三步：添加到 iPhone 主屏幕
1. 用 iPhone 自带 **Safari** 打开你的上线网址。
2. 点击底部中间 **分享按钮** → **添加到主屏幕** → **添加**，即可全屏无地址栏沉浸使用。

---

## 本地预览

```bash
python -m http.server 8080
```
浏览器访问 `http://localhost:8080` 即可预览与调试。

## License

MIT License © 2026 p4nn1s
