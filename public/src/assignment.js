import { EXPERIMENT_ID } from "./remote.js?allocation=groups-12-v2";

// Frozen random permutations of [1,1,2,2,3], sampled once with SystemRandom.
// All browsers must use the SAME list and a shared, zero-based position.
const schedule = [
  "22113", "11322", "11322", "11223", "21321", "21123", "11223", "21132", "22311", "31221",
  "13212", "11322", "12132", "32112", "22113", "12231", "12132", "12321", "13212", "22131",
  "31212", "31221", "12213", "32211", "23121", "32112", "22131", "21231", "12213", "32211",
  "21231", "31212", "11322", "11232", "22131", "12312", "22311", "13221", "11232", "11322",
].join("");

// Google Drive/DataPipe collection: frozen balanced blocks of [1,1,2,2].
// Keep the original schedule above intact for saved v1 assignments and the
// independent JATOS/Yandex builders. Only NEW website assignments use this list.
export const ALLOCATION_VERSION = "groups-12-v2";
const twoGroupSchedule = [
  "2112", "1212", "1221", "1122", "1212", "2211", "1221", "2211", "2121", "2211",
  "1212", "1221", "2121", "2211", "2121", "1212", "1122", "1212", "2211", "2211",
  "2112", "1212", "1122", "1212", "2112", "1122", "2121", "1221", "2121", "1221",
  "1221", "2121", "1212", "2121", "2112", "1212", "2211", "2121", "1122", "1122",
  "1221", "1212", "1122", "2112", "2211", "2211", "2121", "2112", "2121", "1221",
].join("");

function groupIn(sequence, position) {
  if (!Number.isSafeInteger(position) || position < 0 || position >= sequence.length) {
    throw new Error("Invalid allocation position");
  }
  return Number(sequence[position]);
}

export function groupAt(position) {
  return groupIn(twoGroupSchedule, position);
}

export async function assignmentFor(participantId, {
  hosted = location.hostname.endsWith(".github.io"), storage = localStorage,
  locks = navigator.locks, pipe = globalThis.DataPipe, fetcher = globalThis.fetch,
} = {}) {
  const source = hosted ? "datapipe" : "local";
  // Reuse the lock/key so old numeric assignments cannot be silently remapped.
  const key = `bade.vignette.v1.${source}.${participantId}`;
  async function allocate() {
    const saved = storage.getItem(key);
    if (saved !== null) {
      const record = JSON.parse(saved);
      if (Number.isSafeInteger(record)) {
        return { source, position: record, group: groupIn(schedule, record),
          assignment_version: "groups-123-v1" };
      }
      if (record?.version !== ALLOCATION_VERSION) throw new Error("Invalid saved allocation version");
      return { source, position: record.position, group: groupAt(record.position),
        assignment_version: ALLOCATION_VERSION };
    }
    let position;
    if (hosted) {
      // Keep DataPipe's existing 200 sequential conditions and counter.
      position = await pipe.getCondition({ experiment_id: EXPERIMENT_ID });
    } else {
      const result = await fetcher(new URL("../api/assignment", import.meta.url), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participant_id: participantId }), signal: AbortSignal.timeout(15000),
      });
      if (!result.ok) throw new Error("Allocation unavailable");
      const { ordinal } = await result.json();
      if (!Number.isSafeInteger(ordinal) || ordinal < 0) throw new Error("Invalid ordinal");
      position = ordinal % twoGroupSchedule.length;
    }
    const group = groupAt(position);
    storage.setItem(key, JSON.stringify({ version: ALLOCATION_VERSION, position }));
    return { source, position, group, assignment_version: ALLOCATION_VERSION };
  }
  return locks ? locks.request(key, allocate) : allocate();
}
