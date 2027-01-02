import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { SIZED, smallerFiles } from "./photo-sizes";

const dir = "/prototype/photos/";
const read = (file: string) => readFile(join("public", file));

/** The width a JPEG says it has, in its start-of-frame segment. */
function widthOf(jpeg: Buffer): number {
  for (let at = 2; at < jpeg.length; at += 2 + jpeg.readUInt16BE(at + 2)) {
    const marker = jpeg[at + 1];
    if (marker === 0xc0 || marker === 0xc2) return jpeg.readUInt16BE(at + 7);
  }
  throw new Error("No frame in this file");
}

describe("the smaller files of a sample photo", () => {
  it.each(Object.keys(SIZED))(
    "exist at the width they are named for: %s",
    async (name) => {
      const files = smallerFiles(`${dir}${name}.jpg`)!.split(", ");
      expect(files).toHaveLength(3);
      for (const entry of files) {
        const [file, width] = entry.split(" ");
        const bytes = await read(file);
        expect(widthOf(bytes)).toBe(parseInt(width));
        // A cover of 64 pixels asks for the first, a card for the second.
        if (width === "240w") expect(bytes.length).toBeLessThan(15_000);
        if (width === "480w") expect(bytes.length).toBeLessThan(50_000);
      }
    },
  );

  it("are not made up for a photo with one size, or one from elsewhere", () => {
    expect(smallerFiles(`${dir}tokyo-tower.jpg`)).toBeUndefined();
    expect(smallerFiles(`${dir}constructor.jpg`)).toBeUndefined();
    expect(smallerFiles("https://example.com/senso-ji.jpg")).toBeUndefined();
  });
});
