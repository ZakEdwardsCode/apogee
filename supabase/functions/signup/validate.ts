export interface SignUp { email: string; password: string; name: string }
export type Checked = { ok: true; value: SignUp } | { ok: false; error: string; message: string };

const COMMON = new Set(['password', 'password1', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', 'qwertyuiop', 'iloveyou', '11111111', 'abcd1234', 'rocket123']);
const bad = (error: string, message: string): Checked => ({ ok: false, error, message });

export function checkSignUp(body: unknown): Checked {
  if (typeof body !== 'object' || body === null) return bad('bad_request', 'Something was missing. Fill in all three boxes.');
  const b = body as Record<string, unknown>;
  if (typeof b.email !== 'string' || typeof b.password !== 'string' || typeof b.name !== 'string') return bad('bad_request', 'Something was missing. Fill in all three boxes.');
  const email = b.email.trim().toLowerCase();
  const name = b.name.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim();
  if (email.length > 254 || !/^[^\s@<>()",;:\\[\]]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) return bad('bad_email', 'That e-mail address does not look right.');
  if (name.length < 1 || name.length > 40) return bad('bad_name', 'Pick a name between 1 and 40 characters.');
  if (b.password.length < 8) return bad('weak_password', 'Use at least 8 characters for the password.');
  if (new TextEncoder().encode(b.password).length > 72) return bad('long_password', 'That password is too long. 72 characters is the most.');
  if (COMMON.has(b.password.toLowerCase()) || b.password.toLowerCase() === email) return bad('weak_password', 'That password is too easy to guess. Try three random words.');
  return { ok: true, value: { email, password: b.password, name } };
}
