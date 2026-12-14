// Compact copy of assets/gazebo/red-checkpoints.csv for an offline file:// preview.
// Time and release are relative to Enter. X and Y are world coordinates in mm.
// Height is the center above the platform, not the top surface.
(() => {
  "use strict";
  const readings = [
    [180, 1, "cube4", "static", 42.731, 561.917, -819.369, 25.397, 10],
    [180, 2, "cube2", "static", 84.129, 561.819, -819.747, 76.192, 10],
    [180, 3, "cube1", "static", 125.629, 561.726, -820.154, 126.989, 10],
    [180, 4, "rect3", "static", 166.934, 562.059, -820.260, 177.788, 20],
    [300, 1, "cube4", "static", 42.731, 561.916, -819.386, 25.395, 10],
    [300, 2, "cube2", "static", 84.129, 561.818, -819.793, 76.189, 10],
    [300, 3, "cube1", "static", 125.629, 561.724, -820.230, 126.983, 10],
    [300, 4, "rect3", "static", 166.934, 562.055, -820.361, 177.779, 20],
    [300, 5, "cube8", "turntable", 219.331, 561.831, -819.934, 228.577, 20],
    [300, 6, "cube6", "turntable", 260.029, 563.365, -823.157, 279.376, 20]
  ].map(([time, level, block, source, release, x, y, height, rate]) =>
    ({time, level, block, source, release, x, y, height, rate}));

  const board = document.getElementById("tower-board");
  const diagram = document.getElementById("tower-view");
  const layers = document.getElementById("layers");
  const spread = document.getElementById("spread");
  const track = window.prepareBlockPath?.(board);
  const cutoffs = [...board.querySelectorAll("[data-cutoff]")];
  const format = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
  const pad = n => String(n).padStart(2, "0");
  const blockName = row => row.block.startsWith("rect") ? "Long block" : "Cube";
  const origin = row => row.source === "static" ? "Static platform" : "Turntable";
  let rows = [];
  let selected;
  let separated = false;

  const cx = 231, base = 330;
  // Oblique orthographic projection, with one 50.8 mm edge per grid interval.
  const a = 40, b = 28, u = 13, v = 19, edge = 48;
  function xy(x, y) {
    return [a*x - b*y, u*x + v*y];
  }
  function diamond(x, y, width, depth) {
    return [[x,y], [x+width,y], [x+width,y+depth], [x,y+depth]]
      .map(([i,j]) => xy(i,j).join(",")).join(" ");
  }

  function drawBase() {
    const d = 2.35;
    const lines = [];
    for (let n = -12; n <= 12; n++) {
      lines.push("M" + xy(n,-12) + "L" + xy(n,12) + "M" + xy(-12,n) + "L" + xy(12,n));
    }
    const top = diamond(-d,-d,2*d,2*d);
    const studs = [-1.97,1.97].flatMap(x => [-1.97,1.97].map(y =>
      '<g transform="translate(' + xy(x,y) + ')"><ellipse rx="6" ry="3" fill="#832730" stroke="#ffaaa4"/><ellipse rx="2.8" ry="1.3" fill="#391a2c"/></g>'));
    const marks = [];
    for (let h = 0; h <= 300; h+=10) {
      const y = -h*edge/50.8;
      marks.push('<path d="M-172 ' + y + 'h' + (h%50 ? 5 : 11) + '"/>');
      if (h%100===0) marks.push('<text x="-179" y="' + (y+4) + '">' + h + '</text>');
    }
    return `
      <defs>
        <linearGradient id="floor-grid" x1="0" x2="0" y1="-330" y2="90" gradientUnits="userSpaceOnUse">
          <stop stop-color="#6387ad" stop-opacity="0"/><stop offset=".33" stop-color="#6387ad" stop-opacity=".23"/>
          <stop offset=".76" stop-color="#6387ad" stop-opacity=".23"/><stop offset="1" stop-color="#6387ad" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="plate" x2=".2" y2="1">
          <stop stop-color="#ec5555"/><stop offset="1" stop-color="#b83141"/>
        </linearGradient>
        <radialGradient id="shade"><stop stop-color="#3a0c1a" stop-opacity=".77"/><stop offset="1" stop-color="#591928" stop-opacity="0"/></radialGradient>
        <clipPath id="plate-edges"><polygon points="${top}"/></clipPath>
      </defs>
      <g transform="translate(${cx} ${base})">
        <path d="${lines.join('')}" stroke="url(#floor-grid)" fill="none"/>
        <g class="height-scale" text-anchor="end">
          <text x="-151" y="-303">mm</text>
          <path d="M-172 0v-284"/>${marks.join("")}
        </g>
        <polygon points="${top}" fill="#060e23" opacity=".52" transform="translate(0,13)"/>
        <path d="M${xy(-d,d)} v10 L${xy(d,d).map((n,i)=>i?n+10:n)} v-10Z" fill="#8b2938"/>
        <path d="M${xy(d,d)} v10 L${xy(d,-d).map((n,i)=>i?n+10:n)} v-10Z" fill="#641e33"/>
        <polygon points="${top}" stroke="#f99891" fill="url(#plate)"/>
        <g clip-path="url(#plate-edges)">
          <path d="${lines.join('')}" stroke="#fbb6ae" stroke-opacity=".27" fill="none"/>
          <polygon points="${diamond(-2.22,-2.22,4.44,4.44)}" fill="none" stroke="#ffbdb7" stroke-opacity=".56"/>
          ${studs.join("")}
          <ellipse fill="url(#shade)" rx="90" ry="35" transform="translate(6,5) rotate(-8)"/>
        </g>
      </g>
      <g id="model-blocks"></g>
      <g id="tower-callout" pointer-events="none">
        <path d="M0 0l24 -20h91" stroke="currentColor" fill="none"/>
        <circle r="3.5" fill="currentColor"/>
        <text x="25" y="-29" class="level-tag"></text>
        <text x="25" y="0" class="height-tag"></text>
      </g>`;
  }

  function drawBlock(row) {
    const width = row.block.startsWith("rect") ? 2 : 1;
    const w = width / 2;
    const front = xy(-w,.5);
    const side = xy(w,.5);
    // The faces use the same transform as the projected floor grid.
    return `<g data-level="${row.level}" class="model-block ${row.source}">
      <title>${blockName(row)}, level ${row.level}</title>
      <polygon points="${diamond(-w,-.5,width,1)}" fill="var(--top)" transform="translate(0 ${-edge})"/>
      <g transform="matrix(1 ${u/a} 0 1 ${front[0]} ${front[1]-edge})">
        <rect width="${a*width}" height="${edge}" fill="var(--front)"/>
        <path d="M3 10V3h7 M${a*width-3} 38v7h-7" stroke="var(--top)" stroke-width="1.5" fill="none"/>
        <text x="${a*width/2}" y="29" text-anchor="middle">${pad(row.level)}</text>
      </g>
      <g transform="matrix(1 ${-v/b} 0 1 ${side[0]} ${side[1]-edge})">
        <rect width="${b}" height="${edge}" fill="var(--side)"/>
        <path d="M5 36v6h18" stroke="var(--top)" stroke-opacity=".4" fill="none"/>
      </g>
      <path d="M${xy(-w,.5)}v${-edge}l${b} ${-v}l${width*a} ${width*u}v${edge}l${-b} ${v}Z" class="perimeter"/>
    </g>`;
  }

  function positionBlocks() {
    const scale = separated ? .69 : 1;
    const gap = separated ? 21 : 0;
    for (const row of rows) {
      const block = diagram.querySelector('[data-level="' + row.level + '"]');
      // Grid depth increases towards the viewer, opposite world Y.
      const [dx,dy] = xy((row.x-rows[0].x)/50.8, (rows[0].y-row.y)/50.8);
      const x = cx + dx;
      const y = base + dy - (row.height - 25.4) * edge/50.8 * scale - (row.level-1)*gap;
      block.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
      block.classList.toggle("is-selected", row === selected);
      if (row !== selected) continue;
      const line = diagram.querySelector("#tower-callout");
      const offset = (row.block.startsWith("rect") ? a : a/2) + b/2;
      line.style.transform = `translate(${x+offset*scale+6}px,${y-edge*scale/2}px)`;
      line.querySelector(".level-tag").textContent = "LAYER " + pad(row.level);
      line.querySelector(".height-tag").textContent = row.height.toFixed(1) + " mm";
    }
  }

  function select(row) {
    selected = row;
    for (const button of layers.children) {
      button.setAttribute("aria-pressed", +button.dataset.level === row.level);
    }
    positionBlocks();
    track?.select(row);
    document.getElementById("layer-title").textContent =
      `Layer ${row.level} · ${origin(row)} · ${blockName(row).toLowerCase()}`;
    document.getElementById("layer-detail").textContent =
      `Released at ${row.release.toFixed(2)} s. At ${row.time} s, its center was ${row.height.toFixed(3)} mm above the goal.`;
    document.getElementById("layer-points").textContent =
      `The selected block earns ${format.format(row.height*row.rate)} points at ${row.rate} per mm.`;
  }

  function showCutoff(time) {
    rows = readings.filter(row => row.time === time);
    cutoffs.forEach(button => button.setAttribute("aria-pressed", +button.dataset.cutoff === time));
    document.getElementById("tower-count").textContent = rows.length;
    document.getElementById("turntable-count").textContent = rows.filter(row=>row.source==="turntable").length;
    const score = rows.reduce((sum, row) => sum + row.height*row.rate, 0);
    document.getElementById("tower-score").textContent = format.format(Math.round(score));
    diagram.querySelector("#model-blocks").innerHTML = rows.map(drawBlock).join("");
    layers.replaceChildren();
    for (const row of [...rows].reverse()) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.level = row.level;
      button.className = row.source;
      button.setAttribute("aria-label", `Layer ${row.level}, ${origin(row)}, ${blockName(row)}, released at ${row.release.toFixed(2)} seconds, center ${row.height.toFixed(1)} millimeters`);
      button.innerHTML = `<b>${pad(row.level)}</b><span>${blockName(row)}</span><span>${row.release.toFixed(2)} s</span><span>${row.height.toFixed(1)} mm</span>`;
      button.addEventListener("click", () => select(row));
      layers.append(button);
    }
    select(rows.at(-1));
  }

  diagram.innerHTML = drawBase();
  diagram.addEventListener("click", event => {
    const block = event.target.closest("[data-level]");
    if (block) select(rows[+block.dataset.level-1]);
  });
  spread.addEventListener("click", () => {
    separated = !separated;
    board.classList.toggle("separated", separated);
    spread.setAttribute("aria-pressed", separated);
    spread.querySelector("span").textContent = separated ? "Stack" : "Separate";
    positionBlocks();
  });
  cutoffs.forEach(button => button.addEventListener("click", () => showCutoff(+button.dataset.cutoff)));
  showCutoff(300);
  board.hidden = false;
})();
