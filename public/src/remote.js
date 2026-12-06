import { toCSV } from "./storage.js";

export const EXPERIMENT_ID = "CCPlllEbdK7u";
export const DATA_ENDPOINT = "https://pipe.jspsych.org/api/data/";
const accepted = new Set(["stored", "queued"]);

export function newUploadState(sessionId) {
  return { experiment_id: EXPERIMENT_ID, files: Object.fromEntries(["json", "csv"].map(format =>
    [format, { filename: `bade-pilot-${sessionId}.${format}`, status: "pending" }])) };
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

export async function uploadSession(session, { stream, onReceipt, fetcher = globalThis.fetch } = {}) {
  let state = structuredClone(session.remote_upload);
  if (state?.experiment_id !== EXPERIMENT_ID) throw new Error("Unexpected upload destination");
  // Receipts describe transport, not responses. Keep them out of the immutable
  // submitted JSON so a pending receipt cannot be mistaken for an upload failure.
  const { remote_upload, ...payload } = session;
  for (const format of ["json", "csv"]) {
    const file = state.files[format];
    if (accepted.has(file.status) || file.status === "unconfirmed") continue;
    let receipt;
    try {
      const request = { experimentID: EXPERIMENT_ID, filename: file.filename,
        data: format === "json" ? JSON.stringify(payload) : toCSV(payload) };
      if (format === "json" && stream?.sessionId) request.sessionId = stream.sessionId;
      const response = await fetcher(DATA_ENDPOINT, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
        signal: AbortSignal.timeout(65000) });
      const body = await response.json();
      if ([201, 202].includes(response.status) && !body.error) {
        receipt = { status: response.status === 201 ? "stored" : "queued", http_status: response.status };
        if (format === "json") {
          try { Promise.resolve(stream?.close({ submitted: true })).catch(() => {}); } catch { /* best effort cleanup */ }
        }
      } else {
        // A filename conflict after a lost response is ambiguous: do not claim
        // delivery or generate another filename and risk duplicate participants.
        receipt = { status: body.error === "FILE_EXISTS" ? "unconfirmed" : "error",
          http_status: response.status, error_code: body.error || "INVALID_RESPONSE" };
      }
    } catch {
      receipt = { status: "error", error_code: "NETWORK_ERROR" };
    }
    state.files[format] = { filename: file.filename, ...receipt, checked_at: new Date().toISOString() };
    onReceipt?.(structuredClone(state));
    // Keep file order predictable; a failed JSON should be retried first.
    if (!accepted.has(receipt.status)) break;
  }
  return state;
}
