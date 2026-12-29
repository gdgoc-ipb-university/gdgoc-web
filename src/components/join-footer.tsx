import { Arrow } from "./icons";
import { DecodeText } from "./decode-text";
import { Entrances } from "./entrances";
import { PixelClusters } from "./pixel-clusters";
import { Reveal } from "./reveal";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import { closedMessage, oprecClosed } from "gdgoc-api/packages/shared/src/lib/member-oprec";
import { memberOprecStatus, type PublicOprec } from "@/lib/member-oprec-status";
import { team } from "@/lib/team";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";
import Link from "next/link";
import { BogorRun } from "./bogor-run";

/** The finale's letter tiles (#317): GDGOC IPB, one Google colour and a small tilt each. */
const tiles = [
  ["G", "blue", -4], ["D", "red", 3], ["G", "yellow", -3], ["O", "blue", 5], ["C", "green", -4],
  ["I", "red", 4], ["P", "yellow", -5], ["B", "green", 3],
] as const;

/**
 * The join section and the footer. Its title closes the landing's tape (#317): "Jadi bagian dari" above tilted letter
 * tiles, with pixel clusters in the section's top corners. The tiles are decoration drawn from `data-letter`; the
 * heading's text is the hidden "GDGoC IPB" beside them. Bogor Run and the directory below are as they were.
 * While the member oprec is closed (#464) it asks visitors to the Discord server instead, with the owners' message.
 */
export async function JoinFooter() {
  return <JoinFooterView oprec={await memberOprecStatus()} />;
}

/** The footer for a known oprec state, for pages that read it already (the landing) and for tests. */
export function JoinFooterView({ oprec }: { oprec: PublicOprec }) {
  return (
    <footer id="join" className="join-footer" aria-labelledby="join-heading">
      <BogorRun
        invitation={
          <Entrances>
            <Reveal className="join-copy">
              <p className="eyebrow">JADI MEMBER GDGOC IPB</p>
              <h2 id="join-heading" className="finale-title" data-enter="">
                <DecodeText>Jadi bagian dari</DecodeText>{" "}
                <span className="visually-hidden">GDGoC IPB</span>
                <span className="finale-tiles" aria-hidden="true">
                  {tiles.map(([letter, color, tilt], index) => (
                    <i key={index} data-letter={letter} data-color={color} style={{ "--r": `${tilt}deg`, "--k": index } as React.CSSProperties} />
                  ))}
                </span>
              </h2>
              <p className="join-description">
                Temukan teman belajar, ikuti kegiatan teknologi, dan kembangkan proyekmu
                bersama komunitas mahasiswa Bogor
              </p>
              {oprec.open ? <>
                <Link className="button button-blue" href="/dashboard">
                  Gabung member <Arrow />
                </Link>
                <p className="join-note">Daftar dengan akun Google · <Link href="/bergabung">Cara lain untuk bergabung</Link></p>
              </> : <>
                <a className="button button-blue" href={communityLinks.discord} target="_blank" rel="noreferrer">
                  Gabung server Discord <Arrow external />
                </a>
                <p className="join-note">{oprecClosed.title}. {closedMessage(oprec.message)} <Link href="/bergabung">Cara lain untuk bergabung</Link></p>
              </>}
            </Reveal>
          </Entrances>
        }
      >
        <div className="section-width">
          <div className="footer-directory">
            <div className="footer-identity">
              <p className="eyebrow">DARI KAMPUS, BUAT BOGOR</p>
              <p className="footer-wordmark">GDGoC <span>IPB</span></p>
              <p className="footer-chapter">Google Developer Group on Campus<br />IPB University</p>
              <p className="footer-signin">
                Login Google hanya dipakai untuk akun member dan akun peserta Tech League. Kami hanya menerima nama, email, foto profil,
                dan ID akun Google-mu. <Link href="/privasi#data-google">Data dari akun Google</Link>
              </p>
            </div>
            <nav aria-label="Jelajahi komunitas">
              <p className="eyebrow">KENALI KAMI</p>
              <Link href="/tentang">Tentang komunitas</Link>
              <Link href={team.path}>Tim {team.year}</Link>
              <Link href="/bergabung">Cara bergabung</Link>
              <Link href="/program">Program kami</Link>
              <Link href={techLeague.href}>Tech League</Link>
              <Link href="/dashboard/apresiasi">Apresiasi prestasi</Link>
              <Link href="/dashboard">Dashboard member</Link>
            </nav>
            <nav aria-label="Kanal komunitas">
              <p className="eyebrow">KABAR & KOLABORASI</p>
              <a href={communityLinks.instagram} target="_blank" rel="noreferrer">
                Instagram <Arrow external />
              </a>
              <a href={communityLinks.discord} target="_blank" rel="noreferrer">
                Discord <Arrow external />
              </a>
              <Link href="/privasi">Privasi</Link>
              <Link href="/ketentuan">Syarat Penggunaan</Link>
              <p className="footer-contact">Punya ide kolaborasi?<br />Hubungi @gdgoc.ipb</p>
            </nav>
          </div>
          <div className="footer-bottom">
            <span>© 2026 GDGoC IPB University</span>
            <span>Terbuka untuk berbagai jurusan, disatukan oleh teknologi</span>
          </div>
        </div>
      </BogorRun>
      <Entrances className="finale-clusters">
        <PixelClusters enter />
      </Entrances>
    </footer>
  );
}
