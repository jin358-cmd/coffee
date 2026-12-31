const WAKE_PHRASE = /^\s*(?:hi[\s,，、]*p\s*m\s*o\s*s(?![a-z])|小伊[\s,，、]*你好)[\s,，、。.!！?？：:]*/iu;

// Match finalized transcripts only. The caller owns microphone permission and session state.
export function parseWakePhrase(transcript) {
  const text = String(transcript ?? '').normalize('NFKC');
  const match = text.match(WAKE_PHRASE);
  if (!match) return null;
  return { request: text.slice(match[0].length).trim() };
}
