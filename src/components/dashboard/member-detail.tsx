"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery } from "@/lib/backend/hooks";
import { api, type Answer } from "@/lib/backend/api";
import { assignmentPath } from "gdgoc-api/packages/shared/src/lib/assignment";
import { readableError } from "@/lib/draft-session";
import { profileDraft } from "gdgoc-api/packages/shared/src/lib/profile-edit";
import { discordJoinLabels, discordLinkedDate } from "gdgoc-api/packages/shared/src/lib/discord";
import { discordRolesLabel } from "gdgoc-api/packages/shared/src/lib/discord-roles";
import { LoadingPanel, StatusBadge, dateLabel } from "../appreciation/shared";
import { Arrow } from "../icons";
import { PixelIcon } from "../pixel-icons";
import { NoAccess } from "./no-access";
import { AccessLogList } from "./access-log";
import { MemberAvatar } from "../member-avatar";
import { AccessBadges, ActiveBadge, CommunityBadge, InstagramChanged, MemberActions, useMembersListHref } from "./members";
import { MemberRoles } from "./roles";
import { AssignmentStatusBadge, ScoreBadge, SubmissionBadge } from "./shared";
import { CopyIconButton } from "./data-table";
import { ProfileForm } from "./profile-form";
import { can, useDashboardViewer } from "./viewer";
import { Breadcrumbs } from "./breadcrumbs";
import { ViewAsButton } from "./view-as-picker";

