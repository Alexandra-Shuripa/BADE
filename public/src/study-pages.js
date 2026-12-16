import { element } from "./ui.js";

export const STUDY_TEXT_VERSION = "vstavki-2026-12-16-v3";
export const VIGNETTE_READING_NOTICE = "Пожалуйста, прочитайте её внимательно: после перехода к вопросам текст будет скрыт, и вернуться к нему будет нельзя.";
// Participant-facing text from materials/vstavki.docx.
export const studyText = {
  "introduction": [
    "Мы приглашаем вас принять участие в исследовании, посвященном тому, как новая информация влияет на первое впечатление",
    "Сначала вы заполните анкету, затем пройдёте тренировку и задания с короткими текстами. В заключение прочитаете историю из двух частей и ответите на вопросы.",
    "Прохождение исследования занимает около 25–30 минут. Пожалуйста, проходите исследование в спокойной обстановке и не отвлекайтесь.",
    "Участие в исследовании добровольное. Ответы и время выполнения записываются автоматически и анализируются только в обобщённом виде.",
    "Задания не предполагают физической нагрузки и не содержат опасных материалов. После завершения вы увидите пояснение цели исследования."
  ],
  "consent": [
    "Я прочитал(а) информацию выше и принимаю условия участия",
    "Я добровольно согласен(на) участвовать в исследовании",
    "Я подтверждаю, что мне 18 лет или больше"
  ],
  "transition": [
    "Первый блок исследования завершен. В следующем блоке вас ждут короткие тексты и вопросы о ваших суждениях. Правильных и неправильных ответов нет."
  ],
  "vignette_instructions": [
    "Сейчас вы прочитаете историю о пациенте больницы. История состоит из двух частей.",
    `Сначала вы увидите первую часть. ${VIGNETTE_READING_NOTICE} Затем вы ответите на несколько вопросов о вашем впечатлении. После этого появится продолжение истории, и вы снова ответите на вопросы. Правильных и неправильных ответов нет: нам важно именно ваше впечатление.`
  ],
  "debriefing": [
    "Исследование было посвящено тому, как люди составляют первое впечатление и меняют его при появлении новой информации. В первой части использовались задачи на оценку утверждений и работу с текстами, во второй — история о пациенте больницы. Нас интересовало, как впечатление о человеке и его ситуации меняется после продолжения истории и какую роль может играть информация о диагнозе или состоянии.",
    "Мы не раскрывали цель сразу, чтобы не направлять ваше внимание на тему психического здоровья. Правильных и неправильных ответов не было; ответы анализируются только в обобщённом виде. Если по ходу исследования у вас появились вопросы, их можно задать по адресу: shuripasasha@gmail.com",
    "Спасибо, что дошли до конца."
  ]
};

export function validateConsent(consent) {
  if (consent?.version !== STUDY_TEXT_VERSION ||
      !["information_read", "voluntary_participation", "adult"].every(key => consent[key] === true) ||
      !Number.isFinite(Date.parse(consent.accepted_at))) {
    throw new Error("Для участия необходимо подтвердить все пункты согласия.");
  }
}

export function consentFields() {
  const field = element("fieldset", { class: "question" });
  field.append(element("legend", {}, "Согласие"));
  const choices = element("div", { class: "answer-options consent-options" });
  for (const [index, name] of ["information_read", "voluntary_participation", "adult"].entries()) {
    const label = element("label");
    label.append(element("input", { type: "checkbox", name, required: "" }),
      element("span", {}, studyText.consent[index]));
    choices.append(label);
  }
  field.append(choices);
  return field;
}

export function debriefing() {
  const section = element("section", { class: "notice study-debriefing" });
  section.append(element("h2", {}, "Спасибо за участие!"));
  for (const text of studyText.debriefing) section.append(element("p", {}, text));
  return section;
}
