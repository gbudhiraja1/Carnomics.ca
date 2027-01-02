/** A phone number in international form, such as +14165550123, or null. Numbers without a country code are Canadian. */
export function phoneNumber(text) {
  const digits = text.replace(/\D/g, '');
  if (text.trim().startsWith('+')) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  const local = digits.replace(/^1/, '');
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(local) ? `+1${local}` : null;
}
