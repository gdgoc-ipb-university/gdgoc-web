/**
 * Text the decode effect can play over (#313, `src/lib/decode.ts`). It renders the real text and an empty, hidden
 * layer; with no script, or with motion off, it is just the text.
 */
export function DecodeText({ children }: { children: string }) {
  return (
    <span className="decode" data-decode="">
      <span className="decode-text">{children}</span>
      <span className="decode-fx" aria-hidden="true" />
    </span>
  );
}
