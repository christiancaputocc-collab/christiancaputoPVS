import type { ReactNode } from 'react';

/** The manufacturer on its own muted second line, under an item's label (COPY-028a §0.5). */
export function MakerLine({ maker }: { maker: string | null | undefined }) {
  const m = (maker ?? '').trim();
  return m ? <span className="pv-mfr pv-mfr-line">{m}</span> : null;
}

/** `Label · Maker` on one line, the maker muted: for short lists inside a dialog (COPY-028a §0.5). */
export function WithMaker({
  label,
  maker,
}: {
  label: ReactNode;
  maker: string | null | undefined;
}) {
  const m = (maker ?? '').trim();
  return (
    <>
      {label}
      {m ? <span className="pv-mfr"> · {m}</span> : null}
    </>
  );
}
