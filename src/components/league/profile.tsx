"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation } from "@/lib/backend/hooks";
import { record } from "@/lib/visits";
import { I18nProvider } from "react-aria-components/I18nProvider";
import { api } from "@/lib/backend/api";
import { Arrow } from "@/components/icons";
import { campusOptions, loadCampusOptions, loadSchoolOptions, schoolProgramOptions, studyProgramOptions, type EducationOption } from "@/lib/education-options";
import { readableError } from "@/lib/draft-session";
import { mainHref } from "gdgoc-api/packages/shared/src/lib/league";
import { normalizeParticipant, validateParticipant, type ParticipantErrors, type ParticipantValues } from "gdgoc-api/packages/shared/src/lib/league-participant";
import { educationLabels, institutionKindLabels, institutionKinds, onboardingLimits, type InstitutionKind } from "gdgoc-api/packages/shared/src/lib/onboarding";
import { EducationCombobox } from "../onboarding/education-combobox";

type Field = keyof ParticipantValues;
const fields: Field[] = ["fullName", "institutionKind", "campus", "studyProgram"];
const required = <span className="field-required" aria-hidden="true">*</span>;

/** Field errors the server sent with a refusal (`fields` on a VALIDATION error), if any. */
function serverErrors(cause: unknown): ParticipantErrors | null {
  const data = cause && typeof cause === "object" && "data" in cause ? cause.data : null;
  return data && typeof data === "object" && "fields" in data && data.fields && typeof data.fields === "object" ? data.fields as ParticipantErrors : null;
}

/**
 * The Tech League participant profile on the league's Daftar (#458, PRD 8.2): name, level, campus or school, and study
 * program or major, with onboarding's pickers and rules. It saves only the participant profile, never a member profile,
 * and asks nothing about Instagram or where the participant lives (D5). `fromMember` says the values come from the
 * member's member profile, for them to confirm. Daftar shows the team area once `league.mine` sees the saved profile.
 */
