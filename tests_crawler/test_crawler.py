from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

import pytest
import yaml

from scripts.crawler.analysis import extract_deadlines, rule_analysis
from scripts.crawler.http import SourceError
from scripts.crawler.parser import ListedNotice, dedupe_key, is_access_restricted, parse_detail, parse_list, stable_notice_id
from scripts.crawler.pipeline import generate_ics, run


def test_news_title_uses_title_attribute_not_summary_and_date() -> None:
    html = '''<ul><li><a href="/2026/1213/c5486a594001/page.htm" title="东南大学召开高质量发展会议">东南大学召开高质量发展会议 本次会议详细介绍了学校发展情况与下一步安排 23 2026.12</a><span>2026.12.23</span></li></ul>'''
    rows = parse_list(html, "https://news.seu.edu.cn/5486/list.htm", "seu-news", "东大新闻网")
    assert rows[0].title == "东南大学召开高质量发展会议"
    assert rows[0].publish_date == "2026-12-23"


def test_cross_column_article_id_deduplication_and_stable_id() -> None:
    one = "https://jwc.seu.edu.cn/2026/1211/c71422a595048/page.htm"
    two = "https://jwc.seu.edu.cn/2026/1211/c68659a595048/page.htm"
    assert dedupe_key(one) == dedupe_key(two)
    assert stable_notice_id(dedupe_key(one)) == stable_notice_id(dedupe_key(two))
    assert stable_notice_id(dedupe_key(one)) == stable_notice_id(dedupe_key(one))
    assert len(stable_notice_id(dedupe_key(one))) == 32
    assert stable_notice_id(dedupe_key(one)).islower()


def test_empty_body_falls_back_to_attachment_and_iframe() -> None:
    html = '''<html><h1>材料通知</h1><div class="arti_metas">发布时间：2026-12-20</div><div class="wp_articlecontent"></div><a href="/_upload/article/files/a.pdf">附件：申请表.pdf</a><iframe src="https://jwc.seu.edu.cn/docs/123.pdf"></iframe></html>'''
    content, published, attachments, title = parse_detail(html, "https://jwc.seu.edu.cn/2026/1220/c1a2/page.htm", "备用标题")
    assert title == "材料通知"
    assert published == "2026-12-20"
    assert "正文位于官网附件或嵌入页面" in content
    assert "https://jwc.seu.edu.cn/_upload/article/files/a.pdf" in content
    assert attachments[0]["url"] == "https://jwc.seu.edu.cn/_upload/article/files/a.pdf"


def test_detail_title_skips_generic_banner_heading() -> None:
    html = '''<html><head><title>2027年暑期剑桥大学圣凯瑟琳学院项目报名通知</title></head><body><h1 class="inner-banner-title">通知公告</h1><h1 class="detail-title">2027年暑期剑桥大学圣凯瑟琳学院项目报名通知</h1><div class="wp_articlecontent"><p>请符合条件的本科生在规定时间内完成项目网上报名。</p></div></body></html>'''
    _, _, _, title = parse_detail(html, "https://jwc.seu.edu.cn/2026/1223/c1a2/page.htm", "通知公告")
    assert title == "2027年暑期剑桥大学圣凯瑟琳学院项目报名通知"


def test_relative_attachment_is_absolute() -> None:
    html = '''<div class="wp_articlecontent"><p>请按通知要求下载并填写申请材料，正文内容足够长。</p><a href="../files/form.docx">申请表.docx</a></div>'''
    content, _, attachments, _ = parse_detail(html, "https://jwc.seu.edu.cn/2026/1220/c1a2/page.htm", "材料通知")
    assert attachments == [{"name": "申请表.docx", "url": "https://jwc.seu.edu.cn/2026/1220/files/form.docx"}]
    assert 'href="https://jwc.seu.edu.cn/2026/1220/files/form.docx"' in content


def test_date_only_deadline_has_no_fake_time() -> None:
    listed = ListedNotice("报名通知", "https://jwc.seu.edu.cn/2026/1201/c1a2/page.htm", "2026-12-01", "seu-jwc", "教务处", "")
    notice = rule_analysis(listed, "<p>请各同学于2027年1月8日前完成网上报名。</p>")
    assert notice["deadline"] == "2027-01-08"
    assert notice["deadlineOccurrences"][0]["time"] is None


