import { Fragment, type CSSProperties } from "react";

import styles from "./story.module.css";

/**
 * A headline whose words rise one after another. *Asterisks* mark the accent
 * word. Screen readers get the sentence whole; the split copy is only drawn.
 */
export function Words({ text }: { text: string }) {
  return (
    <>
      <span className="sr-only">{text.replaceAll("*", "")}</span>
      <span aria-hidden>
        {text.split(" ").map((word, i) => {
          const Word = word.startsWith("*") ? "em" : "span";
          return (
            <Fragment key={i}>
              <Word
                className={styles.word}
                style={{ "--i": i } as CSSProperties}
              >
                {word.replaceAll("*", "")}
              </Word>{" "}
            </Fragment>
          );
        })}
      </span>
    </>
  );
}
