/* Macro-Technical Filter site: core. Reads data/site.json, renders the Start
   page and offers the shared pieces (window.MTF) that every page module in
   assets/pages/ builds on. No dependency on any host: plain DOM plus the
   vendored ECharts build. The page-module contract is in docs/SITE_STRATEGY.md. */
(function () {
  "use strict";

  var DATA = null;
  var charts = [];
  var app = document.getElementById("app");
  var state = { macroKey: "sp500", macroLog: true, macroRange: "max", regimeRange: "10", bucketRange: {}, showAll: false };

  var STATE_LABELS = { risk_on: "Risk-on", neutral: "Neutral", risk_off: "Risk-off" };
  var STATE_MEANING = {
    risk_on: "Most of the checks describe a supportive backdrop for stocks. That describes conditions, not a forecast: in the tests the regime did not add return over simply holding stocks.",
    neutral: "Signals are mixed: no strong case for or against stocks.",
    risk_off: "Most of the checks argue for caution with stocks. That describes conditions, not a forecast of falling prices."
  };
  var COMPONENTS = {
    liquidity: "Liquidity", credit: "Credit", curve: "Curve", labour: "Labour",
    dollar: "Dollar", volatility: "Volatility", breadth: "Breadth"
  };
  var SERIES = {
    sp500: { label: "S&P 500", unit: "pts", log: true, dec: 0 },
    net_liquidity: { label: "Fed net liquidity", unit: "USD bn", dec: 0 },
    T10Y2Y: { label: "Curve 10Y-2Y", unit: "pp", zero: true, dec: 2 },
    ICSA: { label: "Jobless claims (weekly)", unit: "k", scale: 0.001, log: true, dec: 0 },
    hy_proxy: { label: "Credit: HYG / IEF", unit: "", dec: 3 },
    BAMLH0A0HYM2: { label: "Spread HY (OAS)", unit: "pp", dec: 2 },
    dxy: { label: "Dollar index (DXY)", unit: "pts", dec: 1 },
    vix: { label: "VIX", unit: "pts", extra: "vix3m", extraLabel: "VIX 3M", log: true, dec: 1 },
    breadth_share: { label: "Breadth", unit: "%", scale: 100, dec: 0 }
  };
  var NAMES = {
    us_large: "S&P 500", nasdaq100: "Nasdaq 100", europe: "Europe 600", japan: "Japan",
    em: "Emerging markets", small_cap: "World small caps", poland: "Poland WIG20",
    tech: "Technology", semis: "Semiconductors", energy: "Energy", defense: "Defense",
    financials: "Financials", eu_banks: "European banks", health: "Health care",
    industrials: "Industrials", utilities: "Utilities", materials: "Materials",
    staples: "Consumer staples", discretionary: "Consumer discretionary", gold: "Gold",
    silver: "Silver", copper: "Copper", commodities: "Commodity basket",
    gold_miners: "Gold miners", uranium: "Uranium", us_long_bonds: "US Treasuries 20+",
    eur_cash: "EUR cash", btc: "Bitcoin", eth: "Ethereum"
  };
  var BUCKETS = { regions: "Regions", sectors: "Sectors", commodities: "Commodities", bonds: "Bonds", crypto: "Crypto" };
  var TRIGGERS = { breakout: "breakout", pullback: "pullback" };

  /* ---------- helpers ---------- */

  function h(tag, props, children) {
    var node = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (key) {
      var value = props[key];
      if (value === null || value === undefined || value === false) { return; }
      if (key === "class") { node.className = value; }
      else if (key === "text") { node.textContent = value; }
      else if (key.slice(0, 2) === "on") { node.addEventListener(key.slice(2), value); }
      else { node.setAttribute(key, value === true ? "" : value); }
    });
    (children || []).forEach(function (child) {
      if (child === null || child === undefined || child === false) { return; }
      node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    });
    return node;
  }
  function esc(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function alpha(hex, a) {
    var v = hex.replace("#", "");
    if (v.length !== 6) { return hex; }
    return "rgba(" + parseInt(v.slice(0, 2), 16) + "," + parseInt(v.slice(2, 4), 16) + "," + parseInt(v.slice(4, 6), 16) + "," + a + ")";
  }
  function num(value, dec) {
    if (value === null || value === undefined) { return "–"; }
    return Number(value).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  function pct(value, dec) {
    if (value === null || value === undefined) { return "–"; }
    var text = num(Math.abs(value) * 100, dec === undefined ? 1 : dec) + "%";
    return (value > 0 ? "+" : value < 0 ? "−" : "") + text;
  }
  function signed(value, dec) {
    if (value === null || value === undefined) { return "–"; }
    return (value > 0 ? "+" : value < 0 ? "−" : "") + num(Math.abs(value), dec);
  }
  function date(iso) {
    if (!iso) { return "–"; }
    var p = iso.slice(0, 10).split("-");
    return Number(p[2]) + " " + MONTHS[Number(p[1]) - 1] + " " + p[0];
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function label(id) { return NAMES[id] || id; }
  function yearsBefore(iso, years) {
    var d = new Date(iso + "T00:00:00Z");
    d.setUTCFullYear(d.getUTCFullYear() - years);
    return d.toISOString().slice(0, 10);
  }
  function lastValue(values) {
    for (var i = values.length - 1; i >= 0; i--) { if (values[i] !== null) { return values[i]; } }
    return null;
  }
  function tone(value) { return value > 0 ? "pos-t" : value < 0 ? "neg-t" : ""; }
  /* Share of the non-null history below value (0..1); null without data. Context for a KPI. */
  function shareBelow(values, value) {
    if (value === null || value === undefined || !values) { return null; }
    var n = 0, below = 0;
    values.forEach(function (v) { if (v !== null && v !== undefined) { n += 1; if (v < value) { below += 1; } } });
    return n ? below / n : null;
  }
  /* "higher than 62% of weeks since 2002" from a dated weekly series. */
  function historyText(dates, values, value) {
    var share = shareBelow(values, value);
    if (share === null) { return ""; }
    var first = values.findIndex(function (v) { return v !== null && v !== undefined; });
    var since = first >= 0 ? dates[first].slice(0, 4) : "";
    var p = Math.round(share * 100);
    var known = values.filter(function (v) { return v !== null && v !== undefined; });
    if (value >= Math.max.apply(null, known)) { return "the highest since " + since; }
    if (value <= Math.min.apply(null, known)) { return "the lowest since " + since; }
    if (share >= 0.995) { return "higher than over 99% of weeks since " + since; }
    if (share <= 0.005) { return "lower than over 99% of weeks since " + since; }
    return p >= 50 ? "higher than " + p + "% of weeks since " + since : "lower than " + (100 - p) + "% of weeks since " + since;
  }
  /* A headline that says where a line stands: "Gold at 3,783 USD/oz, higher than 96% of weeks since 2000".
     data = [[iso, v], ...]; text = "{v}" template or a plain label. */
  function standTitle(text, data, dec, unit) {
    var values = data.map(function (p) { return p[1]; });
    var v = lastValue(values);
    if (v === null) { return text.replace(" {v}", "").replace("{v}", ""); }
    var shown = num(v, dec) + (unit ? (unit === "%" ? "%" : " " + unit) : "");
    var context = historyText(data.map(function (p) { return p[0]; }), values, v);
    var head = text.indexOf("{v}") >= 0 ? text.replace("{v}", shown) : text + " at " + shown;
    return head + (context ? ", " + context : "");
  }
  /* Weeks the latest value of a state series has lasted, and the state and length of the run before it. */
  function lastRuns(states) {
    var i = states.length - 1, cur = states[i], n = 0;
    while (i >= 0 && states[i] === cur) { n += 1; i -= 1; }
    var prev = i >= 0 ? states[i] : null, m = 0;
    while (i >= 0 && states[i] === prev) { m += 1; i -= 1; }
    return { state: cur, weeks: n, previous: prev, previousWeeks: m };
  }

  function spark(values) {
    var pts = [];
    values.forEach(function (v, i) { if (v !== null) { pts.push([i, v]); } });
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "spark");
    svg.setAttribute("viewBox", "0 0 100 30");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    if (pts.length < 2) { return svg; }
    var lo = Infinity, hi = -Infinity;
    pts.forEach(function (p) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); });
    var span = hi - lo || 1, n = values.length - 1 || 1;
    var d = pts.map(function (p, i) {
      return (i ? "L" : "M") + (p[0] / n * 100).toFixed(2) + " " + (27 - (p[1] - lo) / span * 24).toFixed(2);
    }).join(" ");
    var path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
    return svg;
  }

  function segmented(options, current, onChange, ariaLabel) {
    var box = h("div", { class: "seg", role: "group", "aria-label": ariaLabel });
    options.forEach(function (opt) {
      box.appendChild(h("button", {
        type: "button", text: opt[1], "aria-pressed": String(opt[0] === current),
        onclick: function () { onChange(opt[0]); }
      }));
    });
    return box;
  }
  var RANGES = [["1", "1Y"], ["3", "3Y"], ["5", "5Y"], ["10", "10Y"], ["max", "Max"]];
  function rangeStart(range, lastIso, firstIso) {
    if (range === "max") { return firstIso; }
    var start = yearsBefore(lastIso, Number(range));
    return start < firstIso ? firstIso : start;
  }

  function axisNumber(value) {
    return Number(value).toLocaleString("en-US", { maximumFractionDigits: Math.abs(value) < 10 ? 2 : 0 }).replace("-", "\u2212");
  }
  function makeChart(node) {
    var chart = echarts.init(node, null, { renderer: "canvas", locale: "EN" });
    charts.push(chart);
    // Follow the container, not only the window: frames and grids resize on their own.
    if (window.ResizeObserver) {
      var observer = new ResizeObserver(function () { if (!chart.isDisposed()) { chart.resize(); } });
      observer.observe(node);
      chart.__observer = observer;
    }
    return chart;
  }
  function dispose(chart) {
    if (chart.__observer) { chart.__observer.disconnect(); }
    if (!chart.isDisposed()) { chart.dispose(); }
  }
  function dropChart(chart) {
    dispose(chart);
    charts = charts.filter(function (c) { return c !== chart; });
  }
  function disposeCharts() {
    charts.forEach(dispose);
    charts = [];
  }
  /* Chart look (2026-12-07, D2m2): one figure grammar for every chart, after the
     financial press. A strong baseline, faint horizontal grid only, no tick marks,
     12px labels, thicker lines for the data, a value tag at the end of each line,
     a few written annotations on the plot, and source and date under every figure. */
  function chartBase() {
    return {
      animation: false,
      textStyle: { fontFamily: css("--font"), color: css("--ink-2"), fontSize: 12 },
      tooltip: {
        trigger: "axis", confine: true,
        backgroundColor: css("--surface"), borderColor: css("--axis"), borderWidth: 1,
        textStyle: { color: css("--ink"), fontSize: 12 },
        axisPointer: { type: "line", lineStyle: { color: css("--muted"), width: 1 } }
      }
    };
  }
  function timeAxis(extra) {
    return Object.assign({
      type: "time",
      axisLine: { lineStyle: { color: css("--ink-2"), width: 1 } },
      axisTick: { show: false },
      axisLabel: { color: css("--muted"), fontSize: 12, hideOverlap: true },
      splitLine: { show: false }
    }, extra || {});
  }
  function valueAxis(extra) {
    return Object.assign({
      type: "value", scale: true,
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: css("--muted"), fontSize: 12, formatter: axisNumber },
      splitLine: { lineStyle: { color: css("--grid"), width: 1 } }
    }, extra || {});
  }
  /* Value tag at the end of a line: the latest value on the line's colour, like a
     price tag on a trading screen. format(value) -> text. */
  function endTag(color, format) {
    return {
      show: true, formatter: function (p) {
        var v = Array.isArray(p.value) ? p.value[1] : p.value;
        return v === null || v === undefined ? "" : format(v);
      },
      color: "#ffffff", backgroundColor: color, padding: [3, 6], borderRadius: 2,
      fontSize: 11, fontWeight: 600, fontFamily: css("--font"), distance: 6
    };
  }
  /* Written annotations on the plot: notes = [{ date, value?, text, below? }].
     Without a value the note sits on the line (data = [[iso, v], ...]). */
  function noteMarks(data, notes) {
    var list = [];
    (notes || []).forEach(function (n) {
      var v = n.value;
      if (v === undefined || v === null) {
        for (var i = 0; i < data.length; i++) {
          if (data[i][0] >= n.date && data[i][1] !== null && data[i][1] !== undefined) { v = data[i][1]; break; }
        }
      }
      if (v === undefined || v === null) { return; }
      list.push({ coord: [n.date, v], value: n.text, symbol: "circle", symbolSize: 7,
        itemStyle: { color: css("--surface"), borderColor: css("--ink"), borderWidth: 1.5 },
        label: { show: true, formatter: n.text, position: n.below ? "bottom" : "top", distance: 8,
          color: css("--ink"), fontSize: 11, fontWeight: 600, lineHeight: 14, fontFamily: css("--font"),
          backgroundColor: alpha(css("--page").length === 7 ? css("--page") : "#f3ede2", 0.85), padding: [2, 4] } });
    });
    return { silent: true, data: list, animation: false };
  }
  function zoom(axes, withSlider) {
    var list = [{ type: "inside", xAxisIndex: axes }];
    if (withSlider) {
      list.push({
        type: "slider", xAxisIndex: axes, height: 16, bottom: 6, showDetail: false,
        borderColor: css("--grid"), fillerColor: alpha("#898781", 0.25),
        handleStyle: { color: css("--muted") }, dataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } }
      });
    }
    return list;
  }
  function tooltipRows(dateText, rows) {
    var html = '<div style="font-size:11px;color:' + css("--ink-2") + '">' + esc(dateText) + "</div>";
    rows.forEach(function (row) {
      html += '<div style="display:flex;gap:10px;align-items:center;justify-content:space-between">' +
        '<span style="display:inline-flex;gap:6px;align-items:center;color:' + css("--ink-2") + '">' +
        '<i style="width:12px;height:2px;background:' + row.color + ';display:inline-block"></i>' + esc(row.name) + "</span>" +
        "<b>" + esc(row.value) + "</b></div>";
    });
    return html;
  }

  /* ---------- start page ---------- */

  function heroCard() {
    var r = DATA.regime;
    var chips = h("div", { class: "chips" });
    r.components.forEach(function (c) {
      var cls = c.value === 1 ? "pos" : c.value === 0 ? "neg" : "na";
      var mark = c.value === 1 ? "✓" : c.value === 0 ? "✕" : "–";
      var flipped = c.previous !== null && c.value !== null && c.previous !== c.value;
      chips.appendChild(h("span", { class: "chip " + cls + (flipped ? " flip" : ""),
        title: c.value === 1 ? "supports risk" : c.value === 0 ? "against risk" : "no data" }, [
        h("span", { class: "mark", text: mark }), COMPONENTS[c.name] || c.name
      ]));
    });
    var supportive = r.components.filter(function (c) { return c.value === 1; }).length;
    var counted = r.components.filter(function (c) { return c.value !== null; }).length;
    var changes = h("div", { class: "changes" });
    var flips = r.components.filter(function (c) { return c.previous !== null && c.value !== null && c.previous !== c.value; });
    if (r.previous) {
      var moved = r.previous.state !== r.state;
      changes.appendChild(h("p", { text: moved
        ? "State changed: " + STATE_LABELS[r.previous.state] + " → " + STATE_LABELS[r.state] + "."
        : "State unchanged since " + date(r.previous.date) + " (score " + num(r.previous.score, 0) + " → " + num(r.score, 0) + ")." }));
    }
    flips.forEach(function (c) {
      changes.appendChild(h("p", { text: (COMPONENTS[c.name] || c.name) + ": " +
        (c.value === 1 ? "against → supports" : "supports → against") + "." }));
    });
    if (r.previous && !flips.length) { changes.appendChild(h("p", { class: "sub", text: "No component changed direction this week." })); }

    var against = r.components.filter(function (c) { return c.value === 0; }).map(function (c) { return (COMPONENTS[c.name] || c.name).toLowerCase(); });
    var worse = flips.filter(function (c) { return c.value === 0; }).map(function (c) { return (COMPONENTS[c.name] || c.name).toLowerCase(); });
    var better = flips.filter(function (c) { return c.value === 1; }).map(function (c) { return (COMPONENTS[c.name] || c.name).toLowerCase(); });
    var verdict = (STATE_MEANING[r.state] || "") +
      (worse.length && !better.length ? " Worse than a week ago: " + listText(worse) + " stopped helping." :
        better.length && !worse.length ? " Better than a week ago: " + listText(better) + " turned supportive." :
          flips.length ? " Mixed changes this week." : " No change from a week ago.") +
      (against.length ? " " + against.length + " of " + counted + " checks argue for caution (" + listText(against) + ")." : "");
    return h("section", { class: "card hero" }, [
      h("div", { class: "card-head" }, [
        h("h1", { text: "Market regime: is the backdrop good for stocks?" }),
        h("span", { class: "sub", text: "Decided at the close of " + date(r.date) })
      ]),
      h("div", { class: "hero-main" }, [
        h("span", { class: "state " + r.state }, [h("span", { class: "state-dot" }), STATE_LABELS[r.state] || "no data"]),
        h("span", { class: "score num" }, [h("b", { text: num(r.score, 0) }), " / 100 · " + supportive + " of " + counted + " components support risk"])
      ]),
      h("p", { class: "verdict-text", text: verdict }),
      chips,
      changes,
      h("p", { class: "note", text: "What it tells us: whether the macro backdrop favours taking risk. Seven yes/no checks (liquidity, credit, yield curve, labour market, dollar, volatility, breadth) " +
        "give the score; 60 or more is risk-on, below 40 risk-off. A red chip is a check that currently argues for caution." })
    ]);
  }

  function regimeTitle(states) {
    var run = lastRuns(states.filter(function (s) { return s; }));
    if (!run.state) { return "S&P 500 and the regime state"; }
    var weeks = function (n) { return n + " week" + (n === 1 ? "" : "s"); };
    return STATE_LABELS[run.state] + " for " + weeks(run.weeks) + (run.previous ? ", after " + weeks(run.previousWeeks) + " of " + STATE_LABELS[run.previous].toLowerCase() : "");
  }

  function regimeChartCard() {
    var hist = DATA.regime.history, macro = DATA.macro;
    var first = hist.score.findIndex(function (v) { return v !== null; });
    if (first < 0) { first = 0; }
    var dates = hist.dates.slice(first);
    var lastIso = dates[dates.length - 1];
    var colors = { risk_on: css("--good"), neutral: css("--warn"), risk_off: css("--crit") };
    var bands = [], runStart = null, runState = null;
    hist.state.slice(first).forEach(function (s, i) {
      if (s !== runState) {
        if (runState) { bands.push([{ xAxis: runStart, itemStyle: { color: alpha(colors[runState], 0.2) } }, { xAxis: dates[i] }]); }
        runStart = dates[i]; runState = s;
      }
    });
    if (runState) { bands.push([{ xAxis: runStart, itemStyle: { color: alpha(colors[runState], 0.2) } }, { xAxis: lastIso }]); }

    var price = dates.map(function (d, i) { return [d, macro.sp500[first + i]]; });
    var score = dates.map(function (d, i) { return [d, hist.score[first + i]]; });
    var stateAt = {};
    dates.forEach(function (d, i) { stateAt[d] = hist.state[first + i]; });
    var node = h("div", { class: "chart tall", role: "img", "aria-label": "S&P 500 with regime states and score" });
    var seg = h("div");
    var card = h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: regimeTitle(hist.state.slice(first)) }), seg]),
      h("div", { class: "legend" }, [
        h("span", {}, [h("i", { class: "key-line" }), "S&P 500 (log scale) and score"]),
        h("span", {}, [h("i", { class: "key-box on" }), "risk-on"]),
        h("span", {}, [h("i", { class: "key-box neu" }), "neutral"]),
        h("span", {}, [h("i", { class: "key-box off" }), "risk-off"])
      ]),
      node,
      h("p", { class: "note", text: "What it tells us: how the regime has judged conditions over time. Top panel: the index on a background coloured by state. Bottom panel: the score 0-100 with thresholds " +
        DATA.meta.thresholds.neutral_min + " and " + DATA.meta.thresholds.risk_on_min + ". The state is set once a week. Risk-off periods did not reliably precede falls: the backtest found the filter reduced drawdowns but did not add return." })
    ]);

    function draw() {
      var chart = makeChart(node);
      var opt = chartBase();
      opt.grid = [{ left: 52, right: 64, top: 10, height: "56%" }, { left: 52, right: 64, top: "70%", bottom: 46 }];
      opt.xAxis = [timeAxis({ gridIndex: 0, axisLabel: { show: false } }), timeAxis({ gridIndex: 1 })];
      opt.yAxis = [
        Object.assign(valueAxis({ gridIndex: 0 }), { type: "log", logBase: 10, minorSplitLine: { show: false } }),
        valueAxis({ gridIndex: 1, min: 0, max: 100, interval: 20, scale: false })
      ];
      opt.axisPointer = { link: [{ xAxisIndex: "all" }] };
      opt.dataZoom = zoom([0, 1], true);
      opt.tooltip.formatter = function (params) {
        var iso = echarts.format.formatTime("yyyy-MM-dd", params[0].value[0]);
        var rows = params.map(function (p) {
          return { name: p.seriesName, color: css("--accent"),
            value: p.seriesIndex === 0 ? num(p.value[1], 0) : num(p.value[1], 0) + " / 100" };
        });
        if (stateAt[iso]) { rows.push({ name: "State", color: colors[stateAt[iso]], value: STATE_LABELS[stateAt[iso]] }); }
        return tooltipRows(date(iso), rows);
      };
      opt.series = [
        { name: "S&P 500", type: "line", data: price, showSymbol: false, xAxisIndex: 0, yAxisIndex: 0,
          lineStyle: { width: 2, color: css("--accent") }, itemStyle: { color: css("--accent") },
          endLabel: endTag(css("--accent"), function (v) { return num(v, 0); }),
          markArea: { silent: true, data: bands } },
        { name: "Score", type: "line", step: "end", data: score, showSymbol: false, xAxisIndex: 1, yAxisIndex: 1,
          lineStyle: { width: 1.8, color: css("--accent") }, itemStyle: { color: css("--accent") },
          endLabel: endTag(css("--accent"), function (v) { return num(v, 0); }),
          markLine: { silent: true, symbol: "none",
            label: { show: true, position: "insideStartTop", color: css("--ink-2"), fontSize: 11, backgroundColor: alpha(css("--page"), 0.85), padding: [1, 3] },
            lineStyle: { color: css("--muted"), type: "dashed", width: 1 },
            data: [{ yAxis: DATA.meta.thresholds.risk_on_min, label: { formatter: "risk-on above " + DATA.meta.thresholds.risk_on_min } },
              { yAxis: DATA.meta.thresholds.neutral_min, label: { formatter: "risk-off below " + DATA.meta.thresholds.neutral_min, position: "insideStartBottom" } }] } }
      ];
      chart.setOption(opt);
      chart.dispatchAction({ type: "dataZoom", startValue: rangeStart(state.regimeRange, lastIso, dates[0]), endValue: lastIso });
      return chart;
    }
    var chart = null;
    function setRange(range) {
      state.regimeRange = range;
      seg.replaceChildren(segmented(RANGES, range, setRange, "Range"));
      if (chart) { chart.dispatchAction({ type: "dataZoom", startValue: rangeStart(range, lastIso, dates[0]), endValue: lastIso }); }
    }
    setRange(state.regimeRange);
    card.afterMount = function () { chart = draw(); };
    return card;
  }

  var TILE_NAMES = {
    net_liquidity: "Money in the system (Fed net liquidity)", hy_proxy: "Appetite for risky bonds (HYG / IEF)",
    T10Y2Y: "Yield curve: 10-year minus 2-year", ICSA: "New jobless claims (weekly)",
    dxy: "US dollar index (DXY)", vix: "Fear gauge: VIX / VIX 3M"
  };
  function tilesCard(onPick) {
    var grid = h("div", { class: "tiles" });
    DATA.tiles.forEach(function (t) {
      var meta = SERIES[t.key], scale = meta.scale || 1;
      var cls = t.status === 1 ? "pos" : t.status === 0 ? "neg" : "na";
      var text = t.status === 1 ? "✓ helps stocks" : t.status === 0 ? "✕ argues for caution" : "– no data";
      var context = historyText(DATA.macro.dates, DATA.macro[t.key], t.latest);
      if (t.change !== null && t.latest && Math.abs(t.change / t.latest) < 0.005 && t.key === "net_liquidity") { context = "about flat; " + context; }
      var value = num(t.latest === null ? null : t.latest * scale, meta.dec) + (meta.unit ? " " + meta.unit : "");
      if (t.key === "vix" && t.reference !== undefined) { value = num(t.latest, 1) + " / " + num(t.reference, 1); }
      grid.appendChild(h("button", { class: "tile", type: "button", onclick: function () { onPick(t.key); },
        "aria-label": meta.label + ": show on chart" }, [
        h("span", { class: "tile-name", text: TILE_NAMES[t.key] || meta.label }),
        h("span", { class: "tile-value num", text: value }),
        h("span", { class: "tile-change num", text: signed(t.change === null ? null : t.change * scale, meta.dec) + " in " + t.change_weeks + " weeks" + (context ? "; " + context : "") }),
        spark(t.spark),
        h("span", { class: "tile-status " + cls, text: text })
      ]));
    });
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: tilesTitle() }),
        h("span", { class: "sub", text: "Tap a tile to see its full history" })]),
      grid,
      h("p", { class: "note", text: "What it tells us: the latest value of each regime input, how it changed and where it stands against its own history, and whether it currently helps stocks. " +
        "Money in the system and appetite for risky bonds rising, a positive yield curve, few jobless claims, a weaker dollar and a calm fear gauge have tended to go with rising stocks. " +
        "The small line is the last year. Tap a tile to load its whole history in the chart below." })
    ]);
  }

  function tilesTitle() {
    var help = DATA.tiles.filter(function (t) { return t.status === 1; }).length;
    return "Macro at a glance: " + help + " of " + DATA.tiles.length + " gauges help stocks";
  }

  function macroChartCard() {
    var macro = DATA.macro, dates = macro.dates, lastIso = dates[dates.length - 1];
    var node = h("div", { class: "chart tall", role: "img" });
    var head = h("div", { class: "card-head" });
    var controls = h("div", { class: "controls" });
    var legend = h("div", { class: "legend" });
    var note = h("p", { class: "note" });
    var card = h("section", { class: "card", id: "makro-wykres" }, [head, controls, legend, node, note]);
    var chart = null;

    function draw() {
      var key = state.macroKey, meta = SERIES[key], scale = meta.scale || 1;
      var values = macro[key];
      var first = values.findIndex(function (v) { return v !== null; });
      if (first < 0) { first = 0; }
      var firstIso = dates[first];
      var data = [], extra = [];
      for (var i = first; i < dates.length; i++) {
        data.push([dates[i], values[i] === null ? null : values[i] * scale]);
        if (meta.extra) { extra.push([dates[i], macro[meta.extra][i]]); }
      }
      var canLog = !!meta.log;
      var useLog = canLog && state.macroLog;

      var latest = lastValue(values);
      var context = historyText(dates, values, latest);
      card.setAttribute("data-source", CORE_SOURCES[key] ? CORE_SOURCES[key] + (DATA.recessions.length ? ", NBER (recessions)" : "") : "");
      head.replaceChildren(
        h("h2", { text: latest === null ? meta.label : meta.label + " at " + num(latest * scale, meta.dec) + (meta.unit ? " " + meta.unit : "") + (context ? ", " + context : "") }),
        h("span", { class: "sub num", text: "Latest: " + num(lastValue(values) === null ? null : lastValue(values) * scale, meta.dec) +
          " · history from " + date(firstIso) })
      );
      var select = h("select", { id: "macro-series", "aria-label": "Series", onchange: function (e) { state.macroKey = e.target.value; redraw(); } });
      Object.keys(SERIES).forEach(function (k) {
        if (!macro[k]) { return; }
        select.appendChild(h("option", { value: k, text: SERIES[k].label, selected: k === key }));
      });
      var toggle = canLog ? h("label", { class: "toggle" }, [
        h("input", { type: "checkbox", id: "macro-log", checked: useLog, onchange: function (e) { state.macroLog = e.target.checked; redraw(); } }),
        "log scale"
      ]) : null;
      controls.replaceChildren(select, segmented(RANGES, state.macroRange, function (r) { state.macroRange = r; redraw(); }, "Range"), toggle || document.createTextNode(""));
      legend.replaceChildren(
        h("span", {}, [h("i", { class: "key-line" }), meta.label]),
        meta.extra ? h("span", {}, [h("i", { class: "key-line", style: "background:" + css("--series-2") }), meta.extraLabel]) : document.createTextNode(""),
        DATA.recessions.length ? h("span", {}, [h("i", { class: "key-box rec" }), "US recessions (NBER)"]) : document.createTextNode("")
      );
      note.textContent = "What it tells us: where this input stands against its own long history. Weekly points (last close of each week). Recessions are dated after the fact and are background only.";
      node.setAttribute("aria-label", meta.label + " over time");

      if (chart) { dropChart(chart); }
      chart = makeChart(node);
      var opt = chartBase();
      opt.grid = { left: 56, right: 64, top: 12, bottom: 50 };
      opt.xAxis = timeAxis();
      opt.yAxis = useLog ? Object.assign(valueAxis(), { type: "log", logBase: 10, minorSplitLine: { show: false } }) : valueAxis();
      opt.dataZoom = zoom([0], true);
      opt.tooltip.formatter = function (params) {
        var iso = echarts.format.formatTime("yyyy-MM-dd", params[0].value[0]);
        return tooltipRows(date(iso), params.map(function (p) {
          return { name: p.seriesName, color: p.color, value: num(p.value[1], meta.dec) + (meta.unit ? " " + meta.unit : "") };
        }));
      };
      var recessions = DATA.recessions.filter(function (r) { return r[1] >= firstIso; }).map(function (r) {
        return [{ xAxis: r[0] < firstIso ? firstIso : r[0], itemStyle: { color: css("--recession") } }, { xAxis: r[1] }];
      });
      opt.series = [{
        name: meta.label, type: "line", data: data, showSymbol: false, connectNulls: true,
        lineStyle: { width: 2, color: css("--accent") }, itemStyle: { color: css("--accent") },
        endLabel: endTag(css("--accent"), function (v) { return num(v, meta.dec); }), labelLayout: { moveOverlap: "shiftY" },
        markArea: { silent: true, data: recessions },
        markLine: meta.zero ? { silent: true, symbol: "none", label: { show: false },
          lineStyle: { color: css("--muted"), width: 1 }, data: [{ yAxis: 0 }] } : undefined
      }];
      if (meta.extra) {
        opt.series.push({ name: meta.extraLabel, type: "line", data: extra, showSymbol: false, connectNulls: true,
          lineStyle: { width: 1.8, color: css("--series-2") }, itemStyle: { color: css("--series-2") },
          endLabel: endTag(css("--series-2"), function (v) { return num(v, meta.dec); }), labelLayout: { moveOverlap: "shiftY" } });
      }
      chart.setOption(opt);
      chart.dispatchAction({ type: "dataZoom", startValue: rangeStart(state.macroRange, lastIso, firstIso), endValue: lastIso });
    }
    function redraw() { draw(); }
    card.afterMount = draw;
    card.pick = function (key) {
      state.macroKey = key;
      draw();
      card.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    return card;
  }

  function rankingTable(rows, highlight) {
    var table = h("table");
    table.appendChild(h("thead", {}, [h("tr", {}, [
      h("th", { text: "#" }), h("th", { class: "left", text: "Instrument" }), h("th", { text: "Momentum" }),
      h("th", { text: "Trend" }), h("th", { text: "1M" }), h("th", { text: "3M" }), h("th", { text: "12M" }),
      h("th", { text: "vs 200d avg" }), h("th", { text: "52 wk" })
    ])]));
    var body = h("tbody");
    rows.forEach(function (row) {
      var isTop = highlight && row.rank_eligible !== null && row.rank_eligible <= DATA.ranking.top_n;
      body.appendChild(h("tr", { class: isTop ? "top" : null }, [
        h("td", { class: "num", text: row.rank_all === null ? "–" : String(row.rank_all) }),
        h("td", { class: "name left" }, [label(row.id), h("small", { text: (BUCKETS[row.bucket] || row.bucket) + " · " + (row.symbol || "") })]),
        h("td", { class: "num " + tone(row.momentum), text: pct(row.momentum) }),
        h("td", { class: row.trend_ok ? "yes" : "no", text: row.trend_ok ? "✓" : "✕", title: row.trend_ok ? "passes the trend filter" : "fails the trend filter" }),
        h("td", { class: "num " + tone(row.ret_1m), text: pct(row.ret_1m) }),
        h("td", { class: "num " + tone(row.ret_3m), text: pct(row.ret_3m) }),
        h("td", { class: "num " + tone(row.ret_12m), text: pct(row.ret_12m) }),
        h("td", { class: "num " + tone(row.vs_200d), text: pct(row.vs_200d) }),
        h("td", {}, [spark(row.spark)])
      ]));
    });
    table.appendChild(body);
    return h("div", { class: "table-wrap" }, [table]);
  }

  function rankingTitle(all) {
    var lead = all.filter(function (r) { return r.rank_eligible !== null && r.rank_eligible <= DATA.ranking.top_n; }).slice(0, 3).map(function (r) { return label(r.id); });
    return lead.length ? "Strongest in PLN right now: " + listText(lead) : "Strength ranking: nothing passes the trend filter";
  }

  function rankingCard() {
    var all = DATA.ranking.rows;
    var holder = h("div");
    var more = h("button", { class: "linkish", type: "button" });
    function draw() {
      holder.replaceChildren(rankingTable(state.showAll ? all : all.slice(0, 10), true));
      more.textContent = state.showAll ? "Show the top ten" : "Show all (" + all.length + ")";
    }
    more.addEventListener("click", function () { state.showAll = !state.showAll; draw(); });
    draw();
    var passing = all.filter(function (r) { return r.trend_ok; }).length;
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: rankingTitle(all) }),
        h("span", { class: "sub", text: "Returns in PLN · " + date(DATA.ranking.date) })]),
      h("p", { class: "note", text: "What it tells us: which instruments have risen most for a Polish investor (returns in złoty, so currency moves count) and which are in an uptrend. Momentum is the average of the 3, 6 and 12-month returns, skipping the last week; trend ✓ means the price is above its 200-day average. " +
        passing + " of " + all.length + " instruments pass the trend filter. Highlighted rows are candidates: the top five among those that pass. Held alone, this ranking matched MSCI World in the backtest, no better." }),
      holder, more
    ]);
  }

  /* ids (optional) limits the card to those instruments. */
  function setupsCard(ids) {
    var rows = DATA.setups.rows.filter(function (r) { return !ids || ids.indexOf(r.id) >= 0; });
    var today = rows.filter(function (r) { return r.date === DATA.setups.date; });
    var kids = [
      h("div", { class: "card-head" }, [h("h2", { text: today.length ? today.length + " entry signal" + (today.length > 1 ? "s" : "") + " this week, from rules that failed their test" : "No entry signal this week" }),
        h("span", { class: "sub", text: "Setups · week of " + date(DATA.setups.date) })]),
      h("p", { class: "banner", text: "These signals failed their test. In the backtest with costs and tax (2019–2026) the entry and exit rules " +
        "lost to holding the MSCI World fund by about 15 percentage points a year. They are for observation, not a basis for trades." })
    ];
    kids.push(h("p", { class: "note", text: "What it tells us: which candidates gave a breakout or pullback entry this week, with the levels the rules would use " +
      "(entry cap, stop, first target, position size). Kept for observation only." }));
    if (!today.length) {
      kids.push(h("p", { text: "No candidate gave an entry signal this week." }));
    }
    if (rows.length) {
      var table = h("table");
      table.appendChild(h("thead", {}, [h("tr", {}, [
        h("th", { class: "left", text: "Date" }), h("th", { class: "left", text: "Instrument" }), h("th", { class: "left", text: "Signal" }),
        h("th", { text: "Close" }), h("th", { text: "Max entry" }), h("th", { text: "Stop" }), h("th", { text: "Target 1" }),
        h("th", { text: "Stop distance" }), h("th", { text: "Size" })
      ])]));
      var body = h("tbody");
      rows.slice().reverse().forEach(function (r) {
        body.appendChild(h("tr", { class: r.date === DATA.setups.date ? "top" : null }, [
          h("td", { class: "left num", text: date(r.date) }),
          h("td", { class: "name left" }, [label(r.id), h("small", { text: (r.symbol || "") + " · " + r.currency })]),
          h("td", { class: "left", text: TRIGGERS[r.trigger] || r.trigger }),
          h("td", { class: "num", text: num(r.ref_price, 2) }), h("td", { class: "num", text: num(r.max_entry, 2) }),
          h("td", { class: "num", text: num(r.stop, 2) }), h("td", { class: "num", text: num(r.target1, 2) }),
          h("td", { class: "num", text: pct(r.stop_distance_pct).replace("+", "") }),
          h("td", { class: "num", text: pct(r.size_pct, 0).replace("+", "") + " of pool" })
        ]));
      });
      table.appendChild(body);
      kids.push(h("p", { class: "sub", text: "Last 8 weeks:" }), h("div", { class: "table-wrap" }, [table]));
    } else {
      kids.push(h("p", { class: "sub", text: "There was no setup in the last 8 weeks." }));
    }
    if (disclosure()) { kids.push(disclosureLine(DATA.setups.date)); }
    return h("section", { class: "card" }, kids);
  }


  /* ---------- shared: the takeaway paragraph at the top of every page ---------- */

  /* One paragraph, built from the data on every render so it never goes stale.
     parts = strings (empty ones are dropped). */
  function takeaway(parts, asOf) {
    var text = parts.filter(function (p) { return p; }).join(" ");
    return h("section", { class: "card takeaway" }, [
      h("div", { class: "kicker" }, [h("span", { text: "The takeaway" }), asOf ? h("span", { class: "sub", text: date(asOf) }) : null]),
      h("p", { class: "lead", text: text })
    ]);
  }
  /* "99.8" rather than a rounded "100" at the ends of a percentile range. */
  function percentile(value) { return value === null || value === undefined ? "–" : num(value, value > 99 || value < 1 ? 1 : 0); }
  function listText(items) {
    if (items.length < 2) { return items.join(""); }
    return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
  }

  /* Sentences on a group of instruments: leader, trend, candidates, one-year result against the S&P 500. */
  function groupSentences(ids, noun) {
    var top = DATA.ranking.top_n, byId = {};
    DATA.ranking.rows.forEach(function (r) { byId[r.id] = r; });
    var rows = ids.map(function (id) { return byId[id]; }).filter(Boolean);
    if (!rows.length) { return []; }
    rows.sort(function (a, b) { return (b.momentum === null ? -9 : b.momentum) - (a.momentum === null ? -9 : a.momentum); });
    var up = rows.filter(function (r) { return r.trend_ok; });
    var cands = rows.filter(function (r) { return r.rank_eligible !== null && r.rank_eligible <= top; }).map(function (r) { return label(r.id); });
    var bench = byId[DATA.meta.benchmark];
    var out = [];
    if (rows.length > 1) {
      out.push(label(rows[0].id) + " is the strongest " + noun + " right now (#" + rows[0].rank_all + " of all " + DATA.ranking.rows.length +
        " instruments the system tracks) and " + label(rows[rows.length - 1].id) + " the weakest (#" + rows[rows.length - 1].rank_all + ").");
      out.push(up.length + " of " + rows.length + (up.length === 1 ? " is" : " are") + " in an uptrend" + (cands.length ? ", and " + listText(cands) + (cands.length > 1 ? " are" : " is") + " in the system's top five." : ", and none is in the system's top five."));
    } else {
      out.push(label(rows[0].id) + " ranks #" + rows[0].rank_all + " of " + DATA.ranking.rows.length + " with momentum " + pct(rows[0].momentum, 0) +
        (rows[0].trend_ok ? ", in an uptrend" : ", below its trend filter") + (cands.length ? " and in the top five." : "."));
    }
    if (bench && bench.ret_12m !== null && bench.ret_12m !== undefined) {
      var beat = rows.filter(function (r) { return r.ret_12m !== null && r.ret_12m > bench.ret_12m; }).map(function (r) { return label(r.id); });
      out.push(beat.length ? "Over twelve months in PLN, " + (beat.length === rows.length && rows.length > 2 ? "all of them" : listText(beat)) + " beat the S&P 500 (" + pct(bench.ret_12m, 0) + ")."
        : "Over twelve months in PLN, none beat the S&P 500 (" + pct(bench.ret_12m, 0) + ").");
    }
    return out;
  }

  /* The safe cash rate (page_data.cash): "5.03% gross, 4.07% after tax, since 6 Dec 2026". */
  function cash() { return (DATA.page_data || {}).cash || null; }
  function cashText() {
    var c = cash(), cur = c && c.current;
    if (!cur) { return "rate not set"; }
    return num(cur.rate, 2) + "% a year gross, " + num(cur.net, 2) + "% after the 19% tax, set " + date(cur.from);
  }
  function cashStale() {
    var c = cash(), cur = c && c.current;
    if (!c) { return null; }
    if (!cur) { return "The safe cash rate has not been set."; }
    return cur.stale ? "The safe cash rate was last updated " + cur.age_days + " days ago (" + date(cur.from) + "); deposit offers may have changed." : null;
  }
  /* Purpose and disclosures (page_data.disclosure). The zones and levels on this site are the
     author's own calculations; EU rules on investment recommendations want author, date, basis
     and conflicts of interest stated next to them, not only on a separate page. */
  function disclosure() { return (DATA.page_data || {}).disclosure || null; }
  function authorText() {
    var d = disclosure() || {};
    return d.author ? d.author + (d.role ? ", " + d.role : "") : "the author of this site" + (d.role ? ", an " + d.role : "");
  }
  function holdingsText() {
    var d = disclosure() || {};
    return d.holdings && d.holdings.length ? "The author holds " + listText(d.holdings) + " (amounts not disclosed)." : "";
  }
  function disclosureText(asOf) {
    return "Buy and sell zones and levels on this site are statistical calculations by " + authorText() + ", made for the author's own use" +
      (asOf ? ", produced from data as of " + date(asOf) : "") + ", following the published method (see About). " +
      "They are general analysis, not personal investment advice and not an offer. " + holdingsText();
  }
  function disclosureLine(asOf) {
    return h("p", { class: "note disclosure", text: disclosureText(asOf) });
  }
  function startTakeaway() {
    var r = DATA.regime, top = DATA.ranking.top_n;
    var state = STATE_LABELS[r.state] || "unknown";
    var against = r.components.filter(function (c) { return c.value === 0; }).map(function (c) { return (COMPONENTS[c.name] || c.name).toLowerCase(); });
    var moved = r.previous && r.previous.state !== r.state;
    var MOOD = { risk_on: "supportive", neutral: "mixed", risk_off: "unfavourable" };
    var first = "The backdrop for stocks is " + (MOOD[r.state] || "unclear") + " (" + state.toLowerCase() + ", " + num(r.score, 0) + " of 100)" +
      (moved ? (r.previous.score < r.score ? ", better than " : ", worse than ") + "a week ago, when it was " + STATE_LABELS[r.previous.state].toLowerCase() : "") + ".";
    var second = against.length ? "What holds it back: " + listText(against) + "." : "Every gauge supports stocks.";
    var cands = DATA.ranking.rows.filter(function (row) { return row.rank_eligible !== null && row.rank_eligible <= top; })
      .map(function (row) { return label(row.id); });
    var leaders = DATA.ranking.rows.filter(function (row) { return row.rank_eligible !== null && row.rank_eligible <= top; });
    var defensive = leaders.filter(function (row) { return ["staples", "health", "utilities", "gold", "us_long_bonds", "eur_cash"].indexOf(row.id) >= 0; }).length;
    var third = cands.length ? "Strongest for a Polish investor right now: " + listText(cands) +
      (defensive >= Math.ceil(leaders.length / 2) ? ", mostly defensive sectors, which usually means the market is cautious." : ".") : "No instrument is in an uptrend.";
    var c = cash(), cashLine = c && c.current ? "The bar to clear: safe cash pays " + num(c.current.rate, 2) + "% a year (" + num(c.current.net, 2) + "% after tax)." : "";
    return takeaway([first, second, third, cashLine,
      "Read this as a weather report, not a trade list: in the 2019–2026 test the full system lost to simply holding MSCI World."], r.date);
  }

  function renderStart() {
    var macroCard = macroChartCard();
    return [startTakeaway(), heroCard(), regimeChartCard(), tilesCard(function (key) { macroCard.pick(key); }), macroCard, rankingCard(), setupsCard()];
  }

  /* ---------- shared: series lookup, generic cards ---------- */

  var CORE_SOURCES = { sp500: "Yahoo Finance", net_liquidity: "FRED", T10Y2Y: "FRED", ICSA: "FRED", hy_proxy: "Yahoo Finance",
    BAMLH0A0HYM2: "FRED (ICE BofA)", dxy: "Yahoo Finance", vix: "Cboe via Yahoo Finance", vix3m: "Cboe via Yahoo Finance", breadth_share: "Yahoo Finance" };
  var SERIES_SLOTS = 8;
  function seriesColor(index) { return css("--series-" + (index % SERIES_SLOTS + 1)); }

  /* Weekly series by key: first the macro frame, then the display-only block. */
  function series(key) {
    var block = DATA.macro[key] ? DATA.macro : (DATA.display && DATA.display[key] ? DATA.display : null);
    if (!block) { return null; }
    var meta = (DATA.display_meta && DATA.display_meta[key]) || {};
    return { key: key, dates: block.dates, values: block[key], name: (SERIES[key] && SERIES[key].label) || meta.name || key, unit: meta.unit || "",
      source: CORE_SOURCES[key] || meta.source || "" };
  }
  /* [[iso, value], ...] from the first non-null value on; scale is optional. */
  function points(dates, values, scale) {
    var out = [], started = false;
    for (var i = 0; i < dates.length; i++) {
      var v = values[i];
      if (v === null || v === undefined) { if (started) { out.push([dates[i], null]); } continue; }
      started = true;
      out.push([dates[i], scale ? v * scale : v]);
    }
    return out;
  }
  function recessionAreas(firstIso) {
    return DATA.recessions.filter(function (r) { return r[1] >= firstIso; }).map(function (r) {
      return [{ xAxis: r[0] < firstIso ? firstIso : r[0], itemStyle: { color: css("--recession") } }, { xAxis: r[1] }];
    });
  }

  /* One plot, one y-axis: range buttons, optional log switch, recession shading,
     horizontal threshold lines and zones, vertical event lines, hover readout.
     spec = { title, sub, note, id, tall, range, dec, unit,
              series: [{ name, data: [[iso, v]], color, width, dashed, step, dec, unit }],
              log: true|false (offer the switch, initial value) | undefined (no switch),
              recessions: bool, zero: bool,
              lines:  [{ value, label }],                 horizontal thresholds
              zones:  [{ from, to, color, label }],       horizontal value zones
              spans:  [{ from, to, color }], spanLabel,   shaded periods
              events: [{ date, label }] }                 vertical markers */
  function timeChartCard(spec) {
    var list = (spec.series || []).filter(function (item) { return item.data && item.data.length; });
    var st = { range: spec.range || "max", log: spec.log === true };
    var node = h("div", { class: "chart" + (spec.tall === false ? "" : " tall"), role: "img", "aria-label": spec.title });
    var controls = h("div", { class: "controls" });
    var legend = h("div", { class: "legend" });
    var sources = [];
    list.forEach(function (item) { if (item.source && sources.indexOf(item.source) < 0) { sources.push(item.source); } });
    if (spec.source) { sources = [spec.source]; }
    if (sources.length && spec.recessions) { sources.push("NBER (recessions)"); }
    var card = h("section", { class: "card", id: spec.id || null, "data-source": sources.length ? sources.join(", ") : null }, [
      h("div", { class: "card-head" }, [h("h2", { text: spec.title }), spec.sub ? h("span", { class: "sub num", text: spec.sub }) : null]),
      controls, legend, node, spec.note ? h("p", { class: "note", text: spec.note }) : null
    ]);
    if (!list.length) {
      node.replaceWith(h("p", { class: "sub", text: "No data for this chart." }));
      return card;
    }
    var firstIso = list.map(function (item) { return item.data[0][0]; }).sort()[0];
    var lastIso = list.map(function (item) { return item.data[item.data.length - 1][0]; }).sort().pop();
    var chart = null;

    function draw() {
      var colors = list.map(function (item, i) { return item.color || seriesColor(i); });
      controls.replaceChildren(
        segmented(RANGES, st.range, function (r) { st.range = r; draw(); }, "Range"),
        spec.log === undefined ? document.createTextNode("") : h("label", { class: "toggle" }, [
          h("input", { type: "checkbox", checked: st.log, onchange: function (e) { st.log = e.target.checked; draw(); } }),
          "log scale"
        ])
      );
      var keys = list.map(function (item, i) {
        return h("span", {}, [h("i", { class: "key-line", style: "background:" + colors[i] }), item.name]);
      });
      (spec.zones || []).forEach(function (zone) {
        if (zone.label) { keys.push(h("span", {}, [h("i", { class: "key-box", style: "background:" + zone.color }), zone.label])); }
      });
      if (spec.spans && spec.spans.length && spec.spanLabel) {
        keys.push(h("span", {}, [h("i", { class: "key-box", style: "background:" + (spec.spans[0].color || css("--accent")) }), spec.spanLabel]));
      }
      if (spec.recessions && DATA.recessions.length) { keys.push(h("span", {}, [h("i", { class: "key-box rec" }), "US recessions (NBER)"])); }
      legend.replaceChildren.apply(legend, keys);

      if (chart) { dropChart(chart); }
      chart = makeChart(node);
      var opt = chartBase();
      opt.grid = { left: 56, right: 70, top: 22, bottom: 50 };
      opt.xAxis = timeAxis();
      opt.yAxis = st.log ? Object.assign(valueAxis(), { type: "log", logBase: 10, minorSplitLine: { show: false } }) : valueAxis();
      opt.dataZoom = zoom([0], true);
      opt.tooltip.formatter = function (params) {
        var iso = echarts.format.formatTime("yyyy-MM-dd", params[0].value[0]);
        return tooltipRows(date(iso), params.map(function (p) {
          var item = list[p.seriesIndex] || {};
          var dec = item.dec !== undefined ? item.dec : (spec.dec !== undefined ? spec.dec : 2);
          var unit = item.unit !== undefined ? item.unit : (spec.unit || "");
          return { name: p.seriesName, color: p.color, value: num(p.value[1], dec) + (unit ? " " + unit : "") };
        }));
      };
      var areas = spec.recessions ? recessionAreas(firstIso) : [];
      (spec.spans || []).forEach(function (span) {
        areas.push([{ xAxis: span.from, itemStyle: { color: alpha(span.color || css("--accent"), 0.16) } }, { xAxis: span.to }]);
      });
      (spec.zones || []).forEach(function (zone) {
        var bottom = { yAxis: zone.from === null || zone.from === undefined ? "min" : zone.from,
          itemStyle: { color: alpha(zone.color, 0.14) } };
        var top = { yAxis: zone.to === null || zone.to === undefined ? "max" : zone.to };
        areas.push([bottom, top]);
      });
      var marks = [];
      if (spec.zero) { marks.push({ yAxis: 0, label: { show: false }, lineStyle: { color: css("--ink-2"), width: 1, type: "solid" } }); }
      (spec.lines || []).forEach(function (line) {
        marks.push({ yAxis: line.value, lineStyle: { type: "dashed" },
          label: { show: !!line.label, formatter: line.label || "", position: "insideEndTop", color: css("--muted"), fontSize: 10 } });
      });
      (spec.events || []).forEach(function (event) {
        marks.push({ xAxis: event.date, lineStyle: { type: "dotted" },
          label: { show: !!event.label, formatter: event.label || "", position: "end", color: css("--muted"), fontSize: 10 } });
      });
      opt.series = list.map(function (item, i) {
        var one = {
          name: item.name, type: "line", data: item.data, showSymbol: false, connectNulls: true,
          step: item.step ? "end" : undefined,
          lineStyle: { width: item.width || (i === 0 ? 2.2 : 1.8), color: colors[i], type: item.dashed ? "dashed" : "solid" },
          itemStyle: { color: colors[i] },
          labelLayout: { moveOverlap: "shiftY" }
        };
        if (item.tag !== false) {
          var dec = item.dec !== undefined ? item.dec : (spec.dec !== undefined ? spec.dec : 2);
          var unit = item.unit !== undefined ? item.unit : (spec.unit || "");
          one.endLabel = endTag(colors[i], function (v) { return num(v, dec) + (unit === "%" ? "%" : ""); });
        }
        if (i === 0) {
          one.markArea = { silent: true, data: areas };
          one.markLine = { silent: true, symbol: "none", lineStyle: { color: css("--muted"), width: 1 }, data: marks };
        }
        var own = (spec.notes || []).filter(function (n) { return (n.series || 0) === i; });
        if (own.length) { one.markPoint = noteMarks(item.data, own); }
        return one;
      });
      chart.setOption(opt);
      chart.dispatchAction({ type: "dataZoom", startValue: rangeStart(st.range, lastIso, firstIso), endValue: lastIso });
      if (card.isConnected && DATA) { addFigureFeet(); }
    }
    card.afterMount = draw;
    return card;
  }

  /* Distribution of outcomes after an event against ordinary weeks (audit VIS-15).
     One row per horizon: every episode as a dot, the episodes' median as a diamond, and
     the spread of what followed any week as a box (middle half) with whiskers (80%).
     spec = { rows: [{ label, values: [{ value, name }], base: { p10, p25, median, p75, p90 } }],
              eventLabel, baseLabel, height }. Returns a node; call node.afterMount() once it is in the page. */
  /* Quantiles as pandas computes them (linear between ranks): { n, p10, p25, median, p75, p90 }. */
  function quantiles(values) {
    var v = (values || []).filter(function (x) { return x !== null && x !== undefined; }).sort(function (a, b) { return a - b; });
    function q(p) {
      if (!v.length) { return null; }
      var pos = (v.length - 1) * p, lo = Math.floor(pos), hi = Math.ceil(pos);
      return v[lo] + (v[hi] - v[lo]) * (pos - lo);
    }
    return { n: v.length, p10: q(0.1), p25: q(0.25), median: q(0.5), p75: q(0.75), p90: q(0.9) };
  }
  function outcomeDots(spec) {
    var rows = (spec.rows || []).filter(function (r) { return (r.values || []).some(function (v) { return v.value !== null && v.value !== undefined; }); });
    var node = h("div", { class: "chart dots", role: "img", "aria-label": spec.ariaLabel || "Outcomes after each episode against ordinary weeks",
      style: "height:" + (spec.height || Math.max(150, 70 + rows.length * 62)) + "px" });
    var legend = h("div", { class: "legend" }, [
      h("span", {}, [h("i", { class: "key-dot" }), spec.eventLabel || "each episode"]),
      h("span", {}, [h("i", { class: "key-diamond" }), "median of the episodes"]),
      h("span", {}, [h("i", { class: "key-box", style: "background:" + css("--bench") }), spec.baseLabel || "any week: middle half (box) and 80% (whiskers)"])
    ]);
    var wrap = h("div", { class: "dots-wrap" }, [legend, node]);
    if (!rows.length) { return h("p", { class: "sub", text: "No completed episode to plot yet." }); }
    wrap.afterMount = function () {
      var chart = makeChart(node), dot = css("--series-1"), base = css("--bench");
      var labels = rows.map(function (r) { return r.label; });
      var opt = chartBase();
      opt.grid = { left: 8, right: 24, top: 10, bottom: 34, containLabel: true };
      opt.tooltip.trigger = "item";
      opt.tooltip.formatter = function (p) {
        if (p.seriesType === "boxplot") {
          var b = rows[p.dataIndex].base;
          return tooltipRows(labels[p.dataIndex] + ", any week (" + b.n + " weeks)", [
            { name: "10% of weeks below", color: base, value: pct(b.p10) }, { name: "a quarter below", color: base, value: pct(b.p25) },
            { name: "median", color: base, value: pct(b.median) }, { name: "a quarter above", color: base, value: pct(b.p75) },
            { name: "10% above", color: base, value: pct(b.p90) }]);
        }
        var d = p.data || {};
        return tooltipRows(labels[d.row] || "", [{ name: d.name || "", color: p.color, value: pct(d.value[0]) }]);
      };
      opt.xAxis = valueAxis({ scale: false, axisLabel: { color: css("--muted"), fontSize: 12, hideOverlap: true, formatter: function (v) { return pct(v, 0); } },
        splitNumber: node.clientWidth < 560 ? 4 : 8 });
      opt.yAxis = { type: "category", data: labels, inverse: true, axisLine: { lineStyle: { color: css("--ink-2") } }, axisTick: { show: false },
        axisLabel: { color: css("--ink-2"), fontSize: 12 }, splitLine: { show: false } };
      var boxes = rows.map(function (r) {
        var b = r.base || {};
        return [b.p10, b.p25, b.median, b.p75, b.p90].some(function (v) { return v === null || v === undefined; }) ? "-" : [b.p10, b.p25, b.median, b.p75, b.p90];
      });
      var points = [], medians = [];
      rows.forEach(function (r, i) {
        var known = r.values.filter(function (v) { return v.value !== null && v.value !== undefined; });
        known.forEach(function (v, k) {
          // Deterministic vertical jitter so equal values do not hide each other.
          points.push({ value: [v.value, i], name: v.name, row: i, symbolOffset: [0, ((k % 5) - 2) * 4] });
        });
        var sorted = known.map(function (v) { return v.value; }).sort(function (a, b) { return a - b; });
        var mid = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
        medians.push({ value: [mid, i], name: "median of " + sorted.length + " episodes", row: i });
      });
      opt.series = [
        { type: "boxplot", data: boxes, boxWidth: [14, 18], itemStyle: { color: alpha(base, 0.28), borderColor: base, borderWidth: 1.2 }, z: 1,
          markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: css("--ink-2"), width: 1, type: "solid" }, data: [{ xAxis: 0 }] } },
        { type: "scatter", name: "episode", data: points, symbolSize: 8, z: 3,
          itemStyle: { color: alpha(dot, 0.55), borderColor: dot, borderWidth: 1 } },
        { type: "scatter", name: "median", data: medians, symbol: "diamond", symbolSize: 15, z: 4,
          itemStyle: { color: css("--series-2"), borderColor: css("--surface"), borderWidth: 1.5 } }
      ];
      chart.setOption(opt);
    };
    return wrap;
  }

  /* Heatmap of returns against one benchmark, in percentage points (audit VIS-03).
     ids = universe ids, benchmark = universe id; reads ret_1m..ret_12m from the ranking rows. */
  var HEAT_WINDOWS = [["ret_1m", "1M"], ["ret_3m", "3M"], ["ret_6m", "6M"], ["ret_12m", "12M"]];
  function relativeHeatmapCard(ids, benchmark, options) {
    options = options || {};
    var byId = {};
    ((DATA.ranking || {}).rows || []).forEach(function (r) { byId[r.id] = r; });
    var bench = byId[benchmark];
    var list = ids.filter(function (id) { return byId[id] && id !== benchmark; });
    if (!bench || !list.length) { return null; }
    function gap(id, key) {
      var a = byId[id][key], b = bench[key];
      return a === null || a === undefined || b === null || b === undefined ? null : (a - b) * 100;
    }
    // Sort by the 12-month gap, strongest first; that is the order a reader scans.
    list.sort(function (x, y) { return (gap(y, "ret_12m") || -1e9) - (gap(x, "ret_12m") || -1e9); });
    var cells = [], maxAbs = 0;
    list.forEach(function (id, row) {
      HEAT_WINDOWS.forEach(function (w, col) {
        var g = gap(id, w[0]);
        if (g !== null) { maxAbs = Math.max(maxAbs, Math.abs(g)); }
        cells.push(g === null ? [col, row, "-"] : { value: [col, row, Math.round(g * 10) / 10] });
      });
    });
    var limit = Math.max(5, Math.ceil(maxAbs / 5) * 5);
    var lead = list[0], leadGap = gap(lead, "ret_12m"), last = list[list.length - 1], lastGap = gap(last, "ret_12m");
    var title = options.title || (leadGap === null ? "Returns against " + label(benchmark)
      : label(lead) + (leadGap >= 0 ? " leads " : " trails ") + label(benchmark) + " by " + num(Math.abs(leadGap), 0) + " pts over 12 months" +
        (lastGap !== null && lastGap < 0 ? "; " + label(last) + " trails by " + num(-lastGap, 0) : ""));
    var node = h("div", { class: "chart", role: "img", "aria-label": title, style: "height:" + (90 + list.length * 30) + "px" });
    var card = h("section", { class: "card", id: options.id || null, "data-source": "Yahoo Finance (UCITS ETF closes), converted to PLN" }, [
      h("div", { class: "card-head" }, [h("h2", { text: title }),
        h("span", { class: "sub", text: "Return minus the " + label(benchmark) + " return, percentage points, in PLN · as of " + date((DATA.ranking || {}).date) })]),
      node,
      h("p", { class: "note", text: options.note || ("What it tells us: which of these have been beating " + label(benchmark) +
        " and over which horizon, in one picture. Blue: ahead of " + label(benchmark) + ", red: behind; the number is the gap in percentage points. " +
        "Windows are 21, 63, 126 and 252 sessions to the latest close, the same returns as in the ranking table. A pattern here is description, not a forecast: " +
        "the backtest found no reliable edge in following it.") })
    ]);
    card.afterMount = function () {
      var chart = makeChart(node);
      var opt = chartBase();
      opt.grid = { left: 150, right: 20, top: 30, bottom: 44 };
      opt.tooltip.trigger = "item";
      opt.tooltip.axisPointer = { type: "none" };
      opt.tooltip.formatter = function (p) {
        var id = list[p.value[1]], w = HEAT_WINDOWS[p.value[0]];
        return tooltipRows(label(id) + ", " + w[1], [
          { name: label(id), color: css("--series-1"), value: pct(byId[id][w[0]]) },
          { name: label(benchmark), color: css("--bench"), value: pct(bench[w[0]]) },
          { name: "gap", color: css("--ink"), value: p.value[2] === "-" ? "–" : signed(p.value[2], 1) + " pts" }]);
      };
      opt.xAxis = { type: "category", position: "top", data: HEAT_WINDOWS.map(function (w) { return w[1]; }), axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: css("--ink-2"), fontSize: 12, fontWeight: 600 }, splitArea: { show: false } };
      opt.yAxis = { type: "category", data: list.map(label), inverse: true, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: css("--ink-2"), fontSize: 12 } };
      opt.visualMap = { min: -limit, max: limit, calculable: false, orient: "horizontal", left: "center", bottom: 4, itemHeight: 140, itemWidth: 10,
        text: ["+" + limit + " pts", "−" + limit + " pts"], textStyle: { color: css("--muted"), fontSize: 11 },
        inRange: { color: [css("--series-2"), css("--surface"), css("--series-1")] } };
      // Strong cells are dark in both themes: their number is written in white.
      cells.forEach(function (c) { if (c.value && Math.abs(c.value[2]) > limit * 0.55) { c.label = { color: "#ffffff" }; } });
      opt.series = [{ type: "heatmap", data: cells, itemStyle: { borderColor: css("--page"), borderWidth: 2 },
        label: { show: true, fontSize: 11, color: css("--ink"), formatter: function (p) { return p.value[2] === "-" ? "–" : Math.round(p.value[2]) === 0 ? "0" : signed(p.value[2], 0); } } }];
      chart.setOption(opt);
      if (card.isConnected && DATA) { addFigureFeet(); }
    };
    return card;
  }

  /* Read-only stat tiles. items = [{ name, value, detail, status: "pos"|"neg"|"na", statusText, spark: [..] }] */
  function statTiles(items) {
    var grid = h("div", { class: "tiles" });
    items.forEach(function (item) {
      grid.appendChild(h("div", { class: "tile static" }, [
        h("span", { class: "tile-name", text: item.name }),
        h("span", { class: "tile-value num", text: item.value }),
        item.detail ? h("span", { class: "tile-change num", text: item.detail }) : null,
        item.spark ? spark(item.spark) : null,
        item.statusText ? h("span", { class: "tile-status " + (item.status || "na"), text: item.statusText }) : null
      ]));
    });
    return grid;
  }

  /* columns = [{ label, left: bool }], rows = [[cell, ...]]; a cell is a string
     or { text, cls }. Numbers must already be formatted (num, pct, date). */
  function dataTable(columns, rows) {
    var table = h("table");
    table.appendChild(h("thead", {}, [h("tr", {}, columns.map(function (c) {
      return h("th", { class: c.left ? "left" : null, text: c.label });
    }))]));
    var body = h("tbody");
    rows.forEach(function (row) {
      body.appendChild(h("tr", {}, row.map(function (cell, i) {
        var text = cell !== null && typeof cell === "object" ? cell.text : cell;
        var cls = (columns[i] && columns[i].left ? "left " : "num ") + (cell !== null && typeof cell === "object" && cell.cls ? cell.cls : "");
        return h("td", { class: cls.trim(), text: text === null || text === undefined ? "–" : String(text) });
      })));
    });
    table.appendChild(body);
    return h("div", { class: "table-wrap" }, [table]);
  }

  /* ---------- shared: one page per universe bucket ---------- */

  /* Ranking table plus one small chart per instrument against the benchmark.
     options = { title, noun, ids } ; ids replaces the bucket's members (an industry page).
     Returns the list of cards, so a page can add its own. */
  /* "Commodities: Commodity basket leads, Uranium lags; 1 of 6 in an uptrend". */
  function rankingHeadline(head, rows, noun) {
    if (rows.length < 2) { return head; }
    var up = rows.filter(function (r) { return r.trend_ok; }).length;
    return head + ": " + label(rows[0].id) + " leads, " + label(rows[rows.length - 1].id) + " lags; " + up + " of " + rows.length + " in an uptrend";
  }
  function bucketPage(bucket, options) {
    options = options || {};
    var title = options.title || BUCKETS[bucket] || bucket, noun = options.noun || "instrument";
    var ids = options.ids || DATA.pages[bucket] || [], bench = DATA.meta.benchmark, P = DATA.prices;
    var rowsById = {};
    DATA.ranking.rows.forEach(function (r) { rowsById[r.id] = r; });
    var rows = ids.map(function (id) { return rowsById[id]; }).filter(Boolean)
      .sort(function (a, b) { return (b.momentum === null ? -9 : b.momentum) - (a.momentum === null ? -9 : a.momentum); });
    var lastIso = P.dates[P.dates.length - 1];
    var grid = h("div", { class: "multiples" });
    var seg = h("div");
    var minis = [];
    if (!state.bucketRange[bucket]) { state.bucketRange[bucket] = "3"; }
    var tableHead = options.tableTitle || title;

    var chartTitle = h("h2", { text: title + " against the S&P 500" });
    var beat = 0, compared = 0;
    var RANGE_WORDS = { "1": "one year", "3": "three years", "5": "five years", "10": "ten years", max: "the whole history" };
    function build() {
      minis.forEach(dropChart);
      minis = [];
      grid.replaceChildren();
      beat = 0; compared = 0;
      var from = rangeStart(state.bucketRange[bucket], lastIso, P.dates[0]);
      rows.forEach(function (row) {
        var a = P[row.id], b = row.id === bench ? null : (P[bench] || null), start = -1;
        for (var i = 0; i < P.dates.length; i++) {
          if (P.dates[i] >= from && a[i] !== null && (!b || b[i] !== null)) { start = i; break; }
        }
        var head = h("div", { class: "mini-head" }, [h("b", { text: label(row.id) })]);
        var node = h("div", { class: "chart", role: "img", "aria-label": label(row.id) + (b ? " against the S&P 500" : "") });
        grid.appendChild(h("div", { class: "mini" }, [head, node]));
        if (start < 0) { head.appendChild(h("span", { class: "sub", text: "no data" })); return; }
        var sa = [], sb = [];
        for (var j = start; j < P.dates.length; j++) {
          sa.push([P.dates[j], a[j] === null ? null : a[j] / a[start] * 100]);
          if (b) { sb.push([P.dates[j], b[j] === null ? null : b[j] / b[start] * 100]); }
        }
        var ra = lastValue(a) / a[start] - 1;
        if (b) { compared += 1; if (ra > lastValue(b) / b[start] - 1) { beat += 1; } }
        head.appendChild(h("span", { class: "num" }, [
          h("span", { class: tone(ra), text: pct(ra, 0) }),
          b ? h("span", { class: "sub", text: " · S&P " + pct(lastValue(b) / b[start] - 1, 0) }) : null
        ]));
        var chart = makeChart(node);
        minis.push(chart);
        var opt = chartBase();
        opt.grid = { left: 34, right: 8, top: 8, bottom: 22 };
        opt.xAxis = timeAxis({ splitNumber: 3 });
        opt.yAxis = valueAxis({ splitNumber: 3 });
        opt.tooltip.formatter = function (params) {
          var iso = echarts.format.formatTime("yyyy-MM-dd", params[0].value[0]);
          return tooltipRows(date(iso), params.map(function (p) {
            return { name: p.seriesName, color: p.color, value: num(p.value[1], 0) };
          }));
        };
        opt.series = [
          { name: label(row.id), type: "line", data: sa, showSymbol: false, connectNulls: true, z: 3,
            lineStyle: { width: 1.8, color: css("--accent") }, itemStyle: { color: css("--accent") } }
        ];
        if (b) {
          opt.series.push({ name: "S&P 500", type: "line", data: sb, showSymbol: false, connectNulls: true, z: 2,
            lineStyle: { width: 1.2, color: css("--bench") }, itemStyle: { color: css("--bench") } });
        }
        chart.setOption(opt);
      });
    }
    function setRange(range) {
      state.bucketRange[bucket] = range;
      seg.replaceChildren(segmented(RANGES.filter(function (r) { return r[0] !== "10"; }), range, setRange, "Range"));
      build();
      if (compared) {
        chartTitle.textContent = beat + " of " + compared + " beat the S&P 500 over " + (RANGE_WORDS[range] || "this range") + ", in złoty";
      }
    }
    var chartsCard = h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [chartTitle, seg]),
      h("div", { class: "legend" }, [
        h("span", {}, [h("i", { class: "key-line" }), noun]),
        h("span", {}, [h("i", { class: "key-line bench" }), "S&P 500"]),
        h("span", { text: "100 = start of range, prices in PLN" })
      ]),
      grid,
      h("p", { class: "note", text: "What it tells us: whether each instrument has done better or worse than the S&P 500 over the chosen range, in PLN. " +
        "When the coloured line ends above the grey one, the instrument beat the market." })
    ]);
    chartsCard.afterMount = function () { setRange(state.bucketRange[bucket]); };
    var tableCard = h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h(options.ids ? "h2" : "h1", { text: rankingHeadline(tableHead, rows, noun) }),
        h("span", { class: "sub", text: "Sorted by momentum · " + date(DATA.ranking.date) })]),
      h("p", { class: "note", text: "Column # is the rank among all " + DATA.ranking.rows.length +
        " instruments. Highlighted: candidates in the top five. What it tells us: which of these are leading and whether they are in an uptrend. " +
        "Momentum is the average of the 3, 6 and 12-month returns in złoty; trend ✓ means the price is above its 200-day average; the last column is the past year." }),
      rows.length ? rankingTable(rows, true) : h("p", { class: "sub", text: "No instruments in this group." })
    ]);
    return [tableCard, chartsCard];
  }

  /* ---------- pages and routing ---------- */

  var PAGES = [];
  var OLD_ROUTES = { makro: "macro", branze: "industries", sektory: "industries", regiony: "regions", surowce: "commodities",
    obligacje: "bonds", krypto: "crypto", papier: "paper" };
  /* A page module calls MTF.registerPage(route, title, order, render, options).
     render() returns a list of cards; a card may carry afterMount().
     options.parent = route of a page in the menu: the page is reached by a button
     on that page, is left out of the menu and marks the parent as current. */
  function registerPage(route, title, order, renderPage, options) {
    PAGES = PAGES.filter(function (p) { return p.route !== route; });
    PAGES.push({ route: route, title: title, order: order, render: renderPage, parent: (options || {}).parent || null });
    PAGES.sort(function (a, b) { return a.order - b.order; });
  }
  function soonCard(title, text) {
    return h("section", { class: "card" }, [h("div", { class: "card-head" }, [h("h1", { text: title })]),
      h("p", { class: "sub", text: text || "Page in preparation." })]);
  }
  registerPage("start", "Start", 0, renderStart);

  function buildNav() {
    var nav = document.querySelector(".nav");
    nav.replaceChildren.apply(nav, PAGES.filter(function (p) { return !p.parent; }).map(function (p) {
      return h("a", { href: "#" + p.route, "data-route": p.route, text: p.title });
    }));
  }


  /* ---------- figures: source line and a 16:9 picture for video ---------- */

  /* Default sources per page; a card overrides with data-source. */
  var PAGE_SOURCES = {
    start: "FRED, Yahoo Finance, Cboe, NBER (recessions)",
    macro: "FRED, Yahoo Finance, Cboe, NBS via DBnomics, NBER (recessions)",
    industries: "Yahoo Finance (total return), FRED, NBER",
    regions: "Yahoo Finance, NBP (PLN rates)",
    commodities: "Yahoo Finance, FRED",
    bonds: "FRED, Polish bank deposit rates (own survey)",
    crypto: "Coinbase, Coin Metrics Community, alternative.me, SoSoValue",
    paper: "Own paper test; prices from Yahoo Finance",
    calls: "Named authors' own videos and posts"
  };
  var SITE_URL = "sebastianpoplawski.github.io/macro-dashboard";
  function pageSource(route) {
    if (PAGE_SOURCES[route]) { return PAGE_SOURCES[route]; }
    if (route.indexOf("industry-") === 0) { return PAGE_SOURCES.industries; }
    return "";
  }
  function figureTitle(card) {
    var head = card.querySelector("h1, h2");
    return head ? head.textContent.trim() : "";
  }
  /* After a page is mounted: a source line and a download button under every chart. */
  function addFigureFeet(route) {
    route = route || (location.hash || "#start").slice(1);
    app.querySelectorAll(".card").forEach(function (card) {
      card.querySelectorAll(".chart").forEach(function (node) {
        if (node.closest(".mini") || (node.nextElementSibling && node.nextElementSibling.classList.contains("fig-foot"))) { return; }
        var source = card.getAttribute("data-source") || pageSource(route);
        var asOf = card.getAttribute("data-asof") || DATA.meta.as_of;
        var text = (source ? "Source: " + source + ". " : "") + "Data to " + date(asOf) + ".";
        var button = h("button", { type: "button", class: "fig-save", title: "Download this chart as a 1920×1080 picture",
          onclick: function () { exportFigure(card, node, text); } }, ["⤓ 16:9 picture"]);
        node.insertAdjacentElement("afterend", h("div", { class: "fig-foot" }, [h("span", { text: text }), button]));
      });
    });
  }
  function wrapLines(ctx, text, width) {
    var words = text.split(" "), lines = [], line = "";
    words.forEach(function (w) {
      var test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > width && line) { lines.push(line); line = w; } else { line = test; }
    });
    if (line) { lines.push(line); }
    return lines;
  }
  /* A 1920x1080 picture of one chart: kicker, headline, subtitle, legend, the chart
     re-drawn at video size, and source, author and address at the bottom. */
  function exportFigure(card, node, sourceText) {
    var chart = echarts.getInstanceByDom(node);
    if (!chart) { return; }
    var W = 1920, H = 1080, PAD = 84, S = 1.6;
    var page = css("--page"), ink = css("--ink"), ink2 = css("--ink-2"), muted = css("--muted"), accent = css("--series-2");
    var serif = css("--serif"), sans = css("--font");
    var title = figureTitle(card);
    var subNode = card.querySelector(".card-head .sub");
    var sub = subNode ? subNode.textContent.trim() : "";
    var pageTitle = (document.querySelector('.nav a[aria-current="page"]') || {}).textContent || "";
    var legendItems = [];
    var legend = node.parentNode.querySelector(".legend");
    if (legend) {
      legend.querySelectorAll("span, label").forEach(function (span) {
        var key = span.querySelector("i");
        if (!key) { return; }
        var box = span.querySelector("input[type=checkbox]");
        if (box && !box.checked) { return; }
        var style = getComputedStyle(key);
        legendItems.push({ text: span.textContent.trim(), color: style.backgroundColor, box: key.classList.contains("key-box"), opacity: Number(style.opacity) || 1 });
      });
    }
    Promise.all([document.fonts.load("600 56px " + serif), document.fonts.load("400 26px " + sans), document.fonts.load("600 22px " + sans)]).catch(function () {}).then(function () {
      var canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      var ctx = canvas.getContext("2d");
      ctx.fillStyle = page; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = ink; ctx.fillRect(PAD, 56, W - 2 * PAD, 4);
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = accent; ctx.font = "600 22px " + sans;
      ctx.fillText(("Macro dashboard" + (pageTitle ? " · " + pageTitle : "")).toUpperCase().split("").join(String.fromCharCode(8202)), PAD, 104);
      var y = 172;
      ctx.fillStyle = ink; ctx.font = "600 58px " + serif;
      wrapLines(ctx, title, W - 2 * PAD).slice(0, 2).forEach(function (line) { ctx.fillText(line, PAD, y); y += 68; });
      if (sub) { ctx.fillStyle = ink2; ctx.font = "400 28px " + sans; ctx.fillText(sub, PAD, y + 2); y += 46; }
      if (legendItems.length) {
        var x = PAD; y += 8;
        ctx.font = "400 24px " + sans;
        legendItems.forEach(function (item) {
          var w = ctx.measureText(item.text).width + 70;
          if (x + w > W - PAD) { x = PAD; y += 38; }
          ctx.globalAlpha = item.opacity; ctx.fillStyle = item.color;
          if (item.box) { ctx.fillRect(x, y - 18, 22, 18); } else { ctx.fillRect(x, y - 11, 30, 5); }
          ctx.globalAlpha = 1; ctx.fillStyle = ink2;
          ctx.fillText(item.text, x + (item.box ? 32 : 40), y);
          x += w;
        });
        y += 22;
      }
      var footTop = H - 104;
      var plotTop = y + 10, plotH = footTop - 18 - plotTop, plotW = W - 2 * PAD;
      var tmp = document.createElement("div");
      tmp.style.cssText = "position:fixed;left:-10000px;top:0;width:" + Math.round(plotW / S) + "px;height:" + Math.round(plotH / S) + "px";
      document.body.appendChild(tmp);
      var copy = echarts.init(tmp, null, { renderer: "canvas", devicePixelRatio: S });
      var opt = chart.getOption();
      (opt.dataZoom || []).forEach(function (z) { if (z.type === "slider") { z.show = false; } });
      (opt.grid || []).forEach(function (g) { if (typeof g.bottom === "number" && g.bottom >= 40) { g.bottom -= 26; } });
      opt.animation = false;
      copy.setOption(opt);
      ctx.drawImage(copy.getRenderedCanvas({ pixelRatio: S, backgroundColor: "transparent" }), PAD, plotTop, plotW, plotH);
      copy.dispose(); tmp.remove();
      ctx.fillStyle = ink2; ctx.fillRect(PAD, footTop, W - 2 * PAD, 1.5);
      ctx.font = "400 22px " + sans; ctx.fillStyle = muted;
      wrapLines(ctx, sourceText, W - 2 * PAD - 760).slice(0, 2).forEach(function (line, i) { ctx.fillText(line, PAD, footTop + 38 + i * 30); });
      ctx.textAlign = "right";
      ctx.font = "600 22px " + sans; ctx.fillStyle = ink;
      ctx.fillText(authorText(), W - PAD, footTop + 38);
      ctx.font = "400 22px " + sans; ctx.fillStyle = ink2;
      ctx.fillText(SITE_URL, W - PAD, footTop + 68);
      var slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "chart";
      var link = document.createElement("a");
      link.download = slug + ".png";
      link.href = canvas.toDataURL("image/png");
      document.body.appendChild(link); link.click(); link.remove();
    });
  }

  function render() {
    if (!DATA) { return; }
    var route = (location.hash || "#start").slice(1);
    /* Addresses from the Polish version of the site keep working. */
    var renamed = OLD_ROUTES[route] || (route.indexOf("branza-") === 0 ? "industry-" + route.slice(7) : null);
    if (renamed) { location.replace("#" + renamed); return; }
    var page = PAGES.filter(function (p) { return p.route === route; })[0] || PAGES[0];
    disposeCharts();
    var cards;
    try {
      cards = page.render();
    } catch (error) {
      cards = [h("p", { class: "error", text: "Could not build the page “" + page.title + "” (" + error.message + ")." })];
    }
    var stale = cashStale();
    if (stale) { cards = [h("p", { class: "banner", text: stale })].concat(cards); }
    if (disclosure()) { cards = cards.concat([disclosureLine(DATA.meta.as_of)]); }
    app.replaceChildren.apply(app, cards);
    cards.forEach(function (card) { if (card.afterMount) { card.afterMount(); } });
    addFigureFeet(page.route);
    document.querySelectorAll(".nav a").forEach(function (a) {
      if (a.getAttribute("data-route") === (page.parent || page.route)) { a.setAttribute("aria-current", "page"); } else { a.removeAttribute("aria-current"); }
    });
    var m = DATA.meta;
    document.getElementById("foot-meta").textContent = "Data as of: " + date(m.as_of) + " · decision week: " +
      date(m.decision_date) + (m.built_at ? " · built: " + m.built_at.replace("T", " ").replace("Z", " UTC") : "");
  }

  window.addEventListener("hashchange", function () { render(); window.scrollTo(0, 0); });
  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { charts.forEach(function (c) { c.resize(); }); }, 120);
  });
  if (window.matchMedia) {
    var scheme = window.matchMedia("(prefers-color-scheme: dark)");
    if (scheme.addEventListener) { scheme.addEventListener("change", render); }
  }
  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  window.MTF = {
    get data() { return DATA; },
    state: state,
    registerPage: registerPage,
    takeaway: takeaway, listText: listText, cash: cash, cashText: cashText, cashStale: cashStale, percentile: percentile, groupSentences: groupSentences,
    shareBelow: shareBelow, historyText: historyText, standTitle: standTitle, lastRuns: lastRuns, STATE_MEANING: STATE_MEANING,
    // text and numbers
    h: h, css: css, alpha: alpha, num: num, pct: pct, signed: signed, date: date, label: label, tone: tone,
    lastValue: lastValue, yearsBefore: yearsBefore,
    NAMES: NAMES, BUCKETS: BUCKETS, SERIES: SERIES, STATE_LABELS: STATE_LABELS, COMPONENTS: COMPONENTS,
    // data access
    series: series, points: points,
    // chart primitives
    makeChart: makeChart, dropChart: dropChart, chartBase: chartBase, timeAxis: timeAxis, valueAxis: valueAxis,
    endTag: endTag, noteMarks: noteMarks, addFigureFeet: addFigureFeet, exportFigure: exportFigure,
    zoom: zoom, tooltipRows: tooltipRows, seriesColor: seriesColor, recessionAreas: recessionAreas,
    RANGES: RANGES, rangeStart: rangeStart, segmented: segmented, spark: spark,
    // ready-made cards
    timeChartCard: timeChartCard, statTiles: statTiles, outcomeDots: outcomeDots, quantiles: quantiles, relativeHeatmapCard: relativeHeatmapCard, dataTable: dataTable, rankingTable: rankingTable,
    bucketPage: bucketPage, setupsCard: setupsCard, soonCard: soonCard,
    disclosure: disclosure, disclosureText: disclosureText, authorText: authorText, holdingsText: holdingsText
  };

  function boot() {
    buildNav();
    var embedded = document.getElementById("site-data");
    var loader = embedded
      ? Promise.resolve(JSON.parse(embedded.textContent))
      : fetch("data/site.json", { cache: "no-store" }).then(function (r) {
          if (!r.ok) { throw new Error("HTTP " + r.status); }
          return r.json();
        });
    loader.then(function (data) {
      DATA = data;
      // Pages whose routes depend on the data (industry pages) register them here.
      (window.MTF.onData || []).forEach(function (hook) { hook(); });
      buildNav();
      render();
    }).catch(function (error) {
      app.replaceChildren(h("p", { class: "error", text: "Could not load the data (" + error.message + "). Refresh the page." }));
    });
  }
  // Page modules are loaded after this file and register before the document is ready.
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", boot); } else { boot(); }
})();
