/* =============================================================
   album.js — ラーメン（data/ramen.json）と旅のアルバム（data/travel.json）を描く
   データは「サイト更新」ツールか、GitHub の登録フォームから増える。
   ============================================================= */
(function () {
  "use strict";

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function dot(d) { return (d || "").replace(/-/g, "."); }
  function span(t) {
    if (!t.end || t.end === t.start) return dot(t.start);
    return dot(t.start) + " – " + dot(t.end.slice(0, 4) === t.start.slice(0, 4) ? t.end.slice(5) : t.end);
  }
  function image(src, alt, w, h) {
    var i = el("img");
    i.loading = "lazy"; i.alt = alt || "";
    if (w && h) { i.width = w; i.height = h; }
    i.src = src;
    return i;
  }
  function load(path) {
    return fetch(path, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(path); return r.json(); });
  }

  /* ---- 拡大表示（矢印キー・スワイプで前後へ）---- */
  var view, shown = [], at = 0;
  function openView(list, i) {
    shown = list;
    if (!view) {
      view = el("dialog", "al-view");
      view.setAttribute("aria-label", "写真の拡大表示");
      view.append(el("img"), el("p"));
      [["al-close", "閉じる", "fa-xmark", function () { view.close(); }],
       ["al-prev", "前の写真", "fa-chevron-left", function () { move(-1); }],
       ["al-next", "次の写真", "fa-chevron-right", function () { move(1); }]].forEach(function (b) {
        var e = el("button", b[0]);
        e.type = "button"; e.setAttribute("aria-label", b[1]); e.onclick = b[3];
        e.append(el("i", "fa-solid " + b[2]));
        view.append(e);
      });
      view.addEventListener("keydown", function (e) {
        if (e.key === "ArrowLeft") move(-1);
        if (e.key === "ArrowRight") move(1);
      });
      var x0 = null;
      view.addEventListener("touchstart", function (e) { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
      view.addEventListener("touchend", function (e) {
        var dx = x0 === null ? 0 : e.changedTouches[0].clientX - x0;
        if (Math.abs(dx) > 50) move(dx < 0 ? 1 : -1);
        x0 = null;
      });
      document.body.append(view);
    }
    at = i; move(0); view.showModal();
  }
  function move(d) {
    at = (at + d + shown.length) % shown.length;
    var img = view.querySelector("img");
    img.src = shown[at].src; img.alt = shown[at].text;
    view.querySelector("p").textContent = shown[at].text;
    view.querySelector(".al-prev").hidden = view.querySelector(".al-next").hidden = shown.length < 2;
  }
  function opener(src, alt, w, h, onclick) {
    var b = el("button", "al-open");
    b.type = "button"; b.setAttribute("aria-label", (alt || "写真") + "を拡大");
    b.append(image(src, "", w, h)); b.onclick = onclick;
    return b;
  }
  function fail(box) { box.replaceChildren(el("p", "al-empty", "読み込めませんでした。時間をおいて、もう一度開いてください。")); }

  /* ---- ラーメン ---- */
  var GENRES = { general: "一般", iekei: "家系", jiro: "二郎系" };
  function ramen(root) {
    var list = document.getElementById("ramen-list"), STEP = 24;
    load("data/ramen.json").then(function (d) {
      var items = d.items || [], genre = "", limit = STEP;
      if (!items.length) { list.replaceChildren(el("p", "al-empty", "まだ記録がありません。")); return; }
      var shops = new Set(items.map(function (x) { return x.shop; }));
      var count = document.getElementById("ramen-count");
      count.append(String(items.length), el("small", "", "杯"), String(shops.size), el("small", "", "店"));

      var bar = document.getElementById("ramen-filter"), pref = el("select"), word = el("input");
      var buttons = [["", "すべて"]].concat(Object.keys(GENRES).filter(function (g) {
        return items.some(function (x) { return x.genre === g; });
      }).map(function (g) { return [g, GENRES[g]]; })).map(function (g) {
        var b = el("button", "", g[1]);
        b.type = "button"; b.setAttribute("aria-pressed", g[0] === "");
        b.onclick = function () {
          genre = g[0]; limit = STEP;
          buttons.forEach(function (o) { o.setAttribute("aria-pressed", o === b); });
          draw();
        };
        return b;
      });
      pref.setAttribute("aria-label", "都道府県で絞る");
      pref.append(new Option("都道府県すべて", ""));
      var n = {};
      items.forEach(function (x) { if (x.pref) n[x.pref] = (n[x.pref] || 0) + 1; });
      Object.keys(n).sort(function (a, b) { return n[b] - n[a]; }).forEach(function (p) { pref.append(new Option(p + "（" + n[p] + "）", p)); });
      word.type = "search"; word.placeholder = "店名で探す"; word.setAttribute("aria-label", "店名で探す");
      pref.onchange = word.oninput = function () { limit = STEP; draw(); };
      bar.append.apply(bar, buttons.concat([pref, word]));
      bar.hidden = false;

      function draw() {
        var q = word.value.trim().toLowerCase();
        var hit = items.filter(function (x) {
          return (!genre || x.genre === genre) && (!pref.value || x.pref === pref.value) && (!q || x.shop.toLowerCase().indexOf(q) >= 0);
        });
        var all = hit.map(function (x) { return { src: x.photo, text: [x.shop, x.pref, dot(x.date)].filter(Boolean).join("　") }; });
        var grid = el("div", "al-grid");
        hit.slice(0, limit).forEach(function (x, i) {
          var card = el("div", "al-card"), body = el("div", "al-body"), meta = el("div", "al-meta");
          [dot(x.date), x.pref, x.genre !== "general" ? GENRES[x.genre] : ""].filter(Boolean).forEach(function (t) { meta.append(el("span", "", t)); });
          body.append(el("div", "al-name", x.shop), meta);
          card.append(opener(x.photo, x.shop, x.w, x.h, function () { openView(all, i); }), body);
          grid.append(card);
        });
        list.replaceChildren(hit.length ? grid : el("p", "al-empty", "条件に合うラーメンがありません。"));
        if (hit.length > limit) {
          var more = el("div", "al-more"), b = el("button", "btn btn--ghost", "もっと見る（残り" + (hit.length - limit) + "杯）");
          b.type = "button"; b.onclick = function () { limit += STEP; draw(); };
          more.append(b); list.append(more);
        }
      }
      draw();
    }).catch(function () { fail(list); });
  }

  /* ---- 旅のアルバム（一覧と、?id= で1件）---- */
  function travel() {
    var list = document.getElementById("trip-list"), id = new URLSearchParams(location.search).get("id");
    load("data/travel.json").then(function (d) {
      var trips = (d.trips || []).filter(function (t) { return t.title && t.photos.length; });
      var trip = trips.filter(function (t) { return t.id === id; })[0];
      if (trip) return one(trip);
      if (!trips.length) { list.replaceChildren(el("p", "al-empty", "まだ記録がありません。")); return; }
      var grid = el("div", "tr-grid");
      trips.forEach(function (t) {
        var a = el("a", "al-card"), th = el("div", "al-thumb"), body = el("div", "al-body"), meta = el("div", "al-meta");
        var c = t.photos.filter(function (p) { return p.src === t.cover; })[0] || t.photos[0];
        a.href = "travel.html?id=" + encodeURIComponent(t.id);
        th.append(image(c.src, "", c.w, c.h));
        meta.append(el("span", "", span(t)), el("span", "", "写真" + t.photos.length + "枚"));
        body.append(el("div", "al-name", t.title), meta);
        if (t.excerpt) body.append(el("div", "al-text", t.excerpt));
        a.append(th, body); grid.append(a);
      });
      list.replaceChildren(grid);
    }).catch(function () { fail(list); });

    function one(t) {
      document.title = t.title + "｜旅のアルバム｜-志遊- shiyu's station";
      document.getElementById("trip-title").textContent = t.title;
      document.getElementById("trip-lead").textContent = [span(t), t.excerpt].filter(Boolean).join("　");
      var box = el("div", "tr-photos"), all = t.photos.map(function (p) { return { src: p.src, text: p.caption || "" }; });
      t.photos.forEach(function (p, i) {
        var f = el("figure");
        f.append(opener(p.src, p.caption, p.w, p.h, function () { openView(all, i); }));
        if (p.caption) f.append(el("figcaption", "", p.caption));
        box.append(f);
      });
      var back = el("div", "al-more"), a = el("a", "btn btn--ghost", "旅の一覧へ");
      a.href = "travel.html"; back.append(a);
      list.replaceChildren(box, back);
    }
  }

  if (document.getElementById("ramen-list")) ramen();
  if (document.getElementById("trip-list")) travel();
})();
