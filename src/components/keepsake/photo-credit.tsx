import { Fragment } from "react";

// Author, licence and Wikimedia Commons file of every sample photo, as listed
// in public/prototype/photos/CREDITS.md.
const photos = {
  "alfama-tram": [
    "Sonse",
    "CC BY 2.0",
    "Tram_Line_28_in_Alfama_(50662582522).jpg",
  ],
  "fushimi-inari": [
    "Basile Morin",
    "CC BY-SA 4.0",
    "Torii_path_with_lantern_at_Fushimi_Inari_Taisha_Shrine,_Kyoto,_Japan.jpg",
  ],
  "meiji-jingu": [
    "Asanagi",
    "CC0",
    "Meiji_Shrine_Minami-sando-torii_2023-01-26.jpg",
  ],
  "national-museum": [
    "Wiiii",
    "CC BY-SA 3.0",
    "Tokyo_National_Museum,_Honkan_2010.jpg",
  ],
  "nezu-shrine": [
    "BWard 1997",
    "CC BY 4.0",
    "Senbon_Torii_-_Nezu_Shrine_29-5-2026.jpg",
  ],
  "rome-tiber": ["Jebulon", "CC0", "Sant'Angelo_bridge,_dusk,_Rome,_Italy.jpg"],
  "senso-ji": [
    "Guilhem Vellut",
    "CC BY 2.0",
    "Senso-ji_Temple_@_Asakusa_(14019477806).jpg",
  ],
  "tokyo-tower": ["David Kernan", "CC BY 4.0", "Tokyo_Tower,_Minato_City.jpg"],
  "yanaka-ginza": [
    "Yoshikazu Takada",
    "CC BY 2.0",
    "Yanaka_Ginza_shopping_street_(4041690725).jpg",
  ],
} as const;

const terms = {
  "CC BY 2.0": "licenses/by/2.0/",
  "CC BY 4.0": "licenses/by/4.0/",
  "CC BY-SA 3.0": "licenses/by-sa/3.0/",
  "CC BY-SA 4.0": "licenses/by-sa/4.0/",
  CC0: "publicdomain/zero/1.0/",
};

export type SamplePhoto = keyof typeof photos;

/** Who took a sample photo and under which licence. The licences ask for both links. */
export function PhotoCredit({ photo }: { photo: SamplePhoto }) {
  const [author, licence, file] = photos[photo];
  const link = "underline underline-offset-2";
  return (
    <>
      <a
        href={`https://commons.wikimedia.org/wiki/File:${file}`}
        className={link}
      >
        {author}
      </a>
      ,{" "}
      <a
        href={`https://creativecommons.org/${terms[licence]}`}
        className={link}
      >
        {licence}
      </a>
    </>
  );
}

/** The credits of several photos, each named once. */
export function PhotoCredits({ photos }: { photos: Iterable<SamplePhoto> }) {
  return [...new Set(photos)].map((photo, i) => (
    <Fragment key={photo}>
      {i > 0 && " · "}
      <PhotoCredit photo={photo} />
    </Fragment>
  ));
}
