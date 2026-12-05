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

import concurrent.futures
import datetime
import email.utils
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "data" / "briefing.json"
ARCHIVE_PATH = ROOT / "data" / "archive.json"
ACTIVE_WINDOW_HOURS = 48
ARCHIVE_RETENTION_DAYS = 14
MAX_ARCHIVE_ITEMS = 400
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

CST = datetime.timezone(datetime.timedelta(hours=8))

# 37 Live-Verified Authoritative Sources across 5 Domains (Global + Mainland China + Taiwan)
# Tuple: (source_name, source_tier, url, lang, origin_tag)
FEEDS = {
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

MARKET_SYMBOLS = [
    ("标普500", "^GSPC", 2),
    ("纳斯达克", "^IXIC", 2),
    ("现货黄金", "GC=F", 1),
    ("WTI原油", "CL=F", 2),
    ("美元指数", "DX-Y.NYB", 2),
    ("比特币", "BTC-USD", 0),
    ("美元/人民币", "CNY=X", 4),
]

GEO_KEYWORDS = [
    (["台湾", "台灣", "台北", "台積電", "台积电", "藍委", "綠委", "賴清德", "盧秀燕", "taiwan", "taipei", "strait"], "台湾", 23.8, 120.9),
    (["中国", "中國", "北京", "上海", "深圳", "广州", "香港", "杭州", "郑州", "我国", "鸿蒙", "网易", "腾讯", "china", "beijing", "shanghai", "chinese", "pla", "south china sea"], "中国大陆", 35.8, 104.2),
    (["乌克兰", "烏克蘭", "基辅", "ukraine", "kyiv", "donbas", "crimea", "zelensky"], "乌克兰 / 东欧", 49.0, 31.5),
    (["俄罗斯", "俄羅斯", "莫斯科", "普京", "russia", "moscow", "kremlin", "putin"], "俄罗斯", 55.8, 37.6),
    (["以色列", "加沙", "黎巴嫩", "israel", "gaza", "idf", "tel aviv", "jerusalem", "lebanon", "hezbollah"], "以色列 / 中东", 31.8, 35.2),
    (["伊朗", "德黑兰", "霍尔木兹", "iran", "tehran", "hormuz", "persian gulf"], "伊朗 / 波斯湾", 32.4, 53.7),
    (["胡塞", "也门", "红海", "yemen", "houthi", "red sea", "suez"], "红海 / 也门", 15.5, 42.5),
    (["沙特", "阿联酋", "阿布扎比", "卡塔尔", "saudi", "riyadh", "uae", "dubai", "qatar", "opec"], "海湾地区", 24.7, 46.7),
    (["叙利亚", "伊拉克", "syria", "damascus", "iraq", "baghdad"], "叙利亚 / 伊拉克", 33.3, 44.4),
    (["美国", "美國", "川普", "特朗普", "白宫", "英伟达", "輝達", "美联储", "pentagon", "u.s.", "united states", "washington", "white house", "federal reserve", "wall street", "nasdaq", "trump", "biden", "congress", "hollywood", "nasa"], "美国", 38.9, -77.0),
    (["欧盟", "歐盟", "北约", "欧洲", "nato", "europe", "brussels", "european"], "欧洲 / 北约", 50.8, 4.3),
    (["英国", "英國", "伦敦", "uk", "britain", "british", "london", "royal navy"], "英国", 51.5, -0.1),
    (["法国", "法國", "巴黎", "马克龙", "france", "paris", "macron"], "法国", 48.9, 2.3),
    (["德国", "德國", "柏林", "germany", "berlin", "bundeswehr"], "德国", 52.5, 13.4),
    (["日本", "东京", "任天堂", "索尼", "japan", "tokyo", "okinawa"], "日本", 35.7, 139.7),
    (["韩国", "韓國", "朝鲜", "首尔", "korea", "seoul", "pyongyang"], "朝鲜半岛", 37.6, 127.0),
    (["印度", "india", "new delhi", "mumbai", "modi"], "印度", 28.6, 77.2),
    (["巴基斯坦", "阿富汗", "pakistan", "islamabad", "afghanistan", "kabul"], "南亚", 33.7, 73.0),
    (["澳大利亚", "澳洲", "australia", "canberra", "sydney", "aukus"], "澳大利亚", -25.3, 133.8),
    (["菲律宾", "越南", "新加坡", "印尼", "philippines", "manila", "vietnam", "singapore", "indonesia", "asean"], "东南亚", 12.8, 114.0),
    (["加拿大", "canada", "ottawa", "toronto"], "加拿大", 45.4, -75.7),
    (["巴西", "墨西哥", "阿根廷", "委内瑞拉", "brazil", "mexico", "argentina", "venezuela"], "拉丁美洲", -14.2, -51.9),
    (["非洲", "肯尼亚", "尼日利亚", "埃及", "南非", "sudan", "africa", "egypt", "nigeria", "south africa", "kenya"], "非洲", 9.0, 21.0),
    (["北欧", "北极", "挪威", "瑞典", "芬兰", "arctic", "greenland", "norway", "sweden", "finland", "baltic"], "北欧 / 北极圈", 60.5, 15.0),
]


def http_get(url, timeout=11):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/xml, text/xml, */*",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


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
    return txt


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
        "military": ("全球安全热点", 34.0, 42.0),
        "politics": ("国际舞台", 46.2, 6.1),
        "finance": ("全球金融市场", 40.7, -74.0),
        "gaming": ("全球游戏圈", 35.6, 139.7),
        "entertainment": ("全球科技文娱", 34.1, -118.2),
    }
    return defaults.get(category, ("全球", 25.0, 15.0))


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
            elif tag in ("description", "summary", "content") and not desc:
                desc = strip_html(child.text or "")
            elif tag in ("pubDate", "published", "updated") and not pub:
                pub = (child.text or "").strip()

        if not title or not link:
            continue
        if len(title) < 6:
            continue
        # Skip routine lottery draw notices
        if any(noise in title for noise in ("今彩539", "大樂透", "威力彩", "頭獎1注", "開獎號碼")):
            continue

        aid = hashlib.md5(f"{source_name}:{title}".encode("utf-8")).hexdigest()[:12]
        region_zh, lat, lon = infer_geo(f"{title} {desc}", category, origin_tag)
        pub_dt = parse_pub_datetime(pub)
        items.append(
            {
                "id": aid,
                "category": category,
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


def fetch_markets():
    quotes = []
    for name, symbol, decimals in MARKET_SYMBOLS:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?interval=1d&range=5d"
        try:
            data = json.loads(http_get(url, timeout=9).decode("utf-8"))
            meta = data["chart"]["result"][0]["meta"]
            price = meta.get("regularMarketPrice")
            prev = meta.get("chartPreviousClose") or meta.get("previousClose")
            if price is None:
                continue
            chg_pct = ((price - prev) / prev * 100.0) if prev else 0.0
            fmt_price = f"{price:,.{decimals}f}"
            quotes.append({"name": name, "symbol": symbol, "price": fmt_price, "change_pct": round(chg_pct, 2)})
        except Exception as e:
            print(f"[WARN] Market failed ({symbol}): {e}", file=sys.stderr)
    return quotes


def fetch_earth_snapshot():
    snapshot = {"wildfires": [], "volcanoes": [], "storms": [], "earthquakes": []}
    try:
        eonet = json.loads(
            http_get("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=65", timeout=14).decode("utf-8")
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
            item = {
                "title": title_str,
                "lon": round(float(coords[0]), 2),
                "lat": round(float(coords[1]), 2),
                "date": (geoms[-1].get("date") or "")[:10],
            }
            if "wildfires" in cats:
                # Filter out routine US Forest Service prescribed/controlled burns (not disasters)
                if "prescribed" in low_title or "controlled burn" in low_title or re.search(r"\brx\b", low_title):
                    continue
                snapshot["wildfires"].append(item)
            elif "volcanoes" in cats:
                snapshot["volcanoes"].append(item)
            elif "severeStorms" in cats:
                snapshot["storms"].append(item)
    except Exception as e:
        print(f"[WARN] NASA EONET fetch failed: {e}", file=sys.stderr)

    try:
        usgs = json.loads(
            http_get(
                "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson", timeout=14
            ).decode("utf-8")
        )
        for f in usgs.get("features", [])[:35]:
            coords = f.get("geometry", {}).get("coordinates", [])
            props = f.get("properties", {})
            if len(coords) >= 2:
                snapshot["earthquakes"].append(
                    {
                        "title": f"M{props.get('mag', '?')} {props.get('place', '')}",
                        "mag": props.get("mag"),
                        "lon": round(float(coords[0]), 2),
                        "lat": round(float(coords[1]), 2),
                    }
                )
    except Exception as e:
        print(f"[WARN] USGS fetch failed: {e}", file=sys.stderr)

    return snapshot


def detect_llm_config():
    if os.environ.get("GEMINI_API_KEY"):
        return {
            "provider": "gemini",
            "api_key": os.environ["GEMINI_API_KEY"].strip(),
            "model": os.environ.get("GEMINI_MODEL", "gemini-2.5-flash").strip(),
        }
    if os.environ.get("SILICONFLOW_API_KEY"):
        return {
            "provider": "openai",
            "api_key": os.environ["SILICONFLOW_API_KEY"].strip(),
            "base_url": "https://api.siliconflow.cn/v1",
            "model": os.environ.get("SILICONFLOW_MODEL", "Qwen/Qwen2.5-7B-Instruct").strip(),
        }
    if os.environ.get("ZHIPU_API_KEY"):
        return {
            "provider": "openai",
            "api_key": os.environ["ZHIPU_API_KEY"].strip(),
            "base_url": "https://open.bigmodel.cn/api/paas/v4",
            "model": os.environ.get("ZHIPU_MODEL", "glm-4-flash").strip(),
        }
    if os.environ.get("GROQ_API_KEY"):
        return {
            "provider": "openai",
            "api_key": os.environ["GROQ_API_KEY"].strip(),
            "base_url": "https://api.groq.com/openai/v1",
            "model": os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile").strip(),
        }
    if os.environ.get("LLM_API_KEY") and os.environ.get("LLM_BASE_URL"):
        return {
            "provider": "openai",
            "api_key": os.environ["LLM_API_KEY"].strip(),
            "base_url": os.environ["LLM_BASE_URL"].strip().rstrip("/"),
            "model": os.environ.get("LLM_MODEL", "gpt-4o-mini").strip(),
        }
    return None


def call_llm_json(prompt, cfg):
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
            # Fallback if a custom provider does not accept response_format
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


def _build_article_prompt(chunk):
    slim_input = [
        {
            "id": a["id"],
            "category": a["category"],
            "source": a["source"],
            "origin": a.get("origin_tag", "国际"),
            "region_hint": a["region_zh"],
            "title": a["title_en"],
            "summary": a["summary_en"],
        }
        for a in chunk
    ]
    return f"""你是面向简体中文读者的资深新闻编辑，请将以下海内外及两岸新闻统一整理为自然、准确、克制的简体中文报道（繁体源统一转简体并顺畅表达）。

【写作规范】
1. 拒绝浮夸 AI 腔和感叹号，文风干练自然，像优质报刊速览。
2. tldr 控制在 28~48 字，一句大白话讲清发生了什么，方便速刷列表一眼扫完。
3. fact_detail 严格忠于原文标题与摘要，严禁编造原文未提及的数据或引语。
4. outlook_prediction 基于事实客观分析未来 1~4 周值得留意的走向与观察点。
5. terms 提取 1~3 个读者可能陌生的专业词（含军事/政治/金融/科技/游戏术语），用生活化比喻讲透。
6. title_zh 不要以媒体名或栏目名开头（如“快讯：”“XX观察：”“XX专访：”），来源会单独显示；控制在 30 字以内。
7. 所有中文引语请使用中文引号「」或“”，避免在 JSON 字符串中出现未转义英文双引号。

输入新闻：
{json.dumps(slim_input, ensure_ascii=False)}

严格返回 JSON：
{{
  "items": [
    {{
      "id": "原样 id",
      "region_zh": "简洁中文地区名",
      "title_zh": "自然干练的简体中文标题",
      "tldr": "28-48字一句话速览摘要",
      "fact_detail": "100-170字清晰事实经过",
      "context_impact": "65-110字背景脉络与现实影响",
      "outlook_prediction": "65-110字后续观察方向与可能推演",
      "terms": [
        {{
          "term": "正文里出现的准确专业词",
          "category": "领域",
          "summary": "45字内大白话含义",
          "analogy": "65字内生动比喻",
          "impact": "55字内说明在这条新闻里的作用"
        }}
      ]
    }}
  ]
}}"""


def enrich_articles_with_ai(articles, cfg, existing_cache=None):
    if not cfg or not articles:
        return None

    existing_cache = existing_cache or {}
    to_translate = []
    reused_count = 0
    for a in articles:
        prev = existing_cache.get(a["id"])
        if prev and prev.get("fact_detail") and prev.get("context_impact") and prev.get("tldr"):
            for k in ("region_zh", "lat", "lon", "title_zh", "tldr", "fact_detail", "context_impact", "outlook_prediction", "terms"):
                if prev.get(k):
                    a[k] = prev[k]
            reused_count += 1
        else:
            to_translate.append(a)
    print(f"[INFO] Incremental AI cache: reused={reused_count}, new_to_translate={len(to_translate)}")

    enriched_map = {}
    # Small 4-item chunks + single-item retry fallback ensures free models (glm-4-flash/Qwen/Groq) never drop items
    for i in range(0, len(to_translate), 4):
        chunk = to_translate[i : i + 4]
        try:
            out = call_llm_json(_build_article_prompt(chunk), cfg)
            for item in out.get("items", []):
                if item.get("id"):
                    enriched_map[item["id"]] = item
        except Exception as e:
            print(f"[WARN] AI batch {i} failed ({e}); retrying item-by-item...", file=sys.stderr)
            for single in chunk:
                time.sleep(1.0)
                try:
                    out = call_llm_json(_build_article_prompt([single]), cfg)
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
            a["tldr"] = en.get("tldr") or (en.get("fact_detail") or "")[:48]
            a["fact_detail"] = en.get("fact_detail") or a["summary_en"]
            a["context_impact"] = en.get("context_impact") or ""
            a["outlook_prediction"] = en.get("outlook_prediction") or ""
            a["terms"] = en.get("terms") or []
        else:
            a["title_zh"] = a["title_en"]
            a["tldr"] = (a["summary_en"] or a["title_en"])[:85]
            a["fact_detail"] = a["summary_en"] or a["title_en"]
            a["context_impact"] = ""
            a["outlook_prediction"] = ""
            a["terms"] = []

    try:
        brief_list = [
            f"[{a['id']}][{a['category']}/{a.get('origin_tag','')}] {a['title_zh']}：{a['tldr']}"
            for a in articles[:25]
        ]
        exec_prompt = f"""基于今日国内外（含台湾）与全球军事、政治、金融、游戏及科技要闻，编写高密度的「今日核心脉络」。

【硬性写作要求 — 拒绝空话】
1. 严禁使用“关注XX布局”“迎来新动向”“聚焦XX进展”“值得留意”等无信息量套话！
2. 每条脉络必须直接说出【具体主体（国家/公司/人物）+ 发生了什么具体事 + 关键数字或直接后果】，让读者不点进正文也能拿到实打实的信息。
3. threads 输出 4 条（每条 45~75 字），分别覆盖：地缘军事、资本芯片、国内与台湾、游戏与科技，并附最相关的一条 article_id 方便一键跳转。
4. watchpoints 输出 3 条具体的未来 1~3 天触发事件/价格关口/时间节点（拒绝泛泛而谈）。

新闻列表：
{chr(10).join(brief_list)}

严格返回 JSON：
{{
  "headline": "今日最核心的 2~3 个具体事实（22字以内，不用虚词）",
  "overview": "备用精炼概括（80字内）",
  "threads": [
    {{
      "tag": "4字标签，如 军事地缘",
      "text": "45-75字具体事实+数字+直接后果",
      "article_id": "最相关新闻的 id"
    }}
  ],
  "watchpoints": [
    "具体节点/条件1（含具体对象、事件或关键位）",
    "具体节点/条件2",
    "具体节点/条件3"
  ]
}}"""
        return call_llm_json(exec_prompt, cfg)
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
        return (len(x.get("fact_detail") or "") + 40 * len(x.get("terms") or []) + (60 if x.get("context_impact") else 0))

    clusters = []
    for a in articles:
        for cl in clusters:
            if any(is_same_story(a, m) for m in cl):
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


def assign_featured(articles, per_cat=3):
    counts = {}
    for a in articles:
        c = a.get("category")
        counts[c] = counts.get(c, 0) + 1
        a["featured"] = counts[c] <= per_cat


def load_existing_cache():
    cache = {}
    for path in (ARCHIVE_PATH, OUT_PATH):
        if not path.exists():
            continue
        try:
            old = json.loads(path.read_text(encoding="utf-8"))
            for a in old.get("articles", []):
                if a.get("id") and a.get("tldr") and (a.get("lang") == "zh" or a.get("title_zh") != a.get("title_en")):
                    cache[a["id"]] = a
        except Exception:
            continue
    return cache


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

    prev_briefing_articles = load_json_articles(OUT_PATH)
    prev_archive_articles = load_json_articles(ARCHIVE_PATH)
    existing_cache = load_existing_cache()
    articles, active_sources, total_sources = fetch_all_news(per_cat=10)
    print(f"[INFO] Fetched {len(articles)} live authoritative articles from {active_sources}/{total_sources} feeds")

    markets = fetch_markets()
    print(f"[INFO] Fetched {len(markets)} market quotes")

    earth_snapshot = fetch_earth_snapshot()
    print(
        f"[INFO] Earth snapshot: fires={len(earth_snapshot['wildfires'])}, "
        f"volcanoes={len(earth_snapshot['volcanoes'])}, "
        f"storms={len(earth_snapshot['storms'])}, quakes={len(earth_snapshot['earthquakes'])}"
    )

    cfg = detect_llm_config()
    exec_summary = None
    if cfg:
        print(f"[INFO] Running free AI deep Chinese analysis via {cfg['provider']} ({cfg['model']})...")
        exec_summary = enrich_articles_with_ai(articles, cfg, existing_cache)
    else:
        print("[INFO] No LLM API key detected in env; reusing cached Chinese items and native CN/TW feeds.")
        for a in articles:
            prev = existing_cache.get(a["id"])
            if prev and prev.get("fact_detail"):
                for k in ("region_zh", "lat", "lon", "title_zh", "tldr", "fact_detail", "context_impact", "outlook_prediction", "terms"):
                    if prev.get(k):
                        a[k] = prev[k]
                if not a.get("tldr"):
                    a["tldr"] = a["fact_detail"][:52]
            else:
                a["title_zh"] = a["title_en"]
                a["tldr"] = (a["summary_en"] or a["title_en"])[:85]
                a["fact_detail"] = a["summary_en"] or a["title_en"]
                a["context_impact"] = ""
                a["outlook_prediction"] = ""
                a["terms"] = []

    for a in articles:
        a["title_zh"] = clean_title(a.get("title_zh") or a.get("title_en"))
    before = len(articles)
    articles = cluster_duplicate_stories(articles)
    assign_featured(articles)
    print(f"[INFO] Merged duplicate stories: {before} -> {len(articles)}")

    active_articles, archive_articles = split_active_and_archive(
        articles, prev_briefing_articles, prev_archive_articles, now_cst
    )
    archive_articles = cluster_duplicate_stories(archive_articles)
    print(
        f"[INFO] Split window: active(<=48h)={len(active_articles)}, "
        f"archive(2d-{ARCHIVE_RETENTION_DAYS}d)={len(archive_articles)}"
    )

    if not exec_summary:
        exec_summary = {
            "headline": f"全球、两岸与游戏速览 · {now_cst.strftime('%m月%d日')}",
            "overview": f"本轮共聚合 {active_sources} 家国内外、台湾与国际权威信源，精选 {len(active_articles)} 条近 48 小时军事、政治、金融、游戏与科技动态。",
            "watchpoints": [
                "军事与地缘：盯紧中东海峡态势、西太演训与主要大国高层外交表态。",
                "两岸与市场：跟踪国内科技与政策动向、台海经贸与芯片供应链及美股波动。",
                "游戏与科娱：关注近期国内外新游版号、大作更新及行业风向。",
            ],
        }

    payload = {
        "date_cst": now_cst.strftime("%Y-%m-%d"),
        "updated_at_cst": now_cst.strftime("%m-%d %H:%M CST"),
        "market_updated_cst": f"{now_cst.strftime('%m-%d %H:%M')} 快照",
        "source_count": active_sources,
        "total_configured_sources": total_sources,
        "active_window_hours": ACTIVE_WINDOW_HOURS,
        "archive_retention_days": ARCHIVE_RETENTION_DAYS,
        "archive_count": len(archive_articles),
        "ai_enabled": bool(cfg),
        "executive_summary": exec_summary,
        "markets": markets,
        "earth_snapshot": earth_snapshot,
        "articles": active_articles,
    }

    archive_payload = {
        "retention_days": ARCHIVE_RETENTION_DAYS,
        "active_window_hours": ACTIVE_WINDOW_HOURS,
        "updated_at_cst": now_cst.strftime("%m-%d %H:%M CST"),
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
