import { describe, expect, it } from "vitest";
import { completeTag, suggestTags, tagToken } from "./tag-completion";
describe("tag autocomplete", () => {
  it("completes the current token and excludes tags already entered", () => {
    const value = "운동, #잔";
    expect(
      suggestTags(
        ["운동", "잔잔한", "잔잔한 밤", "드라이브"],
        value,
        value.length,
      ),
    ).toEqual(["잔잔한", "잔잔한 밤"]);
    expect(completeTag(value, value.length, "잔잔한")).toEqual({
      value: "운동, 잔잔한, ",
      caret: "운동, 잔잔한, ".length,
    });
  });
  it("replaces an edited middle token without losing the surrounding tags", () => {
    const value = "집중, 산, 운동";
    const caret = value.indexOf("산") + 1;
    expect(suggestTags(["집중", "산책", "운동"], value, caret)).toEqual([
      "산책",
    ]);
    expect(completeTag(value, caret, "산책")).toEqual({
      value: "집중, 산책, 운동",
      caret: "집중, 산책, ".length,
    });
  });
  it("matches case and normalized Korean while preserving canonical spelling", () => {
    expect(
      suggestTags(["Drive", "DRIVE", "드라이브".normalize("NFD")], "#dr", 3),
    ).toEqual(["Drive"]);
    expect(
      suggestTags(
        ["잔잔한"],
        "잔".normalize("NFD"),
        "잔".normalize("NFD").length,
      ),
    ).toEqual(["잔잔한"]);
    expect(suggestTags(["Drive"], "drive, ", 7)).toEqual([]);
  });
  it("supports empty queries, semicolons and new tags", () => {
    expect(suggestTags(["새벽", "집중"], "", 0)).toHaveLength(2);
    expect(tagToken("새벽; 집", 5).query).toBe("집");
    expect(completeTag("", 0, "새 태그").value).toBe("새 태그, ");
    expect(suggestTags(["새벽"], "사용자 정의", 6)).toEqual([]);
  });
});