export function ParticipantProfileForm({ initial, fromMember = false, submitLabel, onSaved, onCancel }: {
  initial: ParticipantValues; fromMember?: boolean; submitLabel: string; onSaved?: () => void; onCancel?: () => void;
}) {
  const save = useMutation(api.league.saveProfile);
  const [values, setValues] = useState<ParticipantValues>(initial);
  const [lists, setLists] = useState<Record<InstitutionKind, EducationOption[]>>({ campus: campusOptions, school: [] });
  const [wantsLists, setWantsLists] = useState(false);
  const [errors, setErrors] = useState<ParticipantErrors>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fullName = useRef<HTMLInputElement>(null);
  const kindChoice = useRef<HTMLInputElement>(null);
  const campus = useRef<HTMLInputElement>(null);
  const studyProgram = useRef<HTMLInputElement>(null);
  const kind = values.institutionKind;
  const labels = educationLabels(kind);

  // The national campus list and the school list are long, so they load once the participant reaches the fields.
  useEffect(() => {
    if (!wantsLists || !kind || (kind === "campus" ? lists.campus.length > campusOptions.length : lists.school.length)) return;
    let live = true;
    (kind === "campus" ? loadCampusOptions() : loadSchoolOptions()).then((options) => { if (live) setLists((current) => ({ ...current, [kind]: options })); }).catch(() => {});
    return () => { live = false; };
  }, [wantsLists, kind, lists]);

  function update(field: Exclude<Field, "institutionKind">, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setError("");
  }

  /** Switching between campus and school clears both answers, which belong to the other list, unless it goes back. */
  function chooseKind(next: InstitutionKind) {
    if (next === kind) return;
    const back = next === initial.institutionKind;
    setValues((current) => ({ ...current, institutionKind: next, campus: back ? initial.campus : "", studyProgram: back ? initial.studyProgram : "" }));
    setErrors((current) => ({ ...current, institutionKind: undefined, campus: undefined, studyProgram: undefined }));
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const found = validateParticipant(values);
    setErrors(found); setError("");
    const first = fields.find((field) => found[field]);
    const institutionKind = values.institutionKind;
    if (first || !institutionKind) { if (first) ({ fullName, institutionKind: kindChoice, campus, studyProgram })[first].current?.focus(); return; }
    const clean = normalizeParticipant(values);
    setBusy(true);
    try {
      await save({ fullName: clean.fullName, institutionKind, campus: clean.campus, studyProgram: clean.studyProgram });
      record("participant_profile_saved");
      setValues(clean);
      onSaved?.();
    } catch (cause) {
      setErrors(serverErrors(cause) ?? {});
      setError(readableError(cause));
    } finally { setBusy(false); }
  }

  const fieldId = (field: Field, part = "") => `league-profile-${field}${part}`;
  const described = (field: Field, hint?: boolean) => [hint ? fieldId(field, "-hint") : "", errors[field] ? fieldId(field, "-error") : ""].filter(Boolean).join(" ") || undefined;
  const fieldError = (field: Field) => errors[field] && <p className="field-error" id={fieldId(field, "-error")}>{errors[field]}</p>;

  return <I18nProvider locale="id-ID"><form className="league-profile-form" onSubmit={(event) => void submit(event)} noValidate aria-busy={busy} onKeyDown={(event) => {
    if (event.target === campus.current && event.key === "Enter" && !event.defaultPrevented && !event.nativeEvent.isComposing) { event.preventDefault(); studyProgram.current?.focus(); }
  }}>
    <fieldset disabled={busy}>
      <div className="app-field"><label htmlFor={fieldId("fullName")}>Nama lengkap {required}</label>
        <input id={fieldId("fullName")} ref={fullName} name="name" autoComplete="name" autoCapitalize="words" enterKeyHint="next" maxLength={onboardingLimits.fullName} required value={values.fullName} onChange={(event) => update("fullName", event.target.value)} aria-invalid={Boolean(errors.fullName)} aria-describedby={described("fullName", true)} />
        <p className="field-hint" id={fieldId("fullName", "-hint")}>Dipakai di tim, tanda terima, dan sertifikat. Tulis nama lengkap dengan ejaan yang benar.</p>
        {fieldError("fullName")}</div>
      <fieldset className="league-track-field" aria-describedby={described("institutionKind")}>
        <legend>Saat ini kamu {required}</legend>
        <div className="league-tracks league-levels">{institutionKinds.map((option, index) => <label className="league-track" key={option}>
          <input ref={index === 0 ? kindChoice : undefined} type="radio" name={fieldId("institutionKind")} checked={kind === option} onChange={() => chooseKind(option)} />
          <span>{institutionKindLabels[option]}</span>
        </label>)}</div>
        {fieldError("institutionKind")}
      </fieldset>
      {kind && <div className="league-profile-education" onFocus={() => setWantsLists(true)}>
        <EducationCombobox appearance="field" key={`institution-${kind}`} id={fieldId("campus")} label={labels.institution} options={lists[kind].length ? lists[kind] : kind === "campus" ? campusOptions : []} inputRef={campus} value={values.campus} onChange={(value) => update("campus", value)} error={errors.campus} disabled={busy} enterKeyHint="next" hint={kind === "school" ? "Cari nama atau kotanya, misalnya “SMKN 1 Bogor”. Belum ada? Ketik nama lengkapnya." : undefined} />
        <EducationCombobox appearance="field" key={`program-${kind}`} id={fieldId("studyProgram")} label={labels.program} options={kind === "school" ? schoolProgramOptions : studyProgramOptions} inputRef={studyProgram} value={values.studyProgram} onChange={(value) => update("studyProgram", value)} error={errors.studyProgram} disabled={busy} enterKeyHint="done" />
      </div>}
      {fromMember && <p className="field-hint">Diisi dari profil member-mu. Mengubahnya di sini tidak mengubah profil member-mu.</p>}
      <p className="app-small">Dengan menyimpan, kamu menyetujui <a href={mainHref("/ketentuan")}>Syarat Penggunaan</a>. Cara kami memakai profil ini ada di <a href={mainHref("/privasi")}>Privasi</a>.</p>
      <div className="league-actions">
        <button type="submit" className="button button-blue">{busy ? "Menyimpan…" : submitLabel} <Arrow /></button>
        {onCancel && <button type="button" className="text-button" onClick={onCancel}>Batal</button>}
      </div>
    </fieldset>
    {error && <p className="field-error" role="alert">{error}</p>}
  </form></I18nProvider>;
}
