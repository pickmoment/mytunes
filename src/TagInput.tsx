import { useEffect, useId, useMemo, useRef, useState } from "react";
import { completeTag, suggestTags } from "./tag-completion";
import { tagKey } from "./tags";
type Props = {
  id: string;
  options: string[];
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  maxLength?: number;
};
export default function TagInput({
  id,
  options,
  name,
  value,
  defaultValue = "",
  onChange,
  placeholder,
  disabled,
  required,
  maxLength = 1000,
}: Props) {
  const [draft, setDraft] = useState(defaultValue);
  const text = value ?? draft;
  const [caret, setCaret] = useState(text.length);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const listId = useId();
  const suggestions = useMemo(
    () =>
      suggestTags(options, text, caret).filter(
        (tag) => completeTag(text, caret, tag).value.length <= maxLength,
      ),
    [options, text, caret, maxLength],
  );
  const visible = open && !disabled && suggestions.length > 0;
  const selected = Math.min(active, suggestions.length - 1);
  useEffect(() => setActive(0), [text, caret, options]);
  useEffect(() => {
    if (visible)
      document
        .getElementById(`${listId}-${selected}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [visible, selected, listId]);
  function change(next: string) {
    if (value === undefined) setDraft(next);
    onChange?.(next);
  }
  function choose(tag: string) {
    const next = completeTag(text, caret, tag);
    change(next.value);
    setCaret(next.caret);
    setOpen(false);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(next.caret, next.caret);
    });
  }
  return (
    <div className="tag-input">
      <input
        ref={input}
        id={id}
        name={name}
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        maxLength={maxLength}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={visible ? listId : undefined}
        aria-activedescendant={visible ? `${listId}-${selected}` : undefined}
        onFocus={(event) => {
          setCaret(event.currentTarget.selectionStart ?? text.length);
          setOpen(true);
        }}
        onClick={(event) => {
          setCaret(event.currentTarget.selectionStart ?? text.length);
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onSelect={(event) =>
          setCaret(event.currentTarget.selectionStart ?? text.length)
        }
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onChange={(event) => {
          change(event.target.value);
          setCaret(event.target.selectionStart ?? event.target.value.length);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (
            composing.current ||
            event.nativeEvent.isComposing ||
            event.keyCode === 229
          ) {
            event.stopPropagation();
            return;
          }
          if (
            (event.key === "ArrowDown" || event.key === "ArrowUp") &&
            suggestions.length
          ) {
            event.preventDefault();
            event.stopPropagation();
            const delta = event.key === "ArrowDown" ? 1 : -1;
            setActive(
              visible
                ? (selected + delta + suggestions.length) % suggestions.length
                : delta > 0
                  ? 0
                  : suggestions.length - 1,
            );
            setOpen(true);
          } else if (event.key === "Enter" && visible) {
            event.preventDefault();
            event.stopPropagation();
            choose(suggestions[selected]);
          } else if (event.key === "Escape" && visible) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {visible && (
        <div className="tag-suggestions">
          <div className="tag-suggestions-heading" aria-hidden="true">
            <span>기존 태그</span>
            <small>↑↓ 선택 · Enter 추가</small>
          </div>
          <ul id={listId} role="listbox" aria-label="기존 태그 추천">
            {suggestions.map((tag, index) => (
              <li
                key={tagKey(tag)}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === selected}
                onPointerDown={(event) => event.preventDefault()}
                onPointerMove={() => setActive(index)}
                onClick={() => choose(tag)}
              >
                <span aria-hidden="true">#</span>
                {tag}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
