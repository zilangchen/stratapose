"use strict";

function prepareMethod() {
  const menu = byId("method-menu");
  const panels = [...document.querySelectorAll(".method-panel")];
  const tabs = panels.map((panel, index) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = panel.id + "-tab";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    const number = document.createElement("span");
    number.className = "step-number";
    number.setAttribute("aria-hidden", "true");
    number.textContent = String(index + 1).padStart(2, "0");
    const preview = document.createElement("img");
    preview.alt = "";
    preview.src = panel.querySelector("figure img").src;
    preview.loading = "lazy";
    preview.width = 96;
    preview.height = 72;
    const label = document.createElement("span");
    label.className = "step-label";
    label.textContent = panel.dataset.step;
    const short = document.createElement("span");
    short.className = "step-short";
    short.textContent = panel.dataset.short;
    tab.setAttribute("aria-label", panel.dataset.step);
    tab.append(preview, number, label, short);
    menu.append(tab);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.tabIndex = 0;
    tab.addEventListener("click", () => showStep(index));
    tab.addEventListener("keydown", (event) => {
      const last = panels.length - 1;
      const keys = {
        Home: 0, End: last, ArrowRight: (index + 1) % panels.length,
        ArrowDown: (index + 1) % panels.length,
        ArrowLeft: (index + last) % panels.length, ArrowUp: (index + last) % panels.length
      };
      if (!(event.key in keys)) return;
      event.preventDefault();
      showStep(keys[event.key]);
      tabs[keys[event.key]].focus();
    });
    return tab;
  });

  function showStep(index) {
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
      tabs[i].setAttribute("aria-selected", String(i === index));
      tabs[i].tabIndex = i === index ? 0 : -1;
    });
  }

  for (const group of document.querySelectorAll(".view-switch")) {
    const figure = group.previousElementSibling;
    const image = figure.querySelector("img");
    const caption = figure.querySelector("figcaption");
    const choices = [...group.querySelectorAll("button")];
    choices.forEach((choice) => {
      choice.setAttribute("aria-pressed", String(choice.getAttribute("aria-pressed") === "true"));
      choice.addEventListener("click", () => {
        image.src = "assets/method/" + choice.dataset.image + ".webp";
        image.alt = choice.dataset.alt;
        caption.textContent = choice.dataset.caption;
        choices.forEach((item) => item.setAttribute("aria-pressed", String(item === choice)));
      });
    });
    group.hidden = false;
  }
  menu.setAttribute("role", "tablist");
  menu.setAttribute("aria-label", "Pick-and-place steps");
  const mobileMenu = window.matchMedia("(max-width: 620px)");
  function setOrientation() {
    menu.setAttribute("aria-orientation", mobileMenu.matches ? "horizontal" : "vertical");
  }
  setOrientation();
  mobileMenu.addEventListener("change", setOrientation);
  menu.closest(".method-shell").classList.add("enhanced");
  menu.hidden = false;
  showStep(0);
}

function blockName(id, includeSource) {
  const match = /^(cube|rect)(\d+)_(static|dynamic)$/.exec(id);
  if (!match) return id;
  const shape = match[1] === "rect" ? "rectangle" : "cube";
  const source = match[3] === "dynamic" ? "Turntable" : "Static";
  return (includeSource ? source + " " : "") + shape + " " + match[2];
}

