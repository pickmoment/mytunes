import { beforeEach, describe, expect, it, vi } from "vitest";
const { parseBlob } = vi.hoisted(() => ({ parseBlob: vi.fn() }));
vi.mock("music-metadata", () => ({ parseBlob }));
import { readTrack } from "./audio";

beforeEach(() => vi.resetAllMocks());
describe("BPM tag import", () => {
  it.each([19200, 0, -108, Infinity, NaN, 39.9, 240.1])(
    "routes an invalid %s BPM tag to audio analysis",
    async (bpm) => {
      parseBlob.mockResolvedValue({
        common: { title: "My song", bpm },
        format: { duration: 15 },
      });
      const result = await readTrack(new Blob(["audio"]), "song.mp3", "local");
      expect(result.bpm).toBeUndefined();
      expect(result.bpmSource).toBeUndefined();
      expect(result.analysis).toBe("pending");
      expect(result.bpmRepairPending).toBe(true);
      expect(result.title).toBe("My song");
    },
  );
  it("retains a legitimate fast tag and rounds decimal tags only after validation", async () => {
    parseBlob.mockResolvedValue({ common: { bpm: 192.2 }, format: {} });
    const result = await readTrack(new Blob(), "song.mp3", "local");
    expect(result.bpm).toBe(192);
    expect(result.bpmSource).toBe("tag");
    expect(result.bpmRepairPending).not.toBe(true);
  });
});
