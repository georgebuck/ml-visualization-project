// Thread growth: a real discussion grows as a radial tree (d3.stratify + d3.tree) on a log time scale.
// When the author awards a delta, a line traces from the winning comment back to the post.
PROTOS.timelapse = {
  init(root) {
    const threads = PROTO_DATA.threads.threads;
    root.innerHTML = "";
    const R = d3.select(root);
    const controls = R.append("div").attr("class", "controls");
    const pick = controls.append("label").attr("class", "field");
    pick.append("span").text("Discussion");
    const select = pick.append("select").attr("id", "tl-thread");
    select.selectAll("option").data(threads).join("option").attr("value", (d, i) => i)
      .text((d) => d.title.replace(/^CMV:?\s*/i, "").slice(0, 80));
    const play = controls.append("button").attr("type", "button").attr("class", "btn").text("Play");
    const clock = controls.append("span").attr("class", "readout");

    const layout = R.append("div").attr("class", "tl-layout");
    const treeBox = layout.append("div").attr("class", "tl-tree");
    const svg = treeBox.append("svg").attr("role", "img").attr("aria-label", "Reply tree");
    const side = layout.append("div");
    const stats = side.append("dl").attr("class", "stats");
    side.append("div").attr("class", "key-list").style("margin-top", "18px").html(
      '<span><i class="key" style="background:var(--ink)"></i>Post author</span>' +
      '<span><i class="key" style="background:var(--plain)"></i>Other commenters</span>' +
      '<span><i class="key" style="background:var(--win)"></i>Won a delta</span>');
    const growth = R.append("svg").attr("class", "growth");
    const scrub = R.append("input").attr("type", "range").attr("class", "scrub").attr("id", "tl-scrub")
      .attr("min", 0).attr("max", 1000).attr("value", 0).attr("aria-label", "Time since the post");
    R.append("p").attr("class", "source").text("Time runs on a log scale, so the first hour gets about as much playback as the rest of the first day. Hover a comment to read its first line.");

    let thread, rootNode, maxT, u = 0, timer = null, x = null;
    const minutesAt = (v) => Math.expm1(v * Math.log1p(maxT));
    const fmtTime = (m) => (m < 60 ? `${Math.round(m)} min` : m < 1440 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${(m / 1440).toFixed(m < 14400 ? 1 : 0)} days`);

    function build() {
      thread = threads[+select.property("value")];
      const rows = [{ id: "post", parent: null, t: 0, op: 1, d: null, s: thread.title }]
        .concat(thread.nodes.map((n, i) => ({ ...n, id: String(i), parent: n.p < 0 ? "post" : String(n.p) })));
      rootNode = d3.stratify().id((d) => d.id).parentId((d) => d.parent)(rows);
      maxT = d3.max(thread.nodes, (n) => Math.max(n.t, n.d ?? 0)) + 1;
      render();
      setU(0);
    }
    function render() {
      const size = Math.min(H.widthOf(treeBox.node()), 620), radius = size / 2 - 12;
      d3.tree().size([2 * Math.PI, radius]).separation((a, b) => (a.parent === b.parent ? 1 : 2) / Math.max(a.depth, 1))(rootNode);
      svg.attr("width", size).attr("height", size).attr("viewBox", `${-size / 2} ${-size / 2} ${size} ${size}`).selectAll("*").remove();
      svg.append("g").selectAll("path").data(rootNode.links()).join("path").attr("class", "tl-link")
        .attr("d", d3.linkRadial().angle((n) => n.x).radius((n) => n.y));
      svg.append("g").attr("class", "trails");
      svg.append("g").selectAll("circle").data(rootNode.descendants()).join("circle")
        .attr("class", (n) => (n.id === "post" ? "tl-node post" : n.data.op ? "tl-node op" : "tl-node"))
        .attr("transform", (n) => `translate(${d3.pointRadial(n.x, n.y)})`).attr("r", (n) => (n.id === "post" ? 7 : 3.2))
        .on("pointerenter", function (event, n) {
          if (n.id !== "post" && n.data.t > minutesAt(u)) return;
          H.showTip(this, n.id === "post" ? "Original post" : n.data.op ? "Post author" : "Comment",
            [{ value: n.id === "post" ? "" : fmtTime(n.data.t), label: n.id === "post" ? n.data.s : n.data.s || "(no text)" }]);
        }).on("pointerleave", H.hideTip);
      drawGrowth();
    }
    function drawGrowth() {
      const w = H.widthOf(R.node()), h = 70, m = { l: 4, r: 4, t: 16, b: 20 };
      growth.attr("width", w).attr("height", h).selectAll("*").remove();
      x = d3.scaleLinear().domain([0, 1]).range([m.l, w - m.r]);
      const times = d3.sort(thread.nodes.map((n) => n.t));
      const steps = d3.range(0, 1.0001, 0.005).map((v) => ({ v, n: d3.bisectRight(times, minutesAt(v)) }));
      const y = d3.scaleLinear().domain([0, times.length]).range([h - m.b, m.t]);
      growth.append("path").attr("class", "growth-area").datum(steps).attr("d", d3.area().x((d) => x(d.v)).y0(h - m.b).y1((d) => y(d.n)));
      const marks = [[60, "1 hour"], [1440, "1 day"], [10080, "1 week"]].filter(([t]) => t < maxT);
      growth.append("g").attr("class", "x-axis").attr("transform", `translate(0,${h - m.b})`)
        .call(d3.axisBottom(x).tickValues(marks.map(([t]) => Math.log1p(t) / Math.log1p(maxT))).tickFormat((v, i) => marks[i][1]).tickSize(4));
      growth.selectAll("text.dmark").data(thread.nodes.filter((n) => n.d != null)).join("text").attr("class", "dmark")
        .attr("x", (n) => x(Math.log1p(n.d) / Math.log1p(maxT))).attr("y", m.t - 3).attr("text-anchor", "middle").text("∆");
      growth.append("text").attr("x", m.l).attr("y", m.t + 10).text("comments so far");
      growth.append("line").attr("class", "playhead").attr("y1", m.t).attr("y2", h - m.b);
      growth.on("pointerdown pointermove", (event) => {
        if (event.type === "pointermove" && event.buttons !== 1) return;
        stop(); setU(Math.max(0, Math.min(1, x.invert(d3.pointer(event)[0]))));
      });
    }

    function setU(value) {
      u = value;
      const now = minutesAt(u);
      scrub.property("value", Math.round(u * 1000));
      clock.text(u === 0 ? "" : `${fmtTime(now)} after the post`);
      svg.selectAll(".tl-node").classed("shown", (n) => n.id === "post" || n.data.t <= now)
        .classed("delta", (n) => n.data.d != null && n.data.d <= now)
        .attr("r", (n) => (n.id === "post" ? 7 : n.data.d != null && n.data.d <= now ? 6 : 3.2));
      svg.selectAll(".tl-link").classed("shown", (l) => l.target.data.t <= now);
      const awarded = rootNode.descendants().filter((n) => n.data.d != null && n.data.d <= now);
      const trails = svg.select(".trails").selectAll("path").data(awarded, (n) => n.id);
      trails.exit().remove();
      trails.enter().append("path").attr("class", "trail").attr("d", (n) => d3.line()(n.ancestors().map((a) => d3.pointRadial(a.x, a.y))))
        .each(function () {
          const len = this.getTotalLength();
          d3.select(this).attr("stroke-dasharray", `${len} ${len}`).attr("stroke-dashoffset", len)
            .transition().duration(H.reduceMotion ? 0 : 800).ease(d3.easeCubicOut).attr("stroke-dashoffset", 0);
        });
      growth.select(".playhead").attr("x1", x(u)).attr("x2", x(u));
      const shown = thread.nodes.filter((n) => n.t <= now);
      stats.selectAll("div").data([["Comments", shown.length], ["Replies by the post author", shown.filter((n) => n.op).length], ["Deltas awarded", awarded.length]])
        .join((enter) => { const d = enter.append("div"); d.append("dt"); d.append("dd"); return d; })
        .call((d) => { d.select("dt").text((r) => r[0]); d.select("dd").text((r) => H.int(r[1])); });
    }

    function stop() { if (timer) { timer.stop(); timer = null; } play.text("Play"); }
    function start() {
      if (u >= 1) setU(0);
      const startU = u, duration = 24000 * (1 - startU);
      play.text("Pause");
      timer = d3.timer((elapsed) => {
        const next = Math.min(1, startU + (elapsed / duration) * (1 - startU));
        setU(next);
        if (next >= 1) stop();
      });
    }
    play.on("click", () => (timer ? stop() : start()));
    scrub.on("input", function () { stop(); setU(+this.value / 1000); });
    select.on("change", () => { stop(); build(); });
    H.onResize(treeBox.node(), () => { render(); setU(u); });
    build();
  },
};
