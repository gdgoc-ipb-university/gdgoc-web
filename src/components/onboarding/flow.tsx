"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useBackendAuth, useMutation, useQuery } from "@/lib/backend/hooks";
import { I18nProvider } from "react-aria-components/I18nProvider";
import { api, type Answer } from "@/lib/backend/api";
import { authClient } from "@/lib/auth-client";
import { forgetNavViewer } from "@/lib/nav-viewer";
import { communityLinks, whatsappGroupOpen } from "gdgoc-api/packages/shared/src/lib/community";
import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";
import { admission, closedMessage, joinPathFrom, oprecClosed } from "gdgoc-api/packages/shared/src/lib/member-oprec";
import { teamRegistrationClosed, teamRegistrationState, techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { dayLabel } from "gdgoc-api/packages/shared/src/lib/schedule";
import { campusOptions, loadCampusOptions, loadSchoolOptions, schoolProgramOptions, studyProgramOptions, type EducationOption } from "@/lib/education-options";
import { techSupportHelpKinds, techSupportResponseDays } from "gdgoc-api/packages/shared/src/lib/tech-support-request";
import { readableError } from "@/lib/draft-session";
import { communityStep, educationLabels, finalStep, instagramStep, institutionKindLabels, institutionKinds, normalizeOnboarding, onboardingDestination, onboardingSteps, resumeStep, stepAfter, stepBefore, techSupportRequestPath, validateOnboarding, type InstitutionKind, type OnboardingErrors, type OnboardingStep, type OnboardingValues } from "gdgoc-api/packages/shared/src/lib/onboarding";
import { Arrow } from "../icons";
import { BrandLogo } from "../brand-logo";
import { EducationCombobox } from "./education-combobox";
import { OnboardingArtwork } from "./artwork";
import { PixelIcon } from "../pixel-icons";
import { DiscordOnboardingCard } from "../discord-link";
import { MotionSwitch } from "../motion-switch";
import { useNow } from "../dashboard/shared";

/** What the screens read of a saved profile. */
export type Profile = Pick<Answer<typeof api.members.saveStep>, "fullName" | "institutionKind" | "campus" | "studyProgram" | "instagram" | "nextStep" | "revision" | "completedAt">;
type SaveStep = (args: { step: OnboardingStep; revision: number; values: OnboardingValues }) => Promise<Profile>;
// Per screen, in the order of `onboardingSteps`. Membership is open to SMA and SMK students too, so screen 2 asks for either.
const stepLabels = ["Kenalan", "Sekolah/kampus", "Instagram", "Komunitas", "Jadi member", "Tech Support"];
const headings = ["Kenalan dulu, yuk.", "Dari sekolah atau\nkampus mana?", "Follow & pasang\ntwibbon.", "Gabung ke\nkomunitas.", "Jadi member\nGDGoC IPB.", "Punya target\nlomba?"];
const descriptions = [
  "Selamat datang di GDGoC IPB. Mulai dari nama yang ingin kamu pakai di komunitas.",
  "Mahasiswa dari kampus mana pun dan siswa SMA/SMK bisa bergabung. Apa pun jurusanmu, kamu bisa belajar teknologi di sini.",
  "Syarat jadi member: follow Instagram @gdgoc.ipb dan pasang twibbon di feed. Tulis username Instagram-mu supaya core team bisa mengeceknya.",
  whatsappGroupOpen
    ? "Grup WhatsApp dan server Discord GDGoC IPB dipakai bersama untuk kabar kegiatan, teman diskusi, dan ajakan belajar bareng. Gabung ke keduanya, atau salah satu dulu."
    : "Server Discord GDGoC IPB dipakai untuk kabar kegiatan, teman diskusi, dan ajakan belajar bareng. Hubungkan akunmu, atau lewati dulu.",
  "Gabung sebagai member di halaman resmi GDGoC IPB. Temukan kegiatan dan daftar acara lewat Google Developer Groups.",
  `Member bisa minta Tech Support: GDGoC IPB mencarikan mentor dan mendampingimu untuk lomba teknologi, AI, dan web dev di luar komunitas. Dibalas paling lama ${techSupportResponseDays} hari kerja.`,
];

export function OnboardingPage() {
  const { isLoading, isAuthenticated } = useBackendAuth();
  const viewer = useQuery(api.auth.viewer, isAuthenticated ? {} : "skip");
  const profile = useQuery(api.members.profile, isAuthenticated ? {} : "skip");
  // An accepted program participant (e.g. Catalyst) is greeted with their program and role on the first screen.
  const invitation = useQuery(api.cohorts.myInvitation, isAuthenticated ? {} : "skip");
  // Whether a new member may finish the kenalan now (#464); the server checks again on the last screen.
  const oprec = useQuery(api.memberOprec.status, {});
  const saveStep = useMutation(api.members.saveStep);
  const router = useRouter();
  const params = useSearchParams();
  const now = useNow();
  const destination = onboardingDestination(params.get("next"), params.get("undangan"));
  // Tech League's Daftar and invite links come with next=league: its one way in while the oprec is closed.
  const via = joinPathFrom(params.get("next"));
  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace("/dashboard");
    else if (profile?.completedAt) router.replace(destination);
  }, [isLoading, isAuthenticated, profile?.completedAt, router, destination]);
  if (isLoading || !isAuthenticated || !viewer || profile === undefined || profile?.completedAt || oprec === undefined) {
    return <main id="main" className="onboard-loading" role="status">Menyiapkan ruang untukmu…</main>;
  }
  if (!viewer.owner && !admission({ open: oprec.open, via, now, leagueEarly: oprec.leagueOpenEarly })) {
    return <OnboardingClosed viewer={viewer} message={oprec.message} league={teamRegistrationState(now, oprec.leagueOpenEarly)} fromLeague={via === "league"} />;
  }
  const save: SaveStep = (args) => saveStep({ ...args, ...(via ? { via } : {}) });
  return <OnboardingFlow key={viewer.id} viewer={viewer} profile={profile} save={save} invitation={invitation ?? null} onComplete={(target) => router.replace(target ?? destination)} finishLabel={via === "league" ? "Selesai, ke Tech League" : undefined}
    discord={<DiscordOnboardingCard />} startOnCommunity={params.has("discord")} />;
}

