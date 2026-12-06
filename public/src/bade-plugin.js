import { SCALE, createTrialState, setRating, stageRows, advanceStage } from "./model.js";
import { element, button, viewport } from "./ui.js";

const { ParameterType } = globalThis.jsPsychModule;

export default class BadePlugin {
  static info = {
    name: "bade-scenario", version: "0.2.0",
    parameters: {
      scenario: { type: ParameterType.OBJECT, default: undefined },
      order: { type: ParameterType.STRING, array: true, default: undefined },
      context: { type: ParameterType.OBJECT, default: undefined },
      save_stage: { type: ParameterType.FUNCTION, default: undefined },
      emergency_download: { type: ParameterType.FUNCTION, default: undefined },
    },
    data: { scenario_id: { type: ParameterType.STRING }, stages_saved: { type: ParameterType.INT } },
  };

  constructor(jsPsych) { this.jsPsych = jsPsych; }

  trial(display, trial) {
    const state = createTrialState(trial.scenario, trial.order, performance.now());
    let startedAt = new Date().toISOString();
    let busy = false;
    let pendingRows = null;
    const section = element("section", { "data-scenario-id": trial.scenario.id });
    const eyebrow = element("p", { class: "eyebrow" }, trial.scenario.is_practice ? "Тренировочная история" :
      `История ${trial.context.main_sequence} из ${trial.context.main_total}`);
    const heading = element("h1");
    const story = element("div", { class: "story", "aria-label": "Подсказки" });
    const addStatement = (index) => story.append(element("p", {}, trial.scenario.statements[index]));
    addStatement(0);
    const explanations = element("div", { class: "interpretations", "aria-label": "Возможные объяснения" });
    const mobileLegend = element("div", { class: "mobile-legend", "aria-label": "Шкала правдоподобия" });
    for (const text of ["0 — Неправдоподобно", "5 — Отчасти правдоподобно", "10 — Очень правдоподобно"]) {
      mobileLegend.append(element("p", {}, text));
    }
    for (const id of state.order) {
      const interpretation = trial.scenario.interpretations.find((i) => i.id === id);
      const row = element("div", { class: "rating-row" });
      const label = element("label", { class: "rating-label", for: id }, interpretation.text);
      const control = element("div", { class: "rating-control" });
      const input = element("input", { class: "rating-slider", id, type: "range", min: SCALE.min,
        max: SCALE.max, step: SCALE.step, value: SCALE.initial, "aria-describedby": `${id}-scale` });
      const output = element("output", { class: "rating-value", for: id }, "5,0");
      const labels = element("div", { class: "scale-labels", id: `${id}-scale`,
        "aria-label": "0 — неправдоподобно; 5 — отчасти правдоподобно; 10 — очень правдоподобно" });
      for (const [value, text] of [["0", "Неправдоподобно"], ["5", "Отчасти правдоподобно"], ["10", "Очень правдоподобно"]]) {
        const label = element("span");
        label.append(element("span", { class: "scale-number" }, value), element("span", { class: "scale-word" }, text));
        labels.append(label);
      }
      input.setAttribute("aria-valuetext", "5,0 из 10");
      input.addEventListener("pointerdown", () => { state.interacted[id] = true; });
      input.addEventListener("keydown", (event) => {
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) state.interacted[id] = true;
      });
      input.addEventListener("input", () => {
        setRating(state, id, Number(input.value));
        output.textContent = Number(input.value).toFixed(1).replace(".", ",");
        input.setAttribute("aria-valuetext", `${output.textContent} из 10`);
      });
      const scale = element("div", { class: "rating-scale" });
      const ticks = element("div", { class: "scale-ticks", "aria-hidden": "true" });
      for (let value = SCALE.min; value <= SCALE.max; value += SCALE.step) {
        ticks.append(element("span", { class: Number.isInteger(value) ? "major" : "minor" }));
      }
      scale.append(input, ticks);
      control.append(scale, output, labels);
      row.append(label, control);
      explanations.append(row);
    }
    const hint = element("div", { class: "notice" });
    if (trial.scenario.is_practice) hint.append(element("p", {}, "Оцените каждое объяснение отдельно. Когда закончите, нажмите кнопку внизу — появится следующая часть истории."));
    else hint.hidden = true;
    const error = element("div", { class: "error", role: "alert" });
    const next = button("", () => {
      if (busy) return;
      busy = true;
      next.disabled = true;
      section.querySelectorAll("input").forEach((input) => { input.disabled = true; });
      pendingRows ??= stageRows(state, trial.scenario, trial.context, performance.now(), startedAt, viewport());
      try {
        trial.save_stage(pendingRows);
      } catch {
        error.replaceChildren(element("p", {}, "Браузер не смог сохранить ответы. Можно скачать имеющиеся данные и повторить сохранение кнопкой внизу."),
          button("Скачать JSON", () => trial.emergency_download(pendingRows), true));
        next.textContent = "Повторить сохранение";
        next.disabled = false;
        busy = false;
        return;
      }
      pendingRows = null;
      error.replaceChildren();
      advanceStage(state, performance.now());
      if (state.finished) {
        this.jsPsych.finishTrial({ scenario_id: trial.scenario.id, stages_saved: 3 });
        return;
      }
      addStatement(state.stage - 1);
      updateHeading();
      startedAt = new Date().toISOString();
      if (trial.scenario.is_practice) hint.replaceChildren(element("p", {}, "Прочитайте новую подсказку и снова оцените каждое объяснение. Вы можете изменить оценки или оставить их прежними."));
      window.scrollTo(0, 0);
      requestAnimationFrame(() => {
        section.querySelectorAll("input").forEach((input) => { input.disabled = false; });
        next.disabled = false;
        busy = false;
      });
    });
    const updateHeading = () => {
      heading.textContent = `Часть ${state.stage} из 3`;
      next.textContent = state.stage !== 3 ? "Следующая подсказка" : trial.scenario.is_practice ?
        "Завершить тренировку" : trial.context.main_sequence === trial.context.main_total ?
          "Завершить задание" : "Следующая история";
    };
    updateHeading();
    const footer = element("div", { class: "trial-footer" });
    footer.append(next);
    section.append(eyebrow, heading, story, mobileLegend, explanations, hint, footer, error);
    display.replaceChildren(section);
    window.scrollTo(0, 0);
  }
}
