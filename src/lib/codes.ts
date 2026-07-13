// A robust, secure N-character generator
export function generateSecureCode(n: number = 6): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Removed confusing '0, O, 1, I, I'
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map((b) => chars[b % chars.length])
    .join("");
}
