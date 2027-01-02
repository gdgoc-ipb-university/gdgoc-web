import { afterEach, describe, expect, it } from "vitest";
import { siteLinks } from "gdgoc-api/packages/shared/src/lib/bot-api";
import { leagueCategoryGuide, leagueGuide } from "gdgoc-api/packages/shared/src/lib/bot-league";
import { leagueCategories } from "gdgoc-api/packages/shared/src/lib/league-categories";
import { leagueFaq } from "gdgoc-api/packages/shared/src/lib/league-faq";
import { leagueWorks } from "gdgoc-api/packages/shared/src/lib/league-submission";
import { techLeague, techLeagueFees } from "gdgoc-api/packages/shared/src/lib/tech-league";

const league = "https://league.staging.example";
const links = siteLinks({ SITE_URL: "https://staging.example", LEAGUE_URL: league });
const keys = (value: object) => Object.keys(value).sort();
const books = { ...techLeague.guidebooks };
afterEach(() => Object.assign(techLeague.guidebooks, books));

/** Every link in a text, as the bot finds them. */
const linksIn = (text: string) => text.match(/https?:\/\/[^\s)"]+/g) ?? [];

describe("the league guide", () => {
  it("sends only these fields", () => {
    const guide = leagueGuide(links);
    expect(keys(guide)).toEqual(["categories", "entrants", "faq", "fees", "links", "prizes", "registration", "submission", "teamSize", "theme", "url", "withdrawal"]);
    expect(keys(guide.registration)).toEqual(["end", "endsAt", "start", "startsAt"]);
    expect(keys(guide.fees)).toEqual(["payWithinDays", "per", "waves"]);
    for (const wave of guide.fees.waves) expect(keys(wave)).toEqual(["end", "endsAt", "key", "label", "price", "start", "startsAt"]);
    for (const category of guide.categories) expect(keys(category)).toEqual(["guidebook", "name", "slug", "summary", "templates", "track", "url"]);
    expect(keys(guide.withdrawal)).toEqual(["kinds", "refund", "rule", "statement"]);
    for (const item of guide.faq) expect(keys(item)).toEqual(["question", "text", "topic"]);
    expect(keys(guide.links)).toEqual(["faq", "files", "help", "helpdesk", "register", "rubric", "schedule", "twibbon"]);
  });

  it("gives the windows as the site keeps them: registration from 14.00 WIB on its first day to the end of its last", () => {
    const { registration, submission, fees } = leagueGuide(links);
    expect(registration).toEqual({
      start: techLeague.registration.opensAt, end: techLeague.registration.closesAt,
      startsAt: Date.parse(`${techLeague.registration.opensAt}T14:00:00+07:00`), endsAt: Date.parse(`${techLeague.registration.closesAt}T00:00:00+07:00`) + 86_400_000,
    });
    expect(submission).toMatchObject({ start: techLeague.submission.opensAt, end: techLeague.submission.closesAt });
    expect(fees.waves.map((wave) => [wave.key, wave.price])).toEqual(techLeagueFees.waves.map((wave) => [wave.key, wave.price]));
    expect(fees.payWithinDays).toBe(techLeagueFees.payment.windowDays);
  });

  it("links the categories' pages on the league host, their guidebook PDFs and templates", () => {
    const guide = leagueGuide(links);
    expect(guide.url).toBe(`${league}/`);
    expect(guide.categories.map((category) => category.slug)).toEqual(leagueCategories.map((category) => category.slug));
    const software = guide.categories[0];
    expect(software.url).toBe(`${league}/kategori/software-development`);
    expect(software.guidebook).toEqual({ url: `${league}/league/guidebook/software-development.pdf`, download: `${league}/league/guidebook/software-development.pdf` });
    expect(software.templates.map((template) => template.url)).toEqual(leagueCategories[0].templates.map((template) => template.href));
  });

  it("links under /league on the main host where the league has none", () => {
    const guide = leagueGuide(siteLinks({ SITE_URL: "https://staging.example" }));
    expect(guide.url).toBe("https://staging.example/league");
    expect(guide.links.schedule).toBe("https://staging.example/league/jadwal");
    expect(guide.categories[1].guidebook?.url).toBe("https://staging.example/league/guidebook/ui-ux-design.pdf");
  });

  it("follows a guidebook to Drive, and says null while one isn't shared", () => {
    Object.assign(techLeague.guidebooks, { software: "https://drive.google.com/file/d/abc123/view", uiux: null });
    const [software, uiux] = leagueGuide(links).categories;
    expect(software.guidebook).toEqual({ url: "https://drive.google.com/file/d/abc123/view", download: "https://drive.google.com/uc?export=download&id=abc123" });
    expect(uiux.guidebook).toBeNull();
  });

  it("sends the FAQ as text with absolute links, leaving out the answer with the narahubung's numbers", () => {
    const { faq } = leagueGuide(links);
    const site = leagueFaq(techLeague);
    expect(faq.map((item) => item.question)).toEqual(site.map((item) => item.question).filter((question) => question !== "Saya punya pertanyaan lain."));
    const fee = faq.find((item) => item.question === "Berapa biaya pendaftarannya?")!;
    expect(fee.text).toContain("Rp69.000 per tim untuk gelombang awal");
    const rules = faq.find((item) => item.question === "Di mana aturan lengkapnya?")!;
    expect(rules.text).toContain(`Software Development (${league}/league/guidebook/software-development.pdf)`);
    for (const link of faq.flatMap((item) => linksIn(item.text))) expect(link).toMatch(/^https:\/\//);
  });

  it("sends nobody's contact, and no code", () => {
    const text = JSON.stringify([leagueGuide(links), ...leagueCategories.map((category) => leagueCategoryGuide(category.slug, links))]);
    for (const category of leagueCategories) {
      expect(text).not.toContain(category.contact.name);
      expect(text).not.toContain(category.contact.phone.replace(/\D/g, "").slice(-8));
    }
    expect(text).not.toMatch(/wa\.me|whatsapp/i);
    expect(text).not.toMatch(/"(?:code|inviteCode|teamCode|contact|phone|email)":/);
  });
});

describe("a category's guidebook", () => {
  it("is the category's own text, word for word, with what a team hands in", () => {
    for (const category of leagueCategories) {
      const guide = leagueCategoryGuide(category.slug, links)!;
      expect(keys(guide)).toEqual(["agentHeading", "agentRules", "background", "criteria", "description", "final", "goals", "guidebook", "name", "slug", "summary", "templates", "theme", "track", "url", "works"]);
      expect(guide).toMatchObject({ name: category.name, description: category.description, background: category.background, theme: category.theme, final: category.final, goals: [...category.goals] });
      expect(guide.works.map((work) => work.label)).toEqual(leagueWorks[category.track].map((field) => field.label));
      const weights = (stage: typeof guide.criteria.preliminary) => stage.parts.map((part) => part.items.reduce((sum, item) => sum + item.weight, 0));
      expect(weights(guide.criteria.preliminary).every((sum) => sum === 100)).toBe(true);
      expect(weights(guide.criteria.final)).toEqual([100]);
    }
  });

  it("says each file's format and size, and the sites a link may be on", () => {
    const software = leagueCategoryGuide("software-development", links)!;
    expect(software.works[0]).toEqual({ label: "Proposal Teknis", required: true, kind: "file", rule: "PDF, maksimal 10 MB", hosts: null, hint: leagueWorks.software[0].hint });
    expect(software.works.find((work) => work.label === "Tautan repositori kode")).toMatchObject({ kind: "link", rule: null, hosts: ["github.com", "gitlab.com"] });
    const uiux = leagueCategoryGuide("ui-ux-design", links)!;
    expect(uiux.agentHeading).toBe("Kriteria Wajib AI Agent pada UI/UX");
    expect(uiux.criteria.preliminary.parts.map((part) => part.name)).toEqual(["Penilaian Proposal", "Penilaian Design UI/UX"]);
    expect(uiux.criteria.note).toContain("60%");
    expect(leagueCategoryGuide("business-plan", links)!.agentHeading).toBeNull();
  });

  it("is null for a slug that isn't a category", () => {
    for (const slug of ["", "software", "Software-Development", "../faq"]) expect(leagueCategoryGuide(slug, links)).toBeNull();
  });
});
