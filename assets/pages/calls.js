/* Outside views: price zones that other analysts published, each with its author,
   date and a link to the source, and this project's own scoring of them; plus the
   signals and theses of analysts who do not draw zones.
   Page data from Python: MTF.data.page_data.calls (src/mtf/site/pages/calls.py). */
(function () {
  "use strict";
  var M = window.MTF, h = M.h;

  var KIND = { buy_zone: "Buy zone", sell_zone: "Sell zone" };
  var STATUS = {
    hit: ["reached", "pos"], invalidated: ["invalidated", "neg"], revised: ["redrawn by the author", "neg"],
    expired: ["expired unreached", "neg"], open: ["open", "na"],
    void: ["set aside, not counted", "na"], unpriced: ["not scored: no price in the author's units", "na"]
  };

  function pd() { return (M.data.page_data || {}).calls || {}; }
  function zone(r) { return M.num(r.zone_low, r.zone_low >= 1000 ? 0 : 2) + " – " + M.num(r.zone_high, r.zone_high >= 1000 ? 0 : 2); }

  /* Latest USD price of an asset the site prices itself (only Bitcoin and Ethereum are in USD here). */
  function usdPrice(asset) {
    var c = (M.data.page_data || {}).crypto;
    if (!c || !c.latest) { return null; }
    return asset === "btc" ? c.latest.price : asset === "eth" ? c.latest.eth_price : null;
  }
  /* "the price is 32% above the zone" / "inside the zone". */
  function distance(r) {
    if (r.unit && !/^USD\b/.test(r.unit)) { return null; }   // the site's prices are in USD; another unit cannot be compared
    var p = usdPrice(r.asset);
    if (p === null || p === undefined) { return null; }
    if (p >= r.zone_low && p <= r.zone_high) { return "the price is inside it"; }
    return p > r.zone_high ? "the price would have to fall " + M.num((1 - r.zone_high / p) * 100, 0) + "% to reach it"
      : "the price would have to rise " + M.num((r.zone_low / p - 1) * 100, 0) + "% to reach it";
  }
  function openZones(P) { return (P.rows || []).filter(function (r) { return r.status === "open"; }); }
  function pendingSignals(P) { return (P.signals || []).filter(function (r) { return r.outcome === "pending"; }); }
  /* Does an open BTC buy zone overlap this site's own cycle-thesis bottom zone? */
  function thesisOverlap(r) {
    var T = ((M.data.page_data || {}).crypto || {}).thesis;
    if (!T || r.asset !== "btc" || r.kind !== "buy_zone") { return null; }
    var lo = Math.max(r.zone_low, T.bottom.zone[0]), hi = Math.min(r.zone_high, T.bottom.zone[1]);
    return hi > lo ? "It overlaps the bottom zone of this site's own cycle thesis (" + M.num(T.bottom.zone[0], 0) + " – " + M.num(T.bottom.zone[1], 0) + " USD) between " + M.num(lo, 0) + " and " + M.num(hi, 0) + " USD." : null;
  }

  function takeaway(P) {
    var rows = P.rows || [], sig = P.signals || [], parts = [];
    if (!rows.length && !sig.length) { return M.takeaway(["No outside views have been recorded yet."], null); }
    openZones(P).filter(function (r) { return r.asset === "btc" && r.kind === "buy_zone" && !r.backfilled; }).slice(0, 1).forEach(function (r) {
      var d = distance(r), o = thesisOverlap(r);
      parts.push(r.author + " has an open Bitcoin buy zone at " + zone(r) + " USD (" + M.date(r.published) + ")" + (d ? "; " + d : "") + ". A buy zone is where the author would buy, not necessarily a forecast of the bottom." + (o ? " " + o : ""));
    });
    pendingSignals(P).slice(0, 2).forEach(function (r) {
      parts.push(r.author + " expects " + (r.asset_id ? M.label(r.asset_id) : r.asset).toLowerCase() + " to go " + r.direction + " within " + r.horizon_months + " months (checked on " + M.date(r.due) + ")" +
        (r.base_rate !== null && r.base_rate !== undefined ? "; any " + r.horizon_months + "-month window went " + r.direction + " " + M.num(r.base_rate * 100, 0) + "% of the time, so being right would prove little." : "."));
    });
    var readable = (P.summary || []).filter(function (s) { return s.verdict !== "too few"; }).map(function (s) { return s.author; });
    parts.push((readable.length ? "Enough counted calls to read a record: " + M.listText(readable) + "; everyone else needs " + (P.min_calls || 20) + " first."
      : "Nobody's record can be judged yet: an author needs " + (P.min_calls || 20) + " counted calls before a hit rate means anything.") +
      " A zone reached is not the same as a profitable trade. These are other people's public views, quoted with a link, not this project's forecasts.");
    return M.takeaway(parts, (rows[0] || sig[0] || {}).published);
  }

  /* The page's answer first: what each outside source expects now, with today's distance. */
  function nowCard(P) {
    var zones = openZones(P), sig = pendingSignals(P).concat((P.signals || []).filter(function (r) { return r.outcome === "observation"; }));
    if (!zones.length && !sig.length) { return null; }
    var items = zones.map(function (r) {
      var d = distance(r), o = thesisOverlap(r);
      return h("div", { class: "cond" }, [
        h("div", { class: "cond-head" }, [h("b", { text: r.author + ": " + M.label(r.asset) + " " + (KIND[r.kind] || r.kind).toLowerCase() }), h("span", { class: "badge na", text: "open" })]),
        h("p", { class: "now", text: zone(r) + " " + (r.unit || "USD") + ", published " + M.date(r.published) + (d ? "; " + d : "") + "." }),
        o ? h("p", { text: o }) : null,
        r.random_rate !== null && r.random_rate !== undefined ? h("p", { text: "Yardstick: before this call, a zone as wide and as far from the price was reached within " +
          (P.horizon_days || 365) + " days " + M.num(r.random_rate * 100, 0) + "% of the time. Reaching it proves little if that share is high." }) : null,
        r.backfilled ? h("p", { text: "Recorded late, so it will not count towards the author's record." }) : null
      ]);
    }).concat(sig.slice(0, 6).map(function (r) {
      var pending = r.outcome === "pending";
      return h("div", { class: "cond" }, [
        h("div", { class: "cond-head" }, [h("b", { text: r.author + ": " + (CATEGORY[r.category] || r.category).toLowerCase() + " on " + (r.asset_id ? M.label(r.asset_id) : r.asset) }),
          h("span", { class: "badge " + (pending ? "warn" : "na"), text: pending ? "checked " + M.date(r.due) : "observation" })]),
        r.statement ? h("p", { class: "now", text: r.statement }) : null,
        pending && r.base_rate !== null && r.base_rate !== undefined ? h("p", { text: "Yardstick: any " + r.horizon_months + "-month window went " + r.direction + " " + M.num(r.base_rate * 100, 0) + "% of the time." }) : null
      ]);
    }));
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h1", { text: "What outside analysts expect now" }), h("span", { class: "sub", text: zones.length + " open zone" + (zones.length === 1 ? "" : "s") + ", " + pendingSignals(P).length + " signal" + (pendingSignals(P).length === 1 ? "" : "s") + " waiting to be checked" })]),
      h("div", { class: "conds" }, items),
      h("p", { class: "note", text: "What it tells us: the open views of analysts this site follows, and how far the price is from each zone today. Quoted with a link to the source below; the wording is our paraphrase. " +
        "A yardstick next to a signal says how often the market moved that way anyway: a call that was likely to come true by chance proves little when it does." })
    ]);
  }

  function tableCard(P) {
    var rows = P.rows || [];
    var cols = [{ label: "Published", left: true }, { label: "Author", left: true }, { label: "Asset", left: true }, { label: "Kind", left: true },
      { label: "Zone" }, { label: "Status", left: true }];
    var table = h("table");
    table.appendChild(h("thead", {}, [h("tr", {}, cols.map(function (c) { return h("th", { class: c.left ? "left" : null, text: c.label }); }))]));
    var body = h("tbody");
    rows.forEach(function (r) {
      var st = STATUS[r.status] || ["not scored", "na"];
      var statusText = st[0] + (r.resolved_on && r.status !== "open" ? " on " + M.date(r.resolved_on) : "") +
        (r.days_to_hit !== null && r.days_to_hit !== undefined ? ", after " + r.days_to_hit + " day" + (r.days_to_hit === 1 ? "" : "s") : "") +
        (r.backfilled ? " · recorded late, not counted" : r.seen_before_recorded ? " · touched before it was recorded, not counted" : "") + (r.void ? ". " + r.void : "");
      body.appendChild(h("tr", {}, [
        h("td", { class: "left num", text: M.date(r.published) }),
        h("td", { class: "name left" }, [h("a", { href: /^https:\/\//.test(r.url || "") ? r.url : null, target: "_blank", rel: "noopener noreferrer", text: r.author }), h("small", { text: "source ↗" })]),
        h("td", { class: "left", text: M.label(r.asset) }),
        h("td", { class: "left", text: KIND[r.kind] || r.kind }),
        h("td", { class: "num" }, [document.createTextNode(zone(r)), r.unit ? h("br") : null, r.unit ? h("small", { text: r.unit }) : null]),
        h("td", { class: "left wrap " + (st[1] === "pos" ? "pos-t" : st[1] === "neg" ? "neg-t" : ""), text: statusText })
      ]));
      if (r.scenario) {
        body.appendChild(h("tr", {}, [h("td", { class: "left note wrap", colspan: "6", text: "Author's scenario, in our words: " + r.scenario })]));
      }
    });
    table.appendChild(body);
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Price zones: " + openZones(P).length + " open, " + rows.filter(function (r) { return r.status === "hit"; }).length + " reached" }), h("span", { class: "sub", text: "Zones published by other analysts" })]),
      h("p", { class: "note", text: "What it tells us: which price zones outside analysts have published, when, and whether the price has reached them since. " +
        "Each row links to the original video or post; the scenario line is our short paraphrase of the author's reasoning, not a quote. " +
        "A zone counts as reached when a daily bar trades inside it within " + (P.horizon_days || 365) + " days; one that is redrawn, invalidated or expires is a miss. " +
        "Zones written down more than a week after publication are shown but never counted, because they were chosen with hindsight; so is a zone the price touched between its publication and the day it was written down. " +
        "A reached zone shows how many days it took. Reaching a zone is not the same as a profitable trade." }),
      rows.length ? h("div", { class: "table-wrap" }, [table]) : h("p", { class: "sub", text: "No zones recorded yet." })
    ]);
  }

  /* Price with each zone drawn from its publication to its deadline or resolution (audit VIS-11). */
  function zoneEnd(r, P) {
    if (r.resolved_on && r.status !== "open") { return r.resolved_on; }
    var d = new Date(r.published + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + (P.horizon_days || 365));
    return d.toISOString().slice(0, 10);
  }
  var ui = { asset: null };
  function zonesChartCard(P) {
    var prices = P.prices || {};
    var assets = Object.keys(prices).filter(function (a) {
      return (P.rows || []).some(function (r) { return r.asset === a && r.status !== "void"; });
    });
    if (!assets.length) { return null; }
    function count(a) { return (P.rows || []).filter(function (r) { return r.asset === a && r.status !== "void"; }).length; }
    assets.sort(function (a, b) { return count(b) - count(a) || (a < b ? -1 : 1); });
    if (assets.indexOf(ui.asset) < 0) { ui.asset = assets[0]; }
    var head = h("div", { class: "card-head" }), controls = h("div", { class: "controls" }), legend = h("div", { class: "legend" });
    var node = h("div", { class: "chart tall", role: "img" }), note = h("p", { class: "note" });
    var card = h("section", { class: "card", id: "calls-zones-chart" }, [head, controls, legend, node, note]);
    var chart = null;
    function draw() {
      var a = ui.asset, p = prices[a];
      var zones = (P.rows || []).filter(function (r) { return r.asset === a && r.status !== "void"; });
      var unit = (zones[0] || {}).unit || "USD";
      var reached = zones.filter(function (r) { return r.status === "hit"; }).length, open = zones.filter(function (r) { return r.status === "open"; }).length;
      card.setAttribute("data-source", (a === "btc" || a === "eth" ? "Coinbase daily candles" : "Yahoo Finance") + "; zones from the authors linked in the table below");
      card.setAttribute("data-asof", p.dates[p.dates.length - 1]);
      head.replaceChildren(h("h2", { text: M.label(a) + ": " + zones.length + " zone" + (zones.length === 1 ? "" : "s") + " from outside analysts, " + reached + " reached, " + open + " open" }),
        h("span", { class: "sub", text: unit + ", weekly close; each box runs from publication to the day it was resolved or its " + (P.horizon_days || 365) + "-day deadline" }));
      controls.replaceChildren(M.segmented(assets.map(function (x) { return [x, M.label(x)]; }), a, function (x) { ui.asset = x; draw(); }, "Asset"));
      var buy = M.css("--series-4"), sell = M.css("--series-2"), line = M.css("--ink");
      legend.replaceChildren(
        h("span", {}, [h("i", { class: "key-line", style: "background:" + line }), M.label(a) + " weekly close"]),
        h("span", {}, [h("i", { class: "key-box", style: "background:" + buy }), "buy zone"]),
        h("span", {}, [h("i", { class: "key-box", style: "background:" + sell }), "sell zone"]));
      note.textContent = "What it tells us: where each outside analyst's zone sat against the price, how long it had, and whether the price got there. " +
        "A box starts on the day the zone was published and ends when it was reached, invalidated or redrawn, or else at its deadline; boxes running past today are still open. " +
        "A zone is scored on daily highs and lows; this chart shows weekly closes, so a zone can be reached by an intraday move the line does not show. Hover a box for the author and status.";
      var lows = p.low.filter(function (v) { return v !== null; }), highs = p.high.filter(function (v) { return v !== null; });
      var lo = Math.min.apply(null, lows.concat(zones.map(function (r) { return r.zone_low; })));
      var hi = Math.max.apply(null, highs.concat(zones.map(function (r) { return r.zone_high; })));
      var log = hi / lo > 4;
      var lastEnd = zones.map(function (r) { return zoneEnd(r, P); }).concat([p.dates[p.dates.length - 1]]).sort().pop();
      if (chart) { M.dropChart(chart); }
      chart = M.makeChart(node);
      var opt = M.chartBase();
      opt.grid = { left: 64, right: 24, top: 16, bottom: 34 };
      opt.xAxis = M.timeAxis({ max: lastEnd });
      opt.yAxis = log ? M.valueAxis({ type: "log", logBase: 10, min: lo * 0.85, max: hi * 1.1, minorSplitLine: { show: false } }) : M.valueAxis({ min: lo * 0.95, max: hi * 1.05 });
      opt.yAxis.axisLabel = Object.assign({}, opt.yAxis.axisLabel, { showMinLabel: false, showMaxLabel: false });
      opt.tooltip.formatter = function (params) {
        var x = params[0];
        return M.tooltipRows(M.date(echarts.format.formatTime("yyyy-MM-dd", x.value[0])), [{ name: "weekly close", color: line, value: M.num(x.value[1], x.value[1] >= 1000 ? 0 : 2) + " " + unit }]);
      };
      var areas = zones.map(function (r, k) {
        var color = r.kind === "sell_zone" ? sell : buy, st = (STATUS[r.status] || ["not scored"])[0];
        // Boxes that overlap an earlier one get their label one line lower, so labels stay legible.
        var stack = zones.slice(0, k).filter(function (o) {
          return o.zone_low < r.zone_high && r.zone_low < o.zone_high && o.published <= zoneEnd(r, P) && r.published <= zoneEnd(o, P);
        }).length;
        return [{ name: r.author.split(" (")[0] + " · " + st, xAxis: r.published, yAxis: r.zone_low,
          itemStyle: { color: M.alpha(color, r.status === "open" ? 0.18 : 0.3), borderColor: color, borderWidth: 1, borderType: r.status === "open" ? "dashed" : "solid" },
          label: { show: true, position: "insideTopLeft", offset: [0, stack * 13], color: M.css("--ink-2"), fontSize: 10, formatter: r.author.split(" (")[0] + " · " + st },
          tooltip: { formatter: function () {
            return M.tooltipRows(r.author + ", " + (KIND[r.kind] || r.kind).toLowerCase(), [
              { name: "zone", color: color, value: zone(r) + " " + unit }, { name: "published", color: color, value: M.date(r.published) },
              { name: "status", color: color, value: st + (r.resolved_on && r.status !== "open" ? " " + M.date(r.resolved_on) : "") }]);
          } } },
          { xAxis: zoneEnd(r, P), yAxis: r.zone_high }];
      });
      opt.series = [{
        name: M.label(a), type: "line", showSymbol: false, data: p.dates.map(function (d, i) { return [d, p.close[i]]; }),
        lineStyle: { width: 2, color: line }, itemStyle: { color: line },
        endLabel: M.endTag(line, function (v) { return M.num(v, v >= 1000 ? 0 : 2); }),
        markArea: { data: areas, tooltip: { trigger: "item" } },
        markLine: { silent: true, symbol: "none", lineStyle: { color: M.css("--muted"), type: "dotted" }, label: { formatter: "today", color: M.css("--muted"), fontSize: 10 },
          data: [{ xAxis: p.dates[p.dates.length - 1] }] }
      }];
      chart.setOption(opt);
      var foot = node.nextElementSibling;
      if (foot && foot.classList.contains("fig-foot")) { foot.remove(); }   // the source line follows the asset
      if (card.isConnected) { M.addFigureFeet(); }
    }
    card.afterMount = draw;
    return card;
  }

  function summaryCard(P) {
    if (!P.summary || !P.summary.length) { return null; }
    var cols = [{ label: "Author", left: true }, { label: "Zones" }, { label: "Counted" }, { label: "Reached" }, { label: "Open" },
      { label: "Touched at all" }, { label: "Random zones would touch" }, { label: "Chance of as many by luck" }, { label: "Verdict", left: true }];
    var body = P.summary.map(function (s) {
      var luck = s.expected_touches === null || s.expected_touches === undefined ? "–" : M.num(s.expected_touches, 1) + " of " + s.judged;
      return [s.author, String(s.calls), String(s.counted), String(s.hits) + (s.hits && s.median_days_to_hit !== null && s.median_days_to_hit !== undefined ? " (median " + M.num(s.median_days_to_hit, 0) + " days)" : ""), String(s.open),
        s.judged ? String(s.touches) : "–", luck, s.touch_chance === null || s.touch_chance === undefined ? "–" : M.num(s.touch_chance * 100, 0) + "%",
        s.verdict === "too few" ? "too few to judge (needs " + P.min_calls + ")" : "readable"];
    });
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: P.summary.every(function (s) { return s.verdict === "too few"; }) ? "Track record: too early to judge anyone" : "Track record so far" })]),
      M.dataTable(cols, body),
      h("p", { class: "note", text: "What it tells us: how often each author's zones were reached. With fewer than " + P.min_calls +
        " counted zones the share is meaningless: at a true 70% hit rate, twenty zones still give anything from about 50% to 85%. " +
        "The yardstick: for each zone, the share of earlier days on which a zone of the same width and the same distance from that day's price was reached within the horizon. " +
        "Summed over an author's counted zones, it says how many touches luck alone would have produced; an author with skill touches clearly more. " +
        "Zones of one author overlap in time, so the chance shown is a rough guide." })
    ]);
  }

  /* ---------- signals and theses (sources that do not publish zones) ---------- */

  var CATEGORY = { warning: "Warning", analogy: "Historical analogy", opportunity: "Opportunity", direction: "Direction" };
  var DIRECTION = { up: "up", down: "down", none: "–" };
  var OUTCOME = {
    right: ["went that way", "pos"], wrong: ["went the other way", "neg"], pending: ["pending", "na"],
    observation: ["observation, not scored", "na"], "no prices": ["no prices", "na"]
  };

  function outcomeText(r) {
    var o = OUTCOME[r.outcome] || [r.outcome, "na"];
    var text = o[0];
    if (r.outcome === "pending" && r.due) { text += " until " + M.date(r.due); }
    if (r.change !== null && r.change !== undefined) { text += " (" + M.pct(r.change) + ")"; }
    if (r.base_rate !== null && r.base_rate !== undefined) {
      text += "; any " + r.horizon_months + "-month window went " + r.direction + " " + M.num(r.base_rate * 100, 0) + "% of the time";
    }
    return { text: text, cls: o[1] === "pos" ? "pos-t" : o[1] === "neg" ? "neg-t" : "" };
  }

  function signalsCard(P) {
    var rows = P.signals || [];
    var cols = ["Published", "Author", "Type", "Asset", "Direction", "Horizon", "Outcome"];
    var table = h("table");
    table.appendChild(h("thead", {}, [h("tr", {}, cols.map(function (c, i) { return h("th", { class: i === 5 ? null : "left", text: c }); }))]));
    var body = h("tbody");
    rows.forEach(function (r) {
      var o = outcomeText(r);
      body.appendChild(h("tr", {}, [
        h("td", { class: "left num", text: M.date(r.published) }),
        h("td", { class: "name left" }, [h("a", { href: /^https:\/\//.test(r.url || "") ? r.url : null, target: "_blank", rel: "noopener noreferrer", text: r.author }), h("small", { text: "source ↗" })]),
        h("td", { class: "left", text: CATEGORY[r.category] || r.category }),
        h("td", { class: "left", text: r.asset_id ? M.label(r.asset_id) : r.asset }),
        h("td", { class: "left", text: DIRECTION[r.direction] || "–" }),
        h("td", { class: "num", text: r.horizon_months ? r.horizon_months + " mo" : "–" }),
        h("td", { class: "left " + o.cls, text: o.text })
      ]));
      var extra = [r.statement ? "In our words: " + r.statement : null,
        r.analogy_period ? "Compared with: " + r.analogy_period + "." : null,
        r.condition ? "Condition: " + r.condition + "." : null,
        r.positioning ? "Author's positioning: " + r.positioning + "." : null].filter(Boolean).join(" ");
      if (extra) { body.appendChild(h("tr", {}, [h("td", { class: "left note wrap", colspan: "7", text: extra })])); }
    });
    table.appendChild(body);
    var scored = rows.filter(function (r) { return r.outcome === "right" || r.outcome === "wrong"; });
    var right = scored.filter(function (r) { return r.outcome === "right"; }).length;
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: scored.length ? "Signals and theses: " + right + " of " + scored.length + " went the stated way" : "Signals and theses: none checked yet" }),
        h("span", { class: "sub", text: "Warnings, historical analogies, opportunities and directions" })]),
      h("p", { class: "note", text: "What it tells us: what analysts who do not draw price zones (such as Bravos Research) flag in each video, and whether it played out. " +
        "Each video is read twice by machine, independently; a signal is recorded only when both reads give the same asset, direction and time frame (a third read decides a disagreement). " +
        "A signal with an asset, a direction and a time frame is checked when the time frame ends, against how often any window of that length went the same way. " +
        "Signals without a time frame are kept as observations; historical analogies are candidates to check on our own data, as the China M2 and gold table on the Macro page does." +
        (scored.length ? " So far " + right + " of " + scored.length + " scored signals went the stated way." : "") }),
      rows.length ? h("div", { class: "table-wrap" }, [table]) : h("p", { class: "sub", text: "No signals recorded yet. Videos are read daily; the first entries appear after the next run." })
    ]);
  }

  M.registerPage("calls", "Outside views", 75, function () {
    var P = pd();
    return [takeaway(P), nowCard(P), zonesChartCard(P), tableCard(P), signalsCard(P), summaryCard(P)].filter(Boolean);
  });
})();
