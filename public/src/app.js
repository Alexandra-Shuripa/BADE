import { assignmentFor } from "./assignment.js";
import { VIGNETTE_VERSION, validateVignette } from "./vignette.js";
import { showVignette, debriefing } from "./vignette-ui.js";
import { APP_VERSION, PROTOCOL_VERSION, TASK_VARIANT, createSessionPlan, validateCompleteSession,
  appendRows, validateScenario } from "./model.js";
import { saveSession, loadSessions, downloadSession } from "./storage.js";
import { element, button, viewport } from "./ui.js";
import BadePlugin from "./bade-plugin.js";
import PagePlugin from "./page-plugin.js";
import { EXPERIMENT_ID, newUploadState, startStaging, stageRecords, uploadSession, uploadFinished, uploadFeedback, feedbackUploaded } from "./remote.js";
import { getParticipantId, readParticipantId, newParticipantId, randomId, attemptMetadata } from "./identity.js";

const root = document.getElementById("experiment");
let stimuli;
let activeSession = null;
let remoteStream;
let uploading = false;

function downloads(session) {
  const actions = element("div", { class: "actions" });
  actions.append(button("Скачать JSON", () => downloadSession(session, "json"), true),
    button("Скачать CSV", () => downloadSession(session, "csv"), true));
  return actions;
}

function save(candidate) {
  saveSession(candidate);
  activeSession = candidate;
}

function showHome() {
  activeSession = null;
  const page = element("section", { class: "page" });
  page.append(element("p", { class: "eyebrow" }, "Знакомство с заданием"),
    element("h1", {}, "Как меняется объяснение истории"),
    element("p", { class: "prose" }, "Вы прочитаете короткие истории и оцените возможные объяснения происходящего. С каждой новой подсказкой информации станет больше — и вы сможете пересмотреть свои оценки."));
  const notice = element("div", { class: "notice" });
  notice.append(element("p", {}, "Сначала вы пройдёте тренировку и 30 коротких историй. Затем прочитаете ещё одну историю в двух частях и ответите на вопросы своими словами или по шкале от 1 до 7."),
    element("p", {}, "Пожалуйста, пройдите задание один раз. В браузере сохраняется случайный код, чтобы связывать повторные попытки. Имена и контакты не запрашиваются."),
    element("p", {}, "Ответы сохраняются в этом браузере и отправляются исследователю по ходу задания. После последнего вопроса будут отправлены все ответы. Затем можно оставить необязательные замечания — они отправляются отдельно. Вы также сможете скачать свою копию. При прерывании прохождения уже отправленные ответы сохранятся у исследователя."));
  const error = element("div", { class: "error", role: "alert" });
  const start = button("Начать прохождение", async () => {
    start.disabled = true;
    const changeParticipant = page.querySelector(".change-participant");
    if (changeParticipant) changeParticipant.disabled = true;
    try { await startExperiment(); }
    catch (e) {
      console.error(e);
      if (activeSession) showFailure(e);
      else {
        error.textContent = "Не удалось начать прохождение. Проверьте подключение и доступ браузера к локальному хранилищу. Если ошибка повторится, сообщите исследователю.";
        if (changeParticipant) changeParticipant.disabled = false;
        start.disabled = false;
      }
    }
  });
  page.append(notice, start, error);
  try {
    const saved = loadSessions();
    const participantId = readParticipantId();
    const completedHere = saved.sessions.some(s => s.status === "completed" &&
      (participantId ? s.participant_id === participantId : true));
    if (completedHere) {
      const warning = element("div", { class: "notice", role: "status" });
      warning.append(element("p", {}, "В этом браузере уже есть завершённое прохождение. Если вы уже участвовали, повторять задание не нужно. Если повтор попросил исследователь, можно начать новую попытку."));
      page.insertBefore(warning, start);
      start.textContent = "Начать повторное прохождение";
    }
    if (participantId || saved.sessions.length) {
      const change = button("Другой участник на этом устройстве", () => {
        try { newParticipantId(); showHome(); }
        catch { error.textContent = "Не удалось сохранить новый код. Проверьте доступ к локальному хранилищу браузера."; }
      }, true);
      change.classList.add("change-participant");
      page.append(change);
    }
    if (saved.sessions.length) {
      const history = element("section", { class: "history-list", "aria-label": "Сохранённые прохождения" });
      history.append(element("h2", {}, "Сохранённые прохождения"));
      for (let session of saved.sessions) {
        if (session.status === "in_progress") {
          session = { ...session, status: "interrupted", interruption_detected_at: new Date().toISOString() };
          try { saveSession(session); } catch { /* The existing snapshot remains downloadable. */ }
        }
        const item = element("div", { class: "history-item" });
        item.append(element("p", {}, `${new Date(session.started_at).toLocaleString("ru-RU")} · ${session.mode === "prototype" ? "Короткая проверка" : "Полное прохождение"} · ${session.status === "completed" ? "Завершено" : "Прервано"} · ${session.rows.length} оценок`),
          element("p", { class: "muted" }, `Номер: ${session.session_id}`), downloads(session));
        if (session.remote_upload?.experiment_id === EXPERIMENT_ID && session.status === "completed") {
          const mainPending = !uploadFinished(session.remote_upload);
          const feedbackPending = !["submitted", "skipped"].includes(session.feedback_status);
          if (mainPending || feedbackPending || !feedbackUploaded(session.remote_upload) && session.remote_upload.files.feedback) {
            item.append(button(mainPending ? "Проверить отправку ответов" : feedbackPending ? "Оставить замечания" : "Проверить отправку замечаний", () => {
              activeSession = session;
              remoteStream = undefined;
              if (mainPending) showUpload();
              else if (feedbackPending) showFeedback();
              else showUpload(true);
            }, true));
          }
        }
        history.append(item);
      }
      page.append(history);
    }
    if (saved.unreadable) page.append(element("p", { class: "error" }, "Некоторые прежние записи не удалось прочитать. Они сохранены в браузере без изменений."));
  } catch {
    error.textContent = "Браузер ограничил доступ к локальному хранилищу. Разрешите сохранение данных для этого сайта перед началом.";
  }
  root.replaceChildren(page);
  window.scrollTo(0, 0);
}

