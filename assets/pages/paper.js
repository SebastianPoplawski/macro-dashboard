/* Paper tests: strategies followed forward from the day their rules were written down.
   Page data from Python: MTF.data.page_data.paper (see src/mtf/site/pages/paper.py). */
(function () {
  "use strict";
  var M = MTF, h = MTF.h;
  var SCENARIOS = { convert_every_trade: "with currency conversion on every trade", currency_subaccounts: "with currency sub-accounts" };
  var SHORT = { convert_every_trade: "converted", currency_subaccounts: "sub-accounts" };

  function intro(pd) {
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h1", { text: "Paper test" })]),
      h("p", { text: "Strategies followed forward from the day their rules were written down. No real trades: it is the same simulation " +
        "as in the backtest, starting from cash and extended every night with new data." }),
      h("p", { class: "banner", text: "The years 2019–2026 are used up, so a new or changed strategy can only be tested honestly on weeks " +
        "that have not happened yet. No conclusion is drawn before " + (pd.evaluation_weeks || "–") + " weeks; after that each test is judged by " +
        "the gate that was in force when it was registered." }),
      h("p", { class: "note", text: "Another strategy can be added at any time. It gets its own start date and its own test; the rules of a running test are never changed." })
    ]);
  }

  /* What two years of paper trading can and cannot show: the power, stated before the results. */
  function limitsCard(pd) {
    var st = (pd.strategies || []).filter(function (x) { return x.ranking_quality; })[0];
    var q = st ? st.ranking_quality.summary : null;
    var weeks = pd.evaluation_weeks || 104;
    return h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "What this test can and cannot show" })]),
      h("p", { text: "It cannot show that a strategy beats the market. A top-five portfolio moves about 15% a year apart from MSCI World " +
        "(its tracking error in 2019–2026), so after " + weeks + " weeks only a lead of roughly 20 points a year would stand out from chance. " +
        "Any realistic edge is far smaller, so on that question the honest expectation at week " + weeks + " is “no evidence either way”." }),
      h("p", { text: "It can show whether the ranking sorts at all: whether the instruments it puts on top go on to do better than those at the bottom. " +
        "That question uses all ranked instruments every week instead of five holdings, so it has more power" +
        (q && q.detectable_ic !== null ? ": after " + weeks + " weeks a mean weekly rank correlation (IC) of about " + M.num(q.detectable_ic, 2) +
          " could be told apart from zero." : ".") +
        (st && st.ranking_quality.in_sample && st.ranking_quality.in_sample.mean_ic !== null ? " Before the test the ranking averaged " +
          M.num(st.ranking_quality.in_sample.mean_ic, 3) + " (" + M.date(st.ranking_quality.in_sample.from) + " to " + M.date(st.ranking_quality.in_sample.to) + ")" +
          (st.ranking_quality.hindsight && st.ranking_quality.hindsight.mean_ic !== null ? " and " + M.num(st.ranking_quality.hindsight.mean_ic, 3) + " in 2019–2026" : "") +
          ", both below that threshold: even this test will most likely end without a clear answer." : "") }),
      h("p", { text: "It can also show how a rule behaves in real time, week by week, against MSCI World and against safe cash, and it keeps the record honest: " +
        "every decision is written to the journal before its fills exist." }),
      h("p", { class: "note", text: "What it tells us: read the weekly numbers as a lesson in how noisy markets are, not as a score. " +
        "The reading at week " + weeks + " was fixed in advance: the ranking “sorts” if its mean weekly IC is positive with a t-value of at least " +
        (q ? M.num(q.t_threshold, 0) : "2") + ", “does not sort” if the mean is zero or below, and otherwise there is “no evidence”." })
    ]);
  }

  var READING = { running: "running", sorts: "sorts", "does not sort": "does not sort", "no evidence": "no evidence either way" };

  /* Does the ranking sort? Cumulative reading, quarterly settlement, and the weekly IC path. */
  function qualityCards(strategy, pd) {
    var rq = strategy.ranking_quality;
    if (!rq) return [];
    var q = rq.summary, cards = [];
    var head = [h("div", { class: "card-head" }, [h("h2", { text: "Does the ranking sort?" }),
      h("span", { class: "sub", text: q.weeks + " of " + q.planned_weeks + " weeks measured" })])];
    if (!q.weeks) {
      head.push(h("p", { text: "No complete week yet. A week counts once the open after the following decision exists." }));
    } else {
      head.push(M.dataTable([{ label: "Measure", left: true }, { label: "So far" }, { label: "Before the test" }, { label: "2019–2026 (hindsight)" }], [
        ["Mean weekly rank IC", M.num(q.mean_ic, 3), M.num(rq.in_sample.mean_ic, 3), M.num(rq.hindsight.mean_ic, 3)],
        ["t-value of the mean", q.reading === "running" ? M.num(q.t_value, 2) + " (too few weeks to read)" : M.num(q.t_value, 2), M.num(rq.in_sample.t_value, 2), M.num(rq.hindsight.t_value, 2)],
        ["t-value allowing for correlated weeks", rq.summary.t_value_hac === null || rq.summary.t_value_hac === undefined ? "–" : M.num(q.t_value_hac, 2) + (q.reading === "running" ? " (too few weeks to read)" : ""),
          M.num(rq.in_sample.t_value_hac, 2), M.num(rq.hindsight.t_value_hac, 2)],
        ["Weeks with a positive IC", q.positive_ic_share === null ? "–" : M.pct(q.positive_ic_share, 0).replace("+", ""), "", ""],
        ["Top five minus bottom five, per week", M.pct(q.mean_spread, 2), M.pct(rq.in_sample.mean_spread, 2), M.pct(rq.hindsight.mean_spread, 2)],
        ["Picks that beat the average instrument", q.hit_rate === null ? "–" : M.pct(q.hit_rate, 0).replace("+", "") + " (" + q.holding_periods + " holding periods)", "", ""],
        ["Reading", READING[q.reading] || q.reading, "", ""]
      ]));
    }
    head.push(h("p", { class: "note", text: "What it tells us: rank IC is the correlation between the order the ranking gave at Friday's close and the order of the next week's returns " +
      "of all ranked instruments in PLN (from the next open to the open after the following decision): +1 is a perfect order, 0 is none. Gross of costs and tax: " +
      "it measures sorting, not money. A mean IC of about " + M.num(q.detectable_ic, 2) + " is needed after " + q.planned_weeks + " weeks to stand out from chance" +
      (q.weeks_needed_at_current_ic ? "; at the current mean it would take about " + M.num(q.weeks_needed_at_current_ic, 0) + " weeks." : ".") +
      " The second t-value (Newey-West) allows each week's IC to be correlated with nearby weeks; it is shown as a check and does not change the reading fixed in advance, which uses the first." +
      " The columns on the right are the same measure on earlier years: before the test (the in-sample years) and 2019–2026, which were already used for the backtest verdict." }));
    cards.push(h("section", { class: "card" }, head));

    if (rq.quarters && rq.quarters.length) {
      cards.push(h("section", { class: "card" }, [
        h("div", { class: "card-head" }, [h("h2", { text: "Quarterly settlement" })]),
        M.dataTable([{ label: "Quarter", left: true }, { label: "Weeks" }, { label: "Mean IC" }, { label: "Weeks IC > 0" }, { label: "Top − bottom" },
          { label: "Picks beat average" }, { label: "Picks" }, { label: "All instruments" }],
          rq.quarters.map(function (r) {
            return [r.quarter, r.weeks === null ? "–" : String(r.weeks), { text: M.num(r.mean_ic, 3), cls: M.tone(r.mean_ic) },
              r.positive_ic === null ? "–" : String(r.positive_ic), { text: M.pct(r.mean_spread, 2), cls: M.tone(r.mean_spread) },
              r.picked ? r.hits + " of " + r.picked : "–", M.pct(r.picks, 1), M.pct(r.all, 1)];
          })),
        h("p", { class: "note", text: "What it tells us: one line per quarter, settled when the quarter ends. Picks and all instruments are mean returns per holding period " +
          "(four weeks), gross. A single quarter is a dozen weekly readings and says almost nothing on its own; the cumulative mean above is what counts." })
      ]));
    }
    if (rq.weeks && rq.weeks.dates.length > 1) {
      var sum = 0, path = rq.weeks.dates.map(function (d, i) { sum += rq.weeks.ic[i] || 0; return [d, sum / (i + 1)]; });
      cards.push(M.timeChartCard({
        title: "Mean weekly rank IC so far", sub: "cumulative mean from the first week", dec: 3, range: "max", tall: false,
        series: [{ name: "Mean IC", data: path }],
        lines: [{ value: 0, label: "no information" }].concat(q.detectable_ic ? [{ value: q.detectable_ic, label: "needed after " + q.planned_weeks + " weeks" }] : []),
        note: "What it tells us: whether the ranking's order has held up so far. Early weeks swing wildly; the line settles only after many weeks."
      }));
    }
    return cards;
  }

  var VARIANT = { system: "System", system_no_filter: "System without filter", ranking_only: "Ranking only", sixty_forty: "60/40" };
  function yesNo(x) { return x === null || x === undefined ? "–" : x ? "yes" : "no"; }

  /* Gate version 2: the definition, and the frozen 2019-2026 run read under it after the fact. */
  function gateCard(pd) {
    var g = pd.gate_v2;
    if (!g) return null;
    var body = [h("div", { class: "card-head" }, [h("h2", { text: "The gate for new strategies (version 2)" }),
      h("span", { class: "sub", text: "fixed " + M.date(g.adopted) })]),
      h("p", { text: "Every strategy registered from " + M.date(g.adopted) + " on must pass all three, after costs, tax and selling costs, with currency conversion on every trade:" }),
      h("ol", {}, [
        h("li", { text: "Beat safe cash after tax over the same weeks." }),
        h("li", { text: "Beat a benchmark with the same risk: MSCI World mixed with safe cash so that it swings as much as the strategy, rebalanced weekly. " +
          "The middle 90% of the bootstrapped difference in yearly growth must lie above zero." }),
        h("li", { text: "Fall no deeper than " + M.num(g.drawdown_limit, 1) + " times that benchmark's deepest drawdown." })
      ]),
      h("p", { class: "note", text: "Why: the first gate compared every strategy with 100% MSCI World, so a strategy that holds a third of its money in shares lost mostly " +
        "because it took less risk. Version 2 asks whether the signals add anything for the risk taken, and whether the risk was worth taking at all compared with a deposit. " +
        "Idle cash in a new test earns the safe rate. Tests registered earlier, including the one above, keep the gate they were registered with." })];
    var rows = g.hindsight || [];
    if (rows.length) {
      body.push(h("h3", { text: "Hindsight: the 2019–2026 backtest read under version 2" }));
      body.push(M.dataTable([{ label: "Variant", left: true }, { label: "Yearly growth" }, { label: "Safe cash" }, { label: "Same-risk benchmark" },
        { label: "Share of MSCI World in it" }, { label: "Against it, 90% range" }, { label: "Drawdown vs it" }, { label: "Beats cash" }, { label: "Beats same risk" }, { label: "Passes" },
        { label: "Edge over cash is real: alone" }, { label: "after all trials" }],
        rows.map(function (r) {
          function chance(x) { return x === null || x === undefined ? "–" : M.num(x * 100, 0) + "%"; }
          return [VARIANT[r.variant] || r.variant, M.pct(r.strategy_cagr), M.pct(r.cash_cagr), M.pct(r.matched_cagr),
            M.pct(r.share, 0).replace("+", "") + (r.share >= 1 && r.strategy_volatility > r.market_volatility ? " (capped: riskier than MSCI World)" : ""), M.pct(r.over_matched_low) + " to " + M.pct(r.over_matched_high),
            r.drawdown_ratio === null ? "–" : M.num(r.drawdown_ratio, 2) + "×", yesNo(r.beats_cash), yesNo(r.beats_matched),
            { text: yesNo(r.passes), cls: r.passes ? "pos-t" : "neg-t" },
            chance(r.probabilistic_sharpe), r.trials ? chance(r.deflated_sharpe) + " (" + r.trials + ")" : "–"];
        })));
      var counted = rows.filter(function (r) { return r.trials; })[0];
      if (counted) {
        body.push(h("p", { class: "note", text: "The last two columns: the chance that the strategy's true Sharpe ratio over safe cash is above zero, first as if it were the only strategy ever tried, " +
          "then after accounting for all " + counted.trials + " rule sets run on this history so far (the register of trials; deflated Sharpe ratio, Bailey and López de Prado 2014). " +
          "The best of many backtests looks better than it is; the second number is the honest one. Both rest on assumptions (returns roughly independent from week to week, the register counting every trial), so read them as rough guides, not as the probability of a real edge. Context only: it does not decide the gate." }));
      }
      var capped = rows.filter(function (r) { return r.share >= 1 && r.strategy_volatility > r.market_volatility; });
      if (capped.length) {
        body.push(h("p", { class: "note", text: "Marked “capped”: " + M.listText(capped.map(function (r) { return (VARIANT[r.variant] || r.variant).toLowerCase(); })) +
          " swung more than MSCI World (" + capped.map(function (r) { return M.pct(r.strategy_volatility, 1).replace("+", ""); }).join(", ") + " a year against " + M.pct(capped[0].market_volatility, 1).replace("+", "") +
          "). Without leverage no mix of MSCI World and cash can carry that much risk, so the benchmark there is 100% MSCI World and is less risky than the strategy; the comparison is not truly risk-matched." }));
      }
      body.push(h("p", { class: "note", text: "What it tells us: a description after the fact, not a new verdict; the verdict of the backtest stands. " +
        "The backtest paid no interest on idle cash, which by a rough estimate costs the system about two points a year here; even with it, the system would stay below safe cash. " +
        "Real funds, currency converted on every trade, 2019 to November 2026. Computed from the weekly points of the frozen run, so the figures differ by a few tenths from the Phase 3 report quoted on the About page." }));
    }
    return h("section", { class: "card" }, body);
  }

  function resultTable(strategy) {
    var cols = [{ label: "Costs", left: true }, { label: "Result" }, { label: "MSCI World" },
      { label: "Gap" }, { label: "Safe cash" }, { label: "Excess over cash" }, { label: "Drawdown" }, { label: "MSCI drawdown" }, { label: "Trades" }, { label: "Costs PLN" }];
    function pts(x) { return x === null || x === undefined ? "–" : M.signed(x * 100, 1) + " pts"; }
    var rows = Object.keys(strategy.scenarios).map(function (key) {
      var s = strategy.scenarios[key];
      if (!s.started) { return [SHORT[key] || key, null, null, null, null, null, null, null, "0", null]; }
      return [SHORT[key] || key,
        { text: M.pct(s.net_return), cls: M.tone(s.net_return) }, { text: M.pct(s.benchmark_return), cls: M.tone(s.benchmark_return) },
        { text: pts(s.gap), cls: M.tone(s.gap) },
        s.cash_return === undefined || s.cash_return === null ? "–" : M.pct(s.cash_return, 2),
        { text: pts(s.excess_over_cash), cls: M.tone(s.excess_over_cash) },
        M.pct(s.max_drawdown), M.pct(s.benchmark_max_drawdown), String(s.fills), M.num(s.costs_pln, 0)];
    });
    return M.dataTable(cols, rows);
  }

  function strategyCards(strategy, pd) {
    var primary = strategy.scenarios[pd.primary_scenario] || strategy.scenarios[Object.keys(strategy.scenarios)[0]] || {};
    var head = h("section", { class: "card" }, [
      h("div", { class: "card-head" }, [h("h2", { text: strategy.name }),
        h("span", { class: "sub", text: "registered " + M.date(strategy.registered) + " · first decision " + M.date(strategy.first_decision) })]),
      h("p", { class: "note", text: "Hypothesis: " + strategy.hypothesis }),
      h("p", { class: "note", text: strategy.gate === 2 ? "Judged by gate version 2 (below)." :
        "Judged by the backtest's gate (version 1: result against MSCI World and drawdown), which was in force when it was registered." })
    ]);
    if (strategy.note) head.appendChild(h("p", { class: "note", text: "Note: " + strategy.note }));
    if (!primary.started) {
      head.appendChild(h("p", { text: "The test has not started yet. The first decision is made at the close of " + M.date(strategy.first_decision) +
        ", with purchases at the next session's open." }));
      return [head];
    }
    var left = pd.evaluation_weeks ? Math.max(0, pd.evaluation_weeks - primary.weeks) : null;
    var weeksText = primary.weeks + " week" + (primary.weeks === 1 ? "" : "s");
    var done = pd.evaluation_weeks ? Math.min(1, primary.weeks / pd.evaluation_weeks) : null;
    head.appendChild(h("div", { class: "verdict" }, [
      h("span", { class: "badge " + (left ? "na" : "warn"), text: left ? "too early to judge" : "ready for the verdict" }),
      h("span", { class: "verdict-text", text: left ? "Week " + primary.weeks + " of " + pd.evaluation_weeks + ": the result so far is noise, whichever way it points." :
        "The " + pd.evaluation_weeks + " weeks are complete; the gate decides." })
    ]));
    if (done !== null) {
      head.appendChild(h("div", { class: "meter", role: "img", "aria-label": weeksText + " of " + pd.evaluation_weeks }, [
        h("div", { class: "fill", style: "width:" + (done * 100) + "%" }),
        h("span", { class: "tick", style: "left:" + Math.max(done * 100, 4) + "%", text: weeksText }),
        h("span", { class: "tick", style: "left:100%;transform:translateX(-100%)", text: pd.evaluation_weeks + " weeks: verdict" })
      ]));
    }
    head.appendChild(h("p", { text: weeksText + " since the start on " + M.date(primary.start) +
      (left === null ? "." : "; " + left + " week" + (left === 1 ? "" : "s") + " left before any verdict.") + " As of " + M.date(primary.last) + "." }));
    head.appendChild(resultTable(strategy));
    head.appendChild(h("p", { class: "note", text: "What it tells us: how the strategy is doing against simply holding MSCI World, and against the safe alternative: " +
      "cash that can be withdrawn within three months (" + M.cashText() + "). A strategy that does not beat safe cash after tax is not worth its risk. Two cost variants: " + SCENARIOS.convert_every_trade + " or " + SCENARIOS.currency_subaccounts +
      ". Results after costs, tax and selling costs, in PLN; result and gap to the latest session, drawdowns on Friday closes of completed weeks (as the gate measures them). Such a short period proves nothing: " +
      "in the backtest the gap between this strategy and the market stayed within the noise even after eight years." }));

    var cards = [head];
    if (primary.dates && primary.dates.length > 1) {
      cards.push(M.timeChartCard({
        title: primary.net_return !== undefined && primary.net_return !== null && primary.benchmark_return !== undefined && primary.benchmark_return !== null
          ? "So far: " + M.pct(primary.net_return, 1) + " for the strategy, " + M.pct(primary.benchmark_return, 1) + " for MSCI World (" + (primary.net_return >= primary.benchmark_return ? "ahead" : "behind") + ", but within noise)"
          : strategy.name + " and MSCI World", sub: "100 = " + M.date(primary.start) + ", " + (SCENARIOS[pd.primary_scenario] || ""),
        dec: 1, range: "max", tall: false,
        series: [
          { name: strategy.name, data: primary.dates.map(function (d, i) { return [d, primary.strategy[i]]; }) },
          { name: "MSCI World buy and hold", data: primary.dates.map(function (d, i) { return [d, primary.benchmark[i]]; }), color: M.css("--bench") }
        ].concat(primary.cash ? [{ name: "Safe cash, after tax", data: primary.dates.map(function (d, i) { return [d, primary.cash[i]]; }), dashed: true, color: M.css("--muted") }] : []),
        lines: [{ value: 100, label: "start" }],
        note: "What it tells us: the path of both portfolios, not just the end point. Weekly points. Value after tax and costs, as if everything were sold that day."
      }));
      // Lower panel (audit VIS-12): the same lines as gaps, so the lead or lag reads directly.
      var gapBench = primary.dates.map(function (d, i) {
        var a = primary.strategy[i], b = primary.benchmark[i];
        return [d, a === null || a === undefined || b === null || b === undefined ? null : Math.round((a - b) * 100) / 100];
      });
      var gapCash = primary.cash ? primary.dates.map(function (d, i) {
        var a = primary.strategy[i], c = primary.cash[i];
        return [d, a === null || a === undefined || c === null || c === undefined ? null : Math.round((a - c) * 100) / 100];
      }) : [];
      var lastGap = M.lastValue(gapBench.map(function (p) { return p[1]; }));
      var lastCash = M.lastValue(gapCash.map(function (p) { return p[1]; }));
      cards.push(M.timeChartCard({
        title: lastGap === null ? "Gap to MSCI World and to safe cash"
          : "The strategy is " + M.num(Math.abs(lastGap), 1) + " points " + (lastGap >= 0 ? "ahead of" : "behind") + " MSCI World" +
            (lastCash === null ? "" : " and " + M.num(Math.abs(lastCash), 1) + " points " + (lastCash >= 0 ? "ahead of" : "behind") + " safe cash"),
        sub: "strategy minus each alternative, points of the 100 = " + M.date(primary.start) + " index",
        dec: 1, unit: "pts", range: "max", tall: false, zero: true,
        series: [{ name: "Gap to MSCI World", data: gapBench, color: M.css("--series-1") }]
          .concat(gapCash.length ? [{ name: "Gap to safe cash, after tax", data: gapCash, dashed: true, color: M.css("--muted") }] : []),
        note: "What it tells us: whether the strategy is ahead (above zero) or behind (below zero) and whether the gap is growing. " +
          "Points of the index in the chart above, which equal percentage points of return since the start. Before week " + pd.evaluation_weeks +
          " a gap of this size says little: with a tracking error near 15% a year against MSCI World, two years reveal only a lead of about 20 points a year or more."
      }));
    }
    var holdings = primary.holdings || [];
    var decided = strategy.decided_now;
    var body = [h("div", { class: "card-head" }, [h("h2", { text: "Paper portfolio holdings" }),
      h("span", { class: "sub", text: "As of " + M.date(primary.last) })])];
    if (holdings.length) {
      body.push(M.dataTable([{ label: "Instrument", left: true }, { label: "Weight" }],
        holdings.map(function (row) { return [M.label(row.id), M.pct(row.weight, 1).replace("+", "")]; })));
    } else {
      body.push(h("p", { class: "sub", text: "Cash only so far." }));
    }
    if (decided && strategy.last_decision) {
      var names = Object.keys(decided).map(function (id) { return M.label(id) + " " + M.pct(decided[id], 0).replace("+", ""); });
      body.push(h("p", { text: "Decision of " + M.date(strategy.last_decision) + " (executed at the next session's open): " +
        (names.length ? names.join(", ") : "cash, no instrument passes the filter") + "." }));
    }
    if (strategy.next_rebalance) {
      body.push(h("p", { class: "note", text: "Next rebalance: decision around " + M.date(strategy.next_rebalance) + "." }));
    }
    cards.push(h("section", { class: "card" }, body));
    return cards.concat(qualityCards(strategy, pd));
  }

  function takeaway(pd) {
    var parts = [];
    (pd.strategies || []).forEach(function (st) {
      var sc = (st.scenarios || {})[pd.primary_scenario];
      if (!sc || !sc.started) { parts.push("“" + st.name + "” has not made its first decision yet."); return; }
      parts.push("“" + st.name + "” has run for " + sc.weeks + " week" + (sc.weeks === 1 ? "" : "s") + " of the " + pd.evaluation_weeks + " needed: " +
        MTF.pct(sc.net_return, 1) + " after costs and tax against " + MTF.pct(sc.benchmark_return, 1) + " for MSCI World" +
        (sc.cash_return === undefined || sc.cash_return === null ? "." : " and " + MTF.pct(sc.cash_return, 2) + " for safe cash after tax."));
      if (sc.holdings && sc.holdings.length) { parts.push("It holds " + MTF.listText(sc.holdings.map(function (x) { return MTF.label(x.id); })) + "."); }
      var rq = st.ranking_quality && st.ranking_quality.summary;
      if (rq && rq.weeks) {
        parts.push("Whether the ranking sorts at all is measured by the rank IC (0 means the order of the ranking says nothing about next week, 1 a perfect order): mean " + MTF.num(rq.mean_ic, 3) + " over " + rq.weeks + " week" + (rq.weeks === 1 ? "" : "s") +
          "; about " + MTF.num(rq.detectable_ic, 2) + " would be needed after " + rq.planned_weeks + " weeks to stand out from chance.");
      }
    });
    parts.push("This is far too early to mean anything: weekly differences of a few percent are noise, and no conclusion is drawn before " + pd.evaluation_weeks + " weeks. " +
      "Even then, beating the market is beyond what two years can show; whether the ranking sorts at all is the question this test can answer.");
    return MTF.takeaway(parts, MTF.data.meta.as_of);
  }

  MTF.registerPage("paper", "Paper", 70, function () {
    var pd = (MTF.data.page_data || {}).paper;
    if (!pd || pd.available === false || !pd.strategies) {
      return [MTF.soonCard("Paper test", "Paper test data is not available in this build.")];
    }
    var cards = [takeaway(pd), intro(pd), limitsCard(pd)];
    if (!pd.strategies.length) {
      cards.push(h("section", { class: "card" }, [h("p", { class: "sub", text: "No strategy has been registered yet." })]));
    }
    pd.strategies.forEach(function (strategy) { cards = cards.concat(strategyCards(strategy, pd)); });
    var gate = gateCard(pd);
    if (gate) cards.push(gate);
    return cards;
  });
})();