/** Signs out from onboarding; `busy` blocks it while a screen is saving. */
function useSignOut(busy = false) {
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    if (busy) return;
    setLeaving(true); setError("");
    try { const result = await authClient.signOut(); if (result.error) throw result.error; forgetNavViewer(); }
    catch { setError("Belum bisa keluar. Periksa koneksi, lalu coba lagi."); }
    finally { setLeaving(false); }
  }
  return { leaving, error, setError, signOut };
}

function OnboardingHeader({ onSignOut, disabled, leaving }: { onSignOut: () => void; disabled: boolean; leaving: boolean }) {
  return <header className="onboard-header"><Link href="/" aria-label="GDGoC IPB — beranda"><BrandLogo preload /></Link><button className="onboard-exit" onClick={onSignOut} disabled={disabled}>{leaving ? "Sebentar…" : "Keluar akun"}</button></header>;
}

function OnboardingFooter({ email }: { email: string }) {
  return <footer className="onboard-footer"><span>Masuk sebagai <strong>{email}</strong></span><MotionSwitch /><span className="onboard-footer-links"><Link href="/privasi">Privasi</Link><Link href="/ketentuan">Syarat</Link></span></footer>;
}

/**
 * What a new account sees while the member oprec is closed (#464), instead of the form: the owners' message and where
 * the next batch is announced. Signing out stays. During Tech League's team registration it points to the league's
 * Daftar, whose way in stays open; someone who came from the league outside it is told when it opens or that it closed.
 */
