// Length matching: a waffle grid with one square per pair. Dark = the longer reply won, light = the shorter
// reply won; dark squares fill first, so the dark share of the grid is the win rate. Lowering the length
// limit drops pairs with a bigger gap and the grid re-sorts. D3 runs the physics loop (d3.timer) and chart.
PROTOS.seesaw = {
  init(root) {
    const rows = PROTO_DATA.dots.rows.filter(([ww, lw]) => ww !== lw);
    const order = d3.shuffler(d3.randomLcg(0.17))(d3.range(rows.length));
    const slotOf = new Map(order.map((pairIndex, slot) => [pairIndex, slot]));
    const pairs = rows.map(([ww, lw], i) => ({ ww, lw, gap: Math.abs(ww - lw), longerWon: ww > lw, slot: slotOf.get(i) }));
    const limits = [10, 20, 30, 50, 75, 100, 150, 200, 300, 500, 800, Infinity];
    const curve = limits.map((limit) => {
      const kept = pairs.filter((p) => p.gap <= limit);
      const k = kept.filter((p) => p.longerWon).length, n = kept.length;
      const [lo, hi] = H.wilson(k, n);
      return { limit, share: k / n, lo, hi, n };
    });

    root.innerHTML = "";
    const R = d3.select(root);
    const field = R.append("label").attr("class", "field grow");
    const fieldText = field.append("span");
    const slider = field.append("input").attr("type", "range").attr("id", "gap-slider")
      .attr("min", 0).attr("max", limits.length - 1).attr("step", 1).attr("value", limits.length - 1);

    const layout = R.append("div").attr("class", "seesaw-layout");
    const left = layout.append("div").attr("class", "seesaw-field");
    const key = left.append("div").attr("class", "key-list waffle-key");
    key.append("span").html('<i class="sq" style="background:var(--ink)"></i>Longer reply won');
    key.append("span").html('<i class="sq" style="background:var(--plain)"></i>Shorter reply won');
    const canvas = left.append("canvas").node();
    const side = layout.append("div").attr("class", "seesaw-side");
    const big = side.append("div").attr("class", "big-num");
    const readout = side.append("div").attr("class", "readout");
    side.append("h4").text("Longer reply's win rate, by length limit");
    const chart = side.append("svg").attr("class", "curve");
    R.append("p").attr("class", "source").text("Training pairs of opening replies, excluding 12 pairs with identical lengths. Shaded band: 95% interval.");

    let W = 0, Hh = 0, ctx, cell = 10, cols = 1, colors = H.palette(), timer = null, index = limits.length - 1, kept = [];
    const slotXY = (slot) => ({ x: (slot % cols) * cell, y: Math.floor(slot / cols) * cell });

    function place(animate) {
      const limit = limits[index];
      kept = d3.sort(pairs.filter((p) => p.gap <= limit), (a, b) => (b.longerWon - a.longerWon) || (a.slot - b.slot));
      const keep = new Set(kept);
      kept.forEach((p, k) => {
        const t = slotXY(k);
        if (p.state === "out" || p.state === undefined) { p.x = t.x; p.y = p.state === "out" ? t.y - 24 : t.y; p.a = p.state === "out" ? 0 : 1; }
        p.tx = t.x; p.ty = t.y; p.state = "in";
      });
      pairs.forEach((p) => {
        if (!keep.has(p) && p.state === "in") { p.state = "falling"; p.vy = -1 - Math.random() * 2; p.vx = (Math.random() - 0.5) * 1.4; }
      });
      if (!animate || H.reduceMotion) {
        pairs.forEach((p) => { if (p.state === "in") { p.x = p.tx; p.y = p.ty; p.a = 1; } else { p.state = "out"; p.a = 0; } });
        draw(); return;
      }
      if (timer) timer.stop();
      let last = 0;
      timer = d3.timer((elapsed) => {
        const dt = Math.min(2, (elapsed - last) / 16.7); last = elapsed;
        let busy = false;
        for (const p of pairs) {
          if (p.state === "falling") {
            p.vy += 0.45 * dt; p.y += p.vy * dt; p.x += p.vx * dt;
            p.a = Math.max(0, Math.min(1, 1 - (p.y - Hh * 0.6) / (Hh * 0.5)));
            if (p.y > Hh + 20) { p.state = "out"; p.a = 0; } else busy = true;
          } else if (p.state === "in") {
            const ease = 1 - Math.pow(0.8, dt);
            p.x += (p.tx - p.x) * ease; p.y += (p.ty - p.y) * ease; p.a += (1 - p.a) * ease;
            if (Math.abs(p.tx - p.x) + Math.abs(p.ty - p.y) > 0.3 || p.a < 0.99) busy = true;
            else { p.x = p.tx; p.y = p.ty; p.a = 1; }
          }
        }
        draw();
        if (!busy) timer.stop();
      });
    }
    function draw() {
      ctx.clearRect(0, 0, W, Hh);
      const size = cell - 2;
      for (const fill of [true, false]) {
        ctx.fillStyle = fill ? colors.ink : colors.plain;
        for (const p of pairs) {
          if (p.longerWon !== fill || !p.a || p.a < 0.02) continue;
          ctx.globalAlpha = p.a;
          ctx.fillRect(p.x, p.y, size, size);
        }
      }
      ctx.globalAlpha = 1;
    }

    d3.select(canvas).on("pointermove", (event) => {
      const [px, py] = d3.pointer(event);
      const slot = Math.floor(py / cell) * cols + Math.floor(px / cell);
      const p = px < cols * cell ? kept[slot] : null;
      if (!p) { H.hideTip(); return; }
      const rect = canvas.getBoundingClientRect();
      H.showTip({ x: rect.left + p.tx + cell / 2, y: rect.top + p.ty }, p.longerWon ? "Longer reply won" : "Shorter reply won", [
        { value: `${H.int(p.ww)} words`, label: "reply that won", color: colors.win },
        { value: `${H.int(p.lw)} words`, label: "reply that didn't", color: colors.lose },
      ]);
    }).on("pointerleave", H.hideTip);

    const limitText = (l) => (l === Infinity ? "no limit" : `${l} words`);
    function updateSide() {
      const point = curve[index];
      fieldText.text(`Maximum length difference: ${limitText(limits[index])}`);
      big.text(H.pct(point.share, 0));
      readout.html(null);
      readout.append("span").text("of ");
      readout.append("b").text(H.int(point.n));
      readout.append("span").text(" pairs went to the longer reply.");
      drawCurve(point);
    }
    function drawCurve(point) {
      const w = H.widthOf(side.node()), h = 180, m = { l: 34, r: 8, t: 8, b: 28 };
      chart.attr("width", w).attr("height", h);
      const x = d3.scalePoint().domain(d3.range(limits.length)).range([m.l, w - m.r]);
      const y = d3.scaleLinear().domain([0.4, 0.75]).range([h - m.b, m.t]);
      chart.selectAll("g.grid").data([0]).join("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`)
        .call(d3.axisLeft(y).tickValues([0.4, 0.5, 0.6, 0.7]).tickFormat(d3.format(".0%")).tickSize(-(w - m.l - m.r)));
      chart.selectAll("g.x-axis").data([0]).join("g").attr("class", "x-axis").attr("transform", `translate(0,${h - m.b})`)
        .call(d3.axisBottom(x).tickValues([0, 3, 7, limits.length - 1]).tickFormat((i) => (limits[i] === Infinity ? "none" : limits[i])).tickSize(4));
      chart.selectAll("text.unit").data([0]).join("text").attr("class", "unit").attr("x", w - m.r).attr("y", h - 2)
        .attr("text-anchor", "end").text("limit (words)");
      chart.selectAll("path.band").data([curve]).join("path").attr("class", "band")
        .attr("d", d3.area().x((d, i) => x(i)).y0((d) => y(d.lo)).y1((d) => y(d.hi)));
      chart.selectAll("path.line").data([curve]).join("path").attr("class", "line")
        .attr("d", d3.line().x((d, i) => x(i)).y((d) => y(d.share)));
      chart.selectAll("line.ref").data([0.5]).join("line").attr("class", "ref").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(0.5)).attr("y2", y(0.5));
      chart.selectAll("text.coin").data([0]).join("text").attr("class", "coin").attr("x", w - m.r).attr("y", y(0.5) - 5).attr("text-anchor", "end").text("coin flip");
      chart.selectAll("circle.now").data([point]).join("circle").attr("class", "now").attr("r", 5)
        .transition().duration(H.reduceMotion ? 0 : 250).attr("cx", x(index)).attr("cy", (d) => y(d.share));
    }

    slider.on("input", function () { index = +this.value; updateSide(); place(true); });
    function resize() {
      W = H.widthOf(left.node());
      cell = W < 480 ? 8 : 10;
      cols = Math.max(1, Math.floor(W / cell));
      Hh = Math.ceil(pairs.length / cols) * cell;
      ctx = H.sizeCanvas(canvas, W, Hh);
      pairs.forEach((p) => { p.state = undefined; });
      updateSide();
      place(false);
    }
    H.onTheme(() => { colors = H.palette(); draw(); });
    H.onResize(left.node(), resize);
    resize();
  },
};
