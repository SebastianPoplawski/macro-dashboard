/* Krypto: Bitcoin bottom and top indicators (descriptive only).
   Page data from Python: MTF.data.page_data.crypto (see src/mtf/site/pages/crypto.py).
   Every threshold comes from that block (config/params.yaml, site.crypto); none is set here. */
(function () {
  "use strict";
  var M = window.MTF, h = M.h;

  /* ---------- small helpers ---------- */

  function usd(value, dec) { return value === null || value === undefined ? "–" : M.num(value, dec === undefined ? 0 : dec) + " USD"; }
  function col(block, key) { return block[key] || null; }
  /* One colour per cycle on every chart of this page; the running cycle is always oxblood. */
  function cycleColor(label) {
    var fixed = { "2012": "--series-5", "2016": "--series-3", "2020": "--series-4", now: "--series-2" };
    return M.css(fixed[label] || "--series-6");
  }
  function lastDate(block, key) {
    var pts = line(block, key);
    return pts.length ? pts[pts.length - 1][0] : null;
  }
  function line(block, key, scale) {
    var values = col(block, key);
    return values ? M.points(block.dates, values, scale) : [];
  }
  function pctCount(days) { return M.num(days, 0) + " days"; }

  /* Zone state of one reading: "bottom", "top" or "between"; null without a value. */
  function zone(value, bottomMax, topMin, inclusive) {
    if (value === null || value === undefined) { return null; }
    if (inclusive ? value <= bottomMax : value < bottomMax) { return "bottom"; }
    if (inclusive ? value >= topMin : value > topMin) { return "top"; }
    return "between";
  }
  /* "Where past lows / highs sat", not "cheap / expensive": a threshold read off a few cycles is not a fair value. */
  var ZONE_TEXT = { bottom: "zone of past lows", top: "zone of past highs", between: "between the zones" };
  var ZONE_CLASS = { bottom: "pos", top: "neg", between: "na" };
  function zoneTile(item, state) {
    item.status = state ? ZONE_CLASS[state] : "na";
    item.statusText = state ? ZONE_TEXT[state] : "no data";
    return item;
  }
  function zones(bottomMax, topMin, bottomLabel, topLabel) {
    return [
      { from: null, to: bottomMax, color: M.css("--good"), label: bottomLabel },
      { from: topMin, to: null, color: M.css("--crit"), label: topLabel }
    ];
  }
  function banner(text) { return h("p", { class: "banner", text: text }); }
  /* Put extra nodes right under a card's heading (timeChartCard returns a plain section). */
  function addUnderHead(card, nodes) {
    var anchor = card.children[1] || null;
    nodes.forEach(function (node) { if (node) { card.insertBefore(node, anchor); } });
    return card;
  }
  /* Compact labels for USD axes on a log scale ("100 tys.", "1 mln"): the core's
     fixed 56 px label column cuts "1 000 000". timeChartCard redraws its chart on
     every range or scale change, so the label format is re-applied after each one. */
  function compactLabel(value) {
    var v = Math.abs(value);
    if (v >= 1e6) { return M.num(value / 1e6, 0) + "M"; }
    if (v >= 1e3) { return M.num(value / 1e3, 0) + "k"; }
    return v < 1 ? Number(value).toLocaleString("en-US", { maximumSignificantDigits: 1 }) : M.num(value, 0);
  }
  function compactAxis(card) {
    var node = card.querySelector(".chart");
    if (!node || !card.afterMount) { return card; }
    function patch() {
      var chart = window.echarts.getInstanceByDom(node);
      if (chart) { chart.setOption({ yAxis: { axisLabel: { formatter: compactLabel } } }); }
    }
    var mount = card.afterMount;
    card.afterMount = function () { mount(); patch(); };
    card.addEventListener("click", function () { setTimeout(patch, 0); });
    card.addEventListener("change", function () { setTimeout(patch, 0); });
    return card;
  }
  function staleText(meta, what) {
    return what + " are stale: last reading " + M.date(meta.last_obs) + ", " +
      M.num(meta.days_behind, 0) + " days behind the price. The chart ends at the last fresh reading.";
  }

  /* ---------- cards ---------- */

  function headCard(d) {
    var L = d.latest, T = d.thresholds, on = d.onchain, fg = d.fear_greed;
    var tiles = [
      { name: "BTC price", value: usd(L.price), detail: (d.thesis && d.thesis.price_week_ago ? M.pct(L.price / d.thesis.price_week_ago - 1, 1) + " in a week · " : "") + "close " + M.date(L.date) +
        (d.health && d.health.pln && d.health.pln.value ? " · " + M.num(d.health.pln.value, 0) + " PLN" : "") },
      zoneTile({ name: "Price vs its 200-week (4-year) average", value: L.ratio_200w === null ? "–" : M.num(L.ratio_200w, 2) + "×",
        detail: "average " + usd(L.ma_200w) }, zone(L.ratio_200w, T.ratio_200w_bottom_max, T.ratio_200w_top_min, true)),
      zoneTile({ name: "Price vs its 200-day average (Mayer)", value: M.num(L.mayer, 2) + "×", detail: "below " + M.num(T.mayer_bottom_max, 1) + "× near past lows" },
        zone(L.mayer, T.mayer_bottom_max, T.mayer_top_min, false))
    ];
    if (L.realised_price && L.realised_price.value) {
      tiles.push({ name: "Realised price (average on-chain cost)", value: usd(L.realised_price.value),
        detail: "price is " + M.num(L.price / L.realised_price.value, 2) + "× it · reading of " + M.date(L.realised_price.date),
        status: L.price < L.realised_price.value ? "pos" : "na", statusText: L.price < L.realised_price.value ? "below: holders under water" : "above" });
    }
    [["mvrv_z", "Market value vs what holders paid (MVRV Z)", T.mvrv_z_bottom_max, T.mvrv_z_top_min, 2], ["nupl", "Unrealised profit share (NUPL)", T.nupl_bottom_max, T.nupl_top_min, 2]].forEach(function (spec) {
      var r = L[spec[0]];
      var item = { name: spec[1], value: M.num(r.value, spec[4]), detail: r.date ? "reading of " + M.date(r.date) : "no on-chain data" };
      if (!on.available) { item.status = "na"; item.statusText = "no data"; }
      else if (on.stale) { item.status = "na"; item.statusText = "stale (" + M.num(on.days_behind, 0) + " days)"; }
      else { zoneTile(item, zone(r.value, spec[2], spec[3], false)); }
      tiles.push(item);
    });
    if (fg.available) {
      var f = L.fear_greed;
      var fgItem = { name: "Fear & Greed", value: M.num(f.value, 0), detail: "reading of " + M.date(f.date) };
      if (fg.stale) { fgItem.status = "na"; fgItem.statusText = "stale (" + M.num(fg.days_behind, 0) + " days)"; }
      else { zoneTile(fgItem, zone(f.value, T.fear_greed_bottom_max, T.fear_greed_top_min, false)); }
      tiles.push(fgItem);
    }

    var P = d.price_source;
    var notes = [
      h("p", { class: "note", text: "What it tells us: where today's readings sit against the levels seen near past cycle lows (green) and highs (red). The levels are commonly quoted thresholds read off three or four cycles, not a fair value and not a tested signal; " +
        "in past cycles the readings entered these zones weeks or months before the actual low, so a reading in the zone does not date the bottom. MVRV Z, NUPL and the realised price are three views of one comparison, market value against realised cap (the value of each coin at the price it last moved, a proxy for what holders paid, " +
        "since a coin moving between two wallets of one owner also counts), so they agree by construction and count as one piece of evidence, not three. " +
        "Fear & Greed is a 0-100 mood index; below " + T.fear_greed_bottom_max + " is extreme fear. Nothing here changes the system's regime, ranking or setups." }),
      h("p", { class: "note", text: "Price: daily UTC closes from Coinbase since " + M.date(P.coinbase_from) +
        (P.history_source ? "; before that " + P.history_source + " from " + M.date(P.first) : "") +
        ". Indicators use calendar days; a reading of day D is shown from session D+" + d.lag_days + "." })
    ];
    if (!on.available) {
      notes.push(banner("On-chain data (Coin Metrics) is not available in this build: MVRV, NUPL and the realised price are not shown."));
    } else {
      notes.push(h("p", { class: "note", text: "On-chain: Coin Metrics (" + (on.source === "api" ? "community API" : on.source === "csv" ? "CSV file in the coinmetrics/data repository" : on.source) +
        "), last reading " + M.date(on.last_obs) + "." }));
      if (on.stale) { notes.push(banner(staleText(on, "On-chain data"))); }
    }
    if (!fg.available) {
      notes.push(h("p", { class: "note", text: "The Fear & Greed index (alternative.me) is not available in this build." }));
    }
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: valuationTitle(d) }),
        h("span", { class: "sub", text: "As of " + M.date(d.as_of) })]),
      M.statTiles(tiles)
    ].concat(notes));
  }

  /* Headline of the readings card from the zones the readings are in. */
  function valuationTitle(d) {
    var L = d.latest, T = d.thresholds, n = 0, low = 0;
    [[L.ratio_200w, T.ratio_200w_bottom_max, T.ratio_200w_top_min, true], [L.mayer, T.mayer_bottom_max, T.mayer_top_min, false],
      [L.mvrv_z && L.mvrv_z.value, T.mvrv_z_bottom_max, T.mvrv_z_top_min, false], [L.fear_greed && L.fear_greed.value, T.fear_greed_bottom_max, T.fear_greed_top_min, false]
    ].forEach(function (r) { var z = zone(r[0], r[1], r[2], r[3]); if (z) { n += 1; if (z === "bottom") { low += 1; } } });
    if (!n) { return "Today's readings against past lows and highs"; }
    return low === n ? "All " + n + " gauges sit where past cycle lows sat; in past cycles that also happened months before the low"
      : low === 0 ? "None of " + n + " gauges sits where past cycle lows sat"
      : low + " of " + n + " gauges sit where past cycle lows sat";
  }

  function priceCard(d) {
    var S = d.series;
    var events = d.halvings.map(function (iso) { return { date: iso, label: iso.slice(0, 4) }; });
    return compactAxis(M.timeChartCard({
      title: d.latest.ratio_200w !== null && d.latest.ratio_200w < 1 ? "The price is below its 200-week average, where past cycles bottomed" : "BTC price and the 200-week average", sub: "USD, weekly points", log: true, unit: "USD", dec: 0,
      series: [
        { name: "BTC price", data: line(S, "price") },
        { name: "200-week average", data: line(S, "ma_200w") },
        { name: "Cycle highs and lows (known after the fact)", data: line(S, "cycle_marks"), color: M.css("--muted"), dashed: true, width: 1.2 }
      ],
      events: events,
      note: "What it tells us: how far the price is above its long-run floor. The 200-week average (from weekly closes ending Sunday UTC) has been near past cycle lows. " +
        "The dashed line joins cycle highs and lows found after the fact; they were not known in real time. Vertical lines: halvings (" +
        d.halvings.map(M.date).join(", ") + ")."
    }));
  }

  /* Price and the 200-week average with Fear & Greed in a second panel below, on one
     shared time axis (btc-bottom-tracker step 21). Two panels, one y-axis each
     (chart rules, docs/SITE_STRATEGY.md section 6). Without F&G data: the plain price card. */
  /* Written notes on the price line: each cycle high and the fall to its low (after the fact). */
  function cycleNotes(d) {
    var notes = [];
    d.cycles.forEach(function (c) {
      if (c.high_date && c.label !== "2012") { notes.push({ date: c.high_date, value: c.high, text: "peak " + compactLabel(c.high) }); }
      if (c.complete && c.low_date) { notes.push({ date: c.low_date, value: c.low, below: true, text: "low " + M.pct(c.drawdown, 0) }); }
    });
    return notes;
  }
  /* Runs of weekly points with the price below both the 200-week average and the realised price. */
  function belowBoth(d) {
    var S = d.series, runs = [], cur = null;
    if (!S.realised_price || !S.ma_200w) { return null; }
    S.dates.forEach(function (iso, i) {
      var p = S.price[i], a = S.ma_200w[i], r = S.realised_price[i];
      var below = p !== null && a !== null && r !== null && p < a && p < r;
      if (below) { if (!cur) { cur = { from: iso, to: iso, weeks: 0 }; runs.push(cur); } cur.to = iso; cur.weeks += 1; } else { cur = null; }
    });
    var last = S.dates[S.dates.length - 1];
    var now = runs.length && runs[runs.length - 1].to === last ? runs[runs.length - 1] : null;
    var past = runs.filter(function (x) { return x !== now; });
    var longest = past.reduce(function (m, x) { return !m || x.weeks > m.weeks ? x : m; }, null);
    return { now: now, past: past, longest: longest };
  }
  function belowBothText(d) {
    var B = belowBoth(d);
    if (!B || !B.longest) { return ""; }
    return "Before now the price was below both at once in " + B.past.length + " spell" + (B.past.length === 1 ? "" : "s") + "; the longest ran " + B.longest.weeks + " weeks, " +
      monthYear(B.longest.from) + " to " + monthYear(B.longest.to) + (B.now ? ", and this spell has run " + B.now.weeks + " week" + (B.now.weeks === 1 ? "" : "s") + " so far" : "") + ". ";
  }
  function floorTitle(d) {
    var L = d.latest, r = L.realised_price && L.realised_price.value;
    var below200 = L.ratio_200w !== null && L.ratio_200w < 1, belowCost = r && L.price < r;
    if (below200 && belowCost) { return "The price is below both floors of past bear markets: the 200-week average and the average holder's cost"; }
    if (below200) { return "The price is below its 200-week average, where past cycles bottomed"; }
    if (belowCost) { return "The price is below the average holder's cost, where past cycles bottomed"; }
    return "The price is above its long-run floors";
  }
  function priceFearCard(d) {
    var fg = d.fear_greed, S = d.series, T = d.thresholds;
    var fear = fg.available ? line(S, "fear_greed") : [];
    if (!fear.length) { return priceCard(d); }
    var parts = [
      { name: "BTC price", data: line(S, "price"), color: M.seriesColor(0), width: 1.6 },
      { name: "200-week average", data: line(S, "ma_200w"), color: M.seriesColor(1), width: 1.6 },
      { name: "Realised price (average on-chain cost)", data: d.onchain.available ? line(S, "realised_price") : [], color: M.css("--series-3"), width: 1.6 },
      { name: "Cycle highs and lows (known after the fact)", data: line(S, "cycle_marks"), color: M.css("--muted"), width: 1.2, dashed: true },
      { name: "Fear & Greed", data: fear, color: M.seriesColor(3), width: 1.4, lower: true }
    ].filter(function (p) { return p.data.length; });
    var st = { range: "max" };
    var controls = h("div", { class: "controls" });
    var legend = h("div", { class: "legend" });
    var node = h("div", { class: "chart tall", style: "height:520px", role: "img", "aria-label": "BTC price, 200-week average and Fear & Greed" });
    var card = h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: floorTitle(d) }),
        h("span", { class: "sub num", text: "USD on a log scale (top), sentiment 0 to 100 (bottom), weekly points" })]),
      controls, legend, node,
      h("p", { class: "note", text: "What it tells us: where the price stands against two floors that past bear markets reached, and how scared the crowd is. " +
        "The 200-week average (weekly closes ending Sunday UTC) and the realised price (the average price at which coins last moved) have been near past cycle lows. " + belowBothText(d) + "Fear & Greed below " + T.fear_greed_bottom_max +
        " (green band) has come with most of the weeks near past lows since 2018. The dashed line joins cycle highs and lows found after the fact. " +
        "Vertical lines: halvings (" + d.halvings.map(M.date).join(", ") + "). Fear & Greed starts in 2018." })
    ]);
    if (fg.stale) { addUnderHead(card, [banner(staleText(fg, "Fear & Greed data"))]); }
    var firstIso = parts.map(function (p) { return p.data[0][0]; }).sort()[0];
    var lastIso = parts.map(function (p) { return p.data[p.data.length - 1][0]; }).sort().pop();
    var chart = null;
    function draw() {
      controls.replaceChildren(M.segmented(M.RANGES, st.range, function (r) { st.range = r; draw(); }, "Range"));
      var keys = parts.map(function (p) { return h("span", {}, [h("i", { class: "key-line", style: "background:" + p.color }), p.name]); });
      keys.push(h("span", {}, [h("i", { class: "key-box", style: "background:" + M.css("--good") }), "F&G below " + T.fear_greed_bottom_max]));
      keys.push(h("span", {}, [h("i", { class: "key-box", style: "background:" + M.css("--crit") }), "F&G above " + T.fear_greed_top_min]));
      legend.replaceChildren.apply(legend, keys);
      if (chart) { M.dropChart(chart); }
      chart = M.makeChart(node);
      var opt = M.chartBase();
      opt.grid = [{ left: 56, right: 64, top: 30, height: "54%" }, { left: 56, right: 64, top: "68%", bottom: 50 }];
      /* Same extent on both axes, so the zoom window (in percent) lines the panels up. */
      opt.xAxis = [M.timeAxis({ gridIndex: 0, min: firstIso, max: lastIso, axisLabel: { show: false } }),
        M.timeAxis({ gridIndex: 1, min: firstIso, max: lastIso })];
      opt.yAxis = [
        Object.assign(M.valueAxis({ gridIndex: 0 }), { type: "log", logBase: 10, minorSplitLine: { show: false },
          axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: compactLabel } }),
        M.valueAxis({ gridIndex: 1, scale: false, min: 0, max: 100, interval: 25 })
      ];
      opt.axisPointer = { link: [{ xAxisIndex: "all" }] };
      opt.dataZoom = M.zoom([0, 1], true);
      opt.tooltip.formatter = function (params) {
        var iso = window.echarts.format.formatTime("yyyy-MM-dd", params[0].value[0]);
        return M.tooltipRows(M.date(iso), params.filter(function (p) { return p.value[1] !== null && p.value[1] !== undefined; }).map(function (p) {
          var lower = p.seriesName === "Fear & Greed";
          return { name: p.seriesName, color: p.color, value: M.num(p.value[1], 0) + (lower ? "" : " USD") };
        }));
      };
      var halvings = d.halvings.map(function (iso) {
        return { xAxis: iso, lineStyle: { type: "dotted" }, label: { show: true, formatter: "halving " + iso.slice(0, 4), position: "end", color: M.css("--muted"), fontSize: 11 } };
      });
      var bands = [
        [{ yAxis: 0, itemStyle: { color: M.alpha(M.css("--good"), 0.14) } }, { yAxis: T.fear_greed_bottom_max }],
        [{ yAxis: T.fear_greed_top_min, itemStyle: { color: M.alpha(M.css("--crit"), 0.14) } }, { yAxis: 100 }]
      ];
      opt.series = parts.map(function (p, i) {
        var one = { name: p.name, type: "line", data: p.data, showSymbol: false, connectNulls: !p.lower,
          xAxisIndex: p.lower ? 1 : 0, yAxisIndex: p.lower ? 1 : 0,
          lineStyle: { width: p.width, color: p.color, type: p.dashed ? "dashed" : "solid" }, itemStyle: { color: p.color } };
        if (i === 0) {
          one.markLine = { silent: true, symbol: "none", lineStyle: { color: M.css("--muted"), width: 1 }, data: halvings };
          one.markPoint = M.noteMarks(p.data, cycleNotes(d));
        }
        if (i < 2 || p.name.indexOf("Realised") === 0) {
          one.endLabel = M.endTag(p.color, function (v) { return compactLabel(v); });
          one.labelLayout = { moveOverlap: "shiftY" };
          one.lineStyle.width = i === 0 ? 2 : 1.8;
        }
        if (p.lower) { one.markArea = { silent: true, data: bands }; }
        return one;
      });
      chart.setOption(opt);
      chart.dispatchAction({ type: "dataZoom", startValue: M.rangeStart(st.range, lastIso, firstIso), endValue: lastIso });
    }
    card.afterMount = draw;
    return card;
  }

  function piCard(d) {
    var S = d.series, T = d.thresholds;
    var crossings = d.pi_crossings.map(function (iso) { return { date: iso }; });
    return compactAxis(M.timeChartCard({
      title: d.latest.pi_active ? "Pi Cycle Top has fired: a classic cycle-top signal" : "Pi Cycle Top: no top signal", sub: "USD, log scale", log: true, unit: "USD", dec: 0,
      series: [
        { name: "BTC price", data: line(S, "price"), width: 1.2 },
        { name: "Average " + T.pi_short_days + " days", data: line(S, "pi_short") },
        { name: T.pi_multiplier + " × average " + T.pi_long_days + " days", data: line(S, "pi_long") }
      ],
      events: crossings,
      note: "What it tells us: whether the classic cycle-top cross has fired. The signal appears when the " + T.pi_short_days + "-day average crosses above twice the " + T.pi_long_days +
        "-day average. Vertical lines: crossing days computed from data available on that day (" +
        (d.pi_crossings.length ? d.pi_crossings.map(M.date).join(", ") : "none") + ")."
    }));
  }

  function mayerCard(d) {
    var S = d.series, T = d.thresholds;
    return M.timeChartCard({
      title: "Mayer multiple: " + M.num(d.latest.mayer, 2) + "× its 200-day average" + (d.latest.mayer !== null && d.latest.mayer < T.mayer_bottom_max ? ", in the zone of past lows" : d.latest.mayer > T.mayer_top_min ? ", in the zone of past highs" : ""), sub: "price / average " + T.mayer_days + " days", log: false, dec: 2, tall: false, range: "10",
      series: [{ name: "Mayer multiple", data: line(S, "mayer") }],
      zones: zones(T.mayer_bottom_max, T.mayer_top_min, "below " + M.num(T.mayer_bottom_max, 1), "above " + M.num(T.mayer_top_min, 1)),
      lines: [{ value: 1, label: "1.0 = average" }],
      note: "What it tells us: how stretched the price is against its 200-day average. The zones are the commonly quoted levels " + M.num(T.mayer_bottom_max, 1) + " and " + M.num(T.mayer_top_min, 1) +
        ", not a tested result. Ten years by default, because extreme early readings flatten the rest of the chart."
    });
  }

  function drawdownCard(d) {
    var S = d.series;
    var falls = d.cycles.filter(function (c) { return c.complete && c.drawdown !== null; }).map(function (c) { return M.pct(c.drawdown, 0); });
    return M.timeChartCard({
      title: "Fall from the high: " + down(d.latest.drawdown) + " now" + (falls.length ? "; past bear markets ended " + falls.map(function (f) { return f.replace("−", ""); }).sort().join(", ") + " down" : ""), sub: "% below the highest close up to each day", dec: 1, unit: "%", tall: false,
      series: [{ name: "From ATH", data: line(S, "drawdown", 100), tag: false }],
      zero: true,
      zones: d.thesis ? [{ from: -d.thesis.bottom.fall[1] * 100, to: -d.thesis.bottom.fall[0] * 100, color: M.css("--good"), label: "thesis bottom band " + M.num(d.thesis.bottom.fall[0] * 100, 0) + "–" + M.num(d.thesis.bottom.fall[1] * 100, 0) + "%" }] : [],
      notes: d.cycles.filter(function (c) { return c.complete && c.low_date; }).map(function (c) {
        return { date: c.low_date, value: c.drawdown * 100, below: true, text: c.low_date.slice(0, 4) + " low " + M.pct(c.drawdown, 0) };
      }).concat(d.latest.drawdown !== null && d.latest.drawdown !== undefined ? [{ date: lastDate(S, "drawdown"), value: d.latest.drawdown * 100, below: true, text: "today " + M.pct(d.latest.drawdown, 0) }] : []),
      note: "What it tells us: how deep the current fall is compared with past bear markets. The high uses only data up to each day." + (falls.length ? " Bear markets of completed cycles (known after the fact): " + falls.join(", ") + "." : "")
    });
  }

  /* Price indexed to each halving day: x = days after the halving, so timeChartCard's
     time axis does not fit; a local chart from the core primitives. */
  function cycleCompareCard(d) {
    var lines = d.cycle_index.filter(function (c) { return c.points.length > 1; });
    var nowLine = lines[lines.length - 1];
    var lead = nowLine ? (function () {
      var last = nowLine.points[nowLine.points.length - 1], ahead = 0, compared = 0;
      lines.slice(0, -1).forEach(function (c) {
        var at = c.points.filter(function (p) { return p[0] <= last[0] && p[1] !== null; }).pop();
        if (at) { compared += 1; if (at[1] < last[1]) { ahead += 1; } }
      });
      return compared ? "Day " + last[0] + " after the halving: this cycle stands " + (ahead === compared ? "above all " : ahead === 0 ? "below all " : "above " + ahead + " of ") + compared + " earlier cycles" : null;
    })() : null;
    var node = h("div", { class: "chart tall", role: "img", "aria-label": "Price since halving, cycles on a shared axis" });
    var legend = h("div", { class: "legend" });
    var card = h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: lead || "Each cycle since its halving" }), h("span", { class: "sub", text: "100 = price on halving day, log scale" })]),
      legend, node,
      h("p", { class: "note", text: "What it tells us: whether this cycle runs ahead of or behind earlier ones. Horizontal axis: days since halving (up to " + d.thresholds.cycle_horizon_days + "). Four cycles is a very small sample; lines lining up is not a forecast." })
    ]);
    if (!lines.length) { node.replaceWith(h("p", { class: "sub", text: "No data for this chart." })); return card; }
    card.afterMount = function () {
      var colors = lines.map(function (c, i) { return cycleColor(i === lines.length - 1 ? "now" : c.label); });
      legend.replaceChildren.apply(legend, lines.map(function (c, i) {
        return h("span", {}, [h("i", { class: "key-line", style: "background:" + colors[i] }), "cycle " + c.label]);
      }));
      var chart = M.makeChart(node);
      var opt = M.chartBase();
      opt.grid = { left: 56, right: 30, top: 14, bottom: 50 };
      opt.xAxis = M.valueAxis({ scale: false, min: 0, max: d.thresholds.cycle_horizon_days, splitLine: { show: false },
        axisLine: { lineStyle: { color: M.css("--axis") } }, axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: function (v) { return v + " d"; } } });
      opt.yAxis = Object.assign(M.valueAxis(), { type: "log", logBase: 10, minorSplitLine: { show: false } });
      opt.dataZoom = M.zoom([0], true);
      opt.tooltip.formatter = function (params) {
        return M.tooltipRows("day " + params[0].value[0] + " after halving", params.map(function (p) {
          return { name: p.seriesName, color: p.color, value: M.num(p.value[1], 0) };
        }));
      };
      opt.grid.right = 64;
      opt.series = lines.map(function (c, i) {
        var now = i === lines.length - 1;
        return { name: "cycle " + c.label, type: "line", data: c.points, showSymbol: false, connectNulls: true, z: now ? 5 : 2,
          lineStyle: { width: now ? 3 : 1.5, color: colors[i], opacity: now ? 1 : 0.75 }, itemStyle: { color: colors[i] },
          endLabel: { show: true, formatter: c.label + (now ? " (now)" : ""), color: M.css("--ink"), fontSize: 12, fontWeight: now ? 700 : 500, distance: 6 },
          labelLayout: { moveOverlap: "shiftY" } };
      });
      chart.setOption(opt);
    };
    return card;
  }

  function cycleTableCard(d) {
    var rows = d.cycles.map(function (c) {
      var soFar = c.complete ? "" : " (so far)";
      return [
        M.date(c.halving), usd(c.halving_price), M.date(c.high_date) + soFar, usd(c.high),
        String(c.high_days_after_halving), c.low_date ? M.date(c.low_date) : null, c.low === null ? null : usd(c.low),
        c.drawdown === null ? null : M.pct(c.drawdown, 0), c.low_days_after_high === null ? null : String(c.low_days_after_high)
      ];
    });
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Highs and lows of each cycle" }), h("span", { class: "sub", text: "highs and lows found after the fact" })]),
      M.dataTable([
        { label: "Halving", left: true }, { label: "Price on halving day" }, { label: "High: date", left: true }, { label: "High" },
        { label: "Days after halving" }, { label: "Low: date", left: true }, { label: "Low" }, { label: "Fall" }, { label: "Days after high" }
      ], rows),
      h("p", { class: "note", text: "What it tells us: the timing and depth of past cycles. Daily closes. The high of a completed cycle is the start of its deepest fall, the low is the bottom of that fall, both before the next halving. " +
        "In the current cycle the high is the highest close so far and the low is not known yet. These dates are known only in hindsight." })
    ]);
  }

  function onchainCards(d) {
    var on = d.onchain, S = d.series, T = d.thresholds, L = d.latest;
    if (!on.available) {
      return [h("section", { class: "card" }, [
        h("div", { class: "card-head" }, [h("h2", { text: "On-chain indicators" })]),
        h("p", { class: "sub", text: "MVRV Z-score, NUPL and the realised price need Coin Metrics data, which this build does not have." })
      ])];
    }
    var sub = "last reading " + M.date(on.last_obs);
    var warn = on.stale ? [banner(staleText(on, "On-chain data"))] : [];
    var z = M.timeChartCard({
      title: L.mvrv_z.value !== null && L.mvrv_z.value < T.mvrv_z_bottom_max ? "Market value is below what holders paid (MVRV Z " + M.num(L.mvrv_z.value, 2) + "), as near past cycle lows"
        : "MVRV Z-score: market value against what holders paid", sub: sub, dec: 2, tall: false,
      series: [{ name: "MVRV Z", data: line(S, "mvrv_z") }],
      zones: zones(T.mvrv_z_bottom_max, T.mvrv_z_top_min, "below " + M.num(T.mvrv_z_bottom_max, 0), "above " + M.num(T.mvrv_z_top_min, 0)),
      zero: true,
      note: "What it tells us: how far market value is above the price holders paid. (Market cap − realised cap) / standard deviation of market cap over the whole history up to each day. " +
        "Last reading: " + M.num(L.mvrv_z.value, 2) + " (" + M.date(L.mvrv_z.date) + ")."
    });
    var n = M.timeChartCard({
      title: "NUPL", sub: sub, dec: 3, tall: false,
      series: [{ name: "NUPL", data: line(S, "nupl") }],
      zones: zones(T.nupl_bottom_max, T.nupl_top_min, "below " + M.num(T.nupl_bottom_max, 0), "above " + M.num(T.nupl_top_min, 1)),
      zero: true,
      note: "What it tells us: the share of market value that is unrealised profit. Net unrealised profit/loss = 1 − 1/MVRV. Last reading: " + M.num(L.nupl.value, 2) + " (" + M.date(L.nupl.date) + ")."
    });
    var r = compactAxis(M.timeChartCard({
      title: "Price and the realised price", sub: sub, log: true, unit: "USD", dec: 0, tall: false,
      series: [{ name: "BTC price", data: line(S, "price") }, { name: "Realised price", data: line(S, "realised_price"), color: M.css("--series-3") }],
      note: "What it tells us: whether the price is above the average holder's cost. Realised price = realised cap / supply: the average price at which coins last moved. " +
        "Last reading: " + usd(L.realised_price.value) + " (" + M.date(L.realised_price.date) + ")."
    }));
    /* NUPL (1 − 1/MVRV) and the realised price carry the same information as MVRV: they are tiles and a line
       on the price chart, not charts of their own (owner review 2026-12-16). */
    void n; void r;
    addUnderHead(z, warn);
    return [z];
  }

  function fearGreedCard(d) {
    var fg = d.fear_greed, T = d.thresholds;
    if (!fg.available) { return null; }
    var card = M.timeChartCard({
      title: "Fear & Greed", sub: "alternative.me, last reading " + M.date(fg.last_obs), dec: 0, tall: false,
      series: [{ name: "Fear & Greed", data: line(d.series, "fear_greed") }],
      zones: zones(T.fear_greed_bottom_max, T.fear_greed_top_min, "below " + T.fear_greed_bottom_max, "above " + T.fear_greed_top_min),
      note: "What it tells us: crowd mood, extreme fear or greed. A sentiment index from 0 to 100, daily since 2018."
    });
    return fg.stale ? addUnderHead(card, [banner(staleText(fg, "Fear & Greed data"))]) : card;
  }

  /* The checklist's time rule and the thesis window differ on purpose: say so under the table. */
  function timeRuleNote(d) {
    var row = d.checklist.bottom.rows.filter(function (r) { return r.key === "days_since_ath"; })[0];
    if (!row) { return null; }
    var text = "Days since ATH: the " + row.rule + " day window is the tracker's rule, fixed before this cycle's bottom and not moved after the fact.";
    if (row.window_end) { text += " It ended on " + M.date(row.window_end) + " without the checklist confirming a bottom."; }
    if (d.thesis && d.thesis.set_on) {
      text += " The cycle thesis above uses its own window (" + d.thesis.bottom.months[0] + " to " + d.thesis.bottom.months[1] + " months after the peak), set on " + M.date(d.thesis.set_on) + "; it is tested on its own fail conditions.";
    }
    return h("p", { class: "note", text: text });
  }

  function checklistCard(d) {
    var C = d.checklist;
    function table(block) {
      var DEC = { days_since_ath: 0, months_since_halving: 1, fear_greed: 0 };
      return M.dataTable([{ label: "Condition", left: true }, { label: "Met", left: true }, { label: "Reading" }, { label: "Threshold", left: true }, { label: "Weight" }],
        block.rows.map(function (row) {
          var value = row.value === null ? null : row.key === "pi_cycle" ? (row.value ? "active" : "inactive")
            : M.num(row.value, DEC[row.key] === undefined ? 2 : DEC[row.key]);
          var met = row.met === null ? "no data" + (row.note ? " (" + row.note + ")" : "") : row.met ? "yes" : "no";
          if (row.window_end) { met = "no, window ended " + M.date(row.window_end); }
          return [row.label, met, value, row.rule, M.num(row.weight, 1)];
        }));
    }
    function summary(block, what) {
      return "Met " + block.met + " of " + block.count + " conditions " + what + " (" + block.evaluable + " with data); weighted score " +
        (block.weighted_ratio === null ? "–" : M.num(block.weighted_ratio * 100, 0) + "%") + ".";
    }
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Bottom checklist: " + C.bottom.met + " of " + C.bottom.evaluable + " checkable signals met" }), h("span", { class: "sub", text: "untested" })]),
      banner("What it tells us: how many classic bottom or top conditions hold right now. Rules and weights from the earlier btc-bottom-tracker project. They were never tested on history; this describes current readings, it is not a signal. " +
        "Stale on-chain data counts as missing."),
      h("h3", { text: "Bottom" }), h("p", { class: "sub", text: summary(C.bottom, "for a bottom") }), table(C.bottom),
      h("p", { class: "note", text: "MVRV Z-score and NUPL are two readings of one ratio, market value against realised cap, so they pass or fail together; the tracker counts them with half weight each. The weighted score is a count, not a probability of a bottom. " +
        "Earlier crossings of these thresholds were not always followed by a bottom; that history has not been tested here." }),
      timeRuleNote(d),
      h("h3", { text: "Top" }), h("p", { class: "sub", text: summary(C.top, "for a top") }), table(C.top)
    ]);
  }

  /* Macro risk-off count of btc-bottom-tracker: context beside the checklist, not part of it. */
  function riskOffCard(d) {
    var R = d.risk_off;
    if (!R) { return null; }
    function reading(row) {
      if (row.value === null) { return null; }
      if (row.key === "etf_flows_7d") { return M.num(row.value / 1e9, 2) + " bn USD"; }
      if (row.key === "m2_yoy") { return M.num(row.value, 1) + "%"; }
      return (row.value > 0 ? "+" : "") + M.num(row.value, 2) + " " + row.unit;
    }
    var rows = R.rows.map(function (row) {
      var met = row.met === null ? "no data" + (row.note ? " (" + row.note + ")" : "") : row.met ? "yes" : "no";
      return [row.label, met, reading(row), (row.rule[0] === "gt" ? "> " : "< ") + M.num(row.rule[1], 0) + " (" + row.meaning + ")",
        row.date ? M.date(row.date) : null];
    });
    var nodes = [
      h("div", { class: "card-head" }, [h("h2", { text: "Macro backdrop: " + R.met + " of " + R.evaluable + " conditions work against risky assets" }),
        h("span", { class: "sub", text: R.met + " of " + R.count + " conditions met (" + R.evaluable + " with data), as of " + M.date(R.as_of) })]),
      M.dataTable([{ label: "Condition", left: true }, { label: "Met", left: true }, { label: "Reading" }, { label: "Risk-off when", left: true }, { label: "Reading of", left: true }], rows),
      h("p", { class: "note", text: "What it tells us: whether money conditions are working against risky assets such as Bitcoin. Each condition that holds is one more headwind. " +
        "Rules from btc-bottom-tracker, never tested on history; context, not a signal, and not part of the bottom/top checklist. " +
        "Changes are against the value " + R.delta_days + " days earlier. The dollar is DXY here (the tracker uses FRED's broad dollar index), so the two can differ near zero." })
    ];
    var card = h("section", { class: "card" }, nodes);
    var cards = [card];
    var H = R.history;
    var hist = H ? M.points(H.dates, H.macro_count) : [];
    if (hist.length) {
      cards.push(M.timeChartCard({
        title: "Risk-off count over time", source: "FRED, Yahoo Finance", sub: "Fed funds, dollar and M2 (0 to 3), weekly", dec: 0, tall: false, range: "10",
        series: [{ name: "Conditions met", data: hist, step: true, color: M.seriesColor(2) }],
        note: "What it tells us: how often the macro backdrop has leaned against risk, and for how long. The ETF condition is left out because its source keeps only about a month. " +
          "A week counts only when all three readings exist."
      }));
    }
    var E = R.etf;
    if (E && E.available && E.daily.length) {
      var node = h("div", { class: "chart", role: "img", "aria-label": "Daily net flows of US spot Bitcoin ETFs" });
      var etfCard = h("section", { class: "card", "data-source": "SoSoValue" }, [
        h("div", { class: "card-head" }, [h("h2", { text: "US spot Bitcoin ETF flows" }), h("span", { class: "sub", text: "daily net flow, bn USD, SoSoValue, last " + E.daily.length + " sessions" })]),
        node,
        h("p", { class: "note", text: "What it tells us: whether money is entering or leaving Bitcoin through the US ETFs. Bars below zero are net outflows. The 7-day sum in the table above is the tracker's ETF condition." })
      ]);
      etfCard.afterMount = function () {
        var chart = M.makeChart(node);
        var opt = M.chartBase();
        opt.grid = { left: 56, right: 14, top: 14, bottom: 30 };
        opt.xAxis = M.timeAxis();
        opt.yAxis = M.valueAxis({ scale: false });
        opt.tooltip.formatter = function (params) {
          var iso = window.echarts.format.formatTime("yyyy-MM-dd", params[0].value[0]);
          return M.tooltipRows(M.date(iso), [{ name: "Net flow", color: params[0].color, value: M.num(params[0].value[1], 2) + " bn USD" }]);
        };
        opt.series = [{ name: "Net flow", type: "bar", barMaxWidth: 14,
          data: E.daily.map(function (p) { return { value: [p[0], p[1] === null ? null : p[1] / 1e9],
            itemStyle: { color: p[1] !== null && p[1] < 0 ? M.css("--crit") : M.css("--good") } }; }) }];
        chart.setOption(opt);
      };
      cards.push(etfCard);
    }
    return cards;
  }

  /* Cycle projection of btc-bottom-tracker (step 28): falls and rises of past cycles extended by one step. */
  function projectionCard(d) {
    var P = d.projection;
    if (!P) { return null; }
    var C = P.current;
    var node = h("div", { class: "chart", role: "img", "aria-label": "Fall from cycle high to low, by cycle, with the extrapolated band" });
    var where = { above: "is still shallower than", inside: "is inside", below: "is already deeper than" }[C.position];
    var peakText = P.next_high_band[1] < C.high ? "The whole band for the next high lies below the current high: if the rises keep shrinking by the same share, the next peak would not beat it."
      : P.next_high_band[0] < C.high ? "The band for the next high includes the current high." : "The whole band for the next high lies above the current high.";
    var cycleRows = P.cycles.map(function (c) {
      return [c.label, M.date(c.high_date), usd(c.high, c.high < 100 ? 2 : 0), M.date(c.low_date), usd(c.low, c.low < 100 ? 2 : 0), M.pct(c.fall, 1),
        "×" + M.num(c.rise_to_next, 1) + " (to " + c.next_high_label + ")"];
    });
    var methodRows = P.methods.map(function (m) {
      return [m.label, M.pct(m.fall, 1), usd(m.bottom), m.rise === null ? null : "×" + M.num(m.rise, 2), usd(m.next_high)];
    });
    var card = h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Scenario: if falls keep shrinking at the same pace, the low lands at " + M.num(P.bottom_band[0] / 1000, 0) + "k to " + M.num(P.bottom_band[1] / 1000, 0) + "k USD" }), h("span", { class: "sub", text: "fall from each cycle high; shaded: the extrapolated band; " + P.cycles.length + " cycles, a scenario, not a forecast" })]),
      M.statTiles([
        { name: "Cycle high", value: usd(C.high), detail: M.date(C.high_date) },
        { name: "Deepest fall so far", value: M.pct(C.deepest_fall, 1), detail: "low " + usd(C.low_so_far) + ", " + M.date(C.low_date) },
        { name: "Bottom band", value: M.num(P.bottom_band[0], 0) + " – " + usd(P.bottom_band[1]), detail: "fall " + M.pct(P.fall_band[1], 1) + " to " + M.pct(P.fall_band[0], 1) },
        { name: "Next high band", value: M.num(P.next_high_band[0], 0) + " – " + usd(P.next_high_band[1]), detail: "rise ×" + M.num(P.rise_band[0], 1) + " to ×" + M.num(P.rise_band[1], 1) + " from the bottom band; rises shrink by the same share" }
      ]),
      node,
      h("p", { class: "note", text: "The deepest fall of this cycle so far (" + M.pct(C.deepest_fall, 0) + ") " + where + " the extrapolated band. " + peakText +
        " Method changed on 31 Dec 2026, after the earlier result was known: until then each rise was assumed to shrink by the same step, which gave ×" + M.num(P.step_rise_band[0], 1) + " to ×" + M.num(P.step_rise_band[1], 1) +
        " and a next high of " + M.num(P.step_next_high_band[0], 0) + " to " + money(P.step_next_high_band[1]) +
        ". Carried further, that rule ends in a rise below ×1, a high under the low it is measured from. Both rules fit the same " + P.cycles.length + " rises, so the band depends on this assumption; the next-high card shows both." }),
      M.dataTable([{ label: "Cycle", left: true }, { label: "High: date", left: true }, { label: "High" }, { label: "Low: date", left: true }, { label: "Low" }, { label: "Fall" }, { label: "Low to next high", left: true }], cycleRows),
      M.dataTable([{ label: "Method", left: true }, { label: "Fall" }, { label: "Bottom" }, { label: "Rise" }, { label: "Next high" }], methodRows),
      h("p", { class: "note", text: "What it tells us: where the bottom and the next high would land if each cycle again fell a little less and rose less than the one before. " +
        "Falls are extended in percent, rises as multiples whose logarithm shrinks by the same share each cycle, each by four simple methods; the band runs from the lowest to the highest. " +
        "A narrow band is not precision: every method reads the same " + P.cycles.length + " points. Highs and lows are daily closes found after the fact, so the numbers differ by a few percent from intraday figures. " +
        "Idea from btc-bottom-tracker; not part of the checklist and not a signal. The page's bottom zone is the thesis band above (" + M.num(d.thesis ? d.thesis.bottom.zone[0] : 0, 0) + " to " + money(d.thesis ? d.thesis.bottom.zone[1] : null) +
          "); this band is one way to read the same history and " +
          (d.thesis && P.bottom_band[0] >= d.thesis.bottom.zone[0] && P.bottom_band[1] <= d.thesis.bottom.zone[1] ? "lies inside it." : "overlaps it only in part.") })
    ]);
    card.afterMount = function () {
      var labels = P.cycles.map(function (c) { return c.label; }).concat([C.label + " (so far)"]);
      var values = P.cycles.map(function (c) { return c.fall * 100; }).concat([C.deepest_fall * 100]);
      var chart = M.makeChart(node);
      var opt = M.chartBase();
      opt.tooltip.trigger = "item";
      opt.tooltip.formatter = function (p) { return M.tooltipRows(p.name, [{ name: "Fall from the high", color: p.color, value: M.num(p.value, 1) + "%" }]); };
      opt.grid = { left: 56, right: 14, top: 14, bottom: 30 };
      opt.xAxis = { type: "category", data: labels, axisTick: { show: false }, axisLine: { lineStyle: { color: M.css("--axis") } }, axisLabel: { color: M.css("--muted"), fontSize: 11 } };
      opt.yAxis = M.valueAxis({ scale: false, min: -100, max: 0, axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: function (v) { return v + "%"; } } });
      opt.series = [{ name: "Fall from the high", type: "bar", barMaxWidth: 46,
        data: values.map(function (v, i) { return { value: v, itemStyle: { color: i === values.length - 1 ? M.seriesColor(0) : M.css("--muted") } }; }),
        label: { show: true, position: "bottom", color: M.css("--ink-2"), fontSize: 11, formatter: function (p) { return M.num(p.value, 0) + "%"; } },
        markArea: { silent: true, data: [[{ yAxis: P.fall_band[0] * 100, itemStyle: { color: M.alpha(M.seriesColor(1), 0.18) } }, { yAxis: P.fall_band[1] * 100 }]] } }];
      chart.setOption(opt);
    };
    return card;
  }

  /* Where the next cycle high would land: the thesis' peak window at the prices that the shrinking rises of past cycles point to,
     under two shapes of shrinking (crypto.py next_peak_scenarios). */
  var DECAY_SHORT = { fixed_step: "shrinks by the same step", fixed_share: "shrinks by the same share" };
  var BASIS_SHORT = { bottom_to_top: "bottom → next high", peak_to_peak: "high → next high" };
  function kUsd(v) { return v >= 1000 ? M.num(v / 1000, 0) + "k" : M.num(v, 0); }
  function nextPeakCard(d) {
    var P = d.projection, T = d.thesis;
    var NP = P && P.next_peak;
    if (!NP || !T || !NP.by_decay.fixed_step || !NP.by_decay.fixed_share) { return null; }
    var H = NP.old_high, fs = NP.by_decay.fixed_step, fh = NP.by_decay.fixed_share, B = T.bottom, N = T.next_peak;
    var colors = { fixed_step: M.css("--series-3"), fixed_share: M.css("--series-6") };
    var title = fs[1] < H && fh[0] > H ? "A new Bitcoin high next cycle hinges on one assumption: how fast the rises keep shrinking"
      : fs[1] < H && fh[1] < H ? "Both ways of extending past cycles put the next high below the old one"
      : fs[0] > H && fh[0] > H ? "Both ways of extending past cycles put the next high above the old one"
      : "Past cycles point to a next high of " + kUsd(Math.min(fs[0], fh[0])) + " to " + kUsd(Math.max(fs[1], fh[1])) + " USD";
    function sc(basis, decay) { return NP.scenarios.filter(function (s) { return s.basis === basis && s.decay === decay; })[0] || null; }
    var b2t = sc("bottom_to_top", "fixed_step"), p2p = sc("peak_to_peak", "fixed_step");
    function seq(s) { return s ? s.multiples.map(function (m) { return "×" + M.num(m, m < 10 ? 1 : 0); }).join(", ") : ""; }
    var node = h("div", { class: "chart tall", role: "img", "aria-label": "Bitcoin price with the thesis bottom zone and the two projected zones for the next high" });
    var legend = h("div", { class: "legend" }, [
      h("span", {}, [h("i", { class: "key-line", style: "background:" + M.seriesColor(0) }), "BTC price (weekly close)"]),
      h("span", {}, [h("i", { class: "key-line", style: "background:" + M.css("--ink-2") }), "old high " + M.num(H, 0) + " USD"]),
      h("span", {}, [h("i", { class: "key-box", style: "background:" + M.css("--good") }), "thesis bottom zone"]),
      h("span", {}, [h("i", { class: "key-box", style: "background:" + colors.fixed_step }), "next high if each rise " + DECAY_SHORT.fixed_step]),
      h("span", {}, [h("i", { class: "key-box", style: "background:" + colors.fixed_share }), "next high if each rise " + DECAY_SHORT.fixed_share])
    ]);
    var rows = NP.scenarios.map(function (s) {
      var hc = s.hindcast;
      return [BASIS_SHORT[s.basis], DECAY_SHORT[s.decay], "×" + M.num(s.multiple_band[0], 2) + " – ×" + M.num(s.multiple_band[1], 2),
        M.num(s.band[0], 0) + " – " + usd(s.band[1]),
        { text: s.above_old_high === "all" ? "above" : s.above_old_high === "none" ? "below" : "straddles", cls: s.above_old_high === "all" ? "pos-t" : s.above_old_high === "none" ? "neg-t" : "" },
        hc ? M.num(hc.price_band[0], 0) + " – " + usd(hc.price_band[1]) : "–",
        hc ? { text: hc.inside ? "hit" : "missed", cls: hc.inside ? "pos-t" : "neg-t" } : "–"];
    });
    var methodRows = [];
    NP.scenarios.forEach(function (s) {
      s.methods.forEach(function (m) { methodRows.push([BASIS_SHORT[s.basis] + ", " + DECAY_SHORT[s.decay], m.label, "×" + M.num(m.multiple, 2), usd(m.next_high)]); });
    });
    var hcStep = p2p && p2p.hindcast, hcShare = sc("peak_to_peak", "fixed_share");
    hcShare = hcShare && hcShare.hindcast;
    var back = hcStep && hcShare ? "One cycle back, on the highs known before " + hcStep.label + "'s cycle top, the same-step rule would have put that top at " +
      M.num(hcStep.price_band[0], 0) + " to " + money(hcStep.price_band[1]) + " and the same-share rule at " + M.num(hcShare.price_band[0], 0) + " to " + money(hcShare.price_band[1]) +
      "; it came at " + money(hcStep.price) + " on " + M.date(hcStep.date) + ". That favours the same-share shape, but it is one observation, not a test. " : "";
    var card = h("section", { class: "card", id: "next-high" }, [
      h("div", { class: "card-head" }, [h("h2", { text: title }), h("span", { class: "sub", text: "BTC price, log scale; boxes: the thesis windows at the prices past cycles point to; " + P.cycles.length + " cycles; the author's own statistics, not a forecast" })]),
      M.statTiles([
        { name: "Old high (close)", value: usd(H), detail: M.date(NP.old_high_date) },
        { name: "Next high, rises shrink by the same step", value: kUsd(fs[0]) + " – " + kUsd(fs[1]) + " USD", detail: fs[1] < H ? "below the old high" : fs[0] > H ? "above the old high" : "around the old high" },
        { name: "Next high, rises shrink by the same share", value: kUsd(fh[0]) + " – " + kUsd(fh[1]) + " USD", detail: fh[1] < H ? "below the old high" : fh[0] > H ? "above the old high" : "around the old high" },
        { name: "Peak window of the thesis", value: monthYear(N.window[0]) + " – " + monthYear(N.window[1]), detail: "12–18 months after the halving of ~" + monthYear(N.halving_estimate) }
      ]),
      legend, node,
      h("p", { class: "note", text: "What it tells us: Bitcoin's cycles have shrunk. Each rise from a cycle bottom to the next high was smaller than the one before (" + seq(b2t) +
        "), and so was each step from one high to the next (" + seq(p2p) + "). Everyone agrees on that; the projections differ on the shape of the shrinking. " +
        "If each rise shrinks by about the same step (the log of the multiple falls in a straight line), the multiple reaches ×1 within a cycle or two and the next high lands at " +
        M.num(fs[0], 0) + " to " + money(fs[1]) + (fs[1] < H ? ", below the old high" : "") + ". " +
        "If each rise shrinks by about the same share (the log of the multiple falls by a constant fraction, a diminishing-returns curve), the multiple tends towards ×1 but stays above it and the next high lands at " +
        M.num(fh[0], 0) + " to " + money(fh[1]) + (fh[0] > H ? ", above the old high" : "") + ". The commentators who expect a higher high next cycle use a curve of the second kind. " + back }),
      h("p", { class: "note", text: "Method and limits: highs and lows are daily closes found after the fact; each line has " + (b2t ? b2t.multiples.length : 4) + " points, extended one step by four simple rules (linear trend over all or the last three cycles, average change, last change); a box runs from the lowest to the highest rule over both bases. " +
        "The bottom-based rows start from the projected bottom band (" + M.num(P.bottom_band[0], 0) + " to " + money(P.bottom_band[1]) + "), the high-to-high rows from the old high, so they do not depend on where the bottom lands. " +
        "The same-share shape cannot produce a multiple below ×1, so high to high it assumes a new high rather than testing for one; a cycle with no new high at all is possible and neither shape can show it. " +
        "The boxes are ranges of scenarios, not prediction intervals: no probability is attached. The time span of the boxes is the thesis window, not a projection. Not part of the checklist and not a signal." }),
      M.dataTable([{ label: "Measured", left: true }, { label: "Each rise…", left: true }, { label: "Next multiple" }, { label: "Next high" }, { label: "vs old high" },
        { label: "One cycle back: top called at" }, { label: "Result" }], rows),
      h("details", { class: "more" }, [h("summary", { text: "Each rule, one by one (" + methodRows.length + " rows)" }),
        M.dataTable([{ label: "Scenario", left: true }, { label: "Rule", left: true }, { label: "Next multiple" }, { label: "Next high" }], methodRows)])
    ]);
    card.afterMount = function () {
      var price = line(d.series, "price").filter(function (p) { return p[0] >= "2018-01-01"; });
      var endIso = new Date(new Date(N.window[1]).getTime() + 1000 * 86400 * 120).toISOString().slice(0, 10);
      var chart = M.makeChart(node);
      var opt = M.chartBase();
      var narrow = node.clientWidth < 640;
      opt.grid = { left: 56, right: narrow ? 16 : 150, top: 18, bottom: 50 };
      opt.xAxis = M.timeAxis({ min: "2018-01-01", max: endIso });
      opt.yAxis = Object.assign(M.valueAxis({}), { type: "log", logBase: 10, min: 2000, max: 300000, minorSplitLine: { show: false },
        axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: compactLabel } });
      opt.dataZoom = M.zoom([0], true);
      opt.tooltip.formatter = function (params) {
        var iso = window.echarts.format.formatTime("yyyy-MM-dd", params[0].value[0]);
        return M.tooltipRows(M.date(iso), params.filter(function (p) { return p.value[1] !== null; }).map(function (p) {
          return { name: p.seriesName, color: p.color, value: M.num(p.value[1], 0) + " USD" };
        }));
      };
      function box(lo, hi, x0, x1, color, text) {
        return [{ xAxis: x0, yAxis: lo, itemStyle: { color: M.alpha(color, 0.22), borderColor: color, borderWidth: 1 },
          label: { show: true, position: narrow ? "insideTop" : "right", distance: 6, color: M.css("--ink"), fontSize: 11, fontWeight: 600, formatter: text } }, { xAxis: x1, yAxis: hi }];
      }
      var halvings = (d.halvings || []).filter(function (iso) { return iso >= "2018-01-01"; });
      opt.series = [{
        name: "BTC price", type: "line", showSymbol: false, data: price, lineStyle: { width: 1.8, color: M.seriesColor(0) }, itemStyle: { color: M.seriesColor(0) }, z: 5,
        endLabel: M.endTag(M.seriesColor(0), function (v) { return kUsd(v); }),
        markLine: { silent: true, symbol: "none", data: [
          { yAxis: H, lineStyle: { color: M.css("--ink-2"), type: "dashed", width: 1 },
            label: { show: true, position: "insideStartTop", color: M.css("--ink-2"), fontSize: 11, formatter: "old high " + kUsd(H) + " (" + monthYear(NP.old_high_date) + ")" } }
        ].concat(halvings.concat([N.halving_estimate]).map(function (iso, i, all) {
          return { xAxis: iso, lineStyle: { color: M.css("--muted"), type: "dotted", width: 1 },
            label: { show: true, position: "end", color: M.css("--muted"), fontSize: 11, formatter: (i === all.length - 1 ? "halving ~" : "halving ") + iso.slice(0, 4) } };
        })) },
        markArea: { silent: true, data: [
          box(B.zone[0], B.zone[1], B.window[0], B.window[1], M.css("--good"), "bottom zone\n" + kUsd(B.zone[0]) + "–" + kUsd(B.zone[1])),
          box(fs[0], fs[1], N.window[0], N.window[1], colors.fixed_step, "same step\n" + kUsd(fs[0]) + "–" + kUsd(fs[1])),
          box(fh[0], fh[1], N.window[0], N.window[1], colors.fixed_share, "same share\n" + kUsd(fh[0]) + "–" + kUsd(fh[1]))
        ] }
      }];
      chart.setOption(opt);
    };
    return card;
  }

  /* Price as a multiple of each era's cycle low, days from the halving
     (crypto.py low_multiple_eras). Hindsight lows; the running era's low is the low so far. */
  function times(v) { return v === null || v === undefined ? "–" : "×" + M.num(v, v < 10 ? 2 : 0); }
  function dayLabel(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + M.num(Math.abs(v), 0); }
  function eraColor(e) { return e.estimated ? M.css("--ink") : cycleColor(e.label === "2024" ? "now" : e.label); }
  function lowMultipleCard(d) {
    var L = d.low_multiple;
    if (!L || !L.eras.length) { return null; }
    var eras = L.eras.filter(function (e) { return e.points.length > 1; });
    var done = eras.filter(function (e) { return e.low_final; });
    var run = L.now ? eras.filter(function (e) { return e.label === L.now.label; })[0] : null;
    var lows = L.low_days_before_halving;
    var same = L.same_day.filter(function (s) { return s.multiple !== null; });
    var sameMin = same.length ? Math.min.apply(null, same.map(function (s) { return s.multiple; })) : null;
    var sameMax = same.length ? Math.max.apply(null, same.map(function (s) { return s.multiple; })) : null;
    function shift(iso, days) { return new Date(new Date(iso).getTime() + days * 86400000).toISOString().slice(0, 10); }
    var title = "Each halving era from its cycle low";
    if (run && L.now.day < 0) {
      var away = Math.abs(L.now.day) + " days before the " + (run.estimated ? "next " : "") + "halving";
      title = L.now.multiple <= 1.0005
        ? "Bitcoin closed at a new low for this era " + away + (lows ? "; past eras bottomed " + lows[0] + " to " + lows[1] + " days before theirs" : "")
        : "Bitcoin is " + times(L.now.multiple) + " its low of " + M.date(run.low_date) + ", " + away + (same.length ? "; past eras stood at " + times(sameMin) + " to " + times(sameMax) + " at this point" : "");
    } else if (run) {
      title = "Day " + L.now.day + " after the halving: Bitcoin is " + times(L.now.multiple) + " its cycle low" + (same.length ? "; past eras stood at " + times(sameMin) + " to " + times(sameMax) : "");
    }
    var tops = done.filter(function (e) { return e.complete && e.top_multiple !== null; });
    var node = h("div", { class: "chart tall", role: "img", "aria-label": "Bitcoin price as a multiple of each era's cycle low, by days from the halving, log scale" });
    var legend = h("div", { class: "legend" });
    var rows = eras.map(function (e) {
      var at = same.filter(function (s) { return s.label === e.label; })[0];
      return [{ text: e.label + (e === run ? " (running)" : ""), cls: "" }, M.date(e.halving) + (e.estimated ? " (est.)" : ""),
        M.date(e.low_date) + (e.low_final ? "" : " (so far)"), usd(e.low, e.low < 10 ? 2 : 0), dayLabel(-e.low_days_before_halving),
        times(e.at_halving), e.complete ? times(e.top_multiple) : "–", e.complete ? dayLabel(e.top_day) : "–",
        e === run ? times(L.now.multiple) : at ? times(at.multiple) : "–"];
    });
    var recent = done.slice(-3).map(function (e) { return e.low_days_before_halving; });
    var last3 = done.length > 3 ? Math.min.apply(null, recent) + "–" + Math.max.apply(null, recent) : null;
    var tiles = [];
    if (run) {
      tiles.push({ name: "Now, " + (run.estimated ? "era of the " + run.label.replace(" (est.)", "") + " halving" : "era " + run.label), value: times(L.now.multiple) + " the low", detail: "day " + dayLabel(L.now.day) + " · low " + usd(run.low) + " on " + M.date(run.low_date) });
    }
    if (lows) {
      tiles.push({ name: "Past cycle lows came", value: lows[0] + "–" + lows[1] + " days", detail: "before their halving" + (last3 ? " (last three: " + last3 + ")" : "") + (run && run.estimated ? "; for ~" + monthYear(run.halving) + ": " + M.date(shift(run.halving, -lows[1])) + " – " + M.date(shift(run.halving, -lows[0])) : "") });
    }
    if (tops.length) {
      tiles.push({ name: "Highest multiple within " + L.days_after + " days after the halving", value: tops.map(function (e) { return times(e.top_multiple); }).join(" → "), detail: tops.map(function (e) { return e.label; }).join(", ") + "; day " + tops.map(function (e) { return dayLabel(e.top_day); }).join(", ") });
    }
    var yMax = 100, yMin = 0.8, clipped = eras.filter(function (e) { return e.points.some(function (p) { return p[1] !== null && (p[1] > yMax || p[1] < yMin); }); });
    var card = h("section", { class: "card", id: "eras" }, [
      h("div", { class: "card-head" }, [h("h2", { text: title }),
        h("span", { class: "sub", text: "Price ÷ cycle low, log scale; days from each halving (−" + L.days_before + " to +" + L.days_after + "); lows found after the fact; the author's own statistics, not a forecast" })]),
      tiles.length ? M.statTiles(tiles) : null,
      legend, node,
      h("p", { class: "note", text: "What it tells us: how far Bitcoin has risen from the bottom of each bear market, lined up on the halving. Every era starts near ×1 well before its halving and stood at " +
        times(Math.min.apply(null, done.filter(function (e) { return e.at_halving !== null; }).map(function (e) { return e.at_halving; }))) + " to " +
        times(Math.max.apply(null, done.filter(function (e) { return e.at_halving !== null; }).map(function (e) { return e.at_halving; }))) +
        " on halving day; the run after the halving is what shrinks from era to era" + (tops.length ? " (" + tops.map(function (e) { return times(e.top_multiple); }).join(", ") + ")" : "") +
        ". This is the same shrinking the next-high card extends." + (run && run.estimated ? " The running era is drawn against the estimated halving date (" + M.date(run.halving) + "); its low is the lowest close so far, so its whole line moves down to ×1 every time the price sets a new low." : "") }),
      h("p", { class: "note", text: "Method and limits: daily closes (Coin Metrics before July 2015, then Coinbase). An era's cycle low is the trough of the deepest fall between the previous halving and this one, the same rule as the cycle table; the multiple is each day's close divided by that low. " +
        eras.length + " eras, of which " + done.length + " have a known low: a pattern, not a law." + (clipped.length ? " The vertical axis runs from ×" + yMin + " to ×" + yMax + "; the " + clipped.map(function (e) { return e.label; }).join(", ") + "" + (clipped.length > 1 ? " eras leave" : " era leaves") + " it (up to " + times(Math.max.apply(null, clipped.map(function (e) { return e.top_multiple || 0; }))) + " after its halving), see the table." : "") +
        " Not part of the checklist and not a signal." }),
      h("details", { class: "more" }, [h("summary", { text: "Each era in numbers (" + rows.length + " rows)" }),
        M.dataTable([{ label: "Halving era", left: true }, { label: "Halving" }, { label: "Cycle low" }, { label: "Low (USD)" }, { label: "Low, days from halving" },
          { label: "On halving day" }, { label: "Highest after" }, { label: "On day" }, { label: run ? "On day " + dayLabel(L.now.day) : "Now" }], rows)])
    ]);
    card.afterMount = function () {
      var colors = eras.map(eraColor);
      legend.replaceChildren.apply(legend, eras.map(function (e, i) {
        return h("span", {}, [h("i", { class: "key-line", style: "background:" + colors[i] }), e.label + " halving" + (e === run ? " (running)" : "")]);
      }).concat(lows ? [h("span", {}, [h("i", { class: "key-box", style: "background:" + M.alpha(M.css("--good"), 0.35) }), "days before the halving when past lows came"])] : []));
      var chart = M.makeChart(node);
      var opt = M.chartBase();
      var narrow = node.clientWidth < 640;
      opt.grid = { left: 56, right: narrow ? 72 : 92, top: 18, bottom: 50 };
      opt.xAxis = M.valueAxis({ scale: false, min: -L.days_before, max: L.days_after, interval: narrow ? 350 : 100, splitLine: { show: false },
        axisLine: { lineStyle: { color: M.css("--axis") } }, axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: function (v) { return dayLabel(v) + " d"; } } });
      opt.yAxis = Object.assign(M.valueAxis({}), { type: "log", logBase: 10, min: yMin, max: yMax, minorSplitLine: { show: false },
        axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: function (v) { return "×" + (v < 1 ? M.num(v, 1) : M.num(v, 0)); } } });
      opt.dataZoom = M.zoom([0], true);
      opt.tooltip.formatter = function (params) {
        return M.tooltipRows("day " + dayLabel(params[0].value[0]) + " from halving", params.filter(function (p) { return p.value[1] !== null; }).map(function (p) {
          return { name: p.seriesName, color: p.color, value: times(p.value[1]) };
        }));
      };
      opt.series = eras.map(function (e, i) {
        var now = e === run;
        var s = { name: e.label + " halving", type: "line", data: e.points, showSymbol: false, connectNulls: true, z: now ? 5 : 2,
          lineStyle: { width: now ? 3 : 1.5, color: colors[i], opacity: now ? 1 : 0.8 }, itemStyle: { color: colors[i] },
          endLabel: { show: true, formatter: now ? "now " + times(L.now.multiple) : e.label, color: M.css("--ink"), fontSize: 12, fontWeight: now ? 700 : 500, distance: 6 },
          labelLayout: { moveOverlap: "shiftY" } };
        if (i === 0) {
          s.markLine = { silent: true, symbol: "none", data: [
            { xAxis: 0, lineStyle: { color: M.css("--muted"), type: "dotted", width: 1 }, label: { show: true, position: "end", color: M.css("--muted"), fontSize: 11, formatter: "halving" } },
            { yAxis: 1, lineStyle: { color: M.css("--ink-2"), type: "dashed", width: 1 }, label: { show: true, position: "insideEndTop", color: M.css("--ink-2"), fontSize: 11, formatter: "×1 = cycle low" } }] };
          if (lows) {
            s.markArea = { silent: true, data: [[{ xAxis: -lows[1], itemStyle: { color: M.alpha(M.css("--good"), 0.14) },
              label: { show: true, position: "insideTop", color: M.css("--ink-2"), fontSize: 11, formatter: "past lows" } }, { xAxis: -lows[0] }]] };
          }
        }
        return s;
      });
      chart.setOption(opt);
    };
    return card;
  }

  /* How much new capital a price needs: target market cap / assumed MVRV minus realised cap today (crypto.py capital_needed). */
  function tn(v, dec) { return v === null || v === undefined ? "–" : M.num(v / 1e12, dec === undefined ? (Math.abs(v) < 1e13 ? 2 : 1) : dec) + " tn USD"; }
  function capitalCard(d) {
    var C = d.capital;
    if (!C || !C.curves || !C.curves.length) { return null; }
    var run = C.runs.length ? C.runs[C.runs.length - 1] : null;
    var last = C.multiples[C.multiples.length - 1], cost = C.multiples[0];
    var lastLabel = last.key === "cost" ? null : last.label.replace(/^valued like the /, "").replace(/ \(.*$/, "");
    var forecasts = C.targets.filter(function (t) { return t.kind === "forecast"; }).sort(function (a, b) { return a.price - b.price; });
    var lo = forecasts[0], hi = forecasts[forecasts.length - 1];
    function needAt(t, key) { return t.needs[key]; }
    function runs(t, key) { return t.vs_last_run ? t.vs_last_run[key] : null; }
    function times(x) { return x === null || x === undefined ? "–" : x <= 0 ? "none needed" : "×" + M.num(x, x < 10 ? 1 : 0); }
    function who(t) { return t.kind === "data" ? "the old high (" + monthYear(t.published) + ")" : t.who + ", " + t.by; }
    var title = lo && hi && lastLabel
      ? "Valued like the " + lastLabel + ", " + kUsd(lo.price) + " USD needs " + tn(Math.max(0, needAt(lo, last.key))) + " of new money; " + kUsd(hi.price) + " needs " + tn(needAt(hi, last.key)) +
        (run && runs(hi, last.key) > 0 ? ", " + M.num(runs(hi, last.key), 0) + " times the whole last bull run" : "")
      : "How much new capital each Bitcoin price would need";
    var peakSeq = C.cycles.filter(function (c) { return c.mvrv_high !== null; }).map(function (c) { return M.num(c.mvrv_high, 1); });
    var node = h("div", { class: "chart tall", role: "img", "aria-label": "New capital needed against the Bitcoin price, one line per assumed valuation multiple" });
    function color(m) {
      if (m.key === "cost") { return M.css("--ink-2"); }
      var label = m.key.replace("peak_", "");
      return m === last ? cycleColor("now") : cycleColor(label);
    }
    var legend = h("div", { class: "legend" }, C.multiples.map(function (m) {
      return h("span", {}, [h("i", { class: "key-line", style: "background:" + color(m) }), m.key === "cost" ? "valued at what holders paid (MVRV 1)" : m.label]);
    }));
    var rows = C.targets.slice().sort(function (a, b) { return a.price - b.price; }).map(function (t) {
      return [usd(t.price), who(t), t.published && t.kind === "forecast" ? M.date(t.published) : "–", tn(t.market_cap),
        tn(needAt(t, last.key)), times(runs(t, last.key)), tn(needAt(t, cost.key)), times(runs(t, cost.key))];
    });
    var allRows = C.targets.slice().sort(function (a, b) { return a.price - b.price; }).map(function (t) {
      return [usd(t.price), who(t)].concat(C.multiples.map(function (m) { return tn(needAt(t, m.key)); }));
    });
    var cycleRows = C.cycles.map(function (c) {
      var r = C.runs.filter(function (x) { return x.to_date === c.high_date; })[0];
      return [c.label, M.date(c.high_date), c.mvrv_high === null ? "–" : M.num(c.mvrv_high, 2), c.low_date ? M.date(c.low_date) : "–",
        c.mvrv_low === null ? "–" : M.num(c.mvrv_low, 2), r ? tn(r.gain) : "–", r ? "×" + M.num(r.multiple, 1) : "–"];
    });
    var links = forecasts.filter(function (t) { return t.url; }).map(function (t) {
      return h("li", {}, [t.who + ", " + usd(t.price) + " by " + t.by + " (published " + M.date(t.published) + "): ", h("a", { href: t.url, rel: "noopener", target: "_blank", text: "source" })]);
    });
    var card = h("section", { class: "card", id: "capital", "data-source": "Coin Metrics Community (realised cap, MVRV, supply); forecasts as linked; own calculation", "data-asof": C.as_of }, [
      h("div", { class: "card-head" }, [h("h2", { text: title }), h("span", { class: "sub", text: "New money needed (trillion USD) by BTC price (log scale), one line per valuation; own calculation, not a forecast" })]),
      C.stale ? banner("On-chain data stop on " + M.date(C.as_of) + ", more than a week before the price: the starting point is old.") : null,
      M.statTiles([
        { name: "Money in Bitcoin at cost (realised cap)", value: tn(C.realised_cap), detail: "on " + M.date(C.as_of) + "; market cap " + tn(C.market_cap) },
        { name: "Valuation now (MVRV)", value: M.num(C.mvrv, 2), detail: C.mvrv < 1 ? "below what holders paid" : "above what holders paid" },
        run ? { name: "The last bull run added", value: tn(run.gain), detail: "realised cap " + monthYear(run.from_date) + " – " + monthYear(run.to_date) } : null,
        { name: "Valuation at each cycle peak", value: peakSeq.join(" → "), detail: "MVRV at the " + C.cycles.filter(function (c) { return c.mvrv_high !== null; }).map(function (c) { return c.high_date.slice(0, 4); }).join(", ") + " highs" }
      ].filter(Boolean)),
      legend, node,
      h("p", { class: "note", text: "What it tells us: how much money would have to come into Bitcoin for a price to be reached. A price is a market cap (price × " + M.num(C.supply_at / 1e6, 1) + " million coins by " + monthYear(C.supply_date) + "). " +
        "Realised cap, every coin valued at the price it last moved, is the closest on-chain measure of the money holders have put in: " + tn(C.realised_cap) + " today. " +
        "At a cycle peak the market is worth a multiple of that (MVRV); the multiple has fallen every cycle (" + peakSeq.join(", ") + "). " +
        "So a price needs new capital of market cap ÷ multiple − realised cap today. Each line takes one multiple: the higher the euphoria at the top, the less money a price needs. " +
        "Valued like the last peak (MVRV " + M.num(last.mvrv, 1) + "), the price can reach " + kUsd(C.curves[C.curves.length - 1].break_even) + " USD with no new money at all; " +
        "for any price to hold at what holders paid (MVRV 1, where past bottoms sat), the whole market cap has to be paid in. " +
        (run ? "For scale: from the " + monthYear(run.from_date) + " low to the " + monthYear(run.to_date) + " high, realised cap grew by " + tn(run.gain) + ". " : "") }),
      M.dataTable([{ label: "Price" }, { label: "Whose number", left: true }, { label: "Published" }, { label: "Market cap" },
        { label: "New money, valued like the last peak" }, { label: "× last bull run" }, { label: "New money, valued at cost" }, { label: "× last bull run" }], rows),
      h("p", { class: "note", text: "Method and limits: realised cap is an upper bound of new money. It rises whenever a coin moves at a higher price than before, also between two existing holders, so part of its growth is coins changing hands, not money arriving; coins lost for good stay in it at their old price. " +
        "The multiple at the target is an assumption; the lines show how much the answer depends on it. Supply follows the issuance schedule to the middle of the thesis peak window. " +
        "Forecast prices are reference points published by others, dated; they are not this page's view and they get revised (Standard Chartered halved its targets on 4 Dec 2026). Highs and lows are found after the fact. Not part of the checklist and not a signal." }),
      h("details", { class: "more" }, [h("summary", { text: "Every price against every multiple (" + allRows.length + " rows)" }),
        M.dataTable([{ label: "Price" }, { label: "Whose number", left: true }].concat(C.multiples.map(function (m) { return { label: m.key === "cost" ? "MVRV 1" : "MVRV " + M.num(m.mvrv, 1) + " (" + m.label.replace(/^valued like the /, "").replace(/ \(.*$/, "") + ")" }; })), allRows)]),
      h("details", { class: "more" }, [h("summary", { text: "Valuation and realised cap in past cycles (" + cycleRows.length + " rows)" }),
        M.dataTable([{ label: "Cycle", left: true }, { label: "High" }, { label: "MVRV at high" }, { label: "Low" }, { label: "MVRV at low" }, { label: "Realised cap added, previous low → high" }, { label: "Realised cap ×" }], cycleRows)]),
      links.length ? h("details", { class: "more" }, [h("summary", { text: "Sources of the forecast prices" }), h("ul", {}, links)]) : null
    ].filter(Boolean));
    card.afterMount = function () {
      var chart = M.makeChart(node);
      var opt = M.chartBase();
      var narrow = node.clientWidth < 640;
      opt.grid = { left: 56, right: narrow ? 16 : 190, top: 18, bottom: 50 };
      opt.xAxis = Object.assign(M.valueAxis({}), { type: "log", logBase: 10, min: C.price_range[0], max: C.price_range[1], minorSplitLine: { show: false },
        splitLine: { show: false }, axisLine: { show: true, lineStyle: { color: M.css("--axis") } }, axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: function (v) { return kUsd(v); } } });
      opt.yAxis = M.valueAxis({ scale: false, min: 0, axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: function (v) { return v + " tn"; } } });
      opt.tooltip.trigger = "axis";
      opt.tooltip.formatter = function (params) {
        return M.tooltipRows("BTC at " + usd(params[0].value[0]), params.filter(function (p) { return p.value[1] !== null; }).map(function (p) {
          return { name: p.seriesName, color: p.color, value: M.num(p.value[1], 2) + " tn USD" };
        }));
      };
      var marks = C.targets.map(function (t, i) {
        return { xAxis: t.price, lineStyle: { color: M.css(t.kind === "data" ? "--ink-2" : "--muted"), type: t.kind === "data" ? "dashed" : "dotted", width: 1 },
          label: { show: true, position: "insideEndTop", color: M.css("--ink-2"), backgroundColor: M.css("--page"), padding: [1, 3], fontSize: 11, formatter: narrow ? kUsd(t.price) : (t.kind === "data" ? "old high " : t.who.replace(" (base case)", "") + " " + (t.by || "").replace("end ", "") + " ") + kUsd(t.price) } };
      });
      opt.series = C.multiples.map(function (m, i) {
        var curve = C.curves[i], main = m === last || m.key === "cost";
        var pts = curve.points.filter(function (p) { return p[1] >= 0; }).map(function (p) { return [p[0], p[1] / 1e12]; });
        if (curve.break_even > C.price_range[0]) { pts.unshift([curve.break_even, 0]); }
        var s = { name: m.key === "cost" ? "MVRV 1 (at cost)" : "MVRV " + M.num(m.mvrv, 1) + " (" + m.key.replace("peak_", "") + " cycle peak)", type: "line", showSymbol: false, data: pts, z: main ? 5 : 3,
          lineStyle: { width: main ? 2.6 : 1.4, color: color(m), opacity: main ? 1 : 0.8, type: m.key === "cost" ? "solid" : "solid" }, itemStyle: { color: color(m) },
          endLabel: narrow ? { show: false } : { show: true, color: M.css("--ink"), fontSize: 11, fontWeight: main ? 700 : 500, distance: 6,
            formatter: function (p) { return (m.key === "cost" ? "at cost" : "like " + m.label.replace(/^valued like the /, "").replace(/ \(.*$/, "")) + ": " + M.num(p.value[1], 1) + " tn"; } },
          labelLayout: { moveOverlap: "shiftY" } };
        if (i === 0) {
          s.markLine = { silent: true, symbol: "none", data: marks.concat(run ? [{ yAxis: run.gain / 1e12, lineStyle: { color: M.css("--good"), type: "dashed", width: 1 },
            label: { show: true, position: "insideStartTop", color: M.css("--ink-2"), fontSize: 11, formatter: "last bull run added " + M.num(run.gain / 1e12, 2) + " tn" } }] : []) };
        }
        return s;
      });
      chart.setOption(opt);
    };
    return card;
  }

  function ethSection(d) {
    var cards = ethCards(d);
    if (!cards.length) { return null; }
    var L = d.latest, S = d.series, eb = line(S, "eth_btc");
    var year = eb.filter(function (p) { return p[0] <= M.yearsBefore(eb[eb.length - 1][0], 1); }).pop();
    var lead = "Ethereum is at " + usd(L.eth_price) + (L.eth_price !== null && d.series.eth_ma_200w ? ", " + (L.eth_price < M.lastValue(S.eth_ma_200w) ? "below" : "above") + " its 200-week average" : "") +
      (year && year[1] ? ", and " + (L.eth_btc < year[1] ? "has lost " : "has gained ") + down(L.eth_btc / year[1] - 1) + " against Bitcoin in a year" : "") + ".";
    return fold("Ethereum", lead, cards);
  }

  function ethCards(d) {
    var S = d.series;
    if (!S.eth_price || !M.points(S.dates, S.eth_price).length) { return []; }
    var L = d.latest;
    return [
      compactAxis(M.timeChartCard({
        title: "Ethereum " + (L.eth_price !== null && S.eth_ma_200w && L.eth_price < M.lastValue(S.eth_ma_200w) ? "is below" : "and") + " its 200-week average", sub: "USD, latest " + usd(L.eth_price), log: true, unit: "USD", dec: 0, tall: false,
        series: [{ name: "ETH price", data: line(S, "eth_price"), color: M.css("--series-4") }, { name: "200-week average", data: line(S, "eth_ma_200w"), color: M.css("--series-2") }],
        note: "What it tells us: the same long-run floor as for Bitcoin. Coinbase, daily UTC closes since 2016; weekly points."
      })),
      M.timeChartCard({
        title: "Ethereum priced in Bitcoin", sub: "ETH / BTC, latest " + M.num(L.eth_btc, 4), log: false, dec: 4, tall: false,
        series: [{ name: "ETH / BTC", data: line(S, "eth_btc"), color: M.css("--series-4") }],
        note: "What it tells us: whether Ethereum leads or lags Bitcoin. The ETH price in BTC rises when Ethereum does better."
      })
    ];
  }

  /* ---------- the cycle thesis (page_data.crypto.thesis, computed in crypto.py) ---------- */

  function down(value, dec) { return value === null || value === undefined ? "–" : M.num(Math.abs(value) * 100, dec === undefined ? 0 : dec) + "%"; }
  function money(value) { return value === null || value === undefined ? "–" : M.num(value, 0) + " USD"; }
  function monthYear(iso) { return iso ? M.date(iso).replace(/^\d+ /, "") : "–"; }
  var STATUS = {
    waiting: { cls: "na", text: "not testable yet" },
    open: { cls: "warn", text: "being tested now" },
    reached: { cls: "pos", text: "in the zone" },
    held: { cls: "pos", text: "passed" },
    broken: { cls: "neg", text: "broken" }
  };
  var VERDICT = {
    intact: { cls: "na", text: "Not falsified yet" },
    confirmed: { cls: "pos", text: "Thesis confirmed for this cycle" },
    broken: { cls: "neg", text: "Thesis broken" }
  };
  function badge(map, key) { var s = map[key] || { cls: "na", text: key }; return h("span", { class: "badge " + s.cls, text: s.text }); }

  /* One sentence on where the cycle stands, by phase. */
  function phaseSentence(T) {
    var B = T.bottom, N = T.next_peak;
    switch (T.phase) {
      case "bear_early": return "Bitcoin is in month " + M.num(T.months_since_peak, 0) + " of its bear market. The thesis does not expect the bottom before " + M.date(B.window[0]) + ", " + B.days_to_window + " days from now.";
      case "bottom_window": return "Bitcoin is in month " + M.num(T.months_since_peak, 0) + " of its bear market, inside the window in which the thesis expects the cycle bottom (" + monthYear(B.window[0]) + " to " + monthYear(B.window[1]) + ").";
      case "recovery": return "The bottom window has closed with the thesis intact. The next step in the cycle is the halving, expected around " + monthYear(N.halving_estimate) + ".";
      case "after_halving": return "The halving has passed. The thesis expects the next all-time high between " + monthYear(N.window[0]) + " and " + monthYear(N.window[1]) + ".";
      case "peak_window": return "Bitcoin is inside the window in which the thesis expects the next all-time high (until " + M.date(N.window[1]) + ").";
      case "broken": return "At least one condition that the thesis named in advance has failed, so the cycle can no longer be taken for granted.";
      default: return "The windows the thesis named have passed.";
    }
  }

  function bottomTimeText(T) {
    var B = T.bottom;
    if (B.time_status === "waiting") { return "The window opens on " + M.date(B.window[0]) + ", in " + B.days_to_window + " days."; }
    if (B.time_status === "open") { return "The window is open: " + B.days_left + " days left, until " + M.date(B.window[1]) + ". The lowest close so far was " + money(T.low_so_far.price) + " on " + M.date(T.low_so_far.date) + "."; }
    if (B.time_status === "held") { return "The lowest close after the peak (" + M.date(T.low_so_far.date) + ") fell inside the window."; }
    return "The lowest close after the peak (" + M.date(T.low_so_far.date) + ") lies outside the window, or a new high came before it.";
  }
  function bottomDepthText(T) {
    var B = T.bottom;
    if (B.depth_status === "broken") { return "The fall went beyond " + down(B.fall[1]) + " (lowest close " + money(T.low_so_far.price) + "), or the band was never reached in time."; }
    if (B.depth_status === "reached" || B.depth_status === "held") { return "The deepest fall so far, " + down(T.low_so_far.fall) + ", is inside the band."; }
    return "Bitcoin is " + down(T.fall_now) + " below the peak today. To reach the band it has to fall another " + down(B.fall_needed) +
      " (to " + money(B.zone[1]) + "); a fall of more than " + down(B.fall_to_break) + " (below " + money(B.zone[0]) + ") would break it.";
  }
  function nextPeakText(T) {
    var N = T.next_peak;
    if (N.status === "held") { return "A new high came on " + M.date(N.new_high_date) + ", inside the window."; }
    if (N.status === "broken") { return N.new_high_date ? "A new high came on " + M.date(N.new_high_date) + ", outside the window." : "The window closed without a close above " + money(N.must_beat) + "."; }
    return "Not testable until " + M.date(N.window[0]) + " (" + M.num(N.days_to_window, 0) + " days). From today's price Bitcoin would have to rise " +
      down(N.rise_needed) + " to beat the old high. A new high before the window would also break the thesis, because the bear market would not have played out.";
  }

  /* Meter for the depth condition: 0% to 100% fall, the band shaded, the fall so far filled. */
  function depthMeter(T) {
    var B = T.bottom, now = Math.abs(T.fall_now) * 100, deepest = Math.abs(T.low_so_far.fall) * 100;
    var lo = Math.abs(B.fall[0]) * 100, hi = Math.abs(B.fall[1]) * 100;
    return h("div", { class: "meter", role: "img", "aria-label": "Fall from the peak: " + M.num(now, 0) + "% now, band " + M.num(lo, 0) + " to " + M.num(hi, 0) + "%" }, [
      h("div", { class: "band", style: "left:" + lo + "%;width:" + (hi - lo) + "%" }),
      h("div", { class: "fill", style: "width:" + now + "%" }),
      h("span", { class: "tick", style: "left:" + now + "%;font-weight:600;color:var(--ink)", text: "now −" + M.num(now, 0) + "%" }),
      deepest - now > 4 ? h("span", { class: "tick", style: "left:" + deepest + "%", text: "low −" + M.num(deepest, 0) + "%" }) : null,
      h("span", { class: "tick", style: "left:" + ((lo + hi) / 2) + "%", text: "thesis band" }),
      h("span", { class: "tick", style: "left:100%;transform:translateX(-100%)", text: "−100%" })
    ]);
  }

  /* Cycle clock: from the last halving to the end of the next peak window. */
  function timeline(T, halvings) {
    var start = new Date(halvings[halvings.length - 1] || T.peak.date).getTime();
    var end = new Date(T.next_peak.window[1]).getTime() + 1000 * 86400 * 60;
    function x(iso) { return Math.max(0, Math.min(100, (new Date(iso).getTime() - start) / (end - start) * 100)); }
    function span(cls, a, b) { return h("div", { class: "span " + cls, style: "left:" + x(a) + "%;width:" + (x(b) - x(a)) + "%" }); }
    function mark(iso, cls) { return h("div", { class: "mark" + (cls ? " " + cls : ""), style: "left:" + x(iso) + "%" }); }
    function lbl(iso, text, where, cls) {
      var at = x(iso), shift = at < 10 ? "transform:none;text-align:left" : at > 90 ? "transform:translateX(-100%);text-align:right" : "";
      return h("div", { class: "lbl " + where + (cls ? " " + cls : ""), style: "left:" + at + "%;" + shift }, text.split("\n").reduce(function (acc, line, i) { if (i) { acc.push(h("br")); } acc.push(line); return acc; }, [])); }
    var B = T.bottom, N = T.next_peak, last = halvings[halvings.length - 1];
    var midBottom = new Date((new Date(B.window[0]).getTime() + new Date(B.window[1]).getTime()) / 2).toISOString().slice(0, 10);
    var midPeak = new Date((new Date(N.window[0]).getTime() + new Date(N.window[1]).getTime()) / 2).toISOString().slice(0, 10);
    return h("div", { class: "timeline", role: "img", "aria-label": "Cycle timeline: halving, peak, bottom window, today, next halving, next peak window" }, [
      h("div", { class: "axis" }),
      span("bottom", B.window[0], B.window[1]), span("peak", N.window[0], N.window[1]),
      last ? mark(last) : null, mark(T.peak.date), mark(N.halving_estimate), mark(T.as_of, "today"),
      last ? lbl(last, "halving\n" + monthYear(last), "up") : null,
      lbl(T.peak.date, "peak\n" + monthYear(T.peak.date), "down"),
      lbl(midBottom, "bottom window" + (T.set_on ? " (set " + monthYear(T.set_on) + ")" : "") + "\n" + monthYear(B.window[0]) + " – " + monthYear(B.window[1]), "up"),
      lbl(T.as_of, "today", "down", "today"),
      lbl(N.halving_estimate, "next halving\n~" + monthYear(N.halving_estimate), "down"),
      lbl(midPeak, "next peak window\n" + monthYear(N.window[0]) + " – " + monthYear(N.window[1]), "up")
    ]);
  }

  function caveats(T, d) {
    var H = T.history.filter(function (c) { return c.complete; });
    var falls = H.map(function (c) { return down(c.fall); });
    var deeper = H.filter(function (c) { return c.fall_inside === false && Math.abs(c.fall) > Math.abs(T.bottom.fall[1]); }).length;
    var offTime = H.filter(function (c) { return c.low_timing.inside === false; });
    var P = d.projection, items = [];
    items.push("Small sample: the thesis rests on " + H.length + " completed halving cycles (" + (H.length + 1) + " counting the one before 2012). That is a pattern, not a law; a pattern this short can end without warning.");
    if (P) {
      items.push("Shrinking returns: each rise from a bottom to the next high was smaller than the one before (" +
        P.cycles.map(function (c) { return "×" + M.num(c.rise_to_next, 0); }).join(", ") + ")." +
        (P.next_peak && P.next_peak.by_decay.fixed_step ? " If each rise shrinks by about the same step, the next high lands at " + M.num(P.next_peak.by_decay.fixed_step[0], 0) + " to " + money(P.next_peak.by_decay.fixed_step[1]) +
          (P.next_peak.by_decay.fixed_step[1] < P.next_peak.old_high ? ", below the old high, and condition 3 fails even if the timing holds." : ".") : "") +
        (P.next_peak && P.next_peak.by_decay.fixed_share ? " If each rise shrinks by about the same share instead, the next high lands at " + M.num(P.next_peak.by_decay.fixed_share[0], 0) + " to " +
          money(P.next_peak.by_decay.fixed_share[1]) + "; the next-high chart below shows both." : ""));
    }
    if (falls.length) {
      items.push("The depth band is a forecast, not the historical range: past bear markets fell " + falls.join(", ") + (deeper ? "; " + deeper + " of " + H.length + " went deeper than " + down(T.bottom.fall[1]) : "") +
        ". The band assumes the falls keep shrinking.");
    }
    offTime.forEach(function (c) {
      items.push("Timing is tight: the " + c.label + " cycle's bottom came " + Math.abs(c.low_timing.days_off) + " day" + (Math.abs(c.low_timing.days_off) === 1 ? "" : "s") + (c.low_timing.days_off < 0 ? " before" : " after") + " a window drawn the same way.");
    });
    items.push("A changed market: since January 2024 US spot ETFs hold Bitcoin for funds and pensions. Steadier institutional demand could stretch or flatten the cycle; nobody knows yet.");
    return h("div", { class: "caveats" }, [h("h3", { text: "Why the thesis could still fail" }), h("ul", {}, items.map(function (t) { return h("li", { text: t }); }))]);
  }

  function thesisCard(d) {
    var T = d.thesis;
    if (!T) { return null; }
    var B = T.bottom, N = T.next_peak;
    function cond(title, status, rule, now, extra) {
      return h("div", { class: "cond" }, [
        h("div", { class: "cond-head" }, [h("b", { text: title }), badge(STATUS, status)]),
        h("p", { text: rule }), h("p", { class: "now", text: now }), extra || null
      ]);
    }
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h1", { text: "Bitcoin's four-year cycle: where we are" }), h("span", { class: "sub", text: "As of " + M.date(T.as_of) })]),
      h("p", { class: "statement", text: "Working thesis of this page: Bitcoin moves in cycles of about four years, timed around the halving (the cut in new supply every 210,000 blocks). " +
        "The halving and the cycle have coincided so far; that does not prove the halving causes it. Every cycle so far has followed the same path: a peak 12 to 18 months after the halving, a deep bear market, a bottom about a year later, then a new high after the next halving. " +
        "We follow the cycle until the data breaks it, and we say in advance what would count as a break." }),
      h("div", { class: "verdict" }, [badge(VERDICT, T.verdict), h("span", { class: "verdict-text", text: phaseSentence(T) })]),
      timeline(T, d.halvings),
      h("h2", { text: "What would break the thesis" }),
      h("div", { class: "conds" }, [
        cond("1. The bottom comes on time", B.time_status,
          "Broken if the lowest close after the " + M.date(T.peak.date) + " peak (" + money(T.peak.price) + ") falls outside " + B.months[0] + " to " + B.months[1] + " months after it: " + M.date(B.window[0]) + " to " + M.date(B.window[1]) + ".",
          bottomTimeText(T)),
        cond("2. The bottom is as deep as expected", B.depth_status,
          "Broken if that low is not " + down(B.fall[0]) + " to " + down(B.fall[1]) + " below the peak, that is " + money(B.zone[0]) + " to " + money(B.zone[1]) + ".",
          bottomDepthText(T), depthMeter(T)),
        cond("3. A new all-time high comes on time", N.status,
          "Broken if Bitcoin does not close above " + money(N.must_beat) + " between " + N.months[0] + " and " + N.months[1] + " months after the next halving (expected around " + monthYear(N.halving_estimate) + "): " +
          M.date(N.window[0]) + " to " + M.date(N.window[1]) + ".",
          nextPeakText(T))
      ]),
      h("p", { class: "note", text: "In any other case the thesis stands. The windows and the band are the page author's working assumptions (written down on 7 Dec 2026), read off past cycles; daily closes, so intraday highs and lows differ by a few percent. " +
        "The halving date is an estimate until it happens. Description, not a signal: nothing here feeds the system's regime, ranking or setups." }),
      hypothesisLog(d),
      caveats(T, d)
    ]);
  }

  /* Every hypothesis about this bottom stays on the page with its result; a new one never resets an old one. */
  function hypothesisLog(d) {
    var T = d.thesis, rows = [];
    var row = d.checklist && d.checklist.bottom.rows.filter(function (r) { return r.key === "days_since_ath"; })[0];
    if (row) {
      rows.push(["btc-bottom-tracker checklist (written before this cycle's peak)", "bottom " + row.rule + " days after the high",
        row.window_end ? { text: "failed " + M.date(row.window_end), cls: "no" } : { text: "open", cls: "" }]);
    }
    rows.push([T.set_on ? "This thesis, written " + M.date(T.set_on) : "This thesis", "bottom " + T.bottom.months[0] + "–" + T.bottom.months[1] + " months after the peak, " + down(T.bottom.fall[0]) + "–" + down(T.bottom.fall[1]) + " down; then a new high", { text: VERDICT[T.verdict] ? VERDICT[T.verdict].text.toLowerCase() : T.verdict, cls: T.verdict === "broken" ? "no" : "" }]);
    return h("div", {}, [
      h("h3", { text: "Record of the hypotheses about this bottom" }),
      M.dataTable([{ label: "Hypothesis", left: true }, { label: "What it said", left: true }, { label: "Result", left: true }], rows),
      h("p", { class: "note", text: "The thesis was written down after the earlier rule had failed, while its own bottom window was already open. It counts only from that day on, and its result will stand beside the earlier one, not replace it." })
    ]);
  }

  function historyCard(d) {
    var T = d.thesis;
    if (!T) { return null; }
    function mark(check) { return check === null || check === undefined ? null : { text: check ? "✓ yes" : "✕ no", cls: check ? "yes" : "no" }; }
    function timing(c) {
      if (c.low_timing.inside === null) { return null; }
      return c.low_timing.inside ? { text: "✓ yes", cls: "yes" } : { text: "✕ " + Math.abs(c.low_timing.days_off) + " d " + (c.low_timing.days_off < 0 ? "early" : "late"), cls: "no" };
    }
    var rows = T.history.map(function (c) {
      return [c.label + (c.complete ? "" : " (running)"), M.num(c.months_halving_to_high, 1) + " mo", mark(c.high_timing.inside),
        c.months_high_to_low === null ? "not yet" : M.num(c.months_high_to_low, 1) + " mo", timing(c),
        c.fall === null ? "−" + M.num(Math.abs(T.low_so_far.fall) * 100, 0) + "% so far" : down(c.fall), mark(c.fall_inside)];
    });
    var H = T.history.filter(function (c) { return c.complete; });
    var peaksOk = T.history.filter(function (c) { return c.high_timing.inside; }).length;
    var lowsOk = H.filter(function (c) { return c.low_timing.inside; }).length;
    var fallsOk = H.filter(function (c) { return c.fall_inside; }).length;
    var title = "Past cycles: the timing repeated, the depth did not";
    if (fallsOk === H.length && lowsOk === H.length) { title = "Past cycles: timing and depth both repeated"; }
    else if (lowsOk < H.length && fallsOk < H.length) { title = "Past cycles: the peaks were on time, the bottoms only roughly"; }
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: title }), h("span", { class: "sub", text: "each halving cycle checked against this page's windows, with hindsight" })]),
      M.dataTable([{ label: "Cycle", left: true }, { label: "Halving → peak" }, { label: "In 12–18 mo?", left: true }, { label: "Peak → bottom" },
        { label: "In window?", left: true }, { label: "Fall" }, { label: "In " + down(T.bottom.fall[0]) + "–" + down(T.bottom.fall[1]) + "?", left: true }], rows),
      h("p", { class: "note", text: "What it tells us: " + peaksOk + " of " + T.history.length + " cycle peaks came 12 to 18 months after their halving, this one included (" +
        M.num(T.history[T.history.length - 1].months_halving_to_high, 1) + " months), and " + lowsOk + " of " + H.length + " bottoms came 12 to 18 months after the peak. " +
        "Only " + fallsOk + " of " + H.length + " bottoms fell inside today's depth band: earlier ones were deeper, which is why the band leans on the trend of shrinking falls. " +
        "Highs and lows are found after the fact and were not known at the time." })
    ]);
  }

  /* The current bear market laid over the last three, aligned on each cycle's peak. */
  function pathsCard(d) {
    var T = d.thesis;
    if (!T || !T.paths || !T.paths.length) { return null; }
    var lines = T.paths, B = T.bottom;
    var lo = B.months[0] * 30.4375, hi = B.months[1] * 30.4375;
    var same = T.same_age || [];
    var deeper = same.filter(function (s) { return s.fall < T.fall_now; }).length;
    var title = same.length && deeper === same.length ? "This bear market is shallower than the last " + same.length + " at the same age"
      : same.length && deeper === 0 ? "This bear market is deeper than the last " + same.length + " at the same age"
      : "This bear market next to the earlier ones";
    var node = h("div", { class: "chart tall", role: "img", "aria-label": "Fall from each cycle peak, by days after the peak" });
    var legend = h("div", { class: "legend" });
    var card = h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: title }), h("span", { class: "sub", text: "fall from each cycle's peak, by days after the peak; green box: where the thesis expects the bottom" })]),
      legend, node,
      h("p", { class: "note", text: "What it tells us: on day " + T.days_since_peak + " after its peak Bitcoin is " + down(T.fall_now) + " down" +
        (same.length ? "; the earlier cycles were " + same.map(function (s) { return down(s.fall) + " (" + s.label + ")"; }).join(", ") + " down at the same age" : "") +
        ". The box spans " + B.months[0] + " to " + B.months[1] + " months and " + down(B.fall[0]) + " to " + down(B.fall[1]) + ". " +
        "For the thesis to hold, the line for this cycle has to enter the box before it ends and must not drop below it. Peaks are found after the fact." })
    ]);
    card.afterMount = function () {
      var colors = lines.map(function (c) { return cycleColor(c.label); });
      function name(c) {
        if (c.label === "now") { return "this cycle (peak " + M.date(c.peak_date) + ")"; }
        var pts = c.points.filter(function (p) { return p[1] !== null; });
        var low = pts.reduce(function (m, p) { return p[1] < m[1] ? p : m; }, pts[0]);
        return c.label + " cycle: low " + M.num(low[1] * 100, 0).replace("-", "−") + "% after " + M.num(low[0] / 30.4375, 0) + " mo";
      }
      var keys = lines.map(function (c, i) { return h("span", {}, [h("i", { class: "key-line", style: "background:" + colors[i] }), name(c)]); });
      keys.push(h("span", {}, [h("i", { class: "key-box", style: "background:" + M.css("--good") }), "thesis bottom zone"]));
      legend.replaceChildren.apply(legend, keys);
      var chart = M.makeChart(node);
      var opt = M.chartBase();
      opt.grid = { left: 56, right: 30, top: 18, bottom: 50 };
      opt.xAxis = M.valueAxis({ scale: false, min: 0, max: d.thesis.paths.reduce(function (m, c) { return Math.max(m, c.points[c.points.length - 1][0]); }, 0),
        interval: 6 * 30.4375, splitLine: { show: false }, axisLine: { lineStyle: { color: M.css("--axis") } },
        axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: function (v) { return M.num(v / 30.4375, 0) + " mo"; } } });
      opt.yAxis = M.valueAxis({ scale: false, min: -100, max: 0, axisLabel: { color: M.css("--muted"), fontSize: 11, formatter: function (v) { return v + "%"; } } });
      opt.dataZoom = M.zoom([0], true);
      opt.tooltip.formatter = function (params) {
        return M.tooltipRows("day " + params[0].value[0] + " after the peak (" + M.num(params[0].value[0] / 30.4375, 1) + " months)", params.map(function (p) {
          return { name: p.seriesName, color: p.color, value: M.num(p.value[1], 0) + "%" };
        }));
      };
      opt.series = lines.map(function (c, i) {
        var now = c.label === "now";
        var one = { name: name(c), type: "line", showSymbol: false, data: c.points.map(function (p) { return [p[0], p[1] === null ? null : p[1] * 100]; }),
          lineStyle: { width: now ? 3 : 1.5, color: colors[i], opacity: now ? 1 : 0.75 }, itemStyle: { color: colors[i] }, z: now ? 5 : 2 };
        if (now) {
          var last = c.points[c.points.length - 1];
          one.markPoint = { symbol: "circle", symbolSize: 9, itemStyle: { color: colors[i], borderColor: M.css("--surface"), borderWidth: 2 },
            label: { show: true, position: "right", distance: 8, color: "#ffffff", backgroundColor: colors[i], padding: [4, 7], borderRadius: 2,
              fontSize: 12, fontWeight: 600, formatter: "Today" + (node.clientWidth < 640 ? " " : ": ") + M.num(last[1] * 100, 0).replace("-", "−") + "%" + (node.clientWidth < 640 ? "" : " after " + M.num(last[0] / 30.4375, 0) + " months") },
            data: [{ coord: [last[0], last[1] * 100] }] };
          one.markLine = { silent: true, symbol: "none", lineStyle: { color: M.css("--ink-2"), type: "dashed", width: 1 },
            label: { show: true, position: "end", formatter: "same age", color: M.css("--ink-2"), fontSize: 11 },
            data: [{ xAxis: last[0] }] };
          one.markArea = { silent: true, itemStyle: { color: M.alpha(M.css("--good"), 0.18), borderColor: M.css("--good"), borderWidth: 1 },
            label: { show: true, position: "insideTop", color: M.css("--good-ink"), fontSize: 11, formatter: "thesis bottom zone" },
            data: [[{ xAxis: lo, yAxis: B.fall[1] * 100 }, { xAxis: hi, yAxis: B.fall[0] * 100 }]] };
        } else {
          var pts = c.points.filter(function (p) { return p[1] !== null; });
          var low = pts.reduce(function (m, p) { return p[1] < m[1] ? p : m; }, pts[0]);
          one.markPoint = { symbol: "circle", symbolSize: 6, itemStyle: { color: colors[i] },
            label: { show: false },
            data: [{ coord: [low[0], low[1] * 100] }] };
        }
        return one;
      });
      chart.setOption(opt);
    };
    return card;
  }

  /* Does the cycle calendar add anything to a plain 200-day trend rule? (PROJECT_PLAN.md 7r) */
  var RULE = { buy_hold: "Hold Bitcoin throughout", cycle: "Cycle rule (calendar of the thesis)", trend_200d: "Trend rule (200-day average)" };
  function ruleTestCard(d) {
    var R = d.rule_test;
    if (!R || !R.periods || !R.periods.full) { return null; }
    var F = R.periods.full.rules, c = F.cycle, t = F.trend_200d;
    var title = R.cycle_adds ? "The cycle calendar beat a plain trend rule on past cycles"
      : "The cycle calendar did not beat a plain 200-day trend rule";
    function chance(x) { return x === null || x === undefined ? "–" : M.num(x * 100, 0) + "%"; }
    function table(period) {
      return M.dataTable([{ label: "Rule", left: true }, { label: "Yearly growth" }, { label: "Deepest fall" }, { label: "Swings (volatility)" },
        { label: "Time in Bitcoin" }, { label: "Trades" }, { label: "1 USD became" }].concat(period === R.periods.full ? [{ label: "Sharpe above zero, after trials" }] : []),
        ["buy_hold", "cycle", "trend_200d"].map(function (k) {
          var r = period.rules[k];
          var row = [RULE[k], { text: M.pct(r.cagr), cls: M.tone(r.cagr) }, M.pct(r.max_drawdown), M.pct(r.volatility, 0).replace("+", ""),
            M.pct(r.invested, 0).replace("+", ""), String(r.fills), M.num(r.multiple, r.multiple < 10 ? 2 : 0)];
          if (period === R.periods.full) { row.push(k === "buy_hold" ? "–" : chance(r.deflated_sharpe)); }
          return row;
        }));
    }
    var body = [
      h("div", { class: "card-head" }, [h("h2", { text: title }), h("span", { class: "sub", text: M.date(R.periods.full.from) + " to " + M.date(R.to) + ", after costs and the 19% tax, in USD" })]),
      h("p", { text: "The cycle rule stays out of Bitcoin from 15 to 30 months after each halving: the middles of the peak and bottom windows the thesis states. " +
        "The trend rule holds Bitcoin while the daily close is above its " + R.trend_days + "-day average. Over the full history the cycle rule grew " + M.pct(c.cagr) +
        " a year with a deepest fall of " + M.pct(c.max_drawdown) + "; the trend rule " + M.pct(t.cagr) + " with " + M.pct(t.max_drawdown) + "." +
        " Today the cycle rule is " + (R.position_now.cycle ? "in" : "out") + " and the trend rule is " + (R.position_now.trend_200d ? "in" : "out") + "." }),
      table(R.periods.full)
    ];
    if (R.periods.since_last_halving) {
      body.push(h("h3", { text: "Since the last halving (" + M.date(R.periods.since_last_halving.from) + ")" }));
      body.push(table(R.periods.since_last_halving));
    }
    body.push(h("p", { class: "note", text: "What it tells us: whether the halving calendar knows something a plain trend rule does not. " +
      "The cycle windows were read from these same cycles, so the cycle rule is fitted to the past by construction and its result flatters it; the 200 days were not chosen on this data. " +
      "If the cycle rule cannot clearly beat the trend rule even with that head start, the calendar adds nothing that momentum does not already capture. " +
      "Each switch pays " + M.pct(R.fee_per_fill, 1).replace("+", "") + " (exchange fee, half the spread, currency conversion); idle money earns nothing; a rule decides at a close and trades at the next. " +
      "The last column is the chance that the rule's Sharpe ratio is above zero after accounting for the " + (R.trials || "–") + " timing rules tried on this history (deflated Sharpe ratio). " +
      "That is a low bar for an asset that rose this much: it says the rule made money, not that it beat holding or the other rule. " +
      "A description of the past, not a signal: neither rule is part of the system." }));
    return h("section", { class: "card" }, body);
  }

  /* The story first: where the cycle stands against the thesis, in plain words; then the evidence. */
  function takeaway(d) {
    var l = d.latest || {}, T = d.thesis, H = d.health || {}, parts = [];
    if (T) {
      var B = T.bottom, same = T.same_age || [];
      parts.push("Bitcoin is " + down(T.fall_now) + " below its peak of " + M.date(T.peak.date) + ", at " + money(T.price) +
        (T.price_week_ago ? " (" + M.pct(T.price / T.price_week_ago - 1, 0) + " in a week)" : "") + ".");
      if (B.depth_status === "open" && B.time_status === "open") {
        parts.push("The cycle thesis expects the bottom " + down(B.fall[0]) + " to " + down(B.fall[1]) + " down, at " + money(B.zone[0]) + " to " + money(B.zone[1]) +
          ", by " + M.date(B.window[1]) + ": that needs a further fall of " + down(B.fall_needed) + " within " + B.days_left + " days, or the thesis fails.");
      } else if (B.depth_status === "reached") {
        parts.push("The fall has reached the band the thesis expects (" + down(B.fall[0]) + " to " + down(B.fall[1]) + ").");
      } else {
        parts.push(phaseSentence(T));
      }
      if (same.length) {
        var deeper = same.filter(function (s) { return s.fall < T.fall_now; }).length;
        if (deeper === same.length) {
          parts.push("This bear market is shallower than the last " + same.length + " were at the same age (" + down(Math.max.apply(null, same.map(function (s) { return s.fall; }))) +
            " to " + down(Math.min.apply(null, same.map(function (s) { return s.fall; }))) + " down).");
        } else if (deeper === 0) { parts.push("This bear market is already deeper than the last " + same.length + " were at the same age."); }
      }
    } else if (l.price) {
      parts.push("Bitcoin trades at " + money(l.price) + ", " + down(l.drawdown) + " below its all-time high of " + M.date(l.ath_date) + ".");
    }
    var r = l.realised_price && l.realised_price.value;
    if (l.ratio_200w && l.ratio_200w < 1 && r && l.price < r) {
      var BB = belowBoth(d);
      parts.push("The price is below its 200-week average and below the average holder's cost, where past bear markets bottomed" +
        (BB && BB.longest ? "; in " + BB.longest.from.slice(0, 4) + " it stayed below both for " + BB.longest.weeks + " weeks before turning up." : "."));
    } else if (l.ratio_200w && l.ratio_200w < 1) {
      parts.push("The price is below its 200-week average, where past bear markets bottomed.");
    }
    var winds = [];
    if (d.risk_off && d.risk_off.evaluable) { winds.push(d.risk_off.met + " of " + d.risk_off.evaluable + " macro conditions lean against risky assets"); }
    if (H.stablecoins && H.stablecoins.change !== null && H.stablecoins.change !== undefined && H.stablecoins.stale === false) {
      winds.push("stablecoin supply " + (H.stablecoins.change < 0 ? "shrank " : "grew ") + down(H.stablecoins.change, 1) + " in " + H.stablecoins.change_days + " days");
    }
    if (H.miners && H.miners.capitulation && H.miners.capitulation.active && H.miners.stale === false) {
      winds.push("the hash rate has been falling since " + M.date(H.miners.capitulation.since) + ", as miners switch machines off");
    }
    if (winds.length) { parts.push("Around it: " + M.listText(winds) + "."); }
    if (T) {
      parts.push(T.verdict === "broken" ? "One of the conditions the thesis named in advance has failed; see below which one."
        : "None of the three conditions that would falsify the thesis has failed so far.");
    }
    return M.takeaway(parts, l.date);
  }

  /* ---------- market health: leverage, liquidity, miners, volatility, stocks, PLN ---------- */

  function share(x) { return x === null || x === undefined ? "" : "higher than " + M.num(x * 100, 0) + "% of past weeks"; }
  function freshness(meta) {
    if (!meta || !meta.available) { return { status: "na", statusText: "no data" }; }
    if (meta.stale) { return { status: "na", statusText: "stale (" + M.num(meta.days_behind, 0) + " days)" }; }
    return null;
  }
  function healthTiles(d) {
    var H = d.health, T = H.thresholds || {}, tiles = [];
    var F = H.funding, f = freshness(F);
    var fItem = { name: "Leverage: funding of the BTC perpetual", value: F.value === null ? "–" : M.pct(F.value, 1) + " a year",
      detail: F.avg_days + "-day average, Kraken Futures" + (F.date ? " · " + M.date(F.date) : "") };
    if (f) { Object.assign(fItem, f); }
    else if (F.value !== null) {
      Object.assign(fItem, F.value < T.funding_cold_max ? { status: "pos", statusText: "shorts pay: crowd bets on a fall" }
        : F.value > T.funding_hot_min ? { status: "neg", statusText: "longs pay heavily: crowded" } : { status: "na", statusText: "little leverage" });
    }
    tiles.push(fItem);
    var Sc = H.stablecoins, sf = freshness(Sc);
    var sItem = { name: "Liquidity: stablecoin supply", value: Sc.value === null ? "–" : M.num(Sc.value / 1e9, 0) + " bn USD",
      detail: (Sc.change === null ? "" : M.pct(Sc.change, 1) + " in " + Sc.change_days + " days · ") + "DefiLlama" };
    if (sf) { Object.assign(sItem, sf); }
    else if (Sc.change !== null) { Object.assign(sItem, Sc.change < 0 ? { status: "neg", statusText: "shrinking: money leaving crypto" } : { status: "pos", statusText: "growing: dry powder" }); }
    tiles.push(sItem);
    var Mi = H.miners, mf = freshness(Mi);
    var cap = Mi.capitulation;
    var hItem = { name: "Miners: hash ribbon (30 / 60-day hash rate)", value: Mi.hash_ribbon.value === null ? "–" : M.num(Mi.hash_ribbon.value, 3),
      detail: cap && cap.active ? "falling since " + M.date(cap.since) : "rising or flat" };
    if (mf) { Object.assign(hItem, mf); }
    else if (cap) { Object.assign(hItem, cap.active ? { status: "neg", statusText: "miner capitulation" } : { status: "na", statusText: "no capitulation" }); }
    tiles.push(hItem);
    var pItem = { name: "Miners: Puell multiple (revenue vs its year)", value: Mi.puell.value === null ? "–" : M.num(Mi.puell.value, 2),
      detail: share(Mi.puell_share_below) };
    if (mf) { Object.assign(pItem, mf); } else { zoneTile(pItem, zone(Mi.puell.value, T.puell_bottom_max, T.puell_top_min, false)); }
    tiles.push(pItem);
    var V = H.vol;
    tiles.push({ name: "Swings: " + V.days + "-day volatility", value: V.value === null ? "–" : M.num(V.value * 100, 0) + "% a year", detail: share(V.share_below) });
    var C = H.corr_nasdaq;
    tiles.push({ name: "Link to stocks: correlation with the Nasdaq", value: C.value === null ? "–" : M.num(C.value, 2),
      detail: C.weeks + " weeks of weekly returns" + (C.share_below !== undefined && C.share_below !== null ? " · " + share(C.share_below) : "") });
    var P = H.pln;
    if (P && P.value) {
      tiles.push({ name: "BTC in złoty", value: M.num(P.value, 0) + " PLN", detail: M.pct(P.drawdown, 0) + " from the PLN high of " + M.date(P.ath_date) +
        " (" + M.pct(d.latest.drawdown, 0) + " in USD)" });
    }
    return tiles;
  }

  function healthCard(d) {
    var H = d.health;
    if (!H) { return null; }
    var P = H.pln, notes = [];
    notes.push(h("p", { class: "note", text: "What it tells us: what could deepen the fall or end it, beyond the price itself. Funding is what traders with leveraged long positions pay those who are short, per year: " +
      "high and positive means a crowded, leveraged market that can be flushed out; below zero the crowd is betting on a fall, which past bottoms saw. Stablecoins are dollars parked inside crypto: a growing supply is money ready to buy, a shrinking one is money leaving. " +
      "Hash ribbons compare the 30-day and 60-day average hash rate: below 1, miners are switching machines off and may sell coins to pay bills; the 2018 low came during such a phase and the 2022 low a week before one, but many phases, several in the last year alone, came without a low. " +
      "The Puell multiple is miners' daily revenue against its one-year average. These are common definitions, not tested here, and not part of the system." }));
    if (P && P.value && P.usdpln && P.usdpln_at_ath) {
      notes.push(h("p", { class: "note", text: "In złoty: the dollar was " + M.num(P.usdpln_at_ath, 2) + " PLN at the USD peak and is " + M.num(P.usdpln, 2) +
        " PLN now, so a Polish holder lost " + down(P.drawdown) + " rather than " + down(d.latest.drawdown) + ". Currency moves can soften or deepen a fall." }));
    }
    var errs = ["funding", "stablecoins", "miners"].filter(function (k) { return !H[k].available; });
    if (errs.length) { notes.push(banner("No data in this build for: " + errs.join(", ") + ".")); }
    var against = 0, counted = 0, T = H.thresholds || {};
    if (H.funding.value !== null && !H.funding.stale) { counted += 1; if (H.funding.value > T.funding_hot_min) { against += 1; } }
    if (H.stablecoins.change !== null && !H.stablecoins.stale) { counted += 1; if (H.stablecoins.change < 0) { against += 1; } }
    if (H.miners.capitulation && !H.miners.stale) { counted += 1; if (H.miners.capitulation.active) { against += 1; } }
    var title = counted ? (against === 0 ? "Inside crypto, leverage, liquidity and miners show no stress" : against + " of " + counted + " signs of stress inside crypto: " +
      [H.funding.value > T.funding_hot_min ? "crowded leverage" : null, H.stablecoins.change < 0 ? "stablecoins shrinking" : null,
        H.miners.capitulation && H.miners.capitulation.active ? "miners capitulating" : null].filter(Boolean).join(", ")) : "Inside crypto: leverage, liquidity and miners";
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: title }), h("span", { class: "sub", text: "As of " + M.date(d.as_of) })]),
      M.statTiles(healthTiles(d))
    ].concat(notes));
  }

  function healthCharts(d) {
    var S = d.series, H = d.health, T = (H && H.thresholds) || {}, out = [];
    if (!H) { return out; }
    var st = line(S, "stablecoins");
    if (st.length && H.stablecoins.available) {
      out.push(M.timeChartCard({
        title: H.stablecoins.change !== null ? "Stablecoin supply " + (H.stablecoins.change < 0 ? "shrank " : "grew ") + down(H.stablecoins.change, 1) + " in " + H.stablecoins.change_days + " days" : "Stablecoin supply",
        source: "DefiLlama", sub: "all stablecoins, bn USD, weekly points", dec: 0, unit: "bn USD", tall: false, range: "5",
        series: [{ name: "Stablecoin supply", data: st.map(function (p) { return [p[0], p[1] === null ? null : p[1] / 1e9]; }), color: M.seriesColor(2) }],
        note: "What it tells us: how many dollars sit inside crypto ready to buy. In the last bear market the supply shrank from April 2022 to October 2023 and turned up almost a year after Bitcoin's low (November 2022), so it confirms a recovery rather than calls the bottom. " +
          "Supply grows with use outside trading too, so the trend matters more than the level."
      }));
    }
    var fu = line(S, "funding", 100);
    if (fu.length && H.funding.available) {
      out.push(M.timeChartCard({
        title: H.funding.value === null ? "Funding of the Bitcoin perpetual" : H.funding.value < T.funding_cold_max ? "Shorts are paying longs: traders bet on a further fall"
          : H.funding.value > T.funding_hot_min ? "Longs pay heavily: the market is crowded with leverage" : "Little leverage left in the market: funding near zero",
        source: "Kraken Futures", sub: "% a year, " + H.funding.avg_days + "-day average, weekly points; the history starts " + M.date(H.funding.first_obs), dec: 1, unit: "%", tall: false,
        series: [{ name: "Funding", data: fu, color: M.seriesColor(3) }], zero: true,
        zones: [{ from: T.funding_hot_min * 100, to: null, color: M.css("--crit"), label: "above " + M.num(T.funding_hot_min * 100, 0) + "%: crowded" },
          { from: null, to: T.funding_cold_max * 100, color: M.css("--good"), label: "below 0: shorts pay" }],
        note: "What it tells us: the yearly cost of a leveraged long position on one large exchange. The source serves about a year; the history grows with every build."
      }));
    }
    var pu = line(S, "puell");
    if (pu.length && H.miners.available) {
      out.push(M.timeChartCard({
        title: "Puell multiple " + M.num(H.miners.puell.value, 2) + ": miners earn " + (H.miners.puell.value < 1 ? "less" : "more") + " than their one-year average",
        source: "Coin Metrics Community", sub: "daily issuance in USD / its 365-day average; " + (H.miners.capitulation && H.miners.capitulation.active ? "hash rate falling since " + M.date(H.miners.capitulation.since) : "hash rate not falling"),
        dec: 2, tall: false, range: "10", series: [{ name: "Puell multiple", data: pu, color: M.seriesColor(4) }],
        zones: zones(T.puell_bottom_max, T.puell_top_min, "below " + M.num(T.puell_bottom_max, 1), "above " + M.num(T.puell_top_min, 0)),
        note: "What it tells us: how much miners earn from new coins against their usual. Low readings squeeze miners into selling; past cycle lows sat near or below " + M.num(T.puell_bottom_max, 1) +
          ". The halvings cut it in steps, so compare readings within a cycle."
      }));
    }
    var pl = line(S, "price_pln");
    if (pl.length && H.pln && H.pln.value) {
      out.push(compactAxis(M.timeChartCard({
        title: "In złoty Bitcoin is " + down(H.pln.drawdown) + " below its high, " + (Math.abs(H.pln.drawdown) < Math.abs(d.latest.drawdown) ? "less" : "more") + " than in dollars",
        source: "Coinbase, Yahoo Finance (USD/PLN)", sub: "PLN, weekly points", log: false, unit: "PLN", dec: 0, tall: false, range: "5",
        series: [{ name: "BTC in PLN", data: pl, color: M.seriesColor(0) }],
        note: "What it tells us: the fall as a złoty investor sees it. BTC in PLN = the USD close times USD/PLN known that day. The PLN high was " + M.num(H.pln.ath, 0) + " PLN on " + M.date(H.pln.ath_date) +
          "; the dollar then cost " + M.num(H.pln.usdpln_at_ath, 2) + " PLN, now " + M.num(H.pln.usdpln, 2) + ". Taxes and exchange costs are left out."
      })));
    }
    var co = line(S, "corr_nasdaq");
    if (co.length) {
      out.push(M.timeChartCard({
        title: "Bitcoin's link to tech stocks: correlation " + M.num(H.corr_nasdaq.value, 2),
        source: "Coinbase, Yahoo Finance (Nasdaq Composite)", sub: H.corr_nasdaq.weeks + "-week correlation of weekly returns", dec: 2, tall: false, range: "10",
        series: [{ name: "Correlation with the Nasdaq", data: co, color: M.seriesColor(5) }], zero: true,
        note: "What it tells us: whether Bitcoin trades as a risk asset alongside tech stocks; the higher the reading, the more a stock-market sell-off tends to pull Bitcoin with it. " +
          (function () {
            var v = co.map(function (p) { return p[1]; }).filter(function (x) { return x !== null; });
            if (!v.length) { return ""; }
            var below = v.filter(function (x) { return x < H.corr_nasdaq.value; }).length;
            return "Over the whole history the reading ranged from " + M.num(Math.min.apply(null, v), 2) + " to " + M.num(Math.max.apply(null, v), 2) + "; today's is higher than " +
              M.num(below / v.length * 100, 0) + "% of past weeks. Weekly returns over a year give a lower, steadier reading than the daily 30-day figures often quoted.";
          })()
      }));
    }
    return out;
  }

  /* A folded group of cards: charts are drawn only when it is opened (a hidden chart has no size). */
  function fold(title, text, cards) {
    cards = cards.filter(Boolean);
    if (!cards.length) { return null; }
    cards.forEach(function (card) { card.style.marginTop = "18px"; });
    var mounted = false;
    var box = h("details", { class: "fold", style: "margin-top:18px" }, [
      h("summary", { style: "cursor:pointer;font-size:20px;font-weight:600;padding:14px 0;border-top:3px double var(--rule)" }, [title,
        h("span", { class: "sub", style: "display:block;font-size:13px;font-weight:400;margin-top:4px", text: text })])
    ].concat(cards));
    box.addEventListener("toggle", function () {
      if (!box.open || mounted) { return; }
      mounted = true;
      cards.forEach(function (card) { if (card.afterMount) { card.afterMount(); } });
    });
    return box;
  }
  function sectionTitle(text) { return h("h2", { class: "section-title", text: text }); }

  M.registerPage("crypto", "Crypto", 60, function () {
    var d = M.data.page_data && M.data.page_data.crypto;
    if (!d || !d.available) {
      return [M.soonCard("Crypto", "No Bitcoin prices in this data build.")];
    }
    var fearInPrice = d.fear_greed.available && line(d.series, "fear_greed").length;
    var risk = riskOffCard(d) || [];
    var riskTable = risk[0] || null, riskRest = risk.slice(1);
    var riskHistory = riskRest.filter(function (c) { return c.getAttribute("data-source") !== "SoSoValue"; });
    var etf = riskRest.filter(function (c) { return c.getAttribute("data-source") === "SoSoValue"; });
    return [
      takeaway(d), thesisCard(d), pathsCard(d),
      sectionTitle("Where today's readings sit against past lows and highs"),
      headCard(d), priceFearCard(d)
    ].concat(onchainCards(d), [fearInPrice ? null : fearGreedCard(d)],
      [sectionTitle("What could deepen the fall or end it"), healthCard(d), riskTable], etf, healthCharts(d),
      [sectionTitle("Scenarios for the next cycle: the author's statistics, not forecasts"),
        h("p", { class: "note", text: "Each scenario extends three or four past cycles by one step. They show what follows from an assumption, with no probability attached; the next high may also never come." }),
        nextPeakCard(d), lowMultipleCard(d), capitalCard(d),
        fold("How past cycles compare", "with hindsight: the cycle table, the shrinking falls extended, each cycle since its halving, and whether the cycle calendar beat a trend rule",
          [historyCard(d), projectionCard(d), cycleCompareCard(d), cycleTableCard(d), ruleTestCard(d)]),
        fold("More gauges and the tracker checklist", "Mayer multiple, Pi Cycle Top, the risk-off count over time and the untested btc-bottom-tracker checklist",
          [checklistCard(d), mayerCard(d), piCard(d)].concat(riskHistory)),
        ethSection(d)])
      .filter(Boolean);
  });
})();