export function OnboardingClosed({ viewer, message, league, fromLeague = false }: {
  viewer: { email: string }; message: string | null;
  /** Tech League's team registration now (`teamRegistrationState`), and whether the visitor came from its Daftar or an invite. */
  league: "upcoming" | "open" | "closed"; fromLeague?: boolean;
}) {
  const { leaving, error, signOut } = useSignOut();
  return <I18nProvider locale="id-ID"><div className="onboard-page">
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <OnboardingHeader onSignOut={() => void signOut()} disabled={leaving} leaving={leaving} />
    <main id="main" className="onboard-layout">
      <OnboardingArtwork step={communityStep} />
      <div className="onboard-content">
        <section className="onboard-step onboard-closed" aria-labelledby="onboard-title">
          <p className="onboard-step-counter">OPREC MEMBER <span>DITUTUP</span></p>
          <h1 id="onboard-title">{oprecClosed.title}.</h1>
          <p className="onboard-description">{closedMessage(message)}</p>
          <ul className="onboard-closed-links">
            <li className="onboard-invitation"><div className="onboard-invite-icon instagram-icon" aria-hidden="true"><PixelIcon name="megaphone" size={24} /></div><div><strong>Instagram @gdgoc.ipb</strong><p>Pengumuman batch berikutnya dan kegiatan komunitas.</p></div><a className="button onboard-external" href={communityLinks.instagram} target="_blank" rel="noopener noreferrer">Follow @gdgoc.ipb <Arrow external /><span className="sr-only"> (buka tab baru)</span></a></li>
            <li className="onboard-invitation"><div className="onboard-invite-icon discord-icon" aria-hidden="true"><PixelIcon name="discord" size={24} /></div><div><strong>Server Discord GDGoC IPB</strong><p>Terbuka untuk siapa saja: ngobrol, info lomba, dan cari teman belajar.</p></div><a className="button onboard-external" href={communityLinks.discord} target="_blank" rel="noopener noreferrer">Gabung server Discord <Arrow external /><span className="sr-only"> (buka tab baru)</span></a></li>
          </ul>
          {league === "open" && <p className="onboard-closed-league">Mau ikut Tech League? Pendaftaran tim dibuka sampai {dayLabel(techLeague.registration.closesAt)}. <a href={leagueHref("/daftar")}>Daftar lewat Tech League <Arrow /></a></p>}
          {fromLeague && league === "upcoming" && <p className="onboard-closed-league">Datang dari Tech League? {teamRegistrationClosed.upcoming} Kembali lewat Daftar di halaman Tech League saat itu untuk menyelesaikan perkenalan. <a href={leagueHref("/")}>Lihat Tech League <Arrow /></a></p>}
          {fromLeague && league === "closed" && <p className="onboard-closed-league">{teamRegistrationClosed.closed}</p>}
          {error && <p className="onboard-notice" role="alert">{error}</p>}
          <div className="onboard-actions"><Link className="onboard-back" href="/bergabung"><PixelIcon name="arrow-left" size={24} /> Cara bergabung</Link></div>
        </section>
        <OnboardingFooter email={viewer.email} />
      </div>
    </main>
  </div></I18nProvider>;
}

