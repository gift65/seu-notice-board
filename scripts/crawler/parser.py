from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from datetime import datetime
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

from bs4 import BeautifulSoup, Tag

ARTICLE_PATH = re.compile(r"/(\d{4})/(\d{4})/c\d+a(\d+)/page\.htm$", re.I)
DATE_TEXT = re.compile(r"(20\d{2})[-./年](\d{1,2})[-./月](\d{1,2})日?")
NAVIGATION = {"查看更多", "更多", "下一页", "上一页", "尾页", "部门简介", "首页", "返回"}
GENERIC_DETAIL_TITLES = {"通知公告", "新闻公告", "信息公开", "提示信息"}
CAMPUS_ONLY_MARKERS = ("仅允许校内地址访问", "您当前ip并非校内地址", "您当前 IP 并非校内地址")
FILE_PATH = re.compile(r"\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|txt|csv)(?:$|\?)", re.I)


@dataclass(frozen=True)
class ListedNotice:
    title: str
    origin_url: str
    publish_date: str | None
    source_id: str
    source: str
    column_url: str

    @property
    def key(self) -> str:
        return dedupe_key(self.origin_url, self.title, self.publish_date)

    @property
    def id(self) -> str:
        return stable_notice_id(self.key)


def normalize_space(value: str) -> str:
    return " ".join(value.replace("\u3000", " ").split())


def normalize_url(url: str, base: str) -> str:
    absolute = urljoin(base, url.strip())
    parsed = urlparse(absolute)
    query = urlencode([(k, v) for k, v in parse_qsl(parsed.query) if not k.lower().startswith("utm_")])
    return urlunparse((parsed.scheme or "https", parsed.netloc, parsed.path, "", query, ""))


def is_seu_or_wechat(url: str) -> bool:
    host = urlparse(url).hostname or ""
    return host == "seu.edu.cn" or host.endswith(".seu.edu.cn") or host == "mp.weixin.qq.com"


def is_access_restricted(html: str) -> bool:
    text = normalize_space(BeautifulSoup(html, "lxml").get_text(" ", strip=True))
    return any(marker in text for marker in CAMPUS_ONLY_MARKERS)