function prepareSimulation(data) {
  const video = byId("sim-video");
  const slider = byId("sim-range");
  const play = byId("sim-play");
  const selector = byId("sim-block");
  const jumps = [...document.querySelectorAll("[data-sim-time]")];
  if (!data || !data.samples.length || !data.frameTimes.length || !data.ids.length || !(data.fps > 0)) {
    throw new Error("The Gazebo pose data could not be loaded. The replay kit contains the recorded checkpoints.");
  }
  const sampleTimes = data.samples.map((sample) => sample.t);
  const lastFrame = data.frameTimes.length - 1;
  const cutoffLinks = {"#gazebo-180": 180, "#gazebo-300": 300};
  for (const button of document.querySelectorAll(".sim-jumps [data-sim-time]")) {
    const stack = data.samples[lastRecorded(sampleTimes, Number(button.dataset.simTime))].stack;
    const turntable = stack.filter(id => id.endsWith("_dynamic")).length;
    button.querySelector(".checkpoint-count").textContent = stack.length + " layers";
    button.querySelector(".checkpoint-source").textContent =
      (stack.length - turntable) + " static" + (turntable ? " + " + turntable + " turntable" : "");
  }
  const fields = ["sim-x", "sim-y", "sim-z"].map(byId);
  data.ids.forEach((id) => selector.add(new Option(blockName(id, true), id)));
  const cutoffSample = data.samples[lastRecorded(sampleTimes, 180)];
  const cutoffStack = cutoffSample.stack;
  if (cutoffStack.length) selector.value = cutoffStack[cutoffStack.length - 1];
  let selected = 180;
  let selectedSample = -1;
  let displayedFrame = -1;
  let followingVideo = false;
  let mouseGrab = null;
  let raf = 0;

  function showPose() {
    const pose = data.samples[selectedSample].poses[selector.selectedIndex];
    fields.forEach((field, i) => { field.textContent = pose[i].toFixed(3) + " m"; });
    byId("sim-orientation").textContent = ["x", "y", "z", "w"]
      .map((axis, i) => axis + " " + pose[i + 3].toFixed(4)).join(", ");
  }

  function render(time, frameIndex) {
    selected = time;
    displayedFrame = frameIndex;
    const clockLabel = Number(time.toFixed(2)) + " s";
    byId("sim-clock").textContent = clockLabel;
    if (Number(slider.value) !== time) slider.value = time;
    slider.setAttribute("aria-valuetext", clockLabel + " after Enter");
    setProgress(slider, (time - data.start) / (data.end - data.start));
    byId("sim-frame-time").textContent = "Rendered view at " + Number(data.frameTimes[frameIndex].toFixed(2)) + " s";
    jumps.forEach((button) => button.setAttribute("aria-pressed", String(Number(button.dataset.simTime) === time)));
    const nextSample = lastRecorded(sampleTimes, time);
    if (nextSample === selectedSample) return;
    selectedSample = nextSample;
    const sample = data.samples[nextSample];
    byId("sim-count").textContent = sample.stack.length;
    byId("sim-tower").textContent = sample.stack.length
      ? "From the base up, " + sample.stack.map((id) => blockName(id, false)).join(", ") + "."
      : "The goal has no supported blocks at this time.";
    byId("sim-sample").textContent = "Pose sample at " + sample.t.toFixed(3) + " s after Enter.";
    showPose();
  }

  function seekFrame() {
    if (video.readyState < 1) return;
    // Each video frame has a recorded simulation time. Seek slightly inside
    // the matching frame to avoid rounding onto the preceding image.
    video.currentTime = (displayedFrame + 0.25) / data.fps;
  }

  function select(time) {
    followingVideo = false;
    cancelAnimationFrame(raf);
    video.pause();
    const t = clamp(time, data.start, data.end);
    render(t, lastRecorded(data.frameTimes, t));
    seekFrame();
  }

  function videoFrame() {
    return Math.min(lastFrame, Math.floor(video.currentTime * data.fps));
  }

  function tick() {
    if (!followingVideo || video.paused || video.ended) return;
    const frameIndex = videoFrame();
    if (!video.seeking && frameIndex !== displayedFrame) render(data.frameTimes[frameIndex], frameIndex);
    raf = requestAnimationFrame(tick);
  }

  function playState(isPlaying) {
    play.classList.toggle("playing", isPlaying);
    play.setAttribute("aria-label", isPlaying ? "Pause Gazebo replay" : "Play Gazebo replay");
  }

  function setFragment(hash) {
    if (location.hash !== hash) history.replaceState(history.state, "", hash);
  }
  function leaveCutoff() {
    if (Object.hasOwn(cutoffLinks, location.hash)) setFragment("#gazebo");
  }

  selector.addEventListener("change", showPose);
  slider.addEventListener("input", () => {
    leaveCutoff();
    select(Number(slider.value));
  });
  // A native desktop drag can finish its change event before the mouse is
  // released. Preserve normal thumb grabbing and reconcile the final position.
  slider.addEventListener("pointerdown", event => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const track = slider.getBoundingClientRect();
    const thumb = parseFloat(getComputedStyle(slider).getPropertyValue("--thumb-size"));
    const extent = data.end - data.start;
    const center = track.left + thumb / 2 + (Number(slider.value) - data.start) / extent * (track.width - thumb);
    const offset = event.clientX - center;
    mouseGrab = {pointer: event.pointerId, thumb, offset: Math.abs(offset) <= thumb / 2 ? offset : 0};
  });
  window.addEventListener("pointerup", event => {
    if (mouseGrab?.pointer !== event.pointerId) return;
    const {thumb, offset} = mouseGrab;
    mouseGrab = null;
    const track = slider.getBoundingClientRect();
    const perPixel = (data.end - data.start) / (track.width - thumb);
    const position = clamp(event.clientX - offset - track.left - thumb / 2, 0, track.width - thumb);
    const step = Number(slider.step);
    const time = Number((data.start + Math.round(position * perPixel / step) * step).toFixed(1));
    if (Math.abs(time - Number(slider.value)) > 1.5 * perPixel) {
      leaveCutoff();
      select(time);
    }
  });
  window.addEventListener("pointercancel", () => { mouseGrab = null; });
  window.addEventListener("blur", () => { mouseGrab = null; });

  jumps.forEach(button => button.addEventListener("click", () => {
    const t = Number(button.dataset.simTime);
    setFragment(t === data.start ? "#gazebo" : "#gazebo-" + t);
    select(t);
  }));
  video.addEventListener("loadedmetadata", seekFrame, {once: true});
  video.addEventListener("playing", () => {
    if (!followingVideo || video.paused) return;
    cancelAnimationFrame(raf);
    playState(true);
    tick();
  });
  video.addEventListener("pause", () => {
    if (!video.paused) return;
    cancelAnimationFrame(raf);
    playState(false);
  });
  video.addEventListener("ended", () => {
    if (!followingVideo || !video.ended) return;
    followingVideo = false;
    render(data.end, lastFrame);
    playState(false);
  });
  function showVideoError() {
    play.disabled = true;
    byId("sim-warning").textContent = "The field video could not play. The timeline and block measurements remain available.";
    byId("sim-warning").hidden = false;
  }
  video.addEventListener("error", showVideoError);
  play.addEventListener("click", () => {
    if (!video.paused) {
      video.pause();
      if (!video.seeking) {
        const index = videoFrame();
        if (index !== displayedFrame) render(data.frameTimes[index], index);
      }
      return;
    }
    leaveCutoff();
    if (selected === data.end || video.ended) select(data.start);
    followingVideo = true;
    video.play().catch((error) => {
      if (error.name !== "AbortError") showVideoError();
    });
  });
  video.controls = false;
  select(cutoffLinks[location.hash] ?? 180);
  window.addEventListener("hashchange", () => {
    if (Object.hasOwn(cutoffLinks, location.hash)) select(cutoffLinks[location.hash]);
  });
  byId("sim-inspect").open = window.matchMedia("(min-width: 761px)").matches;
  byId("sim-transport").hidden = false;
  byId("sim-readout").hidden = false;
  byId("sim-inspect").hidden = false;
}

