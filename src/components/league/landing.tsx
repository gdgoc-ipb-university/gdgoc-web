import { PixelIcon } from "@/components/pixel-icons";
import { currentGuestAction } from "@/lib/league-status";
import { leagueTeamSize } from "@/lib/league-team";
import { windowLabels } from "@/lib/league-time";
import { currentRegistrationState, techLeague } from "@/lib/tech-league";
import { LeagueActions } from "./main-action";
import { ThemeHero } from "./theme";
import { trackLooks } from "./tracks";

/** The main button, which follows the visitor (#460), over one line on where registration stands. */
function HeroAction() {
  const { opens, closes } = windowLabels(techLeague.registration);
  const note = {
    upcoming: `Pendaftaran tim dibuka ${opens} dan ditutup ${closes}.`,
    open: `Pendaftaran tim dibuka sampai ${closes}.`,
    closed: `Pendaftaran tim sudah ditutup ${closes}.`,
  }[currentRegistrationState()];
  const guest = currentGuestAction();
  return <div className="league-hero-action" role="status">
    {guest ? <LeagueActions guest={{ ...guest, note }} /> : <><p className="league-status-note">{note}</p><LeagueActions guest={null} /></>}
  </div>;
}

/** The league's home (#512): the hero with the main button over its scene, then the three categories. */
export function LeagueLanding() {
  return <>
    <ThemeHero heading={<h1>Tech League</h1>}><HeroAction /></ThemeHero>

    <section className="league-page section-width" aria-labelledby="league-categories">
      <h2 id="league-categories">Kategori</h2>
      <p>Terbuka untuk siapa saja, member GDGoC IPB atau bukan, dalam tim {leagueTeamSize.min} sampai {leagueTeamSize.max} orang.</p>
      <ul className="league-categories">{techLeague.categories.map((category) => <li key={category}><PixelIcon name={trackLooks[category].icon} size={32} /><span>{category}</span></li>)}</ul>
    </section>
  </>;
}