/** One member's profile and activity for staff: submissions, Apresiasi, assignments they review, and the last access change. */
export function MemberDetail({ ownerId }: { ownerId: string }) {
  const viewer = useDashboardViewer();
  const member = useQuery(api.dashboard.member, can(viewer, "members.view") ? { ownerId } : "skip");
  const listHref = useMembersListHref();
  if (!can(viewer, "members.view")) return <NoAccess permission="members.view" />;
  const back = (page?: string) => <Breadcrumbs trail={[{ label: "Anggota", href: listHref }, ...(page ? [{ label: page }] : [])]} />;
  if (member === undefined) return <>{back()}<LoadingPanel label="Memuat anggota…" /></>;
  if (!member) return <>{back()}<div className="app-empty"><h1>Anggota tidak ditemukan.</h1><p>Akun ini belum menyelesaikan perkenalan atau sudah dihapus.</p></div></>;
  return <>
    {back(member.fullName)}
    <header className="dash-member-header">
      <MemberAvatar name={member.fullName} photo={member.photo} size={64} className="dash-member-avatar" />
      <div className="dash-member-heading"><h1>{member.fullName}{member.ownerId === viewer.id && <span className="app-small"> (kamu)</span>}</h1>
        <div className="dash-badges"><AccessBadges row={member} /><ActiveBadge active={member.active} /></div></div>
      <div className="dash-member-header-actions">
        {member.ownerId !== viewer.id && member.role !== "owner" && <ViewAsButton target={{ kind: "user", ownerId: member.ownerId }} />}
        <MemberActions row={member} viewer={viewer} labelled /></div>
    </header>

    <dl className="dash-facts dash-member-facts">
      <div><dt>Email</dt><dd><span className="dash-fact-row"><a href={`mailto:${member.email}`}>{member.email}</a><CopyIconButton text={member.email} label="Salin email" /></span></dd></div>
      <div><dt>Peran komunitas</dt><dd><CommunityBadge row={member} /></dd></div>
      <div><dt>Sekolah/kampus</dt><dd>{member.campus || "—"}</dd></div>
      <div><dt>Jurusan/program studi</dt><dd>{member.studyProgram || "—"}</dd></div>
      <div><dt>Instagram</dt><dd>{member.instagram ? <a href={`https://www.instagram.com/${member.instagram}/`} target="_blank" rel="noreferrer">@{member.instagram}</a> : "—"}<InstagramChanged at={member.instagramChangedAt} /></dd></div>
      <div><dt>Bergabung</dt><dd>{dateLabel(member.joinedAt)}</dd></div>
      <div><dt>Discord</dt><dd>{member.discord ? <span className="dash-discord-fact">
        <span className="dash-fact-row">{member.discord.username ?? "Menunggu nama dari Discord"}<span className="dash-discord-status" data-status={member.discord.joinStatus}>{discordJoinLabels[member.discord.joinStatus]}</span></span>
        <span className="app-small">Terhubung {discordLinkedDate(member.discord.linkedAt)}</span>
        {member.discord.joinStatus !== "joined" && member.discord.lastError && <small>{member.discord.lastError}</small>}
        <DiscordRoles member={member} owner={can(viewer, "discord.resync")} />
      </span> : "Belum terhubung"}</dd></div>
      <div><dt>Kartu anggota</dt><dd>{member.card ? `${member.card.number}${member.card.revoked ? " · Diblokir" : ""}` : "Belum dibuka"}</dd></div>
      <div><dt>Perubahan akses terakhir</dt><dd>{member.accessUpdatedBy ?? "Belum pernah diubah"}</dd></div>
    </dl>
    <MemberRoles ownerId={member.ownerId} name={member.fullName} />
    {/* The member hierarchy of the other tools here, which the server checks too (dashboard.correctProfile). */}
    {can(viewer, "members.manage") && member.ownerId !== viewer.id && member.role !== "owner" && (!member.protected || viewer.role === "owner") && <CorrectProfile member={member} />}

    <section aria-labelledby="member-tasks"><div className="app-section-heading"><div><p className="eyebrow">TUGAS</p><h2 id="member-tasks">Kiriman tugas</h2></div><span className="app-small">{member.submissions.length} kiriman</span></div>
      {!member.submissions.length ? <p className="app-small">Belum ada kiriman tugas.</p>
        : <ul className="dash-member-activity">{member.submissions.map((task) => <li key={task.id}>
          <div><Link href={assignmentPath({ id: task.assignmentId, slug: task.slug })}>{task.title}</Link><span className="app-small">Dikirim {dateLabel(task.submittedAt)}</span></div>
          <span className="app-inline-badges"><AssignmentStatusBadge status={task.status} /><SubmissionBadge submittedAt={task.submittedAt} late={task.late} /><ScoreBadge score={task.score} maxScore={task.maxScore} reviewedAt={task.reviewedAt} stale={task.stale} revisionRequestedAt={task.revisionRequestedAt} /></span>
        </li>)}</ul>}
    </section>

    <section aria-labelledby="member-appreciations"><div className="app-section-heading"><div><p className="eyebrow">APRESIASI</p><h2 id="member-appreciations">Kiriman apresiasi</h2></div><span className="app-small">{member.appreciations.length} terkirim{member.drafts ? ` · ${member.drafts} draft pribadi` : ""}</span></div>
      {!member.appreciations.length ? <p className="app-small">Belum ada apresiasi yang dikirim.</p>
        : <ul className="dash-member-activity">{member.appreciations.map((item) => <li key={item.id}>
          <div><strong>{item.achievement}</strong><span className="app-small">{item.level} · {dateLabel(item.submittedAt)}</span></div>
          <span className="app-inline-badges"><StatusBadge status={item.status} />{item.postUrl && <a className="text-button" href={item.postUrl} target="_blank" rel="noopener noreferrer">Post <Arrow external /></a>}</span>
        </li>)}</ul>}
      {member.appreciations.length > 0 && can(viewer, "appreciations.review") && <p className="app-small"><Link className="text-link" href="/dashboard/apresiasi/tinjau">Buka antrean tinjauan</Link> untuk melihat detail dan riwayatnya.</p>}
    </section>

    {member.reviewing.length > 0 && <section aria-labelledby="member-reviewing"><div className="app-section-heading"><div><p className="eyebrow">PENILAI</p><h2 id="member-reviewing">Tugas yang ia nilai</h2></div></div>
      <ul className="dash-member-activity">{member.reviewing.map((assignment) => <li key={assignment.id}><div><Link href={assignmentPath(assignment)}>{assignment.title}</Link></div><AssignmentStatusBadge status={assignment.status} /></li>)}</ul>
    </section>}

    {can(viewer, "accessLog.view") && <section aria-labelledby="member-access-log"><div className="app-section-heading"><div><p className="eyebrow">AKSES</p><h2 id="member-access-log">Riwayat akses</h2></div><Link className="text-button" href="/dashboard/anggota/riwayat">Semua riwayat</Link></div>
      <AccessLogList ownerId={member.ownerId} pageSize={10} />
    </section>}

    {can(viewer, "members.delete") && member.role !== "owner" && (!member.protected || viewer.role === "owner") && member.ownerId !== viewer.id && <DeleteAccount ownerId={member.ownerId} fullName={member.fullName} />}
  </>;
}

type Member = NonNullable<Answer<typeof api.dashboard.member>>;

/**
 * The Discord roles the site manages on this member (#243): which they held after the last sync and when it ran, the
 * error if it failed, and "Sinkronkan ulang" for owners. Nothing while the role sync isn't set up, except why when
 * `DISCORD_ROLE_IDS` is malformed, and nothing before the member is in the server.
 */
