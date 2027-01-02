import styles from "./papers.module.css";

/** "Flight · Osaka → Tokyo", as a ticket is saved, in words: "Flight, Osaka to Tokyo". */
export const inWords = (title: string) =>
  title.replace(/^(Flight|Train|Bus|Ferry) · (.+) → (.+)$/, "$1, $2 to $3");

/** Something booked. Navy for the journey, plum for a table or another reservation. */
export function TicketStub({
  time,
  title,
  note,
  reservation = false,
  small = false,
}: {
  time: string;
  title: string;
  note?: string;
  reservation?: boolean;
  /** Among a day's places. */
  small?: boolean;
}) {
  return (
    <div
      data-qa="ticket-stub"
      className={`${styles.ticket} ${small ? styles.ticketSmall : ""}`}
    >
      <div
        className={`${styles.torn} ${reservation ? "[--stock:var(--color-plum)]" : ""}`}
      >
        <span className={styles.time}>{time}</span>
        <span className={styles.ticketText}>
          <span className="block font-serif text-[19px] leading-tight">
            {inWords(title)}
          </span>
          {note && (
            <span className="mt-0.5 block font-sans text-[13px] text-muted">
              {note}
            </span>
          )}
        </span>
        <span className={styles.booked}>Booked</span>
      </div>
    </div>
  );
}
