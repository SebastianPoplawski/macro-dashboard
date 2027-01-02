/* Industries: one page per industry group (requirement D2c), reached by a button on
   the Industries page. Page data from Python: MTF.data.page_data.industries
   (see src/mtf/site/pages/industries.py).
   Order of each page: what the system says (ranking rows and setups of the
   members), the members against the S&P 500 in PLN, then long history from US
   sector ETFs (display-only stand-ins, USD, total return) relative to SPY, the
   base-rate table and the macro drivers as context. */
(function () {
  "use strict";
  var h = MTF.h;

  var NAMES = {
    spy: "S&P 500 (SPY)", xlk: "US technology (XLK)", smh: "Semiconductors (SMH)", xle: "US energy (XLE)",
    ura: "Uranium (URA)", xlf: "US financials (XLF)", kbe: "US banks (KBE)", xlv: "US health care (XLV)",
    ihe: "US pharma (IHE)", ita: "US aerospace and defense (ITA)", xli: "US industrials (XLI)", xlb: "US materials (XLB)",
    DFII10: "10-year real yield (TIPS)", DCOILWTICO: "WTI crude (spot)", T10Y2Y: "Curve 10Y – 2Y",
    BAA10Y: "Baa bond spread over 10Y", copper_fut: "Copper (futures)", indpro_yoy: "US industrial production y/y"
  };
  var UNITS = { DFII10: "%", DCOILWTICO: "USD/bbl", T10Y2Y: "pp", BAA10Y: "pp", copper_fut: "USD/lb", indpro_yoy: "%" };
  var DRIVER_NOTES = {
    DFII10: "What it tells us: growth-stock valuations are sensitive to the real interest rate; a rising real yield is a headwind for tech. Context, not a signal.",
    DCOILWTICO: "What it tells us: energy company profits follow the oil price. Context, not a signal.",
    T10Y2Y: "What it tells us: banks borrow short and lend long, so a steeper curve tends to help their lending margin, all else equal; deposit costs, credit losses and the duration of their bond holdings matter as much. Context, not a signal.",
    BAA10Y: "What it tells us: a wider credit spread means risk is priced higher and banks usually set aside more for losses. Context, not a signal.",
    copper_fut: "What it tells us: copper is often read as a gauge of industrial demand. Context, not a signal.",
    indpro_yoy: "What it tells us: whether US factory output is growing or shrinking year on year, after its publication lag. Context, not a signal."
  };

  function name(key) { return NAMES[key] || key; }
  function route(id) { return "industry-" + id; }
  function pd() { return (MTF.data.page_data || {}).industries || {}; }
  function heading(text) { return h("h2", { class: "section-title", text: text }); }
  function rowsFor(ids) {
    var byId = {};
    MTF.data.ranking.rows.forEach(function (r) { byId[r.id] = r; });
    return ids.map(function (id) { return byId[id]; }).filter(Boolean);
  }

  /* Relative strength a / b on common weekly dates, 100 = first common week. */
  function relative(a, b) {
    var out = [], base = null;
    for (var i = 0; i < a.dates.length; i++) {
      var x = a.values[i], y = b.values[i];
      if (x === null || y === null || x <= 0 || y <= 0) { if (base !== null) { out.push([a.dates[i], null]); } continue; }
      if (base === null) { base = x / y; }
      out.push([a.dates[i], x / y / base * 100]);
    }
    return out;
  }

  /* What the system says, in one sentence per member: rank, trend, candidate, setup. */
  function verdictCard(group) {
    var rows = rowsFor(group.members), top = MTF.data.ranking.top_n;
    var setupIds = MTF.data.setups.rows.filter(function (r) { return r.date === MTF.data.setups.date; }).map(function (r) { return r.id; });
    var items = rows.map(function (r) {
      var candidate = r.rank_eligible !== null && r.rank_eligible <= top;
      return {
        name: MTF.label(r.id),
        value: r.rank_all === null ? "–" : "#" + r.rank_all + " of " + MTF.data.ranking.rows.length,
        detail: "momentum " + MTF.pct(r.momentum),
        status: candidate ? "pos" : (r.trend_ok ? "na" : "neg"),
        statusText: candidate ? "candidate (top five)" : (r.trend_ok ? "uptrend, outside the top five" : "below the trend filter") +
          (setupIds.indexOf(r.id) >= 0 ? " · setup this week" : "")
      };
    });
    var state = MTF.data.regime.state;
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h1", { text: group.title }),
        h("span", { class: "sub", text: "Ranking of " + MTF.date(MTF.data.ranking.date) + " · regime: " + (MTF.STATE_LABELS[state] || state || "–") })]),
      h("p", { class: "note" }, [h("a", { href: "#industries", text: "← all industries" })]),
      rows.length ? MTF.statTiles(items) : h("p", { class: "sub", text: "No instrument from this industry is in the ranking." }),
      group.note ? h("p", { class: "note", text: group.note }) : null
    ]);
  }

  /* "Since 1998: US technology (XLK) is 38% ahead of the S&P 500, Semiconductors (SMH) 33% ahead". */
  function relativeTitle(series) {
    var parts = series.map(function (s) {
      var v = MTF.lastValue(s.data.map(function (p) { return p[1]; }));
      if (v === null) { return null; }
      var gap = Math.round(v - 100);
      return s.name + " " + (gap >= 0 ? "+" : "−") + Math.abs(gap) + "%";
    }).filter(Boolean);
    if (!parts.length) { return "Relative strength against the S&P 500"; }
    var since = series.map(function (s) { return s.data[0][0]; }).sort()[0].slice(0, 4);
    return "Since " + since + ", against the S&P 500: " + parts.join(", ");
  }
  function relativeCard(group, P) {
    var bench = P.benchmark ? MTF.series(P.benchmark) : null;
    if (!bench || !group.stand_ins.length) { return null; }
    var series = group.stand_ins.map(function (key) {
      var s = MTF.series(key);
      return s ? { name: name(key), data: relative(s, bench), dec: 1 } : null;
    }).filter(function (s) { return s && s.data.length; });
    if (!series.length) { return null; }
    return MTF.timeChartCard({
      title: relativeTitle(series), id: "industry-relative",
      sub: "100 = first common week · since " + MTF.date(series.map(function (s) { return s.data[0][0]; }).sort()[0]),
      series: series, log: false, recessions: true, dec: 1, lines: [{ value: 100 }],
      note: "What it tells us: whether this industry has been beating or lagging the broad market, over decades. US sector funds divided by SPY, both with dividends reinvested, in USD, weekly points. " +
        "A rising line means the industry is doing better than the S&P 500. This is a long stand-in history, not the UCITS funds in the ranking."
    });
  }

  function changeTable(group, P) {
    if (!group.table.length) { return null; }
    var cols = [{ label: "Fund / SPY", left: true }]
      .concat(P.years.map(function (n) { return { label: n === 1 ? "1 year" : n + " years" }; }))
      .concat([{ label: "From peak" }, { label: "Peak date" }, { label: "History from" }]);
    var rows = group.table.map(function (r) {
      return [name(r.key)]
        .concat(r.changes.map(function (c) { return { text: MTF.pct(c, 0), cls: MTF.tone(c) }; }))
        .concat([{ text: MTF.pct(r.from_high, 0), cls: MTF.tone(r.from_high) }, MTF.date(r.high_date), MTF.date(r.first)]);
    });
    return h("section", { class: "card", id: "industry-table" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Change in relative strength" }), h("span", { class: "sub", text: MTF.date(P.as_of) })]),
      MTF.dataTable(cols, rows),
      h("p", { class: "note", text: "What it tells us: how much the industry gained or lost against the S&P 500 over each horizon, and how far it sits below its best relative level. " +
        "+20% means the fund / SPY ratio rose 20%. The peak is the highest weekly ratio so far. An empty cell means the history is too short." })
    ]);
  }

  function quantileText(q, n) {
    if (n === 5) { return ["weakest 20% of history", "20–40% of history", "middle of history (40–60%)", "60–80% of history", "strongest 20% of history"][q - 1] + " (quintile " + q + "/5)"; }
    return "quantile " + q + "/" + n;
  }

  function baseRateCard(group, P) {
    var rows = group.table.filter(function (r) { return r.base_rate; });
    if (!rows.length) { return null; }
    var cols = [{ label: "Fund / SPY", left: true }, { label: "Now, " + P.momentum_weeks + " wk" }, { label: "Historical group", left: true },
      { label: "Cases" }, { label: "Median after" }, { label: "Positive" }, { label: "All weeks: median" }, { label: "Positive" }, { label: "Sample" }];
    var body = rows.map(function (r) {
      var b = r.base_rate, e = b.episodes, a = b.all_weeks;
      return [name(r.key), { text: MTF.pct(b.momentum_now, 1), cls: MTF.tone(b.momentum_now) }, quantileText(b.quantile_now, b.quantiles),
        String(e.count), { text: MTF.pct(e.median, 1), cls: MTF.tone(e.median) }, e.positive === null ? "–" : MTF.pct(e.positive, 0).replace("+", ""),
        { text: MTF.pct(a.median, 1), cls: MTF.tone(a.median) }, a.positive === null ? "–" : MTF.pct(a.positive, 0).replace("+", ""), String(a.count)];
    });
    // Dot plot (audit VIS-15): each case against the spread of all non-overlapping weeks.
    var dots = MTF.outcomeDots({
      rows: rows.map(function (r) {
        var b = r.base_rate;
        return { label: name(r.key).replace(/^US (\w)/, function (m, c) { return c.toUpperCase(); }), base: MTF.quantiles(b.all_weeks.values),
          values: (b.episodes.values || []).map(function (v, i) { return { value: v, name: "case " + (i + 1) + " of " + b.episodes.count }; }) };
      }),
      eventLabel: "each earlier case in today's quintile",
      baseLabel: "all weeks: middle half (box), 80% (whiskers)",
      ariaLabel: "Relative return over the next " + P.forward_weeks + " weeks after each case against all weeks"
    });
    var card = h("section", { class: "card", id: "industry-base-rate", "data-source": "Yahoo Finance (US sector ETFs, total return, USD)" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "What followed when relative strength was similar" }),
        h("span", { class: "sub", text: "a description of the past, with hindsight" })]),
      MTF.dataTable(cols, body),
      h("p", { class: "sub", text: "Relative return against the S&P 500 over the next " + P.forward_weeks + " weeks:" }),
      dots,
      h("p", { class: "note", text: "What it tells us: whether a reading like today's has, in the past, been followed by better or worse relative returns than an average week. " +
        "The relative return of the last " + P.momentum_weeks + " weeks is placed in a quintile of the same measure over the history known by that week " +
        "(no look-ahead; only after five years of data). Cases are earlier weeks in the same quintile, at least " + P.forward_weeks + " weeks apart so they do not overlap. " +
        "\"After\" is the relative return over the next " + P.forward_weeks + " weeks. Next to it is the same for all weeks (the base rate). With a dozen cases, " +
        "a gap of a few points is within chance; the table forecasts nothing and is not a signal. In the dot plot each dot is one case, the diamond their median, " +
        "and the grey box the middle half of all weeks (whiskers: 80%); cases scattered across the box mean today's reading told little." })
    ]);
    card.afterMount = function () { if (dots.afterMount) { dots.afterMount(); } };
    return card;
  }

  function driverCard(key) {
    var s = MTF.series(key);
    if (!s) { return null; }
    var data = MTF.points(s.dates, s.values);
    if (!data.length) { return null; }
    return MTF.timeChartCard({
      title: MTF.standTitle(name(key), data, 2, UNITS[key] || s.unit), id: "industry-" + key,
      sub: "since " + MTF.date(data[0][0]), series: [{ name: name(key), data: data, unit: UNITS[key] || s.unit }],
      recessions: true, dec: 2, zero: key === "T10Y2Y" || key === "indpro_yoy" || key === "DFII10",
      log: key === "DCOILWTICO" || key === "copper_fut" ? false : undefined,
      note: (DRIVER_NOTES[key] || "") + " Weekly points."
    });
  }

  function groupTakeaway(group, P) {
    var parts = MTF.groupSentences(group.members, "instrument");
    group.table.forEach(function (r) {
      var b = r.base_rate;
      if (!b || b.episodes.count < 1) { return; }
      var gap = b.episodes.median - b.all_weeks.median, n = b.episodes.count;
      var band = b.quantiles === 5 ? ["weakest fifth", "second-weakest fifth", "middle fifth", "second-strongest fifth", "strongest fifth"][b.quantile_now - 1] + " of its history"
        : quantileText(b.quantile_now, b.quantiles);
      var plain = b.quantile_now === 1 ? "unusually weak against the market" : b.quantile_now === b.quantiles ? "unusually strong against the market" : "about normal against the market";
      parts.push(name(r.key) + " has been " + plain + " over the last half year (" + band + "). After the " + n + " similar case" + (n === 1 ? "" : "s") +
        " it went on to " + (b.episodes.median >= 0 ? "beat" : "trail") + " the S&P 500 by a median " + MTF.pct(Math.abs(b.episodes.median), 1).replace("+", "") + " over the next half year, against " +
        MTF.pct(b.all_weeks.median, 1) + " after an ordinary week" + (n < 6 ? "; too few cases to mean anything." : Math.abs(gap) < 0.05 ? "; a difference that could easily be chance." : "; with so few cases, weak evidence at best."));
    });
    return MTF.takeaway(parts.slice(0, 5), P.as_of);
  }

  function renderGroup(group) {
    var P = pd(), cards = [groupTakeaway(group, P), verdictCard(group)];
    if (group.members.length) {
      cards = cards.concat(MTF.bucketPage("sectors", { ids: group.members, title: group.title, tableTitle: "Instrument ranking", noun: "instrument" }));
      cards.push(MTF.setupsCard(group.members));
    }
    var rel = relativeCard(group, P), table = changeTable(group, P), base = baseRateCard(group, P);
    if (rel || table || base) { cards.push(heading("Long history against the market")); }
    [rel, table, base].forEach(function (c) { if (c) { cards.push(c); } });
    var drivers = group.drivers.map(driverCard).filter(Boolean);
    if (drivers.length) { cards.push(heading("Macro drivers")); cards = cards.concat(drivers); }
    return cards;
  }

  /* Buttons on the Industries page: one tile per group, plus the deeper bucket pages. */
  function groupButtons() {
    var P = pd(), top = MTF.data.ranking.top_n;
    var grid = h("div", { class: "tiles" });
    (P.groups || []).forEach(function (group) {
      var rows = rowsFor(group.members).sort(function (a, b) { return (a.rank_all || 999) - (b.rank_all || 999); });
      var best = rows[0], candidates = rows.filter(function (r) { return r.rank_eligible !== null && r.rank_eligible <= top; }).length;
      var rs = group.table[0] && group.table[0].base_rate;
      grid.appendChild(h("a", { class: "tile", href: "#" + route(group.id) }, [
        h("span", { class: "tile-name", text: group.title }),
        h("span", { class: "tile-value num", text: best && best.rank_all !== null ? "#" + best.rank_all : "–" }),
        h("span", { class: "tile-change", text: rs ? "US fund vs S&P 500, " + Math.round(P.momentum_weeks / 4.33) + " months: " + MTF.pct(rs.momentum_now, 0) : "" }),
        h("span", { class: "tile-status " + (candidates ? "pos" : best && best.rank_all > MTF.data.ranking.rows.length * 0.66 ? "neg" : "na"),
          text: candidates ? "leader: " + candidates + " in the top five" : best && best.rank_all > MTF.data.ranking.rows.length * 0.66 ? "laggard" : "middle of the pack" })
      ]));
    });
    [["commodities", "Commodities"], ["regions", "Regions"], ["bonds", "Bonds"]].forEach(function (p) {
      grid.appendChild(h("a", { class: "tile", href: "#" + p[0] }, [
        h("span", { class: "tile-name", text: p[1] }), h("span", { class: "tile-change", text: "separate page →" })
      ]));
    });
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h1", { text: "Where market leadership is: leaders and laggards" }), h("span", { class: "sub", text: "Ranking of " + MTF.date(MTF.data.ranking.date) })]),
      h("p", { class: "note", text: "What it tells us: which industries are leading. Each tile shows the best rank of the industry's funds among all " + MTF.data.ranking.rows.length + " instruments (#1 is the strongest), " +
        "and how a US fund of that industry did against the S&P 500 over the last half year. This is relative price strength, not a measure of money flowing in or out. Tap a tile to open the industry page." }),
      grid
    ]);
  }

  function overviewTakeaway() {
    var P = pd(), top = MTF.data.ranking.top_n, lead = [], lag = [];
    (P.groups || []).forEach(function (group) {
      var c = rowsFor(group.members).filter(function (r) { return r.rank_eligible !== null && r.rank_eligible <= top; }).length;
      if (c) { lead.push(group.title.toLowerCase()); }
      if (!rowsFor(group.members).some(function (r) { return r.trend_ok; })) { lag.push(group.title.toLowerCase()); }
    });
    var parts = [];
    parts.push(lead.length ? "Relative price strength is concentrated in " + MTF.listText(lead) + ": these industries have instruments among the five strongest the system tracks." :
      "None of the industry groups has an instrument in the top five right now.");
    if (lag.length) { parts.push("Every instrument in " + MTF.listText(lag) + " is below its trend filter."); }
    parts = parts.concat(MTF.groupSentences(MTF.data.pages.sectors || [], "sector").slice(0, 1));
    parts.push("Strength measures past prices, not fund flows or a forecast; in the backtest, holding the strongest instruments did not beat MSCI World. Each industry page shows how unusual today's strength is against decades of history.");
    return MTF.takeaway(parts, MTF.data.ranking.date);
  }

  MTF.registerPage("industries", "Industries", 20, function () {
    var heat = MTF.relativeHeatmapCard(MTF.data.pages.sectors || [], MTF.data.meta.benchmark || "us_large", { id: "sectors-heatmap" });
    return [overviewTakeaway(), groupButtons()].concat(heat ? [heat] : [], MTF.bucketPage("sectors", { title: "All sectors", noun: "sector" }));
  });
  /* Group pages are registered for every possible id when data arrives; routes must exist
     before the first render, so they are registered from the config ids known at load time. */
  var registered = {};
  function registerGroups() {
    (pd().groups || []).forEach(function (group, i) {
      if (registered[group.id]) { return; }
      registered[group.id] = true;
      MTF.registerPage(route(group.id), group.title, 21 + i / 100, function () {
        var current = (pd().groups || []).filter(function (g) { return g.id === group.id; })[0];
        return current ? renderGroup(current) : [MTF.soonCard(group.title, "No data for this industry.")];
      }, { parent: "industries" });
    });
  }
  MTF.onData = (MTF.onData || []).concat([registerGroups]);
})();