function DiscordRoles({ member, owner }: { member: Member; owner: boolean }) {
  const resync = useMutation(api.discordRoles.resync);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const { discord, discordRoleSync: setup } = member;
  if (!setup.configured) return setup.problem ? <small>{setup.problem}</small> : null;
  if (discord?.joinStatus !== "joined") return null;
  async function run() {
    setBusy(true); setNote("");
    try { setNote((await resync({ ownerId: member.ownerId })).message); }
    catch (cause) { setNote(readableError(cause)); }
    finally { setBusy(false); }
  }
  const roles = discord.roles === null ? "belum disinkronkan" : discord.roles.length ? discordRolesLabel(discord.roles) : "tidak ada";
  return <>
    <span className="app-small">Peran: {roles}{discord.rolesSyncedAt !== null && ` · sinkron ${dateLabel(discord.rolesSyncedAt)}`}</span>
    {discord.roleError && <small>{discord.roleError}</small>}
    {owner && <>
      <button type="button" className="text-button" disabled={busy} onClick={() => void run()}>{busy ? "Menyinkronkan…" : "Sinkronkan ulang"}</button>
      <span className="app-small" role="status">{note}</span>
    </>}
  </>;
}

/** Staff correct a member's name, school or campus, study program or Instagram (#235); each correction is logged for owners. */
function CorrectProfile({ member }: { member: Member }) {
  const correctProfile = useMutation(api.dashboard.correctProfile);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  return <section className="dash-correct-profile" aria-labelledby="correct-profile-title">
    <div className="app-section-heading"><div><p className="eyebrow">STAF</p><h2 id="correct-profile-title">Koreksi profil</h2></div></div>
    <p className="app-small">Perbaiki nama, sekolah atau kampus, jurusan, atau username Instagram, misalnya ejaan nama yang salah. Member bisa mengubahnya sendiri dari halaman Profil. Setiap koreksi dari sini tercatat di riwayat akses: siapa, kapan, dan bagian mana yang diubah.</p>
    {open ? <div className="app-panel"><ProfileForm id="correct" who="staff" initial={profileDraft(member)} revision={member.revision} submitLabel="Simpan koreksi" savedLabel="Koreksi tersimpan."
      save={(values, revision) => correctProfile({ ownerId: member.ownerId, revision, values })} onSaved={() => { setOpen(false); setDone(true); }} onCancel={() => setOpen(false)} /></div>
      : <button type="button" className="dash-tool-button" onClick={() => { setOpen(true); setDone(false); }}><PixelIcon name="pencil" size={18} />Koreksi profil</button>}
    <p className="app-small" role="status">{done && `Profil ${member.fullName} sudah dikoreksi.`}</p>
  </section>;
}

/** Owners delete an account on the member's request (/privasi). Typing the name is the confirmation; the server checks it too. */
function DeleteAccount({ ownerId, fullName }: { ownerId: string; fullName: string }) {
  const router = useRouter();
  const deleteAccount = useMutation(api.dashboard.deleteAccount);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const matches = name.trim() === fullName.trim();
  async function confirm() {
    setBusy(true); setError("");
    try { await deleteAccount({ ownerId, confirmName: name }); router.push("/dashboard/anggota"); }
    catch (cause) { setError(readableError(cause)); setBusy(false); }
  }
  return <section className="dash-delete-account" aria-labelledby="delete-account-title">
    <div className="app-section-heading"><div><p className="eyebrow">AKUN</p><h2 id="delete-account-title">Hapus akun</h2></div></div>
    <p className="app-small">Untuk permintaan penghapusan data dari anggota. Profil, kiriman apresiasi beserta riwayat tinjauannya, kiriman tugas beserta file dan nilainya, skor Bogor Run, tugas yang ia nilai, keanggotaan tim Tech League (kapten pindah ke anggota lain), serta akun login dan sesinya dihapus permanen. Catatan orang lain yang menyebut akun ini, misalnya siapa yang menilai, tetap ada tanpa nama. Tindakan ini tidak bisa dibatalkan.</p>
    {!open ? <button type="button" className="text-button text-danger" onClick={() => setOpen(true)}>Hapus akun {fullName}</button>
      : <form onSubmit={(event) => { event.preventDefault(); if (matches && !busy) void confirm(); }}>
        <div className="app-field"><label htmlFor="delete-account-name">Ketik <strong>{fullName}</strong> untuk konfirmasi</label><input id="delete-account-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} disabled={busy} /></div>
        <div className="dash-confirm"><button type="submit" className="text-button text-danger" disabled={!matches || busy}>{busy ? "Menghapus…" : "Hapus permanen"}</button><button type="button" className="text-button" disabled={busy} onClick={() => { setOpen(false); setName(""); setError(""); }}>Batal</button></div>
      </form>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </section>;
}
