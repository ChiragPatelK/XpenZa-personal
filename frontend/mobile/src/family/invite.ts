export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function validateInviteCode(raw: string): string | null {
  const code = normalizeInviteCode(raw);
  if (!code) return 'Invite code is required';
  if (code.length !== 8) return 'Invite code must be 8 characters';
  return null;
}

export function buildInviteLink(code: string): string {
  return `https://xpenza.app/join/${normalizeInviteCode(code)}`;
}

export function extractInviteCodeFromUrl(url: string): string | null {
  const match = url.match(/join\/([A-Za-z0-9]{4,12})/i);
  if (!match?.[1]) return null;
  const normalized = normalizeInviteCode(match[1]);
  return normalized.length === 8 ? normalized : null;
}
