/* =============================================================
   stats.js — トップの「記録の数字」
   旅の記録ページと同じデータから数える（数字を二重に管理しない）。
   画面に近づいてから読み込み、表示の速さに影響させない。
   ============================================================= */
(function () {
  "use strict";
  var box = document.getElementById("numbers");
  if (!box || typeof fetch === "undefined") return;

  function get(name) {
    return fetch("data/" + name + ".json").then(function (r) { if (!r.ok) throw new Error(name); return r.json(); });
  }
  function put(key, main, unit, sub) {
    var t = box.querySelector('[data-stat="' + key + '"]');
    t.querySelector(".num__value").textContent = main;
    t.querySelector(".num__unit").textContent = unit;
    t.querySelector(".num__sub").textContent = sub;
  }
  function n(v) { return Number(v).toLocaleString("ja-JP"); }
  function quiet() { /* 取得できない項目は「—」のまま */ }

  function run() {
    get("rail").then(function (d) {
      put("rail", d.jr.total.rate.toFixed(1), "%", n(Math.round(d.jr.total.jousha)) + " / " + n(Math.round(d.jr.total.eigyo)) + " km");
    }).catch(quiet);
    get("visited_cities").then(function (d) {
      put("muni", n(d.meta.visitedCount), "市区町村", "全国の" + d.meta.coverageRate.toFixed(1) + "%");
    }).catch(quiet);
    Promise.all([get("spot_visits"), get("spot_overrides").catch(function () { return {}; })]).then(function (r) {
      var off = r[1].unvisited || [], on = r[1].visited || [], all = 0, got = 0;
      r[0].categories.forEach(function (c) {
        c.spots.forEach(function (s) {
          all++;
          if (off.indexOf(s.id) < 0 && (on.indexOf(s.id) >= 0 || s.firstVisit)) got++;
        });
      });
      put("spots", String(got), "か所", "日本三景・三名泉など全" + all + "か所");
    }).catch(quiet);
    Promise.all([get("dormy_master"), get("dormy_visits")]).then(function (r) {
      var ids = {}, names = {};
      r[1].visits.forEach(function (v) { ids[v.id] = names[v.name] = true; });
      var got = r[0].hotels.filter(function (h) { return ids[h.id] || names[h.name]; }).length;
      put("dormy", String(got), "施設", "全" + (r[0].meta.totalPin || r[0].hotels.length) + "施設");
    }).catch(quiet);
  }

  if (!("IntersectionObserver" in window)) { run(); return; }
  var io = new IntersectionObserver(function (es) {
    if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); run(); }
  }, { rootMargin: "400px" });
  io.observe(box);
})();
