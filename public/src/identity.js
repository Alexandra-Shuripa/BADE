// This identifies a browser profile, not a verified person. No fingerprinting.
export const PARTICIPANT_KEY = "bade.participant.v1";

export function randomId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, "0")).join("");
}

export function readParticipantId(storage = localStorage) {
  const id = storage.getItem(PARTICIPANT_KEY);
  if (id !== null && !/^[a-f0-9]{32}$/.test(id)) throw new Error("Invalid saved participant code");
  return id;
}

export function newParticipantId(storage = localStorage, generate = randomId) {
  const id = generate();
  storage.setItem(PARTICIPANT_KEY, id);
  if (storage.getItem(PARTICIPANT_KEY) !== id) throw new Error("Participant code was not saved");
  return id;
}

export function getParticipantId(storage = localStorage, generate = randomId) {
  return readParticipantId(storage) ?? newParticipantId(storage, generate);
}

export function attemptMetadata(participantId, sessions) {
  const previous = sessions.filter(s => s.participant_id === participantId);
  return { participant_id: participantId, participant_id_source: "browser_local_storage",
    attempt_number: previous.length + 1, is_repeat: previous.length > 0,
    had_completed_attempt: previous.some(s => s.status === "completed") };
}
