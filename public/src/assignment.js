import { EXPERIMENT_ID } from "./remote.js";

// Frozen random permutations of [1,1,2,2,3], sampled once with SystemRandom.
// All browsers must use the SAME list and a shared, zero-based position.
const schedule = [
  "22113", "11322", "11322", "11223", "21321", "21123", "11223", "21132", "22311", "31221",
  "13212", "11322", "12132", "32112", "22113", "12231", "12132", "12321", "13212", "22131",
  "31212", "31221", "12213", "32211", "23121", "32112", "22131", "21231", "12213", "32211",
  "21231", "31212", "11322", "11232", "22131", "12312", "22311", "13221", "11232", "11322",
].join("");

export function groupAt(position) {
  if (!Number.isSafeInteger(position) || position < 0 || position >= schedule.length) {
    throw new Error("Invalid allocation position");
  }
  return Number(schedule[position]);
}

export async function assignmentFor(participantId, {
  hosted = location.hostname.endsWith(".github.io"), storage = localStorage,
  locks = navigator.locks, pipe = globalThis.DataPipe, fetcher = globalThis.fetch,
} = {}) {
  const source = hosted ? "datapipe" : "local";
  const key = `bade.vignette.v1.${source}.${participantId}`;
  async function allocate() {
    const saved = storage.getItem(key);
    let position;
    if (saved !== null) {
      position = JSON.parse(saved);
    } else if (hosted) {
      // DataPipe must be configured for 200 sequential conditions.
      position = await pipe.getCondition({ experiment_id: EXPERIMENT_ID });
    } else {
      const result = await fetcher(new URL("../api/assignment", import.meta.url), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participant_id: participantId }), signal: AbortSignal.timeout(15000),
      });
      if (!result.ok) throw new Error("Allocation unavailable");
      const { ordinal } = await result.json();
      if (!Number.isSafeInteger(ordinal) || ordinal < 0) throw new Error("Invalid ordinal");
      position = ordinal % schedule.length;
    }
    const group = groupAt(position);
    if (saved === null) storage.setItem(key, JSON.stringify(position));
    return { source, position, group };
  }
  return locks ? locks.request(key, allocate) : allocate();
}
