#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
data/travel.json から、旅ごとのページ travel/<id>.html・共有用の画像・サイトマップの旅の部分を作る。

「サイト更新」ツールと、GitHub の登録フォーム（build_photo_entry.py）の両方から呼ばれる。
何度動かしても同じ結果になる。変わらないファイルには触らず、data に無い旅のページは消す。
手で動かすとき: python scripts/build_trip_pages.py
"""
import glob
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE_URL = "https://shiyu-official.github.io/"
SAFE = re.compile(r"[a-z0-9][a-z0-9-]*")
SHARE = (1200, 630)      # X・LINE などに貼ったときに出る画像の大きさ


def esc(s):
    return html.escape(str(s or ""))


def dot(day):
    return (day or "").replace("-", ".")


def span(t):
    a, b = t.get("start") or "", t.get("end") or ""
    if not b or a == b:
        return dot(a)
    return dot(a) + " – " + dot(b[5:] if a[:4] == b[:4] else b)


def shown(doc):
    """ページを作る旅。題名と写真があるものだけ。新しい順。"""
    ts = [t for t in doc.get("trips", []) if t.get("title") and t.get("photos") and SAFE.fullmatch(t.get("id") or "") and t["id"] != "template"]
    return sorted(ts, key=lambda t: (t.get("start") or "", t["id"]), reverse=True)


def day_of(photo):
    """ファイル名の先頭にある撮影日（スマホからの登録には無い）。"""
    m = re.match(r"(\d{4})(\d\d)(\d\d)-", photo["src"].rsplit("/", 1)[-1])
    return "-".join(m.groups()) if m else ""


def figures(t):
    """写真の並び。日付順に並んでいる旅は、日ごとに区切る。"""
    days = [day_of(p) for p in t["photos"]]
    split = all(days) and days == sorted(days) and len(set(days)) > 1
    out, last = [], None
    for i, (p, d) in enumerate(zip(t["photos"], days)):
        if last is None or (split and d != last):
            if last is not None:
                out.append("</div>")
            if split:
                out.append('<h2 class="tr-day"><span>%d日目</span>%s</h2>' % (sorted(set(days)).index(d) + 1, dot(d)))
            out.append('<div class="tr-photos">')
            last = d
        cap = esc(p.get("caption"))
        out.append('<figure><button type="button" class="al-open" aria-label="%sを拡大"><img src="/%s" width="%d" height="%d" alt="%s"%s></button>%s</figure>'
                   % (cap or "写真", esc(p["src"]), p["w"], p["h"], cap, "" if i < 2 else ' loading="lazy"',
                      "<figcaption>%s</figcaption>" % cap if cap else ""))
    return "\n".join(out + ["</div>"])


def share_image(root, t):
    """表紙を横長に切り抜いた JPEG。作れない環境では表紙をそのまま使う。"""
    cover = t.get("cover") if t.get("cover") in [p["src"] for p in t["photos"]] else t["photos"][0]["src"]
    rel = "%s/share-%s.jpg" % (os.path.dirname(cover), os.path.splitext(os.path.basename(cover))[0])
    path = os.path.join(root, rel)
    if not os.path.exists(path):
        try:
            from PIL import Image, ImageOps
            with Image.open(os.path.join(root, cover)) as im:
                ImageOps.fit(im.convert("RGB"), SHARE, Image.LANCZOS, centering=(.5, .45)).save(path, "JPEG", quality=82, optimize=True)
        except Exception:
            return cover, cover
    return cover, rel


def neighbour(t, cls, label):
    return ('<a class="post-nav__link %s" href="/travel/%s.html"><span>%s</span>%s</a>' % (cls, t["id"], label, esc(t["title"]))
            if t else "<span></span>")


def page(template, t, older, newer, share):
    n = len(t["photos"])
    lead = (t.get("excerpt") or "").strip()
    parts = {
        "ID": t["id"], "TITLE": esc(t["title"]), "EXCERPT": esc(lead),
        "DESCRIPTION": esc("%sの旅のアルバム（%s・写真%d枚）。%s" % (t["title"], span(t), n, lead)),
        "DATE": esc(span(t)), "COUNT": str(n), "SHARE": SITE_URL + esc(share), "PHOTOS": figures(t),
        "LEAD": '<p class="lead">%s</p>' % esc(lead) if lead else "",
        "OLDER": neighbour(older, "post-nav__prev", "前の旅"), "NEWER": neighbour(newer, "post-nav__next", "次の旅"),
    }
    return re.sub(r"\{\{(\w+)\}\}", lambda m: parts[m.group(1)], template)


def with_trips(xml, trips):
    """サイトマップの、旅のページの行だけを入れ替える。"""
    lines = [x for x in xml.replace("\r\n", "\n").split("\n") if "/travel/" not in x]
    at = next((i for i, x in enumerate(lines) if "</urlset>" in x), None)
    if at is None:
        return xml
    lines[at:at] = ["  <url><loc>%stravel/%s.html</loc></url>" % (SITE_URL, t["id"]) for t in trips]
    return "\n".join(lines)


def read(path):
    try:
        with open(path, encoding="utf-8", newline="") as f:
            return f.read()
    except FileNotFoundError:
        return None


def write(path, text):
    if read(path) == text:
        return False
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    return True


def build(root=ROOT):
    """作り直したページの数を返す。"""
    template = read(os.path.join(root, "travel", "template.html"))
    data = read(os.path.join(root, "data", "travel.json"))
    if template is None or data is None:
        return 0
    template = template.replace("\r\n", "\n")
    trips, n, keep = shown(json.loads(data)), 0, set()
    for i, t in enumerate(trips):
        _, share = share_image(root, t)
        keep.add(share)
        n += write(os.path.join(root, "travel", t["id"] + ".html"),
                   page(template, t, trips[i + 1] if i + 1 < len(trips) else None, trips[i - 1] if i else None, share))
    names = {t["id"] + ".html" for t in trips} | {"template.html"}
    for p in glob.glob(os.path.join(root, "travel", "*.html")):
        if os.path.basename(p) not in names:
            os.remove(p)
    for p in glob.glob(os.path.join(root, "images", "travel", "*", "share-*.jpg")):
        if os.path.relpath(p, root).replace("\\", "/") not in keep:
            os.remove(p)
    xml = read(os.path.join(root, "sitemap.xml"))
    if xml is not None:
        write(os.path.join(root, "sitemap.xml"), with_trips(xml, trips))
    return n


if __name__ == "__main__":
    print("旅のページを %d 件作り直しました" % build())
