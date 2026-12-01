// Word markers: one marker at a time is highlighted in a winning and a losing reply of similar length,
// and a line chart shows how the average count of each marker rises with reply length. All D3.
PROTOS.xray = {
  init(root) {
    const X = PROTO_DATA.xray;
    const lex = Object.fromEntries(Object.entries(X.lexicons).map(([k, v]) => [k, new Set(v)]));
    const MARKERS = [
      ["hedges", "Hedges", "might, perhaps, I think", "hedge"], ["you", "\"You\"", "you, your", "use of \"you\""],
      ["certainty", "Certainty", "always, clearly, never", "certainty word"], ["research", "Evidence words", "study, data, source", "evidence word"],
      ["question", "Questions", "question marks", "question"],
    ];
    const unitOf = Object.fromEntries(MARKERS.map(([k, , , unit]) => [k, unit]));
    let marker = "hedges", index = 0;

    root.innerHTML = "";
    const R = d3.select(root);
    const controls = R.append("div").attr("class", "controls");
    const seg = controls.append("div").attr("class", "seg").attr("role", "group").attr("aria-label", "Marker to highlight");
    seg.selectAll("button").data(MARKERS).join("button").attr("type", "button")
      .attr("aria-pressed", (d) => String(d[0] === marker)).attr("title", (d) => d[2]).text((d) => d[1])
      .on("click", (event, d) => { marker = d[0]; seg.selectAll("button").attr("aria-pressed", (b) => String(b[0] === marker)); renderPair(); renderChart(); });
    const nav = R.append("div").attr("class", "controls");
    nav.append("button").attr("type", "button").attr("class", "btn secondary").text("Previous pair").on("click", () => { index = (index + X.pairs.length - 1) % X.pairs.length; renderPair(); });
    nav.append("button").attr("type", "button").attr("class", "btn secondary").text("Next pair").on("click", () => { index = (index + 1) % X.pairs.length; renderPair(); });
    const pairTitle = nav.append("span").attr("class", "readout");

    const cols = R.append("div").attr("class", "xray-cols");
    const sides = [["win", "Won a delta", "won"], ["lose", "Didn't win", "lost"]].map(([key, title, cls]) => {
      const col = cols.append("article").attr("class", "xray-col");
      const head = col.append("header");
      head.append("span").attr("class", cls).text(title);
      return { key, meta: head.append("span").attr("class", "xmeta"), body: col.append("div").attr("class", "scroll-box") };
    });
    R.append("h4").style("margin-top", "12px").text("Average count per reply, by reply length");
    const chart = R.append("svg").attr("class", "markers-chart");
    R.append("p").attr("class", "source").text(`Pairs are held-out pairs whose opening replies differ by 30 words or less. The chart uses ${H.int(X.replies)} training replies split into ten length groups. Word lists come from eda/features.py and are rough proxies.`);

    function hits(text) {
      const re = /[A-Za-z]+(?:'[A-Za-z]+)?|\?/g, toks = [];
      let m;
      while ((m = re.exec(text))) toks.push({ start: m.index, end: m.index + m[0].length, tok: m[0].toLowerCase() });
      if (marker === "question") return toks.filter((t) => t.tok === "?");
      return markedWords(toks);
    }
    function markedWords(toks) {
      const words = toks.filter((t) => t.tok !== "?");
      const marked = new Set(words.filter((t) => lex[marker] && lex[marker].has(t.tok)));
      (X.phrases[marker] || []).forEach((phrase) => {
        const target = phrase.split(/\s+/);
        for (let i = 0; i + target.length <= words.length; i++) {
          if (target.every((w, j) => words[i + j].tok === w)) for (let j = 0; j < target.length; j++) marked.add(words[i + j]);
        }
      });
      return d3.sort([...marked], (t) => t.start);
    }
    function renderSide(side, body) {
      const text = H.stripQuotes(body).replace(/\n{3,}/g, "\n\n").trim();
      const list = hits(text);
      const words = (text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || []).length;
      const unit = unitOf[marker], plural = list.length === 1 ? unit : unit.replace(/^use of/, "uses of").replace(/(word|hedge|question)$/, "$1s");
      side.meta.text(`${H.int(words)} words, ${list.length} ${plural}`);
      side.body.selectAll("*").remove();
      let offset = 0;
      text.split(/\n\s*\n/).forEach((para) => {
        const start = text.indexOf(para, offset), end = start + para.length;
        offset = end;
        const p = side.body.append("p");
        let cursor = start;
        list.filter((t) => t.start >= start && t.end <= end).forEach((t) => {
          if (t.start > cursor) p.append("span").text(text.slice(cursor, t.start));
          p.append("mark").text(text.slice(t.start, t.end));
          cursor = t.end;
        });
        if (cursor < end) p.append("span").text(text.slice(cursor, end));
      });
      H.scrollHint(side.body.node());
    }
    function renderPair() {
      const pair = X.pairs[index];
      pairTitle.text(`Pair ${index + 1} of ${X.pairs.length}: ${pair.title.replace(/^CMV:?\s*/i, "").slice(0, 80)}`);
      sides.forEach((s) => renderSide(s, pair[s.key]));
    }
    function renderChart() {
      const w = Math.min(720, H.widthOf(R.node())), h = 240, m = { l: 34, r: 110, t: 10, b: 28 };
      chart.attr("width", w).attr("height", h);
      const x = d3.scaleLog().domain(d3.extent(X.deciles, (d) => d.words)).range([m.l, w - m.r]);
      const y = d3.scaleLinear().domain([0, d3.max(MARKERS, ([k]) => d3.max(X.deciles, (d) => d[k]))]).nice().range([h - m.b, m.t]);
      chart.selectAll("g.grid").data([0]).join("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`)
        .call(d3.axisLeft(y).ticks(4).tickSize(-(w - m.l - m.r)));
      chart.selectAll("g.x-axis").data([0]).join("g").attr("class", "x-axis").attr("transform", `translate(0,${h - m.b})`)
        .call(d3.axisBottom(x).tickValues([100, 200, 400]).tickFormat((v) => `${v} words`).tickSize(4));
      const ordered = d3.sort(MARKERS, ([k]) => (k === marker ? 1 : 0));
      const line = d3.line().x((d) => x(d.words)).y((d) => y(d.value));
      chart.selectAll("path.mline").data(ordered, (d) => d[0]).join("path")
        .attr("class", ([k]) => `mline${k === marker ? " on" : ""}`)
        .attr("d", ([k]) => line(X.deciles.map((d) => ({ words: d.words, value: d[k] })))).order();
      const last = X.deciles[X.deciles.length - 1];
      chart.selectAll("text.mlabel").data(MARKERS, (d) => d[0]).join("text")
        .attr("class", ([k]) => (k === marker ? "mlabel label-ink" : "mlabel"))
        .attr("x", w - m.r + 8).attr("y", ([k]) => y(last[k])).attr("dy", "0.35em").text(([, n]) => n);
      relaxLabels(chart.selectAll("text.mlabel"), 13);
    }
    function relaxLabels(sel, gap) {
      const nodes = sel.nodes().map((n) => ({ n, y: +n.getAttribute("y") }));
      nodes.sort((a, b) => a.y - b.y);
      for (let i = 1; i < nodes.length; i++) if (nodes[i].y - nodes[i - 1].y < gap) nodes[i].y = nodes[i - 1].y + gap;
      nodes.forEach((d) => d.n.setAttribute("y", d.y));
    }
    H.onResize(R.node(), () => { renderPair(); renderChart(); });
    renderPair();
    renderChart();
  },
};
