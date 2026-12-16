export const APP_VERSION = "0.10.5";
export const PROTOCOL_VERSION = "java-2021-pilot-0.10";
export const TASK_VARIANT = "bade-30";
export const SCALE = Object.freeze({ min: 0, max: 10, step: 0.5, initial: 5 });

export function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function validateScenario(scenario) {
  if (!scenario?.id || scenario.statements?.length !== 3 || scenario.interpretations?.length !== 4) {
    throw new Error("У сценария должны быть три подсказки и четыре объяснения.");
  }
  const ids = scenario.interpretations.map((i) => i.id);
  if (new Set(ids).size !== 4 || scenario.statements.some((s) => !s.trim()) ||
      scenario.interpretations.some((i) => !i.text?.trim())) throw new Error("Некорректные стимулы.");
}

export function createSessionPlan(dataset, random = Math.random) {
  if (dataset.scenarios?.length !== 30 || !dataset.practice?.is_practice) throw new Error("Неполный набор сценариев.");
  const expected = Array.from({ length: 30 }, (_, i) => `bade_${String(i + 1).padStart(2, "0")}`).sort();
  if (JSON.stringify(dataset.scenarios.map((s) => s.id).sort()) !== JSON.stringify(expected)) {
    throw new Error("Номера основных сценариев должны быть уникальными: 1–30.");
  }
  const main = shuffle(dataset.scenarios, random);
  const scenarios = [dataset.practice, ...main];
  scenarios.forEach(validateScenario);
  return { scenarios, scenario_order: scenarios.map((s) => s.id),
    interpretation_orders: Object.fromEntries(scenarios.map((s) => [s.id, shuffle(s.interpretations.map((i) => i.id), random)])) };
}

export function validateCompleteSession(session, dataset) {
  const scenarios = [dataset.practice, ...dataset.scenarios];
  const plan = session.scenario_order;
  const expectedIds = new Set(scenarios.map((s) => s.id));
  if (session.task_variant !== TASK_VARIANT || session.rows.length !== 372 ||
      !Array.isArray(plan) || plan.length !== 31 || new Set(plan).size !== 31 ||
      plan[0] !== dataset.practice.id || plan.some((id) => !expectedIds.has(id))) {
    throw new Error("Полное прохождение должно содержать тренировку и все 30 основных историй.");
  }
  const expectedKeys = new Set();
  for (const [sequence, id] of plan.entries()) {
    const scenario = scenarios.find((s) => s.id === id);
    const order = session.interpretation_orders[id];
    createTrialState(scenario, order);
    for (let stage = 1; stage <= 3; stage++) for (const [position, interpretationId] of order.entries()) {
      const key = `${session.session_id}:${id}:${stage}:${interpretationId}`;
      expectedKeys.add(key);
      const row = session.rows.find((r) => r.row_id === key);
      const interpretation = scenario.interpretations.find((i) => i.id === interpretationId);
      if (!row || row.session_id !== session.session_id ||
          (session.participant_id && row.participant_id !== session.participant_id) || row.scenario_id !== id || row.stage !== stage ||
          row.interpretation_id !== interpretationId || row.display_position !== position + 1 ||
          row.source_position !== interpretation.source_position || row.interpretation_role !== interpretation.role ||
          row.is_practice !== scenario.is_practice || row.include_in_scoring !== scenario.include_in_scoring ||
          row.trial_type !== scenario.condition || row.scenario_sequence !== sequence + 1 ||
          row.main_sequence !== sequence || !Number.isFinite(row.rating) || row.rating < 0 || row.rating > 10 ||
          !Number.isInteger(row.rating * 2) || row.source_trial !== scenario.source_number ||
          row.interpretation_text !== interpretation.text || row.protocol_version !== session.protocol_version ||
          row.stimuli_version !== session.stimuli_version) {
        throw new Error(`Неполные или несогласованные ответы: ${id}, этап ${stage}.`);
      }
    }
  }
  if (new Set(session.rows.map((r) => r.row_id)).size !== 372 || session.rows.some((r) => !expectedKeys.has(r.row_id))) {
    throw new Error("В ответах есть повторы или неизвестные записи.");
  }
  return { main: 360, practice: 12, total: 372 };
}

export function createTrialState(scenario, order, now = 0) {
  validateScenario(scenario);
  const ids = scenario.interpretations.map((i) => i.id);
  if (!Array.isArray(order) || order.length !== 4 || new Set(order).size !== 4 || order.some((id) => !ids.includes(id))) {
    throw new Error("Некорректный порядок объяснений.");
  }
  const values = Object.fromEntries(order.map((id) => [id, SCALE.initial]));
  return { scenario_id: scenario.id, order: [...order], stage: 1, finished: false,
    values, initial_values: { ...values }, interacted: {}, changed: {}, started_ms: now };
}

export function setRating(state, id, value, interacted = true) {
  if (state.finished || !Object.hasOwn(state.values, id) || !Number.isFinite(value) ||
      value < SCALE.min || value > SCALE.max || !Number.isInteger(value / SCALE.step)) {
    throw new Error("Оценка не соответствует шкале.");
  }
  if (interacted) state.interacted[id] = true;
  if (state.values[id] !== value) state.changed[id] = true;
  state.values[id] = value;
}

export function stageRows(state, scenario, context, now, startedAt, environment) {
  if (state.finished) throw new Error("Сценарий уже завершён.");
  return state.order.map((id, index) => {
    const interpretation = scenario.interpretations.find((i) => i.id === id);
    return {
      ...context,
      row_id: `${context.session_id}:${scenario.id}:${state.stage}:${id}`,
      scenario_id: scenario.id, source_trial: scenario.source_number,
      trial_type: scenario.condition, is_practice: scenario.is_practice,
      include_in_scoring: scenario.include_in_scoring,
      key_status: scenario.key_status,
      stage: state.stage, interpretation_id: id, source_position: interpretation.source_position,
      interpretation_role: interpretation.role, display_position: index + 1,
      interpretation_text: interpretation.text,
      statement_1: scenario.statements[0],
      statement_2: state.stage >= 2 ? scenario.statements[1] : "",
      statement_3: state.stage >= 3 ? scenario.statements[2] : "",
      rating: state.values[id], rating_initial: state.initial_values[id],
      interacted: Boolean(state.interacted[id]), changed: Boolean(state.changed[id]),
      differs_from_initial: state.values[id] !== state.initial_values[id],
      stage_started_at: startedAt, recorded_at: new Date().toISOString(),
      rt_ms: Math.max(0, Math.round(now - state.started_ms)), ...environment,
    };
  });
}

export function advanceStage(state, now) {
  if (state.finished) throw new Error("Сценарий уже завершён.");
  if (state.stage === 3) state.finished = true;
  else {
    state.stage += 1;
    state.initial_values = { ...state.values };
    state.interacted = {};
    state.changed = {};
    state.started_ms = now;
  }
  return state;
}

export function appendRows(session, rows) {
  if (rows.length !== 4 || new Set(rows.map((r) => r.row_id)).size !== 4) {
    throw new Error("Один этап должен содержать четыре разные оценки.");
  }
  const existing = new Set(session.rows.map((r) => r.row_id));
  if (rows.every((r) => existing.has(r.row_id))) return session;
  if (rows.some((r) => existing.has(r.row_id))) throw new Error("Частично дублирующийся этап.");
  return { ...session, updated_at: new Date().toISOString(), rows: [...session.rows, ...rows] };
}
