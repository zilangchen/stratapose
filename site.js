"use strict";

const byId = (id) => document.getElementById(id);
const film = byId("hero-film");
const sideVideo = byId("side-video");
const replay = window.RELEASE_REPLAY;
const range = byId("replay-range");
const replayButton = byId("replay-play");
const frame = byId("wrist-frame");
const clock = byId("clock");
const fingerWidth = byId("jaw-width");
const mobileWidth = byId("mobile-width");
const stamp = byId("wrist-stamp");
const warning = byId("replay-warning");
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const eventLabels = {
  request: "Open requested",
  retry: "Open retried",
  motion: "First measured opening",
  release: "Release confirmed"
};

function clamp(value, low, high) {
  return Math.max(low, Math.min(value, high));
}

function setProgress(input, fraction) {
  input.style.setProperty("--played", (100 * clamp(fraction, 0, 1)) + "%");
}

function formatFilmTime(seconds) {
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}

function prepareFilm() {
  const button = byId("film-play");
  const slider = byId("film-range");
  const fullScreen = byId("film-expand");
  const container = byId("film-frame");

  function updateFilm() {
    const duration = Number.isFinite(film.duration) ? film.duration : 14.2;
    const action = film.ended ? "Replay film" : film.paused ? "Play film" : "Pause film";
    button.setAttribute("aria-label", action.replace("film", "opening film"));
    button.classList.toggle("playing", !film.paused && !film.ended);
    byId("film-action").textContent = action;
    byId("film-time").textContent = formatFilmTime(film.currentTime) + " / " + formatFilmTime(duration);
    slider.max = duration;
    slider.value = film.currentTime;
    slider.setAttribute("aria-valuetext", film.currentTime.toFixed(1) + " seconds");
    setProgress(slider, film.currentTime / duration);
  }

  function toggleFilm() {
    if (!film.paused && !film.ended) {
      film.pause();
      return;
    }
    if (film.ended) film.currentTime = 0;
    film.play().catch(() => { film.controls = true; });
  }

  film.controls = false;
  byId("film-controls").hidden = false;
  ["loadedmetadata", "timeupdate", "play", "pause", "ended", "seeked"].forEach((event) => film.addEventListener(event, updateFilm));
  film.addEventListener("play", () => sideVideo.pause());
  film.addEventListener("click", toggleFilm);
  button.addEventListener("click", toggleFilm);
  slider.addEventListener("input", () => {
    film.pause();
    film.currentTime = Number(slider.value);
    updateFilm();
  });
  fullScreen.hidden = !container.requestFullscreen && !film.webkitEnterFullscreen;
  fullScreen.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (container.requestFullscreen) container.requestFullscreen().catch(() => { film.controls = true; });
    else if (film.webkitEnterFullscreen) film.webkitEnterFullscreen();
  });
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) film.pause();
  });
  observer.observe(container);
  updateFilm();
  if (!motionPreference.matches && (!location.hash || location.hash === "#overview")) {
    film.play().catch(() => updateFilm());
  }
}

function lastRecorded(times, time) {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (times[mid] <= time) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

const plot = byId("jaw-plot");
const bounds = { left: 26, right: 309, top: 7, bottom: 84, minWidth: 30, maxWidth: 85 };
const toX = (t) => bounds.left + (t - replay.start) / (replay.end - replay.start) * (bounds.right - bounds.left);
const toY = (width) => bounds.bottom - (width - bounds.minWidth) / (bounds.maxWidth - bounds.minWidth) * (bounds.bottom - bounds.top);

function preparePlot() {
  const grid = byId("plot-grid");
  function add(tag, attrs, label) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (label !== undefined) node.textContent = label;
    grid.append(node);
  }
  for (const width of [35, 55, 80]) {
    add("line", {x1: bounds.left, x2: bounds.right, y1: toY(width), y2: toY(width)});
    add("text", {x: bounds.left - 6, y: toY(width) + 4, "text-anchor": "end"}, width);
  }
  for (const t of [110, 125, 140]) {
    add("text", {x: toX(t), y: 102, "text-anchor": "middle"}, t + " s");
  }
  // Hold each recorded width until the next measurement, just as the
  // numerical readout does. A diagonal would imply motion before it was seen.
  const path = replay.samples.map(([t, width], i) => {
    const x = toX(t).toFixed(3);
    const y = toY(width).toFixed(3);
    return i === 0 ? "M" + x + "," + y : "H" + x + "V" + y;
  }).join(" ");
  byId("plot-line").setAttribute("d", path);
  byId("plot-cursor").setAttribute("y1", bounds.top);
  byId("plot-cursor").setAttribute("y2", bounds.bottom);
}

