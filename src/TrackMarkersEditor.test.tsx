// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TrackMarkersEditor, { MarkerTextImportDialog, markerRowsFor } from "./TrackMarkersEditor";
import type { Track } from "./types";
import { createYouTubeTrack } from "./youtube";
let root: Root;
let container: HTMLDivElement;
const seek = vi.fn();
const notify = vi.fn();
const track = { ...createYouTubeTrack("M7lc1UVf-VE", "Song"), duration: 60 };
function button(text: string) { return [...container.querySelectorAll("button")].find(button => button.textContent?.includes(text))!; }
async function fill(label: string, value: string) {
  await act(async () => {
    const input = container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function extract(text: string) {
  if (!container.querySelector("textarea")) await act(async () => button("텍스트에서 마커 가져오기").click());
  const input = container.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("마커 추출").click());
}
function Editor({ song }: { song: Track }) {
  const [rows, setRows] = useState(() => markerRowsFor(song));
  const [open, setOpen] = useState(false);
  return <>
    <TrackMarkersEditor track={song} rows={rows} setRows={setRows} onOpenImport={() => setOpen(true)} getPosition={() => 20.125} onSeek={seek} />
    {open && <MarkerTextImportDialog track={song} rows={rows} setRows={setRows} close={() => setOpen(false)} notify={notify} />}
  </>;
}
function render(song: Track = track) {
  return act(async () => root.render(<Editor song={song} />));
}
function markerNames() {
  return [...container.querySelectorAll<HTMLInputElement>('input[aria-label$="번 마커 이름"]')].map(input => input.value);
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it("adds the current position, seeks to it and clears all marker rows", async () => {
  await render();
  await act(async () => button("현재 위치 추가").click());
  await act(async () => button("마커 추가").click());
  await fill("2번 마커 시간", "0:10.5");
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="1번 마커로 이동"]')!.click());
  expect(seek).toHaveBeenCalledWith(20.125);
  await act(async () => button("마커 초기화").click());
  expect(markerNames()).toEqual([]);
  expect(button("마커 초기화").disabled).toBe(true);
});

it("keeps markers beyond an updated duration visible so their times can be repaired", async () => {
  await render({ ...track, duration: 10, markers: [{ id: "a", time: 15 }] });
  expect(container.querySelector<HTMLInputElement>('[aria-label="1번 마커 시간"]')!.value).toBe("00:00:15");
  expect(container.querySelector<HTMLButtonElement>('[aria-label="1번 마커로 이동"]')!.disabled).toBe(true);
  await fill("1번 마커 시간", "5");
  expect(container.querySelector<HTMLButtonElement>('[aria-label="1번 마커로 이동"]')!.disabled).toBe(false);
});

it("filters draft markers, keeps a focused match editable, and restores the full list when cleared", async () => {
  await render({ ...track, markers: [{ id: "intro", title: "첫 곡", time: 5 }, { id: "chorus", title: "마지막 Chorus".normalize("NFD"), time: 20 }] });
  await fill("마커 이름 검색", "마지막 CHOR");
  expect(markerNames()).toEqual(["마지막 Chorus".normalize("NFD")]);
  const name = container.querySelector<HTMLInputElement>('[aria-label="2번 마커 이름"]')!;
  await act(async () => name.focus());
  await fill("2번 마커 이름", "Outro");
  expect(document.activeElement).toBe(name);
  expect(name.value).toBe("Outro");

  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="마커 이름 검색"]')!.focus());
  expect(container.querySelector('[role="status"]')?.textContent).toBe("일치하는 마커가 없어요.");
  await fill("마커 이름 검색", "");
  expect(markerNames()).toEqual(["첫 곡", "Outro"]);
});

it("imports inline YouTube timestamps into the marker draft while preserving nearby existing markers", async () => {
  const song = { ...track, duration: 4000, markers: [{ id: "keep", time: 5.02, title: "My marker" }],
    youtubeSegments: [{ start: 10, end: 12, title: "Saved segment" }] };
  await render(song);
  expect(button("마커 초기화").previousElementSibling).toBe(button("텍스트에서 마커 가져오기"));
  expect(container.querySelector("textarea")).toBeNull();
  await fill("1번 마커 이름", "Edited marker");
  const text = String.raw`팝송[🌴](https://www.youtube.com/s/gaming/emoji/palm.png) [0:01](https://www.youtube.com/watch?v=M7lc1UVf-VE\&t=1s) The Chainsmokers - Closer [0:05](https://www.youtube.com/watch?v=M7lc1UVf-VE\&t=5s) Already marked  케이팝[🌴](https://www.youtube.com/s/gaming/emoji/palm.png) [1:01:26](https://www.youtube.com/watch?v=M7lc1UVf-VE\&t=3686s\&pp=extra) 레드벨벳 - 러시안 룰렛`;
  await extract(text);
  expect(notify).toHaveBeenLastCalledWith("마커 2개를 편집 목록에 추가했어요.");
  expect(container.querySelector("textarea")).toBeNull();
  expect([...container.querySelectorAll<HTMLInputElement>('input[aria-label$="번 마커 시간"]')].map(input => input.value))
    .toEqual(["00:00:01", "00:00:05.02", "01:01:26"]);
  await extract(text);
  expect(notify).toHaveBeenLastCalledWith("텍스트의 모든 시점에 이미 마커가 있어요.");
  expect(container.querySelector("textarea")).toBeNull();
  expect(button("저장된 구간 시작점 가져오기")).toBeUndefined();
  expect(markerNames()).toEqual(["The Chainsmokers - Closer", "Edited marker", "레드벨벳 - 러시안 룰렛"]);
});

it("imports plain timestamp lines with an unknown duration and preserves the draft after malformed input", async () => {
  const song = { ...track, duration: 0 };
  await render(song);
  await extract("트랙 목록\r\n00:00:01 - 첫 곡\r\n• 0:30 Last Song (ft. Guest)");
  await extract("0:10 유효한 시점\n0:75 잘못된 시점");
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("2번째 시간");
  expect(container.querySelector("textarea")?.value).toContain("0:75");
  expect(markerNames()).toEqual(["첫 곡", "Last Song (ft. Guest)"]);
});

const numberedSongs = [
  ["00:01", "꿈꾸던 어른이 되었나요? - 머무르"],
  ["03:28", "연애의 조건 - 베스티"],
  ["06:41", "체포하겠어 - 아일릿(ILLIT)"],
  ["09:44", "With - RESCENE(리센느)"],
  ["12:56", "NEON - A2O & A2O"],
  ["16:23", "혼자하는 사랑 - 조현아(어반자카파)"],
  ["20:41", "Rush rush(Korean ver.) - VIBY"],
  ["23:54", "NAGARI - KEYVITUP"],
  ["26:34", "삐그덕(Feat. 아이유) - Crush"],
  ["29:35", "기립(GiiiRIP)  - BIGBANG(빅뱅)"],
  ["32:19", "백화요란 - RESCENE(리센느)"],
  ["35:50", "LOVE ATTACK -  RESCENE(리센느)"],
  ["38:52", "만찬가 - 태연(TAEYEON)"],
  ["42:31", "사쿠란보 - YENA(최예나)"],
  ["46:24", "이 별로부터 - 아이유(IU)"],
  ["50:09", "Angel Bite - 투모로우바이투게더"],
  ["52:43", "첫눈 - EXO"],
  ["56:10", "Unspecial - 태연"],
  ["59:28", "Lowkey - PLAVE & RIIZE"],
  ["1:02:36", "손님 - AKMU(악뮤)"],
  ["1:05:59", "Sweet Dreams - 투모로우바이투게더"],
  ["1:09:05", "Looks Can Kill - IVE(아이브)"],
  ["1:12:21", "긴 소원(Birthday Wish) - NMIXX(엔믹스)"],
  ["1:15:41", "캐치 캐치 - 예나(YENA)"],
  ["1:18:41", "REBELS - 이세계아이돌"],
  ["1:21:32", "LEMONADE - aespa"],
  ["1:24:37", "갑자기 - 아이오아이(I.O.I)"],
  ["1:27:55", "REDRED - CORTIS(코르티스)"],
  ["1:30:37", "오로지 그대 - 다비치"],
  ["1:34:40", "BiiiG - BIGBANG(빅뱅)"],
  ["1:37:25", "거리 - 어반자카파"],
  ["1:41:36", "사랑일지도 몰라 - 이민혁, 보라미유"],
  ["1:45:36", "손을 잡아줘요 - 이하이"],
  ["1:48:57", "그날처럼 - Jin"],
  ["1:51:56", "그대 잠시 내게 - 이무진"],
  ["1:56:03", "morae - kennytheking(케니더킹)"],
  ["1:58:26", "When We're together - Shorelle"],
  ["2:03:14", "I Miss You - 송유진"],
  ["2:06:27", "처음처림 - Nia"],
  ["2:09:53", "너라는 계절 - 스무살"],
  ["2:12:35", "푸르른 계절도 내겐 의미 없어요 - 정승환"],
  ["2:17:54", "나는 너라서 - 백호"],
];

it.each(["markdown", "plain inline", "plain lines"])("imports all numbered songs from a %s list", async format => {
  await render({ ...track, duration: 8300 });
  const text = numberedSongs.map(([clock, title], index) => {
    const seconds = clock.split(":").reduce((total, part) => total * 60 + Number(part), 0);
    const number = format === "markdown" && index === 0 ? String.raw`1\.` : `${index + 1}.`;
    const timestamp = format === "markdown"
      ? String.raw`[${clock}](https://www.youtube.com/watch?v=O_YSxlK5gYM\&t=${seconds}s${index === 21 ? "\\&pp=extra" : ""})`
      : clock;
    return `${number} ${title} ${timestamp}`;
  }).join(format === "markdown" ? "  " : format === "plain lines" ? "\n" : " ");

  await extract(text);

  expect(notify).toHaveBeenLastCalledWith("마커 42개를 편집 목록에 추가했어요.");
  expect(markerNames()).toEqual(numberedSongs.map(([, title]) => title));
  expect([...container.querySelectorAll<HTMLInputElement>('input[aria-label$="번 마커 시간"]')].map(input => input.value))
    .toEqual(numberedSongs.map(([clock]) => clock.length === 5 ? `00:${clock}` : `0${clock}`));
  expect(container.querySelector("textarea")).toBeNull();
});