def test_core_action_includes_explicit_location_from_body() -> None:
    listed = ListedNotice("学术讲座", "https://jwc.seu.edu.cn/2026/1201/c1a2/page.htm", "2026-12-01", "seu-jwc", "教务处", "")
    notice = rule_analysis(listed, "<p>欢迎师生参加讲座。</p><p>举办地点：九龙湖校区纪忠楼报告厅，请提前入场。</p>")
    assert "地点：九龙湖校区纪忠楼报告厅" in notice["coreAction"]
    assert len(notice["coreAction"]) <= 240


def test_publish_date_is_not_deadline_without_context() -> None:
    text = "发布时间：2026-12-20。本通知介绍本学期教学工作安排，请师生知悉。"
    assert extract_deadlines(text, "2026-12-20", "a" * 32) == []


def test_pinned_old_articles_are_sorted_by_publish_date() -> None:
    html = '''<a title="置顶旧通知" href="/2021/0101/c1a1/page.htm">置顶旧通知</a><span>2021-01-01</span><a title="近期通知" href="/2026/1222/c1a2/page.htm">近期通知</a><span>2026-12-22</span>'''
    rows = parse_list(html, "https://jwc.seu.edu.cn/jsgl2/list.htm", "seu-jwc", "教务处")
    assert [row.title for row in rows] == ["近期通知", "置顶旧通知"]


def test_external_wechat_list_item_is_retained() -> None:
    html = '''<li><a href="https://mp.weixin.qq.com/s/abc123" title="微信公众号讲座通知">微信公众号讲座通知</a><span>2026-12-22</span></li>'''
    rows = parse_list(html, "https://jwc.seu.edu.cn/jsgl2/list.htm", "seu-jwc", "教务处")
    assert len(rows) == 1
    assert rows[0].origin_url == "https://mp.weixin.qq.com/s/abc123"
    assert rows[0].publish_date == "2026-12-22"


def test_campus_only_page_is_detected_and_generic_title_is_not_used() -> None:
    html = '''<html><head><title>提示信息</title></head><body><h1>提示信息</h1><div class="wp_articlecontent"><p>提示：您当前ip并非校内地址，该信息仅允许校内地址访问</p></div></body></html>'''
    assert is_access_restricted(html)
    assert not is_access_restricted('<div class="wp_articlecontent"><p>公开通知正文，面向校内师生。</p></div>')
    _, _, _, title = parse_detail(html, "https://rwxy.seu.edu.cn/2026/1203/c71811a591723/page.htm", "研究生学位论文开题及中期考核")
    assert title == "研究生学位论文开题及中期考核"


def full_notice(notice_id: str, source_id: str = "seu-jwc") -> dict:
    return {
        "id": notice_id, "canonicalId": notice_id, "sourceId": source_id, "source": "教务处", "title": "真实缓存通知" + notice_id,
        "publishDate": datetime.now().date().isoformat(), "originUrl": "https://jwc.seu.edu.cn/2026/1220/c1a2/page.htm",
        "categories": ["admin"], "contentType": "notice", "aiSummary": "缓存通知摘要。", "targetAudience": "校内师生", "coreAction": "查看原文",
        "deadline": None, "deadlineOccurrences": [], "analysisStatus": "completed", "revision": 1,
        "cleanContent": "<p>真实缓存正文，保留上次成功数据。</p>", "attachments": [], "firstSeen": datetime.now().astimezone().isoformat(),
        "lastCrawl": datetime.now().astimezone().isoformat(), "preview": "真实缓存正文",
    }


def prepare_project(tmp_path: Path, count: int = 4) -> None:
    (tmp_path / "config").mkdir()
    config = {"settings": {"request_delay_seconds": 0.5}, "sources": [{"id": "seu-jwc", "name": "教务处", "group": "校级部门", "homepage": "https://jwc.seu.edu.cn/", "column_urls": ["https://jwc.seu.edu.cn/jsgl2/list.htm"], "identities": ["undergraduate"], "enabled": True}]}
    (tmp_path / "config/sources.yaml").write_text(yaml.safe_dump(config, allow_unicode=True), "utf-8")
    details = tmp_path / "public/data/details"
    details.mkdir(parents=True)
    old = [full_notice(f"{index:032x}") for index in range(count)]
    (tmp_path / "public/data/index.json").write_text(json.dumps([{**item, "cleanContent": ""} for item in old]), "utf-8")
    for item in old:
        (details / f"{item['id']}.json").write_text(json.dumps(item), "utf-8")


