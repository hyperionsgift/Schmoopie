/**
 * Lightweight objectionable-content filter for public Find My Schmoopie discovery
 * profiles and match messages (Apple App Store Review Guideline 1.2 UGC compliance).
 */
const BLOCKED_PATTERNS: RegExp[] = [
  /\b(f+u+c+k+|sh+i+t+|b+i+t+c+h+|c+u+n+t+|n+i+g+g+[ae]r*s*|f+a+g+g*o*t*s?|r+e+t+a+r+d+s?|k+y+s+)\b/i,
  /\b(kill\s+yourself|send\s+nudes|onlyfans|escort|sugar\s+daddy|cashapp\s+me|venmo\s+me)\b/i,
];

export function containsObjectionableContent(input: string): boolean {
  const normalized = input.trim();
  if (!normalized) return false;
  return BLOCKED_PATTERNS.some((pattern) => pattern.test(normalized));
}