def canonical_article_url(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path.replace("/pagem.htm", "/page.htm")
    return urlunparse(("https", parsed.netloc, path, "", "", ""))


def dedupe_key(url: str, title: str = "", publish_date: str | None = None) -> str:
    parsed = urlparse(url)
    match = ARTICLE_PATH.search(parsed.path)
    if match and parsed.hostname:
        return f"{parsed.hostname.lower()}:{match.group(3)}"
    if parsed.hostname == "mp.weixin.qq.com":
        return f"wechat:{title.strip()}:{publish_date or ''}"
    if url:
        return canonical_article_url(url)
    return f"text:{title.strip()}:{publish_date or ''}"


def stable_notice_id(key: str) -> str:
    return hashlib.md5(key.encode("utf-8")).hexdigest()


def clean_title(value: str) -> str:
    text = normalize_space(value)
    text = re.sub(r"^(?:20\d{2}[-./年]\d{1,2}[-./月]\d{1,2}日?|\d{1,2}[-./月]\d{1,2}日?)\s*", "", text)
    text = re.sub(r"\s*(?:20\d{2}[-./年]\d{1,2}[-./月]\d{1,2}日?|\d{1,2}\s+20\d{2}\.\d{1,2})\s*$", "", text)
    text = re.sub(r"^(?:新闻|通知|公告|公示)\s+", "", text) if len(text) > 12 else text
    return text.strip(" _-—–·")


def valid_date(year: str, month: str, day: str) -> str | None:
    try:
        return datetime(int(year), int(month), int(day)).date().isoformat()
    except ValueError:
        return None


def date_from_url(url: str) -> str | None:
    match = ARTICLE_PATH.search(urlparse(url).path)
    if not match:
        return None
    return valid_date(match.group(1), match.group(2)[:2], match.group(2)[2:])


def nearby_date(anchor: Tag) -> str | None:
    node: Tag = anchor
    for _ in range(5):
        text = normalize_space(node.get_text(" ", strip=True))
        matches = list(DATE_TEXT.finditer(text))
        if not matches:
            for sibling in list(node.next_siblings)[:3]:
                if isinstance(sibling, Tag):
                    matches = list(DATE_TEXT.finditer(normalize_space(sibling.get_text(" ", strip=True))))
                    if matches:
                        break
        if matches:
            match = matches[-1]
            parsed = valid_date(*match.groups())
            if parsed:
                return parsed
        if not node.parent or not isinstance(node.parent, Tag) or node.name in {"body", "html"}:
            break
        node = node.parent
    return None


def _title_from_anchor(anchor: Tag) -> str:
    for attribute in ("title", "aria-label"):
        value = anchor.get(attribute)
        if isinstance(value, str) and clean_title(value):
            return clean_title(value)
    for selector in (".news_title", ".article_title", ".title", ".column-news-title", "h3", "h4"):
        child = anchor.select_one(selector)
        if child and clean_title(child.get_text(" ", strip=True)):
            return clean_title(child.get_text(" ", strip=True))
    lines = [clean_title(line) for line in anchor.get_text("\n", strip=True).splitlines()]
    lines = [line for line in lines if line and line not in NAVIGATION and not DATE_TEXT.fullmatch(line)]
    return lines[0] if lines else ""


def parse_list(html: str, column_url: str, source_id: str, source: str) -> list[ListedNotice]:
    soup = BeautifulSoup(html, "lxml")
    notices: list[ListedNotice] = []
    seen: set[str] = set()
    for anchor in soup.select("a[href]"):
        href = anchor.get("href")
        if not isinstance(href, str):
            continue
        url = normalize_url(href, column_url)
        is_article = bool(ARTICLE_PATH.search(urlparse(url).path))
        is_wechat = urlparse(url).hostname == "mp.weixin.qq.com"
        if not is_article and not is_wechat:
            continue
        title = _title_from_anchor(anchor)
        if not title or title in NAVIGATION or len(title) < 2:
            continue
        date = nearby_date(anchor) or date_from_url(url)
        key = dedupe_key(url, title, date)
        if key in seen:
            continue
        seen.add(key)
        notices.append(ListedNotice(title[:500], canonical_article_url(url) if is_article else url, date, source_id, source, column_url))
    return sorted(notices, key=lambda item: item.publish_date or "", reverse=True)


def list_page_urls(column_url: str, max_pages: int = 2) -> list[str]:
    urls = [column_url]
    if max_pages >= 2 and column_url.endswith("/list.htm"):
        urls.append(column_url[: -len("list.htm")] + "list2.htm")
    elif max_pages >= 2 and column_url.endswith("/list.psp"):
        urls.append(column_url[: -len("list.psp")] + "list2.psp")
    return urls


def _attachment_name(anchor: Tag) -> str:
    title = anchor.get("title")
    text = normalize_space(str(title) if isinstance(title, str) and title.strip() else anchor.get_text(" ", strip=True))
    return (text or "官网附件")[:500]


def _clean_body(node: Tag, page_url: str) -> tuple[str, list[dict[str, str]], list[str]]:
    attachments: list[dict[str, str]] = []
    fallback_links: list[str] = []
    for unwanted in node.select("script,style,noscript,form,button,.share,.bdsharebuttonbox"):
        unwanted.decompose()
    for iframe in node.select("iframe[src]"):
        src = iframe.get("src")
        if isinstance(src, str):
            url = normalize_url(src, page_url)
            if is_seu_or_wechat(url):
                fallback_links.append(url)
        iframe.decompose()
    for image in node.select("img[src]"):
        src = image.get("src")
        if not isinstance(src, str):
            image.decompose()
            continue
        url = normalize_url(src, page_url)
        if urlparse(url).scheme == "https" and (urlparse(url).hostname or "").endswith("seu.edu.cn"):
            image["src"] = url
            image["alt"] = str(image.get("alt") or "通知图片")[:200]
            image.attrs = {"src": url, "alt": image["alt"]}
        else:
            image.decompose()
    for anchor in node.select("a[href]"):
        href = anchor.get("href")
        if not isinstance(href, str):
            anchor.unwrap()
            continue
        url = normalize_url(href, page_url)
        if not is_seu_or_wechat(url) or urlparse(url).scheme not in {"http", "https"}:
            anchor.unwrap()
            continue
        if urlparse(url).scheme == "http" and (urlparse(url).hostname or "").endswith("seu.edu.cn"):
            url = urlunparse(urlparse(url)._replace(scheme="https"))
        anchor.attrs = {"href": url}
        if FILE_PATH.search(urlparse(url).path) or "/_upload/" in url or "download.jsp" in url:
            attachments.append({"name": _attachment_name(anchor), "url": url})
    unique = list({item["url"]: item for item in attachments}.values())
    return "".join(str(child) for child in node.children), unique, fallback_links


def parse_detail(html: str, page_url: str, fallback_title: str) -> tuple[str, str | None, list[dict[str, str]], str]:
    soup = BeautifulSoup(html, "lxml")
    title = ""
    for selector in (".arti_title", "h1.detail-title", ".detail-title", "h1"):
        for node in soup.select(selector):
            candidate = clean_title(node.get_text(" ", strip=True))
            if candidate and candidate not in GENERIC_DETAIL_TITLES:
                title = candidate
                break
        if title:
            break
    if not title:
        document_title = clean_title(soup.title.get_text(" ", strip=True) if soup.title else "")
        title = document_title if document_title not in GENERIC_DETAIL_TITLES else ""
    title = title or fallback_title
    metadata = " ".join(node.get_text(" ", strip=True) for selector in (".arti_metas", ".arti_info") for node in soup.select(selector))
    match = re.search(r"发布时间[：:]?\s*(20\d{2})[-./年](\d{1,2})[-./月](\d{1,2})", metadata or soup.get_text(" ", strip=True)[:5000])
    published = valid_date(*match.groups()) if match else None
    candidates: list[Tag] = []
    for selector in (".wp_articlecontent", ".v_news_content", "#vsb_content", ".wp_entry", ".article-content"):
        candidates.extend(node for node in soup.select(selector) if node not in candidates)
    body = max(candidates, key=lambda node: len(normalize_space(node.get_text(" ", strip=True))), default=None)
    if body is None or len(normalize_space(body.get_text(" ", strip=True))) < 20:
        article = soup.select_one("article")
        body = article if article and len(normalize_space(article.get_text(" ", strip=True))) >= 20 else body
    attachments: list[dict[str, str]] = []
    fallback_links: list[str] = []
    if body is not None:
        content, attachments, fallback_links = _clean_body(body, page_url)
    else:
        content = ""
    for anchor in soup.select("a[href]"):
        href = anchor.get("href")
        if not isinstance(href, str):
            continue
        url = normalize_url(href, page_url)
        if is_seu_or_wechat(url) and (FILE_PATH.search(urlparse(url).path) or "/_upload/" in url or "download.jsp" in url):
            if urlparse(url).scheme == "http" and (urlparse(url).hostname or "").endswith("seu.edu.cn"):
                url = urlunparse(urlparse(url)._replace(scheme="https"))
            attachments.append({"name": _attachment_name(anchor), "url": url})
    attachments = list({item["url"]: item for item in attachments}.values())[:50]
    plain = normalize_space(BeautifulSoup(content, "lxml").get_text(" ", strip=True))
    if len(plain) < 5:
        links = attachments + [{"name": "官网嵌入页面", "url": url} for url in fallback_links]
        if links:
            content = "<p>正文位于官网附件或嵌入页面，请点击下方官方链接查看。</p><ul>" + "".join(f'<li><a href="{item["url"]}">{item["name"]}</a></li>' for item in links) + "</ul>"
        else:
            content = "<p>官网未提供可提取的正文，请点击原文链接查看完整内容。</p>"
    if len(content) > 400000:
        content = "<p>" + plain[:399000] + "</p>"
    return content, published, attachments, title
