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
    tab.append(number, panel.dataset.step);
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
  const fields = ["sim-x", "sim-y", "sim-z"].map(byId);
  data.ids.forEach((id) => selector.add(new Option(blockName(id, true), id)));
  const cutoffSample = data.samples[lastRecorded(sampleTimes, 180)];
  const cutoffStack = cutoffSample.stack;
  if (cutoffStack.length) selector.value = cutoffStack[cutoffStack.length - 1];
  let selected = 180;
  let selectedSample = -1;
  let displayedFrame = -1;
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
    slider.value = time;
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
    video.pause();
    const t = clamp(time, data.start, data.end);
    render(t, lastRecorded(data.frameTimes, t));
    seekFrame();
  }

  function videoFrame() {
    return Math.min(lastFrame, Math.floor(video.currentTime * data.fps));
  }

  function tick() {
    if (video.paused || video.ended) return;
    const frameIndex = videoFrame();
    if (!video.seeking && frameIndex !== displayedFrame) render(data.frameTimes[frameIndex], frameIndex);
    raf = requestAnimationFrame(tick);
  }

  function playState(isPlaying) {
    play.classList.toggle("playing", isPlaying);
    play.setAttribute("aria-label", isPlaying ? "Pause Gazebo replay" : "Play Gazebo replay");
  }

  selector.addEventListener("change", showPose);
  slider.addEventListener("input", () => select(Number(slider.value)));
  jumps.forEach((button) => button.addEventListener("click", () => select(Number(button.dataset.simTime))));
  video.addEventListener("loadedmetadata", seekFrame, {once: true});
  video.addEventListener("playing", () => {
    cancelAnimationFrame(raf);
    playState(true);
    tick();
  });
  video.addEventListener("pause", () => {
    cancelAnimationFrame(raf);
    playState(false);
  });
  video.addEventListener("ended", () => {
    if (video.ended) render(data.end, lastFrame);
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
    if (selected === data.end || video.ended) select(data.start);
    video.play().catch((error) => {
      if (error.name !== "AbortError") showVideoError();
    });
  });
  video.controls = false;
  select(180);
  byId("sim-transport").hidden = false;
  byId("sim-readout").hidden = false;
  byId("sim-inspect").hidden = false;
}

function prepareProjectFilm() {
  const video = byId("project-film");
  const questions = [...document.querySelectorAll("[data-film-time]")];
  function markQuestion() {
    const index = lastRecorded(questions.map((link) => Number(link.dataset.filmTime)), video.currentTime);
    questions.forEach((link, i) => {
      if (i === index) link.setAttribute("aria-current", "time");
      else link.removeAttribute("aria-current");
    });
  }
  questions.forEach((link) => link.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    video.currentTime = Number(link.dataset.filmTime);
    const box = video.getBoundingClientRect();
    if (box.top < 45 || box.bottom > innerHeight) video.scrollIntoView({block: "center"});
    video.play().catch(() => { video.focus(); });
    markQuestion();
  }));
  video.addEventListener("timeupdate", markQuestion);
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
