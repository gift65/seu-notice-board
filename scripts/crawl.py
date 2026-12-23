#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.crawler.pipeline import run


def main() -> int:
    parser = argparse.ArgumentParser(description="抓取东南大学公开通知并生成 NotifSEU 静态数据")
    parser.parse_args()
    result = run(ROOT)
    print(json.dumps({"generatedAt": result["meta"]["generatedAt"], "noticeCount": result["meta"]["noticeCount"], "sourceCount": result["meta"]["sourceCount"], "warnings": result["meta"]["warnings"], "dropGuard": result["dropped"]}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
