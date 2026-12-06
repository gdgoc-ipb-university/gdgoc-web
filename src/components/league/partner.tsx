import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { Arrow } from "@/components/icons";
import { PixelIcon } from "@/components/pixel-icons";
import { communityLinks } from "@/lib/community";
import { leagueHref } from "@/lib/league";
import { leagueArt } from "@/lib/league-art";
import { categoryHref, leagueCategories, leagueThemes } from "@/lib/league-categories";
import { partnerAudience, partnerContact, partnerFigures, partnerInsights, partnerProposals } from "@/lib/league-partner";
import { techLeague } from "@/lib/tech-league";
import { signDate } from "./landing";
import { PixelArt } from "./pixel-art";
import { trackLooks } from "./tracks";

const colors = ["blue", "red", "yellow", "green"] as const;
/** The sub-themes' blocks, in the proposals' order of colours. */
const themeColors = ["blue", "red", "green", "yellow", "ink"] as const;
/** Each letter's tilt in degrees, in turn, so the lettering sits loose like the proposals' covers. */
const tilts = [-4, 2, -1, 3, -3, 1, 4, -2];

/** The title in the proposals' cover lettering: white pixel letters outlined in the four colours in turn. */
function Lettering({ lines }: { lines: readonly string[] }) {
  let letter = 0;
  return <span className="league-partner-title" aria-hidden="true">{lines.map((line) => <span key={line}>
    {[...line].map((char, index) => char === " " ? <i key={index} /> : <b key={index} data-color={colors[letter % 4]} style={{ "--tilt": `${tilts[letter++ % tilts.length]}deg` } as CSSProperties}>{char}</b>)}
  </span>)}</span>;
}

/** The covers' pixel blocks at the corners, one cell per character: `#` a block, `+` its lighter shade. */
const corners = {
  green: ["####", "###.", "#+###", "####+", "##..", "#..."],
  red: ["..##", ".###", "#+##", "####", ".#+#", "..##"],
  blue: ["#...", "##..", "#+##", "####", "##+.", "#..."],
  yellow: ["...#", "..##", "#+##", "####", "#+##", "##.#"],
} as const;

