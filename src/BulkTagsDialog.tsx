import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { LoaderCircle, Tag } from "lucide-react";
import { Dialog } from "./ui";
import TagInput from "./TagInput";
import { normalizeTags, tagKey } from "./tags";
import type { Track } from "./types";
import type { Library } from "./useLibrary";

interface BulkTagsDialogProps {
  open: boolean;
  selectedTracks: Track[];
  tagSuggestions: string[];
  updateTags: Library["updateTags"];
  notify: (message: string) => void;
  closeModal: () => void;
}

export default function BulkTagsDialog({
  open,
  selectedTracks,
  tagSuggestions,
  updateTags,
  notify,
  closeModal,
}: BulkTagsDialogProps) {
  const [tagDraft, setTagDraft] = useState("");
  const [tagAction, setTagAction] = useState<"add" | "remove">("add");
  const [tagSaving, setTagSaving] = useState(false);
  const tagWriteBusy = useRef(false);
  async function saveSelectedTags(event: FormEvent) {
    event.preventDefault();
    const tags = normalizeTags(tagDraft);
    if (!tags.length || tagWriteBusy.current) return;
    tagWriteBusy.current = true;
    setTagSaving(true);
    try {
      const count = await updateTags(selectedTracks.map((track) => track.id), tags, tagAction);
      closeModal();
      setTagDraft("");
      notify(`${count}곡의 태그를 ${tagAction === "add" ? "추가" : "제거"}했어요.`);
    } catch {
      notify("일부 곡의 태그를 저장하지 못했습니다. 완료된 변경은 유지되니 다시 시도해 주세요.");
    } finally {
      tagWriteBusy.current = false;
      setTagSaving(false);
    }
  }
  useEffect(() => {
    if (open) { setTagDraft(""); setTagAction("add"); }
  }, [open]);
  if (!open) return null;
  return (
    <Dialog
      title={`${selectedTracks.length}곡의 태그 정리`}
      eyebrow="YOUR OWN LABELS"
      close={closeModal}
    >
      <p className="dialog-description">
        장르와 별도로 나만의 분류를 붙이고, 태그로 음악을 찾아보세요.
      </p>
      <form onSubmit={(event) => void saveSelectedTags(event)}>
        <div className="form-label">
          <label htmlFor="bulk-tag-input">태그</label>
          <TagInput
            id="bulk-tag-input"
            options={tagSuggestions}
            required
            value={tagDraft}
            onChange={setTagDraft}
            placeholder="쉼표로 구분: 드라이브, 잔잔한"
            disabled={tagSaving}
            maxLength={1000}
          />
        </div>
        <label className="form-label">
          적용 방법
          <select
            value={tagAction}
            onChange={(event) =>
              setTagAction(event.target.value as "add" | "remove")
            }
            disabled={tagSaving}
          >
            <option value="add">기존 태그에 추가</option>
            <option value="remove">입력한 태그만 제거</option>
          </select>
        </label>
        <div className="tag-draft">
          {normalizeTags(tagDraft).map((tag) => (
            <span key={tagKey(tag)}>#{tag}</span>
          ))}
        </div>
        <button
          className="primary full-width"
          disabled={
            tagSaving ||
            !selectedTracks.length ||
            !normalizeTags(tagDraft).length
          }
        >
          {tagSaving ? (
            <LoaderCircle size={16} className="spin" />
          ) : (
            <Tag size={16} />
          )}
          선택한 곡에 적용
        </button>
      </form>
    </Dialog>
  );
}
