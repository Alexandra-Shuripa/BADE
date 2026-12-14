import { element, button } from "./ui.js";

const yesNo = ["Да", "Нет"];
const questions = [
  { id: "sex", label: "Ваш пол", options: ["Мужской", "Женский"] },
  { id: "age", label: "Сколько вам полных лет?" },
  { id: "education", label: "Ваш уровень образования",
    options: ["Среднее", "Незаконченное высшее", "Высшее", "Учёная степень"] },
  { id: "psychology_education", label: "Есть ли у вас психологическое образование?", options: yesNo },
  { id: "mental_health_contact", label: "Есть ли у вас контакт с людьми с диагностированными психическими расстройствами?",
    options: ["Личный контакт", "Профессиональный контакт", "Оба варианта", "Нет контакта"] },
  { id: "diagnosed_mental_disorder", label: "Есть ли у вас диагностированные психические расстройства?", options: yesNo },
];

export function validateQuestionnaire(answers) {
  for (const { id, options } of questions) {
    const value = answers?.[id];
    const valid = options ? options.includes(value) : Number.isSafeInteger(value) && value > 0;
    if (!valid) throw new Error("Проверьте ответ на вопрос анкеты.");
  }
}

function questionField({ id, label, options }, index) {
  const field = element("fieldset", { class: "question" });
  const title = element("legend", {}, `${index + 1}. ${label}`);
  field.append(title);
  if (!options) {
    const input = element("input", { id, name: id, type: "text", inputmode: "numeric",
      pattern: "[0-9]{1,3}", required: "", "aria-label": label, class: "age-input" });
    input.addEventListener("input", () => {
      input.setCustomValidity(/^[0-9]{1,3}$/.test(input.value) && Number(input.value) > 0
        ? "" : "Укажите возраст в полных годах целым положительным числом.");
    });
    field.append(input);
  } else {
    const choices = element("div", { class: "answer-options" });
    for (const option of options) {
      const choice = element("label");
      choice.append(element("input", { type: "radio", name: id, value: option, required: "" }),
        element("span", {}, option));
      choices.append(choice);
    }
    field.append(choices);
  }
  return field;
}

export function showQuestionnaire(root, onContinue, onBack) {
  const page = element("section", { class: "page questionnaire" });
  const heading = element("h1", { tabindex: "-1" }, "Перед началом заданий");
  const form = element("form", { autocomplete: "off" });
  page.append(heading,
    element("p", {}, "Ответьте на все шесть вопросов. В каждом вопросе с вариантами выберите один ответ."),
    element("p", { class: "notice" }, "Когда вы перейдёте к инструкции, ответы анкеты сохранятся в этом браузере и будут отправлены исследователю вместе с кодом участника. Указывать конкретный диагноз не нужно."),
    form);
  form.append(...questions.map(questionField));
  const actions = element("div", { class: "actions" });
  const back = button("Назад", onBack, true);
  const next = element("button", { type: "submit" }, "Перейти к инструкции");
  const error = element("div", { class: "error", role: "alert" });
  actions.append(back, next);
  form.append(actions, error);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (next.disabled) return;
    const answers = Object.fromEntries(new FormData(form));
    answers.age = Number(answers.age);
    validateQuestionnaire(answers);
    const fields = form.querySelectorAll("fieldset, button");
    fields.forEach(field => { field.disabled = true; });
    error.replaceChildren();
    try {
      await onContinue(answers);
    } catch {
      fields.forEach(field => { field.disabled = false; });
      error.textContent = "Не удалось начать задание. Проверьте подключение и доступ браузера к локальному хранилищу. Затем повторите попытку.";
    }
  });
  root.replaceChildren(page);
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
