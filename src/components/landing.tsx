import { Header } from "@/components/header";
import { Hero } from "@/components/hero";
import { JoinFooterView } from "@/components/join-footer";
import { DariIpbUntukBogor } from "@/components/journey/bogor";
import { Journey } from "@/components/journey/journey";
import { Kenalan, StartLine } from "@/components/journey/kenalan";
import { TigaMisi } from "@/components/journey/missions";
import { PilihJalurmu } from "@/components/journey/programs";
import { SetahunBersama } from "@/components/journey/setahun";
import { OsdBar } from "@/components/osd-bar";
import { memberOprecStatus } from "@/lib/member-oprec-status";
import "@/components/journey/journey.css";

/**
 * The landing page: the hero, then the member journey (#165), a road through five chapters, then the footer.
 * The header's scrollspy follows `#community`, `#explore` and `#join`, and the on-screen display along the bottom
 * (#316) follows the chapters. While member intake is open, the hero opens its popup (#211) once the loading screen is
 * gone. The hero and the footer ask members to join only while the member oprec is open (#464).
 */
export async function Landing() {
  const oprec = await memberOprecStatus();
  return (
    <>
      <a className="skip-link" href="#community">
        Lewati ke konten
      </a>
      <Header />
      <main>
        <Hero oprecOpen={oprec.open} />
        <Journey>
          <StartLine />
          <Kenalan />
          <TigaMisi />
          <PilihJalurmu />
          <SetahunBersama />
          <DariIpbUntukBogor />
        </Journey>
      </main>
      <JoinFooterView oprec={oprec} />
      <OsdBar />
    </>
  );
}
