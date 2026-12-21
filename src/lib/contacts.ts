import { formatPhoneNumber, normalizePhoneNumber } from '@/lib/phone';

interface ContactPickerResult {
  name?: string[];
  email?: string[];
  tel?: string[];
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: Array<'name' | 'email' | 'tel'>,
      options?: { multiple?: boolean }
    ) => Promise<ContactPickerResult[]>;
  };
}

export function supportsContactPicker(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithContacts;
  return Boolean(nav.contacts && typeof nav.contacts.select === 'function' && 'ContactsManager' in window);
}

export function supportsNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function pickContactForInvite(): Promise<{
  name?: string;
  contact: string;
  type: 'phone' | 'email';
} | null> {
  if (!supportsContactPicker()) return null;
  const nav = navigator as NavigatorWithContacts;

  const selected = await nav.contacts!.select(['name', 'tel', 'email'], { multiple: false });
  if (!selected || selected.length === 0) return null;

  const person = selected[0];
  const name = person.name?.[0]?.trim();

  const rawTel = person.tel?.find((t) => Boolean(normalizePhoneNumber(t)));
  if (rawTel) {
    const normalized = normalizePhoneNumber(rawTel)!;
    return {
      name,
      contact: formatPhoneNumber(normalized),
      type: 'phone',
    };
  }

  const rawEmail = person.email?.find((e) => e.includes('@'));
  if (rawEmail) {
    return {
      name,
      contact: rawEmail.trim().toLowerCase(),
      type: 'email',
    };
  }

  return null;
}

export async function shareInviteLink(options: {
  url: string;
  recipientLabel?: string | null;
}): Promise<'shared' | 'cancelled'> {
  if (!supportsNativeShare()) {
    throw new Error('Native share is not supported in this browser.');
  }
  const text = options.recipientLabel
    ? `Join me on Schmoopie! Sign up and accept my partner invite here:`
    : `Join me on Schmoopie! Sign up and accept my partner invite here:`;

  try {
    await navigator.share({
      title: 'Join me on Schmoopie',
      text,
      url: options.url,
    });
    return 'shared';
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'AbortError') {
      return 'cancelled';
    }
    throw err;
  }
}
