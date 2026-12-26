/* Regiony: the bucket template, then long history of the major stock indices.
   Page data from Python: MTF.data.page_data.regions (see src/mtf/site/pages/regions.py).
   The long series are local-currency price indices: display-only stand-ins for
   the ETFs, never an input to the regime, the ranking or a setup. */
(function () {
  "use strict";
  var h = MTF.h;

  var NAMES = {
    sp500: "S&P 500", nasdaq_comp: "Nasdaq Composite", russell2000: "Russell 2000", dax: "DAX (incl. dividends)",
    ftse100: "FTSE 100", nikkei: "Nikkei 225", hang_seng: "Hang Seng"
  };
  var CCY = { sp500: "USD", nasdaq_comp: "USD", russell2000: "USD", dax: "EUR", ftse100: "GBP", nikkei: "JPY", hang_seng: "HKD" };
  var STAND_IN = "Price indices in local currency (no dividends, not converted to PLN). Exception: the DAX is a gross total-return index (dividends reinvested), so over long periods it looks better than the others by roughly its dividend yield. These are not the ETFs in the ranking " +
    "but a long-history stand-in, used only to describe the past.";
  var page = {};   // local state that survives a redraw of this page

  function name(key) { return NAMES[key] || key; }
  function heading(text) { return h("h2", { class: "section-title", text: text }); }
  function firstIndex(values) {
    for (var i = 0; i < values.length; i++) { if (values[i] !== null && values[i] > 0) { return i; } }
    return -1;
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

  /* All indices on one log axis, each = 100 at a common start. The start is the
     later of the chosen range and the first value of every index switched on. */
  function indexedCard(pd) {
    var D = MTF.data, keys = pd.indices.filter(function (k) { return MTF.series(k); });
    var lastIso = D.macro.dates[D.macro.dates.length - 1];
    var ranges = pd.range_years.map(function (n) { return [String(n), n + " years"]; }).concat([["max", "Max"]]);
    if (!page.range) { page.range = String(pd.default_range); }
    if (!page.on) { page.on = {}; keys.forEach(function (k) { page.on[k] = true; }); }
    if (page.log === undefined) { page.log = true; }
    var node = h("div", { class: "chart tall", role: "img", "aria-label": "Stock indices, 100 = start of range" });
    var controls = h("div", { class: "controls" }), legend = h("div", { class: "legend" });
    var sub = h("span", { class: "sub num" });
    var title = h("h2", { text: "Indices from the start of their history (100 = start)" });
    var card = h("section", { class: "card", id: "indeksy" }, [
      h("div", { class: "card-head" }, [title, sub]),
      controls, legend, node,
      h("p", { class: "note", text: STAND_IN + " Currencies: " + keys.map(function (k) { return name(k) + " " + (CCY[k] || "?"); }).join(", ") +
        ". The common start is the later of the range start and the first listed week of each index shown. Weekly points. What it tells us: which markets have compounded fastest over the chosen period." })
    ]);
    var chart = null;
    if (!keys.length) { node.replaceWith(h("p", { class: "sub", text: "No data for this chart." })); return card; }

    function draw() {
      var dates = D.macro.dates, on = keys.filter(function (k) { return page.on[k]; });
      var from = MTF.rangeStart(page.range === "max" ? "max" : page.range, lastIso, dates[0]);
      var start = dates.indexOf(dates.filter(function (d) { return d >= from; })[0]);
      on.forEach(function (k) { start = Math.max(start, firstIndex(MTF.series(k).values)); });
      controls.replaceChildren(
        MTF.segmented(ranges, page.range, function (r) { page.range = r; draw(); }, "Range"),
        h("label", { class: "toggle" }, [h("input", { type: "checkbox", checked: page.log,
          onchange: function (e) { page.log = e.target.checked; draw(); } }), "log scale"])
      );
      legend.replaceChildren.apply(legend, keys.map(function (k, i) {
        return h("label", { class: "toggle" }, [
          h("input", { type: "checkbox", checked: !!page.on[k], onchange: function (e) { page.on[k] = e.target.checked; draw(); } }),
          h("i", { class: "key-line", style: "background:" + MTF.seriesColor(i) }), name(k)
        ]);
      }));
      if (chart) { MTF.dropChart(chart); chart = null; }
      if (!on.length || start < 0) { sub.textContent = "Switch on at least one index."; return; }
      sub.textContent = "100 = " + MTF.date(dates[start]);
      chart = MTF.makeChart(node);
      var opt = MTF.chartBase();
      opt.grid = { left: 56, right: 190, top: 14, bottom: 50 };
      opt.xAxis = MTF.timeAxis();
      opt.yAxis = page.log ? Object.assign(MTF.valueAxis(), { type: "log", logBase: 10, minorSplitLine: { show: false } }) : MTF.valueAxis();
      opt.dataZoom = MTF.zoom([0], true);
      opt.tooltip.formatter = function (params) {
        var iso = echarts.format.formatTime("yyyy-MM-dd", params[0].value[0]);
        return MTF.tooltipRows(MTF.date(iso), params.filter(function (p) { return p.value[1] !== null; }).map(function (p) {
          return { name: p.seriesName, color: p.color, value: MTF.num(p.value[1], 0) };
        }));
      };
      opt.series = keys.map(function (k, i) {
        if (!page.on[k]) { return null; }
        var s = MTF.series(k), base = s.values[start], data = [];
        for (var j = start; j < dates.length; j++) {
          var v = s.values[j];
          data.push([dates[j], v === null || v <= 0 || !base ? null : v / base * 100]);
        }
        return { name: name(k), type: "line", data: data, showSymbol: false, connectNulls: true,
          lineStyle: { width: 1.8, color: MTF.seriesColor(i) }, itemStyle: { color: MTF.seriesColor(i) },
          endLabel: { show: true, formatter: function (p) { return name(k) + " " + MTF.num(p.value[1], 0); }, color: MTF.css("--ink"), fontSize: 11, fontWeight: 600, distance: 6 },
          labelLayout: { moveOverlap: "shiftY" } };
      }).filter(Boolean);
      opt.series[0].markArea = { silent: true, data: MTF.recessionAreas(dates[start]) };
      var ends = opt.series.map(function (one) {
        return { name: one.name, v: MTF.lastValue(one.data.map(function (p) { return p[1]; })) };
      }).filter(function (e) { return e.v !== null; }).sort(function (a, b) { return b.v - a.v; });
      title.textContent = ends.length > 1
        ? "Since " + dates[start].slice(0, 4) + ", " + ends[0].name + " grew ×" + MTF.num(ends[0].v / 100, 1) + ", " + ends[ends.length - 1].name + " only ×" + MTF.num(ends[ends.length - 1].v / 100, 1)
        : "Indices from the start of their history (100 = start)";
      if (!page.log) { opt.series[0].markLine = { silent: true, symbol: "none", label: { show: false },
        lineStyle: { color: MTF.css("--muted"), width: 1 }, data: [{ yAxis: 100 }] }; }
      chart.setOption(opt);
    }
    card.afterMount = draw;
    return card;
  }

  function ratioCard(pd) {
    var base = MTF.series(pd.ratio_base);
    var keys = pd.ratios.filter(function (k) { return MTF.series(k); });
    if (!base || !keys.length) { return null; }
    if (!page.ratio || keys.indexOf(page.ratio) < 0) { page.ratio = keys[0]; }
    function spec(key) {
      var s = MTF.series(key), first = -1, data = [];
      for (var i = 0; i < s.dates.length; i++) {
        var a = s.values[i], b = base.values[i];
        if (a === null || b === null || a <= 0 || b <= 0) { if (first >= 0) { data.push([s.dates[i], null]); } continue; }
        if (first < 0) { first = i; }
        data.push([s.dates[i], (a / b) / (s.values[first] / base.values[first]) * 100]);
      }
      page.ratio = key;
      var last = data.length ? data[data.length - 1][1] : null;
      return {
        title: last === null ? name(key) + " / " + name(pd.ratio_base) : name(key) + (last >= 100 ? " has beaten " : " has lagged ") + name(pd.ratio_base) + " since " + data[0][0].slice(0, 4) + (last >= 100 ? " (×" + MTF.num(last / 100, 1) + " relative)" : " (" + MTF.num(last - 100, 0) + "% relative)"), id: "sila-wzgledna",
        sub: data.length ? "100 = " + MTF.date(data[0][0]) + " · now " + MTF.num(last, 0) : "",
        series: [{ name: name(key) + " / " + name(pd.ratio_base), data: data, dec: 1 }],
        log: false, recessions: true, dec: 1,
        lines: [{ value: 100, label: "start" }],
        note: "What it tells us: leadership between markets. The line rises when the index does better than " + name(pd.ratio_base) + ", and falls when it does worse. " +
          (CCY[key] === CCY[pd.ratio_base]
            ? "Both indices are in the same currency (" + (CCY[key] || "?") + "); the ratio does not show the result of an investor in Poland."
            : "A ratio of levels in local currencies (" + (CCY[key] || "?") + " / " + (CCY[pd.ratio_base] || "?") +
              "), so it also contains currency moves and dividend differences; it does not show the result of an investor in Poland.")
      };
    }
    var options = keys.map(function (k) { return [k, name(k) + " / " + name(pd.ratio_base)]; });
    return selectorCard(options, page.ratio, spec, "Ratio");
  }

  function changeTable(pd) {
    if (!pd.table || !pd.table.length) { return null; }
    var cols = [{ label: "Index", left: true }, { label: "Latest" }]
      .concat(pd.years.map(function (n) { return { label: n === 1 ? "1 year" : n + " years" }; }))
      .concat([{ label: "From high" }, { label: "High" }, { label: "High date" }, { label: "History from" }]);
    var rows = pd.table.map(function (r) {
      var age = (Date.parse(pd.as_of) - Date.parse(r.last_date)) / 86400000;
      var stale = age > 4 ? ", reading of " + MTF.date(r.last_date) : "";
      return [name(r.key) + " (" + (CCY[r.key] || "?") + stale + ")", MTF.num(r.last, 0)]
        .concat(r.changes.map(function (c) { return { text: MTF.pct(c, 0), cls: MTF.tone(c) }; }))
        .concat([{ text: MTF.pct(r.from_high, 1), cls: MTF.tone(r.from_high) }, MTF.num(r.high, 0), MTF.date(r.high_date), MTF.date(r.first)]);
    });
    return h("section", { class: "card", id: "indeksy-tabela" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Change over the years and distance from the high" }),
        h("span", { class: "sub", text: "Weekly closes · " + MTF.date(pd.as_of) })]),
      MTF.dataTable(cols, rows),
      h("p", { class: "note", text: "What it tells us: long-run returns and how far each market sits below its best level. Change in local currency, without dividends (DAX: with dividends). The high is the highest weekly close so far " +
        "(not intraday). Empty cell: the index is not that long yet." })
    ]);
  }

  function takeaway(pd) {
    var parts = MTF.groupSentences(MTF.data.pages.regions || [], "region");
    var rows = (pd.table || []).filter(function (r) { return r.from_high !== null && r.from_high !== undefined; });
    if (rows.length) {
      var near = rows.filter(function (r) { return r.from_high > -0.05; }).map(function (r) { return name(r.key); });
      var deep = rows.filter(function (r) { return r.from_high <= -0.10; }).map(function (r) { return name(r.key) + " (" + MTF.pct(r.from_high, 0) + ")"; });
      parts.push(near.length ? "Within 5% of their record weekly close: " + MTF.listText(near) + "." : "None of the major indices is within 5% of its record weekly close.");
      if (deep.length) { parts.push("More than 10% below their highs: " + MTF.listText(deep) + "."); }
    }
    parts.push("Which stock markets lead, by geography, in local currency (not in PLN, and the DAX with dividends); the backtest found no edge in acting on regional strength alone.");
    return MTF.takeaway(parts, MTF.data.ranking.date);
  }

  MTF.registerPage("regions", "Regions", 30, function () {
    var pd = (MTF.data.page_data || {}).regions || {};
    var cards = [takeaway(pd)].concat(MTF.bucketPage("regions", { title: "Regions", noun: "region" }));
    var heat = MTF.relativeHeatmapCard(MTF.data.pages.regions || [], MTF.data.meta.benchmark || "us_large", { id: "regions-heatmap" });
    if (heat) { cards.push(heat); }
    if (!pd.indices || !pd.indices.length) { return cards; }
    cards.push(heading("Long history of indices"), indexedCard(pd));
    var ratio = ratioCard(pd);
    if (ratio) { cards.push(heading("Relative strength against the S&P 500"), ratio); }
    var table = changeTable(pd);
    if (table) { cards.push(table); }
    return cards;
  });
})();
