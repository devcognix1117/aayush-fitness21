import { randomBytes } from "crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I confusion

function randomCode(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

/** e.g. AFC-7KQ2MX — printed on membership card. Unique constraint in DB. */
export function generateMemberCode(): string {
  return `AFC-${randomCode(6)}`;
}

/** e.g. RCPT-202612-X8F3KD */
export function generateReceiptNo(date = new Date()): string {
  const ym = date.toISOString().slice(0, 7).replace("-", "");
  return `RCPT-${ym}-${randomCode(6)}`;
}
