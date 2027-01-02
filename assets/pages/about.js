/* About: what the project is, the assumptions behind it, how each part works and
   what the tests found. Static text, except the few numbers read from the data
   (universe size, thresholds, dates) so the page stays true when they change. */
(function () {
  "use strict";
  var M = window.MTF, h = M.h;

  function section(title, children) {
    return h("section", { class: "card" }, [h("div", { class: "prose" }, [h("h2", { text: title })].concat(children))]);
  }
  function p(text) { return h("p", { text: text }); }
  function ul(items) { return h("ul", {}, items.map(function (t) { return h("li", { text: t }); })); }

  function purposeSection() {
    var d = M.disclosure();
    if (!d || !d.purpose) { return null; }
    return section("Purpose", [
      p(d.purpose),
      p("The longer aim is to learn: to understand what moves markets, to build and test trading rules (and later perhaps automated ones) honestly, " +
        "and possibly to explain this to others one day. That is why every rule is written down, tested before use and kept on record, including the ones that failed.")
    ]);
  }

  function disclosureSection() {
    var d = M.disclosure();
    if (!d) { return null; }
    return section("Method, sources and disclosures", [
      p("Some pages show buy and sell zones and price levels. They are statistical calculations by " + M.authorText() + ", made for the author's own use and published so the method can be checked. " +
        "Because a public price level can be read as a recommendation, this section states what EU rules on investment recommendations ask for: " +
        "who made it, when, on what basis, how facts differ from interpretation, and any conflict of interest."),
      ul([
        "Who and when: " + M.authorText() + ". Every page and every table of levels carries the date of the data it was computed from; the site is rebuilt after each US trading day, so zones can change from one day to the next.",
        "Basis: the fixed rules described on this page, applied mechanically to public data from the sources listed below. Thresholds were set before testing. " +
          "Backtested results are hypothetical, and the full system lost to simply holding MSCI World in its test.",
        "Facts and interpretation: prices and economic series are facts from the named sources. Rankings, zones, labels such as “bottom zone” and the takeaway paragraphs are interpretation produced by the rules. " +
          "Views of outside analysts are their opinions, shown with author, date and a link, and kept apart from the site's own calculations.",
        "Horizon and risk: the rules look weeks to months ahead. ETFs can fall sharply and stay down for years; crypto-assets can lose most or all of their value. Past results, real or simulated, do not predict future ones.",
        "Conflicts of interest: " + (M.holdingsText() || "none declared.") + " The site carries no advertising, sponsorship or affiliate links, and the author receives no payment for its content." +
          (d.reviewed ? " Holdings last confirmed " + M.date(d.reviewed) + "." : ""),
        "Not advice: this is general analysis. It does not take anyone's situation, goals or risk tolerance into account, it is not personal investment advice (which in Poland requires a licence from the KNF) " +
          "and it is not an offer to buy or sell anything. Decide for yourself, or with a licensed adviser.",
        "No guarantee: free data has gaps and errors, and so can the code. Everything is provided as it is, without warranty."
      ]),
      p("Written with the EU Market Abuse Regulation (596/2014, Art. 20) and its Delegated Regulation 2016/958 on investment recommendations in mind, and, for crypto-assets, " +
        "the Markets in Crypto-Assets Regulation (MiCA, Art. 91), which treats an undisclosed opinion on a crypto-asset one holds as possible manipulation.")
    ]);
  }

  /* System diagram (audit VIS-14): what decides, and what is only shown. */
  function diagramSection(n) {
    function step(title, text) { return h("div", { class: "flow-step" }, [h("b", { text: title }), h("span", { text: text })]); }
    var model = h("div", { class: "flow" }, [
      step("Public data", "FRED and ALFRED, Yahoo Finance, Coinbase; each value counted only from its publication date"),
      step("Macro frame", "liquidity, credit, curve, jobs, dollar, volatility, breadth on the NYSE calendar"),
      step("Regime", "seven yes/no checks, a score from 0 to 100"),
      step("Ranking", n + " instruments in PLN, momentum and a trend filter"),
      step("Setups", "entry and stop levels for the top candidates"),
      step("Journal and paper test", "every weekly decision logged on its day, followed against MSCI World and safe cash")
    ]);
    var shown = h("div", { class: "flow shown" }, [
      step("Long histories", "indices, US sector funds, yields, inflation; latest revised values"),
      step("Hindsight tables", "“every time” and “what followed” tables, NBER recessions"),
      step("Crypto page", "Bitcoin cycle, on-chain data, the author's cycle thesis (the coins' prices are ranked like any instrument)"),
      step("Outside views", "analysts' zones and signals, scored on their own"),
      step("China liquidity", "M2 and the yuan, an observation")
    ]);
    return h("section", { class: "card", id: "about-diagram" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "How the parts fit: only the top row makes decisions" }),
        h("span", { class: "sub", text: "the model, and what the site only shows" })]),
      h("p", { class: "flow-label", text: "The model: decides, in this order" }), model,
      h("p", { class: "flow-label", text: "Shown only: never feeds the regime, the ranking or a setup" }), shown,
      h("p", { class: "note", text: "What it tells us: which numbers can change what the system decides. Only the top row can. " +
        "Everything in the bottom row is drawn on the pages for context and learning; no arrow leads from it into the model, and the code keeps them apart " +
        "(display series live in their own block of the data file and are never read by the regime or the ranking). The table below lists every series and which side it is on." })
    ]);
  }

  /* Data dictionary (backlog B7): every series the site loads, from config/sources.yaml. */
  var FREQ = { daily: "daily", weekly: "weekly", monthly: "monthly" };
  function dictionarySection() {
    var d = (M.data.page_data || {}).dictionary;
    if (!d || !d.rows || !d.rows.length) { return null; }
    var cols = [{ label: "Series", left: true }, { label: "What it is", left: true }, { label: "Source", left: true }, { label: "Frequency", left: true },
      { label: "Lag (days)" }, { label: "First releases", left: true }, { label: "Role", left: true }];
    var rows = d.rows.map(function (r) {
      return [r.key, r.name + (r.formula ? " = " + r.formula : "") + (r.unit ? " (" + r.unit + ")" : ""), r.source, FREQ[r.freq] || r.freq || "–",
        r.lag_days === null || r.lag_days === undefined ? "–" : String(r.lag_days), r.vintage ? "yes (ALFRED)" : "no",
        { text: r.role === "system" ? "model input" : "shown only", cls: r.role === "system" ? "pos-t" : "" }];
    });
    var system = d.rows.filter(function (r) { return r.role === "system"; }).length;
    return h("section", { class: "card", id: "about-dictionary" }, [
      h("div", { class: "card-head" }, [h("h2", { text: "Data dictionary: " + system + " series feed the model, " + (d.rows.length - system) + " are only shown" }),
        h("span", { class: "sub", text: "from the project's source registry" })]),
      h("details", { class: "more" }, [h("summary", { text: "Show every series (" + d.rows.length + ")" }), M.dataTable(cols, rows)]),
      h("p", { class: "note", text: "What it tells us: where each number comes from, how late it is published and whether it can influence a decision. " +
        "Lag is the delay, in calendar days after the date a value describes, before the site treats it as known. “First releases” means the value as first published (ALFRED vintages), " +
        "not today's revised figure. The ETF and ETC prices of the ranked instruments come from Yahoo Finance as well and are converted to PLN with the exchange rates listed. " +
        "Some series that FRED marks as owned by their publisher are left out of the public copy of this site." })
    ]);
  }

  function render() {
    var D = M.data, n = D.ranking.rows.length, th = D.meta.thresholds || {}, top = D.ranking.top_n;
    var buckets = Object.keys(D.pages || {}).map(function (b) { return (M.BUCKETS[b] || b).toLowerCase() + " (" + D.pages[b].length + ")"; });

    var intro = M.takeaway([
      "This site is a personal research tool. Every week it asks three questions: does the macro backdrop favour taking risk, where in the markets is money being made right now, " +
      "and at what prices would a trade start and stop. It answers them from public data with fixed, written-down rules, and then tests honestly whether those answers would have made money.",
      "So far the answer is no: the full system lost to simply holding a world stock fund, and the strength ranking alone only kept pace with it. " +
      "The site therefore describes the market. The buy and sell zones it shows are the author's own calculations, not advice to anyone."
    ], D.meta.as_of);

    return [
      intro,
      h("section", { class: "card" }, [h("div", { class: "card-head" }, [h("h1", { text: "About this project" }),
        h("span", { class: "sub", text: "Assumptions, method and results" })])]),

      purposeSection(),

      section("Why it exists", [
        p("The idea comes from macro-and-technical research of the kind some independent analysts publish: first read the economic cycle (liquidity, credit, the yield curve, jobs), " +
          "then let price trends confirm or reject the story. The goal was to build that process in the open, with every rule written down before it is tested, " +
          "so the results cannot be bent after the fact."),
        p("It is built for a long-only investor who uses UCITS ETFs and spot crypto, with a horizon of weeks to months. " +
          "Everything is measured in Polish zloty (PLN), after typical trading costs and the 19% Polish capital-gains tax. The pools in the tests are notional.")
      ]),

      section("Core assumptions", [
        ul([
          "Technical signals work better when the macro regime supports them. This is the thesis the backtest was built to test, not a fact.",
          "Long only, no leverage, no derivatives, no single stocks. Cash is a valid position.",
          "The universe is " + n + " instruments, ETFs and ETCs plus Bitcoin and Ethereum: " + M.listText(buckets) + ". It was fixed before any test.",
          "Decisions are made on Friday's close and filled at the next session's open, never at a price that was not available.",
          "No look-ahead: a figure counts only from the day it was actually published. Economic data uses its real release dates (ALFRED vintages where revisions matter).",
          "At most eight free parameters in the whole system. Thresholds were set before testing and not tuned to the results; data from 2019 on was never used for tuning.",
          "A backtest that looks too good is a bug until proven otherwise."
        ])
      ]),

      diagramSection(n),

      section("1. The regime: may risk be taken?", [
        p("Seven yes/no checks, each scored 1 when it supports risk: Fed net liquidity rising over 13 weeks; credit: high-yield bonds beating Treasuries, measured as the HYG/IEF price ratio " +
          "above its one-year average and rising (a market proxy for narrowing credit spreads; the high-yield spread itself is used only as a cross-check in the research notes); " +
          "no fresh un-inversion of the 10Y–2Y yield curve; jobless claims' 4-week average below the 26-week average; the dollar below its 200-day average; " +
          "VIX below VIX3M, i.e. 30-day implied volatility of the S&P 500 below 3-month implied volatility (both are Cboe indices, not futures); and more than half the universe above its 200-day average."),
        p("The share of checks that pass, from 0 to 100, is the score; with seven equal checks it can take only eight values (0, 14, 29 … 100), so read it as “how many of seven”. " +
          "A check without data is left out of the count rather than scored as passing or failing. " + (th.risk_on_min || 60) + " or more is risk-on, " + (th.neutral_min || 40) +
          " to " + ((th.risk_on_min || 60) - 1) + " neutral, below " + (th.neutral_min || 40) + " risk-off. In risk-off only defensive assets (gold, bonds, cash) may be bought.")
      ]),

      section("2. The ranking: where is strength?", [
        p("Each instrument is priced in PLN. Momentum is the average of its 3, 6 and 12-month returns, skipping the most recent week to avoid short-term reversals. " +
          "The trend filter requires the price above its 200-day average and the 50-day average above the 200-day. The " + top + " strongest instruments that pass the filter are the candidates."),
        p("Crypto is capped at 20% of the pool. An instrument leaves when it falls out of the top ten for two weeks in a row.")
      ]),

      section("3. Setups: entry and exit levels", [
        p("A candidate gives an entry when its weekly close breaks above its 20-day high, or when it dips to a rising 50-day average and closes back above it. " +
          "The stop sits 2.5 average true ranges below entry, the position is sized so that a stop costs a fixed share of the pool (0.5–0.75%), a third is sold at twice the risk, " +
          "and the rest is trailed. These are shown on the site for observation only."),
      ]),

      section("What the tests found", [
        p("The rules were frozen on 25 November 2026 and run once on 2019 to November 2026, after costs and tax. By the project's rules that period was never used for tuning, " +
          "but the author lived through it, so it is reported as hindsight, not as a clean out-of-sample test; only the paper test below looks at weeks nobody has seen. " +
          "Figures from the Phase 3 backtest report (data to 24 November 2026, currency converted on every trade); the Paper page recomputes the same run from weekly points, so its numbers differ by a few tenths."),
        ul([
          "Full system: about −1.9% a year, roughly 15 points a year behind holding MSCI World (+12.8%). It failed the go-live test clearly, and so did all 16 runs with shifted parameters.",
          "Why: two thirds of the money sat in cash while markets rose, the trades taken did not make up for it, and currency conversion fees alone cost about three points a year.",
          "The regime filter did reduce the worst fall (−21.6% against −29.8% without it) and added about one point a year. Helpful, but not enough.",
          "Ranking only (hold the top five, rebalance every four weeks): +9.7% a year, statistically indistinguishable from MSCI World. Its estimated sorting effect was positive but too small to tell apart from chance: no evidence of an edge.",
          "The years before 2019 told the same story, so this is not one unlucky period."
        ]),
        p("By the rule set in advance, the system stays an analysis tool. Nothing was changed after seeing the result; any new idea is a new hypothesis that needs new data.")
      ]),

      section("The safe alternative", [
        p("Every result is also compared with money that carries no market risk and can be withdrawn within three months at the latest: " +
          "a 3-month deposit in a reputable bank with deposit guarantee, or short government bonds of the EU or the US. " +
          "Now: " + M.cashText() + ". The rate is variable, so it is stored as a dated series and refreshed every month; " +
          "the date of the last update is shown, and a warning appears on every page when it is more than " + ((M.cash() || {}).stale_days || 45) + " days old. " +
          "For earlier years the 3-month PLN interbank rate (WIBOR 3M) stands in. The frozen 2019–2026 backtest kept idle cash at zero interest; " +
          "paying interest on it is a switch that stays off so that result can be reproduced.")
      ]),

      section("The paper test", [
        p("The ranking-only variant is being followed forward in time, with each decision logged on the day it is made. It needs " +
          (((D.page_data || {}).paper || {}).evaluation_weeks || 104) + " weeks before any conclusion, because a few months of returns are dominated by noise. " +
          "The Paper page shows its progress against MSCI World and safe cash. Two years cannot show that it beats the market (only a lead of about " +
          "20 points a year would stand out), so the test also asks a question it can answer: does the ranking sort at all, measured every week as the " +
          "rank correlation between its order and the following week's returns, settled every quarter."),
        p("Strategies registered from 7 December 2026 on are judged by a second version of the gate: they must beat safe cash after tax, beat a mix of " +
          "MSCI World and safe cash that carries the same risk, and fall no deeper than that mix. The first gate, against 100% MSCI World, still decides " +
          "the backtest and the tests registered before.")
      ]),

      section("Outside views", [
        p("Price zones published by outside analysts (for example Bitcoin buy zones) are recorded in an append-only journal on the day they appear, " +
          "and scored later against what prices actually did: was the zone reached before it expired or was redrawn, and did waiting for it beat simply buying every week? " +
          "Zones are read automatically from the videos and recorded only when independent readings agree to the cent. No source is judged before 20 scored calls. " +
          "Nothing from the journal feeds the regime, the ranking or any test. The Outside views page lists every zone with its author, date and a link to the source; " +
          "the short scenario next to it is our paraphrase, and the conclusions on this site are our own."),
        p("Analysts who do not draw zones, such as Bravos Research, are recorded differently: their warnings, historical analogies, opportunities and directions, " +
          "each with asset, direction and time frame where stated. Two independent machine reads must agree before a signal is recorded. " +
          "A signal with a time frame is checked when it ends, against how often any window of that length moved the same way; the rest are kept as observations.")
      ]),

      section("How to read the pages", [
        ul([
          "Every page opens with a takeaway paragraph that is written from the latest data each time the page loads.",
          "Every chart and table has a short note starting with “What it tells us”.",
          "Tables called “what followed” or “every time” describe history with hindsight. They always show the ordinary-week base rate next to the event, " +
            "because a result only means something if it differs from what usually happens. With a dozen cases, small differences are chance.",
          "Grey bands on charts are US recessions as dated later by the NBER. They are background only and never enter a calculation.",
          "Long histories of indices and US sector funds are stand-ins for the ETFs in the ranking, used to describe the past."
        ])
      ]),

      disclosureSection(),

      dictionarySection(),

      section("Data and limits", [
        p("Sources: FRED and ALFRED (Federal Reserve Bank of St. Louis) for economic series, the National Bureau of Statistics of China (via DBnomics) for China M2, Yahoo Finance for ETF, index and futures prices, Coinbase for crypto prices, " +
          "Coin Metrics Community for on-chain data and alternative.me for the crypto Fear & Greed index. Data is rebuilt automatically after every US trading day; decisions use Friday's close."),
        ul([
          "Free data has gaps and occasional errors. In the build, a weekly series more than 10 days stale and a daily one more than 5 days stale is flagged; monthly series are shown with their own release lag.",
          "Backtests depend on the period tested. 2019–2026 was a strong period for world stocks, the hardest kind for a system that often sits in cash.",
          "Nothing here is investment advice. The system never places orders."
        ])
      ])
    ];
  }

  M.registerPage("about", "About", 80, render);
})();
