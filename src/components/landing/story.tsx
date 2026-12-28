"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

import { Plane, PlaneDrawing } from "./plane";
import { playStory } from "./story-engine";
import styles from "./story.module.css";

// Clouds in three depths. Each: left and top in % of the window, width in % of
// it, and seconds to drift across a little and back.
const clouds = [
  {
    // How far a layer moves for each pixel scrolled.
    drift: 0.05,
    each: [
      [6, 14, 34, 64],
      [58, 52, 44, 82],
      [20, 96, 38, 70],
      [64, 132, 36, 76],
    ],
  },
  {
    drift: 0.11,
    each: [
      [70, 8, 26, 48],
      [-4, 64, 30, 56],
      [44, 118, 24, 44],
      [78, 170, 30, 60],
      [8, 214, 26, 52],
    ],
  },
  {
    drift: 0.2,
    each: [
      [30, 30, 18, 34],
      [84, 98, 20, 40],
      [2, 176, 18, 36],
      [60, 250, 22, 42],
      [24, 320, 18, 38],
    ],
  },
];

/**
 * The landing page as a scroll story: one day of travel, with a plane that
 * flies down the page. The scenes are its children, sent finished by the
 * server. Everything in here is drawn only while the story plays.
 */
export function Story({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => playStory(root.current!), []);

  return (
    <div ref={root} className={`keepsake-paper ${styles.story}`}>
      <PlaneDrawing />
      <div aria-hidden className={styles.sky}>
        {["haze", "warm", "dusk", "night", "stars"].map((layer) => (
          <i key={layer} data-part={layer} className={styles[layer]} />
        ))}
        {clouds.map(({ drift, each }) => (
          <div key={drift} data-drift={drift} className={styles.clouds}>
            {each.map(([x, y, width, seconds]) => (
              <i
                key={y}
                className={styles.cloud}
                style={
                  {
                    "--x": x,
                    "--y": y,
                    "--w": width,
                    "--d": `${seconds}s`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        ))}
      </div>

      <div data-part="page" className={styles.page}>
        <svg aria-hidden className={styles.route}>
          <path data-part="ahead" className={styles.ahead} />
        </svg>
        <svg aria-hidden data-part="flown" className={styles.route}>
          <path className={styles.flown} />
        </svg>
        {children}
      </div>

      <Plane className={styles.shadow} part="shadow" />
      <div aria-hidden data-part="plane" className={styles.plane}>
        <div data-part="bank" className={styles.bank}>
          <Plane className={styles.byDay} />
          <Plane className={styles.byNight} part="by-night" />
        </div>
      </div>
      <div aria-hidden data-part="rail" className={styles.rail}>
        <Plane className={styles.railPlane} part="rail-plane" />
      </div>
    </div>
  );
}
