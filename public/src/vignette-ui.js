import { element, button, ratingControl } from "./ui.js";
import { vignettePages, validAnswer } from "./vignette.js";

const SCALE = { min: 1, max: 7, step: 1, initial: 4 };

function questionField({ id, text, scale }) {
  const field = element("fieldset", { class: "question" });
  field.append(element("legend", {}, text));
  if (!scale) {
    field.append(element("textarea", { name: id, rows: 3, required: "", "aria-label": text }));
    return field;
  }
  const { control, input } = ratingControl(id, SCALE, [scale[0], "", scale[1]], true);
  input.setAttribute("aria-label", text);
  field.append(control);
  return field;
}

export function showVignette(root, group, onSave, onDownload, onFinish) {
  const pages = vignettePages(group);
  function display(index) {
    const { id, title, paragraphs = [], questions = [] } = pages[index];
    const page = element("section", { class: "page vignette", "data-step": id });
    const heading = element("h1", { tabindex: "-1" }, title);
    page.append(element("p", { class: "eyebrow" }, `Вторая часть · Шаг ${index + 1} из ${pages.length}`), heading);
    for (const paragraph of paragraphs) page.append(element("p", {}, paragraph));
    if (id === "T1") {
      page.append(element("p", { class: "notice" },
        "Выберите оценку от 1 до 7 на каждой шкале. Чтобы выбрать 4, нажмите на ползунок в центре или выделите его и нажмите пробел."));
    }
    const form = element("form", { autocomplete: "off" });
    for (const q of questions) form.append(questionField(q));
    const error = element("div", { class: "error", role: "alert" });
    const last = index === pages.length - 1;
    const next = button(last ? "Завершить задание" : "Продолжить", () => {
      if (!form.reportValidity()) return;
      const data = new FormData(form);
      const answers = {};
      for (const q of questions) {
        const value = q.scale ? Number(data.get(q.id)) : data.get(q.id).trim();
        if (!validAnswer(q, value)) {
          error.textContent = "Пожалуйста, ответьте на каждый вопрос.";
          form.querySelector(`[name="${q.id}"]`).focus();
          return;
        }
        answers[q.id] = value;
      }
      next.disabled = true;
      const recordedAt = new Date().toISOString();
      const record = { page: id, answers, recorded_at: recordedAt };
      try {
        onSave(record, pages[index + 1]?.id ?? "finished");
      } catch {
        error.replaceChildren(element("p", {}, "Браузер не смог сохранить ответы. Повторите попытку или скачайте копию."),
          button("Скачать JSON", () => onDownload(record), true));
        next.disabled = false;
        return;
      }
      if (last) onFinish();
      else display(index + 1);
    });
    const footer = element("div", { class: "trial-footer" });
    footer.append(next);
    form.append(footer, error);
    page.append(form);
    root.replaceChildren(page);
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  display(0);
}

export function debriefing() {
  const section = element("section", { class: "notice" });
  section.append(element("h2", {}, "Цель исследования"),
    element("p", {}, "Мы изучаем, как люди пересматривают первое впечатление, когда узнают новые подробности. В первой части вы оценивали разные объяснения коротких историй. Во второй мы изучаем, как упоминание психиатрического диагноза и его последующее опровержение влияют на отношение к человеку."),
    element("p", {}, "Дмитрий — вымышленный персонаж. Участники случайным образом получали разные версии его истории. Мы не раскрывали различия заранее, чтобы они не повлияли на ваши ответы."));
  return section;
}
