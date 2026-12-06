import { normalizeTags, tagKey } from "./tags";
export function tagToken(value: string, caret: number) {
  const position = Math.max(0, Math.min(value.length, caret));
  let start = position,
    end = position;
  while (start > 0 && !/[,;\n]/.test(value[start - 1])) start--;
  while (end < value.length && !/[,;\n]/.test(value[end])) end++;
  return { start, end, query: tagKey(value.slice(start, position)) };
}
export function suggestTags(tags: string[], value: string, caret: number) {
  const token = tagToken(value, caret);
  const used = new Set(
    normalizeTags(value.slice(0, token.start) + value.slice(token.end)).map(
      tagKey,
    ),
  );
  return normalizeTags(tags)
    .filter(
      (tag) => !used.has(tagKey(tag)) && tagKey(tag).includes(token.query),
    )
    .sort(
      (a, b) =>
        Number(tagKey(b).startsWith(token.query)) -
          Number(tagKey(a).startsWith(token.query)) || a.localeCompare(b, "ko"),
    )
    .slice(0, 6);
}
export function completeTag(value: string, caret: number, tag: string) {
  const { start, end } = tagToken(value, caret);
  const before = normalizeTags([...normalizeTags(value.slice(0, start)), tag]);
  const keys = new Set(before.map(tagKey));
  const after = normalizeTags(value.slice(end)).filter(
    (value) => !keys.has(tagKey(value)),
  );
  const prefix = before.join(", ") + ", ";
  return { value: prefix + after.join(", "), caret: prefix.length };
}
