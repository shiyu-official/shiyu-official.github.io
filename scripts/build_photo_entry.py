#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GitHub Issue フォーム（ラーメンを追加／旅の写真を追加）を解析し、
data/ramen.json か data/travel.json に追記して、写真を縮小して images/ に保存する。

使い方（Action内）: 環境変数 ISSUE_BODY・ISSUE_NUMBER・ENTRY_KIND（ramen / travel）を渡して実行。
同じ Issue を編集して動かし直すと、前回の登録を置き換える（二重には増えない）。
"""
import datetime
import io
import json
import os
import re
import sys
import urllib.parse
import urllib.request

import build_trip_pages
from build_dormy_visit import ROOT, normalize_date, parse_issue, strip_image_md

GENRES = {"一般": "general", "家系": "iekei", "二郎系": "jiro"}
SIZE = {"ramen": 1000, "travel": 1600}
IMAGE = re.compile(r"""!\[[^\]]*\]\((https://[^\s)]+)\)|<img[^>]*\bsrc=["']?(https://[^"'>\s]+)[^>]*>|(https://github\.com/user-attachments/assets/[\w-]+)""", re.I)


class EntryError(Exception):
    pass


def value(fields, name):
    v = fields.get(name, "").strip()
    return "" if v in ("_No response_", "None") else v


def images(text):
    """[(写真のURL, その写真の説明)]。説明は、写真と同じ行か、すぐ下の行に書かれた文字。"""
    out = []
    for line in text.split("\n"):
        urls = [next(g for g in m.groups() if g) for m in IMAGE.finditer(line)]
        words = strip_image_md(line).strip()
        for u in urls:
            out.append([u, words if len(urls) == 1 else ""])
        if words and not urls and out and not out[-1][1]:
            out[-1][1] = words
    return out


def download(url):
    host = urllib.parse.urlparse(url).hostname or ""
    if not (host == "github.com" or host.endswith(".githubusercontent.com")):
        raise EntryError("GitHub に添付した写真だけ使えます。")
    req = urllib.request.Request(url, headers={"User-Agent": "shiyu-photo-bot/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def save_photo(url, rel, edge):
    """向きを直して縮小し、画素だけを保存する（撮影場所などの情報は残さない）。"""
    from PIL import Image, ImageOps
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(download(url)))).convert("RGB")
    except EntryError:
        raise
    except Exception as e:
        raise EntryError("写真を読めませんでした。JPEG か PNG で添付してください。") from e
    im.thumbnail((edge, edge))
    clean = Image.new("RGB", im.size)
    clean.paste(im)
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    clean.save(path, "WEBP", quality=80, method=6)
    return clean.size


def load(name, key):
    try:
        with open(os.path.join(ROOT, "data", name), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {key: []}


def save(name, doc):
    with open(os.path.join(ROOT, "data", name), "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write("\n")


def day_of(fields):
    d = normalize_date(value(fields, "日付"))
    if not d:
        return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=9)).date().isoformat()
    try:
        return datetime.date.fromisoformat(d).isoformat()
    except ValueError:
        raise EntryError("日付は 2026-01-31 の形で入力してください。")


def add_ramen(fields, number):
    shop, pics, day = re.sub(r"\s+", " ", value(fields, "店名")), images(fields.get("写真", "")), day_of(fields)
    if not shop:
        raise EntryError("店名を入力してください。")
    if not pics:
        raise EntryError("写真を添付してください。")
    doc, mine = load("ramen.json", "items"), []
    for i, (url, _) in enumerate(pics, 1):
        pid = "issue-%d-%d" % (number, i)
        rel = "images/ramen/%s.webp" % pid
        w, h = save_photo(url, rel, SIZE["ramen"])
        mine.append({"id": pid, "shop": shop, "genre": GENRES.get(value(fields, "系統"), "general"), "date": day,
                     "pref": value(fields, "都道府県"), "photo": rel, "w": w, "h": h})
    rest = [x for x in doc["items"] if not x["id"].startswith("issue-%d-" % number)]
    doc["items"] = sorted(rest + mine, key=lambda x: (x["date"], x["id"]), reverse=True)
    save("ramen.json", doc)
    return "ラーメンに「%s」を%d枚追加しました" % (shop, len(mine))


def add_travel(fields, number):
    title, pics, day = re.sub(r"\s+", " ", value(fields, "旅の題名")), images(fields.get("写真", "")), day_of(fields)
    if not title:
        raise EntryError("旅の題名を入力してください。")
    if not pics:
        raise EntryError("写真を添付してください。")
    doc = load("travel.json", "trips")
    trip = next((t for t in doc["trips"] if t["title"] == title), None)
    new = trip is None
    if new:
        trip = {"id": "issue-%d" % number, "title": title, "excerpt": "", "start": day, "end": day, "cover": "", "photos": []}
        doc["trips"] = [t for t in doc["trips"] if t["id"] != trip["id"]] + [trip]
    trip["excerpt"] = value(fields, "ひとこと") or trip["excerpt"]
    trip["start"], trip["end"] = min(trip["start"] or day, day), max(trip["end"] or day, day)
    mark = "/issue-%d-" % number
    trip["photos"] = [p for p in trip["photos"] if mark not in p["src"]]
    for i, (url, words) in enumerate(pics, 1):
        rel = "images/travel/%s/issue-%d-%d.webp" % (trip["id"], number, i)
        w, h = save_photo(url, rel, SIZE["travel"])
        trip["photos"].append({"src": rel, "w": w, "h": h, "caption": words})
    if trip["cover"] not in [p["src"] for p in trip["photos"]]:
        trip["cover"] = trip["photos"][0]["src"]
    doc["trips"].sort(key=lambda t: t["start"], reverse=True)
    save("travel.json", doc)
    build_trip_pages.build(ROOT)
    return "旅のアルバム「%s」%s%d枚追加しました" % (title, "を作り、写真を" if new else "に写真を", len(pics))


def main():
    try:
        kind, number = os.environ.get("ENTRY_KIND", ""), int(os.environ.get("ISSUE_NUMBER") or 0)
        fields = parse_issue(os.environ.get("ISSUE_BODY", ""))
        if kind not in ("ramen", "travel") or not number:
            raise EntryError("登録フォームから送ってください。")
        msg, status = (add_ramen if kind == "ramen" else add_travel)(fields, number), "ok"
    except EntryError as e:
        msg, status = str(e), "error"
    print("STATUS=" + status)
    print("MESSAGE=" + msg)
    return 0


if __name__ == "__main__":
    sys.exit(main())