function prepareReleaseCameras() {
  const pair = document.querySelector(".camera-pair");
  const switches = [...pair.querySelectorAll("[data-camera]")];
  const narrow = window.matchMedia("(max-width: 530px)");
  let camera = "side";

  function update() {
    pair.dataset.view = camera;
    for (const button of switches) {
      const active = button.dataset.camera === camera;
      button.setAttribute("aria-pressed", String(active));
      byId(button.getAttribute("aria-controls")).toggleAttribute("inert", narrow.matches && !active);
    }
    pair.querySelector(".camera-switch").hidden = !narrow.matches;
  }

  switches.forEach((button) => button.addEventListener("click", () => {
    camera = button.dataset.camera;
    update();
  }));
  narrow.addEventListener("change", update);
  update();
}

function prepareReplay() {
  if (!replay || !replay.samples.length || !replay.wrist.length || !replay.events.length || !(replay.end > replay.start)) {
    throw new Error("This trial’s measurements could not be loaded.");
  }
  const sampleTimes = replay.samples.map(([t]) => t);
  const frameTimes = replay.wrist.map((shot) => shot.t);
  const eventTimes = replay.events.map((event) => event.t);
  const cursor = byId("plot-cursor");
  const dot = byId("plot-dot");
  const events = byId("events");
  const clockText = document.createTextNode("");
  const units = document.createElement("small");
  units.textContent = " mm";
  fingerWidth.replaceChildren(clockText, units);
  let selected = replay.events[0].t;
  let currentFrame = -1;
  let playbackFrame = 0;
  let playing = false;
  let pendingPlay = 0;

  function render(t) {
    selected = clamp(t, replay.start, replay.end);
    const stampText = selected.toFixed(2) + " s";
    range.value = selected;
    range.setAttribute("aria-valuetext", selected.toFixed(2) + " seconds after Enter");
    clock.textContent = stampText;
    setProgress(range, (selected - replay.start) / (replay.end - replay.start));

    const nextFrame = lastRecorded(frameTimes, selected);
    if (nextFrame >= 0 && nextFrame !== currentFrame) {
      currentFrame = nextFrame;
      const shot = replay.wrist[currentFrame];
      frame.src = shot.src;
      stamp.textContent = "Frame at " + shot.t.toFixed(2) + " s";
    }
    const sampleIndex = lastRecorded(sampleTimes, selected);
    const x = toX(selected);
    cursor.setAttribute("x1", x);
    cursor.setAttribute("x2", x);
    dot.style.visibility = sampleIndex === -1 ? "hidden" : "visible";
    clockText.nodeValue = sampleIndex === -1 ? "—" : replay.samples[sampleIndex][1].toFixed(1);
    mobileWidth.textContent = clockText.nodeValue + " mm";
    if (sampleIndex >= 0) {
      dot.setAttribute("cx", x);
      dot.setAttribute("cy", toY(replay.samples[sampleIndex][1]));
    }
    const activeEvent = lastRecorded(eventTimes, selected);
    for (const [i, button] of [...events.children].entries()) {
      button.setAttribute("aria-pressed", String(i === activeEvent));
    }
  }

  function showPlayback(on) {
    playing = on;
    replayButton.classList.toggle("playing", on);
    replayButton.setAttribute("aria-label", on ? "Pause release replay" : "Play release replay");
  }

  function stop() {
    pendingPlay++;
    showPlayback(false);
    cancelAnimationFrame(playbackFrame);
    sideVideo.pause();
  }

  function seekVideo() {
    if (!Number.isFinite(sideVideo.duration)) return;
    // The phone excerpt starts at the first wrist frame. The last video frame
    // covers the short difference between the two recorded media durations.
    const mediaTime = clamp(selected - replay.start, 0, sideVideo.duration);
    sideVideo.currentTime = mediaTime;
  }

  function selectTime(t) {
    stop();
    render(t);
    seekVideo();
  }

  function tick() {
    if (!playing) return;
    render(replay.start + sideVideo.currentTime);
    playbackFrame = requestAnimationFrame(tick);
  }

  async function play() {
    if (playing) {
      if (!sideVideo.seeking) render(replay.start + sideVideo.currentTime);
      stop();
      return;
    }
    if (selected === replay.end) selectTime(replay.start);
    if (Number.isFinite(sideVideo.duration) && selected - replay.start >= sideVideo.duration) {
      selectTime(replay.end);
      return;
    }
    film.pause();
    const thisPlay = ++pendingPlay;
    showPlayback(true);
    seekVideo();
    try {
      await sideVideo.play();
      if (thisPlay === pendingPlay) tick();
    } catch (error) {
      if (thisPlay !== pendingPlay) return;
      stop();
      if (error.name !== "AbortError") {
        warning.textContent = "The side video could not start. You can still drag through the wrist frames and finger measurements.";
        warning.hidden = false;
      }
    }
  }

  range.min = replay.start;
  range.max = replay.end;
  byId("range-start").textContent = replay.start.toFixed(2) + " s";
  byId("range-end").textContent = replay.end.toFixed(2) + " s";
  preparePlot();
  for (const event of replay.events) {
    const button = document.createElement("button");
    const time = document.createElement("time");
    button.type = "button";
    button.dataset.event = event.id;
    time.textContent = event.t.toFixed(2) + " s";
    button.append(eventLabels[event.id] || event.label, time);
    button.addEventListener("click", () => selectTime(event.t));
    events.append(button);
  }
  replayButton.addEventListener("click", play);
  sideVideo.addEventListener("loadedmetadata", seekVideo);
  sideVideo.addEventListener("ended", () => { stop(); render(replay.end); });
  sideVideo.addEventListener("pause", () => {
    if (playing && sideVideo.paused) {
      if (!sideVideo.seeking && !sideVideo.ended) render(replay.start + sideVideo.currentTime);
      showPlayback(false);
      cancelAnimationFrame(playbackFrame);
    }
  });
  sideVideo.addEventListener("error", () => {
    stop();
    replayButton.disabled = true;
    warning.textContent = "The side video could not be loaded. The wrist frames and finger measurements are available on the timeline.";
    warning.hidden = false;
  });
  range.addEventListener("input", () => selectTime(Number(range.value)));
  range.addEventListener("keydown", (event) => {
    if (!["Home", "End", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 1 : 0.1;
    const direction = ["ArrowLeft", "ArrowDown"].includes(event.key) ? -1 : 1;
    const time = event.key === "Home" ? replay.start : event.key === "End" ? replay.end : selected + direction * step;
    selectTime(time);
  });

  function seekOnPlot(event) {
    const point = plot.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const x = point.matrixTransform(plot.getScreenCTM().inverse()).x;
    selectTime(replay.start + (x - bounds.left) / (bounds.right - bounds.left) * (replay.end - replay.start));
  }
  let plotGesture = null;
  plot.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    plotGesture = {id: event.pointerId, x: event.clientX, y: event.clientY, dragging: event.pointerType === "mouse"};
    if (plotGesture.dragging) {
      plot.setPointerCapture(event.pointerId);
      seekOnPlot(event);
    }
  });
  plot.addEventListener("pointermove", (event) => {
    if (!plotGesture || event.pointerId !== plotGesture.id) return;
    if (!plotGesture.dragging) {
      const dx = Math.abs(event.clientX - plotGesture.x);
      const dy = Math.abs(event.clientY - plotGesture.y);
      if (Math.max(dx, dy) < 6) return;
      if (dy > dx) { plotGesture = null; return; }
      plotGesture.dragging = true;
      plot.setPointerCapture(event.pointerId);
    }
    seekOnPlot(event);
  });
  plot.addEventListener("pointerup", (event) => {
    if (plotGesture && event.pointerId === plotGesture.id) seekOnPlot(event);
    plotGesture = null;
  });
  plot.addEventListener("pointercancel", () => { plotGesture = null; });
  const warm = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    for (const shot of replay.wrist) { const image = new Image(); image.src = shot.src; }
    warm.disconnect();
  }, {rootMargin: "220px"});
  warm.observe(byId("instrument"));
  function openMeasuredEvent() {
    if (location.hash === "#release-motion") selectTime(replay.events.find(event => event.id === "motion").t);
  }
  sideVideo.controls = false;
  byId("instrument").querySelector(".transport").hidden = false;
  byId("instrument").querySelector(".measurements").hidden = false;
  prepareReleaseCameras();
  selectTime(selected);
  openMeasuredEvent();
  window.addEventListener("hashchange", openMeasuredEvent);
}