function prepareProjectFilm() {
  const video = byId("project-film");
  const questions = [...document.querySelectorAll("[data-film-time]")];
  const times = questions.map(link => Number(link.dataset.filmTime));
  const rows = questions.map(link => link.closest("li"));

  function markQuestion() {
    const index = lastRecorded(times, video.currentTime);
    questions.forEach((link, i) => {
      if (i === index) link.setAttribute("aria-current", "time");
      else link.removeAttribute("aria-current");
    });
  }
  function rememberChapter(index, time) {
    history.replaceState({...history.state, filmTime: time}, "", "#" + rows[index].id);
  }
  function readChapter() {
    const index = rows.findIndex(row => "#" + row.id === location.hash);
    if (index < 0) return;
    const time = history.state?.filmTime;
    video.pause();
    video.currentTime = Number.isFinite(time) && lastRecorded(times, time) === index ? time : times[index];
    markQuestion();
  }
  questions.forEach((link, index) => {
    link.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      rememberChapter(index, times[index]);
      video.currentTime = times[index];
      const box = video.getBoundingClientRect();
      if (box.top < 45 || box.bottom > innerHeight) video.scrollIntoView({block: "center"});
      video.play().catch(() => { video.focus(); });
      markQuestion();
    });
    rows[index].querySelector(".film-evidence").addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      video.pause();
      const time = lastRecorded(times, video.currentTime) === index ? video.currentTime : times[index];
      rememberChapter(index, time);
    });
  });
  window.addEventListener("hashchange", readChapter);
  video.addEventListener("timeupdate", markQuestion);
  readChapter();
  markQuestion();
}

prepareMethod();
prepareProjectFilm();
try {
  prepareSimulation(window.GAZEBO_RUN);
} catch (error) {
  byId("sim-count").textContent = "—";
  byId("sim-warning").textContent = error.message;
  byId("sim-warning").hidden = false;
  throw error;
}

const projectVideos = [...document.querySelectorAll("video")];
projectVideos.forEach((video) => video.addEventListener("play", () => {
  projectVideos.forEach((other) => { if (other !== video && !other.paused) other.pause(); });
}));
