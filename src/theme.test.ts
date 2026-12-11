import { afterEach, describe, expect, it, vi } from "vitest";
import appHtml from "../index.html?raw";
import {
  applyTheme,
  isLightTheme,
  pantoneSources,
  parseTheme,
  readTheme,
  storeTheme,
  themes,
} from "./theme";

afterEach(() => vi.unstubAllGlobals());

it.each(themes)("restores $id before first paint when opening a shared link", theme => {
  const script = appHtml.match(/<script>([\s\S]*?)<\/script>/)![1];
  const root = {dataset: {} as Record<string, string>, style: {} as Record<string, string>};
  const storage = {getItem: (key: string) => key === "mytunes-theme" ? theme.id : "modern"};
  new Function("localStorage", "document", script)(storage, {documentElement: root});
  expect(root.dataset.theme).toBe(theme.id);
  expect(root.style.colorScheme).toBe(theme.scheme);
  expect(root.dataset.typography).toBe("modern");
});

describe("theme catalog", () => {
  it.each([
    ["sand-dollar-cloud-dancer", "#decdbe", "#f0eee9"],
    ["sand-dollar-marsala", "#decdbe", "#955251"],
    ["cloud-dancer-pale-banana", "#f0eee9", "#fae199"],
  ])(
    "registers %s with the requested base and accent",
    (id, background, accent) => {
      const theme = themes.find((option) => option.id === id)!;
      expect(theme).toMatchObject({ background, accent });
      expect(parseTheme(id)).toBe(id);
      expect(isLightTheme(theme.id)).toBe(true);
      expect(pantoneSources[theme.id]).toHaveLength(2);
    },
  );

  it.each(themes)(
    "persists and applies $id including browser chrome",
    (theme) => {
      const values = new Map<string, string>();
      vi.stubGlobal("localStorage", {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      });
      const root = {
        dataset: {} as Record<string, string>,
        style: { colorScheme: "" },
      };
      const setAttribute = vi.fn();
      vi.stubGlobal("document", {
        documentElement: root,
        querySelector: () => ({ setAttribute }),
      });
      expect(storeTheme(theme.id)).toBe(true);
      expect(readTheme()).toBe(theme.id);
      applyTheme(theme.id);
      expect(root.dataset.theme).toBe(theme.id);
      expect(root.style.colorScheme).toBe(theme.scheme);
      expect(setAttribute).toHaveBeenCalledWith("content", theme.background);
    },
  );

  it("falls back safely for an unknown setting or inaccessible storage", () => {
    expect(parseTheme("missing")).toBe("dark");
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw Error("Blocked");
      },
      setItem: () => {
        throw Error("Blocked");
      },
    });
    expect(readTheme()).toBe("dark");
    expect(storeTheme("sand-dollar-marsala")).toBe(false);
  });
});