export function OnboardingFlow({ viewer, profile, save, onComplete, invitation = null, finishLabel = "Selesai, ke Dashboard", discord = null, startOnCommunity = false }: {
  /** The last step's button, which names where onboarding returns to. */
  finishLabel?: string;
  /** The Discord card for the community screen, beside WhatsApp's while the group is open (#242); the page passes it so tests need no backend. */
  discord?: ReactNode;
  /** Back from Discord's consent page: open the community screen again, even for a member who had moved past it. */
  startOnCommunity?: boolean;
  /** Set for an accepted program participant (cohorts.myInvitation): their program and role, shown on the first screen. */
  invitation?: { cohort: string; role: string } | null;
  /** Called once the last screen is saved; `target` is set when the member chose to request Tech Support. */
  viewer: { name: string; email: string }; profile: Profile | null; save: SaveStep; onComplete: (target?: string) => void;
}) {
  const [step, setStep] = useState<OnboardingStep>(() => {
    const saved = resumeStep(profile?.nextStep, profile?.instagram ?? undefined);
    return startOnCommunity && saved > communityStep ? communityStep : saved;
  });
  // A profile saved before the kind was asked had a campus; a new one chooses.
  const [values, setValues] = useState<OnboardingValues>({ fullName: profile?.fullName || viewer.name, campus: profile?.campus ?? "", studyProgram: profile?.studyProgram ?? "", institutionKind: profile?.institutionKind ?? (profile?.campus ? "campus" : undefined), instagram: profile?.instagram ?? "" });
  const [wantsSupport, setWantsSupport] = useState(false);
  const [lists, setLists] = useState<Record<InstitutionKind, EducationOption[]>>({ campus: campusOptions, school: [] });
  const [errors, setErrors] = useState<OnboardingErrors>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { leaving, error: signOutError, signOut } = useSignOut(busy);
  const revision = useRef(profile?.revision ?? 0);
  const inFlight = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const fullName = useRef<HTMLInputElement>(null);
  const campus = useRef<HTMLInputElement>(null);
  const studyProgram = useRef<HTMLInputElement>(null);
  const kindChoice = useRef<HTMLInputElement>(null);
  const instagram = useRef<HTMLInputElement>(null);
  const previousStep = useRef(step);
  const position = onboardingSteps.indexOf(step);
  const kind = values.institutionKind;
  const labels = educationLabels(kind);

  // The national campus list and the school list are long, so they load only when the education screen needs them.
  useEffect(() => {
    if (step !== 2 || !kind || (kind === "campus" ? lists.campus.length > campusOptions.length : lists.school.length)) return;
    let live = true;
    (kind === "campus" ? loadCampusOptions() : loadSchoolOptions()).then((options) => { if (live) setLists((current) => ({ ...current, [kind]: options })); }).catch(() => {});
    return () => { live = false; };
  }, [step, kind, lists]);

  useEffect(() => {
    if (previousStep.current !== step) {
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
      previousStep.current = step;
    }
  }, [step]);

  function update(field: "fullName" | "campus" | "studyProgram" | "instagram", value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setError("");
  }

  /** Switching between campus and school clears the two answers, which belong to the other list. */
  function chooseKind(next: InstitutionKind) {
    if (next === kind) return;
    setValues((current) => ({ ...current, institutionKind: next, campus: "", studyProgram: "" }));
    setErrors({}); setError("");
  }

  async function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const nextErrors = validateOnboarding(values, step, { requireKind: true });
    setErrors(nextErrors); setError("");
    const first = Object.keys(nextErrors)[0] as keyof OnboardingValues | undefined;
    if (first) {
      ({ fullName, campus, studyProgram, institutionKind: kindChoice, instagram })[first].current?.focus();
      return;
    }
    inFlight.current = true; setBusy(true);
    try {
      const clean = normalizeOnboarding(values);
      const saved = await save({ step, revision: revision.current, values: clean });
      revision.current = saved.revision;
      setValues(clean);
      if (saved.completedAt) onComplete(wantsSupport ? techSupportRequestPath : undefined);
      else setStep(stepAfter(step));
    } catch (cause) { setError(readableError(cause)); }
    finally { inFlight.current = false; setBusy(false); }
  }

  return <I18nProvider locale="id-ID"><div className="onboard-page">
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <OnboardingHeader onSignOut={() => { setError(""); void signOut(); }} disabled={busy || leaving} leaving={leaving} />
    <main id="main" className="onboard-layout">
      <OnboardingArtwork step={step} />
      <div className="onboard-content">
        <nav aria-label="Langkah perkenalan"><ol className="onboard-progress">{stepLabels.map((label, index) => <li key={label} aria-current={position === index ? "step" : undefined} data-done={position > index}><span className="onboard-progress-line"/><span className="onboard-progress-label"><b>{position > index ? <PixelIcon name="check" size={12} /> : `0${index + 1}`}</b> <span className="onboard-progress-name">{label}</span></span></li>)}</ol></nav>
        <section className="onboard-step" aria-labelledby="onboard-title" aria-busy={busy}>
          <p className="onboard-step-counter">LANGKAH 0{position + 1} DARI 0{onboardingSteps.length} <span>{step > instagramStep ? "OPSIONAL" : step === instagramStep ? "WAJIB" : "TENTANG KAMU"}</span></p>
          <h1 id="onboard-title" ref={title} tabIndex={-1}>{headings[position]}</h1>
          <p className="onboard-description">{descriptions[position]}{invitation && step === 1 && <> Kamu terdaftar sebagai peserta {invitation.cohort}, peran {invitation.role}.</>}</p>
          <form onSubmit={next} onKeyDown={(event) => {
            // An unhandled mobile Next key moves fields. Pointer submission must
            // still work in browsers that leave focus on the preceding input.
            if (step === 2 && event.target === campus.current && event.key === "Enter" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
              event.preventDefault();
              studyProgram.current?.focus();
            }
          }} noValidate>
            {step === 1 && <div className="onboard-field"><label htmlFor="fullName">Nama kamu <span aria-hidden="true">*</span></label><input id="fullName" ref={fullName} name="name" autoComplete="name" inputMode="text" enterKeyHint="next" autoCapitalize="words" maxLength={120} required disabled={busy} value={values.fullName} onChange={(event) => update("fullName", event.target.value)} aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? "name-hint name-error" : "name-hint"} placeholder="Nama yang ingin kamu pakai"/><p id="name-hint" className="onboard-hint">Kami isi dari akun Google. Kamu boleh menggantinya.</p>{errors.fullName && <p className="onboard-field-error" id="name-error">{errors.fullName}</p>}</div>}
            {step === 2 && <div className="onboard-education">
              <fieldset className="onboard-kind" aria-describedby={errors.institutionKind ? "kind-error" : undefined} aria-invalid={Boolean(errors.institutionKind)}>
                <legend>Saat ini kamu <span aria-hidden="true">*</span></legend>
                <div className="onboard-kind-options">{institutionKinds.map((option, index) => <label key={option} className="onboard-kind-option" data-checked={kind === option}>
                  <input ref={index === 0 ? kindChoice : undefined} type="radio" name="institutionKind" value={option} checked={kind === option} disabled={busy} onChange={() => chooseKind(option)} />
                  <span>{institutionKindLabels[option]}</span><small>{option === "campus" ? "Kampus mana pun, di Bogor atau luar Bogor" : "SMA, MA, SMK, atau MAK"}</small>
                </label>)}</div>
                {errors.institutionKind && <p className="onboard-field-error" id="kind-error">{errors.institutionKind}</p>}
              </fieldset>
              {kind && <>
                <EducationCombobox key={`institution-${kind}`} id="campus" label={labels.institution} options={lists[kind].length ? lists[kind] : kind === "campus" ? campusOptions : []} inputRef={campus} value={values.campus} onChange={(value) => update("campus", value)} error={errors.campus} disabled={busy} enterKeyHint="next" hint={kind === "school" ? "Cari nama atau kotanya, misalnya “SMKN 1 Bogor”. Belum ada? Ketik nama lengkapnya." : undefined}/>
                <EducationCombobox key={`program-${kind}`} id="studyProgram" label={labels.program} options={kind === "school" ? schoolProgramOptions : studyProgramOptions} inputRef={studyProgram} value={values.studyProgram} onChange={(value) => update("studyProgram", value)} error={errors.studyProgram} disabled={busy} enterKeyHint="done"/>
              </>}
            </div>}
            {step === instagramStep && <div className="onboard-instagram">
              <div className="onboard-field"><label htmlFor="instagram">Username Instagram <span aria-hidden="true">*</span></label>
                <div className="onboard-at-field"><span aria-hidden="true">@</span><input id="instagram" ref={instagram} name="instagram" autoComplete="off" inputMode="text" enterKeyHint="done" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={80} required disabled={busy} value={values.instagram ?? ""} onChange={(event) => update("instagram", event.target.value)} aria-invalid={Boolean(errors.instagram)} aria-describedby={errors.instagram ? "instagram-hint instagram-error" : "instagram-hint"} placeholder="usernamekamu"/></div>
                <p id="instagram-hint" className="onboard-hint">Akun yang dipakai untuk follow dan memasang twibbon. Pastikan akunnya publik.</p>{errors.instagram && <p className="onboard-field-error" id="instagram-error">{errors.instagram}</p>}</div>
              <div className="onboard-invitation onboard-requirements"><div className="onboard-invite-icon instagram-icon" aria-hidden="true"><PixelIcon name="check-double" size={24} /></div><div><strong>Syarat member</strong><ol>
                <li>Follow Instagram <b>@gdgoc.ipb</b>.</li>
                <li>Pasang twibbon di feed (bukan story) dan biarkan sampai pendaftaran ditutup 30 November.</li>
              </ol></div>
                <div className="onboard-requirement-links"><a className="button onboard-external" href={communityLinks.instagram} target="_blank" rel="noopener noreferrer">Follow @gdgoc.ipb <Arrow external /><span className="sr-only"> (buka tab baru)</span></a><a className="text-link onboard-twibbon-link" href="/twibbon" target="_blank" rel="noopener">Buat twibbon <Arrow external /><span className="sr-only"> (buka tab baru)</span></a></div>
                <p className="onboard-warning">Core team akan mengecek akun ini. Kalau belum follow @gdgoc.ipb atau twibbon tidak terpasang sampai 30 November, pendaftaranmu bisa dibatalkan.</p></div>
            </div>}
            {step === communityStep && <div className="onboard-community">
              {whatsappGroupOpen && <div className="onboard-invitation"><div className="onboard-invite-icon whatsapp-icon" aria-hidden="true"><PixelIcon name="whatsapp" size={24} /></div><div><strong>Grup WhatsApp GDGoC IPB</strong><p>Kabar kegiatan dan obrolan komunitas dalam satu tempat.</p></div><a className="button onboard-external" href={communityLinks.whatsapp} target="_blank" rel="noopener noreferrer">Gabung grup WhatsApp <Arrow external /><span className="sr-only"> (buka tab baru)</span></a><p className="onboard-external-note">Setelah bergabung, kembali ke halaman ini untuk melanjutkan.</p></div>}
              {discord}
            </div>}
            {step === 5 && <div className="onboard-invitation"><div className="onboard-invite-icon gdg-icon" aria-hidden="true"><PixelIcon name="code" size={24} /></div><div><strong>GDG on Campus IPB University</strong><p>Buka halaman chapter, lalu pilih <b>Join us</b> untuk menjadi member.</p></div><a className="button onboard-external" href={communityLinks.membership} target="_blank" rel="noopener noreferrer">Gabung di GDG Community <Arrow external /><span className="sr-only"> (buka tab baru)</span></a><p className="onboard-external-note">Sudah jadi member? Pilih Lanjut ke langkah terakhir.</p></div>}
            {step === finalStep && <div className="onboard-invitation onboard-support"><div className="onboard-invite-icon support-icon" aria-hidden="true"><PixelIcon name="message-text" size={24} /></div><div><strong>Tech Support GDGoC IPB</strong><p>Bantuan yang bisa kamu minta:</p><ul className="onboard-support-kinds">{techSupportHelpKinds.map((kind) => <li key={kind}>{kind}</li>)}</ul></div>
              <fieldset className="onboard-kind onboard-support-choice"><legend>Mau ajukan sekarang?</legend><div className="onboard-kind-options">
                <label className="onboard-kind-option" data-checked={wantsSupport}><input type="radio" name="techSupport" checked={wantsSupport} disabled={busy} onChange={() => setWantsSupport(true)} /><span>Ya, ajukan setelah ini</span><small>Formulirnya terbuka begitu perkenalan selesai.</small></label>
                <label className="onboard-kind-option" data-checked={!wantsSupport}><input type="radio" name="techSupport" checked={!wantsSupport} disabled={busy} onChange={() => setWantsSupport(false)} /><span>Nanti saja</span><small>Bisa diajukan kapan saja dari menu Tech Support.</small></label>
              </div></fieldset></div>}
            {error && <p className="onboard-notice" role="alert">{error} Isianmu tetap ada di halaman ini.</p>}
            {signOutError && <p className="onboard-notice" role="alert">{signOutError}</p>}
            <div className="onboard-actions">{step > 1 ? <button className="onboard-back" type="button" disabled={busy || leaving} onClick={() => { setErrors({}); setError(""); setStep(stepBefore(step)); }}><PixelIcon name="arrow-left" size={24} /> Kembali</button> : <span className="onboard-time">{onboardingSteps.length} langkah singkat.</span>}<button className="button button-blue" type="submit" disabled={busy || leaving}>{busy ? "Menyimpan…" : step === finalStep ? (wantsSupport ? "Selesai, ajukan Tech Support" : finishLabel) : "Lanjut"}<Arrow /></button></div>
            {step === finalStep ? <p className="onboard-save-note">Tidak sedang ikut lomba? Pilih Nanti saja, lalu selesaikan perkenalan.</p> : step > instagramStep ? <p className="onboard-save-note">Belum ingin bergabung? Pilih Lanjut untuk melewati langkah ini.</p> : <p className="onboard-save-note">Data tersimpan setiap menekan Lanjut. Bisa diteruskan nanti.</p>}
          </form>
        </section>
        <OnboardingFooter email={viewer.email} />
      </div>
    </main>
  </div></I18nProvider>;
}
