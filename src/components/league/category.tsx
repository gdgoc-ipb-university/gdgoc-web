import Link from "next/link";
import { Arrow } from "@/components/icons";
import { leagueHref } from "@/lib/league";
import { leagueArt } from "@/lib/league-art";
import { categoryHref, leagueCategories, leagueEntrants, leagueThemes, type LeagueCategory } from "@/lib/league-categories";
import { rupiah } from "@/lib/league-prices";
import { currentGuestAction } from "@/lib/league-status";
import { leagueTeamSize } from "@/lib/league-team";
import { dayLabel, rangeLabel } from "@/lib/schedule";
import { techLeague, techLeagueFees } from "@/lib/tech-league";
import { signDate } from "./landing";
import { LeagueLinks } from "./links";
import { LeagueActions } from "./main-action";
import { PixelArt } from "./pixel-art";
import { trackLooks } from "./tracks";

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The facts every category shares, each a tile: who enters, the team, the fee per wave, and what is online. */
function facts() {
  const final = techLeague.timeline.find((step) => step.label === "Final daring")!;
  const awarding = techLeague.timeline.find((step) => step.label === "Awarding luring")!;
  const priced = techLeagueFees.waves.filter((wave) => wave.price !== null);
  return [
    { label: "Peserta", value: `${leagueEntrants.charAt(0).toUpperCase()}${leagueEntrants.slice(1)}. Tidak harus member GDGoC IPB.` },
    { label: "Tim", value: `${leagueTeamSize.min} sampai ${leagueTeamSize.max} orang, termasuk kapten.` },
    { label: "Biaya per tim", value: priced.length ? priced.map((wave) => `${rupiah(wave.price!)} untuk ${lower(wave.label)} (${rangeLabel(wave.start, wave.end)})`).join("; ") + "." : "Diumumkan setelah ditetapkan." },
    { label: "Format", value: `Daring sampai final, ${dayLabel(final.start)}. Awarding dan talk show luring, ${dayLabel(awarding.start)}.` },
  ];
}

/**
 * A category's page (#549): the category and its scene with the main button, what a team hands in, the themes it picks
 * a problem from, the facts every category shares, the season's five dates, and the two other categories. The
 * category's text is the proposals' (`leagueCategories`); every date and price comes from `techLeague`.
 */
export function LeagueCategoryPage({ category }: { category: LeagueCategory }) {
  const look = trackLooks[category.name];
  const guest = currentGuestAction();
  const others = leagueCategories.filter((other) => other.slug !== category.slug);
  return <div className="league-category" data-color={look.color}>
    <section className="league-category-hero" aria-labelledby="league-category-title">
      <div className="league-category-copy">
        <p className="league-category-eyebrow"><span>{category.number}</span> Kategori lomba Tech League</p>
        <h1 id="league-category-title">{category.name}</h1>
        <p className="league-category-lead">{category.description}</p>
        <LeagueActions guest={guest && { ...guest, label: guest.label === "Daftar" ? "Daftar Sekarang" : guest.label }}><LeagueLinks /></LeagueActions>
      </div>
      <PixelArt art={look.scene} alt={look.alt} className="league-category-scene" priority="high" />
    </section>

    <div className="league-category-body section-width">
      <section aria-labelledby="league-category-work">
        <h2 id="league-category-work">Yang dikumpulkan</h2>
        <div className="league-category-work">
          <ol>{category.deliverables.map((item, index) => <li key={item}><span>{index + 1}</span>{item}</li>)}</ol>
          <PixelArt art={leagueArt.objectClipboard} className="league-category-object" />
        </div>
        <p className="league-category-note">Karya dan poster diunggah di Dashboard Peserta paling lambat {dayLabel(techLeague.submission.closesAt)}, pukul 23.59 WIB.</p>
      </section>

      <section aria-labelledby="league-category-themes">
        <h2 id="league-category-themes">Masalah yang diangkat</h2>
        <p className="league-category-line">Tim memilih sendiri masalah di sekitarnya, di salah satu bidang ini, lalu melibatkan AI dalam proses pengembangan maupun solusinya.</p>
        <ul className="league-category-chips">{leagueThemes.map((theme) => <li key={theme}>{theme}</li>)}</ul>
      </section>

      <section aria-labelledby="league-category-rules">
        <h2 id="league-category-rules">Ketentuan</h2>
        <dl className="league-category-facts">{facts().map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
      </section>

      <section aria-labelledby="league-category-dates">
        <h2 id="league-category-dates">Tanggal penting</h2>
        <ol className="league-category-dates">{techLeague.milestones.map((step) => <li key={step.label}>
          <time dateTime={step.start}>{signDate(step.start)}</time>
          <span>{step.label}</span>
        </li>)}</ol>
        <Link className="league-more" href={leagueHref("/jadwal")}>Jadwal lengkap <Arrow /></Link>
      </section>

      <section aria-labelledby="league-category-others">
        <h2 id="league-category-others">Kategori lain</h2>
        <ul className="league-category-others">{others.map((other) => <li key={other.slug} data-color={trackLooks[other.name].color}>
          <Link href={categoryHref(other)}>
            <PixelArt art={trackLooks[other.name].scene} />
            <strong>{other.name} <Arrow /></strong>
            <span>{other.summary}</span>
          </Link>
        </li>)}</ul>
      </section>
    </div>
  </div>;
}
