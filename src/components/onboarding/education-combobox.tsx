"use client";

import { useMemo, type Ref } from "react";
import { searchEducation, type EducationOption } from "@/lib/education-options";
import { SearchableSelect, type SearchOption } from "../searchable-select";

type Props = {
  id: string; label: string; value: string; onChange: (value: string) => void;
  options: EducationOption[]; error?: string; disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>; enterKeyHint: "next" | "done";
  /** Shown under the field; defaults to the note that unlisted names are fine. */
  hint?: string;
  /** `field` draws it as a dashboard field, like the shared Select, for the profile forms (#235). */
  appearance?: "onboarding" | "field";
};

/** How many matches the list shows at once; typing narrows a list of thousands down to these. */
const shown = 50;

const toOption = (option: EducationOption): SearchOption => ({ id: option.name, label: option.name, detail: option.detail });

/**
 * A campus, school or study program: suggestions from a list of thousands, and any name typed that is not on it (#683,
 * on `SearchableSelect`). The value is the name as typed or picked.
 */
export function EducationCombobox({ id, label, value, onChange, options, error, disabled, inputRef, enterKeyHint, hint, appearance = "onboarding" }: Props) {
  // The list is filtered here, so only the best `shown` matches are ever rendered.
  const items = useMemo(() => searchEducation(options, value, shown).map(toOption), [options, value]);
  const selected = useMemo(() => { const found = options.find((option) => option.name === value); return found ? toOption(found) : null; }, [options, value]);
  return <SearchableSelect look={appearance} id={id} name={id} label={label} search={value} onSearchChange={onChange}
    options={items} value={selected} onChange={(option) => { if (option) onChange(option.label); }}
    allowsCustomValue menuTrigger="focus" required disabled={disabled} error={error}
    inputRef={inputRef} enterKeyHint={enterKeyHint} maxLength={150} autoCapitalize="words"
    placeholder={`Cari atau ketik ${label.toLowerCase()}`} hint={hint ?? "Belum ada di daftar? Ketik nama lengkapnya."}
    emptyText="Tidak ada saran yang cocok. Nama yang kamu ketik tetap bisa dipakai." />;
}
