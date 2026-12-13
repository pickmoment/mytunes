// Older tag writers stored CP949/EUC-KR (or UTF-8) bytes in fields marked
// Latin-1. Recover only lossless byte strings; never guess missing � bytes.
const windows1252Bytes = new Map<string, number>();
const westernDecoder = new TextDecoder("windows-1252");
for (let byte = 0x80; byte <= 0x9f; byte++) {
  windows1252Bytes.set(westernDecoder.decode(Uint8Array.of(byte)), byte);
}
const byteRuns = /[\u0000-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]+/g;

function repairByteRun(value: string): string {
  if (!/[\u0080-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/.test(value)) return value;
  const bytes = Uint8Array.from(value, char => windows1252Bytes.get(char) ?? char.charCodeAt(0));
  // A valid UTF-8 sequence is stronger evidence than a legacy encoding guess.
  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (/[^\u0000-\u007f]/.test(decoded)) return decoded;
  } catch { /* Try Korean legacy tags below. */ }
  try {
    // The browser's euc-kr decoder includes Windows CP949 extension syllables.
    const decoded = new TextDecoder("euc-kr", { fatal: true }).decode(bytes);
    const hangul = decoded.match(/[가-힣]/g)?.length ?? 0;
    const nonAscii = decoded.match(/[^\u0000-\u007f]/g)?.length ?? 0;
    // Avoid interpreting ordinary accented artist names as Korean. Short or
    // ambiguous strings stay untouched rather than silently inventing text.
    if (hangul >= 2 && hangul / nonAscii >= 0.8) return decoded;
  } catch { /* Invalid/incomplete bytes must remain available for manual edits. */ }
  return value;
}

export function repairTagText(value: string): string {
  return value.replace(byteRuns, repairByteRun).normalize("NFC");
}

// Common and native lyric tags must agree: lyric extraction prefers native tags.
// Keep binary artwork and other typed arrays intact while walking tag values.
export function repairTagEncoding<T>(value: T): T {
  if (typeof value === "string") return repairTagText(value) as T;
  if (Array.isArray(value)) return value.map(repairTagEncoding) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, repairTagEncoding(entry)])) as T;
  }
  return value;
}
