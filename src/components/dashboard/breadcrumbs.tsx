import Link from "next/link";
import { PixelIcon } from "../pixel-icons";

export type Crumb = { label: string; href?: string };

/**
 * Where a sub-page sits (#686): its parents as links, then the page itself, in place of a "Semua …" back link. A parent's
 * link may carry its list's URL state, so going back returns to the same view. Top-level pages need none: their title
 * and the sidebar already say where they are.
 */
export function Breadcrumbs({ trail }: { trail: readonly Crumb[] }) {
  return <nav className="dash-crumbs" aria-label="Lokasi halaman"><ol>
    {trail.map((crumb, index) => <li key={index}>
      {index > 0 && <PixelIcon name="chevron-right" size={16} className="dash-crumbs-sep" />}
      {crumb.href ? <Link href={crumb.href}>{crumb.label}</Link> : <span aria-current="page">{crumb.label}</span>}
    </li>)}
  </ol></nav>;
}