function showFailure(error) {
  const page = element("section", { class: "page" });
  page.append(element("h1", {}, "Прохождение остановлено"),
    element("p", {}, "Возникла ошибка. Скачайте сохранённые ответы перед новым прохождением."));
  if (activeSession) {
    activeSession = { ...activeSession, status: "interrupted", error: String(error.message), updated_at: new Date().toISOString() };
    try { saveSession(activeSession); } catch { /* Export the in-memory copy. */ }
    page.append(downloads(activeSession));
  }
  page.append(button("На начальную страницу", showHome));
  root.replaceChildren(page);
}

function withVignetteRecord(record, phase) {
  const { vignette } = activeSession;
  return { ...activeSession, phase, updated_at: record.recorded_at,
    vignette: { ...vignette, answers: { ...vignette.answers, ...record.answers },
      completed_pages: { ...vignette.completed_pages, [record.page]: record.recorded_at } } };
}

function startVignette() {
  activeSession.phase = "part_a";
  showVignette(root, activeSession.vignette.group, (record, next) => {
    save(withVignetteRecord(record, next));
    stageRecords(remoteStream, [{ record_type: "vignette", session_id: activeSession.session_id,
      group: activeSession.vignette.group, ...record }]);
  }, record => downloadSession(withVignetteRecord(record, activeSession.phase), "json"), finishExperiment);
}

function finishExperiment() {
  try {
    validateCompleteSession(activeSession, stimuli);
    validateVignette(activeSession.vignette);
  }
  catch (error) { showFailure(error); return; }
  const candidate = { ...activeSession, status: "completed", completed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(), phase: "finished", local_save_status: "saved" };
  const page = element("section", { class: "page prose" });
  try {
    save(candidate);
    showUpload();
    return;
  } catch {
    page.append(element("h1", {}, "Сохраните ответы"),
      element("p", { class: "error", role: "alert" }, "Истории пройдены, но браузер не смог сохранить отметку о завершении. Скачайте имеющиеся ответы или повторите сохранение."),
      downloads({ ...candidate, local_save_status: "failed" }), button("Повторить сохранение", finishExperiment));
  }
  root.replaceChildren(page);
  window.scrollTo(0, 0);
}

