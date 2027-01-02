import Link from "next/link";
import { Arrow } from "@/components/icons";
import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";
import { categoryHref, categoryNamed, leagueEntrants } from "gdgoc-api/packages/shared/src/lib/league-categories";
import { techLeagueFaq } from "gdgoc-api/packages/shared/src/lib/league-faq";
import { currentFeeStage } from "gdgoc-api/packages/shared/src/lib/league-prices";
import { leagueTeamSize } from "gdgoc-api/packages/shared/src/lib/league-team";
import { endOfDay, renderTime, windowLabels } from "gdgoc-api/packages/shared/src/lib/league-time";
import { opensAtTime } from "gdgoc-api/packages/shared/src/lib/schedule";
import { leagueArt } from "@/lib/league-art";
import { currentRegistrationState, techLeague, techLeagueFees } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { LeagueAsk } from "./ask";
import { LeagueCountdown } from "./countdown";
import { FeeHeadline } from "./fee-headline";
import { LeagueActions } from "./main-action";
import { PixelArt } from "./pixel-art";
import { ThemeHero } from "./theme";
import { trackLooks } from "./tracks";

const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** "7 Des" for a YYYY-MM-DD day: what fits on a signpost. The full dates are on the Jadwal page. */
export const signDate = (date: string) => `${Number(date.slice(8))} ${months[Number(date.slice(5, 7)) - 1]}`;

/** The main button, which follows the visitor (#460), over one line on where registration stands. */
function HeroAction() {
  const { opens, closes } = windowLabels(techLeague.registration);
  const note = {
    upcoming: `Pendaftaran tim dibuka ${opens} dan ditutup ${closes}.`,
    open: `Pendaftaran tim dibuka sampai ${closes}.`,
    closed: `Pendaftaran tim sudah ditutup ${closes}.`,
  }[currentRegistrationState()];
  // The sentence is for assistive tech; the eye reads the countdown beside the button.
  return <div className="league-hero-action" role="status">
    <p className="visually-hidden">{note}</p>
    <LeagueActions at={renderTime()} signInLabel="Daftar Sekarang" />
    <LeagueCountdown opensAt={opensAtTime(techLeague.registration)} closesAt={endOfDay(techLeague.registration.closesAt)} />
  </div>;
}

/** The eyebrow over the title: the three tracks, each after a square in its colour. */
function TrackEyebrow() {
  return <p className="league-hero-eyebrow">{techLeague.categories.map((category) => <span key={category} data-color={trackLooks[category].color}>{category}</span>)}</p>;
}

/** The questions the home answers; the rest are on the Tanya jawab page. */
const homeQuestions = techLeagueFaq.filter((item) => item.home);

/**
 * The league's home (#512), one idea per screen: the hero with the main button, the three categories as three large
 * scenes that lead to their pages (#549), the price per team now and the season's five dates as signposts on a road Gogo runs along, then the most
 * asked questions beside Gogo the detective (#548). It reads as one page; the portal after it leads to Daftar. The full
 * timeline and prices per wave, and every question, are on Jadwal and Tanya jawab.
 */
export function LeagueLanding() {
  return <>
    <ThemeHero heading={<><TrackEyebrow /><h1>Tech League</h1></>}>
      <p className="league-hero-lead">Wujudkan ide, bangun solusi, dan unjukkan kemampuanmu di kompetisi teknologi dari GDGoC IPB.</p>
      <HeroAction />
    </ThemeHero>

    <section className="league-story" aria-labelledby="league-categories">
      <h2 id="league-categories">Tiga kategori</h2>
      <p className="league-story-line">Terbuka untuk {leagueEntrants}, dalam tim {leagueTeamSize.min} sampai {leagueTeamSize.max} orang. Tidak harus member GDGoC IPB.</p>
      {/* Each scene leads to its category's page (#549). */}
      <ul className="league-tracks-art">{techLeague.categories.map((category) => <li key={category} data-color={trackLooks[category].color}>
        <Link href={categoryHref(categoryNamed(category))}>
          <PixelArt art={trackLooks[category].scene} alt={trackLooks[category].alt} />
          <span>{category}<Arrow size={20} /></span>
        </Link>
      </li>)}</ul>
    </section>

    <section className="league-story league-road-story" aria-labelledby="league-fees">
      <FeeHeadline renderedAt={currentFeeStage()} waves={techLeagueFees.waves} />
      <div className="league-road">
        <PixelArt art={leagueArt.gogoRun} className="league-runner" />
        <ol className="league-signs">{techLeague.milestones.map((step, index) => <li key={step.label} data-color={["blue", "yellow", "green", "blue", "red"][index % 5]}>
          <time dateTime={step.start}>{signDate(step.start)}</time>
          <span>{step.label}</span>
        </li>)}</ol>
      </div>
      <Link className="league-more" href={leagueHref("/jadwal")}>Jadwal lengkap <Arrow /></Link>
    </section>

    <section id="faq" className="league-story league-ask-story" aria-labelledby="league-faq">
      <h2 id="league-faq">Tanya jawab</h2>
      <div className="league-ask-board">
        <PixelArt art={leagueArt.gogoDetective} className="league-ask-gogo" />
        <LeagueAsk items={homeQuestions} name="league-home-faq" open={0} />
      </div>
      <Link className="league-more" href={leagueHref("/faq")}>Semua {techLeagueFaq.length} pertanyaan <Arrow /></Link>
    </section>
  </>;
}
