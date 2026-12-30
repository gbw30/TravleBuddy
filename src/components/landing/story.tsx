"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { Plane, PlaneDrawing } from "./plane";
import { playStory } from "./story-engine";
import styles from "./story.module.css";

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
      {/* Stamps are pressed in ink, so their edges are never quite straight. */}
      <svg aria-hidden className="absolute size-0">
        <filter id="story-ink" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".09"
            numOctaves="3"
            result="noise"
          />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.6" />
        </filter>
      </svg>
      <div aria-hidden data-part="sky" className={styles.sky}>
        <i data-part="sun" data-qa="landing-sun" className={styles.sun} />
        <canvas data-part="painted" className={styles.painted} />
        <canvas data-part="trail" />
      </div>

      <div data-part="page" className={styles.page}>
        {children}
      </div>

      <Plane className={styles.shadow} part="shadow" />
      <div aria-hidden data-part="plane" className={styles.plane}>
        <div data-part="bank" className={styles.bank}>
          <Plane className={styles.byDay} />
          <Plane className={styles.byNight} part="by-night" />
        </div>
      </div>
    </div>
  );
}