function showFeedback() {
  if (!uploadFinished(activeSession.remote_upload)) { showUpload(); return; }
  const page = element("section", { class: "page prose" });
  const input = element("textarea", { id: "feedback-text", rows: "6", "aria-describedby": "feedback-help" });
  input.value = activeSession.feedback_text ?? "";
  const error = element("div", { class: "error", role: "alert" });
  input.addEventListener("input", () => {
    const candidate = { ...activeSession, feedback_text: input.value, feedback_status: "draft",
      updated_at: new Date().toISOString() };
    // Keep an in-memory copy too, so the final retry/export includes this draft.
    activeSession = candidate;
    try { save(candidate); error.replaceChildren(); }
    catch { error.textContent = "Пока не удалось сохранить замечания. Не закрывайте страницу и попробуйте продолжить ещё раз."; }
  });
  const next = button("Завершить", () => {
    const candidate = { ...activeSession, feedback_text: input.value,
      feedback_status: input.value.trim() ? "submitted" : "skipped",
      feedback_recorded_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    try { save(candidate); }
    catch {
      error.replaceChildren(element("p", {}, "Не удалось сохранить замечания в браузере. Попробуйте ещё раз или скачайте ответы вместе с замечаниями."),
        downloads({ ...candidate, local_save_status: "failed" }));
      return;
    }
    showUpload(true);
  });
  page.append(element("h1", {}, "Ваши замечания"),
    ...(activeSession.vignette ? [debriefing()] : []),
    element("p", {}, ["json", "csv"].some(format => activeSession.remote_upload.files[format].status === "queued") ?
      "Все истории пройдены. Основные ответы приняты сервисом сохранения; их доставка исследователю ожидает завершения. Замечания можно оставить ниже." :
      "Все истории пройдены. Основные ответы уже отправлены исследователю. Замечания можно оставить ниже."),
    element("label", { for: "feedback-text", class: "feedback-label" }, "Что вас смутило или было непонятно во время задания?"),
    element("p", { id: "feedback-help", class: "muted" }, "Можно написать о формулировках, инструкциях или работе шкал. Это необязательно — поле можно оставить пустым."),
    input, next, error);
  root.replaceChildren(page);
  window.scrollTo(0, 0);
}

function showUpload(feedback = false) {
  const page = element("section", { class: "page prose" });
  const status = element("div", { class: "notice", role: "status", "aria-live": "polite" });
  const retry = button("Повторить отправку", send, true);
  const home = button("На начальную страницу", showHome);
  let receiptSaveFailed = false;
  async function send() {
    if (uploading) return;
    uploading = true;
    retry.hidden = true;
    home.disabled = true;
    status.textContent = feedback ? "Отправляем замечания. Основные ответы уже приняты сервисом сохранения." :
      "Отправляем основные ответы исследователю. Пожалуйста, не закрывайте страницу.";
    try {
      const state = await (feedback ? uploadFeedback : uploadSession)(activeSession, { stream: remoteStream, onReceipt: receipt => {
        activeSession = { ...activeSession, remote_upload: receipt };
        try { saveSession(activeSession); } catch { receiptSaveFailed = true; }
      } });
      const files = feedback ? [state.files.feedback] : [state.files.json, state.files.csv];
      if (feedback ? feedbackUploaded(state) : uploadFinished(state)) {
        if (!feedback) { showFeedback(); return; }
        status.textContent = Object.values(state.files).some(file => file.status === "queued") ?
          "Ответы и замечания приняты сервисом сохранения. Доставка части файлов исследователю ожидает завершения; повторная отправка не нужна." :
          "Основные ответы и замечания успешно отправлены исследователю.";
      } else if (files.some(file => file.status === "unconfirmed")) {
        status.textContent = "Файл с этим номером уже есть в хранилище, но подтвердить его содержимое не удалось. Скачайте свою копию ответов и сообщите исследователю номер прохождения.";
      } else {
        status.textContent = feedback ?
          "Не удалось отправить замечания. Основные ответы уже приняты сервисом сохранения. Можно повторить отправку замечаний или скачать свою копию." :
          "Не удалось отправить все основные ответы. Они остались в этом браузере. Проверьте подключение и повторите отправку или скачайте JSON и CSV.";
        retry.hidden = false;
      }
      if (receiptSaveFailed) status.append(element("p", {}, "Не удалось сохранить подтверждение отправки в браузере. Скачайте свою копию ответов перед закрытием страницы."));
    } catch {
      status.textContent = "Отправка недоступна. Скачайте JSON и CSV и передайте их исследователю.";
    } finally { uploading = false; home.disabled = false; }
  }
  page.append(element("h1", {}, feedback ? "Задание завершено" : "Сохранение ответов"),
    element("p", {}, "Спасибо за участие!"),
    ...(activeSession.vignette && !feedback ? [debriefing()] : []),
    status, retry,
    element("p", {}, "Ответы и замечания также сохранены в этом браузере. Можно скачать JSON и CSV для себя."),
    // Build downloads at click time, including the latest transport receipts.
    button("Скачать JSON", () => downloadSession(activeSession, "json"), true),
    button("Скачать CSV", () => downloadSession(activeSession, "csv"), true), home);
  root.replaceChildren(page);
  window.scrollTo(0, 0);
  void send();
}

async function startExperiment() {
  const participant = attemptMetadata(getParticipantId(), loadSessions().sessions);
  const assignment = await assignmentFor(participant.participant_id);
  const sessionId = randomId();
  const plan = createSessionPlan(stimuli);
  const { scenarios, interpretation_orders: orders } = plan;
  const now = new Date().toISOString();
  save({ schema_version: "1.1", session_id: sessionId, ...participant, status: "in_progress", phase: "instructions",
    vignette: { version: VIGNETTE_VERSION, ...assignment, answers: {}, completed_pages: {} },
    task_variant: TASK_VARIANT, expected_main_ratings: 360, expected_practice_ratings: 12,
    mode: "pilot", research_data: false, started_at: now, updated_at: now,
    app_version: APP_VERSION, protocol_version: PROTOCOL_VERSION, stimuli_version: stimuli.version,
    stimuli_source_sha256: stimuli.source_sha256, scenario_order: plan.scenario_order,
    interpretation_orders: orders, user_agent: navigator.userAgent, language: navigator.language,
    initial_environment: viewport(), feedback_status: "pending", feedback_text: "", rows: [], events: [] });
  save({ ...activeSession, remote_upload: newUploadState(sessionId) });
  remoteStream = startStaging(activeSession);
  root.replaceChildren();
  const jsPsych = globalThis.initJsPsych({ display_element: root, auto_update_progress_bar: false,
    on_finish: startVignette });
  const scenarioTrial = (scenario, index) => ({
    type: BadePlugin, scenario, order: orders[scenario.id],
    context: { session_id: sessionId, participant_id: participant.participant_id, app_version: APP_VERSION, protocol_version: PROTOCOL_VERSION,
      stimuli_version: stimuli.version, scenario_sequence: index + 1, main_sequence: index, main_total: 30 },
    save_stage: (rows) => {
      save(appendRows(activeSession, rows));
      stageRecords(remoteStream, rows);
    },
    emergency_download: (rows) => downloadSession(appendRows(activeSession, rows), "json"),
    on_start: () => { activeSession.phase = scenario.id; },
  });
  await jsPsych.run([
    { type: PagePlugin, title: "Оцените каждое объяснение", button_label: "Перейти к тренировке", text: [
      "Каждая история состоит из трёх подсказок. Сначала вы увидите одну, затем к ней добавится вторая и после неё — третья. Предыдущие подсказки останутся на экране.",
      "Под историей будут четыре возможных объяснения. Оцените каждое по шкале от 0 — «неправдоподобно» до 10 — «очень правдоподобно». Выбирайте оценку ползунком; число рядом показывает её значение.",
      "Оценивайте объяснения независимо друг от друга. Правдоподобными могут оказаться несколько сразу или ни одного. Оценки могут совпадать, а их сумма может быть любой.",
      "После каждой новой подсказки снова оцените все четыре объяснения. Вы можете изменить оценки или оставить их прежними. Когда закончите, нажмите кнопку под шкалами.",
      "Сначала попробуйте это на тренировочной истории.",
    ] },
    scenarioTrial(scenarios[0], 0),
    { type: PagePlugin, title: "Тренировка завершена", button_label: "Начать основную часть",
      on_start: () => { activeSession.phase = "practice_finished"; }, text: [
        "Далее будут 30 основных историй. Оценивайте каждое объяснение после каждой подсказки так же, как в тренировке.",
        "Начальные оценки новой истории снова будут равны 5. Вы можете пользоваться всей шкалой от 0 до 10.",
      ] },
    ...scenarios.slice(1).map((scenario, index) => scenarioTrial(scenario, index + 1)),
  ]);
}

document.addEventListener("visibilitychange", () => {
  if (activeSession?.status !== "in_progress") return;
  activeSession.events.push({ type: "visibility", value: document.visibilityState, at: new Date().toISOString(), phase: activeSession.phase });
  try { saveSession(activeSession); } catch { /* Stage submission still requires a successful save. */ }
});
window.addEventListener("pagehide", () => {
  if (activeSession?.status !== "in_progress") return;
  activeSession = { ...activeSession, status: "interrupted", interrupted_at: new Date().toISOString() };
  try { saveSession(activeSession); } catch { /* Previously committed stages remain stored. */ }
});
window.addEventListener("pageshow", (event) => { if (event.persisted) window.location.reload(); });

try {
  const response = await fetch(new URL("../stimuli/ru.json", import.meta.url));
  if (!response.ok) throw new Error("Не удалось загрузить стимулы.");
  stimuli = await response.json();
  [stimuli.practice, ...stimuli.scenarios].forEach(validateScenario);
  if (stimuli.scenarios.length !== 30) throw new Error("Неполный набор стимулов.");
  showHome();
} catch (error) {
  root.replaceChildren(element("section", { class: "page error", role: "alert" },
    "Не удалось загрузить задание. Откройте его через локальный HTTP-сервер и обновите страницу."));
  console.error(error);
}
