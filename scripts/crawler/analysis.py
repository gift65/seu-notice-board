from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timedelta
from typing import Any

import requests
from bs4 import BeautifulSoup

CATEGORY_DEFINITIONS = [
    ("course_selection", "选课通知", "选课、退课、补选、重修选课"),
    ("exam", "考试安排", "期末、补考、缓考、四六级"),
    ("scholarship", "奖学金", "申请、评审、公示、助学金"),
    ("academic_lecture", "学术讲座", "报告、讲座、研讨会"),
    ("campus_event", "校园活动", "文化活动、社团、文体赛事"),
    ("enrollment", "招生信息", "本科生、研究生、留学生招生"),
    ("course_info", "教学安排", "教学计划、调停课、教室借用"),
    ("graduation", "毕业相关", "论文、答辩、学位授予、离校"),
    ("internship_job", "实习就业", "实习、招聘、宣讲会"),
    ("library", "图书馆通知", "服务、资源、开放时间"),
    ("admin", "行政通知", "综合行政、办公室、院系管理"),
    ("research", "科研通知", "科研项目、基金申请"),
    ("competition", "竞赛通知", "学科竞赛、挑战杯"),
    ("abroad", "国际交流", "交换生、留学项目"),
    ("party", "党建团学", "党建、团组织、思政"),
    ("logistics", "后勤服务", "食堂、宿舍、班车、医疗"),
    ("other", "其他通知", "其他校园通知"),
]
CATEGORY_KEYS = {item[0] for item in CATEGORY_DEFINITIONS}
CATEGORY_RULES = [
    ("course_selection", re.compile(r"选课|退课|补选|重修|课程选择")),
    ("exam", re.compile(r"考试|考场|四六级|成绩复核|补考|缓考")),
    ("scholarship", re.compile(r"奖学金|助学金|资助|困难认定|返乡补助")),
    ("academic_lecture", re.compile(r"讲座|学术报告|论坛|研讨会|讲坛|沙龙")),
    ("campus_event", re.compile(r"校园活动|文化节|读书会|工作坊|社团|文体|公开课")),
    ("enrollment", re.compile(r"招生|推免|推荐免试|研究生复试|新生|录取")),
    ("course_info", re.compile(r"教学安排|调课|停课|教材|培养方案|课程安排|毕业设计")),
    ("graduation", re.compile(r"毕业|学位|论文|答辩|离校|开题|中期考核")),
    ("internship_job", re.compile(r"招聘|就业|实习|宣讲会|岗位|劳务派遣")),
    ("library", re.compile(r"图书馆|借阅|数据库|馆藏")),
    ("research", re.compile(r"科研|基金|项目申报|课题|立项|SRTP", re.I)),
    ("competition", re.compile(r"竞赛|大赛|挑战杯|选拔赛|数学建模")),
    ("abroad", re.compile(r"国际交流|交换生|留学|海外|暑期学校|国际组织")),
    ("party", re.compile(r"党建|党支部|团委|团学|思政|入党|信仰")),
    ("logistics", re.compile(r"后勤|食堂|宿舍|班车|停水|供电|校医院|体检")),
    ("admin", re.compile(r"通知|公示|公告|任免|管理|安排")),
]
ACTION_WORDS = re.compile(r"通知|申请|报名|截止|考试|评审|讲座|提交|开展|举行|参加|办理|公示|开放")
DEADLINE_CONTEXT = re.compile(r"截止|报名|申请期限|申请时间|提交材料|材料提交|报送|考试时间|举办时间|活动时间|举行时间|受理时间|答辩时间|开放时间|请于|前完成|前提交|前报")
DATE_PATTERN = re.compile(r"(?:(20\d{2})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日?(?:\s*(?:上午|下午|中午|晚上)?\s*(\d{1,2})[:：时](\d{1,2})?分?)?")
NUMERIC_DATE = re.compile(r"(20\d{2})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2})[:：](\d{1,2}))?")
LOCATION_PATTERN = re.compile(r"(?:举办地点|会议地点|活动地点|集合地点|地点)\s*[:：]\s*([^，。；\n]{2,60})")


def plain_text(html: str) -> str:
    return BeautifulSoup(html, "lxml").get_text("\n", strip=True)


def infer_categories(title: str, content: str) -> list[str]:
    text = title + "\n" + content[:8000]
    ranked = [(index, key) for index, (key, pattern) in enumerate(CATEGORY_RULES) if pattern.search(text)]
    result = [key for _, key in sorted(ranked, key=lambda row: (0 if CATEGORY_RULES[row[0]][1].search(title) else 1, row[0]))[:3]]
    return result or ["other"]


