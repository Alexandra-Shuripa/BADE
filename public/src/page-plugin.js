import { element, button } from "./ui.js";
const { ParameterType } = globalThis.jsPsychModule;

export default class PagePlugin {
  static info = {
    name: "bade-instructions", version: "0.1.0",
    parameters: { title: { type: ParameterType.STRING, default: undefined },
      text: { type: ParameterType.STRING, array: true, default: undefined },
      button_label: { type: ParameterType.STRING, default: "Продолжить" } },
    data: { rt: { type: ParameterType.FLOAT } },
  };
  constructor(jsPsych) { this.jsPsych = jsPsych; }
  trial(display, trial) {
    const started = performance.now();
    const page = element("section", { class: "page prose" });
    page.append(element("h1", {}, trial.title));
    for (const text of trial.text) page.append(element("p", {}, text));
    page.append(button(trial.button_label, (event) => {
      event.currentTarget.disabled = true;
      this.jsPsych.finishTrial({ rt: Math.round(performance.now() - started) });
    }));
    display.replaceChildren(page);
    window.scrollTo(0, 0);
  }
}
