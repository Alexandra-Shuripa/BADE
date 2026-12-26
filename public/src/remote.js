import { toCSV } from "./storage.js?allocation=groups-12-v2";

export const EXPERIMENT_ID = "CCPlllEbdK7u";
export const DATA_ENDPOINT = "https://pipe.jspsych.org/api/data/";
const accepted = new Set(["stored", "queued"]);

export function newUploadState(sessionId, { feedback = true } = {}) {
  return { experiment_id: EXPERIMENT_ID, files: {
    ...Object.fromEntries(["json", "csv"].map(format =>
      [format, { filename: `bade-pilot-${sessionId}.${format}`, status: "pending" }])),
    ...(feedback ? { feedback: { filename: `bade-pilot-${sessionId}-feedback.json`, status: "pending" } } : {}),
  } };
}

// The official pinned client handles write-only incremental staging. Failure to
// stage never blocks a trial; the final upload always contains the entire session.
export function startStaging(session, client = globalThis.DataPipe) {
  try {
    const stream = client?.createSession({ experiment_id: EXPERIMENT_ID,
      filename: session.remote_upload.files.json.filename });
    const { rows, events, remote_upload, ...header } = session;
    stream?.record({ record_type: "session", ...header });
    return stream;
  } catch { return undefined; }
}

export function stageRecords(stream, records) {
  try { for (const record of records) stream?.record(record); }
  catch { /* The full local copy remains available for final submission. */ }
}

export function uploadFinished(state) {
  return ["json", "csv"].every(format => accepted.has(state?.files?.[format]?.status));
}

export function feedbackUploaded(state) {
  return accepted.has(state?.files?.feedback?.status);
}

async function sendFile(request, fetcher) {
  try {
    const response = await fetcher(DATA_ENDPOINT, { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
      signal: AbortSignal.timeout(65000) });
    const body = await response.json();
    if ([201, 202].includes(response.status) && !body.error) {
      return { status: response.status === 201 ? "stored" : "queued", http_status: response.status };
    }
    // A filename conflict after a lost response does not confirm delivery.
    return { status: body.error === "FILE_EXISTS" ? "unconfirmed" : "error",
      http_status: response.status, error_code: body.error || "INVALID_RESPONSE" };
  } catch { return { status: "error", error_code: "NETWORK_ERROR" }; }
}

export async function uploadFeedback(session, { onReceipt, fetcher = globalThis.fetch } = {}) {
  if (!uploadFinished(session.remote_upload) || !["submitted", "skipped"].includes(session.feedback_status)) {
    throw new Error("Responses must be accepted before feedback is submitted");
  }
  const state = structuredClone(session.remote_upload);
  if (state.experiment_id !== EXPERIMENT_ID) throw new Error("Unexpected upload destination");
  // Also supports a saved session from an earlier application version.
  state.files.feedback ??= newUploadState(session.session_id).files.feedback;
  const file = state.files.feedback;
  if (feedbackUploaded(state) || file.status === "unconfirmed") return state;
  const data = { record_type: "feedback", session_id: session.session_id,
    participant_id: session.participant_id, participant_id_source: session.participant_id_source,
    attempt_number: session.attempt_number,
    task_variant: session.task_variant, app_version: session.app_version,
    protocol_version: session.protocol_version, stimuli_version: session.stimuli_version,
    mode: session.mode, research_data: session.research_data,
    feedback_text: session.feedback_text, feedback_status: session.feedback_status,
    feedback_recorded_at: session.feedback_recorded_at };
  const receipt = await sendFile({ experimentID: EXPERIMENT_ID, filename: file.filename,
    data: JSON.stringify(data) }, fetcher);
  state.files.feedback = { filename: file.filename, ...receipt, checked_at: new Date().toISOString() };
  onReceipt?.(structuredClone(state));
  return state;
}

export async function uploadSession(session, { stream, onReceipt, fetcher = globalThis.fetch } = {}) {
  let state = structuredClone(session.remote_upload);
  if (state?.experiment_id !== EXPERIMENT_ID) throw new Error("Unexpected upload destination");
  // Receipts describe transport, not responses. Keep them out of the immutable
  // submitted JSON so a pending receipt cannot be mistaken for an upload failure.
  const { remote_upload, ...payload } = session;
  for (const format of ["json", "csv"]) {
    const file = state.files[format];
    if (accepted.has(file.status) || file.status === "unconfirmed") continue;
    const request = { experimentID: EXPERIMENT_ID, filename: file.filename,
      data: format === "json" ? JSON.stringify(payload) : toCSV(payload) };
    if (format === "json" && stream?.sessionId) request.sessionId = stream.sessionId;
    const receipt = await sendFile(request, fetcher);
    if (format === "json" && accepted.has(receipt.status)) {
      try { Promise.resolve(stream?.close({ submitted: true })).catch(() => {}); } catch { /* best effort cleanup */ }
    }
    state.files[format] = { filename: file.filename, ...receipt, checked_at: new Date().toISOString() };
    onReceipt?.(structuredClone(state));
    // Keep file order predictable; a failed JSON should be retried first.
    if (!accepted.has(receipt.status)) break;
  }
  return state;
}
