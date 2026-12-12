"use strict";

// The recorded cases are readable in order until the controls become available.
for (const experiment of document.querySelectorAll("[data-experiment]")) {
  const controls = experiment.querySelector(".lab-controls");
  const views = Array.from(experiment.querySelectorAll("[data-case]"));
  const status = document.createElement("span");
  status.className = "sr-only";
  status.setAttribute("role", "status");
  experiment.append(status);

  function selectCase(announce) {
    const fields = controls.querySelectorAll("select, input:checked");
    const key = Array.from(fields, field => field.value).join(".");
    const selected = views.find(view => view.dataset.case === key);
    if (!selected) throw new Error("Missing lab record for " + key);
    for (const view of views) view.hidden = view !== selected;
    if (announce) status.textContent = selected.dataset.reading;
  }

  selectCase(false);
  controls.addEventListener("change", () => selectCase(true));
  // Browsers can restore form values when navigating back to this page.
  window.addEventListener("pageshow", () => selectCase(false));
  controls.hidden = false;
  experiment.classList.add("is-ready");
}
