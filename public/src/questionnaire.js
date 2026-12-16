import { element, button } from "./ui.js";

export const QUESTIONNAIRE_VERSION = "vstavki-v3";
const questions = [
  { id: "sex", label: "Ваш пол", options: ["Мужской", "Женский"] },
  { id: "age", label: "Сколько вам полных лет?" },
  { id: "education", label: "Ваш уровень образования",
    options: ["Среднее", "Незаконченное высшее", "Высшее", "Учёная степень"] },
  { id: "psychology_education", label: "Есть ли у вас образование в области психологии или получаете ли вы его сейчас?",
    multiple: true, help: "Можно выбрать несколько вариантов. Вариант «Нет» выбирается отдельно.",
    options: ["Нет", "Да, высшее психологическое образование (законченное)", "Да, получаю высшее психологическое образование — студент(ка) психологического направления", "Да, неполное высшее психологическое образование (учёба не завершена)", "Да, повышение квалификации или профессиональная переподготовка по психологии"] },
  { id: "mental_health_contact", label: "Был ли у вас контакт с людьми с психическими расстройствами?",
    help: "Здесь имеются в виду люди, у которых было или есть состояние, по поводу которого они могли обращаться к психиатру, психотерапевту или получать лечение. Выберите один вариант.",
    options: ["Только в рамках работы, учебы или волонтерства", "Только личный контакт: родственники, друзья, знакомые", "И в рамках работы/учёбы/волонтерства, и личный контакт", "Контакта не было"] },
  { id: "mental_health_experience", label: "Был ли у вас когда-либо собственный опыт психического расстройства или обращения за помощью по этому поводу?",
    options: ["Да", "Нет", "Не хочу отвечать"] },
];

export function validateQuestionnaire(answers) {
  for (const { id, options, multiple } of questions) {
    const value = answers?.[id];
    const valid = multiple ? Array.isArray(value) && value.length > 0 &&
      new Set(value).size === value.length && value.every(item => options.includes(item)) &&
      !(value.includes("Нет") && value.length > 1)
      : options ? options.includes(value) : Number.isSafeInteger(value) && value >= 18;
    if (!valid) throw new Error("Проверьте ответ на вопрос анкеты.");
  }
}

function questionField({ id, label, help, options, multiple }, index) {
  const field = element("fieldset", { class: "question" });
  const title = element("legend", {}, `${index + 1}. ${label}`);
  field.append(title);
  if (help) {
    const description = element("p", { id: `${id}-help` });
    description.append(element("em", {}, help));
    field.append(description);
    field.setAttribute("aria-describedby", `${id}-help`);
  }
  if (!options) {
    const input = element("input", { id, name: id, type: "text", inputmode: "numeric",
      pattern: "[0-9]{1,3}", required: "", "aria-label": label, class: "age-input" });
    input.addEventListener("input", () => {
      input.setCustomValidity(/^[0-9]{1,3}$/.test(input.value) && Number(input.value) >= 18
        ? "" : "Укажите возраст в полных годах. Участие доступно с 18 лет.");
    });
    field.append(input);
  } else {
    const choices = element("div", { class: "answer-options" });
    for (const option of options) {
      const choice = element("label");
      choice.append(element("input", { type: multiple ? "checkbox" : "radio", name: id, value: option,
        ...(multiple ? {} : { required: "" }) }),
        element("span", {}, option));
      choices.append(choice);
    }
    if (multiple) {
      const inputs = [...choices.querySelectorAll("input")];
      const update = () => inputs[0].setCustomValidity(inputs.some(input => input.checked)
        ? "" : "Выберите хотя бы один вариант ответа.");
      choices.addEventListener("change", event => {
        const selected = event.target;
        if (selected.checked) {
          for (const input of inputs) {
            if (input !== selected && (selected.value === "Нет" || input.value === "Нет")) input.checked = false;
          }
        }
        update();
      });
      update();
    }
    field.append(choices);
  }
  return field;
}

export function showQuestionnaire(root, onContinue, onBack) {
  const page = element("section", { class: "page questionnaire" });
  const heading = element("h1", { tabindex: "-1" }, "Перед началом заданий");
  const form = element("form", { autocomplete: "off" });
  page.append(heading, form);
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
    const data = new FormData(form);
    const answers = Object.fromEntries(data);
    for (const { id, multiple } of questions) if (multiple) answers[id] = data.getAll(id);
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