function Corner({ color }: { color: keyof typeof corners }) {
  const rows = corners[color];
  const width = Math.max(...rows.map((row) => row.length));
  return <svg className="league-partner-corner" data-color={color} viewBox={`0 0 ${width} ${rows.length}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    {rows.flatMap((row, y) => [...row].map((cell, x) => cell === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" data-shade={cell === "+" ? "light" : undefined} />))}
  </svg>;
}

/** A proposal as a download button: its name, then its format and size. */
export function ProposalDownload({ proposal }: { proposal: (typeof partnerProposals)[keyof typeof partnerProposals] }) {
  return <a className="league-partner-download" href={proposal.href} download>
    <PixelIcon name="download" size={22} />
    <span>{proposal.label}<small>{proposal.size}</small></span>
  </a>;
}

/** A section of the page: its heading after a square, an optional line, then its content. */
export function PartnerSection({ id, title, line, children }: { id: string; title: string; line?: ReactNode; children: ReactNode }) {
  return <section id={id} className="league-partner-section section-width" aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>{title}</h2>
    {line && <p className="league-partner-line">{line}</p>}
    {children}
  </section>;
}

/** A row of bars, one hue, each value written at its tip; `max` is the longest bar's value. */
function Bars({ label, items, max, format }: { label: string; items: readonly { label: string; value: number }[]; max: number; format: (value: number) => string }) {
  return <dl className="league-partner-bars" aria-label={label}>{items.map((item) => <div key={item.label}>
    <dt>{item.label}</dt>
    <dd><span style={{ "--share": item.value / max } as CSSProperties} />{format(item.value)}</dd>
  </div>)}</dl>;
}

const percent = (value: number) => `${String(value).replace(".", ",")}%`;
const thousands = new Intl.NumberFormat("id-ID");

/**
 * The partner and sponsor page (#550): the proposals' cover as the hero, with both PDFs to download, then the
 * competition, its audience, the chapter's Instagram and community, the packages (`packages`), and the partnership
 * team's contact. Every figure and package is in `src/lib/league-partner.ts`, as text in the page for search engines.
 */
export function LeaguePartnerPage({ packages }: { packages?: ReactNode }) {
  const { ages, genders, views90 } = partnerInsights;
  return <>
    <section className="league-partner-hero" aria-labelledby="league-partner-heading">
      <Corner color="green" /><Corner color="red" /><Corner color="blue" /><Corner color="yellow" />
      <span className="league-partner-sticker" data-color="green" aria-hidden="true"><PixelIcon name="trophy" size={28} /></span>
      <span className="league-partner-sticker" data-color="yellow" aria-hidden="true"><PixelIcon name="megaphone" size={28} /></span>
      <h1 id="league-partner-heading"><span className="visually-hidden">Partner dan sponsor Tech League</span><Lettering lines={["Partner &", "Sponsor"]} /></h1>
      <p className="league-partner-bar" aria-hidden="true">Tech League</p>
      <p className="league-partner-lead">Kompetisi nasional di bidang teknologi, desain, dan bisnis untuk mahasiswa dan pelajar SMA/SMK di seluruh Indonesia. Dukung Tech League sebagai sponsor atau media partner: semua paketnya ada di halaman ini dan di proposalnya.</p>
      <div className="league-partner-downloads">
        <ProposalDownload proposal={partnerProposals.sponsorship} />
        <ProposalDownload proposal={partnerProposals.mediaPartner} />
      </div>
      <nav className="league-partner-jump" aria-label="Bagian halaman">
        {[["#tentang", "Tentang"], ["#audiens", "Audiens"], ["#sponsorship", "Sponsorship"], ["#media-partner", "Media partner"], ["#kontak", "Kontak"]].map(([href, label]) => <a key={href} href={href}>{label}</a>)}
      </nav>
    </section>

    <PartnerSection id="tentang" title="Tentang Tech League" line="Peserta memilih permasalahan di sekitar, mengembangkan solusi dengan AI, lalu mempresentasikannya di hadapan juri. Rangkaian kompetisi berlangsung daring; awarding dan talk show luring.">
      <ul className="league-partner-figures">{partnerFigures.map((figure) => <li key={figure.label} data-color={figure.color}>
        <strong>{figure.value}</strong>{figure.unit && <span>{figure.unit}</span>}<small>{figure.label}</small>
      </li>)}</ul>
      <h3>Kategori lomba</h3>
      <ul className="league-partner-categories">{leagueCategories.map((category) => <li key={category.slug} data-color={trackLooks[category.name].color}>
        <Link href={categoryHref(category)}>
          <b>{category.number}</b>
          <strong>{category.name} <Arrow size={20} /></strong>
          <span>{category.summary}</span>
        </Link>
      </li>)}</ul>
      <h3>Sub-tema</h3>
      <ul className="league-partner-chips">{leagueThemes.map((theme, index) => <li key={theme} data-color={themeColors[index % themeColors.length]}>{theme}</li>)}</ul>
      <h3>Tanggal penting</h3>
      <ol className="league-partner-dates">{techLeague.milestones.map((step) => <li key={step.label}><time dateTime={step.start}>{signDate(step.start)}</time><span>{step.label}</span></li>)}</ol>
      <Link className="league-more" href={leagueHref("/jadwal")}>Jadwal lengkap <Arrow /></Link>
    </PartnerSection>

    <PartnerSection id="audiens" title="Audiens" line="Peserta dari berbagai perguruan tinggi dan SMA/SMK di Indonesia yang tertarik pada teknologi, desain, dan bisnis.">
      <ul className="league-partner-targets">{partnerAudience.targets.map((target) => <li key={target.label}><strong>{target.value}</strong> <span>{target.unit}</span><small>{target.label}</small></li>)}</ul>
      <div className="league-partner-columns">
        <div>
          <h3>Profil peserta</h3>
          <ol className="league-partner-profile">{partnerAudience.profile.map((item, index) => <li key={item} data-color={colors[index % 4]}><b>{String(index + 1).padStart(2, "0")}</b>{item}</li>)}</ol>
        </div>
        <div>
          <h3>Jangkauan publikasi</h3>
          <ul className="league-partner-reach">{partnerAudience.reach.map((item, index) => <li key={item} data-color={colors[index % 4]}>{item}</li>)}</ul>
        </div>
      </div>
    </PartnerSection>

    <PartnerSection id="instagram" title="Instagram dan komunitas" line="GDGoC IPB punya komunitas lebih dari 4.000 anggota aktif dan audiens Instagram yang didominasi usia 18–34 tahun. Angka Instagram untuk 90 hari terakhir.">
      <div className="league-partner-stats">
        <p className="league-partner-stat" data-color="blue"><strong>{partnerInsights.views.value}</strong><span>{partnerInsights.views.label}</span></p>
        {partnerInsights.stats.map((stat) => <p key={stat.label} className="league-partner-stat" data-color={stat.color}><strong>{stat.value}</strong><span>{stat.label}</span>{stat.note && <small>{stat.note}</small>}</p>)}
      </div>
      <div className="league-partner-columns">
        <div>
          <h3>Demografi</h3>
          <p className="league-partner-big"><strong>{partnerInsights.youngShare.value}</strong> {partnerInsights.youngShare.label}</p>
          <Bars label="Distribusi usia pengikut" items={ages.map((age) => ({ label: age.label, value: age.share }))} max={Math.max(...ages.map((age) => age.share))} format={percent} />
          <div className="league-partner-split" role="img" aria-label={genders.map((gender) => `${gender.label} ${percent(gender.share)}`).join(", ")}>
            {genders.map((gender, index) => <span key={gender.label} data-color={index ? "red" : "blue"} style={{ "--share": gender.share / 100 } as CSSProperties} />)}
          </div>
          <p className="league-partner-legend">{genders.map((gender, index) => <span key={gender.label} data-color={index ? "red" : "blue"}>{gender.label} {percent(gender.share)}</span>)}</p>
        </div>
        <div>
          <h3>Pertumbuhan</h3>
          <p className="league-partner-big" data-color="green"><strong>{partnerInsights.growth.value}</strong> {partnerInsights.growth.label}</p>
          <Bars label="Views per jenis konten" items={views90.map((kind) => ({ label: kind.label, value: kind.views }))} max={Math.max(...views90.map((kind) => kind.views))} format={(value) => thousands.format(value)} />
        </div>
      </div>
    </PartnerSection>

    {packages}

    <section id="kontak" className="league-partner-contact" aria-labelledby="kontak-title">
      <div className="section-width">
        <div>
          <h2 id="kontak-title">Hubungi kami</h2>
          <p className="league-partner-team">{partnerContact.team}</p>
          <p>Google Developer Groups on Campus IPB University. Kami terbuka untuk mendiskusikan kerja sama yang sesuai dengan kebutuhan perusahaan atau media; seluruh benefit yang disepakati didokumentasikan dan dilaporkan setelah kegiatan.</p>
          <dl>
            <div><dt>Contact person</dt><dd>{partnerContact.person}</dd></div>
            <div><dt>WhatsApp</dt><dd><a href={partnerContact.whatsapp.href} target="_blank" rel="noreferrer">{partnerContact.whatsapp.label}</a></dd></div>
            <div><dt>Instagram</dt><dd><a href={communityLinks.instagram} target="_blank" rel="noreferrer">@gdgoc.ipb</a></dd></div>
            <div><dt>Website</dt><dd><a href="https://gdgocipb.com">gdgocipb.com</a></dd></div>
          </dl>
          <div className="league-partner-downloads">
            <a className="league-partner-download" data-tone="yellow" href={partnerContact.whatsapp.href} target="_blank" rel="noreferrer"><PixelIcon name="whatsapp" size={22} /><span>Chat {partnerContact.person}<small>WhatsApp</small></span></a>
            <ProposalDownload proposal={partnerProposals.sponsorship} />
            <ProposalDownload proposal={partnerProposals.mediaPartner} />
          </div>
          <p className="league-partner-motto">By the Ambitious. <span>For the Ambitious.</span></p>
        </div>
        <PixelArt art={leagueArt.gogoThumbsUp} className="league-partner-gogo" />
      </div>
    </section>
  </>;
}
