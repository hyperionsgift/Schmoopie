const E164_REGEX = /^\+[1-9]\d{6,14}$/;

/**
 * Normalizes a phone number string into E.164 format (e.g., "+14145551234").
 * Assumes US (+1) for 10-digit numbers or 11-digit numbers starting with 1.
 * Returns null if the input is not a valid phone number.
 */
export function normalizePhoneNumber(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  let candidate: string;
  if (hasPlus) {
    candidate = `+${digits}`;
  } else if (digits.length === 10) {
    candidate = `+1${digits}`;
  } else if (digits.length === 11 && digits.startsWith('1')) {
    candidate = `+${digits}`;
  } else if (digits.length >= 7 && digits.length <= 15) {
    candidate = `+${digits}`;
  } else {
    return null;
  }

  return E164_REGEX.test(candidate) ? candidate : null;
}

/**
 * Formats an E.164 phone number for friendly UI display.
 */
export function formatPhoneNumber(e164?: string | null): string {
  if (!e164) return '';
  const digits = e164.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return e164;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseInviteContact(
  raw: string
): { type: 'email'; normalized: string; display: string } | { type: 'phone'; normalized: string; display: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.includes('@')) {
    if (!SIMPLE_EMAIL_REGEX.test(trimmed)) return null;
    const normalized = trimmed.toLowerCase();
    return { type: 'email', normalized, display: normalized };
  }

  const normalizedPhone = normalizePhoneNumber(trimmed);
  if (!normalizedPhone) return null;
  return {
    type: 'phone',
    normalized: normalizedPhone,
    display: formatPhoneNumber(normalizedPhone),
  };
}
