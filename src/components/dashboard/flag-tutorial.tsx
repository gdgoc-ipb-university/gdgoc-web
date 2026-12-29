"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components";
import { api } from "@/lib/backend/api";
import { useMutation } from "@/lib/backend/hooks";
import { readableError } from "@/lib/draft-session";
import { RichTextView } from "../rich-text-view";
import { DashboardDialog, DialogContent, DialogFooter } from "./data-table";
import { optionsNow, type Challenge, type FlagTutorial } from "./flag-task";

/** A flag task's optional tutorial for members new to such tasks (#970): its price before, the text after. */

const number = new Intl.NumberFormat("id-ID");

export function MemberTutorial({ assignmentId, ...rest }: { assignmentId: string; challenge: Challenge; open: boolean }) {
  const openTutorial = useMutation(api.assignments.openTutorial);
  return <TutorialBlock {...rest} onOpen={() => openTutorial({ assignmentId })} />;
}

/**
 * Below the flag form: the offer while the task takes flags, the tutorial once opened, and for a solver the same for free.
 * Nothing opens, and nothing is recorded, before the member confirms the price.
 */
export function TutorialBlock({ challenge, open, onOpen }: { challenge: Challenge; open: boolean; onOpen: () => Promise<FlagTutorial> }) {
  const { mine, tutorial } = challenge;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The answer itself, shown until the task's own read has it too.
  const [answer, setAnswer] = useState<FlagTutorial | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (answer) heading.current?.focus(); }, [answer]);
  if (!tutorial) return null;
  const { cost } = tutorial;
  const solved = Boolean(mine);
  async function read() {
    setBusy(true); setError("");
    try { setAnswer(await onOpen()); setAsking(false); }
    catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }
  if (tutorial.opened || answer) {
    const text = tutorial.opened ? tutorial.text : answer!.text;
    return <section className="dash-tutorial" aria-labelledby="tutorial-title">
      <h2 id="tutorial-title" tabIndex={-1} ref={heading}>Tutorial</h2>
      {!solved && open && <p className="app-small">Kamu sudah membuka tutorial ini, jadi poinmu di tugas ini dikurangi {number.format(cost)}.</p>}
      {text === null ? <p className="app-small">Tutorial ini sudah dihapus oleh admin.</p>
        : <RichTextView className="dash-tutorial-text" json={tutorial.opened ? tutorial.doc : answer!.doc} text={text} />}
    </section>;
  }
  if (!solved && !open) return null;
  const now = optionsNow(challenge, challenge.solves);
  return <section className="dash-tutorial" aria-labelledby="tutorial-title">
    <h2 id="tutorial-title">Butuh panduan langkah demi langkah?</h2>
    {solved ? <p>Tugas ini punya tutorial. Kamu sudah memecahkannya, jadi kamu bisa membacanya gratis dan poinmu tidak berubah.</p>
      : <>
        <p>Tugas ini punya tutorial untuk menemukan flag, yaitu kode rahasia yang kamu kirim di atas. Jika kamu membukanya, poinmu dikurangi {number.format(cost)} dan kamu tidak bisa mendapat first blood di tugas ini.</p>
        <p>{now.text}{now.dropping && " Nilainya terus turun sampai kamu memecahkannya."}</p>
      </>}
    <button type="button" className="button button-quiet" data-write disabled={busy} onClick={() => { if (solved) void read(); else { setError(""); setAsking(true); } }}>{solved ? busy ? "Membuka…" : "Baca tutorial" : "Buka tutorial"}</button>
    {solved && error && <p className="field-error" role="alert">{error}</p>}
    <DashboardDialog open={asking && !solved} onClose={() => setAsking(false)} busy={busy} title="Buka tutorial?" alert>
      <DialogContent>
        <p className="dash-dialog-body">Membuka tutorial mengurangi {number.format(cost)} poin dari nilaimu di tugas ini.</p>
        <dl className="dash-tutorial-options">
          <div><dt>Tanpa tutorial{now.fixed ? "" : ", sekarang"}</dt><dd>{number.format(now.without)} poin</dd></div>
          <div><dt>Dengan tutorial{now.fixed ? "" : ", sekarang"}</dt><dd>{number.format(now.withTutorial)} poin</dd></div>
        </dl>
        <ul className="dash-tutorial-terms">
          {now.dropping && <li>Kedua nilai itu terus turun sampai kamu memecahkan tugas ini.</li>}
          <li>Kamu tidak bisa lagi mendapat first blood di tugas ini.</li>
          <li>Ini tidak bisa dibatalkan, meski tutorialnya tidak jadi kamu baca.</li>
        </ul>
        {error && <p className="field-error" role="alert">{error}</p>}
      </DialogContent>
      <DialogFooter>
        <Button className="dash-dialog-button" isDisabled={busy} onPress={() => setAsking(false)}>Batal</Button>
        <Button className="dash-dialog-button" data-primary data-write isDisabled={busy} onPress={() => void read()}>{busy ? "Membuka…" : "Ya, buka tutorial"}</Button>
      </DialogFooter>
    </DashboardDialog>
  </section>;
}