def test_source_skips_external_and_campus_only_items(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    prepare_project(tmp_path, 0)
    config_path = tmp_path / "config/sources.yaml"
    config = yaml.safe_load(config_path.read_text("utf-8"))
    config["sources"][0].update({"id": "seu-rwxy", "name": "人文学院", "homepage": "https://rwxy.seu.edu.cn/", "column_urls": ["https://rwxy.seu.edu.cn/12623/list.htm"], "allow_external": False})
    config_path.write_text(yaml.safe_dump(config, allow_unicode=True), "utf-8")
    listing = '''<a title="公开通知" href="/2026/1223/c12623a101/page.htm">公开通知</a><span>2026-12-23</span><a title="校内资料" href="/2026/1223/c12623a102/page.htm">校内资料</a><span>2026-12-23</span><a title="公众号通知" href="https://mp.weixin.qq.com/s/abc123">公众号通知</a><span>2026-12-23</span>'''

    class Client:
        def __init__(self, *args) -> None: pass
        def get(self, url: str):
            if "list2.htm" in url:
                return type("Response", (), {"url": url, "text": ""})()
            if "list.htm" in url:
                return type("Response", (), {"url": url, "text": listing})()
            if "a102" in url:
                return type("Response", (), {"url": url, "text": '<h1>提示信息</h1><p>您当前ip并非校内地址，该信息仅允许校内地址访问</p>'})()
            return type("Response", (), {"url": url, "text": '<h1>公开通知</h1><div class="wp_articlecontent"><p>公开通知正文，请相关师生查阅并按要求办理。</p></div>'})()

    monkeypatch.setattr("scripts.crawler.pipeline.PoliteHttpClient", Client)
    result = run(tmp_path)
    rows = json.loads((tmp_path / "public/data/index.json").read_text("utf-8"))
    assert [row["title"] for row in rows] == ["公开通知"]
    assert rows[0]["originUrl"] == "https://rwxy.seu.edu.cn/2026/1223/c12623a101/page.htm"
    assert any("仅限校内地址访问" in warning for warning in result["meta"]["warnings"])
    assert any("外站链接跳过" in warning for warning in result["meta"]["warnings"])


def test_single_source_failure_preserves_cached_source(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    prepare_project(tmp_path, 0)
    cached = full_notice("a" * 32)
    cache_dir = tmp_path / ".cache/seu-crawler"
    cache_dir.mkdir(parents=True)
    (cache_dir / "cache.json").write_text(json.dumps({"details": {}, "sources": {"seu-jwc": [cached]}}), "utf-8")

    class FailedClient:
        def __init__(self, *args) -> None: pass
        def get(self, url: str): raise SourceError("HTTP 403")

    monkeypatch.setattr("scripts.crawler.pipeline.PoliteHttpClient", FailedClient)
    result = run(tmp_path)
    index = json.loads((tmp_path / "public/data/index.json").read_text("utf-8"))
    assert len(index) == 1
    assert index[0]["id"] == "a" * 32
    assert result["statuses"][0]["cachedFallback"] is True
    assert any("保留上次缓存" in warning for warning in result["meta"]["warnings"])


def test_drop_guard_rejects_more_than_fifty_percent_drop(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    prepare_project(tmp_path, 4)
    old = json.loads((tmp_path / "public/data/index.json").read_text("utf-8"))

    class OneItemClient:
        def __init__(self, *args) -> None: pass
        def get(self, url: str):
            if "list.htm" in url:
                return type("Response", (), {"url": url, "text": '<a title="唯一新通知" href="/2026/1223/c1a999/page.htm">唯一新通知</a><span>2026-12-23</span>'})()
            return type("Response", (), {"url": url, "text": '<h1>唯一新通知</h1><div class="wp_articlecontent"><p>请相关师生查阅真实通知内容并按要求办理。</p></div>'})()

    monkeypatch.setattr("scripts.crawler.pipeline.PoliteHttpClient", OneItemClient)
    result = run(tmp_path)
    current = json.loads((tmp_path / "public/data/index.json").read_text("utf-8"))
    assert result["dropped"] is True
    assert [item["id"] for item in current] == [item["id"] for item in old]
    assert any("拒绝覆盖" in warning for warning in result["meta"]["warnings"])


def test_ics_all_day_event_does_not_invent_2359() -> None:
    notice = full_notice("b" * 32)
    notice["deadlineOccurrences"] = [{"occurrenceId": "c" * 32, "label": "报名截止", "date": "2027-01-08", "time": None, "audience": None}]
    data = generate_ics([notice]).decode()
    assert "DTSTART;VALUE=DATE:20270108" in data
    assert "DTEND;VALUE=DATE:20270109" in data
    assert "235900" not in data
