import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { LeagueFooter } from "@/components/league/footer";
import { LeagueHeader } from "@/components/league/header";
import { LeagueOpening } from "@/components/league/opening";
import { LeaguePageFrame } from "@/components/league/page-frame";
import { LeagueTwibbonCaption } from "@/components/league/twibbon-caption";
import { TwibbonMaker } from "@/components/twibbon/twibbon-maker";
import { breadcrumbJsonLd } from "@/lib/breadcrumb";
import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";
import { leagueArt } from "@/lib/league-art";
import { leaguePageMetadata, leaguePageUrl } from "@/lib/league-pages";
import { techLeague, techLeagueTwibbon } from "gdgoc-api/packages/shared/src/lib/tech-league";
import "../../dashboard/apresiasi.css";
import "../../twibbon/twibbon.css";

/**
 * Tech League's twibbon maker (#512): the member maker's engine with the league's frame and caption, in the league's
 * own header and footer. Its post is one of the documents Dokumen asks of every member. The caption names a signed-in
 * participant's campus or school and their team's category (#654).
 */
export const metadata: Metadata = leaguePageMetadata("/twibbon", "Twibbon", "Buat twibbon Tech League dengan fotomu, atur posisinya, lalu unduh hasilnya dan salin teks untuk Instagram.", "league-twibbon");

const steps = [
  { title: "Pilih foto", text: "Pakai foto yang wajahnya terlihat jelas. Foto diproses di perangkatmu dan tidak diunggah ke mana pun." },
  { title: "Atur, lalu unduh", text: `Geser dan perbesar foto sampai pas di bingkai, lalu tekan Unduh twibbon. Hasilnya ${techLeagueTwibbon.width} × ${techLeagueTwibbon.height} piksel, ukuran postingan feed Instagram.` },
  { title: "Unggah ke Instagram", text: "Unggah twibbon dengan caption dari halaman ini, dan pastikan @gdgoc.ipb ditandai." },
] as const;

export default function LeagueTwibbonPage() {
  return <>
    <JsonLd data={breadcrumbJsonLd([{ name: "Tech League", path: techLeague.url }, { name: "Twibbon", path: leaguePageUrl("/twibbon") }])} />
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <LeaguePageFrame>
      <LeagueHeader />
      <main id="main" className="league-detail league-twibbon section-width">
        <LeagueOpening title="Twibbon Tech League" line="Pasang fotomu di bingkai Tech League 2026, unduh, lalu unggah ke Instagram." art={leagueArt.gogoThumbsUp} />
        <TwibbonMaker config={techLeagueTwibbon} caption={<LeagueTwibbonCaption />} />
        <section className="league-twibbon-steps" aria-labelledby="twibbon-steps">
          <h2 id="twibbon-steps">Cara pakai</h2>
          <ol className="support-steps">{steps.map((step, index) => <li key={step.title}>
            <span className="support-step-number">{String(index + 1).padStart(2, "0")}</span>
            <div><strong>{step.title}</strong><p>{step.text}</p></div>
          </li>)}
          <li>
            <span className="support-step-number">04</span>
            <div><strong>Simpan buktinya</strong><p>Tangkapan layar unggahanmu adalah bukti unggahan twibbon. Kapten mengunggahnya untuk setiap anggota di <a href={leagueHref("/peserta/dokumen")}>Dokumen, Dashboard Peserta</a>.</p></div>
          </li></ol>
        </section>
      </main>
    </LeaguePageFrame>
    <LeagueFooter />
  </>;
}
