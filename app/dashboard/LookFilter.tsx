/** Video the previews show until another one is picked. */
export const SAMPLE_VIDEO = "/auto-cut/sample.mp4";

/** Makes the colours of a look usable as `filter: url(#id)`. */
export function LookFilter({ id, matrix }: { id: string; matrix: number[] | undefined }) {
  // The app's offsets are 0–255, the browser's 0–1.
  const values = matrix?.map((value, i) => (i % 5 === 4 ? value / 255 : value)).join(" ");
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
      <filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
        {values && <feColorMatrix type="matrix" values={values} />}
      </filter>
    </svg>
  );
}