def infer_content_type(title: str, source_id: str) -> str:
    if re.search(r"公示|拟推荐|拟立项|结果公示|拟录取", title):
        return "public_notice"
    if source_id == "seu-news" or re.search(r"新闻|举行.*会议|取得.*进展|荣获|喜报", title):
        return "news"
    if re.search(r"通知|公告|报名|招聘|安排|办法", title):
        return "notice"
    return "other"


def infer_audience(title: str, text: str, configured: list[str]) -> str:
    combined = title + "\n" + text[:1000]
    if re.search(r"【?本科生|【本】|全体本科", combined):
        return "本科生"
    if re.search(r"【?研究生|【研】|全体研究生|硕士研究生|博士研究生", combined):
        return "研究生"
    if re.search(r"新生|2026级", combined):
        return "新生及相关师生"
    opening = text[:500]
    match = re.search(r"(各[^\n。；：:]{2,80}(?:校区|学院|单位|研究生|同学|师生)[^\n。；：:]{0,40})[：:]", opening)
    if match:
        return match.group(1)[:200]
    if configured == ["graduate"]:
        return "研究生及相关院系"
    return "校内师生"


def extract_location(text: str) -> str:
    match = LOCATION_PATTERN.search(text[:80000])
    if not match:
        return ""
    return re.sub(r"\s+", " ", match.group(1)).strip()[:60]


def append_location(action: str, text: str) -> str:
    location = extract_location(text)
    if location and location not in action:
        action = f"{action} · 地点：{location}"
    return action[:240]


def infer_core_action(title: str, text: str) -> str:
    action = "查阅通知原文并按说明办理"
    candidates = re.split(r"[。；\n]", text[:6000])
    for sentence in candidates:
        if re.search(r"网上报名|在线报名|系统报名|提交申请材料|提交材料|参加讲座|参加考试|现场报名|网上报名|下载附件|查看附件|办理", sentence):
            action = re.sub(r"^(?:\d+[.、]|[一二三四五六七八九十]+[、.])\s*", "", sentence).strip()[:120]
            break
    else:
        if "讲座" in title or "报告会" in title:
            action = "按通知时间地点参加讲座"
        elif "公示" in title:
            action = "查阅公示内容并按说明反馈意见"
        elif "招聘" in title:
            action = "查阅岗位要求并按规定提交申请"
    return append_location(action, text)


def summarize(title: str, text: str) -> str:
    sentences = [re.sub(r"\s+", " ", item).strip() for item in re.split(r"[。！？；\n]", text[:10000])]
    for sentence in sentences:
        if len(sentence) < 12 or not ACTION_WORDS.search(sentence):
            continue
        if re.fullmatch(r"(?:各|各位|全校|有关|相关)[\w、，,：: ]+", sentence):
            continue
        sentence = re.sub(r"^(?:各学院|各单位|各位老师|各位同学|各有关部门)[，,：:]?", "", sentence)
        return (sentence[:76] + ("…" if len(sentence) > 76 else "。"))
    return title[:76] + ("…" if len(title) > 76 else "。")


def _infer_year(month: int, day: int, publish_date: str | None, explicit_year: int | None) -> int | None:
    if explicit_year:
        return explicit_year
    if not publish_date:
        return None
    published = datetime.strptime(publish_date, "%Y-%m-%d").date()
    try:
        candidate = published.replace(month=month, day=day)
    except ValueError:
        return None
    if candidate < published - timedelta(days=45):
        return published.year + 1
    return published.year


def extract_deadlines(text: str, publish_date: str | None, notice_id: str) -> list[dict[str, Any]]:
    occurrences: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str | None]] = set()
    sentences = re.split(r"[。；\n]", text[:80000])
    for sentence in sentences:
        if not DEADLINE_CONTEXT.search(sentence):
            continue
        label = "截止办理"
        if re.search(r"报名", sentence):
            label = "报名截止" if re.search(r"截止|请于|之前|前完成", sentence) else "报名时间"
        elif re.search(r"材料|提交|报送", sentence):
            label = "材料提交"
        elif re.search(r"考试|答辩", sentence):
            label = "考试或答辩时间"
        elif re.search(r"举办|举行|活动|讲座|开放时间", sentence):
            label = "活动开始"
        matches = list(DATE_PATTERN.finditer(sentence))
        if not matches:
            matches = list(NUMERIC_DATE.finditer(sentence))
        for match in matches[:6]:
            year_text, month_text, day_text, hour_text, minute_text = match.groups()
            year = _infer_year(int(month_text), int(day_text), publish_date, int(year_text) if year_text else None)
            if year is None:
                continue
            try:
                date = datetime(year, int(month_text), int(day_text)).date().isoformat()
            except ValueError:
                continue
            time = None
            if hour_text is not None:
                hour = int(hour_text)
                minute = int(minute_text or 0)
                if hour > 23 or minute > 59:
                    continue
                if re.search(r"下午|晚上", sentence) and hour < 12:
                    hour += 12
                time = f"{hour:02d}:{minute:02d}"
            key = (label, date, time)
            if key in seen:
                continue
            seen.add(key)
            occurrence_id = hashlib.md5(f"{notice_id}:{label}:{date}:{time}".encode()).hexdigest()
            occurrences.append({"occurrenceId": occurrence_id, "label": label, "date": date, "time": time, "audience": None})
    occurrences.sort(key=lambda item: (item["date"], item["time"] or "", item["occurrenceId"]))
    return occurrences[:20]


