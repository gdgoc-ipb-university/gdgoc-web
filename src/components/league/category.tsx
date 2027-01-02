import type { CSSProperties } from "react";
import Link from "next/link";
import { Arrow } from "@/components/icons";
import { PixelIcon } from "@/components/pixel-icons";
import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";
import { leagueArt } from "@/lib/league-art";
import { categoryHref, leagueCategories, leagueEntrants, leaguePrizes, leagueTheme, whatsapp, type LeagueCategory, type LeagueJudging } from "gdgoc-api/packages/shared/src/lib/league-categories";
import { guidebookFor } from "gdgoc-api/packages/shared/src/lib/league-guidebook";
import { rupiah } from "gdgoc-api/packages/shared/src/lib/league-prices";
import { fileRule, leagueWorks } from "gdgoc-api/packages/shared/src/lib/league-submission";
import { leagueTeamSize } from "gdgoc-api/packages/shared/src/lib/league-team";
import { dayLabel, rangeLabel } from "gdgoc-api/packages/shared/src/lib/schedule";
import { techLeague, techLeagueFees } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { signDate } from "./landing";
import { GuidebookLinks, LeagueLinks } from "./links";
import { LeagueActions } from "./main-action";
import { PixelArt } from "./pixel-art";
import { renderTime } from "gdgoc-api/packages/shared/src/lib/league-time";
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
    { label: "Biaya per tim", value: priced.length ? priced.map((wave) => `${rupiah(wave.price!)} untuk ${lower(wave.label)} (${rangeLabel(wave.start, wave.end)})`).join("; ") + ", belum termasuk biaya layanan pembayaran." : "Diumumkan setelah ditetapkan." },
    { label: "Format", value: `Daring sampai final, ${dayLabel(final.start)}. Awarding dan talk show luring, ${dayLabel(awarding.start)}.` },
  ];
}

/**
 * A category's page (#549): the category and its scene with the main button and its guidebook, the guidebook's
 * background, description and goals, what a team hands in and what finalists do, the theme and its AI-agent
 * requirements, the judging criteria by weight, the prizes, the facts every category shares, the season's five dates,
 * the contact and templates, and the two other categories. The category's text is the guidebooks' word for word
 * (`leagueCategories`, #559); every date and price comes from `techLeague`.
 */
export function LeagueCategoryPage({ category }: { category: LeagueCategory }) {
  const look = trackLooks[category.name];
  const others = leagueCategories.filter((other) => other.slug !== category.slug);
  const book = guidebookFor(category.track);
  return <div className="league-category" data-color={look.color}>
    <section className="league-category-hero" aria-labelledby="league-category-title">
      <div className="league-category-copy">
        <p className="league-category-eyebrow"><span>{category.number}</span> Kategori lomba Tech League</p>
        <h1 id="league-category-title">{category.name}</h1>
        <p className="league-category-lead">{category.lead}</p>
        <LeagueActions at={renderTime()} signInLabel="Daftar Sekarang">
          {book && <GuidebookLinks url={book} name={category.name} buttons />}<LeagueLinks />
        </LeagueActions>
      </div>
      <PixelArt art={look.scene} alt={look.alt} className="league-category-scene" priority="high" />
    </section>

    <div className="league-category-body section-width">
      <section aria-labelledby="league-category-about">
        <h2 id="league-category-about">Tentang cabang</h2>
        <div className="league-category-about">
          <h3>Latar belakang</h3>
          <p>{category.background}</p>
          <h3>Deskripsi kegiatan</h3>
          <p>{category.description}</p>
          <h3>Tujuan</h3>
          <ol>{category.goals.map((goal) => <li key={goal}>{goal}</li>)}</ol>
        </div>
      </section>

      <section aria-labelledby="league-category-work">
        <h2 id="league-category-work">Yang dikumpulkan</h2>
        <div className="league-category-work">
          <ol>{leagueWorks[category.track].map((field, index) => <li key={field.key}>
            <span>{index + 1}</span>
            <strong>{field.label}{!field.required && <small> (opsional)</small>}</strong>
            <em>{field.kind === "file" ? fileRule(field) : "Tautan"}. {field.hint}</em>
          </li>)}</ol>
          <PixelArt art={leagueArt.objectClipboard} className="league-category-object" />
        </div>
        <p className="league-category-note">Semuanya diunggah di Karya, Dashboard Peserta, paling lambat {dayLabel(techLeague.submission.closesAt)}, pukul 23.59 WIB, lalu terkunci.</p>
        <p className="league-category-note"><strong>Final:</strong> {category.final}</p>
      </section>

      <section aria-labelledby="league-category-themes">
        <h2 id="league-category-themes">Tema dan agen AI</h2>
        <p className="league-category-line">Tema: <strong>“{leagueTheme}”</strong></p>
        <p className="league-category-line">{category.theme}</p>
        {"agentHeading" in category && <h3>{category.agentHeading}</h3>}
        <ol className="league-category-rules">{category.agentRules.map((rule) => <li key={rule.title}><strong>{rule.title}</strong>{rule.text}</li>)}</ol>
      </section>

      <section aria-labelledby="league-category-judging">
        <h2 id="league-category-judging">Penilaian</h2>
        <div className="league-category-judging">{([["Preliminary", category.criteria.preliminary], ["Final", category.criteria.final]] as [string, LeagueJudging][]).map(([stage, judging]) => <div key={stage}>
          <h3>{stage}</h3>
          {judging.parts.map((part, index) => <dl key={index} className="league-category-criteria" aria-label={part.name ? `${stage}: ${part.name}` : stage}>
            {part.name && <p>{part.name}</p>}
            {part.items.map((item) => <div key={item.aspect}><dt>{item.aspect}{"detail" in item && <small>{item.detail}</small>}</dt><dd><span style={{ "--weight": item.weight / 30 } as CSSProperties} />{item.weight}%</dd></div>)}
          </dl>)}
          {judging.note && <p className="league-category-note">{judging.note}</p>}
        </div>)}</div>
        {"note" in category.criteria && <p className="league-category-note">{category.criteria.note}</p>}
      </section>

      <section aria-labelledby="league-category-prizes">
        <h2 id="league-category-prizes">Penghargaan</h2>
        <p className="league-category-line">Penghargaan pada tiap kategori bidang lomba:</p>
        <ul className="league-category-prizes">{leaguePrizes.map((prize, index) => <li key={prize.place} data-place={index + 1}><strong>{prize.place}</strong>{prize.prize}</li>)}</ul>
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

      <section aria-labelledby="league-category-help">
        <h2 id="league-category-help">Narahubung dan template</h2>
        <div className="league-category-help">
          <a className="league-category-contact" href={whatsapp(category.contact.phone)} target="_blank" rel="noreferrer">
            <PixelIcon name="whatsapp" size={24} />
            <span><small>Narahubung {category.name}</small>{category.contact.name}</span>
            <Arrow external size={20} />
          </a>
          <ul>{category.templates.map((template) => <li key={template.href}><a href={template.href} target="_blank" rel="noreferrer">{template.label} <Arrow external size={18} /></a></li>)}</ul>
        </div>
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
