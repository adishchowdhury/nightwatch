/** Removes credentials before text is stored, exported or sent to a model. */
const PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/\b(gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,})\b/g, "[redacted-github-token]"],
  [/\bsk-[A-Za-z0-9_-]{16,}\b/g, "[redacted-api-key]"],
  [/\b(sqp|squ|sqa)_[a-f0-9]{32,}\b/g, "[redacted-sonar-token]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[redacted-aws-key]"],
  [/(authorization\s*:\s*)(bearer|basic|token)\s+\S+/gi, "$1[redacted]"],
  [/\b(bearer)\s+[A-Za-z0-9._~+/=-]{16,}/gi, "$1 [redacted]"],
  [/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/g, "$1[redacted]@"],
  [/([?&](token|key|secret|password|access_token)=)[^&\s]+/gi, "$1[redacted]"]
];

export function redact(text: string, secrets: readonly string[] = []): string {
  let result = text;
  for (const secret of secrets) {
    if (secret.length >= 8) result = result.split(secret).join("[redacted]");
  }
  for (const [pattern, replacement] of PATTERNS) result = result.replace(pattern, replacement);
  return result;
}

/** JSON with every string redacted. Redacting the finished text could break its syntax. */
export function redactedJson(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) => (typeof entry === "string" ? redact(entry) : entry));
}

/** The last `limit` characters, redacted first so a cut cannot expose half a token. */
export function tail(text: string, limit: number, secrets: readonly string[] = []): string {
  const clean = redact(text, secrets);
  return clean.length > limit ? `…${clean.slice(-limit)}` : clean;
}
