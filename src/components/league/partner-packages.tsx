import { PixelIcon } from "@/components/pixel-icons";
import { rupiah } from "gdgoc-api/packages/shared/src/lib/league-prices";
import { mediaComparison, mediaExecution, mediaPackages, mediaTerms, otherPartnerships, partnerProposals, sponsorComparison, sponsorPackages, sponsorReasons, type PartnerCell, type PartnerGroup, type PartnerRow } from "@/lib/league-partner";
import { PartnerSection, ProposalDownload } from "./partner";

/** A cell of a comparison: a check, a dash, or the value, each with words for a screen reader. */
function Cell({ value }: { value: PartnerCell }) {
  if (value === true) return <td data-mark="yes"><PixelIcon name="check" size={20} /><span className="visually-hidden">Ya</span></td>;
  if (value === false) return <td data-mark="no"><span aria-hidden="true">–</span><span className="visually-hidden">Tidak</span></td>;
  return <td>{value}</td>;
}

/**
 * A comparison table, one column per package, its header in the packages' colours: `groups` splits the rows under
 * headings, `rows` is one ungrouped list. It scrolls sideways inside its frame on a phone, never the page.
 */
function Comparison({ caption, columns, groups, rows }: { caption: string; columns: readonly { name: string; sub?: string; color: string }[]; groups?: readonly PartnerGroup[]; rows?: readonly PartnerRow[] }) {
  const body = (items: readonly PartnerRow[]) => items.map((row) => <tr key={row.label}><th scope="row">{row.label}</th>{row.cells.map((cell, index) => <Cell key={index} value={cell} />)}</tr>);
  return <div className="league-partner-table" role="region" aria-label={caption} tabIndex={0}>
    <table>
      <caption className="visually-hidden">{caption}</caption>
      <thead><tr><th scope="col">Benefit</th>{columns.map((column) => <th key={column.name} scope="col" data-color={column.color}>{column.name}{column.sub && <small>{column.sub}</small>}</th>)}</tr></thead>
      {groups ? groups.map((group) => <tbody key={group.name}>
        <tr className="league-partner-group"><th scope="rowgroup" colSpan={columns.length + 1}>{group.name}</th></tr>
        {body(group.rows)}
      </tbody>) : <tbody>{body(rows ?? [])}</tbody>}
    </table>
  </div>;
}

const tierColors = ["bronze", "silver", "gold", "platinum"] as const;

/** The sponsorship section: why sponsor, the four packages, their full comparison and the other forms of partnership. */
export function SponsorPackages() {
  return <PartnerSection id="sponsorship" title="Sponsorship" line="Empat paket untuk memperkenalkan brand, produk, dan peluang karier kepada mahasiswa dan pelajar di seluruh Indonesia.">
    <h3>Keuntungan bagi sponsor</h3>
    <ul className="league-partner-reasons">{sponsorReasons.map((reason, index) => <li key={reason.title} data-color={(["blue", "red", "yellow", "green"] as const)[index]}><strong>{reason.title}</strong>{reason.text}</li>)}</ul>
    <h3>Paket sponsorship</h3>
    <ul className="league-partner-packages">{sponsorPackages.map((item, index) => <li key={item.name} data-tier={tierColors[index]}>
      <strong>{item.name}</strong>
      <small>{item.tier}</small>
      <b>{rupiah(item.price)}</b>
      <span>Estimasi nilai benefit {rupiah(item.value)}</span>
      <ul>{item.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>
    </li>)}</ul>
    <h3>Perbandingan paket</h3>
    <Comparison caption="Perbandingan benefit paket sponsorship" columns={sponsorPackages.map((item, index) => ({ name: item.name, sub: item.tier, color: tierColors[index] }))} groups={sponsorComparison} />
    <p className="league-partner-note"><strong>Early partnership benefit.</strong> Konfirmasi lebih awal untuk mendapatkan tambahan konten carousel kolaboratif sesuai paket. Benefit dapat disesuaikan berdasarkan kesepakatan kedua pihak; estimasi nilai benefit dihitung berdasarkan rate card internal Tech League.</p>
    <h3>Bentuk kerja sama lainnya</h3>
    <ul className="league-partner-others">{otherPartnerships.map((item) => <li key={item.name} data-color={item.color}><strong>{item.name}</strong>{item.text}</li>)}</ul>
    <div className="league-partner-downloads"><ProposalDownload proposal={partnerProposals.sponsorship} /></div>
  </PartnerSection>;
}

/** The media partner section: the three barter packages, what each side gives, how each is carried out, and the terms. */
export function MediaPackages() {
  const columns = mediaPackages.map((item) => ({ name: item.name, color: item.color }));
  return <PartnerSection id="media-partner" title="Media partner" line="Tiga paket barter, tanpa pembayaran tunai, untuk media kampus, komunitas, portal berita, hingga media nasional.">
    <ul className="league-partner-media">{mediaPackages.map((item) => <li key={item.name} data-color={item.color}><strong>{item.name}</strong><span>{item.for}</span></li>)}</ul>
    <h3>Kontribusi dan benefit</h3>
    <Comparison caption="Kontribusi dan benefit paket media partner" columns={columns} groups={mediaComparison} />
    <h3>Ketentuan pelaksanaan</h3>
    <Comparison caption="Pelaksanaan kontribusi media partner per paket" columns={columns} rows={mediaExecution} />
    <h3>Ketentuan umum</h3>
    <ul className="league-partner-terms">{mediaTerms.map((term) => <li key={term}>{term}</li>)}</ul>
    <div className="league-partner-downloads"><ProposalDownload proposal={partnerProposals.mediaPartner} /></div>
  </PartnerSection>;
}
