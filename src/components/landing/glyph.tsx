// Solid drawings for the sample day, on a 24 by 24 grid.
const drawings = {
  coffee:
    "M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 9.5h1.5a2.5 2.5 0 0 1 0 5H16V13h1.5a1 1 0 0 0 0-2H16zM7 3h1.6v3H7zM11 3h1.6v3H11z",
  cutlery:
    "M7 2h1.5v6H10V2h1.5v7a3 3 0 0 1-2 2.8V22h-2.5V11.8A3 3 0 0 1 5 9V2h1.5v6H7zM15 2c2.5 0 4 3 4 6.5 0 2-.8 3.5-2 4V22h-2.5V2z",
  star: "M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z",
  leaf: "M20 3C10 3 4 8 4 14c0 1.5.4 2.8 1 4l-2 3h2.6l1.2-1.7C8 20.3 9.5 21 11 21c7 0 9-9 9-18zm-4 4c-3 2-6.5 5.5-8.3 9.5",
  train:
    "M7 2h10a3 3 0 0 1 3 3v10a3 3 0 0 1-2.5 3l1.5 3h-2.5l-1.2-2.5H8.7L7.5 21H5l1.5-3A3 3 0 0 1 4 15V5a3 3 0 0 1 3-3zm-.5 3.5V11h11V5.5zM8 13a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 8 13zm8 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z",
  people:
    "M8.5 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM2 20c0-4 3-6.5 6.5-6.5S15 16 15 20zM16 5a3 3 0 1 1 0 6zM16.5 13.5c3 .2 5.5 2.5 5.5 6.5h-5c0-2.6-.8-4.7-2-6z",
};

export type GlyphName = keyof typeof drawings;

export function Glyph({ name }: { name: GlyphName }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24">
      <path fill="currentColor" fillRule="evenodd" d={drawings[name]} />
    </svg>
  );
}
