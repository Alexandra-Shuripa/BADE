export function element(tag, attributes = {}, text = "") {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text) node.textContent = text;
  return node;
}

export function button(text, onClick, secondary = false) {
  const node = element("button", { type: "button", ...(secondary ? { class: "secondary" } : {}) }, text);
  node.addEventListener("keydown", (event) => { if (event.repeat) event.preventDefault(); });
  node.addEventListener("click", (event) => { if (event.detail <= 1) onClick(event); });
  return node;
}

export function viewport() {
  return { viewport_width: window.innerWidth, viewport_height: window.innerHeight,
    screen_width: screen.width, screen_height: screen.height, pixel_ratio: window.devicePixelRatio,
    coarse_pointer: window.matchMedia("(pointer: coarse)").matches,
    orientation: screen.orientation?.type ?? (innerWidth > innerHeight ? "landscape" : "portrait") };
}

// Both tasks use the same track, ticks and live readout. A vignette answer
// requires confirmation, including when the participant chooses the midpoint.
export function ratingControl(id, { min, max, step, initial }, anchors, requireChoice = false) {
  const control = element("div", { class: "rating-control" });
  const input = element("input", { class: "rating-slider", id, name: id, type: "range",
    min, max, step, value: initial, "aria-describedby": `${id}-scale` });
  const output = element("output", { class: "rating-value", for: id });
  const labels = element("div", { class: "scale-labels", id: `${id}-scale` });
  for (const [value, text] of [[min, anchors[0]], [initial, anchors[1]], [max, anchors[2]]]) {
    if (requireChoice && value === initial) continue;
    const label = element("span");
    label.append(element("span", { class: "scale-number" }, String(value)));
    if (text) label.append(element("span", { class: "scale-word" }, text));
    labels.append(label);
  }

  const update = () => {
    output.textContent = Number(input.value).toFixed(step === 1 ? 0 : 1).replace(".", ",");
    input.setAttribute("aria-valuetext", `${output.textContent} из ${max}`);
    input.setCustomValidity("");
  };
  input.addEventListener("input", update);
  if (requireChoice) {
    output.textContent = "—";
    input.setAttribute("aria-valuetext", "Оценка не выбрана");
    input.setCustomValidity("Выберите оценку. Чтобы оставить 4, нажмите на ползунок или клавишу пробела.");
    // A tap on an unchanged thumb can end without an input or click event.
    input.addEventListener("pointerup", event => {
      if (event.isPrimary && event.button === 0) update();
    });
    input.addEventListener("click", update);
    input.addEventListener("keydown", event => {
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        update();
      }
    });
  } else update();

  const track = element("div", { class: "rating-scale" });
  const ticks = element("div", { class: "scale-ticks", "aria-hidden": "true" });
  for (let value = min; value <= max; value += step) {
    ticks.append(element("span", { class: Number.isInteger(value) ? "major" : "minor" }));
  }
  track.append(input, ticks);
  control.append(track, output, labels);
  return { control, input };
}