def rule_analysis(listed: Any, clean_content: str) -> dict[str, Any]:
    text = plain_text(clean_content)
    occurrences = extract_deadlines(text, listed.publish_date, listed.id)
    return {
        "id": listed.id,
        "canonicalId": listed.id,
        "sourceId": listed.source_id,
        "source": listed.source,
        "title": listed.title,
        "publishDate": listed.publish_date,
        "originUrl": listed.origin_url,
        "categories": infer_categories(listed.title, text),
        "contentType": infer_content_type(listed.title, listed.source_id),
        "aiSummary": summarize(listed.title, text),
        "targetAudience": infer_audience(listed.title, text, []),
        "coreAction": infer_core_action(listed.title, text),
        "deadline": occurrences[0]["date"] if occurrences else None,
        "deadlineOccurrences": occurrences,
        "analysisStatus": "completed",
        "revision": 1,
    }


def enhance_with_llm(notice: dict[str, Any], clean_content: str, cache: dict[str, Any]) -> dict[str, Any]:
    api_key = os.environ.get("SUMMARY_API_KEY", "").strip()
    base_url = os.environ.get("SUMMARY_BASE_URL", "").strip().rstrip("/")
    model = os.environ.get("SUMMARY_MODEL", "").strip()
    if not api_key or not base_url or not model:
        return notice
    digest = hashlib.sha256(clean_content.encode()).hexdigest()
    cache_key = f"llm:{digest}"
    if cache_key in cache:
        return {**notice, **cache[cache_key]}
    prompt = "从东南大学通知中提取 JSON，仅返回 summary,categories,contentType,targetAudience,coreAction,deadlineOccurrences。日期只取明确办理或活动上下文，无时刻 time=null。正文：\n" + plain_text(clean_content)[:24000]
    try:
        response = requests.post(base_url + "/chat/completions", headers={"Authorization": f"Bearer {api_key}"}, json={"model": model, "messages": [{"role": "user", "content": prompt}], "response_format": {"type": "json_object"}, "temperature": 0}, timeout=15)
        response.raise_for_status()
        data = json.loads(response.json()["choices"][0]["message"]["content"])
        result: dict[str, Any] = {}
        if isinstance(data.get("summary"), str) and data["summary"].strip():
            result["aiSummary"] = data["summary"].strip()[:500]
        if isinstance(data.get("categories"), list) and 1 <= len(data["categories"]) <= 3 and all(item in CATEGORY_KEYS for item in data["categories"]):
            result["categories"] = data["categories"]
        if data.get("contentType") in {"news", "notice", "public_notice", "other"}:
            result["contentType"] = data["contentType"]
        for source, target in (("targetAudience", "targetAudience"), ("coreAction", "coreAction")):
            if isinstance(data.get(source), str) and data[source].strip():
                result[target] = data[source].strip()[:500]
        if isinstance(data.get("deadlineOccurrences"), list):
            valid = []
            for item in data["deadlineOccurrences"][:20]:
                if not isinstance(item, dict) or not isinstance(item.get("date"), str) or not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", item["date"]):
                    continue
                if item.get("time") is not None and not (isinstance(item.get("time"), str) and re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", item["time"])):
                    continue
                date = item["date"]
                time = item.get("time")
                label = str(item.get("label") or "办理时间")[:200]
                valid.append({"occurrenceId": hashlib.md5(f"{notice['id']}:{label}:{date}:{time}".encode()).hexdigest(), "label": label, "date": date, "time": time, "audience": None})
            if valid:
                result["deadlineOccurrences"] = valid
                result["deadline"] = valid[0]["date"]
        cache[cache_key] = result
        return {**notice, **result}
    except (requests.RequestException, ValueError, KeyError, TypeError):
        return notice
