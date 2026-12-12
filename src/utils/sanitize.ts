/**
 * Plain-text sanitization and output safety helpers.
 * Strips HTML tags, dangerous URI schemes, and ASCII control characters
 * to prevent stored XSS, prompt injection artifacts, and CSV formula injection.
 */

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAG_RE = /<\/?[^>]+(>|$)/g;
const DANGEROUS_SCHEME_RE = /\b(?:javascript|vbscript|data)\s*:/gi;

export function sanitizePlainText(input: unknown, maxLength = 240): string {
  if (typeof input !== 'string') return '';
  const cleaned = input
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(DANGEROUS_SCHEME_RE, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.slice(0, maxLength).trim();
}

export function sanitizeMultilineText(input: unknown, maxLength = 600): string {
  if (typeof input !== 'string') return '';
  const cleaned = input
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(DANGEROUS_SCHEME_RE, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.slice(0, maxLength).trim();
}

export function sanitizePhone(input: unknown, maxLength = 24): string {
  if (typeof input !== 'string') return '';
  const cleaned = input.replace(/[^0-9+\-()\s]/g, '').trim();
  return cleaned.slice(0, maxLength);
}

export function sanitizeEmail(input: unknown, maxLength = 120): string {
  if (typeof input !== 'string') return '';
  return input.replace(CONTROL_CHARS_RE, '').replace(/[<>\s]/g, '').trim().slice(0, maxLength);
}

/**
 * Prevents CSV/XLSX formula injection when spreadsheets open exported text fields.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = sanitizePlainText(String(value ?? ''), 500);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}
