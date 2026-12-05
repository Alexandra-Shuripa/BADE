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
