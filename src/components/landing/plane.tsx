import styles from "./story.module.css";

// A narrow-body airliner seen from above, nose to the right.
const body = (
  <>
    <rect x="131" y="83.2" width="24" height="9.6" rx="4.8" />
    <rect x="131" y="147.2" width="24" height="9.6" rx="4.8" />
    <path d="M153 112 L101 27.5 Q98.5 23.5 94 24 L86.5 25 Q84 25.5 85 28.5 L107 85 L100.5 112 Z" />
    <path d="M153 128 L101 212.5 Q98.5 216.5 94 216 L86.5 215 Q84 214.5 85 211.5 L107 155 L100.5 128 Z" />
    <path d="M54 115 L31.5 86.5 Q30 84.6 27.4 84.8 L22.6 85.2 Q20.6 85.5 21.4 87.6 L32.5 117 Z" />
    <path d="M54 125 L31.5 153.5 Q30 155.4 27.4 155.2 L22.6 154.8 Q20.6 154.5 21.4 152.4 L32.5 123 Z" />
    <path d="M224 120 C223.4 114.6 213 110.6 198 110.4 L76 110.6 C54 111.4 33 115.6 17 119.2 L17 120.8 C33 124.4 54 128.6 76 129.4 L198 129.6 C213 129.4 223.4 125.4 224 120 Z" />
  </>
);

/**
 * The drawing every plane on the page points at. Its colours are the custom
 * properties of whoever uses it: --hull, --detail, and --halo, a thin outline
 * that keeps it readable over a photograph.
 */
export function PlaneDrawing() {
  return (
    <svg aria-hidden className="absolute size-0">
      <symbol id="story-plane" viewBox="0 0 240 240">
        <g
          fill="none"
          stroke="var(--halo, transparent)"
          strokeWidth="7"
          strokeLinejoin="round"
        >
          {body}
        </g>
        <g fill="var(--hull)">{body}</g>
        <g fill="none" stroke="var(--detail)" strokeLinecap="round">
          <path
            d="M207.5 113.4 C212.6 114.6 216 117 216.8 120 C216 123 212.6 125.4 207.5 126.6"
            strokeWidth="2.2"
            opacity=".55"
          />
          <path d="M60 120 L19 120" strokeWidth="2.4" opacity=".4" />
          <path d="M196 120 L70 120" strokeWidth="5.5" opacity=".1" />
          <path
            d="M143 104 L99 32 M143 136 L99 208 M110 86 L103.5 111 M110 154 L103.5 129"
            strokeWidth="1.2"
            opacity=".28"
          />
          <path
            d="M153.4 85.2 L153.4 90.8 M153.4 149.2 L153.4 154.8"
            strokeWidth="1.6"
            opacity=".5"
          />
        </g>
      </symbol>
    </svg>
  );
}

export function Plane({
  className,
  part,
}: {
  className: string;
  part?: string;
}) {
  return (
    <svg aria-hidden className={className} data-part={part}>
      <use href="#story-plane" />
    </svg>
  );
}

/** The way from the ticket up into the sky. Lies over the opening scene. */
export function TakeOff() {
  return (
    <svg aria-hidden className={`${styles.route} ${styles.takeOff}`}>
      <mask id="story-flown" maskUnits="userSpaceOnUse">
        <path data-part="take-off-mask" pathLength="1" />
      </mask>
      <path data-part="take-off-ahead" className={styles.ahead} />
      <path
        data-part="take-off-flown"
        className={styles.flown}
        mask="url(#story-flown)"
      />
    </svg>
  );
}