function prepareChapters() {
  const links = [...document.querySelectorAll(".chapters-inner a")];
  const sections = links.map((link) => document.querySelector(link.hash));
  const select = byId("chapter-select");
  links.forEach((link) => select.add(new Option(link.textContent, link.hash)));
  select.closest(".mobile-chapters").hidden = false;
  select.addEventListener("change", () => {
    if (location.hash === select.value) document.querySelector(select.value).scrollIntoView();
    else location.hash = select.value;
  });
  function markSection() {
    let active = 0;
    sections.forEach((section, i) => {
      if (section.getBoundingClientRect().top < innerHeight * 0.32) active = i;
    });
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) active = sections.length - 1;
    links.forEach((link, i) => {
      if (i === active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
    select.value = links[active].hash;
  }
  function openRunNotes() {
    if (location.hash === "#notes") byId("notes").open = true;
  }
  openRunNotes();
  window.addEventListener("hashchange", openRunNotes);
  window.addEventListener("scroll", markSection, {passive: true});
  window.addEventListener("resize", markSection);
  markSection();
}

prepareFilm();
prepareChapters();
try {
  prepareReplay();
} catch (error) {
  replayButton.disabled = true;
  range.disabled = true;
  warning.textContent = error.message;
  warning.hidden = false;
  throw error;
}
