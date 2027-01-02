#!/usr/bin/env python3
"""
WORLD PULSE v3 · Free Automated Global + China/TW + Gaming Intelligence Fetcher
Uses ONLY Python 3 standard library — runs 100% free on GitHub Actions or locally.

Supported free AI keys (set ANY ONE in environment / GitHub Secrets):
  - GEMINI_API_KEY       (Google AI Studio free tier, default: gemini-2.5-flash)
  - SILICONFLOW_API_KEY  (SiliconFlow free models, default: Qwen/Qwen2.5-7B-Instruct)
  - GROQ_API_KEY         (Groq free tier, default: llama-3.3-70b-versatile)
  - LLM_API_KEY + LLM_BASE_URL + LLM_MODEL (Any OpenAI-compatible free endpoint)
"""

import base64
import concurrent.futures
import datetime
import email.utils
import gzip
import hashlib
import html
from html.parser import HTMLParser
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES_PATH = ROOT / "data" / "sources.json"
OUT_PATH = ROOT / "data" / "briefing.json"
ARCHIVE_PATH = ROOT / "data" / "archive.json"
VAULT_PATH = ROOT / "data" / "fulltext.enc.json"
VAULT_ITERATIONS = 120000
ACTIVE_WINDOW_HOURS = 48
ARCHIVE_RETENTION_DAYS = 14
MAX_ARCHIVE_ITEMS = 400
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

CST = datetime.timezone(datetime.timedelta(hours=8))

# Authoritative Sources across 6 Domains (AI + Global + Mainland China + Taiwan)
# Tuple: (source_name, source_tier, url, lang, origin_tag)
FEEDS = {
    "ai": [
        ("量子位 QbitAI", "国内权威 AI 媒体", "https://www.qbitai.com/feed", "zh", "国内"),
        ("OpenAI News", "OpenAI 官方发布", "https://openai.com/news/rss.xml", "en", "国际"),
        ("Google DeepMind", "DeepMind 官方博客", "https://deepmind.google/blog/rss.xml", "en", "国际"),
        ("Google AI Blog", "Google AI 官方动态", "https://blog.google/technology/ai/rss/", "en", "国际"),
        ("Hugging Face Blog", "开源大模型生态官方", "https://huggingface.co/blog/feed.xml", "en", "国际"),
        ("TechCrunch AI", "硅谷 AI 行业与融资", "https://techcrunch.com/category/artificial-intelligence/feed/", "en", "国际"),
        ("The Verge AI", "前沿 AI 产品与政策", "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", "en", "国际"),
        ("Ars Technica AI", "硬核 AI 技术与安全", "https://arstechnica.com/ai/feed/", "en", "国际"),
        ("MIT Tech Review AI", "MIT 科技评论 AI", "https://www.technologyreview.com/topic/artificial-intelligence/feed", "en", "国际"),
        ("The Decoder", "全球 AI 极速情报", "https://the-decoder.com/feed/", "en", "国际"),
    ],
    "military": [
        ("Defense News", "权威防务媒体", "https://www.defensenews.com/arc/outboundfeeds/rss/?outputType=xml", "en", "国际"),
        ("Breaking Defense", "权威防务与军工", "https://breakingdefense.com/feed/", "en", "国际"),
        ("USNI News", "美国海军学会新闻", "https://news.usni.org/feed", "en", "国际"),
        ("The War Zone", "深度装备与战情", "https://www.twz.com/feed", "en", "国际"),
        ("Defense One", "美国国安与防务", "https://www.defenseone.com/rss/all/", "en", "国际"),
        ("Military Times", "美国防务动态", "https://www.militarytimes.com/arc/outboundfeeds/rss/?outputType=xml", "en", "国际"),
    ],
    "politics": [
        ("中新网要闻", "中国新闻网", "https://www.chinanews.com.cn/rss/scroll-news.xml", "zh", "国内"),
        ("中央社 CNA 政治", "台湾中央通讯社", "https://feeds.feedburner.com/rsscna/politics", "zh", "台湾"),
        ("中央社 CNA 国际", "台湾中央通讯社", "https://feeds.feedburner.com/rsscna/intworld", "zh", "台湾"),
        ("BBC 中文", "BBC 国际中文部", "https://feeds.bbci.co.uk/zhongwen/simp/rss.xml", "zh", "华语国际"),
        ("德国之声中文", "DW 中文国际", "https://rss.dw.com/xml/rss-chi-all", "zh", "华语国际"),
        ("BBC World", "BBC 国际部", "https://feeds.bbci.co.uk/news/world/rss.xml", "en", "国际"),
        ("The Guardian", "英国卫报国际", "https://www.theguardian.com/world/rss", "en", "国际"),
        ("Al Jazeera", "半岛电视台国际", "https://www.aljazeera.com/xml/rss/all.xml", "en", "国际"),
        ("France 24", "法兰西 24 台", "https://www.france24.com/en/rss", "en", "国际"),
    ],
    "finance": [
        ("中新网财经", "中国新闻网财经", "https://www.chinanews.com.cn/rss/finance.xml", "zh", "国内"),
        ("FT 中文网", "英国金融时报中文", "https://www.ftchinese.com/rss/feed", "zh", "华语国际"),
        ("中央社 CNA 财经", "台湾中央社财经", "https://feeds.feedburner.com/rsscna/finance", "zh", "台湾"),
        ("CNBC Top", "CNBC 全球财经", "https://www.cnbc.com/id/100003114/device/rss/rss.html", "en", "国际"),
        ("CNBC Markets", "CNBC 国际市场", "https://www.cnbc.com/id/100727362/device/rss/rss.html", "en", "国际"),
        ("CNBC Economy", "CNBC 宏观经济", "https://www.cnbc.com/id/20910258/device/rss/rss.html", "en", "国际"),
        ("BBC Business", "BBC 商业财经", "https://feeds.bbci.co.uk/news/business/rss.xml", "en", "国际"),
        ("Financial Times", "英国金融时报", "https://www.ft.com/rss/home", "en", "国际"),
    ],
    "gaming": [
        ("游研社", "国内深度游戏媒体", "https://www.yystv.cn/rss/feed", "zh", "国内"),
        ("触乐", "国内权威游戏报道", "https://www.chuapp.com/feed", "zh", "国内"),
        ("机核 GCORES", "国内游戏与次文化", "https://www.gcores.com/rss", "zh", "国内"),
        ("巴哈姆特 GNN", "台湾权威游戏动漫", "https://gnn.gamer.com.tw/rss.xml", "zh", "台湾"),
        ("4Gamers TW", "台湾游戏与电竞", "https://www.4gamers.com.tw/rss/latest-news", "zh", "台湾"),
        ("IGN", "全球游戏资讯", "https://feeds.feedburner.com/ign/all", "en", "国际"),
        ("PC Gamer", "全球 PC 游戏媒体", "https://www.pcgamer.com/rss/", "en", "国际"),
        ("Eurogamer", "欧洲深度游戏评论", "https://www.eurogamer.net/feed", "en", "国际"),
        ("Gematsu", "日系与主机游戏快讯", "https://www.gematsu.com/feed", "en", "国际"),
    ],
    "entertainment": [
        ("IT之家", "国内科技数码快讯", "https://www.ithome.com/rss/", "zh", "国内"),
        ("爱范儿", "国内前沿科技生活", "https://www.ifanr.com/feed", "zh", "国内"),
        ("少数派", "数字效率与科技", "https://sspai.com/feed", "zh", "国内"),
        ("The Verge", "前沿科技与流行文化", "https://www.theverge.com/rss/index.xml", "en", "国际"),
        ("Ars Technica", "深度科技与科学", "https://feeds.arstechnica.com/arstechnica/index", "en", "国际"),
        ("Variety", "好莱坞权威文娱", "https://variety.com/feed/", "en", "国际"),
        ("BBC Sport", "BBC 国际体育", "https://feeds.bbci.co.uk/sport/rss.xml", "en", "国际"),
        ("NASA IOTD", "NASA 每日天文", "https://www.nasa.gov/feeds/iotd-feed/", "en", "国际"),
    ],
}

SIGNAL_LABELS = {
    "prediction": "赔率异动 · 未经证实",
    "osint": "开源情报 · 待核实",
    "rumor": "小道爆料 · 未经证实",
    "anomaly": "异常先兆 · 待确认",
    "paper": "前沿论文 · 开源社区",
}

# Unverified early-signal / insider / OSINT RSS & Bluesky sources
# Tuple: (source_name, source_tier, url, lang, origin_tag, signal_type)
SIGNAL_RSS_FEEDS = {
    "ai": [
        ("Simon Willison", "一线 AI 工程深度观察", "https://simonwillison.net/atom/everything/", "en", "国际", "rumor"),
        ("MarkTechPost", "开源模型与前沿研究快报", "https://www.marktechpost.com/feed/", "en", "国际", "osint"),
        ("Ethan Mollick", "Bluesky AI 应用前沿实测", "https://bsky.app/profile/emollick.bsky.social/rss", "en", "国际", "rumor"),
    ],
    "military": [
        ("OSINTtechnical", "Bluesky 开源防务情报", "https://bsky.app/profile/osinttechnical.bsky.social/rss", "en", "国际", "osint"),
        ("Liveuamap", "地缘战情实时追踪", "https://bsky.app/profile/liveuamap.com/rss", "en", "国际", "osint"),
    ],
    "politics": [
        ("BNO News", "突发前哨快讯", "https://bsky.app/profile/bnonews.com/rss", "en", "国际", "osint"),
    ],
    "finance": [
        ("Unusual Whales", "华尔街异动前哨", "https://bsky.app/profile/unusualwhales.bsky.social/rss", "en", "国际", "rumor"),
        ("ZeroHedge", "另类宏观与市场风声", "https://feeds.feedburner.com/zerohedge/feed", "en", "国际", "rumor"),
    ],
    "gaming": [
        ("Insider Gaming", "游戏与硬件舅舅党爆料", "https://insider-gaming.com/feed/", "en", "国际", "rumor"),
        ("Jason Schreier", "游戏行业内幕记者", "https://bsky.app/profile/jasonschreier.bsky.social/rss", "en", "国际", "rumor"),
        ("Tom Warren", "微软与游戏圈内幕", "https://bsky.app/profile/tomwarren.co.uk/rss", "en", "国际", "rumor"),
        ("VGC 爆料前哨", "游戏产业传闻追踪", "https://www.videogameschronicle.com/feed/", "en", "国际", "rumor"),
    ],
    "entertainment": [
        ("9to5Mac 供应链", "苹果供应链与未发布硬件风声", "https://9to5mac.com/feed/", "en", "国际", "rumor"),
    ],
}

# Public Telegram OSINT & breaking rumor channels (scraped via public web mirror t.me/s/)
# Tuple: (source_name, source_tier, channel_handle, default_category, signal_type)
TELEGRAM_SIGNAL_CHANNELS = [
    ("Clash Report", "Telegram 地缘冲突前哨", "clashreport", "military", "osint"),
    ("OSINTdefender", "Telegram 全球开源防务", "OSINTdefender", "military", "osint"),
    ("Bellum Acta", "Telegram 战情监控频道", "BellumActaNews", "military", "osint"),
    ("Disclose.tv", "Telegram 全球突发风声", "disclosetv", "politics", "osint"),
    ("Watcher.Guru", "Telegram 财经与加密速报", "WatcherGuru", "finance", "osint"),
]

MARKET_SYMBOLS = [
    ("标普500", "^GSPC", 2),
    ("纳斯达克", "^IXIC", 2),
    ("现货黄金", "GC=F", 1),
    ("WTI原油", "CL=F", 2),
    ("美元指数", "DX-Y.NYB", 2),
    ("比特币", "BTC-USD", 0),
    ("美元/人民币", "CNY=X", 4),
]


def load_sources_config():
    """Load configurable feeds/signals/markets from data/sources.json (falls back to built-in defaults)."""
    global FEEDS, SIGNAL_RSS_FEEDS, TELEGRAM_SIGNAL_CHANNELS, MARKET_SYMBOLS
    if not SOURCES_PATH.exists():
        return
    try:
        raw = json.loads(SOURCES_PATH.read_text(encoding="utf-8"))
        if isinstance(raw.get("feeds"), dict):
            loaded_feeds = {}
            for cat, rows in raw["feeds"].items():
                loaded_feeds[cat] = [
                    (r["name"], r.get("tier", ""), r["url"], r.get("lang", "en"), r.get("origin", "国际"))
                    for r in rows
                    if isinstance(r, dict) and r.get("enabled", True) and r.get("url")
                ]
            if any(loaded_feeds.values()):
                FEEDS = loaded_feeds
        if isinstance(raw.get("signal_rss_feeds"), dict):
            loaded_sig = {}
            for cat, rows in raw["signal_rss_feeds"].items():
                loaded_sig[cat] = [
                    (r["name"], r.get("tier", ""), r["url"], r.get("lang", "en"), r.get("origin", "国际"), r.get("signal_type", "rumor"))
                    for r in rows
                    if isinstance(r, dict) and r.get("enabled", True) and r.get("url")
                ]
            SIGNAL_RSS_FEEDS = loaded_sig
        if isinstance(raw.get("telegram_signal_channels"), list):
            TELEGRAM_SIGNAL_CHANNELS = [
                (r["name"], r.get("tier", ""), r["handle"], r.get("category", "military"), r.get("signal_type", "osint"))
                for r in raw["telegram_signal_channels"]
                if isinstance(r, dict) and r.get("enabled", True) and r.get("handle")
            ]
        if isinstance(raw.get("market_symbols"), list):
            loaded_mkts = [
                (r["name"], r["symbol"], int(r.get("decimals", 2)))
                for r in raw["market_symbols"]
                if isinstance(r, dict) and r.get("enabled", True) and r.get("symbol")
            ]
            if loaded_mkts:
                MARKET_SYMBOLS = loaded_mkts
    except Exception as e:
        print(f"[WARN] Could not parse {SOURCES_PATH} ({e}); using built-in source defaults.", file=sys.stderr)


load_sources_config()

GEO_KEYWORDS = [
    (["台湾", "台灣", "台北", "台中", "高雄", "台積電", "台积电", "藍委", "綠委", "賴清德", "盧秀燕", "蔣萬安", "江啟臣", "國軍", "台美", "台股", "taiwan", "taipei", "strait"], "台湾", 23.8, 120.9),
    (["香港", "hong kong"], "中国香港", 22.3, 114.2),
    (["南海", "南中国海", "西太平洋", "south china sea", "western pacific", "indo-pacific"], "西太平洋 / 南海", 16.5, 115.0),
    (["中国", "中國", "北京", "上海", "深圳", "广州", "杭州", "郑州", "成都", "太原", "沈阳", "厦门", "珠海", "我国", "鸿蒙", "网易", "腾讯", "华为", "中科院", "china", "beijing", "shanghai", "chinese", "pla"], "中国大陆", 35.8, 104.2),
    (["乌克兰", "烏克蘭", "基辅", "ukraine", "kyiv", "donbas", "crimea", "zelensky"], "乌克兰 / 东欧", 49.0, 31.5),
    (["俄罗斯", "俄羅斯", "莫斯科", "普京", "加里宁格勒", "russia", "moscow", "kremlin", "putin", "kaliningrad"], "俄罗斯", 55.8, 37.6),
    (["以色列", "加沙", "黎巴嫩", "贝鲁特", "耶路撒冷", "israel", "gaza", "idf", "tel aviv", "jerusalem", "lebanon", "beirut", "hezbollah"], "以色列 / 中东", 31.8, 35.2),
    (["伊朗", "德黑兰", "霍尔木兹", "波斯湾", "iran", "tehran", "hormuz", "persian gulf"], "伊朗 / 波斯湾", 32.4, 53.7),
    (["胡塞", "也门", "红海", "yemen", "houthi", "red sea", "suez"], "红海 / 也门", 15.5, 42.5),
    (["沙特", "阿联酋", "阿布扎比", "卡塔尔", "多哈", "saudi", "riyadh", "uae", "dubai", "qatar", "doha", "opec"], "海湾地区", 24.7, 46.7),
    (["叙利亚", "伊拉克", "syria", "damascus", "iraq", "baghdad"], "叙利亚 / 伊拉克", 33.3, 44.4),
    (["纽约", "紐約", "曼哈顿", "布鲁克林", "华尔街", "new york", "manhattan", "brooklyn", "wall street", "nasdaq", "nyse"], "美国纽约", 40.71, -74.01),
    (["加州", "旧金山", "硅谷", "洛杉矶", "好莱坞", "california", "silicon valley", "san francisco", "los angeles", "hollywood", "simi valley"], "美国加州", 36.8, -120.4),
    (["德州", "得州", "得克萨斯", "胡德堡", "texas", "fort hood"], "美国得州", 31.1, -97.8),
    (["美国", "美國", "美军", "美軍", "川普", "特朗普", "白宫", "五角大楼", "华盛顿", "国会", "参议院", "众议院", "共和党", "民主党", "司法部", "美联储", "美股", "英伟达", "輝達", "辉达", "苹果", "微软", "谷歌", "pentagon", "u.s.", "united states", "washington", "white house", "federal reserve", "trump", "biden", "congress", "senate", "gop", "republican", "democrat", "fbi", "cia", "doj", "nasa", "space force", "diu", "nvidia", "openai", "anthropic"], "美国", 38.9, -77.0),
    (["英国", "英國", "伦敦", "苏格兰", "曼联", "uk", "britain", "british", "london", "scotland", "royal navy", "man utd"], "英国", 51.5, -0.1),
    (["法国", "法國", "巴黎", "马克龙", "france", "paris", "macron"], "法国", 48.9, 2.3),
    (["德国", "德國", "柏林", "germany", "berlin", "bundeswehr"], "德国", 52.5, 13.4),
    (["阿尔巴尼亚", "塞尔维亚", "希腊", "意大利", "西班牙", "波兰", "albania", "italy", "spain", "poland", "greece"], "欧洲", 44.5, 15.5),
    (["欧盟", "歐盟", "北约", "欧洲", "nato", "europe", "brussels", "european"], "欧洲 / 北约", 50.8, 4.3),
    (["日本", "东京", "京都", "冲绳", "日银", "日圆", "任天堂", "索尼", "japan", "tokyo", "kyoto", "okinawa", "boj"], "日本", 35.7, 139.7),
    (["韩国", "韓國", "朝鲜", "首尔", "平壤", "korea", "seoul", "pyongyang"], "朝鲜半岛", 37.6, 127.0),
    (["印度", "india", "new delhi", "mumbai", "modi"], "印度", 28.6, 77.2),
    (["巴基斯坦", "阿富汗", "俾路支", "pakistan", "islamabad", "afghanistan", "kabul"], "南亚", 33.7, 73.0),
    (["悉尼", "墨尔本", "澳大利亚", "澳洲", "australia", "canberra", "sydney", "bondi", "aukus"], "澳大利亚", -33.8, 151.2),
    (["菲律宾", "越南", "新加坡", "印尼", "泰国", "柬埔寨", "马来西亚", "philippines", "manila", "vietnam", "singapore", "indonesia", "thailand", "asean"], "东南亚", 12.8, 114.0),
    (["加拿大", "canada", "ottawa", "toronto"], "加拿大", 45.4, -75.7),
    (["巴西", "墨西哥", "阿根廷", "委内瑞拉", "加勒比", "brazil", "mexico", "argentina", "venezuela", "caribbean"], "拉丁美洲", -14.2, -51.9),
    (["非洲", "肯尼亚", "尼日利亚", "埃及", "南非", "冈比亚", "苏丹", "sudan", "africa", "egypt", "nigeria", "south africa", "kenya", "gambia"], "非洲", 9.0, 21.0),
    (["北欧", "北极", "挪威", "瑞典", "芬兰", "格陵兰", "arctic", "greenland", "norway", "sweden", "finland", "baltic"], "北欧 / 北极圈", 60.5, 15.0),
]


