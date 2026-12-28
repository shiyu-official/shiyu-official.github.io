/* =============================================================
   album.js — ラーメン（data/ramen.json）と旅のアルバム（data/travel.json）を描く
   旅ごとのページ travel/*.html は scripts/build_trip_pages.py が作り、ここは写真の拡大だけを受け持つ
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

  /* ---- 旅のアルバムの一覧 ---- */
  var AREAS = [["北海道", "北海道"], ["東北", "青森 岩手 宮城 秋田 山形 福島"], ["関東", "茨城 栃木 群馬 埼玉 千葉 東京 神奈川"],
    ["中部", "新潟 富山 石川 福井 山梨 長野 岐阜 静岡 愛知"], ["近畿", "三重 滋賀 京都 大阪 兵庫 奈良 和歌山"],
    ["中国", "鳥取 島根 岡山 広島 山口"], ["四国", "徳島 香川 愛媛 高知"], ["九州・沖縄", "福岡 佐賀 長崎 熊本 大分 宮崎 鹿児島 沖縄"]];
  /* 旅の地方。写真の都道府県から決め、無ければ題名の都道府県を使う */
  function areasOf(t) {
    var prefs = t.photos.map(function (p) { return p.pref || ""; }).filter(Boolean).join(" ") || t.title;
    prefs = prefs.replace(/東京都/g, "東京");      // 「東京都」を京都と取り違えない
    return AREAS.filter(function (a) { return a[1].split(" ").some(function (n) { return prefs.indexOf(n) >= 0; }); }).map(function (a) { return a[0]; });
  }
  function choice(label, all, list) {
    var s = el("select");
    s.setAttribute("aria-label", label);
    s.append(new Option(all, ""));
    list.forEach(function (x) { s.append(new Option(x[1], x[0])); });
    return s;
  }
  function travel(list) {
    var id = new URLSearchParams(location.search).get("id"), STEP = 24;
    load("data/travel.json").then(function (d) {
      var trips = (d.trips || []).filter(function (t) { return t.title && t.photos.length; });
      if (trips.some(function (t) { return t.id === id; })) { location.replace("travel/" + encodeURIComponent(id) + ".html"); return; }   // 以前のアドレス
      if (!trips.length) { list.replaceChildren(el("p", "al-empty", "まだ記録がありません。")); return; }
      var shots = trips.reduce(function (n, t) { return n + t.photos.length; }, 0), limit = STEP;
      document.getElementById("trip-count").append(String(trips.length), el("small", "", "旅"), String(shots), el("small", "", "枚"));

      function tally(of) {
        var n = {};
        trips.forEach(function (t) { of(t).forEach(function (k) { n[k] = (n[k] || 0) + 1; }); });
        return n;
      }
      var years = tally(function (t) { return t.start ? [t.start.slice(0, 4)] : []; }), areas = tally(areasOf);
      var year = choice("年で絞る", "すべての年", Object.keys(years).sort().reverse().map(function (y) { return [y, y + "年（" + years[y] + "）"]; }));
      var area = choice("地方で絞る", "すべての地方", AREAS.filter(function (a) { return areas[a[0]]; }).map(function (a) { return [a[0], a[0] + "（" + areas[a[0]] + "）"]; }));
      var bar = document.getElementById("trip-filter");
      year.onchange = area.onchange = function () { limit = STEP; draw(); };
      bar.append(year, area);
      bar.hidden = trips.length < 4;            // 数件のうちは絞るまでもない

      function draw() {
        var hit = trips.filter(function (t) {
          return (!year.value || (t.start || "").slice(0, 4) === year.value) && (!area.value || areasOf(t).indexOf(area.value) >= 0);
        });
        var grid = el("div", "tr-grid");
        hit.slice(0, limit).forEach(function (t) {
          var a = el("a", "al-card"), th = el("div", "al-thumb"), body = el("div", "al-body"), meta = el("div", "al-meta");
          var c = t.photos.filter(function (p) { return p.src === t.cover; })[0] || t.photos[0];
          a.href = "travel/" + encodeURIComponent(t.id) + ".html";
          th.append(image(c.src, "", c.w, c.h));
          meta.append(el("span", "", span(t)), el("span", "", "写真" + t.photos.length + "枚"));
          body.append(el("div", "al-name", t.title), meta);
          if (t.excerpt) body.append(el("div", "al-text", t.excerpt));
          a.append(th, body); grid.append(a);
        });
        list.replaceChildren(hit.length ? grid : el("p", "al-empty", "条件に合う旅がありません。"));
        if (hit.length > limit) {
          var more = el("div", "al-more"), b = el("button", "btn btn--ghost", "もっと見る（残り" + (hit.length - limit) + "件）");
          b.type = "button"; b.onclick = function () { limit += STEP; draw(); };
          more.append(b); list.append(more);
        }
      }
      draw();
    }).catch(function () { fail(list); });
  }

  /* ---- 旅ごとのページ（写真はページに書かれている。拡大だけをここで付ける）---- */
  function trip(root) {
    var opens = Array.prototype.slice.call(root.querySelectorAll(".al-open"));
    var all = opens.map(function (b) { var i = b.querySelector("img"); return { src: i.getAttribute("src"), text: i.alt }; });
    opens.forEach(function (b, i) { b.onclick = function () { openView(all, i); }; });
  }

  var trips = document.getElementById("trip-list"), one = document.getElementById("trip");
  if (document.getElementById("ramen-list")) ramen();
  if (trips) travel(trips);
  if (one) trip(one);
})();
