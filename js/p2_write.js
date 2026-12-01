// Score a reply: a pairwise logistic model (fit in build_prototype_data.py) compares the reader's reply
// with the reply that actually won the delta on the same post. D3 draws the score bar and the drivers.
PROTOS.write = {
  init(root) {
    const M = PROTO_DATA.write;
    const lex = Object.fromEntries(Object.entries(M.lexicons).map(([k, v]) => [k, new Set(v)]));
    const URL_RE = /https?:\/\/|www\./i;
    const RATE = ["question", "you", "i", "we", "hedges", "certainty", "causal", "research", "contrast", "examples", "acknowledge", "hostile"];
    const LABELS = {
      log_words: "Length", question_rate: "Questions", you_rate: "\"You\"", i_rate: "\"I\"", we_rate: "\"We\"",
      hedges_rate: "Hedges", certainty_rate: "Certainty words", causal_rate: "\"Because\", \"therefore\"",
      research_rate: "Evidence words", contrast_rate: "\"But\", \"however\"", examples_rate: "Examples",
      acknowledge_rate: "Agreeing with the OP", hostile_rate: "Hostile words", has_link: "Includes a link", quotes: "Quotes the post",
    };

    function features(body) {
      const text = H.stripQuotes(body), toks = H.tokens(text), words = Math.max(toks.length, 1);
      const count = (name) => toks.reduce((n, t) => n + (lex[name].has(t) ? 1 : 0), 0);
      const phrases = (name) => M.phrases[name].reduce((n, p) => n + H.phraseCount(toks, p), 0);
      const c = {
        you: count("you"), i: count("i"), we: count("we"), hedges: count("hedges") + phrases("hedges"),
        certainty: count("certainty"), causal: count("causal"), research: count("research"), contrast: count("contrast"),
        hostile: count("hostile"), examples: phrases("examples"), acknowledge: phrases("acknowledge"),
        question: (text.match(/\?/g) || []).length,
      };
      const f = { log_words: Math.log1p(toks.length), has_link: URL_RE.test(text) ? 1 : 0,
        quotes: body.split("\n").some((l) => l.trimStart().startsWith(">")) ? 1 : 0, words: toks.length };
      RATE.forEach((n) => { f[`${n}_rate`] = (100 * c[n]) / words; });
      return f;
    }
    function score(mine, theirs) {
      const parts = M.features.map((name, i) => ({ name, value: (M.coef[i] * (mine[name] - theirs[name])) / M.scale[i] }));
      return { p: 1 / (1 + Math.exp(-d3.sum(parts, (p) => p.value))), parts };
    }

    root.innerHTML = "";
    const R = d3.select(root);
    const pick = R.append("label").attr("class", "field");
    pick.append("span").text("Post");
    const select = pick.append("select").attr("id", "write-post");
    select.selectAll("option").data(M.examples).join("option").attr("value", (d, i) => i)
      .text((d) => d.title.replace(/^CMV:?\s*/i, "").slice(0, 90));

    const grid = R.append("div").attr("class", "write-grid");
    const left = grid.append("div").attr("class", "write-col");
    const postTitle = left.append("p").attr("class", "post-title");
    const postBody = left.append("div").attr("class", "post-body");
    const winner = left.append("details");
    winner.append("summary").text("Show the reply that won");
    const winnerBody = winner.append("div").attr("class", "post-body");

    const right = grid.append("div").attr("class", "write-col");
    const box = right.append("textarea").attr("id", "write-box").attr("rows", 10).attr("aria-label", "Your reply");
    const actions = right.append("div").attr("class", "controls");
    const act = (text, fn) => actions.append("button").attr("type", "button").attr("class", "btn secondary").text(text).on("click", () => { fn(); update(); });
    act("Use the losing reply", () => box.property("value", ex().lose));
    act("Use the winning reply", () => box.property("value", ex().win));
    act("Repeat my reply", () => box.property("value", `${box.property("value")}\n\n${box.property("value")}`));

    const scoreBox = right.append("div").attr("class", "score");
    const num = scoreBox.append("div").attr("class", "score-num");
    scoreBox.append("div").attr("class", "score-label").text("chance this reply beats the one that won");
    const bar = scoreBox.append("svg").attr("class", "score-bar");
    const words = right.append("p").attr("class", "readout");
    right.append("h4").text("What moves the score");
    const contrib = right.append("svg").attr("class", "contrib");
    R.append("p").attr("class", "source").text(
      `Logistic regression trained on ${H.int(M.train_pairs)} pairs of opening replies. On ${H.int(M.heldout_pairs)} held-out pairs it picks the winner ${H.pct(M.heldout_accuracy, 0)} of the time. Length alone picks it ${H.pct(M.length_only_accuracy, 0)} of the time.`);

    const ex = () => M.examples[+select.property("value")];
    const paragraphs = (sel, text) => sel.selectAll("p").data(text.split(/\n\s*\n/).filter((t) => t.trim())).join("p").text((t) => t.trim());
    function loadExample() {
      postTitle.text(ex().title.replace(/^CMV:?\s*/i, ""));
      paragraphs(postBody, ex().op);
      paragraphs(winnerBody, ex().win);
      box.property("value", ex().lose);
      update();
    }

    function update() {
      const mine = features(box.property("value") || ""), theirs = features(ex().win);
      const { p, parts } = score(mine, theirs);
      num.text(H.pct(p, 0));
      drawBar(p);
      words.html(null);
      words.append("b").text(`${H.int(mine.words)} words`);
      words.append("span").text(` in this reply, ${H.int(theirs.words)} in the reply that won.`);
      drawDrivers(parts);
    }
    function drawBar(p) {
      const w = H.widthOf(right.node()), h = 26;
      bar.attr("width", w).attr("height", h);
      const x = d3.scaleLinear().domain([0, 1]).range([0, w]);
      bar.selectAll("rect.track").data([0]).join("rect").attr("class", "track").attr("width", w).attr("y", 4).attr("height", 10).attr("rx", 2);
      bar.selectAll("rect.fill").data([p]).join("rect").attr("class", (d) => `fill${d < 0.5 ? " low" : ""}`)
        .attr("y", 4).attr("height", 10).attr("rx", 2)
        .transition().duration(H.reduceMotion ? 0 : 300).attr("width", (d) => x(d));
      bar.selectAll("line.ref").data([0.5]).join("line").attr("class", "ref").attr("x1", x(0.5)).attr("x2", x(0.5)).attr("y1", 0).attr("y2", 18);
      bar.selectAll("text.mid").data([0.5]).join("text").attr("class", "mid").attr("x", x(0.5)).attr("y", h).attr("text-anchor", "middle").text("50%");
    }
    function drawDrivers(parts) {
      const rows = d3.sort(parts, (a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 5);
      const width = H.widthOf(right.node()), rowH = 26, labelW = 150;
      contrib.attr("width", width).attr("height", rows.length * rowH + 18);
      const lim = Math.max(0.5, d3.max(rows, (r) => Math.abs(r.value)));
      const x = d3.scaleLinear().domain([-lim, lim]).range([labelW, width - 4]);
      contrib.selectAll("line.zero").data([0]).join("line").attr("class", "zero")
        .attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", rows.length * rowH);
      contrib.selectAll("text.end").data([["lowers", "end", x(0) - 6], ["raises", "start", x(0) + 6]]).join("text").attr("class", "end")
        .attr("x", (d) => d[2]).attr("y", rows.length * rowH + 14).attr("text-anchor", (d) => d[1]).text((d) => d[0]);
      const row = contrib.selectAll("g.crow").data(rows, (r) => r.name).join((enter) => {
        const g = enter.append("g").attr("class", "crow");
        g.append("text").attr("class", "clabel").attr("x", labelW - 10).attr("text-anchor", "end").attr("dy", "0.35em");
        g.append("rect").attr("class", "cbar").attr("height", 12).attr("y", -6).attr("x", x(0)).attr("width", 0);
        return g;
      });
      row.attr("transform", (r, i) => `translate(0,${i * rowH + rowH / 2})`);
      row.select(".clabel").text((r) => LABELS[r.name]);
      row.select(".cbar").attr("class", (r) => `cbar ${r.value >= 0 ? "up" : "down"}`)
        .transition().duration(H.reduceMotion ? 0 : 300)
        .attr("x", (r) => Math.min(x(0), x(r.value))).attr("width", (r) => Math.abs(x(r.value) - x(0)));
    }

    select.on("change", loadExample);
    box.on("input", update);
    H.onResize(right.node(), update);
    loadExample();
  },
};