def _encode_url(url):
    parts = urllib.parse.urlsplit((url or "").strip())
    path = urllib.parse.quote(urllib.parse.unquote(parts.path), safe="/:@!$&'()*+,;=-._~")
    query = urllib.parse.quote(urllib.parse.unquote(parts.query), safe="=&/:@!$()*+,;=-._~")
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, path, query, ""))


def http_get(url, timeout=11, accept="application/rss+xml, application/xml, text/xml, */*"):
    req = urllib.request.Request(
        _encode_url(url),
        headers={
            "User-Agent": USER_AGENT,
            "Accept": accept,
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


_BOILERPLATE_PHRASES = (
    "accept cookies", "cookie policy", "cookie settings", "enable cookies", "uses cookies",
    "subscribe to our", "subscribe now", "sign up for our", "sign up for the", "sign up to our",
    "all rights reserved", "javascript is disabled", "enable javascript",
    "our newsletter", "daily newsletter", "weekly newsletter", "read more:", "related:", "follow us on", "copyright ©",
    "privacy policy", "terms of service", "ad blocker",
    "share using native", "copied to clipboard", "opens in new window", "opens in a new tab",
    "share on mail", "share on facebook", "share on twitter", "share on x",
    "share on linkedin", "share on whatsapp", "share on reddit", "click to share",
    "copy url to clipboard", "loading comments", "comments couldn't be loaded", "comments couldn’t be loaded",
    "隐私政策", "隱私政策", "免责声明", "免責聲明", "版权所有", "版權所有",
    "未经授权禁止转载", "未經授權禁止轉載", "非经授权，不得转载", "非經授權，不得轉載",
    "责任编辑", "責任編輯", "本网站所刊载信息", "本網站之文字、圖片及影音", "本网站之文字、图片及影音",
    "扫描二维码", "掃描二維碼", "点击下载", "點擊下載", "扫码下载", "掃碼下載",
    "关注微信公众号", "關注微信公眾號", "相关新闻", "延伸阅读", "更多新闻",
    "旺普網路資訊", "本網站已依台灣網站內容分級",
    "使用原生工具分享", "通过邮件分享", "通過郵件分享", "在新窗口中打开", "复制到剪贴板", "复制链接",
    "欢迎关注爱范儿官方微信公众号", "本文版权及著作权归原作者所有",
    "matrix 是少数派的写作社区", "少数派仅对标题和排版略作修改", "关注少数派小红书", "少数派为你呈现",
    "本文为会员文章，出自", "订阅后可阅读全文",
    "下载中央社", "下載中央社", "一手新闻」app", "一手新聞」app",
    "选择与事实站在一起，您的每一份赞助", "選擇與事實站在一起，您的每一份贊助",
    "下载客户端", "下載客戶端", "下载官方app", "下載官方app", "下载手机客户端",
    "免费下载app", "立即下载app", "点击下载客户端", "打开app阅读", "前往app查看", "在app中打开", "app内查看",
    "get the app", "download the app", "download our app", "in the guardian app",
    "dw中文有instagram", "欢迎搜寻dw.chinese", "歡迎搜尋dw.chinese",
    "本文原以英文撰写，我们使用了人工智能协助翻译", "本文原以英文撰寫，我們使用了人工智能協助翻譯",
    "由於這些内容會使用曲奇或小甜餅等科技", "由于这些内容会使用曲奇或小甜饼等科技",
    "ftc: we use income earning auto affiliate links", "ftc：我们使用收入赚取的自动联盟链接",
    "check out 9to5mac on youtube", "在youtube上查看9to5mac",
    "vox media may earn a commission", "the verge 可能会获得佣金", "请参阅我们的道德声明", "see our ethics statement",
    "this is the title for the native ad", "这是原生广告的标题",
    "read the full story at the verge", "阅读完整故事请访问the verge",
    "appeared first on twz", "appeared first on insider gaming",
    "这篇文章首先出现在twz", "首先发布在twz",
    "on the insider gaming discord", "在insider gaming discord服务器上",
    "make sure to stick with breaking defense for more coverage",
    "增值电信业务经营许可证", "出版物经营许可证", "广播电视节目制作经营许可证",
    "软媒旗下网站", "软媒旗下软件",
    "切勿把传闻夸大为官方定论",
)

# Unambiguous site-tail / recommendation / footer headers that terminate extraction even at line 0
_HARD_TAIL_STOP_PATTERNS = (
    r"^.{0,14}(?:新闻|新聞|要闻|要聞|资讯|資訊)精[选選]\s*[:：]?$",
    r"^(?:请登录后发表评论|没有账号请注册|根据相关规定，无法对未认证)",
    r"^排序方式\s*(?:最新的在上方|最早的在上方)",
    r"^共\s*\d+\s*条\s*评论",
    r"^游研社是由多名资深媒体人创办",
    r"^软媒旗下(?:网站|软件)\s*[：:]",
    r"^(?:Breaking Defense\s*(?:Video|视频内容|视频)|Level Up Your Gaming News)$",
    r"^(?:Related\s+(?:Topics?|Posts?|Articles?|Stories)|Read\s+this\s+next|More\s+on\s+this\s+story|More\s+in\s+[A-Z][\w\s&/-]{1,28}|More\s+from\s+(?:The\s+Verge|CNBC|BBC|IGN|Variety|PC\s+Gamer|Eurogamer)|Loading\s+comments|Comments?\s+couldn['’]t\s+be\s+loaded)",
    r"^(?:相关话题|相關話題|更多相关新闻|更多相關新聞|更多关于这个故事的信息|本故事更多内容|更多内容|接下来阅读|相关文章|相關文章|相关推荐|相關推薦|相关阅读|相關閱讀|相关报道|相關報導|相关故事|相關故事|推荐文章|推薦文章|更多新闻|更多新聞|猜你喜欢|猜你喜歡|热门评论|熱門評論|网友评论|網友評論|读者评论|讀者評論|最新动态|最新動態|评论|評論|作者)$",
    r"^(?:选择与事实站在一起|選擇與事實站在一起)[，,]您的每一份[赞贊]助",
    r"^(?:请|請|欢迎|歡迎|立即|马上|點擊|点击|扫码|掃碼)?(?:下载|下載)中央社[「『“\"]?一手新[闻聞][」』”\"]?\s*APP",
    r"^NEXT\s+STORY\s*:",
    r"^Follow\s+.{1,40}\s+on\s+BBC\s+Sounds$",
)

# Stop extraction when hitting article tail chrome after at least 1 real body paragraph
_TAIL_STOP_PATTERNS = (
    r"^下一篇\s*20\d\d",
    r"^上一篇\s*20\d\d",
    r"^(?:延伸阅读|延伸閱讀|相关推荐|相關推薦|相关阅读|相關閱讀|推荐文章|推薦文章|猜你喜欢|猜你喜歡|热门评论|熱門評論|网友评论|網友評論)(?:\s|$)",
    r"^(?:leave a comment|comments?)$",
    r"^累计已发布\s*\d+",
    r"^[\w.\-]+@[\w.\-]+\.\w{2,}$",
    r"^©\s*20\d\d",
    r"^(?:游戏推荐|遊戲推薦)$",
    r"^20\d\d\s+games:\s+All\s+the\s+upcoming\s+games",
)

# Line-level UI chrome / credit / share-widget / app-promo patterns stripped anywhere in article text
_NOISE_LINE_PATTERNS = (
    r"^(?:使用原生工具分享|通过邮件分享|通过电邮分享|分享到|复制链接|打印本文|点击分享)",
    r"^(?:share\s+(?:on|using|via|this)|email\s+this|copy\s+link|copied\s+to\s+clipboard|print\s+this)",
    r"^(?:LinkedIn|X|Twitter|Facebook|Reddit|WhatsApp|Telegram|Threads|Bluesky|Email|Mail)\s*\(opens?\s+in\s+(?:a\s+)?new\s+(?:tab|window)\)$",
    r"^(?:图像来源|圖像來源|图片来源|圖片說明|图源|image\s+source|image\s+caption|photo\s+credit)\s*[，,:：]",
    r"^image\s+credit(?:\s*[:：]|[A-Z])",
    r"^(?:Author|Role),\s*",
    r"^(?:Published|Updated|发布于|發佈於)\s*(?:\d|a\s|an\s|just\s)",
    r"^By\s+[A-Z][a-z]+(?:\s+[A-Z]\.?\s*)?[A-Z][a-z]+$",
    r"^Taken(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)",
    r"^Size\d+x\d+px$",
    r"^In\s+this\s+article$",
    r"^(?:Read\s+full\s+article|Continue\s+reading\.{0,3}|阅读全文|繼續閱讀\.{0,3}|继续阅读\.{0,3}|查看全文)$",
    r"^(?:听友群|听众群|加群|商务合作|投稿邮箱|联系邮箱|邮箱|联系作者|contact\s+the\s+author)\s*[：:]",
    r"^本文系用户投稿，不代表",
    r"^#?\s*欢迎关注.{0,24}(?:微信公众号|公众号|小红书|微博|抖音|B站)",
    r"^本文版权及著作权归原作者所有",
    r"^(?:Matrix\s*首页推荐|Matrix\s*是少数派的写作社区)",
    r"^(?:关联阅读|相關報導|相关报道)\s*[：:]",
    r"^(?:推荐阅读|推薦閱讀|Recommended\s+Stories|Latest)$",
    r"^(?:订阅|訂閱)\s*@\w+",
    r"^subscribe\s+to\s+@\w+",
    r"^[京沪粤浙苏鲁川渝津冀豫鄂湘皖闽赣桂琼晋蒙辽吉黑陕甘青宁新藏港澳](?:ICP[备備]|公网安[备備])\s*\d+",
    r"^(?:请|請|欢迎|歡迎|立即|马上|點擊|点击|扫码|掃碼)?(?:下载|下載|安装|安裝|打开|打開).{0,22}(?:APP|App|客户端|客戶端|应用程序|應用程式|手机版)",
    r"(?:下载|下載)[^，。,.]{0,18}(?:APP|App|客户端|客戶端)[，,]?(?:即时掌握|即時掌握|第一时间|第一時間|查看更多|阅读更多|看更多|获取更多|了解最新|掌握最新)",
    r"^.{8,140}\s*(?:Published|发布于)\s*(?:\d+\s*(?:hours?|days?|mins?|minutes?)\s*ago|\d+\s*(?:小时|天|分钟)前|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+\d{4})?|\d{4}年\d{1,2}月\d{1,2}日)$",
    r"^.{6,100}20\d\d/\d{2}/\d{2}\s+\d{2}:\d{2}$",
    r"\|\s*(?:机核\s*GCORES|4Gamers|PC\s*Gamer)$",
    r"^（GNN\s*記者\s*[^）]{1,20}\s*報導）\s*20\d\d-",
    r"^Much\s+more\s+in\s+the\s+full\s+.{0,140}available\s+to\s+pro\s+subs\.?$",
    r"^Guides:\s+If\s+you['’]re\s+playing\s+.{0,80}check\s+out\s+our\s+complete",
    r"^Also,\s+you\s+can\s+buy\s+.{0,60}\s+here\s+if\s+you\s+haven['’]t\s+already!?$",
    r"^.{0,80}(?:is\s+a\s+freelance\s+writer\s+with\s+IGN|is\s+Editor-in-Chief\s+of\s+Military\s+Times|Be\s+sure\s+to\s+give\s+(?:him|her|them)\s+a\s+follow\s+on\s+(?:Bluesky|Twitter|X))",
    r"^.{0,40}(?:has\s+been\s+gaming\s+for\s+\d+\+?\s+years|已经游戏了\d+多年|是9to5Mac的高级编辑|carries\s+years\s+of\s+experience\s+as\s+a\s+journalist)",
    r"^(?:\.[A-Za-z_][\w-]*\s*\{|window\.\w+\s*=|//\s*For\s+AB\s+testing|/\*)",
    r"^如果你想跟上.{0,30}请确保关注我们的\s*storystream",
    r"^if\s+you\s+want\s+to\s+keep\s+up.{0,60}follow\s+our\s+storystream",
)


def _strip_inline_noise(s):
    """Strip RSS syndication tags, social follow footers, and ROC editorial stamps appended to real paragraphs."""
    if not s:
        return ""
    s = re.sub(r"\s*The post .+? appeared first on [A-Za-z0-9\s.&'-]{2,40}\.?\s*$", "", s, flags=re.I)
    s = re.sub(r"\s*(?:《[^》]+》这篇文章|该文章《[^》]+》)首先(?:出现|发布)在\s*[A-Za-z0-9\s]{2,30}上?[。.]?\s*$", "", s)
    s = re.sub(r"\s*#?\s*欢迎关注.{0,24}(?:微信公众号|公众号)[^。！？\n]*[。！？]?\s*$", "", s)
    s = re.sub(r"\s*\[\.{3,}\]\s*查看全文\s*本文为会员文章.*$", "", s)
    s = re.sub(r"\s*（(?:編輯|編譯|编辑|编译|譯者|核稿)[：:][^）]{1,30}）\s*\d{6,8}\s*$", "", s)
    s = re.sub(r"\s*(?:订阅|訂閱|Subscribe(?:\s+to)?)\s*@\w+[^。！？\n]{0,20}$", "", s, flags=re.I)
    s = re.sub(r"\s*(?:Read\s+full\s+article|Continue\s+reading\.{0,3}|Read\s+the\s+full\s+story\s+at\s+The\s+Verge\.?|阅读完整故事请访问\s*The\s+Verge[。.]?)\s*$", "", s, flags=re.I)
    return s.strip()


def _looks_like_code_or_css(text):
    if not text:
        return False
    if text.count("{") >= 2 and text.count(";") >= 4 and text.count(":") >= 4:
        return True
    if "background-color:" in text or "margin-left:calc(" in text or "window.vanilla" in text:
        return True
    return False


def sanitize_article_text(text):
    """Strip share buttons, comment-sort headers, image credits, app promos, and related-news footers without touching real prose."""
    if not text:
        return ""
    out = []
    for seg in re.split(r"\n{2,}", text):
        s = _strip_inline_noise(seg.strip())
        if not s:
            continue
        bare = re.sub(r"^(?:#{2,4}|[-*•>])\s*", "", s).strip()
        if not bare:
            continue
        low = bare.lower()
        # Hard tail stop (unambiguous recommendation/footer blocks, even at line 0)
        if any(re.search(pat, bare, re.I) for pat in _HARD_TAIL_STOP_PATTERNS):
            break
        # Soft tail stop check (cuts comment sections / related-article blocks after body)
        if len(out) >= 1 and any(re.search(pat, bare, re.I) for pat in _TAIL_STOP_PATTERNS):
            break
        # Drop raw CSS/JS fragments
        if _looks_like_code_or_css(bare):
            continue
        # Drop pure UI share/credit/promo lines
        if any(p in low for p in _BOILERPLATE_PHRASES):
            continue
        if any(re.search(pat, bare, re.I) for pat in _NOISE_LINE_PATTERNS):
            continue
        # Drop related-post bullets with trailing author + relative date (e.g. YYSTV "- 标题 作者 5天前")
        if s.startswith("- ") and re.search(r"\s+\S{2,16}\s+(?:\d+[天小时分钟]+前|20\d\d-\d{2}-\d{2})$", bare):
            continue
        if bare.count("|") >= 5 or bare.startswith("各地 "):
            continue
        if re.match(r"^https?://\S+(?:\s+\d{4}.*)?$", bare):
            continue
        if any(echo in bare for echo in ("【铁律】", "严禁省略任何段落", "不要输出文章总标题", "请注意，此信息为未经官方核实")):
            continue
        out.append(s)
    while out and out[-1].startswith("## "):
        out.pop()
    return "\n\n".join(out)


class _SafeTextExtractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)

    def handle_starttag(self, tag, attrs):
        if tag.lower() == "br":
            self.parts.append(" ")


def _strip_tags_safe(raw):
    """Strip HTML tags with stdlib HTMLParser so escaped '<'/'>' inside attributes never leak href fragments."""
    if not raw:
        return ""
    no_comments = re.sub(r"<!--[\s\S]*?-->", " ", raw)
    parser = _SafeTextExtractor()
    try:
        parser.feed(no_comments)
        parser.close()
        txt = "".join(parser.parts)
    except Exception:
        txt = html.unescape(re.sub(r"<[^>]+>", " ", no_comments))
    # Extra defensive sweep in case a site shipped broken unclosed tag attributes
    txt = re.sub(r'\[\d[\d,]*\s*(?:articles?|篇文章)\]\s*"?\s*href="[^"]*"[^>]*>', "", txt, flags=re.I)
    return txt


def _clean_paragraph_text(raw):
    t = _strip_tags_safe(raw)
    t = t.replace("-->", "").replace("<!--", "")
    t = re.sub(r"^(?:关闭窗口|關閉視窗)\s*", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t


def _normalize_block_line(tag_name, inner_html, plain_text):
    """Preserve headings, quotes, and list bullets as clean Markdown structure markers."""
    t = plain_text
    if tag_name in ("h2", "h3", "h4"):
        t = re.sub(r"^[■▪◆▎●•]+\s*", "", t).strip()
        return f"## {t}" if 3 <= len(t) <= 64 else t
    if tag_name == "blockquote":
        return f"> {t}"
    if tag_name == "li":
        return f"- {t}"
    # Detect Chinese editorial section headings like "■ 11月游戏版号下发..."
    if re.match(r"^[■▪◆▎●]\s*\S", t) and len(t) <= 60:
        clean_h = re.sub(r"^[■▪◆▎●]+\s*", "", t).strip()
        return f"## {clean_h}"
    # Detect bold-only short paragraphs used as subheadings (<p><strong>Subheading</strong></p>)
    if tag_name == "p" and 4 <= len(t) <= 44 and not re.search(r"[。！？.!?]$", t):
        inner_stripped = re.sub(r"\s+", "", inner_html or "")
        if re.match(r"^<(?:strong|b)[^>]*>.*</(?:strong|b)>$", inner_stripped, re.I):
            return f"## {t}"
    return t


def _extract_balanced_tag(html_str, match_start, tag="div"):
    """Extract inner HTML of a balanced container tag (handles arbitrarily nested child tags)."""
    open_end = html_str.find(">", match_start)
    if open_end == -1:
        return ""
    depth = 1
    pos = open_end + 1
    pat = re.compile(rf"<(/?){tag}\b[^>]*>", re.I)
    for m in pat.finditer(html_str, pos):
        if m.group(1) == "/":
            depth -= 1
            if depth == 0:
                return html_str[open_end + 1 : m.start()]
        else:
            if not m.group(0).endswith("/>"):
                depth += 1
    return html_str[open_end + 1 : min(len(html_str), open_end + 180000)]


def _strip_balanced_blocks(html_str, tag, open_pat):
    """Remove all balanced <tag ...>...</tag> blocks matching open_pat."""
    out = []
    cursor = 0
    for m in re.finditer(open_pat, html_str, re.I):
        if m.start() < cursor:
            continue
        out.append(html_str[cursor : m.start()])
        inner = _extract_balanced_tag(html_str, m.start(), tag)
        open_end = html_str.find(">", m.start())
        end_idx = open_end + 1 + len(inner)
        m_close = re.match(rf"</{tag}\s*>", html_str[end_idx:], re.I)
        cursor = end_idx + (len(m_close.group(0)) if m_close else 0)
    if cursor == 0:
        return html_str
    out.append(html_str[cursor:])
    return " ".join(out)


def _strip_noise_html_widgets(html_str):
    """Remove known inline promo, related-link, cookie-wall, and recommendation widgets before parsing paragraphs."""
    cleaned = re.sub(r"<!--[\s\S]*?-->", " ", html_str)
    cleaned = re.sub(
        r"<(script|style|noscript|svg|nav|header|footer|aside|form|iframe|template)[^>]*>.*?</\1>",
        " ",
        cleaned,
        flags=re.S | re.I,
    )
    # Strip unclosed trailing <script>/<style> if a huge page was truncated mid-tag
    cleaned = re.sub(r"<(?:script|style)[^>]*>[\s\S]*$", " ", cleaned, flags=re.I)
    # BBC UK/ZH inline recommendation / topic / byline / social-embed blocks
    cleaned = _strip_balanced_blocks(
        cleaned,
        "div",
        r'<div[^>]+(?:data-component="(?:links-block|topic-list|byline-block|timestamp-block|advertisement|social-embed)"|data-e2e="recommendations-wrapper")[^>]*>',
    )
    cleaned = _strip_balanced_blocks(cleaned, "li", r'<li[^>]+class="[^"]*LinkItem[^"]*"[^>]*>')
    # Site-specific recommendation / promo / copyright / author-bio / deal widgets
    cleaned = _strip_balanced_blocks(
        cleaned,
        "div",
        r'<div[^>]+class="[^"]*(?:moreArticle|flexBorder|news_list_ul|newsRecommend|more-on|recommended-stories|hawk-deal-widget|vanilla-slice-related|author-bio|post-author|related-posts|related_articles|read-next|comments-area|comment-respond|duet--recirculation|native-ad)[^"]*"[^>]*>',
    )
    cleaned = _strip_balanced_blocks(
        cleaned,
        "ul",
        r'<ul[^>]+class="[^"]*(?:news_list_ul|related-posts|moreArticle)[^"]*"[^>]*>',
    )
    return cleaned


def html_to_paragraphs(raw_html, title_hint=""):
    """Convert HTML fragment to clean structured Markdown paragraphs without abridging."""
    if not raw_html:
        return ""
    cleaned = _strip_noise_html_widgets(raw_html)
    title_norm = re.sub(r"\W+", "", (title_hint or "").lower())
    ps = []

    for m in re.finditer(r"<(h2|h3|h4|blockquote|li|p)(?:\s[^>]*)?>(.*?)</\1>", cleaned, re.S | re.I):
        tag_name = m.group(1).lower()
        inner = m.group(2)
        t = _strip_inline_noise(_clean_paragraph_text(inner))
        if not t:
            continue
        # Hard stop at unambiguous recommendation/footer headers even at line 0
        if any(re.search(pat, t, re.I) for pat in _HARD_TAIL_STOP_PATTERNS):
            break
        # Soft stop at comments / next-article promo tail
        if len(ps) >= 2 and any(re.search(pat, t, re.I) for pat in _TAIL_STOP_PATTERNS):
            break
        if _looks_like_code_or_css(t):
            continue
        # Drop site navigation bars packed with '|' separators (e.g. ChinaNews province bar "各地 安徽|北京|...")
        if t.count("|") >= 5 or t.startswith("各地 "):
            continue
        # Drop bare URL-only embed quotes (e.g. Twitter embed "> https://t.co/...")
        if re.match(r"^https?://\S+$", t) or re.match(r"^https?://\S+\s+\d{4}", t):
            continue
        # Drop standalone timestamp lines or pure UI labels
        if re.match(r"^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}", t) and len(t) <= 28:
            continue
        min_len = 4 if tag_name in ("h2", "h3", "h4") or re.match(r"^[■▪◆▎●]\s*", t) else 15
        if len(t) < min_len:
            continue
        low = t.lower()
        if any(bad in low for bad in _BOILERPLATE_PHRASES):
            continue
        if any(re.search(pat, t, re.I) for pat in _NOISE_LINE_PATTERNS):
            continue
        # Skip duplicate leading headline copy
        if len(ps) < 2 and title_norm and len(title_norm) >= 8:
            t_norm = re.sub(r"\W+", "", t.lower())
            if t_norm == title_norm:
                continue
        formatted = _normalize_block_line(tag_name, inner, t)
        if ps and ps[-1] == formatted:
            continue
        ps.append(formatted)

    # Fallback for <div class="GN-lbox3B"> / <br>-separated articles (e.g. Bahamut GNN)
    if sum(len(x) for x in ps) < 180:
        plain = re.sub(r"<(?:br|/div|/p|/h[1-6])\s*/?>", "\n", cleaned, flags=re.I)
        plain = html.unescape(re.sub(r"<[^>]+>", "", plain)).replace("-->", "").replace("<!--", "")
        fb_ps = []
        for ln in plain.splitlines():
            t = _strip_inline_noise(re.sub(r"\s+", " ", ln).strip())
            if not t or len(t) < 15:
                continue
            if any(re.search(pat, t, re.I) for pat in _HARD_TAIL_STOP_PATTERNS):
                break
            if len(fb_ps) >= 2 and any(re.search(pat, t, re.I) for pat in _TAIL_STOP_PATTERNS):
                break
            if _looks_like_code_or_css(t):
                continue
            if any(bad in t.lower() for bad in _BOILERPLATE_PHRASES):
                continue
            if any(re.search(pat, t, re.I) for pat in _NOISE_LINE_PATTERNS):
                continue
            if len(fb_ps) < 2 and title_norm and len(title_norm) >= 8:
                if re.sub(r"\W+", "", t.lower()) == title_norm:
                    continue
            if fb_ps and fb_ps[-1] == t:
                continue
            fb_ps.append(t)
        if sum(len(x) for x in fb_ps) > sum(len(x) for x in ps):
            ps = fb_ps

    # Trim trailing heading with no body following it
    while ps and ps[-1].startswith("## "):
        ps.pop()
    return sanitize_article_text("\n\n".join(ps))[:12000]


def extract_full_article_from_html(raw_bytes, title_hint=""):
    """Extract clean, structured multi-paragraph article text from an article HTML page using tiered balanced containers."""
    text = None
    for enc in ("utf-8", "gb18030"):
        try:
            text = raw_bytes.decode(enc)
            break
        except Exception:
            continue
    if text is None:
        text = raw_bytes.decode("utf-8", "ignore")

    body = _strip_noise_html_widgets(text)

    # Tier 1: High-precision site-specific & semantic article body containers (balanced <div>).
    # Stop as soon as a Tier-1 container yields a solid article so sidebar-heavy <article>/<main>/<body> never override it.
    tier1_specs = (
        (r'<div[^>]+class="[^"]*\bleft_zw\b[^"]*"[^>]*>', False),
        (r'<div[^>]+class="[^"]*\bGN-lbox3B\b[^"]*"[^>]*>', False),
        (r'<div[^>]+class="[^"]*\bdoc-content\b[^"]*"[^>]*>', False),
        (r'<div[^>]+class="[^"]*ArticleBody-articleBody[^"]*"[^>]*>', False),
        (r'<div[^>]+class="[^"]*\bvy-cx-page-content\b[^"]*"[^>]*>', False),
        (r'<div[^>]+class="[^"]*duet--article--article-body-component[^"]*"[^>]*>', True),
        (r'<div[^>]+id="article-body"[^>]*>', False),
        (r'<div[^>]+data-contents="true"[^>]*>', False),
        (r'<div[^>]+class="[^"]*\b(?:post[-_ ]?content|article[-_ ]?body|article[-_ ]?content|entry[-_ ]?content|the-content|story[-_ ]?body|story_content|rich[-_ ]?text|caas-body|content_desc|art_content|news[-_ ]?content|main[-_ ]?content)\b[^"]*"[^>]*>', True),
        (r'<div[^>]+class="\s*paragraph\s*"[^>]*>', True),
    )

    best_t1 = ""
    for pat, join_all in tier1_specs:
        matches = list(re.finditer(pat, body, re.I))
        if not matches:
            continue
        if join_all:
            parts = [_extract_balanced_tag(body, m.start(), "div") for m in matches[:12]]
            cand = html_to_paragraphs("\n".join(parts), title_hint=title_hint)
            if len(cand) > len(best_t1):
                best_t1 = cand
        else:
            for m in matches[:4]:
                frag = _extract_balanced_tag(body, m.start(), "div")
                cand = html_to_paragraphs(frag, title_hint=title_hint)
                if len(cand) > len(best_t1):
                    best_t1 = cand
        if len(best_t1) >= 140:
            return best_t1[:12000]

    # Tier 2: <article> containers
    best = best_t1
    for m in re.finditer(r"<article\b[^>]*>", body, re.I):
        frag = _extract_balanced_tag(body, m.start(), "article")
        cand = html_to_paragraphs(frag, title_hint=title_hint)
        if len(cand) > len(best):
            best = cand
    if len(best) >= 200:
        return best[:12000]

    # Tier 3: <main> containers
    for m in re.finditer(r"<main\b[^>]*>", body, re.I):
        frag = _extract_balanced_tag(body, m.start(), "main")
        cand = html_to_paragraphs(frag, title_hint=title_hint)
        if len(cand) > len(best):
            best = cand
    if len(best) >= 200:
        return best[:12000]

    # Tier 4: Full page fallback
    cand_all = html_to_paragraphs(body, title_hint=title_hint)
    if len(cand_all) > len(best):
        best = cand_all
    return best[:12000]


def http_post_json(url, payload, headers=None, timeout=65):
    hdrs = {"Content-Type": "application/json", "User-Agent": USER_AGENT}
    if headers:
        hdrs.update(headers)
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=hdrs, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def strip_html(raw):
    if not raw:
        return ""
    txt = html.unescape(raw)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = re.sub(r"\s+", " ", txt).strip()
    return _strip_inline_noise(txt)


def infer_geo(text, category, origin_tag="国际"):
    low = (text or "").lower()
    for keys, region, lat, lon in GEO_KEYWORDS:
        matched = False
        for k in keys:
            ks = k.strip()
            if any("\u4e00" <= ch <= "\u9fff" for ch in ks):
                if ks in text:
                    matched = True
                    break
            else:
                if re.search(rf"\b{re.escape(ks)}\b", low):
                    matched = True
                    break
        if matched:
            h = int(hashlib.md5(low.encode("utf-8")).hexdigest()[:4], 16)
            j_lat = ((h % 100) / 100.0 - 0.5) * 2.6
            j_lon = (((h // 100) % 100) / 100.0 - 0.5) * 3.0
            return region, round(lat + j_lat, 2), round(lon + j_lon, 2)

    if origin_tag == "国内":
        return "中国大陆", 35.8, 104.2
    if origin_tag == "台湾":
        return "台湾", 23.8, 120.9

    defaults = {
        "ai": ("全球 AI 前沿", 37.4, -122.1),
        "military": ("全球安全热点", 34.0, 42.0),
        "politics": ("国际舞台", 46.2, 6.1),
        "finance": ("全球金融市场", 40.7, -74.0),
        "gaming": ("全球游戏圈", 35.6, 139.7),
        "entertainment": ("全球科技文娱", 34.1, -118.2),
    }
    return defaults.get(category, ("全球", 25.0, 15.0))


def recalibrate_article_geo(article):
    """Re-sync lat/lon with enriched region_zh + title so globe pins never drift to wrong continents."""
    probe = f"{article.get('region_zh', '')} {article.get('title_zh', '')} {article.get('title_en', '')}"
    reg, lat, lon = infer_geo(probe, article.get("category", "politics"), article.get("origin_tag", "国际"))
    if not article.get("region_zh"):
        article["region_zh"] = reg
    article["lat"] = lat
    article["lon"] = lon


_SPORTS_REROUTE_KEYS = ("WCBA", "CBA", "NBA", "国乒", "男足", "女篮", "女排", "男篮", "混团世界杯", "常规赛", "积分榜", "主教练", "联赛")
_SOFT_FEATURE_KEYS = ("今日大雪", "今日小雪", "今日立冬", "今日冬至", "多图速览", "一图看懂", "二十四节气")

_TRIVIAL_TERMS = {
    "外援", "积分榜", "比赛", "价格", "产品", "市场", "公司", "技术", "经济", "政府",
    "法律", "出口法规", "社会", "政治", "军事", "游戏", "科技", "投资", "安全",
    "发展", "改革", "合作", "增长", "下降", "问题", "报道", "新闻", "媒体", "网络",
    "手机", "电脑", "软件", "硬件", "应用", "平台", "用户", "数据", "系统", "常规赛",
}

_HOLLOW_FILLER_RE = re.compile(
    r"^(?:未来(?:几周|几个月|一段时间内?)?[，,]?)?.{0,36}(?:将成为(?:观察|关注)重点|将成为关注焦点|将受到关注|值得关注|可能受到关注|需关注相关.{0,12}|引发(?:了)?(?:广泛|社会|市场|行业)?关注|反映了.{0,20}(?:紧张局势|关注|趋势))[。.]?$"
)


def smart_tldr_fallback(text, max_len=64):
    """Strip wire datelines and cut cleanly at sentence boundaries instead of mid-phrase."""
    s = (text or "").strip()
    s = re.sub(r"^[（(](?:中央社|中新网|中新社|新华社|德国之声中文网|法新社|路透社)[^）)]{0,28}[）)]\s*", "", s)
    s = re.sub(r"^(?:中新网|中新社|新华社)\S{1,10}\d{1,2}月\d{1,2}日电(?:\s*[（(][^）)]{0,18}[）)])?\s*", "", s)
    s = re.sub(r"^IT之家\s*\d{1,2}\s*月\s*\d{1,2}\s*日消息[，,]\s*", "", s)
    s = s.strip()
    if len(s) <= max_len:
        return s
    for end_idx in range(min(len(s) - 1, max_len), 20, -1):
        if s[end_idx] in "。！？.!?":
            return s[: end_idx + 1]
    for end_idx in range(min(len(s) - 1, max_len), 22, -1):
        if s[end_idx] in "，；,;":
            return s[:end_idx] + "…"
    return s[: max_len - 1] + "…"


def filter_article_terms(terms, corpus_text=""):
    """Keep only genuinely informative, context-relevant terms; drop English mismatches and childish/trivial entries."""
    if not isinstance(terms, list):
        return []
    cleaned = []
    seen = set()
    corpus = corpus_text or ""
    for item in terms:
        if not isinstance(item, dict):
            continue
        term = (item.get("term") or "").strip()
        summary = (item.get("summary") or "").strip()
        analogy = (item.get("analogy") or "").strip()
        impact = (item.get("impact") or "").strip()
        if not term or len(term) < 2 or len(term) > 22 or not summary:
            continue
        if term in _TRIVIAL_TERMS or term.lower() in seen:
            continue
        # Drop multi-word pure English terms that never appear in the Chinese article body
        if re.match(r"^[A-Za-z][A-Za-z0-9\s\-/]+$", term) and " " in term and term.lower() not in corpus.lower():
            continue
        # Drop low-effort / inappropriate analogies
        if any(bad in analogy for bad in ("黑人就打他", "这是不对的", "学生的成绩单")):
            continue
        if impact.startswith("此词用于描述") and len(summary) <= 8:
            continue
        seen.add(term.lower())
        cleaned.append(
            {
                "term": term,
                "category": (item.get("category") or "专业词条").strip()[:10],
                "summary": summary[:60],
                "analogy": analogy[:85],
                "impact": impact[:75],
            }
        )
        if len(cleaned) >= 3:
            break
    return cleaned


def clean_hollow_analysis(text):
    """Return empty string for low-information AI filler so the UI omits empty boilerplate boxes."""
    s = (text or "").strip()
    if not s:
        return ""
    if len(s) <= 44 and _HOLLOW_FILLER_RE.match(s):
        return ""
    return s


def parse_pub_datetime(raw):
    now = datetime.datetime.now(CST)
    if not raw:
        return now
    try:
        dt = email.utils.parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.astimezone(CST)
    except Exception:
        pass
    try:
        iso = raw.replace("Z", "+00:00")
        dt = datetime.datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.astimezone(CST)
    except Exception:
        return now


def parse_pub_date(raw):
    return parse_pub_datetime(raw).strftime("%m-%d %H:%M")


def parse_rss_items(xml_bytes, source_name, source_tier, category, lang, origin_tag, limit=3):
    items = []
    root = ET.fromstring(xml_bytes)

    def local_tag(tag):
        return tag.split("}", 1)[-1] if "}" in tag else tag

    entries = root.findall(".//item")
    is_atom = False
    if not entries:
        entries = [el for el in root.iter() if local_tag(el.tag) == "entry"]
        is_atom = True

    for entry in entries:
        title = ""
        link = ""
        desc = ""
        full_html = ""
        pub = ""
        for child in entry:
            tag = local_tag(child.tag)
            if tag == "title" and not title:
                title = strip_html(child.text or "")
            elif tag == "link":
                if is_atom:
                    href = child.attrib.get("href", "")
                    rel = child.attrib.get("rel", "alternate")
                    if href and (rel == "alternate" or not link):
                        link = href.strip()
                elif not link and child.text:
                    link = child.text.strip()
            elif tag == "encoded" and (child.text or "").strip():
                full_html = child.text or ""
            elif tag in ("description", "summary", "content"):
                raw_c = child.text or ""
                if len(raw_c) > len(full_html):
                    full_html = raw_c
                if not desc:
                    desc = strip_html(raw_c)
            elif tag in ("pubDate", "published", "updated") and not pub:
                pub = (child.text or "").strip()

        if not title or not link:
            continue
        if len(title) < 6:
            continue
        # Skip routine lottery draw notices
        if any(noise in title for noise in ("今彩539", "大樂透", "威力彩", "頭獎1注", "開獎號碼")):
            continue

        # Reroute ChinaNews sports stories out of politics into entertainment
        eff_cat = category
        if eff_cat == "politics" and ("/ty/" in link or any(sk in title for sk in _SPORTS_REROUTE_KEYS)):
            eff_cat = "entertainment"
        is_soft = any(sf in title for sf in _SOFT_FEATURE_KEYS)

        aid = hashlib.md5(f"{source_name}:{title}".encode("utf-8")).hexdigest()[:12]
        region_zh, lat, lon = infer_geo(f"{title} {desc}", eff_cat, origin_tag)
        pub_dt = parse_pub_datetime(pub)
        rss_full = html_to_paragraphs(full_html, title_hint=title)
        items.append(
            {
                "id": aid,
                "category": eff_cat,
                "source": source_name,
                "source_tier": source_tier,
                "origin_tag": origin_tag,
                "lang": lang,
                "url": link,
                "published_cst": pub_dt.strftime("%m-%d %H:%M"),
                "published_date": pub_dt.strftime("%Y-%m-%d"),
                "published_ts": int(pub_dt.timestamp()),
                "region_zh": region_zh,
                "lat": lat,
                "lon": lon,
                "title_en": title,
                "summary_en": desc[:520],
                "full_text_raw": rss_full if len(rss_full) >= 180 else desc,
                "is_unverified": False,
                "is_soft_feature": is_soft,
                "signal_type": "official",
                "signal_label": "",
            }
        )
        if len(items) >= limit:
            break
    return items


def _fetch_one_feed(args):
    cat, source_name, source_tier, url, lang, origin_tag = args
    try:
        raw = http_get(url, timeout=10)
        return (cat, source_name, parse_rss_items(raw, source_name, source_tier, cat, lang, origin_tag, limit=3), True)
    except Exception as e:
        print(f"[WARN] RSS failed ({source_name}): {e}", file=sys.stderr)
        return (cat, source_name, [], False)


def fetch_all_news(per_cat=10):
    tasks = []
    for cat, feed_list in FEEDS.items():
        for source_name, source_tier, url, lang, origin_tag in feed_list:
            tasks.append((cat, source_name, source_tier, url, lang, origin_tag))

    per_cat_buckets = {cat: [] for cat in FEEDS}
    active_sources = set()

    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
        for cat, source_name, parsed, ok in ex.map(_fetch_one_feed, tasks):
            if ok and parsed:
                active_sources.add(source_name)
                per_cat_buckets[cat].append(parsed)

    collected = []
    seen_titles = set()
    for cat in FEEDS:
        buckets = per_cat_buckets[cat]
        cat_items = []
        idx = 0
        while len(cat_items) < per_cat and buckets:
            progressed = False
            for b in buckets:
                if idx < len(b):
                    progressed = True
                    it = b[idx]
                    key = re.sub(r"\W+", "", it["title_en"].lower())[:36]
                    if key not in seen_titles:
                        seen_titles.add(key)
                        cat_items.append(it)
                        if len(cat_items) >= per_cat:
                            break
            if not progressed:
                break
            idx += 1
        for rank, it in enumerate(cat_items):
            it["featured"] = rank < 3
        collected.extend(cat_items)

    return collected, len(active_sources), sum(len(v) for v in FEEDS.values())


# ---------------------------------------------------------------------------
# Unverified Early-Signal Fetchers (Polymarket, OSINT TG/Bluesky, Rumors, Anomalies)
# ---------------------------------------------------------------------------

_PROMO_NOISE = (
    "save $", "% off", "promo code", "sponsored", "giveaway", "join our",
    "subscribe to our", "amazon.com", "bestbuy.com", "preorder now", "affiliate",
)

_MILITARY_HINTS = (
    "missile", "airstrike", "drone", "idf", "nato", "navy", "troops", "army",
    "strike", "military", "warship", "artillery", "fighter jet", "f-16", "f-35",
    "defense", "pentagon", "ceasefire", "hezbollah", "houthi", "ukraine", "gaza",
)


def _infer_signal_category(text, default_cat):
    low = (text or "").lower()
    if default_cat == "military":
        if not any(k in low for k in _MILITARY_HINTS) and any(
            k in low for k in ("election", "president", "parliament", "tariff", "minister", "senate", "eu ", "le pen", "trump")
        ):
            return "politics"
    return default_cat


def _fetch_one_signal_rss(args):
    cat, source_name, source_tier, url, lang, origin_tag, sig_type = args
    items = []
    try:
        raw = http_get(url, timeout=10)
        root = ET.fromstring(raw)

        def local_tag(tag):
            return tag.split("}", 1)[-1] if "}" in tag else tag

        entries = root.findall(".//item")
        is_atom = False
        if not entries:
            entries = [el for el in root.iter() if local_tag(el.tag) == "entry"]
            is_atom = True

        now_ts = int(time.time())
        for entry in entries:
            title = ""
            link = ""
            desc = ""
            pub = ""
            for child in entry:
                tag = local_tag(child.tag)
                if tag == "title" and not title:
                    title = strip_html(child.text or "")
                elif tag == "link":
                    if is_atom:
                        href = child.attrib.get("href", "")
                        if href and (child.attrib.get("rel", "alternate") == "alternate" or not link):
                            link = href.strip()
                    elif not link and child.text:
                        link = child.text.strip()
                elif tag in ("description", "summary", "content") and not desc:
                    desc = strip_html(child.text or "")
                elif tag in ("pubDate", "published", "updated") and not pub:
                    pub = (child.text or "").strip()

            if not link:
                continue
            # Bluesky RSS often leaves <title> empty and puts full post text in <description>
            if (not title or len(title) < 10) and desc:
                first_sent = re.split(r"(?<=[.!?])\s+|\n", desc.strip(), maxsplit=1)[0]
                title = (first_sent if len(first_sent) >= 18 else desc)[:110].strip()
            if not title or len(title) < 18:
                continue
            if title.startswith("@") or title.startswith("RT "):
                continue
            combo_low = f"{title} {desc}".lower()
            if any(noise in combo_low for noise in _PROMO_NOISE):
                continue

            pub_dt = parse_pub_datetime(pub)
            pub_ts = int(pub_dt.timestamp())
            if now_ts - pub_ts > ACTIVE_WINDOW_HOURS * 3600:
                continue

            eff_cat = _infer_signal_category(f"{title} {desc}", cat)
            region_zh, lat, lon = infer_geo(f"{title} {desc}", eff_cat, origin_tag)
            aid = hashlib.md5(f"sig:{source_name}:{title[:80]}".encode("utf-8")).hexdigest()[:12]
            items.append(
                {
                    "id": aid,
                    "category": eff_cat,
                    "source": source_name,
                    "source_tier": source_tier,
                    "origin_tag": origin_tag,
                    "lang": lang,
                    "url": link,
                    "published_cst": pub_dt.strftime("%m-%d %H:%M"),
                    "published_date": pub_dt.strftime("%Y-%m-%d"),
                    "published_ts": pub_ts,
                    "region_zh": region_zh,
                    "lat": lat,
                    "lon": lon,
                    "title_en": title[:140],
                    "summary_en": (desc or title)[:520],
                    "is_unverified": True,
                    "signal_type": sig_type,
                    "signal_label": SIGNAL_LABELS.get(sig_type, "传闻风声 · 未经证实"),
                }
            )
            if len(items) >= 3:
                break
        return (source_name, items, bool(items))
    except Exception as e:
        print(f"[WARN] Signal RSS failed ({source_name}): {e}", file=sys.stderr)
        return (source_name, [], False)


def _fetch_one_telegram(args):
    source_name, source_tier, handle, default_cat, sig_type = args
    items = []
    try:
        html_text = http_get(f"https://t.me/s/{handle}", timeout=10).decode("utf-8", "ignore")
        blocks = re.findall(
            r'<div class="tgme_widget_message_wrap[^>]*>.*?(?=<div class="tgme_widget_message_wrap|$)',
            html_text,
            re.S,
        )
        now_ts = int(time.time())
        for blk in reversed(blocks):
            m_post = re.search(r'data-post="([^"]+)"', blk)
            m_time = re.search(r'<time datetime="([^"]+)"', blk)
            m_text = re.search(r'<div class="tgme_widget_message_text[^>]*>(.*?)</div>', blk, re.S)
            if not m_post or not m_text:
                continue
            raw_txt = re.sub(r"<br\s*/?>", "\n", m_text.group(1), flags=re.I)
            clean_txt = strip_html(raw_txt)
            # Drop channel handle footers like "@ClashReport" or "Subscribe to @OSINTdefender"
            clean_txt = _strip_inline_noise(re.sub(r"@\w+\s*$", "", clean_txt).strip())
            if len(clean_txt) < 55:
                continue
            low = clean_txt.lower()
            if any(noise in low for noise in _PROMO_NOISE) or "t.me/" in low:
                continue

            pub_dt = parse_pub_datetime(m_time.group(1) if m_time else "")
            pub_ts = int(pub_dt.timestamp())
            if now_ts - pub_ts > ACTIVE_WINDOW_HOURS * 3600:
                continue

            first_line = re.split(r"(?<=[.!?])\s+|\n", clean_txt, maxsplit=1)[0]
            title = (first_line if 20 <= len(first_line) <= 130 else clean_txt[:115]).strip()
            eff_cat = _infer_signal_category(clean_txt, default_cat)
            region_zh, lat, lon = infer_geo(clean_txt, eff_cat, "国际")
            post_id = m_post.group(1)
            aid = hashlib.md5(f"tg:{post_id}".encode("utf-8")).hexdigest()[:12]
            items.append(
                {
                    "id": aid,
                    "category": eff_cat,
                    "source": source_name,
                    "source_tier": source_tier,
                    "origin_tag": "国际",
                    "lang": "en",
                    "url": f"https://t.me/{post_id}",
                    "published_cst": pub_dt.strftime("%m-%d %H:%M"),
                    "published_date": pub_dt.strftime("%Y-%m-%d"),
                    "published_ts": pub_ts,
                    "region_zh": region_zh,
                    "lat": lat,
                    "lon": lon,
                    "title_en": title,
                    "summary_en": clean_txt[:520],
                    "is_unverified": True,
                    "signal_type": sig_type,
                    "signal_label": SIGNAL_LABELS.get(sig_type, "开源情报 · 待核实"),
                }
            )
            if len(items) >= 2:
                break
        return (source_name, items, bool(items))
    except Exception as e:
        print(f"[WARN] Telegram channel failed ({source_name}): {e}", file=sys.stderr)
        return (source_name, [], False)


def fetch_polymarket_signals(limit=8):
    """Fetch high-volume non-sports Polymarket prediction markets as early odds signals."""
    items = []
    skip_tags = {
        "sports", "esports", "nba", "nfl", "cfb", "nhl", "mlb", "soccer", "ufc",
        "tennis", "dota 2", "cs2", "league of legends", "valorant", "hide from new",
        "recurring", "hit price", "up or down", "ncaab", "college basketball", "golf",
    }
    try:
        url = "https://gamma-api.polymarket.com/events?active=true&closed=false&limit=40&order=volume24hr&ascending=false"
        events = json.loads(http_get(url, timeout=11, accept="application/json, */*").decode("utf-8", "ignore"))
        now_cst = datetime.datetime.now(CST)
        now_ts = int(now_cst.timestamp())

        for ev in events:
            title = (ev.get("title") or "").strip()
            slug = ev.get("slug") or ""
            vol24 = float(ev.get("volume24hr") or 0)
            if not title or vol24 < 60000:
                continue
            tags = [str(t.get("label") or "").lower() for t in (ev.get("tags") or [])]
            tag_set = set(tags)
            if tag_set & skip_tags:
                continue
            low_title = title.lower()
            if any(k in low_title for k in (" vs. ", " vs ", "bo3", "bo5", "nba ", "nfl ", "what price will bitcoin hit on ", "what price will ethereum hit on ")):
                continue

            # Extract top active market odds & 24h move (prefer non-settled odds between 2% and 98%)
            mkts = [m for m in (ev.get("markets") or []) if m.get("active") and not m.get("closed")]
            candidates = []
            for m in mkts[:18]:
                try:
                    prices_raw = m.get("outcomePrices")
                    prices = json.loads(prices_raw) if isinstance(prices_raw, str) else (prices_raw or [])
                    if not prices:
                        continue
                    p_yes = float(prices[0])
                    chg = float(m.get("oneDayPriceChange") or 0)
                    label = (m.get("groupItemTitle") or m.get("question") or "Yes").strip()
                    live_band = 0.02 <= p_yes <= 0.98
                    candidates.append((live_band, abs(chg), p_yes, chg, label))
                except Exception:
                    continue

            if not candidates:
                continue
            candidates.sort(key=lambda x: (x[0], round(x[1], 2), x[2]), reverse=True)
            _, _, best_prob, best_chg, best_label = candidates[0]

            # Map tags/title to World Pulse category
            if any(k in tag_set or k in low_title for k in ("geopolitics", "war", "iran", "ukraine", "israel", "gaza", "russia", "taiwan", "military", "strike", "ceasefire")):
                cat = "military"
            elif any(k in tag_set or k in low_title for k in ("ai", "openai", "anthropic", "deepseek", "gemini", "claude", "gpt", "grok", "llm", "agi", "nvidia")):
                cat = "ai"
            elif any(k in tag_set or k in low_title for k in ("fed", "fomc", "economy", "finance", "crypto", "bitcoin", "stocks", "tariff", "recession", "inflation", "interest rate", "ipo")):
                cat = "finance"
            elif any(k in tag_set or k in low_title for k in ("gaming", "gta", "nintendo", "playstation", "xbox")):
                cat = "gaming"
            elif any(k in tag_set or k in low_title for k in ("tech", "apple", "tesla", "spacex", "oscars", "pop culture", "science")):
                cat = "entertainment"
            else:
                cat = "politics"

            vol_str = f"${vol24 / 1e6:.2f}M" if vol24 >= 1e6 else f"${vol24 / 1e3:.0f}K"
            prob_pct = round(best_prob * 100, 1)
            chg_pct = round(best_chg * 100, 1)
            chg_str = f"{'+' if chg_pct >= 0 else ''}{chg_pct}%" if abs(chg_pct) >= 0.5 else "基本持平"
            desc_raw = strip_html(ev.get("description") or "")[:240]
            summary = (
                f"Polymarket prediction market alert (unverified market odds): '{title}'. "
                f"24h trading volume: {vol_str}. Highlighted outcome '{best_label}' trades at {prob_pct}% implied probability "
                f"(24h change: {chg_str}). Background: {desc_raw}"
            )
            region_zh, lat, lon = infer_geo(f"{title} {desc_raw}", cat, "国际")
            aid = hashlib.md5(f"poly:{slug or title}".encode("utf-8")).hexdigest()[:12]
            items.append(
                {
                    "id": aid,
                    "category": cat,
                    "source": "Polymarket 盘口",
                    "source_tier": "链上预测市场资金动向",
                    "origin_tag": "国际",
                    "lang": "en",
                    "url": f"https://polymarket.com/event/{slug}" if slug else "https://polymarket.com",
                    "published_cst": now_cst.strftime("%m-%d %H:%M"),
                    "published_date": now_cst.strftime("%Y-%m-%d"),
                    "published_ts": now_ts,
                    "region_zh": region_zh,
                    "lat": lat,
                    "lon": lon,
                    "title_en": f"Polymarket ({prob_pct}%, 24h {chg_str}): {title}",
                    "summary_en": summary[:520],
                    "is_unverified": True,
                    "signal_type": "prediction",
                    "signal_label": SIGNAL_LABELS["prediction"],
                }
            )
            if len(items) >= limit:
                break
    except Exception as e:
        print(f"[WARN] Polymarket fetch failed: {e}", file=sys.stderr)
    return items


def fetch_anomaly_signals():
    """Fetch objective technical/geophysical early-warning anomalies (IODA country outages + USGS M5.5+ quakes)."""
    items = []
    now_ts = int(time.time())

    # 1. IODA country-level severe internet outage alerts
    try:
        url = f"https://api.ioda.inetintel.cc.gatech.edu/v2/outages/alerts?from={now_ts - 86400}&until={now_ts}&limit=40"
        data = json.loads(http_get(url, timeout=10, accept="application/json, */*").decode("utf-8", "ignore")).get("data") or []
        seen_country = set()
        for al in data:
            ent = al.get("entity") or {}
            if ent.get("type") != "country":
                continue
            level = (al.get("level") or "").lower()
            if level not in ("critical", "warning"):
                continue
            cname = ent.get("name") or ent.get("code") or ""
            if not cname or cname in seen_country:
                continue
            seen_country.add(cname)
            ts = int(al.get("time") or now_ts)
            dt = datetime.datetime.fromtimestamp(ts, CST)
            ds = al.get("datasource") or "BGP/Active Probing"
            title = f"IODA Network Outage Alert ({level.upper()}): {cname} internet connectivity drop detected"
            summary = (
                f"Automated internet disruption anomaly reported by Georgia Tech IODA ({ds}) in {cname}. "
                f"Severity level: {level}. Sudden nationwide or regional connectivity drops can precede or accompany "
                f"infrastructure failures, severe weather, protests, or security incidents; official cause not yet confirmed."
            )
            region_zh, lat, lon = infer_geo(cname, "politics", "国际")
            aid = hashlib.md5(f"ioda:{cname}:{dt.strftime('%Y-%m-%d')}".encode("utf-8")).hexdigest()[:12]
            items.append(
                {
                    "id": aid,
                    "category": "politics",
                    "source": "IODA 断网监测",
                    "source_tier": "全球互联网中断预警系统",
                    "origin_tag": "国际",
                    "lang": "en",
                    "url": f"https://ioda.inetintel.cc.gatech.edu/country/{ent.get('code', '')}",
                    "published_cst": dt.strftime("%m-%d %H:%M"),
                    "published_date": dt.strftime("%Y-%m-%d"),
                    "published_ts": ts,
                    "region_zh": region_zh,
                    "lat": lat,
                    "lon": lon,
                    "title_en": title,
                    "summary_en": summary[:520],
                    "is_unverified": True,
                    "signal_type": "anomaly",
                    "signal_label": SIGNAL_LABELS["anomaly"],
                }
            )
            if len(items) >= 2:
                break
    except Exception as e:
        print(f"[WARN] IODA anomaly fetch failed: {e}", file=sys.stderr)

    # 2. USGS significant earthquakes within last 48h (M >= 5.5)
    try:
        url = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_week.geojson"
        feats = json.loads(http_get(url, timeout=10, accept="application/json, */*").decode("utf-8", "ignore")).get("features") or []
        quake_added = 0
        for f in feats:
            props = f.get("properties") or {}
            coords = (f.get("geometry") or {}).get("coordinates") or []
            mag = float(props.get("mag") or 0)
            ts_ms = int(props.get("time") or 0)
            ts = ts_ms // 1000
            if mag < 5.5 or (now_ts - ts) > ACTIVE_WINDOW_HOURS * 3600:
                continue
            place = props.get("place") or "Unknown region"
            dt = datetime.datetime.fromtimestamp(ts, CST)
            tsunami = "Tsunami advisory flagged." if props.get("tsunami") else "No immediate tsunami flag."
            depth = round(float(coords[2]), 1) if len(coords) >= 3 else 0
            title = f"USGS Significant Earthquake M{mag:.1f} detected near {place}"
            summary = (
                f"Automated geophysical alert from USGS: Magnitude {mag:.1f} earthquake at depth {depth} km near {place}. "
                f"{tsunami} Preliminary automated seismic parameters subject to revision; local damage assessments pending."
            )
            region_zh, lat, lon = infer_geo(place, "entertainment", "国际")
            if len(coords) >= 2:
                lon, lat = round(float(coords[0]), 2), round(float(coords[1]), 2)
            aid = hashlib.md5(f"usgs:{f.get('id') or title}".encode("utf-8")).hexdigest()[:12]
            items.append(
                {
                    "id": aid,
                    "category": "entertainment",
                    "source": "USGS 地震监测",
                    "source_tier": "美国地质调查局自动速报",
                    "origin_tag": "国际",
                    "lang": "en",
                    "url": props.get("url") or "https://earthquake.usgs.gov/",
                    "published_cst": dt.strftime("%m-%d %H:%M"),
                    "published_date": dt.strftime("%Y-%m-%d"),
                    "published_ts": ts,
                    "region_zh": region_zh,
                    "lat": lat,
                    "lon": lon,
                    "title_en": title,
                    "summary_en": summary[:520],
                    "is_unverified": True,
                    "signal_type": "anomaly",
                    "signal_label": SIGNAL_LABELS["anomaly"],
                }
            )
            quake_added += 1
            if quake_added >= 2:
                break
    except Exception as e:
        print(f"[WARN] USGS anomaly fetch failed: {e}", file=sys.stderr)

    return items


_HN_AI_HINTS = (
    "llm", "gpt", "claude", "gemini", "deepseek", "qwen", "llama", "openai", "anthropic",
    "hugging face", "huggingface", "ollama", "vllm", "diffusion", "transformer", "cuda",
    "neural", "agentic", "ai agent", "reasoning model", "machine learning", "ai ", " ai",
)


def fetch_hf_papers_signals(limit=3):
    """Fetch top community-upvoted AI research papers from Hugging Face Daily Papers API."""
    items = []
    try:
        raw = http_get("https://huggingface.co/api/daily_papers?limit=12", timeout=11, accept="application/json, */*").decode("utf-8", "ignore")
        papers = json.loads(raw) or []
        papers.sort(key=lambda x: int((x.get("paper") or {}).get("upvotes") or 0), reverse=True)
        for row in papers:
            p = row.get("paper") or {}
            pid = p.get("id") or ""
            title = (row.get("title") or p.get("title") or "").strip()
            summary = strip_html(row.get("summary") or p.get("summary") or "")
            upvotes = int(p.get("upvotes") or 0)
            if not pid or not title:
                continue
            pub_dt = parse_pub_datetime(row.get("publishedAt") or p.get("publishedAt") or "")
            aid = hashlib.md5(f"hfpaper:{pid}".encode("utf-8")).hexdigest()[:12]
            region_zh, lat, lon = infer_geo(f"{title} {summary}", "ai", "国际")
            items.append(
                {
                    "id": aid,
                    "category": "ai",
                    "source": "HF Daily Papers",
                    "source_tier": "Hugging Face 社区热门前沿论文",
                    "origin_tag": "国际",
                    "lang": "en",
                    "url": f"https://huggingface.co/papers/{pid}",
                    "published_cst": pub_dt.strftime("%m-%d %H:%M"),
                    "published_date": pub_dt.strftime("%Y-%m-%d"),
                    "published_ts": int(pub_dt.timestamp()),
                    "region_zh": region_zh,
                    "lat": lat,
                    "lon": lon,
                    "title_en": title[:140],
                    "summary_en": f"Trending AI paper on Hugging Face ({upvotes} upvotes, arXiv:{pid}): {summary}"[:520],
                    "is_unverified": True,
                    "signal_type": "paper",
                    "signal_label": SIGNAL_LABELS["paper"],
                }
            )
            if len(items) >= limit:
                break
    except Exception as e:
        print(f"[WARN] HF Daily Papers fetch failed: {e}", file=sys.stderr)
    return items


def fetch_hackernews_signals(limit=4):
    """Fetch high-score stories directly from official Hacker News Firebase API (routing AI posts to ai channel)."""
    items = []
    try:
        ids = json.loads(
            http_get("https://hacker-news.firebaseio.com/v0/topstories.json", timeout=10, accept="application/json, */*").decode("utf-8", "ignore")
        )[:22]

        def _get_item(hid):
            try:
                return json.loads(
                    http_get(f"https://hacker-news.firebaseio.com/v0/item/{hid}.json", timeout=8, accept="application/json, */*").decode("utf-8", "ignore")
                )
            except Exception:
                return None

        now_ts = int(time.time())
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
            stories = [s for s in ex.map(_get_item, ids) if s and s.get("type") == "story"]

        stories.sort(key=lambda s: int(s.get("score") or 0), reverse=True)
        for st in stories:
            score = int(st.get("score") or 0)
            title = (st.get("title") or "").strip()
            ts = int(st.get("time") or now_ts)
            if score < 160 or not title or (now_ts - ts) > ACTIVE_WINDOW_HOURS * 3600:
                continue
            hn_url = f"https://news.ycombinator.com/item?id={st.get('id')}"
            ext_url = st.get("url") or hn_url
            comments = int(st.get("descendants") or 0)
            dt = datetime.datetime.fromtimestamp(ts, CST)
            low_t = f" {title.lower()} "
            eff_cat = "ai" if any(k in low_t for k in _HN_AI_HINTS) else "entertainment"
            region_zh, lat, lon = infer_geo(title, eff_cat, "国际")
            aid = hashlib.md5(f"hn:{st.get('id')}".encode("utf-8")).hexdigest()[:12]
            items.append(
                {
                    "id": aid,
                    "category": eff_cat,
                    "source": "Hacker News 热议",
                    "source_tier": "硅谷一线工程师爆料与讨论",
                    "origin_tag": "国际",
                    "lang": "en",
                    "url": ext_url,
                    "published_cst": dt.strftime("%m-%d %H:%M"),
                    "published_date": dt.strftime("%Y-%m-%d"),
                    "published_ts": ts,
                    "region_zh": region_zh,
                    "lat": lat,
                    "lon": lon,
                    "title_en": title[:140],
                    "summary_en": f"Trending on Hacker News ({score} points, {comments} comments): {title}. Discussion thread: {hn_url}",
                    "is_unverified": True,
                    "signal_type": "rumor",
                    "signal_label": SIGNAL_LABELS["rumor"],
                }
            )
            if len(items) >= limit:
                break
    except Exception as e:
        print(f"[WARN] Hacker News API fetch failed: {e}", file=sys.stderr)
    return items


def fetch_all_signals(per_cat=4):
    """Concurrently collect unverified early signals across all classes, balanced per category."""
    rss_tasks = []
    for cat, feed_list in SIGNAL_RSS_FEEDS.items():
        for row in feed_list:
            rss_tasks.append((cat, *row))

    raw_items = []
    active_signal_sources = set()

    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        fut_poly = ex.submit(fetch_polymarket_signals, 8)
        fut_anom = ex.submit(fetch_anomaly_signals)
        fut_hn = ex.submit(fetch_hackernews_signals, 4)
        fut_hf = ex.submit(fetch_hf_papers_signals, 3)
        fut_rss = [ex.submit(_fetch_one_signal_rss, t) for t in rss_tasks]
        fut_tg = [ex.submit(_fetch_one_telegram, t) for t in TELEGRAM_SIGNAL_CHANNELS]

        for it in fut_poly.result():
            active_signal_sources.add(it["source"])
            raw_items.append(it)
        for it in fut_anom.result():
            active_signal_sources.add(it["source"])
            raw_items.append(it)
        for it in fut_hn.result():
            active_signal_sources.add(it["source"])
            raw_items.append(it)
        for it in fut_hf.result():
            active_signal_sources.add(it["source"])
            raw_items.append(it)
        for f in fut_rss:
            src, parsed, ok = f.result()
            if ok:
                active_signal_sources.add(src)
                raw_items.extend(parsed)
        for f in fut_tg:
            src, parsed, ok = f.result()
            if ok:
                active_signal_sources.add(src)
                raw_items.extend(parsed)

    # Group by category, preserve source diversity (round-robin by source), newest first
    by_cat_src = {c: {} for c in FEEDS}
    for it in sorted(raw_items, key=lambda x: x.get("published_ts", 0), reverse=True):
        c = it.get("category")
        if c not in by_cat_src:
            continue
        by_cat_src[c].setdefault(it["source"], []).append(it)

    selected = []
    seen_keys = set()
    for c in FEEDS:
        src_buckets = list(by_cat_src[c].values())
        cat_out = []
        idx = 0
        while len(cat_out) < per_cat and src_buckets:
            progressed = False
            for b in src_buckets:
                if idx < len(b):
                    progressed = True
                    it = b[idx]
                    k = re.sub(r"\W+", "", (it.get("title_en") or "").lower())[:36]
                    if k not in seen_keys:
                        seen_keys.add(k)
                        cat_out.append(it)
                        if len(cat_out) >= per_cat:
                            break
            if not progressed:
                break
            idx += 1
        selected.extend(cat_out)

    total_sig_sources = sum(len(v) for v in SIGNAL_RSS_FEEDS.values()) + len(TELEGRAM_SIGNAL_CHANNELS) + 4
    return selected, len(active_signal_sources), total_sig_sources


def _fetch_one_fulltext(article):
    """Fetch complete article text from its source URL when RSS only provided a short blurb."""
    url = article.get("url") or ""
    existing = sanitize_article_text((article.get("full_text_raw") or article.get("summary_en") or "").strip())
    # Skip short-form native feeds (Telegram, Bluesky, Polymarket, IODA, USGS, HF Papers) or articles already carrying structured multi-paragraph text
    if not url or any(h in url for h in ("t.me/", "bsky.app/", "polymarket.com/", "ioda.inetintel", "earthquake.usgs.gov", "huggingface.co/papers/")):
        return existing
    if len(existing) >= 650 and "\n\n" in existing:
        return existing
    try:
        raw_bytes = http_get(url, timeout=11, accept="text/html,application/xhtml+xml,*/*")[:2500000]
        extracted = extract_full_article_from_html(raw_bytes, title_hint=article.get("title_en") or article.get("title_zh") or "")
        if extracted and (("\n\n" in extracted and "\n\n" not in existing and len(extracted) >= 200) or len(extracted) > len(existing) + 80):
            return extracted
    except Exception:
        pass
    return existing


def fetch_full_texts(articles, existing_cache=None):
    """Concurrently enrich articles with complete unabridged source text (skipping cached full translations)."""
    existing_cache = existing_cache or {}
    targets = []
    for a in articles:
        prev = existing_cache.get(a["id"])
        if prev and prev.get("has_full_text") and len(prev.get("full_text_zh") or "") >= 280:
            a["full_text_zh"] = prev["full_text_zh"]
            a["has_full_text"] = True
            continue
        targets.append(a)

    if not targets:
        return 0

    fetched_ok = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
        results = list(ex.map(_fetch_one_fulltext, targets))
    for a, full_txt in zip(targets, results):
        a["full_text_raw"] = full_txt
        if len(full_txt) >= 260:
            fetched_ok += 1
    return fetched_ok


def fetch_markets():
    quotes = []
    for name, symbol, decimals in MARKET_SYMBOLS:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?interval=1d&range=5d"
        try:
            data = json.loads(http_get(url, timeout=9).decode("utf-8"))
            res0 = data["chart"]["result"][0]
            meta = res0["meta"]
            price = meta.get("regularMarketPrice")
            prev = meta.get("chartPreviousClose") or meta.get("previousClose")
            if price is None:
                continue
            closes = (res0.get("indicators", {}).get("quote", [{}])[0].get("close")) or []
            spark = [round(float(v), max(decimals, 2)) for v in closes if isinstance(v, (int, float))]
            if not spark or abs(spark[-1] - float(price)) > 1e-6:
                spark.append(round(float(price), max(decimals, 2)))
            spark = spark[-6:]
            chg_pct = ((price - prev) / prev * 100.0) if prev else 0.0
            fmt_price = f"{price:,.{decimals}f}"
            quotes.append(
                {
                    "name": name,
                    "symbol": symbol,
                    "price": fmt_price,
                    "change_pct": round(chg_pct, 2),
                    "sparkline": spark,
                }
            )
        except Exception as e:
            print(f"[WARN] Market failed ({symbol}): {e}", file=sys.stderr)
    return quotes


def fetch_earth_snapshot():
    snapshot = {"wildfires": [], "volcanoes": [], "storms": [], "floods": [], "earthquakes": []}
    now_dt = datetime.datetime.now(datetime.timezone.utc)

    # 1. NASA EONET (Wildfires, Severe Storms, Volcanoes)
    try:
        eonet = json.loads(
            http_get("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=90", timeout=14, accept="application/json, */*").decode("utf-8")
        )
        for ev in eonet.get("events", []):
            cats = [c.get("id") for c in ev.get("categories", [])]
            geoms = ev.get("geometry", [])
            if not geoms:
                continue
            coords = geoms[-1].get("coordinates")
            if not coords or len(coords) < 2 or not isinstance(coords[0], (int, float)):
                continue
            title_str = ev.get("title", "自然事件")
            low_title = title_str.lower()
            ev_date = (geoms[-1].get("date") or "")[:10]
            ev_sources = ev.get("sources") or []
            ev_url = (ev_sources[0].get("url") if ev_sources else "") or ev.get("link") or ""
            age_days = 0
            if ev_date:
                try:
                    ev_dt = datetime.datetime.strptime(ev_date, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc)
                    age_days = (now_dt - ev_dt).days
                except Exception:
                    age_days = 0
            item = {
                "title": title_str,
                "lon": round(float(coords[0]), 2),
                "lat": round(float(coords[1]), 2),
                "date": ev_date,
                "source": "NASA EONET",
                "url": ev_url,
            }
            if "wildfires" in cats:
                # Filter out routine prescribed burns and stale fires older than 10 days
                if age_days > 10:
                    continue
                if "prescribed" in low_title or "controlled burn" in low_title or re.search(r"\brx\b", low_title):
                    continue
                clean_loc = re.sub(r"^(?:Wildfire|RX|Prescribed)\s*[-–:]?\s*", "", title_str, flags=re.I).strip()
                item["title_zh"] = f"近期野火 · {clean_loc}"
                if len(snapshot["wildfires"]) < 14:
                    snapshot["wildfires"].append(item)
            elif "volcanoes" in cats:
                if age_days > 45:
                    continue
                item["title_zh"] = f"火山活动 · {title_str}"
                if len(snapshot["volcanoes"]) < 10:
                    snapshot["volcanoes"].append(item)
            elif "severeStorms" in cats:
                if age_days > 14:
                    continue
                item["title_zh"] = f"强风暴 · {title_str}"
                snapshot["storms"].append(item)
    except Exception as e:
        print(f"[WARN] NASA EONET fetch failed: {e}", file=sys.stderr)

    # 2. GDACS (UN/EU Global Disaster Alert: Typhoons/Tropical Cyclones, Floods, Volcanoes)
    try:
        gdacs_url = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC,FL,VO&alertlevel=Green;Orange;Red"
        gdacs = json.loads(http_get(gdacs_url, timeout=14, accept="application/json, */*").decode("utf-8", "ignore"))
        alert_rank = {"Red": 3, "Orange": 2, "Green": 1}
        alert_zh = {"Red": "红警", "Orange": "橙警", "Green": "监测"}
        seen_storm = {s["title"].lower()[:24] for s in snapshot["storms"]}
        seen_volc = {v["title"].lower()[:20] for v in snapshot["volcanoes"]}
        flood_candidates = []
        storm_candidates = []

        for feat in gdacs.get("features", []):
            props = feat.get("properties") or {}
            coords = (feat.get("geometry") or {}).get("coordinates") or []
            if len(coords) < 2 or not isinstance(coords[0], (int, float)):
                continue
            etype = props.get("eventtype")
            lvl = props.get("alertlevel") or "Green"
            name = re.sub(r"\s+", " ", (props.get("name") or "").strip())
            country = (props.get("country") or "").strip()
            from_date = (props.get("fromdate") or "")[:10]
            to_date = (props.get("todate") or from_date)[:10]

            # Keep recent events (last 20 days) or high-alert active events
            age_days = 0
            try:
                ref_dt = datetime.datetime.strptime(to_date or from_date, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc)
                age_days = (now_dt - ref_dt).days
            except Exception:
                age_days = 0
            max_age = 45 if etype == "VO" else 18
            if age_days > max_age and lvl == "Green":
                continue

            badge = alert_zh.get(lvl, "监测")
            type_cn = {"TC": "台风/气旋", "FL": "洪水预警", "VO": "火山活动"}.get(etype, "灾害监测")
            label = f"[{badge}] {type_cn} · {name}" + (f" ({country})" if country and country.lower() not in name.lower() else "")
            ev_url = (props.get("url") or {}).get("report") or ""
            if not ev_url and props.get("eventid") and etype:
                ev_url = f"https://www.gdacs.org/report.aspx?eventid={props['eventid']}&eventtype={etype}"
            item = {
                "title": label,
                "title_zh": label,
                "alert": lvl,
                "alert_zh": badge,
                "lon": round(float(coords[0]), 2),
                "lat": round(float(coords[1]), 2),
                "date": from_date,
                "source": "GDACS",
                "url": ev_url,
            }
            if etype == "TC":
                key = name.lower()[:24]
                if key not in seen_storm:
                    seen_storm.add(key)
                    storm_candidates.append((alert_rank.get(lvl, 1), to_date, item))
            elif etype == "FL":
                flood_candidates.append((alert_rank.get(lvl, 1), to_date, item))
            elif etype == "VO":
                key = name.lower()[:20]
                if key not in seen_volc and len(snapshot["volcanoes"]) < 10:
                    seen_volc.add(key)
                    snapshot["volcanoes"].append(item)

        storm_candidates.sort(key=lambda x: (x[0], x[1]), reverse=True)
        for _, _, it in storm_candidates:
            if len(snapshot["storms"]) >= 12:
                break
            snapshot["storms"].append(it)

        flood_candidates.sort(key=lambda x: (x[0], x[1]), reverse=True)
        seen_fl_country = set()
        for _, _, it in flood_candidates:
            ck = it["title"].split("in ")[-1][:18].lower()
            if ck in seen_fl_country and it.get("alert") == "Green":
                continue
            seen_fl_country.add(ck)
            snapshot["floods"].append(it)
            if len(snapshot["floods"]) >= 12:
                break
    except Exception as e:
        print(f"[WARN] GDACS fetch failed: {e}", file=sys.stderr)

    # 3. USGS M4.5+ Earthquakes (past 24h)
    try:
        usgs = json.loads(
            http_get(
                "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson", timeout=14, accept="application/json, */*"
            ).decode("utf-8")
        )
        for f in usgs.get("features", [])[:25]:
            coords = f.get("geometry", {}).get("coordinates", [])
            props = f.get("properties", {})
            if len(coords) >= 2:
                mag = props.get("mag", "?")
                place = props.get("place", "")
                snapshot["earthquakes"].append(
                    {
                        "title": f"M{mag} {place}",
                        "title_zh": f"{mag} 级地震 · {place}",
                        "mag": mag,
                        "lon": round(float(coords[0]), 2),
                        "lat": round(float(coords[1]), 2),
                        "source": "USGS",
                        "url": props.get("url") or "",
                    }
                )
    except Exception as e:
        print(f"[WARN] USGS fetch failed: {e}", file=sys.stderr)

    return snapshot


_TRADITIONAL_ZH_RE = re.compile(
    r"[臺臺灣國會經濟體軍機際發電點車開關門問學實業廣東華視訊網說這個們與為時進動對於後從將應當現無氣長頭聲畫館鐵廠區變壓線條網聯處總報導採訪強調預計續寫]"
)


def _contains_traditional_zh(text):
    """Detect whether Chinese text contains enough Traditional Chinese characters to warrant Trad->Simp conversion."""
    if not text:
        return False
    return len(_TRADITIONAL_ZH_RE.findall(text[:2500])) >= 4


def detect_llm_configs():
    """Return ordered list of ALL configured LLM providers so runtime calls automatically fail over on 400/429/errors."""
    cfgs = []
    if os.environ.get("GEMINI_API_KEY"):
        cfgs.append({
            "name": "gemini",
            "provider": "gemini",
            "api_key": os.environ["GEMINI_API_KEY"].strip(),
            "model": os.environ.get("GEMINI_MODEL", "gemini-2.5-flash").strip(),
        })
    if os.environ.get("SILICONFLOW_API_KEY"):
        cfgs.append({
            "name": "siliconflow",
            "provider": "openai",
            "api_key": os.environ["SILICONFLOW_API_KEY"].strip(),
            "base_url": "https://api.siliconflow.cn/v1",
            "model": os.environ.get("SILICONFLOW_MODEL", "Qwen/Qwen2.5-7B-Instruct").strip(),
        })
    if os.environ.get("ZHIPU_API_KEY"):
        cfgs.append({
            "name": "zhipu",
            "provider": "openai",
            "api_key": os.environ["ZHIPU_API_KEY"].strip(),
            "base_url": "https://open.bigmodel.cn/api/paas/v4",
            "model": os.environ.get("ZHIPU_MODEL", "glm-4-flash").strip(),
        })
    if os.environ.get("GROQ_API_KEY"):
        cfgs.append({
            "name": "groq",
            "provider": "openai",
            "api_key": os.environ["GROQ_API_KEY"].strip(),
            "base_url": "https://api.groq.com/openai/v1",
            "model": os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile").strip(),
        })
    if os.environ.get("LLM_API_KEY") and os.environ.get("LLM_BASE_URL"):
        cfgs.append({
            "name": "custom",
            "provider": "openai",
            "api_key": os.environ["LLM_API_KEY"].strip(),
            "base_url": os.environ["LLM_BASE_URL"].strip().rstrip("/"),
            "model": os.environ.get("LLM_MODEL", "gpt-4o-mini").strip(),
        })
    return cfgs


def detect_llm_config():
    cfgs = detect_llm_configs()
    return cfgs[0] if cfgs else None


def detect_exec_llm_configs(cfgs):
    """Build provider list for the high-value Executive Summary call (supports dedicated EXEC_LLM_* or stronger fallback first)."""
    exec_cfgs = []
    if os.environ.get("EXEC_LLM_API_KEY") and os.environ.get("EXEC_LLM_BASE_URL"):
        exec_cfgs.append({
            "name": "exec-custom",
            "provider": "openai",
            "api_key": os.environ["EXEC_LLM_API_KEY"].strip(),
            "base_url": os.environ["EXEC_LLM_BASE_URL"].strip().rstrip("/"),
            "model": os.environ.get("EXEC_LLM_MODEL", "gpt-4o-mini").strip(),
        })
    elif os.environ.get("EXEC_LLM_MODEL") and cfgs:
        upgraded = dict(cfgs[0])
        upgraded["model"] = os.environ["EXEC_LLM_MODEL"].strip()
        exec_cfgs.append(upgraded)
    # Prefer Gemini or Groq (70B) first for the single executive summary when multiple providers exist
    preferred = [c for c in cfgs if c.get("name") in ("gemini", "groq")]
    others = [c for c in cfgs if c not in preferred]
    for c in preferred + others:
        if c not in exec_cfgs:
            exec_cfgs.append(c)
    return exec_cfgs


def _call_single_llm_json(prompt, cfg):
    if cfg["provider"] == "gemini":
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{urllib.parse.quote(cfg['model'])}:generateContent?key={urllib.parse.quote(cfg['api_key'])}"
        )
        body = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.25, "responseMimeType": "application/json"},
        }
        res = http_post_json(url, body, timeout=75)
        text = res["candidates"][0]["content"]["parts"][0]["text"]
    else:
        url = f"{cfg['base_url']}/chat/completions"
        body = {
            "model": cfg["model"],
            "temperature": 0.25,
            "max_tokens": 4096,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": "你是一位严谨、克制、文风自然的新闻总编，像顶级财经/国际报刊一样写作，绝不使用浮夸营销体或模板化AI腔。必须输出严格合法的 JSON 对象，字符串内部不要出现未转义的英文双引号。"},
                {"role": "user", "content": prompt},
            ],
        }
        try:
            res = http_post_json(url, body, headers={"Authorization": f"Bearer {cfg['api_key']}"}, timeout=75)
        except urllib.error.HTTPError as he:
            if he.code == 400:
                body.pop("response_format", None)
                res = http_post_json(url, body, headers={"Authorization": f"Bearer {cfg['api_key']}"}, timeout=75)
            else:
                raise
        text = res["choices"][0]["message"]["content"]

    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    match = re.search(r"(\{[\s\S]*\}|\[[\s\S]*\])", cleaned)
    return json.loads(match.group(1) if match else cleaned)


def call_llm_json(prompt, cfg_or_list):
    cfgs = cfg_or_list if isinstance(cfg_or_list, list) else [cfg_or_list]
    last_err = None
    for idx, cfg in enumerate(cfgs):
        try:
            return _call_single_llm_json(prompt, cfg)
        except Exception as e:
            last_err = e
            if idx + 1 < len(cfgs):
                print(
                    f"[WARN] LLM JSON provider {cfg.get('name', cfg['model'])} failed ({e}); failing over to {cfgs[idx + 1].get('name', cfgs[idx + 1]['model'])}...",
                    file=sys.stderr,
                )
    raise last_err


def _call_single_llm_text(system_prompt, user_prompt, cfg, max_tokens=4096):
    for attempt in range(2):
        try:
            if cfg["provider"] == "gemini":
                url = (
                    f"https://generativelanguage.googleapis.com/v1beta/models/"
                    f"{urllib.parse.quote(cfg['model'])}:generateContent?key={urllib.parse.quote(cfg['api_key'])}"
                )
                body = {
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"parts": [{"text": user_prompt}]}],
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": max_tokens},
                }
                res = http_post_json(url, body, timeout=55)
                return res["candidates"][0]["content"]["parts"][0]["text"].strip()
            url = f"{cfg['base_url']}/chat/completions"
            body = {
                "model": cfg["model"],
                "temperature": 0.2,
                "max_tokens": max_tokens,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            res = http_post_json(url, body, headers={"Authorization": f"Bearer {cfg['api_key']}"}, timeout=55)
            return res["choices"][0]["message"]["content"].strip()
        except urllib.error.HTTPError as he:
            if he.code == 429 and attempt == 0:
                time.sleep(2.5)
                continue
            raise


def call_llm_text(system_prompt, user_prompt, cfg_or_list, max_tokens=4096):
    """Plain-text LLM call for full-article unabridged translation with multi-provider failover."""
    cfgs = cfg_or_list if isinstance(cfg_or_list, list) else [cfg_or_list]
    last_err = None
    for idx, cfg in enumerate(cfgs):
        try:
            return _call_single_llm_text(system_prompt, user_prompt, cfg, max_tokens=max_tokens)
        except Exception as e:
            last_err = e
            if idx + 1 < len(cfgs):
                print(
                    f"[WARN] LLM text provider {cfg.get('name', cfg['model'])} failed ({e}); failing over to {cfgs[idx + 1].get('name', cfgs[idx + 1]['model'])}...",
                    file=sys.stderr,
                )
    raise last_err


def _split_paragraphs_for_translation(text, max_chars=3600):
    paras = [p.strip() for p in re.split(r"\n{2,}", text or "") if p.strip()]
    chunks = []
    cur = []
    cur_len = 0
    for p in paras:
        if cur and cur_len + len(p) + 2 > max_chars:
            chunks.append("\n\n".join(cur))
            cur = [p]
            cur_len = len(p)
        else:
            cur.append(p)
            cur_len += len(p) + 2
    if cur:
        chunks.append("\n\n".join(cur))
    return chunks


def translate_full_article_to_zh(article, cfg):
    """Translate or convert an entire article into unabridged Simplified Chinese paragraphs."""
    raw = sanitize_article_text((article.get("full_text_raw") or article.get("summary_en") or "").strip())[:9000]
    if not raw:
        return ""
    origin = article.get("origin_tag") or ""
    lang = article.get("lang") or "en"
    # Mainland Simplified Chinese sources are already complete Simplified Chinese — zero abridgment, zero tokens!
    if origin == "国内" and lang == "zh":
        return raw

    if not cfg:
        # Without an LLM key locally, preserve full Chinese/TW source text verbatim instead of abridging
        return raw if lang == "zh" else ""

    is_trad_zh = lang == "zh"
    sys_prompt = (
        "你是资深专业新闻翻译编辑。请将输入的完整新闻正文逐段忠实处理为自然流畅的简体中文。"
        "【铁律】严禁缩写、严禁概括、严禁省略任何正文段落、细节、数据、人名或引语！"
        "【去噪要求】自动跳过输入中残留的任何与新闻正文无关的网页噪音（如经济/体育/国际新闻精选列表、下载APP或客户端引导、小额赞助呼吁、分享按钮、相关文章/话题列表、评论排序、作者简介、图片来源、订阅弹窗、广告占位符、版权免责或公众号/Instagram关注等），只输出纯净新闻正文。"
        "【清晰排版要求】① 保留原文自然分段（段落间空一行），原样保留已有 `## ` 小标题、`> ` 引用块和 `- ` 列表项；"
        "② 若输入正文超过 600 字且本身没有小标题，请在不删减任何正文内容的前提下，每隔 3~5 段按话题转折插入一个简洁小标题（格式：`## 8~16字小标题`），让长文易于扫读呼吸；"
        "③ 受访者的独立完整发言或核心引语段落可用 `> ` 引用块排版；"
        "④ 直接输出完整中文正文，不要输出文章总标题、开场白、提示语复述、说明文字或结尾总结。"
    )
    chunks = _split_paragraphs_for_translation(raw, max_chars=3600)[:3]
    translated_parts = []
    for ci, ch in enumerate(chunks):
        if is_trad_zh:
            user_prompt = (
                "请将以下繁体中文新闻正文【逐段完整】转换为自然准确的简体中文（仅做简繁转换与必要标点/用语微调，严禁删减或改写缩写任何内容）：\n\n"
                + ch
            )
        else:
            unv_note = (
                "注意：此稿件属于未经官方核实的前哨风声/传闻/盘口信息，请严格忠实直译原意，切勿把传闻夸大为官方定论。\n\n"
                if article.get("is_unverified")
                else ""
            )
            user_prompt = (
                f"{unv_note}请将以下英文新闻正文【逐段完整】翻译为自然地道的简体中文（严禁缩写、严禁跳过任何一段，保留原有段落换行）：\n\n"
                + ch
            )
        part = call_llm_text(sys_prompt, user_prompt, cfg, max_tokens=4096)
        if part:
            # Strip any accidental prompt echo from free models on very short inputs
            cleaned_paras = []
            for seg in re.split(r"\n{2,}", part.strip()):
                s = seg.strip()
                if not s:
                    continue
                if any(echo in s for echo in ("【铁律】", "严禁缩写", "严禁省略任何段落", "不要输出文章总标题", "切勿把传闻夸大为官方定论")):
                    continue
                cleaned_paras.append(s)
            if cleaned_paras:
                translated_parts.append("\n\n".join(cleaned_paras))
        if ci + 1 < len(chunks):
            time.sleep(0.3)
    return sanitize_article_text("\n\n".join(translated_parts).strip())


def _build_article_prompt(chunk):
    slim_input = [
        {
            "id": a["id"],
            "category": a["category"],
            "source": a["source"],
            "origin": a.get("origin_tag", "国际"),
            "region_hint": a["region_zh"],
            "unverified": bool(a.get("is_unverified")),
            "signal_label": a.get("signal_label", ""),
            "title": a["title_en"],
            "summary": (a.get("full_text_raw") or a["summary_en"])[:900],
        }
        for a in chunk
    ]
    return f"""你是面向简体中文读者的资深新闻编辑，请将以下海内外及两岸新闻统一整理为自然、准确、克制的【纯简体中文】报道（繁体来源必须彻底转换为简体中文，严禁简繁混杂）。

【写作规范】
1. 拒绝浮夸 AI 腔、感叹号与空洞套话（严禁写“将成为关注焦点”“值得关注”“引发广泛关注”“反映了紧张局势”等无增量废话）。
2. tldr 控制在 28~48 字，一句完整大白话讲清发生了什么，绝不在半句截断，不带通讯社电头。
3. fact_detail 写 140~220 字高密度事实梳理（含具体主体、时间、关键数据与各方直接表态），严格忠于原文，严禁把“研议/计划/选定原型”夸大为“已实施/已完成”。
4. context_impact 与 outlook_prediction 必须给出具体因果链条、利益方影响或未来 1~4 周明确触发事件；若原文只是简单快讯没有实质可推演内容，宁可留空字符串 ""，绝不凑废话。
5. terms 仅提取 0~2 个读者真正陌生的中文专业术语（如“后量子密码”“预算协调法案”“无人水面艇”）；严禁收录日常常识词（如外援/积分榜/价格/比赛/法律）或正文里未出现的英文短语；比喻必须准确得体、有专业克制感。
6. title_zh 不要以媒体名或栏目名开头（如“快讯：”“XX观察：”“XX专访：”），保持完整通顺的简体中文句子，控制在 28 字以内。
7. 所有中文引语请使用中文引号「」或“”，避免在 JSON 字符串中出现未转义英文双引号。
8. 【重要 · 未证实前哨规则】凡输入中 "unverified": true 的条目，均属于早于权威通讯社的预测市场盘口、开源情报(OSINT)、社区爆料或监测异常信号：严禁写成官方已证实事实！标题与正文必须使用“盘口显示 / 据开源情报称 / 传闻称 / 监测告警显示”等审慎措辞，明确点出信源，并在 context_impact 或 outlook_prediction 中提示“目前未经官方或权威媒体核实，需谨慎甄别”。

输入新闻：
{json.dumps(slim_input, ensure_ascii=False)}

严格返回 JSON：
{{
  "items": [
    {{
      "id": "原样 id",
      "region_zh": "简洁纯简体中文地区名（如 美国纽约 / 台湾 / 日本）",
      "title_zh": "完整通顺的纯简体中文标题",
      "tldr": "28-48字完整一句话速览摘要",
      "fact_detail": "140-220字高密度事实经过（含关键数据与表态）",
      "context_impact": "65-115字具体背景脉络与现实影响（无实质内容则留空）",
      "outlook_prediction": "65-115字具体后续观察节点与推演（无实质内容则留空）",
      "terms": [
        {{
          "term": "正文里实际出现的准确中文专业术语",
          "category": "领域",
          "summary": "45字内大白话含义",
          "analogy": "65字内准确克制的生活化比喻",
          "impact": "55字内说明在这条新闻里的具体作用"
        }}
      ]
    }}
  ]
}}"""


def enrich_articles_with_ai(articles, cfgs, existing_cache=None, want_fulltext=True):
    if not cfgs or not articles:
        return None
    if isinstance(cfgs, dict):
        cfgs = [cfgs]

    existing_cache = existing_cache or {}
    to_translate = []
    reused_count = 0
    for a in articles:
        prev = existing_cache.get(a["id"])
        # Reuse cached AI enrichment even when context_impact/outlook_prediction were intentionally left empty ("")
        if prev and prev.get("fact_detail") and prev.get("tldr") and (
            prev.get("lang") == "zh" or prev.get("title_zh") != prev.get("title_en")
        ):
            for k in ("region_zh", "lat", "lon", "title_zh", "tldr", "fact_detail", "full_text_zh", "has_full_text"):
                if prev.get(k):
                    a[k] = prev[k]
            a["context_impact"] = prev.get("context_impact") or ""
            a["outlook_prediction"] = prev.get("outlook_prediction") or ""
            a["terms"] = prev.get("terms") or []
            reused_count += 1
        else:
            to_translate.append(a)
    print(f"[INFO] Incremental AI cache: reused={reused_count}, new_to_translate={len(to_translate)}")

    enriched_map = {}
    # Small 4-item chunks + single-item retry fallback ensures free models (glm-4-flash/Qwen/Groq) never drop items
    for i in range(0, len(to_translate), 4):
        chunk = to_translate[i : i + 4]
        try:
            out = call_llm_json(_build_article_prompt(chunk), cfgs)
            for item in out.get("items", []):
                if item.get("id"):
                    enriched_map[item["id"]] = item
        except Exception as e:
            print(f"[WARN] AI batch {i} failed ({e}); retrying item-by-item...", file=sys.stderr)
            for single in chunk:
                time.sleep(1.0)
                try:
                    out = call_llm_json(_build_article_prompt([single]), cfgs)
                    for item in out.get("items", []):
                        if item.get("id"):
                            enriched_map[item["id"]] = item
                except Exception as e2:
                    print(f"[WARN] AI single item {single['id']} failed: {e2}", file=sys.stderr)
        if i + 4 < len(to_translate):
            time.sleep(1.0)

    for a in to_translate:
        en = enriched_map.get(a["id"])
        if en:
            a["region_zh"] = en.get("region_zh") or a["region_zh"]
            a["title_zh"] = en.get("title_zh") or a["title_en"]
            a["tldr"] = en.get("tldr") or smart_tldr_fallback(en.get("fact_detail") or a["summary_en"], 54)
            a["fact_detail"] = en.get("fact_detail") or a["summary_en"]
            a["context_impact"] = clean_hollow_analysis(en.get("context_impact") or "")
            a["outlook_prediction"] = clean_hollow_analysis(en.get("outlook_prediction") or "")
            corpus = f"{a['title_zh']} {a['fact_detail']} {a['context_impact']} {a['outlook_prediction']}"
            a["terms"] = filter_article_terms(en.get("terms") or [], corpus)
        else:
            a["title_zh"] = a["title_en"]
            a["tldr"] = smart_tldr_fallback(a["summary_en"] or a["title_en"], 64)
            a["fact_detail"] = a["summary_en"] or a["title_en"]
            a["context_impact"] = ""
            a["outlook_prediction"] = ""
            a["terms"] = []
        recalibrate_article_geo(a)

    # Step B: Unabridged full-article Chinese translation (only when private vault or self-hosted fulltext is enabled)
    if want_fulltext:
        full_done = 0
        full_ai_calls = 0
        MAX_FULLTEXT_CALLS = 30
        FULLTEXT_TIME_BUDGET_SEC = 420
        step_b_start = time.time()

        ordered_for_full = sorted(
            articles,
            key=lambda x: (not x.get("is_unverified"), bool(x.get("featured")), x.get("published_ts", 0)),
            reverse=True,
        )
        ai_full_queue = []
        for a in ordered_for_full:
            raw = (a.get("full_text_raw") or "").strip()
            # Already has a solid Simplified Chinese full text in cache (skip re-translating unless cached text is still Traditional)
            cached_ft = (a.get("full_text_zh") or "").strip()
            if a.get("has_full_text") and len(cached_ft) >= 280 and not (a.get("origin_tag") == "台湾" and _contains_traditional_zh(cached_ft)):
                full_done += 1
                continue
            # Mainland / already-Simplified Chinese sources: preserve full unabridged text immediately at 0 tokens!
            if a.get("lang") == "zh" and len(raw) >= 120 and (a.get("origin_tag") == "国内" or not _contains_traditional_zh(raw)):
                if not cached_ft or len(raw) > len(cached_ft):
                    a["full_text_zh"] = sanitize_article_text(raw)
                a["has_full_text"] = True
                full_done += 1
                continue
            # Short native signals (Telegram / Bluesky / Polymarket) don't need extra full-text pass
            if len(raw) < 280 and a.get("lang") != "zh":
                if not a.get("full_text_zh"):
                    a["full_text_zh"] = a.get("fact_detail") or raw
                    a["has_full_text"] = len(a["full_text_zh"]) >= 120
                continue
            if len(raw) >= 120 and len(ai_full_queue) < MAX_FULLTEXT_CALLS:
                ai_full_queue.append(a)

        def _translate_one_full(art):
            try:
                return art, translate_full_article_to_zh(art, cfgs), None
            except Exception as exc:
                return art, "", exc

        # Process in 3-article parallel waves; stop gracefully if hitting the 7-minute budget so results ALWAYS commit
        for idx in range(0, len(ai_full_queue), 3):
            elapsed = time.time() - step_b_start
            if elapsed >= FULLTEXT_TIME_BUDGET_SEC:
                print(f"[INFO] Reached {int(elapsed)}s full-text time budget; saving {full_ai_calls} translated full articles now.")
                break
            wave = ai_full_queue[idx : idx + 3]
            with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
                for art, zh_full, err in ex.map(_translate_one_full, wave):
                    if err:
                        print(f"[WARN] Full-text translation failed ({art['id']} {art['source']}): {err}", file=sys.stderr)
                    elif zh_full and len(zh_full) >= 160:
                        art["full_text_zh"] = zh_full
                        art["has_full_text"] = True
                        full_done += 1
                        full_ai_calls += 1
            time.sleep(0.4)

        print(
            f"[INFO] Unabridged full-text articles ready: {full_done}/{len(articles)} "
            f"(new AI full translations={full_ai_calls} in {int(time.time() - step_b_start)}s)"
        )

    try:
        official_only = [a for a in articles if not a.get("is_unverified")]
        brief_list = [
            f"[{a['id']}][{a['category']}/{a.get('origin_tag','')}] {a['title_zh']}：{a['tldr']}"
            for a in official_only[:30]
        ]
        exec_prompt = f"""基于今日国内外（含台湾）与全球军事、政治、金融、游戏及科技要闻，用【纯简体中文】编写高密度的「今日核心脉络」（绝不允许出现繁体字或简繁混杂）。

【硬性写作要求 — 事实精准、严格对应领域、拒绝空话与断句】
1. 严禁使用“关注XX布局”“关注政策影响”“迎来新动向”“聚焦XX进展”“值得留意”等无信息量套话！
2. 严禁夸大事件进度：原文是“研议/计划/选定原型/讨论”就必须写“拟/研议/启动”，绝不能写成“已实施/已完成”！
3. headline 用 16~26 字完整概括今日 2 条最重磅新闻（中间用“ · ”隔开），必须是完整通顺短语，绝不允许截断在半个词！
4. threads 输出 4 条（每条 45~75 字），严格对应以下领域并只从对应分类的条目中选取 article_id：
   - 第1条 `AI前沿`：仅选 `[ai/...]` 条目（大模型发布、算力芯片、开源生态或 AI 监管突破）
   - 第2条 `军事地缘`：仅选 `[military/...]` 或国际冲突 `[politics/...]` 条目
   - 第3条 `资本市场`：仅选 `[finance/...]` 条目
   - 第4条 `两岸科游`：仅选 `[/国内]`、`[/台湾]`、`[gaming/...]` 或 `[entertainment/...]` 条目
   每条说出【主体 + 具体事件 + 关键数字或直接后果】，并附准确对应的 article_id。
5. watchpoints 输出 3 条具体的未来 1~3 天触发事件/价格关口/时间节点（拒绝泛泛而谈）。

新闻列表：
{chr(10).join(brief_list)}

严格返回 JSON：
{{
  "headline": "两件核心事实的完整简体标题（16-26字，用 · 分隔，绝不断句）",
  "overview": "备用精炼概括（80字内，纯简体）",
  "threads": [
    {{
      "tag": "4字标签，如 军事地缘",
      "text": "45-75字纯简体具体事实+数字+直接后果",
      "article_id": "最相关新闻的 id"
    }}
  ],
  "watchpoints": [
    "具体节点/条件1（含具体对象、事件或关键位，忠实原进度）",
    "具体节点/条件2",
    "具体节点/条件3"
  ]
}}"""
        exec_cfgs = detect_exec_llm_configs(cfgs)
        return call_llm_json(exec_prompt, exec_cfgs)
    except Exception as e:
        print(f"[WARN] AI exec summary failed: {e}", file=sys.stderr)
        return None


# ---------------------------------------------------------------------------
# Reader-friendly post-processing: strip column prefixes, merge duplicate stories
# ---------------------------------------------------------------------------

_PREFIX_KEYWORDS = ("快讯", "观察", "周评", "周报", "专访", "专栏", "评析", "精选", "前瞻", "访谈", "速递", "独家", "直击", "重磅")


def clean_title(title):
    """Drop redundant leading column labels like '快讯：' / 'CNBC 经济观察：' (source is shown elsewhere)."""
    t = (title or "").strip()
    m = re.match(r"^([^：:]{1,20})[：:]\s*(.+)$", t)
    if m and any(k in m.group(1) for k in _PREFIX_KEYWORDS) and len(m.group(2)) >= 8:
        return m.group(2).strip()
    return t


_STOP_EN = {
    "the", "and", "for", "with", "from", "after", "over", "into", "about", "what", "know", "how", "why",
    "its", "his", "her", "their", "says", "said", "say", "will", "first", "time", "since", "than", "new",
    "amid", "more", "most", "could", "would", "this", "that", "are", "was", "were", "has", "have", "been",
    "week", "news", "report", "update", "updated", "live", "video", "watch", "military",
}
_GENERIC_ZH = {"美国", "中国", "宣布", "表示", "全球", "国际", "发布", "正式", "新闻", "报道", "以来", "首次", "公司", "市场", "台湾", "进一步", "持续", "相关"}


def _tokens_en(text):
    return {w for w in re.findall(r"[a-z][a-z0-9\-]{2,}|\d{2,}", (text or "").lower()) if w not in _STOP_EN}


def _tokens_zh(text):
    zh = re.sub(r"[^\u4e00-\u9fff]", "", text or "")
    return {zh[i : i + 2] for i in range(len(zh) - 1)} - _GENERIC_ZH


def _overlap(a, b, min_inter, min_ratio):
    if not a or not b:
        return False
    inter = len(a & b)
    return inter >= min_inter and inter / min(len(a), len(b)) >= min_ratio


def is_same_story(a, b):
    en_a = _tokens_en(a.get("title_en"))
    en_b = _tokens_en(b.get("title_en"))
    if _overlap(en_a, en_b, 3, 0.36):
        return True
    za = _tokens_zh(a.get("title_zh") or a.get("title_en"))
    zb = _tokens_zh(b.get("title_zh") or b.get("title_en"))
    if _overlap(za, zb, 4, 0.28):
        return True
    # Catch cross-title exact key entities (e.g. F-16 + 霍尔木兹/伊朗 or 胡德堡 + 枪决)
    ta = f"{a.get('title_zh','')} {a.get('title_en','')}".lower()
    tb = f"{b.get('title_zh','')} {b.get('title_en','')}".lower()
    for pair in (("f-16", "drone"), ("f-16", "坠"), ("fort hood", "firing squad"), ("胡德堡", "枪决")):
        if all(k in ta for k in pair) and all(k in tb for k in pair):
            return True
    return False


def cluster_duplicate_stories(articles):
    """Merge the same event reported by several outlets into one card with 'also reported by' links."""
    def richness(x):
        return (
            len(x.get("full_text_zh") or "") * 2
            + len(x.get("fact_detail") or "")
            + 40 * len(x.get("terms") or [])
            + (60 if x.get("context_impact") else 0)
        )

    clusters = []
    for a in articles:
        a_unv = bool(a.get("is_unverified"))
        for cl in clusters:
            if bool(cl[0].get("is_unverified")) == a_unv and any(is_same_story(a, m) for m in cl):
                cl.append(a)
                break
        else:
            clusters.append([a])

    merged = []
    for cl in clusters:
        primary = max(cl, key=richness)
        others = [m for m in cl if m is not primary]
        seen_src = {primary.get("source")}
        also = list(primary.get("also_reported") or [])
        for m in others:
            if m.get("source") in seen_src:
                continue
            seen_src.add(m.get("source"))
            also.append({"source": m.get("source"), "url": m.get("url"), "origin_tag": m.get("origin_tag", "")})
        if also:
            primary["also_reported"] = also
        merged.append(primary)
    return merged


def assign_featured(articles, per_cat_official=3, per_cat_signal=2):
    """Select top official stories + top early signals per category for the Featured feed (skipping soft lifestyle posts)."""
    off_counts = {}
    sig_counts = {}
    for a in articles:
        c = a.get("category")
        if a.get("is_soft_feature"):
            a["featured"] = False
            continue
        if a.get("is_unverified"):
            sig_counts[c] = sig_counts.get(c, 0) + 1
            a["featured"] = sig_counts[c] <= per_cat_signal
        else:
            off_counts[c] = off_counts.get(c, 0) + 1
            a["featured"] = off_counts[c] <= per_cat_official


# ---------------------------------------------------------------------------
# Private Encrypted Full-Text Vault (PBKDF2-SHA256 + AES-256-GCM)
# Compatible byte-for-byte with browser Web Crypto API (crypto.subtle)
# ---------------------------------------------------------------------------

def _aes256_gcm_encrypt(plaintext_bytes, passphrase, compress=True):
    salt = os.urandom(16)
    iv = os.urandom(12)
    payload = gzip.compress(plaintext_bytes, compresslevel=6) if compress else plaintext_bytes
    key = hashlib.pbkdf2_hmac("sha256", passphrase.encode("utf-8"), salt, VAULT_ITERATIONS, dklen=32)
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        ct = AESGCM(key).encrypt(iv, payload, None)
    except ImportError:
        js = (
            "const c=require('crypto'),k=Buffer.from(process.argv[1],'base64'),"
            "iv=Buffer.from(process.argv[2],'base64'),chunks=[];"
            "process.stdin.on('data',d=>chunks.push(d));"
            "process.stdin.on('end',()=>{"
            "const ci=c.createCipheriv('aes-256-gcm',k,iv);"
            "const out=Buffer.concat([ci.update(Buffer.concat(chunks)),ci.final(),ci.getAuthTag()]);"
            "process.stdout.write(out.toString('base64'));});"
        )
        proc = subprocess.run(
            ["node", "-e", js, base64.b64encode(key).decode("ascii"), base64.b64encode(iv).decode("ascii")],
            input=payload,
            capture_output=True,
            check=True,
        )
        ct = base64.b64decode(proc.stdout.decode("ascii").strip())
    return {
        "v": 2 if compress else 1,
        "enc": "gzip" if compress else "none",
        "alg": "AES-256-GCM",
        "kdf": "PBKDF2-SHA256",
        "iterations": VAULT_ITERATIONS,
        "salt": base64.b64encode(salt).decode("ascii"),
        "iv": base64.b64encode(iv).decode("ascii"),
        "ct": base64.b64encode(ct).decode("ascii"),
    }


def _aes256_gcm_decrypt(vault_obj, passphrase):
    salt = base64.b64decode(vault_obj["salt"])
    iv = base64.b64decode(vault_obj["iv"])
    ct = base64.b64decode(vault_obj["ct"])
    iters = int(vault_obj.get("iterations") or VAULT_ITERATIONS)
    key = hashlib.pbkdf2_hmac("sha256", passphrase.encode("utf-8"), salt, iters, dklen=32)
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        raw = AESGCM(key).decrypt(iv, ct, None)
    except ImportError:
        js = (
            "const c=require('crypto'),k=Buffer.from(process.argv[1],'base64'),"
            "iv=Buffer.from(process.argv[2],'base64'),chunks=[];"
            "process.stdin.on('data',d=>chunks.push(d));"
            "process.stdin.on('end',()=>{"
            "const raw=Buffer.concat(chunks),tag=raw.subarray(raw.length-16),enc=raw.subarray(0,raw.length-16);"
            "const de=c.createDecipheriv('aes-256-gcm',k,iv);de.setAuthTag(tag);"
            "process.stdout.write(Buffer.concat([de.update(enc),de.final()]));});"
        )
        proc = subprocess.run(
            ["node", "-e", js, base64.b64encode(key).decode("ascii"), base64.b64encode(iv).decode("ascii")],
            input=ct,
            capture_output=True,
            check=True,
        )
        raw = proc.stdout
    if vault_obj.get("enc") == "gzip" or (len(raw) >= 2 and raw[0] == 0x1F and raw[1] == 0x8B):
        return gzip.decompress(raw)
    return raw


def load_private_vault(passphrase):
    if not passphrase or not VAULT_PATH.exists():
        return {}
    try:
        vault_obj = json.loads(VAULT_PATH.read_text(encoding="utf-8"))
        raw = _aes256_gcm_decrypt(vault_obj, passphrase)
        data = json.loads(raw.decode("utf-8"))
        return data.get("articles") or {}
    except Exception as e:
        print(f"[WARN] Could not decrypt existing private full-text vault ({e}); starting fresh vault.", file=sys.stderr)
        return {}


def save_private_vault(fulltext_map, passphrase, updated_at_cst):
    payload_bytes = json.dumps(
        {"updated_at_cst": updated_at_cst, "articles": fulltext_map},
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode("utf-8")
    encrypted = _aes256_gcm_encrypt(payload_bytes, passphrase, compress=True)
    VAULT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(VAULT_PATH, "w", encoding="utf-8") as f:
        json.dump(encrypted, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[OK] Wrote compressed AES-256-GCM vault {VAULT_PATH} ({len(fulltext_map)} articles, {VAULT_PATH.stat().st_size} bytes)")


def load_existing_cache(passphrase=""):
    cache = {}
    for path in (ARCHIVE_PATH, OUT_PATH):
        if not path.exists():
            continue
        try:
            old = json.loads(path.read_text(encoding="utf-8"))
            for a in old.get("articles", []):
                if a.get("id") and a.get("tldr") and (a.get("lang") == "zh" or a.get("title_zh") != a.get("title_en")):
                    cache[a["id"]] = dict(a)
        except Exception:
            continue
    # Restore previously translated full texts from encrypted private vault so incremental cache stays 0-token
    # Always re-sanitize restored vault text so stale boilerplate is scrubbed (and noise-only entries auto-refetch)
    vault_map = {}
    if passphrase:
        vault_map = load_private_vault(passphrase)
        if vault_map:
            restored = 0
            for aid, ft in vault_map.items():
                clean_ft = sanitize_article_text(ft or "")
                if aid in cache and len(clean_ft) >= 160:
                    cache[aid]["full_text_zh"] = clean_ft
                    cache[aid]["has_full_text"] = True
                    restored += 1
            print(f"[INFO] Decrypted private vault into incremental cache: {restored}/{len(vault_map)} full articles")
    return cache, vault_map


def filter_pre_ai_articles(articles, existing_cache, now_cst):
    """Drop already-archived stale articles (>48h) before AI calls to avoid wasting tokens and Actions time."""
    now_ts = int(now_cst.timestamp())
    active_cutoff = now_ts - ACTIVE_WINDOW_HOURS * 3600
    grace_cutoff = now_ts - 72 * 3600

    # Count fresh official articles per category so slow feeds (e.g. military) never starve
    fresh_cat_counts = {}
    for a in articles:
        if not a.get("is_unverified") and infer_article_ts(a, now_cst) >= active_cutoff:
            c = a.get("category")
            fresh_cat_counts[c] = fresh_cat_counts.get(c, 0) + 1

    kept = []
    dropped = 0
    for a in articles:
        ts = infer_article_ts(a, now_cst)
        if ts >= active_cutoff:
            kept.append(a)
        elif a.get("id") in existing_cache:
            dropped += 1
        elif not a.get("is_unverified") and ts >= grace_cutoff and fresh_cat_counts.get(a.get("category"), 0) < 6:
            fresh_cat_counts[a.get("category")] = fresh_cat_counts.get(a.get("category"), 0) + 1
            kept.append(a)
        else:
            dropped += 1
    if dropped:
        print(f"[INFO] Pre-AI stale filter dropped {dropped} expired (>48h) articles before translation")
    return kept


def load_json_articles(path):
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8")).get("articles", [])
    except Exception:
        return []


def infer_article_ts(a, now_cst):
    if isinstance(a.get("published_ts"), (int, float)) and a["published_ts"] > 0:
        return int(a["published_ts"])
    pdate = a.get("published_date")
    if pdate:
        try:
            dt = datetime.datetime.strptime(pdate, "%Y-%m-%d").replace(tzinfo=CST)
            return int(dt.timestamp())
        except Exception:
            pass
    pcst = a.get("published_cst", "")
    m = re.match(r"(\d{2})-(\d{2})\s+(\d{2}):(\d{2})", pcst)
    if m:
        try:
            dt = datetime.datetime(now_cst.year, int(m.group(1)), int(m.group(2)), int(m.group(3)), int(m.group(4)), tzinfo=CST)
            if dt > now_cst + datetime.timedelta(days=2):
                dt = dt.replace(year=now_cst.year - 1)
            return int(dt.timestamp())
        except Exception:
            pass
    return int(now_cst.timestamp())


def split_active_and_archive(new_articles, prev_briefing_articles, prev_archive_articles, now_cst):
    """
    Keep <= 48h articles in active briefing.json;
    Move > 48h or rotated-out articles into archive.json;
    Automatically prune archive entries older than ARCHIVE_RETENTION_DAYS (14 days).
    """
    now_ts = int(now_cst.timestamp())
    active_cutoff = now_ts - ACTIVE_WINDOW_HOURS * 3600
    archive_cutoff = now_ts - ARCHIVE_RETENTION_DAYS * 86400

    active = []
    overflow_to_archive = []
    for a in new_articles:
        ts = infer_article_ts(a, now_cst)
        a["published_ts"] = ts
        a["published_date"] = datetime.datetime.fromtimestamp(ts, CST).strftime("%Y-%m-%d")
        if ts >= active_cutoff:
            active.append(a)
        elif ts >= archive_cutoff:
            overflow_to_archive.append(a)

    # Ensure active feed is never empty even if feeds are quiet
    if len(active) < 8 and overflow_to_archive:
        overflow_to_archive.sort(key=lambda x: x["published_ts"], reverse=True)
        need = 8 - len(active)
        active.extend(overflow_to_archive[:need])
        overflow_to_archive = overflow_to_archive[need:]

    active_ids = {a["id"] for a in active}

    archive_map = {}
    for pool in (prev_archive_articles, prev_briefing_articles, overflow_to_archive):
        for a in pool:
            aid = a.get("id")
            if not aid or aid in active_ids:
                continue
            ts = infer_article_ts(a, now_cst)
            if ts < archive_cutoff:
                continue
            item = dict(a)
            item["published_ts"] = ts
            item["published_date"] = datetime.datetime.fromtimestamp(ts, CST).strftime("%Y-%m-%d")
            item["featured"] = False
            # Prefer enriched item over raw item if duplicate
            prev_saved = archive_map.get(aid)
            if not prev_saved or (item.get("context_impact") and not prev_saved.get("context_impact")):
                archive_map[aid] = item

    archive_list = sorted(archive_map.values(), key=lambda x: x["published_ts"], reverse=True)[:MAX_ARCHIVE_ITEMS]
    return active, archive_list


def main():
    now_cst = datetime.datetime.now(CST)
    print(f"[INFO] Starting World Pulse v3 update at {now_cst.strftime('%Y-%m-%d %H:%M:%S CST')}")

    reader_passphrase = (os.environ.get("READER_PASSPHRASE") or "").strip()
    public_fulltext = (os.environ.get("PUBLIC_FULLTEXT") or "").strip().lower() in ("1", "true", "yes")
    want_fulltext = bool(reader_passphrase) or public_fulltext
    mode_desc = "dual-view (compliant public summary + AES-256 private vault)" if reader_passphrase else (
        "public-fulltext (self-hosted private repo)" if public_fulltext else "compliant-summary-only (public)"
    )
    print(f"[INFO] Compliance mode: {mode_desc}")

    prev_briefing_articles = load_json_articles(OUT_PATH)
    prev_archive_articles = load_json_articles(ARCHIVE_PATH)
    existing_cache, prev_vault = load_existing_cache(reader_passphrase)
    articles, active_sources, total_sources = fetch_all_news(per_cat=10)
    print(f"[INFO] Fetched {len(articles)} live authoritative articles from {active_sources}/{total_sources} feeds")

    signal_articles, active_sig_sources, total_sig_sources = fetch_all_signals(per_cat=4)
    print(f"[INFO] Fetched {len(signal_articles)} unverified early signals from {active_sig_sources}/{total_sig_sources} sources")
    articles.extend(signal_articles)

    # Pre-AI stale filtering + pre-AI dedup so we don't burn LLM calls on expired or duplicate stories
    articles = filter_pre_ai_articles(articles, existing_cache, now_cst)
    pre_dedup = len(articles)
    articles = cluster_duplicate_stories(articles)
    if len(articles) < pre_dedup:
        print(f"[INFO] Pre-AI dedup merged stories: {pre_dedup} -> {len(articles)}")

    if want_fulltext:
        full_fetched = fetch_full_texts(articles, existing_cache)
        print(f"[INFO] Fetched unabridged source text for {full_fetched}/{len(articles)} articles")

    markets = fetch_markets()
    print(f"[INFO] Fetched {len(markets)} market quotes")

    earth_snapshot = fetch_earth_snapshot()
    print(
        f"[INFO] Earth snapshot: fires={len(earth_snapshot['wildfires'])}, "
        f"volcanoes={len(earth_snapshot['volcanoes'])}, "
        f"storms={len(earth_snapshot['storms'])}, floods={len(earth_snapshot['floods'])}, "
        f"quakes={len(earth_snapshot['earthquakes'])}"
    )

    cfgs = detect_llm_configs()
    exec_summary = None
    if cfgs:
        chain_desc = " -> ".join(f"{c.get('name', c['provider'])}({c['model']})" for c in cfgs)
        print(f"[INFO] Running free AI deep Chinese analysis via {chain_desc}...")
        exec_summary = enrich_articles_with_ai(articles, cfgs, existing_cache, want_fulltext=want_fulltext)
    else:
        print("[INFO] No LLM API key detected in env; reusing cached Chinese items.")
        for a in articles:
            prev = existing_cache.get(a["id"])
            if prev and prev.get("fact_detail"):
                for k in ("region_zh", "lat", "lon", "title_zh", "tldr", "fact_detail", "full_text_zh", "has_full_text"):
                    if prev.get(k):
                        a[k] = prev[k]
                a["context_impact"] = prev.get("context_impact") or ""
                a["outlook_prediction"] = prev.get("outlook_prediction") or ""
                a["terms"] = prev.get("terms") or []
                if not a.get("tldr"):
                    a["tldr"] = smart_tldr_fallback(a["fact_detail"], 54)
            else:
                a["title_zh"] = a["title_en"]
                a["tldr"] = smart_tldr_fallback(a["summary_en"] or a["title_en"], 64)
                a["fact_detail"] = a["summary_en"] or a["title_en"]
                a["context_impact"] = ""
                a["outlook_prediction"] = ""
                a["terms"] = []
            if want_fulltext:
                raw = (a.get("full_text_raw") or "").strip()
                if a.get("lang") == "zh" and len(raw) >= 120 and len(raw) > len(a.get("full_text_zh") or ""):
                    a["full_text_zh"] = sanitize_article_text(raw)
                    a["has_full_text"] = True

    for a in articles:
        a["title_zh"] = clean_title(a.get("title_zh") or a.get("title_en"))
        a["context_impact"] = clean_hollow_analysis(a.get("context_impact") or "")
        a["outlook_prediction"] = clean_hollow_analysis(a.get("outlook_prediction") or "")
        corpus = f"{a.get('title_zh','')} {a.get('fact_detail','')} {a.get('context_impact','')} {a.get('outlook_prediction','')}"
        a["terms"] = filter_article_terms(a.get("terms") or [], corpus)
        recalibrate_article_geo(a)
        a.pop("full_text_raw", None)
    before = len(articles)
    articles = cluster_duplicate_stories(articles)
    assign_featured(articles)
    for a in articles:
        a.pop("is_soft_feature", None)
    print(f"[INFO] Merged duplicate stories: {before} -> {len(articles)}")

    active_articles, archive_articles = split_active_and_archive(
        articles, prev_briefing_articles, prev_archive_articles, now_cst
    )
    archive_articles = cluster_duplicate_stories(archive_articles)
    active_signal_count = sum(1 for a in active_articles if a.get("is_unverified"))
    print(
        f"[INFO] Split window: active(<=48h)={len(active_articles)} (signals={active_signal_count}), "
        f"archive(2d-{ARCHIVE_RETENTION_DAYS}d)={len(archive_articles)}"
    )

    updated_str = now_cst.strftime("%m-%d %H:%M CST")

    # Separate private unabridged full texts into AES-256-GCM vault and keep public JSONs 100% summary-compliant
    if reader_passphrase:
        vault_map = {}
        for pool in (active_articles, archive_articles):
            for a in pool:
                aid = a.get("id")
                ft = (a.get("full_text_zh") or "").strip()
                if not ft and aid in prev_vault:
                    ft = (prev_vault.get(aid) or "").strip()
                if aid and len(ft) >= 160:
                    vault_map[aid] = sanitize_article_text(ft)
                # Strip plaintext full text from public JSON outputs
                a.pop("full_text_zh", None)
                a.pop("has_full_text", None)
        save_private_vault(vault_map, reader_passphrase, updated_str)
    elif not public_fulltext:
        for pool in (active_articles, archive_articles):
            for a in pool:
                a.pop("full_text_zh", None)
                a.pop("has_full_text", None)

    if not exec_summary:
        exec_summary = {
            "headline": f"全球、两岸与游戏速览 · {now_cst.strftime('%m月%d日')}",
            "overview": f"本轮共聚合 {active_sources} 家国内外、台湾与国际权威信源，另收录 {active_signal_count} 条未证实前哨风声（赔率异动、OSINT 开源情报及社区爆料）。",
            "watchpoints": [
                "军事与地缘：盯紧中东海峡态势、西太演训与主要大国高层外交表态。",
                "两岸与市场：跟踪国内科技与政策动向、台海经贸与芯片供应链及美股波动。",
                "游戏与科娱：关注近期国内外新游版号、大作更新及行业风向。",
            ],
        }

    payload = {
        "date_cst": now_cst.strftime("%Y-%m-%d"),
        "updated_at_cst": updated_str,
        "market_updated_cst": f"{now_cst.strftime('%m-%d %H:%M')} 快照",
        "source_count": active_sources,
        "total_configured_sources": total_sources,
        "signal_source_count": active_sig_sources,
        "signal_count": active_signal_count,
        "active_window_hours": ACTIVE_WINDOW_HOURS,
        "archive_retention_days": ARCHIVE_RETENTION_DAYS,
        "archive_count": len(archive_articles),
        "ai_enabled": bool(cfgs),
        "private_vault_enabled": bool(reader_passphrase),
        "executive_summary": exec_summary,
        "markets": markets,
        "earth_snapshot": earth_snapshot,
        "articles": active_articles,
    }

    archive_payload = {
        "retention_days": ARCHIVE_RETENTION_DAYS,
        "active_window_hours": ACTIVE_WINDOW_HOURS,
        "updated_at_cst": updated_str,
        "total": len(archive_articles),
        "articles": archive_articles,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    with open(ARCHIVE_PATH, "w", encoding="utf-8") as f:
        json.dump(archive_payload, f, ensure_ascii=False, indent=2)
    print(f"[OK] Wrote {OUT_PATH} ({OUT_PATH.stat().st_size} bytes) and {ARCHIVE_PATH} ({ARCHIVE_PATH.stat().st_size} bytes)")


if __name__ == "__main__":
    main()