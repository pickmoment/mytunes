export function tagKey(tag: string): string {
  return tag
    .normalize("NFC")
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();
}
export function normalizeTags(input: string | string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of typeof input === "string"
    ? input.split(/[,;\n]+/)
    : input) {
    const tag = value
      .normalize("NFC")
      .trim()
      .replace(/^#+/, "")
      .trim()
      .replace(/\s+/g, " ");
    const key = tagKey(tag);
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push(tag);
    }
  }
  return result;
}
export function changeTags(
  previous: string[] | undefined,
  tags: string[],
  action: "add" | "remove",
): string[] {
  if (action === "add") return normalizeTags([...(previous ?? []), ...tags]);
  const removed = new Set(normalizeTags(tags).map(tagKey));
  return normalizeTags(previous ?? []).filter(
    (tag) => !removed.has(tagKey(tag)),
  );
}
