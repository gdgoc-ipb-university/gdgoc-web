"use client";

import { useCallback, useRef, useState, type ReactNode, type Ref } from "react";
import { flushSync } from "react-dom";
import { Button, ComboBox, FieldError, Input, Label, ListBox, ListBoxItem, Popover, Text } from "react-aria-components/ComboBox";
import { Group } from "react-aria-components/Group";
import { PixelIcon, type PixelIconName } from "./pixel-icons";

/**
 * One choice: `id` is what is saved, `label` what is shown and typed, `detail` a quieter second line. `detailIcon` goes
 * before the detail, and `detailLabel` is read before it by screen readers only, such as "Discord:" before a username.
 */
export type SearchOption = { id: string; label: string; detail?: string; detailIcon?: PixelIconName; detailLabel?: string };

/**
 * `field` is the dashboard's field, like the shared `Select`. `onboarding` is the onboarding form's larger field, without
 * the search icon (#235).
 */
const looks = {
  field: {
    root: "search-select app-field", mark: <span className="field-required" aria-hidden="true">*</span>, control: "search-select-control", search: true,
    clear: "search-select-clear", toggle: "search-select-toggle", hint: "field-hint", error: "field-error", popover: "select-popover search-select-popover",
    list: "select-list", option: "select-option", text: "search-select-text", note: "search-select-note", icon: 18,
  },
  onboarding: {
    root: "search-select onboard-combobox", mark: <span aria-hidden="true"> *</span>, control: "onboard-combo-control", search: false,
    clear: "onboard-combo-trigger", toggle: "onboard-combo-trigger", hint: "onboard-hint", error: "onboard-field-error", popover: "onboard-combo-popover",
    list: "onboard-combo-list", option: "onboard-combo-option", text: "onboard-combo-text", note: "onboard-combo-empty", icon: 24,
  },
};

type Props = {
  /** Set on the input, so a `#id` link or focus call lands on the control. */
  id?: string;
  label: ReactNode;
  /** Keeps the label for screen readers only, where a heading or the page already names the control. */
  hideLabel?: boolean;
  /** What is typed. The caller owns it, so it can search the server with it. */
  search: string;
  onSearchChange: (search: string) => void;
  /** The choices that match `search`; `undefined` while they load. */
  options: readonly SearchOption[] | undefined;
  /** The chosen option, or `null`. A picker that adds what is chosen and starts over keeps it `null`. */
  value: SearchOption | null;
  onChange: (option: SearchOption | null) => void;
  /** Below this many characters nothing is searched, and the list says so. */
  minSearch?: number;
  placeholder?: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  /** Submits the chosen `id` with a surrounding form. */
  name?: string;
  /** Shown when nothing matches. */
  emptyText?: string;
  /** Keeps what was typed even when it is not one of the choices, e.g. a school missing from the list. */
  allowsCustomValue?: boolean;
  /** `focus` opens the list as soon as the field is focused, for short lists worth browsing. */
  menuTrigger?: "input" | "focus";
  className?: string;
  look?: keyof typeof looks;
  /** For the form around it, e.g. to move focus to the field. */
  inputRef?: Ref<HTMLInputElement>;
  enterKeyHint?: "search" | "next" | "done";
  maxLength?: number;
  autoCapitalize?: "off" | "words" | "sentences";
};

function setRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

/** Resolves once nothing around an element is moving it any more, such as a dialog sliding in; null when nothing is. */
function settled(element: Element | null) {
  const moves: Promise<unknown>[] = [];
  for (let each = element; each; each = each.parentElement) {
    // jsdom has no animations.
    for (const animation of each.getAnimations?.() ?? []) if (animation.effect?.getComputedTiming().endTime !== Infinity) moves.push(animation.finished);
  }
  return moves.length ? Promise.allSettled(moves) : null;
}

/** Where the list stands, said once for the list and once for screen readers. */
export function searchNote({ search, options, minSearch = 0, emptyText = "Tidak ada yang cocok." }: Pick<Props, "search" | "options" | "minSearch" | "emptyText">) {
  const typed = search.trim().length;
  if (typed < minSearch) return { text: `Ketik minimal ${minSearch} huruf untuk mencari.`, busy: false };
  if (options === undefined) return { text: "Mencari…", busy: true };
  if (!options.length) return { text: emptyText, busy: false };
  return { text: `${options.length} pilihan.`, busy: false };
}

/**
 * The one searchable select of the site: type to narrow the choices, from a list on the page or from the server, then
 * pick one with the keyboard, mouse or touch (React Aria combobox). It shows when it is searching, when nothing
 * matches, and when too little is typed, and it clears with one button. It looks like the shared `Select`.
 */
