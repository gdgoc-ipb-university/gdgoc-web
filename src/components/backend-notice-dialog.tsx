"use client";

import { Button, Dialog, Heading, Modal, ModalOverlay } from "react-aria-components/Modal";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import { Arrow } from "./icons";
import { PixelIcon } from "./pixel-icons";
import "./member-intake.css";
import "./backend-notice.css";

/**
 * The backend move, in the member intake popup's card (#211, #878). A modal dialog: focus moves in, stays inside and goes
 * back on close, the page behind is inert, and Escape, Tutup, Mengerti or a click outside close it.
 */
export function BackendNoticeDialog({ isOpen, onClose, challengeUrl }: { isOpen: boolean; onClose: () => void; challengeUrl: string | null }) {
  return <ModalOverlay className="intake-overlay" isOpen={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} isDismissable data-lenis-prevent>
    <Modal className="intake-modal">
      {/* react-aria hides the rest of the page instead of setting aria-modal; say it too, for assistive tech that reads it. */}
      <Dialog className="intake-dialog backend-notice" render={(props) => <section {...props} role="dialog" aria-modal="true" />}>
        <div className="intake-head">
          <p className="eyebrow">GDGoC IPB · Pembaruan situs</p>
          <Button className="intake-close" aria-label="Tutup" onPress={onClose}><PixelIcon name="close" size={24} /></Button>
        </div>
        <div className="intake-body">
          <Heading slot="title" level={2} className="intake-title backend-notice-title">Backend kami sudah pindah</Heading>
          <p className="intake-who">Situs GDGoC IPB kini berjalan di Elysia, Bun, dan PostgreSQL, jadi lebih cepat dan efisien.</p>
          <p className="intake-who backend-notice-ask">
            Ada yang terasa janggal? Kabari kami di <a href={communityLinks.discord} target="_blank" rel="noreferrer">Discord<span className="sr-only"> (buka tab baru)</span></a>.
          </p>
        </div>
        <div className="intake-actions">
          <Button className="button button-blue" onPress={onClose}>Mengerti</Button>
          {challengeUrl && <a className="button intake-secondary" href={challengeUrl} target="_blank" rel="noreferrer">Ikut Challenge-nya <Arrow external size={20} /><span className="sr-only"> (buka tab baru)</span></a>}
        </div>
      </Dialog>
    </Modal>
  </ModalOverlay>;
}
