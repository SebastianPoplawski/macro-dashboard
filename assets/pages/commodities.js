/* Surowce: the bucket template, then long history of gold, silver, copper and oil.
   Page data from Python: MTF.data.page_data.commodities (see src/mtf/site/pages/commodities.py).
   The long series are front-month futures and the WTI spot price in USD:
   display-only stand-ins for the ETCs, never an input to a decision. */
(function () {
  "use strict";
  var h = MTF.h;

  var NAMES = {
    gold_fut: "Gold", silver_fut: "Silver", copper_fut: "Copper", oil_fut: "WTI crude (futures)",
    DCOILWTICO: "WTI crude (spot)", DFII10: "10-year real yield (TIPS)"
  };
  var UNITS = { gold_fut: "USD/oz", silver_fut: "USD/oz", copper_fut: "USD/lb", oil_fut: "USD/bbl", DCOILWTICO: "USD/bbl" };
  var STAND_IN = "Front-month futures (Yahoo Finance) and the WTI spot price (FRED), in USD. " +
    "These are not the ETCs in the ranking but a long-history stand-in: a price, not an investable return (holding futures means rolling them, which costs or earns money this line does not show), and not converted to PLN.";
  var page = {};

  function name(key) { return NAMES[key] || key; }
  function heading(text) { return h("h2", { class: "section-title", text: text }); }
  function positive(dates, values, scale) {
    return MTF.points(dates, values, scale).map(function (p) { return [p[0], p[1] !== null && p[1] > 0 ? p[1] : null]; });
  }

  /* timeChartCard with a series selector in the same card; picking swaps the card. */
  function selectorCard(options, current, specFor, ariaLabel) {
    var card = null;
    function make(key) {
      var next = MTF.timeChartCard(specFor(key));
      var select = h("select", { "aria-label": ariaLabel, onchange: function (e) { swap(e.target.value); } });
      options.forEach(function (o) { select.appendChild(h("option", { value: o[0], text: o[1], selected: o[0] === key })); });
      next.insertBefore(h("div", { class: "controls" }, [select]), next.children[1]);
      return next;
    }
    function swap(key) {
      var node = card.querySelector(".chart");
      var old = node && echarts.getInstanceByDom(node);
      if (old) { MTF.dropChart(old); }
      var next = make(key);
      card.replaceWith(next);
      card = next;
      if (next.afterMount) { next.afterMount(); }
    }
    card = make(current);
    return card;
  }

  function priceCard(pd) {
    var keys = pd.series.slice();
    pd.table.forEach(function (r) { if (keys.indexOf(r.key) < 0) { keys.push(r.key); } });
    keys = keys.filter(function (k) { return MTF.series(k); });
    if (!keys.length) { return null; }
    if (!page.price || keys.indexOf(page.price) < 0) { page.price = keys[0]; }
    function spec(key) {
      var s = MTF.series(key), data = positive(s.dates, s.values);
      var dropped = MTF.points(s.dates, s.values).filter(function (p) { return p[1] !== null && p[1] <= 0; }).length;
      page.price = key;
      return {
        title: MTF.standTitle(name(key) + " at {v}", data, key === "copper_fut" ? 2 : 0, UNITS[key] || s.unit), id: "surowce-ceny",
        sub: data.length ? "history from " + MTF.date(data[0][0]) : "",
        series: [{ name: name(key), data: data, unit: UNITS[key] || s.unit }],
        log: true, recessions: true, dec: 2, note: STAND_IN + " What it tells us: where the price stands in its long history and how deep past falls were. Weekly points (Friday closes), on a log scale" +
          (dropped ? "; " + dropped + " week" + (dropped === 1 ? "" : "s") + " at or below zero cannot be drawn on it and are left out." : ", which cannot show a price at or below zero; no weekly close here was." +
            (key === "oil_fut" || key === "DCOILWTICO" ? " The negative WTI settlement of 20 April 2020 fell on a Monday and does not appear in weekly closes." : ""))
      };
    }
    return selectorCard(keys.map(function (k) { return [k, name(k)]; }), page.price, spec, "Commodity");
  }

  /* Ratio of two weekly series on their common dates; null where either is missing or not positive. */
  function ratio(a, b, scale) {
    var out = [], started = false;
    for (var i = 0; i < a.dates.length; i++) {
      var x = a.values[i], y = b.values[i];
      if (x === null || y === null || x <= 0 || y <= 0) { if (started) { out.push([a.dates[i], null]); } continue; }
      started = true;
      out.push([a.dates[i], x / y * (scale || 1)]);
    }
    return out;
  }
  function rebased(data) {
    var base = null;
    return data.map(function (p) {
      if (p[1] !== null && base === null) { base = p[1]; }
      return [p[0], p[1] === null || base === null ? null : p[1] / base * 100];
    });
  }

  function ratioCard(pd) {
    var gold = MTF.series("gold_fut"), silver = MTF.series("silver_fut"), copper = MTF.series("copper_fut");
    var oil = MTF.series("oil_fut"), cpi = pd.deflator ? MTF.series(pd.deflator) : null;
    var defs = {};
    if (gold && silver) {
      defs.gold_silver = { label: "Gold / silver", data: function () { return ratio(gold, silver); }, unit: "oz of silver per oz of gold", dec: 1,
        note: "How many ounces of silver one ounce of gold buys. A high ratio means silver is cheap relative to gold." };
    }
    if (copper && gold) {
      defs.copper_gold = { label: "Copper / gold (×1000)", data: function () { return ratio(copper, gold, 1000); }, unit: "", dec: 2,
        note: "The price of a pound of copper divided by an ounce of gold, times 1000. Often read as appetite for economic growth " +
          "against demand for safety; a description, not a signal." };
    }
    if (gold && oil) {
      defs.gold_oil = { label: "Gold / oil", data: function () { return ratio(gold, oil); }, unit: "barrels per ounce", dec: 1,
        note: "How many barrels of WTI crude (futures) one ounce of gold buys." };
    }
    if (gold && cpi) {
      defs.gold_real = { label: "Gold in real terms (CPI-deflated)", data: function () { return rebased(ratio(gold, cpi)); }, unit: "", dec: 0,
        note: "The gold price divided by the US consumer price index (CPI, after its publication lag), 100 = first week. " +
          "It shows the purchasing power of an ounce in the US, not in Poland." };
    }
    var keys = Object.keys(defs);
    if (!keys.length) { return null; }
    if (!page.ratio || keys.indexOf(page.ratio) < 0) { page.ratio = keys[0]; }
    function spec(key) {
      var d = defs[key], data = d.data();
      page.ratio = key;
      var last = MTF.lastValue(data.map(function (p) { return p[1]; }));
      return {
        title: MTF.standTitle(d.label, data, d.dec, ""), id: "surowce-ilorazy",
        sub: data.length ? "now " + MTF.num(last, d.dec) + " · from " + MTF.date(data[0][0]) : "",
        series: [{ name: d.label, data: data, dec: d.dec, unit: d.unit }],
        log: key === "gold_real", recessions: true, dec: d.dec,
        note: d.note + " What it tells us: which of the pair is relatively cheap against its history. From futures in USD, weekly points."
      };
    }
    return selectorCard(keys.map(function (k) { return [k, defs[k].label]; }), page.ratio, spec, "Ratio");
  }

  /* Gold (upper panel, log) and the 10-year real yield (lower panel, %): two plots,
     each with its own y-axis, sharing one time axis, range and hover. */
  function goldRealYieldCard(pd) {
    var gold = MTF.series("gold_fut"), real = pd.real_yield ? MTF.series(pd.real_yield) : null;
    if (!gold || !real) { return null; }
    var g = positive(gold.dates, gold.values), r = MTF.points(real.dates, real.values);
    if (!g.length || !r.length) { return null; }
    var firstIso = g[0][0] > r[0][0] ? g[0][0] : r[0][0];
    g = g.filter(function (p) { return p[0] >= firstIso; });
    r = r.filter(function (p) { return p[0] >= firstIso; });
    var lastIso = g[g.length - 1][0];
    if (!page.goldRange) { page.goldRange = "max"; }
    var node = h("div", { class: "chart tall", role: "img", "aria-label": "Gold and the 10-year real yield" });
    var controls = h("div", { class: "controls" });
    var card = h("section", { class: "card", id: "zloto-realna" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Gold and the real yield" }),
        h("span", { class: "sub num", text: "from " + MTF.date(firstIso) })]),
      controls,
      h("div", { class: "legend" }, [
        h("span", {}, [h("i", { class: "key-line", style: "background:" + MTF.seriesColor(0) }), "Gold, USD/oz (top panel, log)"]),
        h("span", {}, [h("i", { class: "key-line", style: "background:" + MTF.seriesColor(1) }), "10-year real yield, % (bottom panel)"]),
        MTF.data.recessions.length ? h("span", {}, [h("i", { class: "key-box rec" }), "US recessions (NBER)"]) : null
      ]),
      node,
      h("p", { class: "note", text: "What it tells us: whether gold is moving with or against real rates, its usual opposing force. Two separate plots on a shared time axis. The real yield is the 10-year TIPS yield (FRED, DFII10), " +
        "axis not inverted. The relationship has changed over time; the chart describes the past and forecasts nothing." })
    ]);
    var chart = null;
    function draw() {
      if (chart) { MTF.dropChart(chart); }
      chart = MTF.makeChart(node);
      var opt = MTF.chartBase();
      opt.grid = [{ left: 56, right: 64, top: 12, height: "50%" }, { left: 56, right: 64, top: "66%", bottom: 46 }];
      opt.xAxis = [MTF.timeAxis({ gridIndex: 0, axisLabel: { show: false } }), MTF.timeAxis({ gridIndex: 1 })];
      opt.yAxis = [
        Object.assign(MTF.valueAxis({ gridIndex: 0 }), { type: "log", logBase: 10, minorSplitLine: { show: false } }),
        MTF.valueAxis({ gridIndex: 1 })
      ];
      opt.axisPointer = { link: [{ xAxisIndex: "all" }] };
      opt.dataZoom = MTF.zoom([0, 1], true);
      opt.tooltip.formatter = function (params) {
        var iso = echarts.format.formatTime("yyyy-MM-dd", params[0].value[0]);
        return MTF.tooltipRows(MTF.date(iso), params.map(function (p) {
          return { name: p.seriesName, color: p.color,
            value: p.seriesIndex === 0 ? MTF.num(p.value[1], 0) + " USD/oz" : MTF.num(p.value[1], 2) + " %" };
        }));
      };
      opt.series = [
        { name: "Gold", type: "line", data: g, showSymbol: false, connectNulls: true, xAxisIndex: 0, yAxisIndex: 0,
          lineStyle: { width: 2, color: MTF.seriesColor(0) }, itemStyle: { color: MTF.seriesColor(0) },
          endLabel: MTF.endTag(MTF.seriesColor(0), function (v) { return MTF.num(v, 0); }),
          markArea: { silent: true, data: MTF.recessionAreas(firstIso) } },
        { name: "10-year real yield", type: "line", data: r, showSymbol: false, connectNulls: true, xAxisIndex: 1, yAxisIndex: 1,
          lineStyle: { width: 1.8, color: MTF.seriesColor(1) }, itemStyle: { color: MTF.seriesColor(1) },
          endLabel: MTF.endTag(MTF.seriesColor(1), function (v) { return MTF.num(v, 2) + "%"; }),
          markArea: { silent: true, data: MTF.recessionAreas(firstIso) },
          markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: MTF.css("--muted"), width: 1 }, data: [{ yAxis: 0 }] } }
      ];
      chart.setOption(opt);
      zoomTo();
    }
    function zoomTo() {
      controls.replaceChildren(MTF.segmented(MTF.RANGES, page.goldRange, function (x) { page.goldRange = x; zoomTo(); }, "Range"));
      if (chart) { chart.dispatchAction({ type: "dataZoom", startValue: MTF.rangeStart(page.goldRange, lastIso, firstIso), endValue: lastIso }); }
    }
    card.afterMount = draw;
    return card;
  }

  function changeTable(pd) {
    if (!pd.table || !pd.table.length) { return null; }
    var cols = [{ label: "Commodity", left: true }, { label: "Latest" }]
      .concat(pd.years.map(function (n) { return { label: n === 1 ? "1 year" : n + " years" }; }))
      .concat([{ label: "From high" }, { label: "High" }, { label: "High date" }, { label: "History from" }]);
    var rows = pd.table.map(function (r) {
      var age = (Date.parse(pd.as_of) - Date.parse(r.last_date)) / 86400000;
      var stale = age > 4 ? ", reading of " + MTF.date(r.last_date) : "";
      return [name(r.key) + " (" + (UNITS[r.key] || "") + stale + ")", MTF.num(r.last, 2)]
        .concat(r.changes.map(function (c) { return { text: MTF.pct(c, 0), cls: MTF.tone(c) }; }))
        .concat([{ text: MTF.pct(r.from_high, 1), cls: MTF.tone(r.from_high) }, MTF.num(r.high, 2), MTF.date(r.high_date), MTF.date(r.first)]);
    });
    return h("section", { class: "card", id: "surowce-tabela" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Change over the years and distance from the high" }),
        h("span", { class: "sub", text: "Weekly closes in USD · " + MTF.date(pd.as_of) })]),
      MTF.dataTable(cols, rows),
      h("p", { class: "note", text: "What it tells us: long-run returns and how far each price sits below its best level. The high is the highest weekly close so far (not intraday, not inflation-adjusted). " +
        "Empty cell: the series is not that long yet." })
    ]);
  }

  function takeaway(pd) {
    var parts = MTF.groupSentences(MTF.data.pages.commodities || [], "commodity");
    var rows = (pd.table || []).filter(function (r) { return r.from_high !== null && r.from_high !== undefined; });
    var keys = rows.map(function (r) { return r.key; });
    var fallen = rows.filter(function (r) { return r.from_high <= -0.20 && !(r.key === "DCOILWTICO" && keys.indexOf("oil_fut") >= 0); }).map(function (r) { return name(r.key) + " " + MTF.pct(r.from_high, 0); });
    if (fallen.length) { parts.push("Down 20% or more from their highs: " + MTF.listText(fallen) + "."); }
    var bonds = ((MTF.data.page_data || {}).bonds || {}).table || [];
    var real = bonds.filter(function (r) { return r.key === "DFII10"; })[0];
    if (real && real.now !== null) {
      parts.push("The 10-year real yield is " + MTF.num(real.now, 2) + "%, higher than in " + MTF.percentile(real.percentile) + "% of weeks since " + real.first.slice(0, 4) +
        "; a high real yield has often been a headwind for gold, but since 2022 gold has risen while real yields stayed high, so the link looks weaker (an observation, not a tested break).");
    }
    return MTF.takeaway(parts, MTF.data.ranking.date);
  }

  MTF.registerPage("commodities", "Commodities", 40, function () {
    var pd = (MTF.data.page_data || {}).commodities || {};
    var cards = [takeaway(pd)].concat(MTF.bucketPage("commodities", { title: "Commodities", noun: "commodity" }));
    if (!pd.series) { return cards; }
    var price = priceCard(pd), ratios = ratioCard(pd), gold = goldRealYieldCard(pd), table = changeTable(pd);
    if (price || table) { cards.push(heading("Long price history")); }
    if (price) { cards.push(price); }
    if (table) { cards.push(table); }
    if (ratios) { cards.push(heading("Ratios"), ratios); }
    if (gold) { cards.push(heading("Gold and the real yield"), gold); }
    return cards;
  });
})();
