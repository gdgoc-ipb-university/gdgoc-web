import { Arrow } from "@/components/icons";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import { leagueArt } from "@/lib/league-art";
import { leagueFaqTopics, techLeagueFaq } from "gdgoc-api/packages/shared/src/lib/league-faq";
import { currentFeeStage } from "gdgoc-api/packages/shared/src/lib/league-prices";
import { rangeLabel } from "gdgoc-api/packages/shared/src/lib/schedule";
import { techLeague, techLeagueFees } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { LeagueAsk } from "./ask";
import { LeagueGuidebooks, LeagueLinks } from "./links";
import { PixelArt } from "./pixel-art";
import { LeaguePrices } from "./prices";
import { ThemeDivider } from "./theme";

const phases = [...new Set(techLeague.timeline.map((step) => step.phase))];
/** The square before each phase's name, in the four colours in turn. */
const phaseColors = ["blue", "red", "yellow", "green"] as const;

/** The full timeline by phase, then the price per wave once set: the Jadwal page (#512). */
export function LeagueSchedule() {
  return <>
    <section id="jadwal" aria-labelledby="league-timeline">
      <h2 id="league-timeline">Jadwal</h2>
      {phases.map((phase, index) => <div key={phase} className="league-phase" data-color={phaseColors[index % phaseColors.length]}>
        <h3>{phase}</h3>
        <ol className="league-timeline">{techLeague.timeline.filter((step) => step.phase === phase).map((step) => <li key={step.label}>
          <time dateTime={step.start}>{rangeLabel(step.start, "end" in step ? step.end : undefined)}</time>
          <span>{step.label}{"note" in step && <small>{step.note}</small>}</span>
        </li>)}</ol>
      </div>)}
      <p className="league-note">Jadwal dapat berubah. Perubahan diumumkan di Instagram GDGoC IPB dan di halaman ini.</p>
    </section>
    {techLeagueFees.waves.some((wave) => wave.price !== null) && <LeaguePrices renderedAt={currentFeeStage()} waves={techLeagueFees.waves} before={<ThemeDivider />} />}
  </>;
}

/** The questions of each topic with the number the first one takes, numbered on across the page. */
const groups = leagueFaqTopics.map((topic) => ({ ...topic, items: techLeagueFaq.filter((item) => item.topic === topic.id) }))
  .map((group, index, all) => ({ ...group, first: all.slice(0, index).reduce((sum, earlier) => sum + earlier.items.length, 0) }));

/**
 * The Tanya jawab page (#548): a header with Gogo the detective and the topics as jump links, then each topic's
 * questions as cards, numbered on across the page, the first one open; then the guidebook, rubric and helpdesk once
 * each is set, beside Instagram.
 */
export function LeagueQuestions() {
  return <>
    <header className="league-ask-head">
      <div>
        <h1>Tanya jawab</h1>
        <p>{techLeagueFaq.length} pertanyaan yang paling sering masuk tentang Tech League, dari pendaftaran sampai awarding.</p>
        <nav aria-label="Topik pertanyaan">{groups.map((group) => <a key={group.id} href={`#${group.id}`}>{group.name} <small>{group.items.length}</small></a>)}</nav>
      </div>
      <PixelArt art={leagueArt.gogoDetective} className="league-ask-gogo" priority />
    </header>
    {groups.map((group) => <section key={group.id} id={group.id} className="league-ask-group" aria-labelledby={`league-ask-${group.id}`}>
      <h2 id={`league-ask-${group.id}`}>{group.name}</h2>
      <LeagueAsk items={group.items} name="league-faq" first={group.first} open={group.first === 0 ? 0 : undefined} />
    </section>)}
    <section className="league-ask-group league-ask-guidebooks" aria-labelledby="league-ask-guidebook">
      <h2 id="league-ask-guidebook">Guidebook</h2>
      <div>
        <p>Aturan lengkap tiap kategori ada di guidebook-nya.</p>
        <LeagueGuidebooks />
      </div>
    </section>
    <aside className="league-ask-end" aria-label="Pertanyaan lain">
      <p>Belum terjawab? Tanyakan langsung ke panitia.</p>
      <div className="league-actions">
        <LeagueLinks />
        <a className="button" href={communityLinks.instagram} target="_blank" rel="noreferrer">Instagram @gdgoc.ipb <Arrow external /></a>
      </div>
    </aside>
  </>;
}
