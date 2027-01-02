import { Fragment } from "react";

// Author, licence and Wikimedia Commons file of every sample photo, as listed
// in public/prototype/photos/CREDITS.md.
const photos = {
  "alfama-tram": [
    "Sonse",
    "CC BY 2.0",
    "Tram_Line_28_in_Alfama_(50662582522).jpg",
  ],
  "journey-rails": [
    "Insightwm",
    "CC BY-SA 4.0",
    "Hisatsu_Orange_line_coastal_trackage.jpg",
  ],
  "journey-wing": [
    "PierreSelim",
    "CC BY-SA 3.0",
    "Embraer_190_-_Wing_and_winglet_at_sunset.jpg",
  ],
  "kyoto-arashiyama": [
    "Losthornet",
    "CC BY-SA 4.0",
    "Togetsukyo_Bridge_and_river_weir_in_Arashiyama,_Kyoto,_May_2023.jpg",
  ],
  "lisbon-castle": [
    "Miguel Vieira",
    "CC BY 2.0",
    "View_from_Miradouro_de_São_Pedro_de_Alcântara_(5703727643).jpg",
  ],
  "rome-saint-peter": [
    "Christoph Strässler",
    "CC BY-SA 2.0",
    "Tiber_and_St._Peter's_Basilica,_Rome,_Italy.jpg",
  ],
  "tokyo-shinjuku": [
    "Morio",
    "CC BY-SA 3.0",
    "Skyscrapers_of_Shinjuku_2009_January.jpg",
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
  "CC BY-SA 2.0": "licenses/by-sa/2.0/",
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
      {i > 0 && "; "}
      <PhotoCredit photo={photo} />
    </Fragment>
  ));
}