export function SearchableSelect({
  id, label, hideLabel = false, search, onSearchChange, options, value, onChange, minSearch = 0, placeholder = "Ketik untuk mencari",
  hint, error, required, disabled, name, emptyText, allowsCustomValue = false, menuTrigger = "input", className = "",
  look: lookName = "field", inputRef, enterKeyHint = "search", maxLength, autoCapitalize,
}: Props) {
  const look = looks[lookName];
  const input = useRef<HTMLInputElement | null>(null);
  const attach = useCallback((node: HTMLInputElement | null) => { input.current = node; setRef(inputRef, node); }, [inputRef]);
  // React Aria places the list when it opens, and not again when the field moves. Opened while its dialog still slides in,
  // the list would end up over the field, so it is placed once more after that: off and on again is what asks for it.
  const [placing, setPlacing] = useState(true);
  const placeAgain = (open: boolean) => {
    if (open) void settled(input.current)?.then(() => { flushSync(() => setPlacing(false)); setPlacing(true); });
  };
  const ready = search.trim().length >= minSearch;
  const shown = ready ? options ?? [] : [];
  // The chosen option stays in the list while its label is what is typed, so the combobox keeps showing it.
  const items = value && !shown.some((option) => option.id === value.id) && search === value.label ? [value, ...shown] : shown;
  const note = searchNote({ search, options, minSearch, emptyText });
  const clear = () => { onSearchChange(""); if (value) onChange(null); input.current?.focus(); };
  // With both the text and the choice in the caller's hands, React Aria leaves the text alone on a pick: it becomes the
  // picked label here. Typing something else drops the choice, unless any text may stand as the value.
  const type = (text: string) => { onSearchChange(text); if (value && text !== value.label && !allowsCustomValue) onChange(null); };
  const pick = (key: string | number | null) => {
    const option = key === null ? null : items.find((item) => item.id === key) ?? null;
    if (option) onSearchChange(option.label);
    onChange(option);
  };
  return <ComboBox<SearchOption>
    className={`${look.root} ${className}`.trim()} items={items}
    inputValue={search} onInputChange={type}
    value={value?.id ?? null} onChange={pick}
    allowsCustomValue={allowsCustomValue} allowsEmptyCollection onOpenChange={placeAgain} menuTrigger={menuTrigger} formValue="key" name={name}
    isRequired={required} isDisabled={disabled} isInvalid={Boolean(error)} validationBehavior="aria"
  >
    <Label className={hideLabel ? "sr-only" : undefined}>{label}{required && look.mark}</Label>
    {/* A Group, so the list lines up with the whole field, search icon included, rather than with the input. */}
    <Group className={look.control} role="presentation">
      {look.search && <PixelIcon name="search" size={18} className="search-select-icon" />}
      <Input id={id} ref={attach} placeholder={placeholder} autoComplete="off" spellCheck={false}
        enterKeyHint={enterKeyHint} maxLength={maxLength} autoCapitalize={autoCapitalize} />
      {(search || value) && !disabled && <button type="button" className={look.clear} aria-label="Kosongkan pencarian"
        onMouseDown={(event) => event.preventDefault()} onClick={clear}><PixelIcon name="close" size={look.icon} /></button>}
      <Button className={look.toggle} aria-label="Tampilkan pilihan"><PixelIcon name="chevron-down" size={look.icon} /></Button>
    </Group>
    {hint && <Text slot="description" className={look.hint}>{hint}</Text>}
    <FieldError className={look.error}>{error}</FieldError>
    <Popover className={look.popover} offset={6} shouldUpdatePosition={placing} data-lenis-prevent>
      {/* Inside the popover, which stays visible to screen readers while the rest of the page is hidden from them. */}
      <span className="sr-only" role="status">{note.text}</span>
      <ListBox<SearchOption> className={look.list}
        renderEmptyState={() => <p className={look.note}>{note.busy && <span className="status-dot" aria-hidden="true" />}{note.text}</p>}>
        {(option) => <ListBoxItem id={option.id} textValue={option.label} className={look.option}>{({ isSelected }) => <>
          <span className={look.text}><Text slot="label">{option.label}</Text>{option.detail && <Text slot="description" elementType="small">
            {option.detailIcon && <PixelIcon name={option.detailIcon} size={12} />}{option.detailLabel && <span className="sr-only">{option.detailLabel} </span>}{option.detail}
          </Text>}</span>
          {isSelected && <PixelIcon name="check" size={look.icon} />}
        </>}</ListBoxItem>}
      </ListBox>
    </Popover>
  </ComboBox>;
}

/** The options of a list kept on the page that match `search`, by label or detail, at most `limit` of them. */
export function filterOptions<T extends SearchOption>(options: readonly T[], search: string, limit = 50): T[] {
  const needle = search.trim().toLocaleLowerCase("id");
  const found = needle ? options.filter((option) => `${option.label} ${option.detail ?? ""}`.toLocaleLowerCase("id").includes(needle)) : options;
  return found.slice(0, limit);
}
