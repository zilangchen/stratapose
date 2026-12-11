"use strict";

// A path always belongs to the selected block. Seek to recorded samples only.
window.prepareBlockPath = function (board) {
  const paths = window.redBlockPaths;
  if (!paths) return;
  const panel = document.getElementById("block-path");
  const view = document.getElementById("track-view");
  const button = document.getElementById("path-toggle");
  const note = document.getElementById("tower-note");
  const towerNote = note.textContent;
  const slider = document.getElementById("track-range");
  const play = document.getElementById("track-play");
  const clock = document.getElementById("track-clock");
  const height = document.getElementById("track-height");
  let samples, track, profile, index, animation;

  function render(i) {
    index = i;
    const [ms,,,h] = samples[i];
    const [x,y] = track[i];
    const [tx,ty] = profile[i];
    const seconds = (ms/1000).toFixed(2) + " s";
    view.querySelector(".path-past").setAttribute("points", track.slice(0,i+1).join(" "));
    view.querySelector(".path-dot").setAttribute("transform", `translate(${x},${y})`);
    view.querySelector(".profile-dot").setAttribute("transform", `translate(${tx},${ty})`);
    view.querySelector(".profile-cursor").setAttribute("d", `M${tx} 253V332`);
    clock.textContent = seconds;
    height.textContent = h + " mm";
    slider.value = i;
    slider.setAttribute("aria-valuetext", seconds + ", center height " + h + " mm");
    slider.style.setProperty("--played", 100*i/(samples.length-1) + "%");
  }

  function select(row) {
    pause();
    samples = paths[row.block];
    const first = samples[0][0], last = samples.at(-1)[0];
    // In this overhead projection +X points up and +Y points left.
    // Zoom in on the supply platform for the shorter static transfers.
    const moving = row.source === "turntable";
    const scale = moving ? .24 : .70;
    const plan = ([,x,y]) => moving ? [123-scale*y,180-scale*x] : [95-scale*(y+820),126-scale*(x-562)];
    const round = pair => pair.map(n => Math.round(n*10)/10);
    const timeX = t => 56 + 393*(t-first)/(last-first);
    track = samples.map(s => round(plan(s)));
    profile = samples.map(([ms,,,h]) => round([timeX(ms),332-h*.19]));
    const [sx,sy] = track[0];
    const [gx,gy] = track.at(-1);
    const release = timeX(row.release*1000);
    const tick = moving ? 200 : 100;
    const color = moving ? "#ffb361" : "#85baff";
    view.innerHTML = `
      <defs><pattern id="track-grid" width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M24 0H0V24" fill="none" stroke="#87a9ce" stroke-opacity=".17"/>
      </pattern></defs>
      <rect x="18" y="8" width="444" height="226" rx="8" fill="url(#track-grid)"/>
      <text x="28" y="29" class="plot-heading">TOP VIEW · LAYER 0${row.level}</text>
      <path d="M${452-tick*scale} 208v6h${tick*scale}v-6" stroke="#bad1eb" fill="none"/>
      <text x="451" y="200" text-anchor="end">${tick} mm</text>
      ${moving ? `<path d="M69 180H177M123 126V234" stroke="#829dbc" stroke-width=".8" stroke-dasharray="3 5"/>
        <text x="123" y="105" text-anchor="middle">Turntable</text>` :
        `<text x="${sx}" y="${sy-19}" text-anchor="middle">Static</text>`}
      <polyline fill="none" stroke="#a6bedc" stroke-width="2" stroke-dasharray="4 5" points="${track.join(" ")}"/>
      <polyline class="path-past" fill="none" stroke="${color}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${sx}" cy="${sy}" r="5" fill="#10264a" stroke="${color}" stroke-width="2"/>
      <rect x="${gx-10}" y="${gy-10}" width="20" height="20" fill="#bd3643" stroke="#ffaaa1" rx="2"/>
      <text x="${gx}" y="${gy-18}" text-anchor="middle">Goal</text>
      <g class="path-dot"><circle r="16" fill="${color}" opacity=".25"/><circle r="7" stroke="white" stroke-width="2" fill="${color}"/></g>
      <path d="M56 256H449M56 294H449M56 332H449" stroke="#516a8a"/>
      <text x="45" y="261" text-anchor="end">400</text><text x="45" y="299" text-anchor="end">200</text>
      <text x="45" y="337" text-anchor="end">0</text><text x="56" y="246" class="plot-heading">CENTER HEIGHT · mm</text>
      <text x="56" y="355">${(first/1000).toFixed(1)} s</text>
      <text x="448" y="355" text-anchor="end">Release ${row.release.toFixed(2)} s</text>
      <path d="M${release} 253V332" stroke="#fbaea0" stroke-width="2" stroke-dasharray="3 3"/>
      <polyline fill="none" stroke="${color}" stroke-width="2.8" stroke-linejoin="round" points="${profile.join(" ")}"/>
      <path class="profile-cursor" stroke="white" stroke-width="1.2"/>
      <circle class="profile-dot" fill="${color}" stroke="white" stroke-width="2" r="5"/>`;
    slider.max = samples.length-1;
    // Include the approach on the turntable. For stationary blocks skip the
    // initial wait, keeping the full window available on the scrubber.
    render(moving ? 0 : samples.findIndex(s => s[0] >= row.release*1000-12500));
  }

  function pause() {
    cancelAnimationFrame(animation);
    animation = undefined;
    play.classList.remove("playing");
    play.setAttribute("aria-label", "Play block path at double speed");
  }
  play.addEventListener("click", () => {
    if (animation !== undefined) return pause();
    if (index === samples.length-1) render(0);
    const t0 = performance.now();
    const offset = samples[index][0];
    function tick(now) {
      const ms = offset + 2*(now-t0);
      let next = index;
      while (next < samples.length-1 && samples[next+1][0] <= ms) next++;
      if (next !== index) render(next);
      if (next === samples.length-1) return pause();
      animation = requestAnimationFrame(tick);
    }
    play.classList.add("playing");
    play.setAttribute("aria-label", "Pause block path");
    animation = requestAnimationFrame(tick);
  });
  slider.addEventListener("input", () => { pause(); render(+slider.value); });
  button.addEventListener("click", () => {
    const open = panel.hidden;
    pause();
    button.setAttribute("aria-expanded", open);
    button.querySelector("span").textContent = open ? "Tower view" : "Block path";
    board.querySelector(".tower-key").hidden = open;
    board.querySelector("#tower-view").toggleAttribute("hidden", open);
    panel.hidden = !open;
    note.textContent = open ?
      "Drag the clock or play at 2× speed. Both plots follow the same block center from about 30 seconds before release to one second after. The static transfers use a closer view. Samples come from Gazebo, rounded to the nearest millimeter." :
      towerNote;
  });
  new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) pause(); }).observe(board);
  button.hidden = false;
  return {select};
};
