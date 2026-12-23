from __future__ import annotations

import json
import os
import shutil
import tempfile
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

import yaml

from .analysis import CATEGORY_DEFINITIONS, append_location, enhance_with_llm, plain_text, rule_analysis
from .http import PoliteHttpClient, SourceError
from .parser import GENERIC_DETAIL_TITLES, ListedNotice, is_access_restricted, list_page_urls, parse_detail, parse_list


def load_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text("utf-8"))
    except (OSError, ValueError):
        return default


def atomic_json(path: Path, value: Any, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".{uuid.uuid4().hex}.tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":") if compact else None, indent=None if compact else 2), "utf-8")
    os.replace(temporary, path)


def _xml_text(parent: ET.Element, tag: str, value: str, attributes: dict[str, str] | None = None) -> None:
    ET.SubElement(parent, tag, attributes or {}).text = value


def generate_atom(notices: list[dict[str, Any]], public_url: str) -> bytes:
    ET.register_namespace("", "http://www.w3.org/2005/Atom")
    ns = "{http://www.w3.org/2005/Atom}"
    root = ET.Element(ns + "feed")
    _xml_text(root, ns + "title", "NotifSEU / 东大通知看板")
    _xml_text(root, ns + "id", public_url + "/")
    ET.SubElement(root, ns + "link", {"href": public_url + "/", "rel": "alternate"})
    ET.SubElement(root, ns + "link", {"href": public_url + "/atom.xml", "rel": "self"})
    _xml_text(root, ns + "updated", notices[0]["lastCrawl"] if notices else datetime.now().astimezone().isoformat())
    for notice in notices[:50]:
        entry = ET.SubElement(root, ns + "entry")
        link = f"{public_url}/#/detail/{notice['id']}"
        _xml_text(entry, ns + "title", notice["title"])
        _xml_text(entry, ns + "id", link)
        ET.SubElement(entry, ns + "link", {"href": link, "rel": "alternate"})
        _xml_text(entry, ns + "updated", notice["lastCrawl"])
        _xml_text(entry, ns + "published", (notice.get("publishDate") or date.today().isoformat()) + "T00:00:00+08:00")
        _xml_text(entry, ns + "summary", notice.get("aiSummary") or notice["title"])
        author = ET.SubElement(entry, ns + "author")
        _xml_text(author, ns + "name", notice["source"])
    return b'<?xml version="1.0" encoding="utf-8"?>\n' + ET.tostring(root, encoding="utf-8")


def ics_escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\r", "").replace("\n", "\\n")


def fold_ics_line(line: str) -> list[str]:
    encoded = line.encode("utf-8")
    if len(encoded) <= 74:
        return [line]
    result: list[str] = []
    current = ""
    for char in line:
        if len((current + char).encode("utf-8")) > (74 if not result else 73):
            result.append(current)
            current = char
        else:
            current += char
    if current:
        result.append(current)
    return [result[0], *[" " + item for item in result[1:]]]


def generate_ics(notices: list[dict[str, Any]]) -> bytes:
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//NotifSEU//SEU Public Notices//ZH-CN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:东大通知截止事项", "X-WR-TIMEZONE:Asia/Shanghai", "BEGIN:VTIMEZONE", "TZID:Asia/Shanghai", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0800", "TZOFFSETTO:+0800", "TZNAME:CST", "END:STANDARD", "END:VTIMEZONE"]
    stamp = datetime.now().astimezone().strftime("%Y%m%dT%H%M%S%z")
    for notice in notices:
        for occurrence in notice.get("deadlineOccurrences", []):
            lines.extend(["BEGIN:VEVENT", f"UID:{occurrence['occurrenceId']}@notifseu.local", f"DTSTAMP:{stamp}", f"SUMMARY:{ics_escape(occurrence['label'] + '｜' + notice['title'])}", f"DESCRIPTION:{ics_escape((notice.get('aiSummary') or '') + chr(10) + notice['originUrl'])}", f"URL:{notice['originUrl']}"])
            if occurrence.get("time"):
                value = occurrence["date"].replace("-", "") + "T" + occurrence["time"].replace(":", "") + "00"
                lines.append(f"DTSTART;TZID=Asia/Shanghai:{value}")
                lines.append(f"DTEND;TZID=Asia/Shanghai:{value}")
            else:
                start = datetime.strptime(occurrence["date"], "%Y-%m-%d").date()
                lines.append(f"DTSTART;VALUE=DATE:{start:%Y%m%d}")
                lines.append(f"DTEND;VALUE=DATE:{start + timedelta(days=1):%Y%m%d}")
            lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "\r\n".join(item for line in lines for item in fold_ics_line(line)).encode("utf-8") + b"\r\n"


def _source_status(source: dict[str, Any], notices: list[dict[str, Any]], generated_at: str, error: str | None, cached: bool) -> dict[str, Any]:
    dates = sorted((item["publishDate"] for item in notices if item.get("publishDate")), reverse=True)
    return {
        "sourceId": source["id"], "name": source["name"], "group": source["group"], "scope": source["name"],
        "homepage": source["homepage"], "channel": "website", "available": True, "status": "failed" if error and not notices else "partial" if error else "ok",
        "noticeCount": len(notices), "analyzedCount": len(notices), "expectedIntervalSeconds": 3600,
        "hasUpdates": True, "alerts": (["stale"] if cached else []) + (["partial"] if error else []),
        "latestArticleDate": dates[0] if dates else None, "lastAttemptAt": generated_at,
        "lastSuccessAt": None if error and not notices and not cached else generated_at,
        "freshnessSeconds": 0, "bodyCoverage": 1 if notices else 0, "analysisCoverage": 1 if notices else 0,
        "failureCategory": error, "retryPending": 0, "consecutiveFailures": 1 if error else 0,
        "durationSeconds": 0, "exitCode": 1 if error and not notices else 0,
        "cachedFallback": cached,
    }


def _external_notice(listed: ListedNotice, generated_at: str) -> dict[str, Any]:
    content = "<p>原文发布于外部页面/微信公众号，请点击下方原文链接查看。</p>"
    notice = rule_analysis(listed, content)
    return {**notice, "cleanContent": content, "attachments": [], "firstSeen": generated_at, "lastCrawl": generated_at, "metadataUpdatedAt": generated_at, "contentUpdatedAt": generated_at, "analysisUpdatedAt": generated_at}


def validate_snapshot(notices: list[dict[str, Any]]) -> None:
    ids: set[str] = set()
    for notice in notices:
        assert len(notice["id"]) == 32 and all(c in "0123456789abcdef" for c in notice["id"])
        assert notice["id"] not in ids
        ids.add(notice["id"])
        assert notice["title"] and notice["originUrl"] and notice["cleanContent"]
        assert isinstance(notice["attachments"], list)
        assert 1 <= len(notice["categories"]) <= 3
        for occurrence in notice.get("deadlineOccurrences", []):
            datetime.strptime(occurrence["date"], "%Y-%m-%d")
            assert occurrence["time"] is None or len(occurrence["time"]) == 5


def run(project_root: Path) -> dict[str, Any]:
    config = yaml.safe_load((project_root / "config/sources.yaml").read_text("utf-8"))
    settings = config.get("settings", {})
    cache_dir = project_root / ".cache/seu-crawler"
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_path = cache_dir / "cache.json"
    cache = load_json(cache_path, {"details": {}, "sources": {}})
    cache.setdefault("details", {})
    cache.setdefault("sources", {})
    public = project_root / "public"
    data_dir = public / "data"
    old_index = load_json(data_dir / "index.json", [])
    generated_at = datetime.now().astimezone().isoformat()
    today = datetime.now().astimezone().date()
    client = PoliteHttpClient(float(settings.get("request_delay_seconds", 0.65)), float(settings.get("request_timeout_seconds", 15)))
    notices: list[dict[str, Any]] = []
    source_statuses: list[dict[str, Any]] = []
    warnings: list[str] = []
    deduplicated: dict[str, dict[str, Any]] = {}
    source_counts: dict[str, int] = {}
    max_pages = min(2, int(settings.get("max_pages_per_column", 2)))
    for source in config["sources"]:
        if not source.get("enabled", True):
            continue
        listed_items: list[ListedNotice] = []
        source_errors: list[str] = []
        for column in source["column_urls"]:
            for page_number, page_url in enumerate(list_page_urls(column, max_pages)):
                try:
                    response = client.get(page_url)
                    rows = parse_list(response.text, response.url, source["id"], source["name"])
                    if rows:
                        newest = max((row.publish_date or "" for row in rows), default="")
                        if newest and newest < (today - timedelta(days=400)).isoformat():
                            raise SourceError(f"栏目内容停留在 {newest}，疑似旧模板")
                    if page_number == 0 and not rows:
                        raise SourceError("未解析到文章")
                    listed_items.extend(rows)
                except SourceError as exc:
                    if page_number == 0:
                        source_errors.append(f"{column}: {exc}")
                    else:
                        warnings.append(f"分页跳过 {page_url}: {exc}")
        unique_listed = list({item.key: item for item in listed_items}.values())
        if not unique_listed and source_errors:
            cached_notices = cache["sources"].get(source["id"], [])
            for item in cached_notices:
                deduplicated.setdefault(item["canonicalId"] or item["id"], item)
            error = "；".join(source_errors)
            warnings.append(f"{source['name']} 抓取失败，保留上次缓存：{error}")
            source_statuses.append(_source_status(source, cached_notices, generated_at, error, bool(cached_notices)))
            source_counts[source["id"]] = len(cached_notices)
            continue
        current: list[dict[str, Any]] = []
        for listed in sorted(unique_listed, key=lambda item: item.publish_date or "", reverse=True):
            if listed.publish_date and listed.publish_date < (today - timedelta(days=int(settings.get("retention_days", 180)))).isoformat():
                continue
            if listed.key in deduplicated:
                continue
            if listed.origin_url.startswith("https://mp.weixin.qq.com/"):
                if not source.get("allow_external", True):
                    warnings.append(f"外站链接跳过 {listed.origin_url}: {source['name']}仅保留学院官网原文")
                    continue
                notice = _external_notice(listed, generated_at)
            else:
                signature = f"{listed.title}|{listed.publish_date}|{listed.origin_url}"
                cached_detail = cache["details"].get(listed.id)
                if cached_detail and cached_detail.get("signature") == signature and cached_detail.get("title") not in GENERIC_DETAIL_TITLES:
                    detail = cached_detail
                else:
                    try:
                        response = client.get(listed.origin_url)
                        if is_access_restricted(response.text):
                            warnings.append(f"详情跳过 {listed.origin_url}: 仅限校内地址访问")
                            continue
                        content, detail_date, attachments, detail_title = parse_detail(response.text, response.url, listed.title)
                        detail = {"signature": signature, "cleanContent": content, "publishDate": detail_date, "attachments": attachments, "title": detail_title}
                        cache["details"][listed.id] = detail
                    except SourceError as exc:
                        warnings.append(f"详情跳过 {listed.origin_url}: {exc}")
                        continue
                original_listed = ListedNotice(detail.get("title") or listed.title, listed.origin_url, detail.get("publishDate") or listed.publish_date, listed.source_id, listed.source, listed.column_url)
                notice = rule_analysis(original_listed, detail["cleanContent"])
                notice = enhance_with_llm(notice, detail["cleanContent"], cache)
                notice["coreAction"] = append_location(notice["coreAction"], plain_text(detail["cleanContent"]))
                previous = next((item for item in old_index if item.get("id") == listed.id), None)
                first_seen = (previous or {}).get("firstSeen") or generated_at
                notice.update({"cleanContent": detail["cleanContent"], "attachments": detail["attachments"], "firstSeen": first_seen, "lastCrawl": generated_at, "metadataUpdatedAt": generated_at, "contentUpdatedAt": generated_at, "analysisUpdatedAt": generated_at, "preview": plain_text(detail["cleanContent"])[:200]})
            notice.setdefault("preview", plain_text(notice["cleanContent"])[:200])
            deduplicated[listed.key] = notice
            current.append(notice)
        cache["sources"][source["id"]] = current
        source_counts[source["id"]] = len(current)
        error = "；".join(source_errors) if source_errors else None
        if error:
            warnings.append(f"{source['name']} 部分栏目失败：{error}")
        source_statuses.append(_source_status(source, current, generated_at, error, False))
    notices = list(deduplicated.values())
    notices = [item for item in notices if (item.get("deadline") and item["deadline"] >= today.isoformat()) or not item.get("publishDate") or item["publishDate"] >= (today - timedelta(days=int(settings.get("retention_days", 180)))).isoformat()]
    notices.sort(key=lambda item: (item.get("publishDate") or "", item["id"]), reverse=True)
    notices = notices[: int(settings.get("max_notices", 1500))]
    validate_snapshot(notices)
    dropped = bool(old_index) and len(notices) < len(old_index) * 0.5
    if dropped:
        warnings.append(f"本轮仅 {len(notices)} 条，不足旧快照 {len(old_index)} 条的 50%，已拒绝覆盖核心数据")
        old_ids = {item["id"] for item in old_index}
        old_details = {item["id"]: load_json(data_dir / "details" / f"{item['id']}.json", None) for item in old_index}
        notices = [{**item, **(old_details.get(item["id"]) or {}), "cleanContent": (old_details.get(item["id"]) or {}).get("cleanContent", "")} for item in old_index]
        notices = [item for item in notices if item["id"] in old_ids and item["cleanContent"]]
    sources = []
    for source in config["sources"]:
        if source.get("enabled", True):
            sources.append({"id": source["id"], "name": source["name"], "group": source["group"], "noticeCount": sum(1 for item in notices if item.get("sourceId") == source["id"]), "homepage": source["homepage"]})
    categories = [{"key": key, "name": name, "description": description, "noticeCount": sum(1 for item in notices if key in item["categories"])} for key, name, description in CATEGORY_DEFINITIONS]
    seven_days = (today + timedelta(days=7)).isoformat()
    yesterday = (today - timedelta(days=1)).isoformat()
    stats = {"total": len(notices), "sourceCount": sum(1 for item in sources if item["noticeCount"]), "last7DaysDdl": sum(1 for item in notices if item.get("deadline") and today.isoformat() <= item["deadline"] <= seven_days), "last24hNew": sum(1 for item in notices if item.get("publishDate") and item["publishDate"] >= yesterday), "lastCrawlAt": generated_at}
    meta = {"generatedAt": generated_at, "version": 1, "noticeCount": len(notices), "sourceCount": len(sources), "warnings": warnings}
    status_payload = {"generatedAt": generated_at, "items": source_statuses}
    public_url = os.environ.get("SITE_PUBLIC_URL", "http://localhost:4173").strip().rstrip("/")
    staging = Path(tempfile.mkdtemp(prefix=".notifseu-data-", dir=public))
    try:
        (staging / "details").mkdir()
        for notice in notices:
            (staging / "details" / f"{notice['id']}.json").write_text(json.dumps(notice, ensure_ascii=False, separators=(",", ":")), "utf-8")
        index = [{**item, "cleanContent": ""} for item in notices]
        payloads = {"index.json": index, "sources.json": sources, "sources-status.json": status_payload, "categories.json": categories, "stats.json": stats, "meta.json": meta}
        for name, payload in payloads.items():
            (staging / name).write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":") if name == "index.json" else None, indent=None if name == "index.json" else 2), "utf-8")
        (staging / "atom.xml").write_bytes(generate_atom(notices, public_url))
        (staging / "calendar.ics").write_bytes(generate_ics(notices))
        data_dir.mkdir(parents=True, exist_ok=True)
        (data_dir / "details").mkdir(exist_ok=True)
        for notice in notices:
            os.replace(staging / "details" / f"{notice['id']}.json", data_dir / "details" / f"{notice['id']}.json")
        active_ids = {notice["id"] for notice in notices}
        for path in (data_dir / "details").glob("*.json"):
            if path.stem not in active_ids:
                path.unlink()
        for name in payloads:
            os.replace(staging / name, data_dir / name)
        os.replace(staging / "atom.xml", public / "atom.xml")
        os.replace(staging / "calendar.ics", public / "calendar.ics")
    finally:
        shutil.rmtree(staging, ignore_errors=True)
    atomic_json(cache_path, cache, compact=True)
    return {"meta": meta, "sources": sources, "statuses": source_statuses, "dropped": dropped}
