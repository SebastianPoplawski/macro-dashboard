/* Macro: regime component status, long macro history with recession shading,
   and "every occurrence" tables. Page data from Python: MTF.data.page_data.macro
   (src/mtf/site/pages/macro.py). Every part renders only when its data exists. */
(function () {
  "use strict";
  var M = window.MTF, h = M.h;

  // Survives re-renders (theme switch, navigation): which series each selector card shows.
  var ui = { pick: {}, inversionMode: "start" };

  /* ---------- data helpers ---------- */

  function data() { return M.data; }
  function pageData() { return (data().page_data && data().page_data.macro) || {}; }
  function tables() { return pageData().tables || {}; }

  /* One chart line for series `key`, or null when the series is absent or empty. */
  function line(key, opts) {
    opts = opts || {};
    var s = M.series(key);
    if (!s || !s.values) { return null; }
    var pts = M.points(s.dates, s.values, opts.scale);
    if (!pts.length) { return null; }
    return { name: opts.name || s.name, data: pts, unit: opts.unit !== undefined ? opts.unit : s.unit,
      dec: opts.dec, color: opts.color, width: opts.width, dashed: opts.dashed, source: s.source };
  }
  function lines(list) { return list.filter(Boolean); }
  function firstDate(list) {
    var found = list.map(function (l) { return l.data[0][0]; }).sort()[0];
    return found ? M.date(found) : "–";
  }
  function lastOf(key, scale) {
    var s = M.series(key);
    if (!s || !s.values) { return null; }
    var v = M.lastValue(s.values);
    return v === null ? null : v * (scale || 1);
  }
  function years(weeks) { return Math.round(weeks / 52); }
  /* Headline that says where a series stands: "M2 grows 4.1% a year, lower than 70% of weeks since 1960". */
  function said(key, text, fallback, opts) {
    opts = opts || {};
    var s = M.series(key);
    if (!s || !s.values) { return fallback; }
    var v = M.lastValue(s.values);
    if (v === null) { return fallback; }
    var shown = v * (opts.scale || 1);
    var context = M.historyText(s.dates, s.values, v);
    return text.replace("{v}", (opts.signed ? M.signed(shown, opts.dec === undefined ? 1 : opts.dec) : M.num(shown, opts.dec === undefined ? 1 : opts.dec))) + (context ? ", " + context : "");
  }

  /* ---------- local layout helpers (the core has no section heading) ---------- */

  function sectionHead(title, text) {
    return h("div", { class: "card-head", style: "padding:12px 2px 0" }, [
      h("h2", { text: title, style: "font-size:19px" }), text ? h("span", { class: "sub", text: text }) : null
    ]);
  }

  /* A chart card with a series selector. options = [{ key, label, spec() -> timeChartCard spec | null }].
     Options whose spec has no data are dropped; returns null when none is left. */
  function selectorCard(id, options) {
    var avail = options.map(function (o) { return { key: o.key, label: o.label, spec: o.spec() }; })
      .filter(function (o) { return o.spec && o.spec.series && o.spec.series.length; });
    if (!avail.length) { return null; }
    if (!avail.some(function (o) { return o.key === ui.pick[id]; })) { ui.pick[id] = avail[0].key; }
    var holder = h("div", { style: "display:contents" });
    var current = null;

    function mount() {
      if (current) {
        var old = current.querySelector(".chart");
        var instance = old && window.echarts ? window.echarts.getInstanceByDom(old) : null;
        if (instance) { M.dropChart(instance); }
      }
      var chosen = avail.filter(function (o) { return o.key === ui.pick[id]; })[0];
      var card = M.timeChartCard(Object.assign({ id: id }, chosen.spec));
      if (avail.length > 1) {
        var select = h("select", { "aria-label": "Series", onchange: function (e) { ui.pick[id] = e.target.value; mount(); } });
        avail.forEach(function (o) {
          select.appendChild(h("option", { value: o.key, text: o.label, selected: o.key === ui.pick[id] }));
        });
        card.insertBefore(h("div", { class: "controls" }, [select]), card.children[1] || null);
      }
      holder.replaceChildren(card);
      current = card;
      if (card.afterMount) { card.afterMount(); }
    }
    holder.afterMount = mount;
    return holder;
  }

  function chartCard(spec) {
    return spec && spec.series && spec.series.length ? M.timeChartCard(spec) : null;
  }

  /* ---------- status strip ---------- */

  var RULES = {
    liquidity: function (r) { return "higher than " + r.liquidity_change_weeks + " weeks ago"; },
    credit: function (r) { return "HYG/IEF above its " + r.credit_lookback_days + "-session average and rising"; },
    curve: function (r) { return "no alert: " + r.curve_alert_days + " sessions after leaving an inversion"; },
    labour: function (r) { return "" + r.claims_fast_weeks + "-week average below the " + r.claims_slow_weeks + " week"; },
    dollar: function (r) { return "DXY below its " + r.dollar_trend_days + "-session average"; },
    volatility: function () { return "VIX (30-day implied volatility of the S&P 500) below VIX3M (the same over 3 months)"; },
    breadth: function (r) { return "over " + M.num(r.breadth_min_share * 100, 0) + "% of instruments above their " + r.breadth_trend_days + "-session average"; }
  };

  function reading(component) {
    var tile = (data().tiles || []).filter(function (t) { return t.component === component; })[0];
    if (component === "breadth") {
      var share = data().macro.breadth_share ? M.lastValue(data().macro.breadth_share) : null;
      return share === null ? "–" : M.num(share * 100, 0) + "%";
    }
    if (!tile) { return "–"; }
    var meta = M.SERIES[tile.key] || {}, scale = meta.scale || 1;
    if (tile.key === "vix") { return M.num(tile.latest, 1) + " / " + M.num(tile.reference, 1); }
    return tile.latest === null ? "–" : M.num(tile.latest * scale, meta.dec) + (meta.unit ? " " + meta.unit : "");
  }

  /* ---------- warning lights: the page's answer first ---------- */

  function spFromHigh() {
    var s = M.series("sp500");
    if (!s || !s.values) { return null; }
    var peak = null, last = null;
    s.values.forEach(function (v) { if (v !== null && v !== undefined) { peak = peak === null ? v : Math.max(peak, v); last = v / peak - 1; } });
    return last;
  }
  function comp(name) {
    var c = ((data().regime || {}).components || []).filter(function (x) { return x.name === name; })[0];
    return c && c.value !== null && c.value !== undefined ? c.value : null;
  }
  /* Each light: lit (true/false/null), the rule in plain words, and today's distance. */
  function warningLights() {
    var T = tables(), out = [];
    var curve = latest("T10Y2Y");
    if (curve !== null) {
      var inv = T.curve_inversions, last = inv && inv.rows && inv.rows.length ? inv.rows[inv.rows.length - 1] : null;
      out.push({ name: "Yield curve inverted", lit: curve < 0, rule: "lit when the 10-year yield falls below the 2-year",
        now: "now " + M.signed(curve, 2) + " pp" + (curve >= 0 && last && last.end ? "; the last inversion ended " + M.date(last.end) + ", and past recessions often began only after the curve turned positive again" : "") });
    }
    var u = T.unemployment_rise;
    if (u && u.latest) {
      out.push({ name: "Unemployment rising", lit: u.latest.rise >= u.settings.threshold, rule: "lit when unemployment is " + M.num(u.settings.threshold, 1) + " pp above its 12-month low",
        now: u.latest.rise > 0 ? "now " + M.num(u.latest.rise, 2) + " pp above it" + (u.latest.rise < u.settings.threshold ? ": up a little, but below the threshold" : "")
          : "now not above it (" + M.signed(u.latest.rise, 2) + " pp)", rise: u.latest.rise, threshold: u.settings.threshold });
    }
    var labour = comp("labour");
    if (labour !== null) { out.push({ name: "Jobless claims rising", lit: labour === 0, rule: "lit when the 4-week average of new claims is above the 26-week one", now: labour === 0 ? "the 4-week average is above the 26-week one" : "the 4-week average is below the 26-week one" }); }
    var credit = comp("credit");
    if (credit !== null) { out.push({ name: "Credit under stress", lit: credit === 0, rule: "lit when investors stop buying risky company bonds over safe ones (HYG against IEF)", now: credit === 0 ? "the system's credit check is against risk this week" : "the system's credit check supports risk this week" }); }
    var liq = comp("liquidity");
    if (liq !== null) {
      var lt = (data().tiles || []).filter(function (t) { return t.key === "net_liquidity"; })[0];
      var flat = lt && lt.latest && lt.change !== null && Math.abs(lt.change / lt.latest) < 0.005;
      out.push({ name: "Fed liquidity not growing", lit: liq === 0, rule: "lit when the Fed's net liquidity (its assets minus the Treasury's account and reverse repo) is not above its level 13 weeks earlier",
        now: flat ? "net liquidity is roughly flat over 13 weeks (" + M.signed(lt.change, 0) + " bn on " + M.num(lt.latest, 0) + " bn), so small moves flip this light" :
          liq === 0 ? "net liquidity is below its level 13 weeks ago" : "net liquidity is above its level 13 weeks ago" });
    }
    var vix = latest("vix"), sp = T.vix_spikes;
    if (vix !== null && sp) { out.push({ name: "Fear spike", lit: vix >= sp.settings.level, rule: "lit when the VIX fear gauge is " + sp.settings.level + " or more", now: "VIX now " + M.num(vix, 1) }); }
    var dd = spFromHigh(), ddT = T.sp500_drawdowns;
    if (dd !== null && ddT) { out.push({ name: "Stocks in a bear market", lit: dd <= -ddT.settings.threshold, rule: "lit when the S&P 500 is " + M.num(ddT.settings.threshold * 100, 0) + "% or more below its high", now: dd > -0.005 ? "at its high" : "now " + M.pct(dd, 0) + " from its high" }); }
    return out;
  }
  var ECON_LIGHTS = ["Yield curve inverted", "Unemployment rising", "Jobless claims rising"];
  var MARKET_LIGHTS = ["Credit under stress", "Fed liquidity not growing", "Fear spike", "Stocks in a bear market"];
  function recessionLights(lights) {
    return lights.filter(function (l) { return ECON_LIGHTS.indexOf(l.name) >= 0; });
  }
  /* Lights that should exist but have no data this week: absence of data is not absence of risk. */
  function missingLights(lights) {
    var have = lights.map(function (l) { return l.name; });
    return ECON_LIGHTS.concat(MARKET_LIGHTS).filter(function (n) { return have.indexOf(n) < 0; });
  }
  function warningCard() {
    var lights = warningLights();
    if (!lights.length) { return null; }
    var lit = lights.filter(function (l) { return l.lit; });
    var econ = recessionLights(lights), econLit = econ.filter(function (l) { return l.lit; });
    var missing = missingLights(lights);
    var verdict = econLit.length ? econLit.length + " of " + econ.length + " classic recession signs are on: " + M.listText(econLit.map(function (l) { return l.name.toLowerCase(); })) + "."
      : econ.length === ECON_LIGHTS.length ? "The classic recession signs (yield curve, unemployment, jobless claims) are all off."
        : econ.length ? "The classic recession signs that could be checked are off (" + econ.length + " of " + ECON_LIGHTS.length + ")."
          : "None of the classic recession signs could be checked: their data is missing.";
    var market = lit.filter(function (l) { return econ.indexOf(l) < 0; });
    var marketCount = lights.length - econ.length;
    verdict += market.length ? " The pressure comes from markets and money: " + M.listText(market.map(function (l) { return l.name.toLowerCase(); })) + "."
      : marketCount === MARKET_LIGHTS.length ? " Markets show no stress either." : marketCount ? " The market lights that could be checked are off." : "";
    if (missing.length) { verdict += " No data this week for: " + M.listText(missing.map(function (n) { return n.toLowerCase(); })) + ", so these lights are not counted."; }
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h1", { text: "Is a US recession coming?" }), h("span", { class: "sub", text: "Warning lights as of " + M.date((data().regime || {}).date) })]),
      h("div", { class: "verdict" }, [h("span", { class: "badge " + (lit.length >= 4 ? "neg" : lit.length >= 2 ? "warn" : missing.length ? "na" : "pos"), text: lit.length + " of " + lights.length + " lights on" + (missing.length ? " · " + missing.length + " without data" : "") }),
        h("span", { class: "verdict-text", text: verdict })]),
      h("div", { class: "conds" }, lights.map(function (l) {
        return h("div", { class: "cond" }, [
          h("div", { class: "cond-head" }, [h("b", { text: l.name }), h("span", { class: "badge " + (l.lit === null ? "na" : l.lit ? "neg" : "pos"), text: l.lit === null ? "no data" : l.lit ? "on" : "off" })]),
          h("p", { text: l.rule.charAt(0).toUpperCase() + l.rule.slice(1) + "." }), h("p", { class: "now", text: l.now.charAt(0).toUpperCase() + l.now.slice(1) + "." })
        ]);
      })),
      h("p", { class: "note", text: "What it tells us: each light is a sign that has come before or with past US recessions or bear markets. None is reliable alone and lights can stay on for a long time; the tables further down show what followed every past occurrence. " +
        "Three of the lights are the system's own regime checks; the regime adds the dollar, the fear-gauge curve and breadth." })
    ]);
  }

  function statusCard() {
    var regime = data().regime || {}, comps = regime.components || [], rules = pageData().rules || {};
    var items = comps.map(function (c) {
      var rule = RULES[c.name] && Object.keys(rules).length ? RULES[c.name](rules) : null;
      return {
        name: (M.COMPONENTS[c.name] || c.name),
        value: reading(c.name),
        detail: rule ? "helps stocks when " + rule : null,
        status: c.value === 1 ? "pos" : c.value === 0 ? "neg" : "na",
        statusText: c.value === 1 ? "✓ helps stocks" : c.value === 0 ? "✕ argues for caution" : "– no data"
      };
    });
    var supportive = comps.filter(function (c) { return c.value === 1; }).length;
    var counted = comps.filter(function (c) { return c.value !== null; }).length;
    var kids = [
      h("div", { class: "card-head" }, [h("h2", { text: "The system's seven regime checks" }),
        h("span", { class: "sub", text: "Regime components · decided at the close of " + M.date(regime.date) })])
    ];
    if (comps.length) {
      kids.push(h("p", { class: "sub", text: supportive + " of " + counted + " components support risk. Regime state: " +
        (M.STATE_LABELS[regime.state] || "no data") + (regime.score === null || regime.score === undefined ? "" : " (score " + M.num(regime.score, 0) + " / 100).") }));
      kids.push(M.statTiles(items));
    } else {
      kids.push(h("p", { class: "sub", text: "No regime decision in the data." }));
    }
    kids.push(h("p", { class: "banner", text: "The “every time” tables below are computed after the fact: S&P 500 changes and the distance to a recession " +
      "are known only in hindsight. They describe history, are not a system signal and do not enter the regime or the ranking." }));
    return h("section", { class: "card" }, kids);
  }

  /* ---------- table helpers ---------- */

  function ret(value, pending) {
    if (value === null || value === undefined) { return { text: pending || "pending", cls: "" }; }
    return { text: M.pct(value), cls: M.tone(value) };
  }
  function recessionText(status, weeks, windowWeeks) {
    if (status === "before") { return "in " + weeks + " week"; }
    if (status === "during") { return "during (for " + (-weeks) + " wk)"; }
    if (status === "after") { return weeks + " wk after a recession"; }
    if (status === "none") { return "none within " + years(windowWeeks) + " years"; }
    if (status === "pending") { return "pending"; }
    return "–";
  }
  function summaryLine(label, summary, horizons) {
    var parts = horizons.map(function (m) {
      var s = summary[String(m)] || {};
      if (!s.n) { return m + "m: no completed cases"; }
      return m + "m: median " + M.pct(s.median) + ", positive in " + s.positive + " of " + s.n;
    });
    return h("p", { class: "note", text: label + " " + parts.join("; ") + "." });
  }
  /* The yardstick: what the S&P 500 did after any ordinary week over the same history. */
  function baselineLine(t) {
    var b = t && t.baseline;
    if (!b) { return null; }
    var parts = (t.settings.horizons_months || []).map(function (m) {
      var s = b[String(m)] || {};
      if (!s.n) { return null; }
      return m + "m: median " + M.pct(s.median) + ", positive in " + M.num(s.positive_share * 100, 0) + "% of weeks";
    }).filter(Boolean);
    if (!parts.length) { return null; }
    var asset = t.asset === "gold_fut" ? "gold" : "the S&P 500";
    return h("p", { class: "banner", text: "Yardstick: after any week since " + M.date(b.first_date).slice(-4) +
      ", " + asset + " moved like this: " + parts.join("; ") + ". A result in the table means something only if it clearly differs from this, " +
      "and with so few episodes it usually does not." });
  }
  function smallSample(count, t) {
    return h("div", { class: "changes" }, [
      baselineLine(t),
      h("p", { class: "note", text: "Small sample (" + count + " episodes): this describes history, it is not statistics. Every case had a different background; " +
        "the median and the share of positive outcomes do not say what will happen this time. “Pending” values are horizons that have not passed yet." })
    ]);
  }
  /* Dot plot under a table (audit VIS-15): every episode's outcome per horizon against
     the spread of what followed any week since the same start. */
  function outcomeDots(t, field, hz, dateField) {
    var asset = t.asset === "gold_fut" ? "Gold" : "S&P 500";
    var since = t.baseline && t.baseline.first_date ? M.date(t.baseline.first_date).slice(-4) : "";
    return M.outcomeDots({
      rows: hz.map(function (m) {
        return { label: m + " months", base: (t.baseline || {})[String(m)] || {},
          values: t.rows.map(function (r) { return { value: r[field][String(m)], name: M.date(r[dateField || "date"]) }; }) };
      }),
      eventLabel: "each episode (" + asset + " change)",
      baseLabel: "any week since " + since + ": middle half (box), 80% (whiskers)",
      ariaLabel: asset + " change after each episode against any week"
    });
  }
  function dotsNote(t) {
    return h("p", { class: "note", text: "How to read the dots: each dot is one episode, the diamond is their median, and the grey box is what followed any ordinary week " +
      "(the middle half of outcomes; the whiskers hold 80%). Dots spread across the whole box mean the event told little; dots bunched outside it would mean something. Hover for dates." });
  }
  function mountDots(root) {
    root.querySelectorAll(".dots-wrap").forEach(function (node) {
      if (node.afterMount && !node.mounted) { node.mounted = true; node.afterMount(); }
    });
  }

  /* Card for one every-occurrence table: title, episode count, the rule (intro) and,
     when there is at least one episode, the table and its summary from body(). */
  function tableCard(t, title, intro, body) {
    var count = t.summary.episodes;
    var head = h("div", { class: "card-head" }, [h("h2", { text: title }),
      h("span", { class: "sub", text: count + " episodes since " + M.date(t.first_date) })]);
    var kids = [head, h("p", { class: "note", text: intro })];
    if (count) {
      body().forEach(function (node) {
        if (node && node.classList && node.classList.contains("table-wrap")) {
          kids.push(h("details", { class: "more" }, [h("summary", { text: "Show every episode (" + count + ")" }), node]));
        } else if (node && node.querySelector && node.querySelector(".table-wrap")) {
          var wrap = node.querySelector(".table-wrap");
          var fold = h("details", { class: "more" }, [h("summary", { text: "Show every episode (" + count + ")" })]);
          wrap.replaceWith(fold); fold.appendChild(wrap); kids.push(node);
        } else { kids.push(node); }
      });
    } else {
      kids.push(h("p", { class: "sub", text: "There was no such episode in the available history." }));
    }
    var card = h("section", { class: "card" }, kids);
    card.afterMount = function () { mountDots(card); };
    return card;
  }
  function newestFirst(rows) { return rows.slice().reverse(); }
  function recessionSummary(rec, total, windowWeeks, noun) {
    if (!rec || !rec.counts) { return null; }
    var c = rec.counts;
    var text = "A recession (NBER) began within " + years(windowWeeks) + " years after the " + noun + ": " + c.before + " of " + total +
      (rec.median_weeks_before === null ? "" : " (median " + M.num(rec.median_weeks_before, 0) + " wk)") + ".";
    if (c.during) { text += " A recession was already under way: " + c.during + " of " + total + "."; }
    if (c.after) { text += " A recession had just ended: " + c.after + "."; }
    if (c.none) { text += " No recession in this window: " + c.none + "."; }
    if (c.pending) { text += " Window not over yet: " + c.pending + "."; }
    return h("p", { class: "note", text: text + " The NBER announces recessions months late." });
  }

  /* ---------- every-occurrence tables ---------- */

  function inversionTable() {
    var t = tables().curve_inversions;
    if (!t) { return null; }
    var hz = t.settings.horizons_months, win = pageData().recession_window_weeks;
    var holder = h("div"), seg = h("div"), summary = h("div");
    function draw() {
      var field = ui.inversionMode === "end" ? "fwd_end" : "fwd_start";
      seg.replaceChildren(M.segmented([["start", "from the start"], ["end", "from the end"]], ui.inversionMode,
        function (mode) { ui.inversionMode = mode; draw(); }, "S&P 500 change measured from"));
      var cols = [{ label: "Start", left: true }, { label: "Weeks" }, { label: "Min. (pp)" }]
        .concat(hz.map(function (m) { return { label: "S&P " + m + "M" }; }),
          [{ label: "Recession", left: true }, { label: "End", left: true }]);
      var rows = newestFirst(t.rows).map(function (r) {
        return [M.date(r.start), String(r.weeks), M.num(r.deepest, 2)]
          .concat(hz.map(function (m) { return ret(r[field][String(m)], field === "fwd_end" && !r.end ? "ongoing" : "pending"); }),
            [recessionText(r.recession_status, r.weeks_to_recession, win), r.end ? M.date(r.end) : "ongoing"]);
      });
      holder.replaceChildren(M.dataTable(cols, rows));
      summary.replaceChildren(
        summaryLine("S&P 500 change from the " + (field === "fwd_end" ? "end" : "start") + " of the inversion:", t.summary[field], hz),
        outcomeDots(t, field, hz, field === "fwd_end" ? "end" : "start"), dotsNote(t),
        recessionSummary(t.summary.recession, t.summary.episodes, win, "inversion") || document.createTextNode(""));
      if (summary.isConnected) { mountDots(summary); }
    }
    return tableCard(t, "Every time: the 10Y-2Y curve inverts",
      "What it tells us: what stocks and the economy did after past inversions. An episode starts in the first week the 10Y-2Y spread closed below " + M.num(t.settings.level, 1) +
        " pp. A new inversion within " + t.settings.merge_gap_weeks + " weeks belongs to the same episode. The end is the first week back above zero. " +
        "Recession column: weeks from the start of the inversion to the start of an NBER recession. Computed after the fact.",
      function () {
        draw();
        return [h("div", { class: "controls" }, [h("span", { class: "sub", text: "S&P 500 change measured" }), seg]),
          holder, summary, smallSample(t.summary.episodes, t)];
      });
  }

  function vixTable() {
    var t = tables().vix_spikes;
    if (!t) { return null; }
    var hz = t.settings.horizons_months;
    var cols = [{ label: "Date", left: true }, { label: "VIX" }, { label: "Peak" }]
      .concat(hz.map(function (m) { return { label: "S&P " + m + "M" }; }));
    var rows = newestFirst(t.rows).map(function (r) {
      return [M.date(r.date) + (r.ongoing ? " (ongoing)" : ""), M.num(r.level, 1), M.num(r.peak, 1)]
        .concat(hz.map(function (m) { return ret(r.fwd[String(m)]); }));
    });
    return tableCard(t, "Every time: VIX above " + M.num(t.settings.level, 0),
      "What it tells us: what stocks did after past fear spikes. The date is the first week VIX closed above " + M.num(t.settings.level, 0) +
        ". A new episode needs at least " + t.settings.min_gap_weeks + " calm weeks. Peak is the highest weekly close of the episode, " +
        "and the S&P 500 change is measured from the close on the signal date. Computed after the fact.",
      function () {
        return [M.dataTable(cols, rows), summaryLine("S&P 500 change after a VIX spike:", t.summary.fwd, hz), outcomeDots(t, "fwd", hz), dotsNote(t), smallSample(t.summary.episodes, t)];
      });
  }

  function unemploymentTable() {
    var t = tables().unemployment_rise;
    if (!t) { return null; }
    var hz = t.settings.horizons_months, win = pageData().recession_window_weeks;
    var cols = [{ label: "Date", left: true }, { label: "Rise (pp)" }]
      .concat(hz.map(function (m) { return { label: "S&P " + m + "M" }; }),
        [{ label: "Recession", left: true }, { label: "Rate (%)" }]);
    var rows = newestFirst(t.rows).map(function (r) {
      return [M.date(r.date), M.num(r.rise, 2)]
        .concat(hz.map(function (m) { return ret(r.fwd[String(m)]); }),
          [recessionText(r.recession_status, r.weeks_to_recession, win), M.num(r.rate, 1)]);
    });
    var s = t.settings, latest = t.latest || {};
    return tableCard(t, "Every time: unemployment starts to rise",
      "What it tells us: what followed past turns in the job market. A Sahm-type rule: the " + s.average_months + "-month average unemployment rate at least " + M.num(s.threshold, 1) +
        " pp above its low of the previous " + s.low_months + " months. The reading is computed as it was known at month end (after the publication lag), " +
        "so the date can be a few weeks after the official release. The data are revised, so real-time readings may have differed. A new signal needs a " + s.min_gap_months + " month gap." +
        (latest.rise === null || latest.rise === undefined ? "" : " Now: " + M.signed(latest.rise, 2) + " pp (threshold " + M.num(s.threshold, 1) + ")."),
      function () {
        return [M.dataTable(cols, rows), summaryLine("S&P 500 change after the signal:", t.summary.fwd, hz), outcomeDots(t, "fwd", hz), dotsNote(t),
          recessionSummary(t.summary.recession, t.summary.episodes, win, "signal"), smallSample(t.summary.episodes, t)];
      });
  }

  function drawdownTable() {
    var t = tables().sp500_drawdowns;
    if (!t) { return null; }
    var hz = t.settings.horizons_months;
    var cols = [{ label: "Data −" + M.num(t.settings.threshold * 100, 0) + "%", left: true }, { label: "Trough" }]
      .concat(hz.map(function (m) { return { label: "S&P " + m + "M" }; }),
        [{ label: "Peak", left: true }, { label: "Trough date", left: true }, { label: "Recovery (wk)" }]);
    var rows = newestFirst(t.rows).map(function (r) {
      return [M.date(r.date), { text: M.pct(r.trough), cls: M.tone(r.trough) }]
        .concat(hz.map(function (m) { return ret(r.fwd[String(m)]); }),
          [M.date(r.peak_date) + (r.peak_is_history_start ? "*" : ""), M.date(r.trough_date) + (r.recovered ? "" : " (so far)"),
            r.weeks_to_recovery === null ? "not yet" : String(r.weeks_to_recovery)]);
    });
    var truncated = t.rows.some(function (r) { return r.peak_is_history_start; });
    return tableCard(t, "Every time: S&P 500 " + M.num(t.settings.threshold * 100, 0) + "% below its peak",
      "What it tells us: how deep and long past bear markets were, and what came after. The date is the first weekly close at least " + M.num(t.settings.threshold * 100, 0) +
        "% below the highest close so far. The episode lasts until a new high. Trough and recovery are known only after the fact; " +
        "the S&P 500 change is measured from the date the threshold was crossed." + (truncated ? " * The peak is the first week of data; the true peak was earlier." : ""),
      function () {
        return [M.dataTable(cols, rows), summaryLine("S&P 500 change after crossing the threshold:", t.summary.fwd, hz), outcomeDots(t, "fwd", hz), dotsNote(t), smallSample(t.summary.episodes, t)];
      });
  }

  /* ---------- chart specs ---------- */

  var NOTE_WEEKLY = "Weekly points. NBER recessions are dated after the fact and are background only.";

  function inversionSpans() {
    var t = tables().curve_inversions, lastIso = data().macro.dates[data().macro.dates.length - 1];
    if (!t) { return []; }
    return t.rows.map(function (r) { return { from: r.start, to: r.end || lastIso, color: M.css("--series-7") }; });
  }

  function liquidityCard() {
    return selectorCard("makro-plynnosc", [
      { key: "net_liquidity", label: "Fed net liquidity", spec: function () {
        var l = lines([line("net_liquidity", { name: "Fed net liquidity", unit: "USD bn", dec: 0 })]);
        return { title: lastOf("net_liquidity") !== null ? "Fed net liquidity: " + M.num(lastOf("net_liquidity"), 0) + " USD bn, " + M.historyText(M.data.macro.dates, M.data.macro.net_liquidity, lastOf("net_liquidity")) : "Fed net liquidity (USD bn)", sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true,
          note: "What it tells us: whether the Fed is adding or draining cash, which has tended to move with risk assets. Fed assets minus the Treasury account (TGA) minus reverse repo. The series starts in 2002. " + NOTE_WEEKLY };
      } },
      { key: "m2_yoy", label: "M2 y/y", spec: function () {
        var l = lines([line("m2_yoy", { name: "M2 y/y", unit: "%", dec: 1 })]);
        return { title: said("m2_yoy", "US money supply (M2) is {v}% higher than a year ago", "M2 money supply, change y/y (%)"), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true, zero: true,
          note: "What it tells us: how fast the money stock grows. Monthly data, shown after the publication lag. " + NOTE_WEEKLY };
      } },
      { key: "NFCI", label: "Financial conditions (NFCI)", spec: function () {
        var l = lines([line("NFCI", { name: "NFCI", unit: "", dec: 2 })]);
        return { title: said("NFCI", "Financial conditions index at {v} (below 0 = looser than average)", "Chicago Fed financial conditions (NFCI)", { dec: 2 }), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true, zero: true,
          note: "What it tells us: how easy it is to borrow and take risk. Above zero conditions are tighter than average, below zero looser. " + NOTE_WEEKLY };
      } }
    ]);
  }

  function curveCard() {
    var l = lines([line("T10Y2Y", { name: "10Y-2Y", unit: "pp", dec: 2 }), line("T10Y3M", { name: "10Y-3M", unit: "pp", dec: 2 })]);
    var spans = inversionSpans();
    return chartCard({ id: "makro-krzywa", title: lastOf("T10Y2Y") === null ? "US yield curve (pp)" : lastOf("T10Y2Y") < 0 ? "The yield curve is inverted (" + M.signed(lastOf("T10Y2Y"), 2) + " pp)" : "The yield curve is positive again (" + M.signed(lastOf("T10Y2Y"), 2) + " pp)", sub: l.length ? "from " + firstDate(l) : null,
      series: l, recessions: true, zero: true, spans: spans, spanLabel: spans.length ? "10Y-2Y inversion (episodes in the table)" : null,
      note: "What it tells us: whether long rates sit above short rates; an inverted curve has often come before recessions, with long and variable lags. The 10-year yield over the 2-year and the 3-month. Below zero the curve is inverted. " + NOTE_WEEKLY });
  }

  function creditCard() {
    return selectorCard("makro-kredyt", [
      { key: "spreads", label: "Credit spreads", spec: function () {
        var baa = line("BAA10Y", { name: "Baa − 10Y", unit: "pp", dec: 2 }), hy = line("BAMLH0A0HYM2", { name: "HY OAS", unit: "pp", dec: 2 });
        var l = lines([baa, hy]);
        return { title: "Credit spreads (pp)", sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true,
          note: (baa ? "What it tells us: how much lenders charge companies for risk; spreads widen when defaults are feared. Baa − 10Y: Baa corporate bonds over the 10-year Treasury, since 1986. " : "") +
            (hy ? "HY OAS (high yield) is on FRED only for about the last 3 years, so its line is short. " : "") + NOTE_WEEKLY };
      } },
      { key: "hy_proxy", label: "HYG / IEF", spec: function () {
        var l = lines([line("hy_proxy", { name: "HYG / IEF", unit: "", dec: 3 })]);
        return { title: said("hy_proxy", "Appetite for junk bonds (HYG / IEF) at {v}", "Credit: HYG / IEF", { dec: 3 }), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true,
          note: "What it tells us: appetite for credit risk. High-yield bonds (HYG) against medium-term Treasuries (IEF). It rises when the market takes credit risk more willingly. " +
            "The regime uses this series. " + NOTE_WEEKLY };
      } }
    ]);
  }

  function labourCard() {
    var t = tables().unemployment_rise;
    return selectorCard("makro-praca", [
      { key: "UNRATE", label: "Unemployment rate", spec: function () {
        var l = lines([line("UNRATE", { name: "Unemployment rate", unit: "%", dec: 1 })]);
        var events = t ? t.rows.map(function (r) { return { date: r.date, label: "" }; }) : [];
        return { title: lastOf("UNRATE") !== null ? "US unemployment is " + M.num(lastOf("UNRATE"), 1) + "%" + (tables().unemployment_rise && tables().unemployment_rise.latest ? ", " + M.num(tables().unemployment_rise.latest.rise, 1) + " pp above its 12-month low" : "") : "US unemployment rate (%)", sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true, events: events,
          note: (events.length ? "Dotted vertical lines: Sahm-type signals from the table below. " : "") +
            "What it tells us: how fast the money stock grows. Monthly data, shown after the publication lag. " + NOTE_WEEKLY };
      } },
      { key: "ICSA", label: "Jobless claims", spec: function () {
        var l = lines([line("ICSA", { name: "Jobless claims", unit: "k", scale: 0.001, dec: 0 })]);
        return { title: said("ICSA", "{v}k new jobless claims a week", "Initial jobless claims (thousands)", { dec: 0, scale: 0.001 }), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true, log: true,
          note: "What it tells us: the earliest weekly read on layoffs. Weekly data; the regime uses this series (4-week against 26-week average). The 2020 spike is best seen on a log scale. " + NOTE_WEEKLY };
      } }
    ]);
  }

  function ratesCard() {
    var l = lines([line("cpi_yoy", { name: "CPI inflation y/y", unit: "%", dec: 1 }),
      line("DFF", { name: "Fed funds (effective)", unit: "%", dec: 2 }),
      line("DGS10", { name: "10Y yield", unit: "%", dec: 2 })]);
    return chartCard({ id: "makro-stopy", title: said("cpi_yoy", "US inflation runs at {v}% a year", "Inflation and interest rates (%)"), sub: l.length ? "from " + firstDate(l) : null,
      series: l, recessions: true, zero: true,
      note: "What it tells us: whether policy rates are above or below inflation, i.e. tight or loose. All three series are in percent, so one axis. CPI is monthly, after its publication lag. " + NOTE_WEEKLY });
  }

  function growthCard() {
    return selectorCard("makro-wzrost", [
      { key: "indpro_yoy", label: "Industrial production y/y", spec: function () {
        var l = lines([line("indpro_yoy", { name: "Industrial production y/y", unit: "%", dec: 1 })]);
        return { title: said("indpro_yoy", "US factory output is {v}% against a year ago", "US industrial production, change y/y (%)", { signed: true }), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true, zero: true,
          note: "What it tells us: whether factory output is growing or shrinking. Monthly data, after the publication lag. " + NOTE_WEEKLY };
      } },
      { key: "PERMIT", label: "Building permits", spec: function () {
        var l = lines([line("PERMIT", { name: "Building permits", unit: "k", dec: 0 })]);
        return { title: said("PERMIT", "{v}k new homes permitted (annual rate)", "Housing permits (thousands, annual rate)", { dec: 0 }), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true,
          note: "What it tells us: housing is an early-cycle sector that usually weakens before recessions. Monthly data at an annual rate. " + NOTE_WEEKLY };
      } },
      { key: "UMCSENT", label: "Consumer sentiment", spec: function () {
        var l = lines([line("UMCSENT", { name: "Sentiment (Michigan)", unit: "", dec: 1 })]);
        return { title: said("UMCSENT", "Consumer sentiment at {v}", "Consumer sentiment (University of Michigan)"), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true,
          note: "What it tells us: how households feel; very low readings have often been near market lows. Index, monthly, after the publication lag. " + NOTE_WEEKLY };
      } }
    ]);
  }

  function dollarVolCard() {
    var vt = tables().vix_spikes;
    return selectorCard("makro-dolar-vix", [
      { key: "vix", label: "VIX and VIX 3M", spec: function () {
        var l = lines([line("vix", { name: "VIX", unit: "", dec: 1 }), line("vix3m", { name: "VIX 3M", unit: "", dec: 1 })]);
        return { title: lastOf("vix") !== null ? "Fear gauge: VIX at " + M.num(lastOf("vix"), 1) + (lastOf("vix") >= 30 ? ", a spike" : lastOf("vix") < 15 ? ", calm" : "") : "Volatility: VIX and VIX 3M", sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true, log: false,
          lines: vt ? [{ value: vt.settings.level, label: "table threshold: " + M.num(vt.settings.level, 0) }] : [],
          note: "What it tells us: how much protection against falls costs; a spot VIX above VIX 3M signals stress now. VIX since 1990, VIX 3M since 2006. The regime checks whether VIX is below VIX 3M. " + NOTE_WEEKLY };
      } },
      { key: "dxy", label: "Dollar index (DXY)", spec: function () {
        var l = lines([line("dxy", { name: "DXY", unit: "pts", dec: 1 })]);
        return { title: said("dxy", "The dollar index stands at {v}", "Dollar index (DXY)"), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true,
          note: "What it tells us: a strong dollar usually tightens financial conditions worldwide. The regime checks whether DXY is below its 200-session average. " + NOTE_WEEKLY };
      } }
    ]);
  }

  function sp500Card() {
    var t = tables().sp500_drawdowns, lastIso = data().macro.dates[data().macro.dates.length - 1];
    var l = lines([line("sp500", { name: "S&P 500", unit: "pts", dec: 0 })]);
    var spans = t ? t.rows.map(function (r) { return { from: r.peak_date, to: r.recovered || lastIso, color: M.css("--series-7") }; }) : [];
    return chartCard({ id: "makro-sp500", title: spFromHigh() !== null ? (spFromHigh() > -0.005 ? "The S&P 500 is at its high" : "The S&P 500 is " + M.num(Math.abs(spFromHigh()) * 100, 0) + "% below its high" + (spFromHigh() <= -0.2 ? ": a bear market" : "")) : "S&P 500 and bear markets", sub: l.length ? "from " + firstDate(l) : null, series: l,
      recessions: true, log: true, spans: spans, spanLabel: spans.length ? "peak to recovery (episodes in the table)" : null,
      note: "What it tells us: how often and how deeply the market fell, and how long recovery took. Index in USD, without dividends. " + NOTE_WEEKLY });
  }

  /* ---------- China liquidity (observation only) ---------- */

  function chinaChartCard() {
    return selectorCard("makro-chiny", [
      { key: "china_m2_yoy", label: "China M2 y/y", spec: function () {
        var l = lines([line("china_m2_yoy", { name: "China M2 y/y", unit: "%", dec: 1 })]);
        return { title: said("china_m2_yoy", "China\u2019s money supply is {v}% higher than a year ago", "China M2 money supply, change y/y (%)"), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: false,
          note: "What it tells us: how fast credit and money grow in China, which by some estimates is the largest single source of new liquidity in the world. " +
            "Monthly growth as the People's Bank of China publishes it, from Eastmoney's data centre (2008 on); the National Bureau of Statistics via DBnomics where that is missing, and IMF data via FRED before 2008. Shown about 45 days after the month it describes. " +
            "A gap means no source covers that month; a reading is not carried on for more than four months. Weekly points." };
      } },
      { key: "cnh", label: "USD/CNH", spec: function () {
        var l = lines([line("cnh", { name: "USD/CNH", unit: "CNH", dec: 3 })]);
        return { title: said("cnh", "One dollar buys {v} yuan", "US dollar in yuan (USD/CNH)", { dec: 2 }), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: false,
          note: "What it tells us: a falling line means a stronger yuan. A weaker yuan often comes with Chinese easing; a stronger one gives the central bank room to ease. " +
            "Offshore yuan (CNH, traded freely in Hong Kong) where Yahoo has it, otherwise onshore (CNY); the two move almost together. Weekly points." };
      } },
      { key: "gold", label: "Gold", spec: function () {
        var l = lines([line("gold_fut", { name: "Gold", unit: "USD/oz", dec: 0 })]);
        return { title: said("gold_fut", "Gold at {v} USD an ounce", "Gold (front futures, USD/oz)", { dec: 0 }), sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: false, log: true,
          note: "What it tells us: the asset the China-liquidity thesis is about. Shown here so the turns in M2 can be compared with the gold price. Weekly points." };
      } }
    ]);
  }

  function chinaTable() {
    var t = tables().china_m2;
    if (!t) { return null; }
    var hz = t.settings.horizons_months, s = t.settings, latest = t.latest || {}, thesis = s.thesis || {};
    var cols = [{ label: "Date", left: true }, { label: "M2 y/y (%)" }, { label: "Change (pp)" }]
      .concat(hz.map(function (m) { return { label: "Gold " + m + "M" }; }));
    var rows = newestFirst(t.rows).map(function (r) {
      return [M.date(r.date), M.num(r.yoy, 1), M.signed(r.change, 1)].concat(hz.map(function (m) { return ret(r.fwd[String(m)]); }));
    });
    var now = latest.yoy === null || latest.yoy === undefined ? "" :
      " Latest reading (" + month(latest.obs_date || latest.date) + "): M2 " + M.num(latest.yoy, 1) + "% y/y, " + M.signed(latest.change, 1) + " pp over " + s.accel_months + " months" +
        (latest.triggered ? ", which meets the rule." : ", below the " + M.num(s.min_rise, 1) + " pp the rule needs.") + staleText(latest);
    var card = tableCard(t, "Every time: China M2 growth turns up",
      "What it tells us: whether gold really rose in the months after China's money growth accelerated, as " + (thesis.author || "Bravos Research") + " argues" +
        (thesis.date ? " (" + M.date(thesis.date) + ", see link below)" : "") + ". A signal is a month where M2 growth (y/y) is at least " + M.num(s.min_rise, 1) + " pp higher than " +
        s.accel_months + " months earlier; a new signal needs " + s.min_gap_months + " months without one. Readings as known at month end, after the publication lag. " +
        "Gold change measured from that weekly close. Observation only: this is not part of the regime or the tested system, and using it as a signal would be a new hypothesis that has to go through a paper test first." + now,
      function () {
        return [M.dataTable(cols, rows), summaryLine("Gold change after the signal:", t.summary.fwd, hz), outcomeDots(t, "fwd", hz), dotsNote(t), smallSample(t.summary.episodes, t)];
      });
    if (!thesis.url) { return card; }
    card.appendChild(h("p", { class: "note" }, [document.createTextNode("Source of the thesis: " + thesis.author + ", "),
      h("a", { href: thesis.url, target: "_blank", rel: "noopener", text: "“" + thesis.title + "”" }),
      document.createTextNode(", " + M.date(thesis.date) + ". Their claim: China is about 40% of global liquidity and its liquidity leads gold by about 3 months.")]));
    return card;
  }

  function month(iso) { return iso ? M.date(iso).replace(/^\d+ /, "") : "–"; }
  function staleText(L) {
    return L && L.stale ? " The source has published nothing newer than " + month(L.obs_date) + ", so the current turn cannot be judged from it." : "";
  }

  function chinaSentence() {
    var t = tables().china_m2;
    if (!t || !t.latest || t.latest.yoy === null || t.latest.yoy === undefined) { return null; }
    var L = t.latest, f3 = t.summary.fwd["3"], b3 = t.baseline && t.baseline["3"];
    var text = "China's M2 grew " + M.num(L.yoy, 1) + "% a year in " + month(L.obs_date || L.date) + " (" + M.signed(L.change, 1) + " pp over " + t.settings.accel_months + " months" +
      (L.triggered ? ", a clear acceleration" : "") + ")." + staleText(L);
    if (f3 && f3.n && b3 && b3.n) {
      text += " After the " + f3.n + " earlier accelerations gold was higher 3 months later in " + f3.positive + " of " + f3.n +
        " cases (median " + M.pct(f3.median) + "), against " + share(b3.positive_share) + " of ordinary weeks (median " + M.pct(b3.median) + "); an observation, not a signal.";
    }
    return text;
  }

  /* ---------- global money in dollars (observation only) ---------- */

  function worldData() { return pageData().world || {}; }
  var ECONOMIES = [["gm_us", "United States"], ["gm_euro_area", "Euro area"], ["gm_japan", "Japan"], ["gm_china", "China"]];
  var GM_NOTE = "US M2 (FRED), euro-area M2 (ECB), Japanese M2 (Bank of Japan) and Chinese M2 (People's Bank of China via Eastmoney; IMF via FRED before 2008), " +
    "each turned into dollars at the month's average exchange rate (FRED) and added up. A month appears once its slowest part is published, about two months later; " +
    "the total is shown only for months in which all four exist, and not at all when one source fails. Mixed definitions: the US and euro area are seasonally adjusted month averages or month ends, Japan is an unadjusted monthly average, China an unadjusted month end. Weekly points.";

  function globalMoneyCard() {
    return selectorCard("makro-swiat-m2", [
      { key: "growth", label: "Growth y/y", spec: function () {
        var l = lines([line("gm_yoy", { name: "in dollars", unit: "%", dec: 1 }), line("gm_yoy_const_fx", { name: "at constant exchange rates", unit: "%", dec: 1, dashed: true })]);
        var fx = lastOf("gm_fx_effect");
        return { title: said("gm_yoy", "Money in the four largest economies is {v}% higher in dollars than a year ago", "Global money supply in dollars, change y/y (%)", { signed: true }) +
            (fx !== null ? "; " + M.signed(fx, 1) + " pp of that is only the dollar moving" : ""),
          sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true, zero: true,
          note: "What it tells us: whether the world's money stock is growing faster or slower, the series Bravos Research calls global liquidity. The dashed line holds exchange rates still: " +
            "where the two lines part, the change in dollars comes from the dollar, not from central banks or banks creating money. " + GM_NOTE };
      } },
      { key: "level", label: "Level in dollars", spec: function () {
        var l = lines([line("gm_total", { name: "Total", unit: "USD bn", dec: 0 })].concat(ECONOMIES.map(function (e) { return line(e[0], { name: e[1], unit: "USD bn", dec: 0 }); })));
        var total = lastOf("gm_total");
        return { title: total !== null ? "Money in the four largest economies: " + M.num(total / 1000, 1) + " trillion dollars" : "Global money supply in dollars (USD bn)",
          sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true, log: true,
          note: "What it tells us: the size of each economy's money stock in dollars. The level almost always rises, so it says little by itself; the growth view is the one to read. " + GM_NOTE };
      } }
    ]);
  }

  function globalMoneyTable() {
    var total = M.series("gm_total");
    if (!total || !total.values) { return null; }
    var last = M.lastValue(total.values);
    if (last === null) { return null; }
    var rows = ECONOMIES.map(function (e) {
      var s = M.series(e[0]);
      if (!s || !s.values) { return null; }
      var idx = -1;
      for (var i = s.values.length - 1; i >= 0; i--) { if (s.values[i] !== null && s.values[i] !== undefined) { idx = i; break; } }
      if (idx < 52) { return null; }
      var now = s.values[idx], before = s.values[idx - 52];
      return [e[1], M.num(now / 1000, 2), M.num(now / last * 100, 0) + "%", before ? ret(now / before - 1) : "–"];
    }).filter(Boolean);
    if (!rows.length) { return null; }
    var card = h("section", { class: "card", id: "makro-swiat-m2-tabela", "data-source": "FRED, ECB, Bank of Japan, People's Bank of China via Eastmoney" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Who makes up global money" }), h("span", { class: "sub", text: "latest month, in dollars" })]),
      M.dataTable([{ label: "Economy", left: true }, { label: "USD trillion" }, { label: "Share" }, { label: "Change over a year (USD)" }], rows),
      h("p", { class: "note", text: "What it tells us: how much of the total each economy carries, so a turn in the total can be traced to its source. " +
        "Bravos Research puts China at about 40% of global liquidity; on this measure of four economies it is the share in the table. A change in dollars mixes money growth and the exchange rate." })
    ]);
    var corr = worldData().money_correlations;
    if (corr && corr.assets) {
      var names = { gold_fut: "Gold", sp500: "S&P 500" };
      var crow = Object.keys(corr.assets).map(function (k) {
        var c = corr.assets[k];
        return [names[k] || k, M.num(c.levels, 2), c.changes === null ? "–" : M.num(c.changes, 2), c.months + " (" + c.first.slice(0, 4) + "–" + c.last.slice(0, 4) + ")"];
      });
      card.appendChild(h("h3", { text: "How closely assets followed it", style: "font-size:15px;margin:14px 0 4px" }));
      card.appendChild(M.dataTable([{ label: "Asset", left: true }, { label: "Correlation of levels" }, { label: "Correlation of " + corr.change_months + "-month changes" }, { label: "Months" }], crow));
      card.appendChild(h("p", { class: "note", text: "What it tells us: why a high correlation on a chart of two rising lines proves little. Levels of any two series that both grow over time correlate strongly; " +
        "the correlation of their yearly changes asks whether a faster rise in money came with a faster rise in the asset. Month-end prices against the money stock of the same month (not yet published at the time), so this is a description, not a signal. Overlapping 12-month changes make the second number noisier than it looks." }));
    }
    return card;
  }

  /* ---------- valuation ---------- */

  function valuationCard() {
    var ct = worldData().cape;
    return selectorCard("makro-wycena", [
      { key: "cape", label: "Shiller CAPE", spec: function () {
        var l = lines([line("cape", { name: "CAPE", unit: "x", dec: 1 })]);
        var L = ct && ct.latest;
        return { title: said("cape", "The S&P 500 trades at {v} times its average real earnings of the last ten years", "Shiller CAPE of the S&P 500"),
          sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true,
          lines: L && L.max ? [{ value: L.max, label: "highest: " + M.num(L.max, 1) + " (" + month(L.max_date) + ")" }] : [],
          note: "What it tells us: how expensive US stocks are against earnings smoothed over a whole business cycle. A high CAPE has said little about the next year, but over ten years it has been one of the better guides to returns (table below). " +
            "Robert Shiller's monthly data (shillerdata.com): price is the month's average close, earnings are ten-year averages after inflation; Shiller estimates the newest months' earnings, so recent readings can still move. Shown after the month ends; weekly points from 1970 (the table uses the history from 1881)." };
      } },
      { key: "mktcap", label: "Market value to GDP", spec: function () {
        var l = lines([line("mktcap_gdp", { name: "as published (quarterly)", unit: "%", dec: 0 }), line("mktcap_gdp_now", { name: "carried forward with the S&P 500", unit: "%", dec: 0, dashed: true })]);
        return { title: said("mktcap_gdp_now", "US companies' shares are worth {v}% of GDP", "US corporate equity value to GDP (%)", { dec: 0 }),
          sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true,
          note: "What it tells us: the size of the stock market against the economy that earns its profits (often called the Buffett indicator). Market value of the shares of US nonfinancial companies, listed and closely held, from the Federal Reserve's quarterly Z.1 accounts, over nominal GDP. " +
            "The Fed publishes it about ten weeks after a quarter ends, so the dashed line moves the last published value with the S&P 500 since that quarter's last session: an estimate, not a release. Weekly points." };
      } },
      { key: "gold", label: "Gold against stocks", spec: function () {
        var l = lines([line("gold_to_equities", { name: "gold as % of US equity value", unit: "%", dec: 1 })]);
        return { title: said("gold_to_equities", "All the world's gold is worth {v}% of US companies' shares", "Above-ground gold as a share of US corporate equity value (%)"),
          sub: l.length ? "from " + firstDate(l) : null, series: l, recessions: true,
          note: "What it tells us: how gold is valued against stocks. Bravos Research argues that at past monetary resets gold reached about 80% of the world's stock market value and averaged about 40% over a century; " +
            "that comparison uses world stocks and history back to the 1920s, which no free source here covers. This chart uses the gold futures price (from 2000) times the World Gold Council's above-ground stock (224,200 t at end-Q3 2026, about two thirds mined after 1950, grown at a constant rate between the two), " +
            "over the market value of US nonfinancial companies' shares (Fed Z.1, carried forward with the S&P 500). US companies are only part of the world market, so a share of world stocks would be lower. Weekly points." };
      } }
    ]);
  }

  function capeTable() {
    var t = worldData().cape;
    if (!t || !t.rows || !t.rows.length) { return null; }
    var L = t.latest, yrs = t.settings.horizon_years;
    var rows = t.rows.map(function (r) {
      var here = r.group === L.group;
      return [(here ? "▶ " : "") + M.num(r.low, 1) + " – " + M.num(r.high, 1), r.months, M.num(r.decades, 1),
        ret(r.median), M.pct(r.positive_share, 0).replace("+", ""), ret(r.worst), ret(r.best)];
    });
    var text = "Today's CAPE of " + M.num(L.cape, 1) + " (" + month(L.date) + ") is higher than " + M.pct(L.percentile, 0).replace("+", "") + " of months since " + L.history_from.slice(0, 4) +
      " and falls in group " + L.group + " of " + t.settings.buckets + " (marked).";
    return h("section", { class: "card", id: "makro-cape-tabela", "data-source": "Robert Shiller (shillerdata.com)" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Every month since " + t.first_date.slice(0, 4) + ": CAPE and the next " + yrs + " years" }),
        h("span", { class: "sub", text: t.overall.months + " months, " + M.num(t.overall.months / (yrs * 12), 0) + " independent decades" })]),
      h("p", { class: "note", text: "What it tells us: what the S&P 500 returned after inflation, dividends included, over the " + yrs + " years after each month, grouped by how expensive the market was in that month. " + text +
        " Median of all months: " + M.pct(t.overall.median) + " a year." }),
      M.dataTable([{ label: "CAPE range", left: true }, { label: "Months" }, { label: "Decades" }, { label: "Median a year (real)" }, { label: "Share positive" }, { label: "Worst" }, { label: "Best" }], rows),
      h("p", { class: "note", text: "Hindsight: the groups are cut on the whole history, and windows that start a month apart share almost all their years, so the real number of independent cases is the decades column, not the months. " +
        "The last window that has ended started in " + month(t.last_start) + ". A description of the past, not a forecast or a signal; not part of the regime or the tested system." })
    ]);
  }

  function worldSentences() {
    var out = [], ct = worldData().cape, gm = lastOf("gm_yoy"), cfx = lastOf("gm_yoy_const_fx");
    if (gm !== null) {
      out.push("Money in the four largest economies grows " + M.signed(gm, 1) + "% a year in dollars" + (cfx !== null ? " (" + M.signed(cfx, 1) + "% at constant exchange rates)" : "") + ".");
    }
    if (ct && ct.latest && ct.rows) {
      var L = ct.latest, g = ct.rows.filter(function (r) { return r.group === L.group; })[0];
      if (g) {
        out.push("Stocks are " + (L.group === ct.settings.buckets ? "in the most expensive fifth of their history" : L.group === 1 ? "in the cheapest fifth of their history" : "in group " + L.group + " of " + ct.settings.buckets + " by valuation") +
          " (CAPE " + M.num(L.cape, 1) + "); from such levels the S&P 500 returned a median " + M.pct(g.median) + " a year after inflation over the next " + ct.settings.horizon_years + " years, against " + M.pct(ct.overall.median) + " for all months.");
      }
    }
    return out;
  }

  /* ---------- the takeaway ---------- */

  function latest(key) {
    var s = M.series(key);
    return s && s.values ? M.lastValue(s.values) : null;
  }
  function share(x) { return M.pct(x, 0).replace("+", ""); }
  function takeaway() {
    var T = tables(), regime = data().regime || {}, parts = [];
    var lights = warningLights(), econ = recessionLights(lights);
    var econLit = econ.filter(function (l) { return l.lit; });
    var market = lights.filter(function (l) { return l.lit && econ.indexOf(l) < 0; });
    var missing = missingLights(lights).filter(function (n) { return ECON_LIGHTS.indexOf(n) >= 0; });
    var unemp = econ.filter(function (l) { return l.name === "Unemployment rising"; })[0];
    var unempText = unemp && unemp.rise > 0 ? "unemployment is " + M.num(unemp.rise, 2) + " pp above its 12-month low, short of the " + M.num(unemp.threshold, 1) + " pp that counts as rising"
      : "unemployment is not above its 12-month low";
    parts.push(econLit.length ? "Some classic recession signs are on (" + M.listText(econLit.map(function (l) { return l.name.toLowerCase(); })) + "), so the US economy deserves a closer look."
      : missing.length ? "None of the classic recession signs that could be checked is on, but " + M.listText(missing.map(function (n) { return n.toLowerCase(); })) + " could not be checked for lack of data, so the picture is incomplete."
        : "The US economy shows none of the classic recession signs: the yield curve is not inverted, " + unempText + " and jobless claims are not climbing.");
    if (market.length) { parts.push("The caution comes from markets and money instead: " + M.listText(market.map(function (l) { return l.name.toLowerCase(); })) + "."); }
    parts.push("That is why the system's regime reads " + (M.STATE_LABELS[regime.state] || "no data").toLowerCase() + ".");
    var curve = latest("T10Y2Y"), inv = T.curve_inversions;
    var last = inv && inv.rows && inv.rows.length ? inv.rows[inv.rows.length - 1] : null;
    if (curve !== null && curve >= 0 && last && last.recession_status === "none" && last.end) {
      parts.push("One caveat from history: the last inversion ended on " + M.date(last.end) + ", and past recessions often began only after the curve had turned positive again.");
    }
    var vix = latest("vix"), sp = T.vix_spikes;
    if (vix !== null && sp && sp.summary && sp.summary.fwd && sp.baseline) {
      var h12 = sp.summary.fwd["12"], b12 = sp.baseline["12"];
      var spike = (sp.rows || []).filter(function (r) { return r.ongoing; })[0];
      if (spike && h12 && b12 && h12.positive_share !== null && h12.positive_share !== undefined && b12.positive_share !== null && b12.positive_share !== undefined) {
        var diff = h12.positive_share - b12.positive_share;
        var compare = Math.abs(diff) < 0.05 ? "about as often as" : diff > 0 ? "more often than" : "less often than";
        parts.push("Fear spiked recently (VIX " + M.num(spike.peak, 1) + " on " + M.date(spike.peak_date) + ", now " + M.num(vix, 1) + "); after earlier spikes stocks were higher a year later " +
          share(h12.positive_share) + " of the time" + (h12.n ? " (" + h12.n + " cases)" : "") + ", " + compare + " after any week (" + share(b12.positive_share) + ")" +
          (Math.abs(diff) < 0.05 ? "." : "; with so few cases the gap may well be chance."));
      }
    }
    var china = chinaSentence();
    if (china) { parts.push(china.split(". After")[0].replace(/\.$/, "") + "; an observation, not part of the system."); }
    worldSentences().forEach(function (s) { parts.push(s); });
    return M.takeaway(parts, regime.date);
  }

  /* ---------- macro pulse (audit VIS-01) ---------- */

  var PULSE = [
    ["net_liquidity", "Fed net liquidity"], ["m2_yoy", "M2 growth y/y"], ["NFCI", "Financial conditions (NFCI)"],
    ["T10Y2Y", "Yield curve 10Y-2Y"], ["DFF", "Fed funds rate"], ["DGS10", "10-year yield"], ["DFII10", "10-year real yield"],
    ["hy_proxy", "Credit appetite (HYG / IEF)"], ["BAMLH0A0HYM2", "High-yield spread"], ["BAA10Y", "Baa spread"],
    ["UNRATE", "Unemployment rate"], ["ICSA", "Jobless claims"], ["cpi_yoy", "CPI inflation y/y"], ["indpro_yoy", "Industrial production y/y"],
    ["UMCSENT", "Consumer sentiment"], ["dxy", "Dollar index"], ["vix", "VIX"], ["breadth_share", "Breadth"]
  ];
  var PULSE_WEEKS = 13;
  var PULSE_MIN_HISTORY = 260;   // five years of weekly points before a percentile is shown
  /* Percentile of the value at index i among the values known up to and including i:
     each reading is placed in the history that existed on its own date (no look-ahead). */
  function pointInTime(values, i) {
    var v = values[i];
    if (v === null || v === undefined) { return null; }
    var n = 0, below = 0;
    for (var k = 0; k <= i; k++) {
      var x = values[k];
      if (x === null || x === undefined) { continue; }
      n += 1;
      if (x < v) { below += 1; }
    }
    return n >= PULSE_MIN_HISTORY ? below / n * 100 : null;
  }
  function pulseRows() {
    var out = [];
    PULSE.forEach(function (p) {
      var s = M.series(p[0]);
      if (!s || !s.values) { return; }
      var last = -1;
      for (var i = s.values.length - 1; i >= 0; i--) { if (s.values[i] !== null && s.values[i] !== undefined) { last = i; break; } }
      if (last < PULSE_WEEKS) { return; }
      var then = last - PULSE_WEEKS;
      while (then >= 0 && (s.values[then] === null || s.values[then] === undefined)) { then -= 1; }
      var now = pointInTime(s.values, last), before = then >= 0 ? pointInTime(s.values, then) : null;
      if (now === null) { return; }
      var first = s.values.findIndex(function (v) { return v !== null && v !== undefined; });
      out.push({ key: p[0], label: p[1], now: now, then: before, value: s.values[last], date: s.dates[last], since: s.dates[first].slice(0, 4), unit: s.unit });
    });
    return out;
  }
  function pulseCard() {
    var rows = pulseRows();
    if (rows.length < 3) { return null; }
    var extreme = rows.filter(function (r) { return r.now >= 90 || r.now <= 10; });
    var moved = rows.filter(function (r) { return r.then !== null; }).sort(function (a, b) { return Math.abs(b.now - b.then) - Math.abs(a.now - a.then); })[0];
    var title = extreme.length + " of " + rows.length + " macro series sit in the top or bottom tenth of their history" +
      (moved && Math.abs(moved.now - moved.then) >= 10 ? "; the biggest move in 3 months: " + moved.label + " (" + M.num(moved.then, 0) + " → " + M.num(moved.now, 0) + ")" : "");
    var node = h("div", { class: "chart", role: "img", "aria-label": title, style: "height:" + (70 + rows.length * 26) + "px" });
    var card = h("section", { class: "card", id: "macro-pulse", "data-source": "FRED, Yahoo Finance" }, [
      h("div", { class: "card-head" }, [h("h2", { text: title }), h("span", { class: "sub", text: "percentile of each series in its own history: now and " + PULSE_WEEKS + " weeks ago" })]),
      h("div", { class: "legend" }, [
        h("span", {}, [h("i", { class: "key-dot", style: "opacity:1" }), "now"]),
        h("span", {}, [h("i", { class: "key-dot", style: "background:transparent;border:1.5px solid " + M.css("--muted") }), PULSE_WEEKS + " weeks ago"]),
        h("span", {}, [h("i", { class: "key-box", style: "background:" + M.css("--ink") + ";opacity:0.12" }), "top or bottom tenth"])]),
      node,
      h("p", { class: "note", text: "What it tells us: which parts of the macro picture are unusual today and which moved most in the last three months, on one scale. " +
        "Each value is ranked against the same series' own weekly history up to that date: 90 means higher than 90% of earlier weeks. The reading of three months ago is ranked in the history known then, not today's. " +
        "A high percentile is not good or bad by itself (high claims are bad, high breadth is good), and histories differ in length (hover for the start year). " +
        "Series that feed the regime use data as published; the others are the latest revised values, which can differ from what was known at the time. Needs five years of history." })
    ]);
    card.afterMount = function () {
      var chart = M.makeChart(node), now = M.css("--series-1"), then = M.css("--muted");
      var opt = M.chartBase();
      opt.grid = { left: 8, right: 40, top: 8, bottom: 30, containLabel: true };
      opt.tooltip.trigger = "item";
      opt.tooltip.formatter = function (p) {
        var r = rows[p.data.row];
        return M.tooltipRows(r.label + " (history since " + r.since + ")", [
          { name: "now (" + M.date(r.date) + ")", color: now, value: M.num(r.now, 0) + " · " + M.num(r.value, Math.abs(r.value) >= 100 ? 0 : 2) + (r.unit ? " " + r.unit : "") },
          { name: PULSE_WEEKS + " weeks ago", color: then, value: r.then === null ? "–" : M.num(r.then, 0) }]);
      };
      opt.xAxis = M.valueAxis({ min: 0, max: 100, interval: node.clientWidth < 560 ? 25 : 10, scale: false });
      opt.yAxis = { type: "category", data: rows.map(function (r) { return r.label; }), inverse: true, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: M.css("--ink-2"), fontSize: 12 } };
      opt.series = [
        { type: "scatter", name: "then", symbolSize: 10, z: 2, data: rows.map(function (r, i) { return r.then === null ? null : { value: [r.then, i], row: i }; }).filter(Boolean),
          itemStyle: { color: "transparent", borderColor: then, borderWidth: 1.5 },
          markArea: { silent: true, itemStyle: { color: M.alpha(M.css("--ink"), 0.07) }, data: [[{ xAxis: 0 }, { xAxis: 10 }], [{ xAxis: 90 }, { xAxis: 100 }]] },
          markLine: { silent: true, symbol: ["none", "arrow"], symbolSize: 7, label: { show: false }, lineStyle: { color: then, width: 1.2, type: "solid" },
            data: rows.map(function (r, i) { return r.then === null || Math.abs(r.now - r.then) < 2 ? null : [{ coord: [r.then, i] }, { coord: [r.now, i] }]; }).filter(Boolean) } },
        { type: "scatter", name: "now", symbolSize: 11, z: 3, data: rows.map(function (r, i) {
            // The label sits on the side away from the earlier reading, so the two never overlap.
            var left = r.then !== null && r.then > r.now && r.now > 6;
            return { value: [r.now, i], row: i, label: { position: left ? "left" : "right" } };
          }),
          itemStyle: { color: now },
          label: { show: true, distance: 7, fontSize: 11, color: M.css("--ink-2"), formatter: function (p) { return M.num(p.value[0], 0); } } }
      ];
      chart.setOption(opt);
    };
    return card;
  }

  /* ---------- page ---------- */

  function render() {
    var parts = [
      takeaway(),
      warningCard(),
      pulseCard(),
      statusCard(),
      sectionHead("Liquidity", "money in the system"), liquidityCard(),
      sectionHead("Global liquidity", "money in the four largest economies, in dollars; observation only"), globalMoneyCard(), globalMoneyTable(),
      sectionHead("China liquidity", "observation only, not part of the system"), chinaChartCard(), chinaTable(),
      sectionHead("Valuation", "how expensive US stocks are; observation only"), valuationCard(), capeTable(),
      sectionHead("Yield curve", "inversions and recessions"), curveCard(), inversionTable(),
      sectionHead("Credit", "what the market charges for risk"), creditCard(),
      sectionHead("Labour market", "unemployment and claims"), labourCard(), unemploymentTable(),
      sectionHead("Inflation and rates"), ratesCard(),
      sectionHead("Growth", "output, housing, sentiment"), growthCard(),
      sectionHead("Dollar and volatility"), dollarVolCard(), vixTable(),
      sectionHead("S&P 500 bear markets", "falls of 20% or more"), sp500Card(), drawdownTable()
    ];
    // Drop a section heading whose cards are all missing.
    var out = [];
    parts.forEach(function (part, i) {
      if (!part) { return; }
      if (part.classList && part.classList.contains("card-head")) {
        var next = parts.slice(i + 1);
        var hasContent = false;
        for (var j = 0; j < next.length; j++) {
          if (next[j] && next[j].classList && next[j].classList.contains("card-head")) { break; }
          if (next[j]) { hasContent = true; break; }
        }
        if (!hasContent) { return; }
      }
      out.push(part);
    });
    return out;
  }

  M.registerPage("macro", "Macro", 10, render);
})();
