import Link from "next/link";
import { permissionCatalog, type Permission } from "gdgoc-api/packages/shared/src/lib/permissions";

/** What a staff page shows to someone without its permission (#700), instead of asking the server and showing its refusal. */
export function NoAccess({ permission }: { permission: Permission }) {
  return <div className="app-panel" role="status">
    <h2>Belum ada akses ke halaman ini.</h2>
    <p>Halaman ini untuk pemegang izin “{permissionCatalog[permission].label}”. Izin diberikan lewat peran oleh pengurus yang mengelola peran.</p>
    <Link className="button button-blue" href="/dashboard">Ke ringkasan</Link>
  </div>;
}
