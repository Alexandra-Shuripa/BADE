export const STORAGE_PREFIX = "bade.session.v1.";
export const LEGACY_STORAGE_PREFIX = "bade.prototype.v1.session.";

export function saveSession(session, storage = localStorage) {
  const key = STORAGE_PREFIX + session.session_id;
  const json = JSON.stringify(session);
  storage.setItem(key, json);
  if (storage.getItem(key) !== json) throw new Error("Не удалось проверить локальное сохранение.");
}

export function loadSessions(storage = localStorage) {
  const found = new Map();
  let unreadable = 0;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || ![STORAGE_PREFIX, LEGACY_STORAGE_PREFIX].some((prefix) => key.startsWith(prefix))) continue;
    try {
      const session = JSON.parse(storage.getItem(key));
      if (!session?.session_id || typeof session.started_at !== "string" || !Array.isArray(session.rows)) throw new Error("Invalid saved session");
      if (!found.has(session.session_id) || key.startsWith(STORAGE_PREFIX)) found.set(session.session_id, session);
    } catch { unreadable++; }
  }
  return { sessions: [...found.values()].sort((a, b) => b.started_at.localeCompare(a.started_at)), unreadable };
}

export function csvCell(value) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCSV(session) {
  const metadata = { session_id: session.session_id, session_status: session.status,
    mode: session.mode, research_data: session.research_data, schema_version: session.schema_version,
    task_variant: session.task_variant, stimuli_source_sha256: session.stimuli_source_sha256,
    local_save_status: session.local_save_status, feedback_text: session.feedback_text,
    feedback_status: session.feedback_status, feedback_recorded_at: session.feedback_recorded_at,
    participant_id: session.participant_id, participant_id_source: session.participant_id_source,
    attempt_number: session.attempt_number, is_repeat: session.is_repeat,
    had_completed_attempt: session.had_completed_attempt };
  // Store the questionnaire and vignette once, without duplicating sensitive data.
  const answers = { ...session.questionnaire, ...session.vignette?.answers };
  if (session.consent) {
    Object.assign(answers, { study_text_version: session.study_text_version,
      questionnaire_version: session.questionnaire_version, consent_version: session.consent.version,
      consent_accepted_at: session.consent.accepted_at, consent_information_read: session.consent.information_read,
      consent_voluntary_participation: session.consent.voluntary_participation, consent_adult: session.consent.adult });
  }
  if (session.vignette) {
    const { version, group, source, position } = session.vignette;
    Object.assign(metadata, { vignette_version: version, vignette_group: group,
      assignment_source: source, assignment_position: position });
  }
  const columns = [...new Set([...Object.keys(metadata), ...Object.keys(answers),
    ...session.rows.flatMap((row) => Object.keys(row))])];
  const lines = [columns.map(csvCell).join(",")];
  // A participant can leave after the questionnaire, before the first BADE rating.
  const rows = session.questionnaire && !session.rows.length ? [{}] : session.rows;
  for (const [index, row] of rows.entries()) {
    const exported = { ...row, ...metadata, ...(index === 0 ? answers : {}) };
    lines.push(columns.map((key) => csvCell(exported[key])).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

export function downloadSession(session, format) {
  const csv = format === "csv";
  const content = csv ? "\uFEFF" + toCSV(session) : JSON.stringify(session, null, 2);
  const url = URL.createObjectURL(new Blob([content], { type: csv ? "text/csv;charset=utf-8" : "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  const mode = session.mode === "prototype" ? "prototype" : "pilot";
  const suffix = session.local_save_status === "failed" ? "-recovered" : "";
  link.download = `bade-${mode}-${session.session_id}${suffix}.${csv ? "csv" : "json"}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
