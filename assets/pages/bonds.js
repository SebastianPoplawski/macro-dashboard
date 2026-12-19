/* Obligacje: the bucket template, then US rates, spreads, credit and the
   drawdown of the long-bond ETF.
   Page data from Python: MTF.data.page_data.bonds (see src/mtf/site/pages/bonds.py).
   Rates and spreads are FRED series shown from their publication lag; they are
   display-only and never an input to a decision. */
(function () {
  "use strict";
  var h = MTF.h;

  var NAMES = {
    DGS10: "10-year yield", DGS2: "2-year yield", DFF: "Fed funds (effective)",
    DFII10: "10-year real yield (TIPS)", cpi_yoy: "CPI inflation y/y",
    T10Y2Y: "Spread 10y − 2y", T10Y3M: "Spread 10y − 3m",
    BAA10Y: "Spread Baa − 10y", BAMLH0A0HYM2: "Spread HY (OAS)"
  };
  var UNITS = { DGS10: "%", DGS2: "%", DFF: "%", DFII10: "%", cpi_yoy: "%", T10Y2Y: "pp", T10Y3M: "pp", BAA10Y: "pp", BAMLH0A0HYM2: "pp" };
  var page = {};
  var BY = {};
  function row(key) { return BY[key] || null; }
  /* "higher than 45% of weeks since 1962" from a readings row. */
  function rank(r) {
    if (!r || r.percentile === null || r.percentile === undefined) { return ""; }
    var p = r.percentile, since = r.first ? " since " + r.first.slice(0, 4) : "";
    if (p >= 99.5) { return "the highest" + since; }
    if (p <= 0.5) { return "the lowest" + since; }
    return p >= 50 ? "higher than " + MTF.percentile(p) + "% of weeks" + since : "lower than " + MTF.percentile(100 - p) + "% of weeks" + since;
  }

  function name(key) { return NAMES[key] || key; }
  function heading(text) { return h("h2", { class: "section-title", text: text }); }
  function lines(keys) {
    return keys.map(function (k) {
      var s = MTF.series(k);
      return s ? { name: name(k), data: MTF.points(s.dates, s.values), unit: UNITS[k] || s.unit, source: s.source } : null;
    }).filter(Boolean);
  }
  function since(list) {
    return list.map(function (s) { return s.data.length ? s.name + " from " + s.data[0][0].slice(0, 4) : ""; })
      .filter(Boolean).join(", ");
  }

  function ratesCard(pd) {
    var list = lines(pd.rates);
    if (!list.length) { return null; }
    return MTF.timeChartCard({
      title: row("DGS10") && row("DFF") ? "The 10-year Treasury yields " + MTF.num(row("DGS10").now, 2) + "%, the Fed's rate is " + MTF.num(row("DFF").now, 2) + "%" : "US interest rates (%)", id: "stopy", series: list, unit: "%", dec: 2, recessions: true,
      sub: "History: " + since(list),
      note: "What it tells us: where US policy and market rates stand and how fast they moved. Constant-maturity Treasury yields and the effective fed funds rate (FRED), weekly points. " +
        "Each value is shown from the day it could have been known (one-day lag)."
    });
  }

  function realCard(pd) {
    var list = lines(pd.real);
    if (!list.length) { return null; }
    return MTF.timeChartCard({
      title: row("DFII10") ? "10-year US inflation-protected Treasuries (TIPS) yield " + MTF.num(row("DFII10").now, 2) + "% above inflation, " + rank(row("DFII10")) : "Nominal yield, real yield and inflation (%)", id: "realna", series: list, unit: "%", dec: 2, recessions: true, zero: true,
      sub: "History: " + since(list),
      note: "What it tells us: whether US government bonds pay more than inflation. The real yield is the 10-year inflation-indexed Treasury (TIPS) yield, a US figure; it does not describe bonds in general or Polish bonds. CPI inflation y/y is monthly " +
        "and shown after its publication lag (about 50 days), which is why it looks like steps."
    });
  }

  function spreadCard(pd) {
    var list = lines(pd.spreads);
    if (!list.length) { return null; }
    return MTF.timeChartCard({
      title: row("T10Y2Y") ? (row("T10Y2Y").now >= 0 ? "The yield curve is positive again: long rates above short" : "The yield curve is inverted: short rates above long") : "Yield curve (pp)", id: "krzywa", series: list, unit: "pp", dec: 2, recessions: true, zero: true,
      sub: "History: " + since(list),
      note: "What it tells us: how long rates compare with short rates. Below zero the curve is inverted, which has often come before US recessions, with long and variable lags. A description of the past, not a forecast."
    });
  }

  function creditCard(pd) {
    var list = lines(pd.credit);
    if (!list.length) { return null; }
    var hy = list.filter(function (s) { return s.name === name("BAMLH0A0HYM2"); })[0];
    return MTF.timeChartCard({
      title: row("BAA10Y") && row("BAA10Y").percentile !== null ? (row("BAA10Y").percentile <= 20 ? "Credit spreads are tight: lenders ask little for risk" : row("BAA10Y").percentile >= 80 ? "Credit spreads are wide: lenders fear defaults" : "Credit spreads are in their normal range") : "Credit spreads (pp)", id: "kredyt", series: list, unit: "pp", dec: 2, recessions: true,
      sub: "History: " + since(list),
      note: "What it tells us: how much extra yield lenders demand from companies; rising spreads mean rising fear of defaults. Baa spread: yield on Baa-rated corporate bonds minus the 10-year Treasury (long history). " +
        (hy ? "The HY spread (OAS) is available on FRED only from " + MTF.date(hy.data[0][0]) + " (short history), so it cannot be compared with past crises. " : "") +
        "A higher spread means a larger premium for credit risk."
    });
  }

  function readingsCard(pd) {
    if (!pd.table || !pd.table.length) { return null; }
    var cols = [{ label: "Series", left: true }, { label: "Now" }]
      .concat(pd.weeks.map(function (n) { return { label: n + " weeks ago" }; }))
      .concat([{ label: "Percentile" }, { label: "History from" }]);
    var rows = pd.table.map(function (r) {
      var unit = UNITS[r.key] || "";
      // The date of the reading itself, shown when it is more than a few days older than the table's week
      // (monthly series always are; a daily series that is means its source stopped updating).
      var age = (Date.parse(pd.as_of) - Date.parse(r.last_date)) / 86400000;
      var stale = age > 4 ? " (reading of " + MTF.date(r.last_date) + ")" : "";
      return [name(r.key) + " (" + unit + ")" + stale, MTF.num(r.now, 2)]
        .concat(r.ago.map(function (v) { return MTF.num(v, 2); }))
        .concat([r.percentile === null ? "–" : MTF.num(r.percentile, 1) + "%", r.first ? r.first.slice(0, 4) : "–"]);
    });
    return h("section", { class: "card", id: "odczyty" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Where rates stand against their own history" }), h("span", { class: "sub", text: "Week of " + MTF.date(pd.as_of) })]),
      MTF.dataTable(cols, rows),
      h("p", { class: "note", text: "What it tells us: how unusual today's level is. Percentile: the share of weeks since the start of each series (column “History from”) with a value no higher than today. " +
        "Computed from the past only, each series within its own history, so percentiles of series with different lengths are not comparable." })
    ]);
  }

  /* Drawdown of the long-bond ETF from its running high (past only), weekly PLN closes. */
  function drawdownCard(pd) {
    var P = MTF.data.prices, id = pd.long_bond;
    if (!id || !P || !P[id]) { return null; }
    var data = [], peak = null, worst = null, worstIso = null;
    for (var i = 0; i < P.dates.length; i++) {
      var v = P[id][i];
      if (v === null || v <= 0) { if (peak !== null) { data.push([P.dates[i], null]); } continue; }
      peak = peak === null ? v : Math.max(peak, v);
      var dd = (v / peak - 1) * 100;
      if (worst === null || dd < worst) { worst = dd; worstIso = P.dates[i]; }
      data.push([P.dates[i], dd]);
    }
    if (!data.length) { return null; }
    var now = MTF.lastValue(data.map(function (p) { return p[1]; }));
    return MTF.timeChartCard({
      title: now !== null && now < -20 ? "Long US bonds are still " + MTF.num(Math.abs(now), 0) + "% below their peak, in złoty" : "US Treasuries 20+: drawdown from peak (%)", id: "obsuniecie", unit: "%", dec: 1, zero: true, recessions: true,
      series: [{ name: MTF.label(id) + " (PLN)", data: data, dec: 1, unit: "%" }],
      sub: "now " + MTF.num(now, 1) + "% · deepest " + MTF.num(worst, 1) + "% (" + MTF.date(worstIso) + ")",
      note: "What it tells us: how much a holder of long US bonds has lost from the best point, in PLN. The ETF from the ranking (PLN, adjusted for distributions), weekly closes since its first listing " + MTF.date(data[0][0]) +
        ". Drawdown from the highest close up to each week; it includes the USD/PLN move."
    });
  }

  /* Story: what bonds pay above inflation, against safe cash, and what that costs a holder in złoty. */
  function takeaway(pd) {
    var parts = [], real = row("DFII10"), ten = row("DGS10"), cpi = row("cpi_yoy"), baa = row("BAA10Y");
    if (real) {
      parts.push("10-year US inflation-protected Treasuries (TIPS) pay " + MTF.num(real.now, 2) + "% a year above inflation, " + rank(real) + "." +
        (real.percentile >= 90 ? " For savers that is unusually generous; for gold and fast-growing companies it is a headwind, because money has a well-paid safe home." : ""));
    }
    if (ten && cpi) { parts.push("The 10-year Treasury yields " + MTF.num(ten.now, 2) + "% while US inflation runs at " + MTF.num(cpi.now, 2) + "%."); }
    var c = MTF.cash();
    if (c && c.current) { parts.push("A Polish saver gets " + MTF.num(c.current.rate, 2) + "% a year on a guaranteed 3-month PLN bank deposit (" + MTF.num(c.current.net, 2) + "% after tax), without price or currency risk for someone who spends in złoty."); }
    var dd = drawdownNow(pd);
    if (dd !== null && dd < -20) { parts.push("Holding long US bonds has hurt: the fund in the ranking is still " + MTF.num(Math.abs(dd), 0) + "% below its best level in złoty."); }
    if (baa && baa.percentile !== null) {
      parts.push(baa.percentile <= 20 ? "Companies borrow cheaply (credit spreads " + rank(baa) + "): calm, but little cushion if the mood turns."
        : baa.percentile >= 80 ? "Lenders demand a lot from companies, a sign of stress." : "");
    }
    return MTF.takeaway(parts, pd.as_of);
  }

  function drawdownNow(pd) {
    var P = MTF.data.prices, id = pd.long_bond;
    if (!id || !P || !P[id]) { return null; }
    var peak = null, last = null;
    P[id].forEach(function (v) { if (v !== null && v > 0) { peak = peak === null ? v : Math.max(peak, v); last = v / peak - 1; } });
    return last === null ? null : last * 100;
  }

  /* The safe cash rate: what money earns where it can be withdrawn within three months. */
  function cashCard() {
    var c = MTF.cash();
    if (!c) { return null; }
    var cur = c.current, data = [];
    for (var i = 0; i < (c.dates || []).length; i++) { if (c.values[i] !== null) { data.push([c.dates[i], c.values[i]]); } }
    var events = (c.entries || []).map(function (e) { return { date: e.from, label: MTF.num(e.rate, 2) + "%" }; });
    var card = MTF.timeChartCard({
      title: cur ? "Safe cash pays " + MTF.num(cur.rate, 2) + "% a year, " + MTF.num(cur.net, 2) + "% after tax, with no price risk" : "Safe cash rate, PLN (% a year, gross)", id: "cash-rate",
      sub: cur ? "now " + MTF.num(cur.rate, 2) + "% · " + MTF.num(cur.net, 2) + "% after tax · set " + MTF.date(cur.from) : "not set",
      series: [{ name: "Safe cash rate", data: data, unit: "%", step: true }], dec: 2, range: "10", events: events,
      note: "What it tells us: the return available without market risk, which every result on this site has to beat. " +
        "From " + (cur ? MTF.date(c.entries[0].from) : "the first entry") + ": the average 3-month deposit in a guaranteed Polish bank, updated monthly" +
        (cur && cur.source ? " (latest source: " + cur.source + ")" : "") + ". Before that: the 3-month PLN interbank rate (WIBOR 3M) from FRED as history; deposits usually paid somewhat less. " +
        "Interest is taxed at " + Math.round(c.tax_rate * 100) + "%. An update older than " + c.stale_days + " days is flagged at the top of every page."
    });
    return card;
  }

  MTF.registerPage("bonds", "Bonds", 50, function () {
    var pd = (MTF.data.page_data || {}).bonds || {};
    BY = {};
    (pd.table || []).forEach(function (r) { BY[r.key] = r; });
    var bucket = MTF.bucketPage("bonds", { title: "Bonds", noun: "instrument" });
    if (!pd.rates) { return [takeaway(pd)].concat(bucket); }
    var cards = [takeaway(pd)];
    var readings = readingsCard(pd), rates = ratesCard(pd), real = realCard(pd), spread = spreadCard(pd), credit = creditCard(pd);
    /* Conclusion first: what bonds pay, then what safe cash pays and what holding bonds cost, then the detail. */
    [real, readings].forEach(function (c) { if (c) { cards.push(c); } });
    var cashC = cashCard(), dd = drawdownCard(pd);
    if (cashC || dd) { cards.push(heading("Bonds against safe cash")); }
    [cashC, dd].forEach(function (c) { if (c) { cards.push(c); } });
    if (rates || spread || credit) { cards.push(heading("Rates, curve and credit")); }
    [rates, spread, credit].forEach(function (c) { if (c) { cards.push(c); } });
    cards.push(heading("The bond funds in the ranking"));
    return cards.concat(bucket);
  });
})();
