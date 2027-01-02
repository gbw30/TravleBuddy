/**
 * Keeps the reads and the changes of one thing on screen in order, so that an
 * old answer never replaces a newer one (TB-SYS-07).
 */
export function inOrder() {
  let reads = 0;
  let changes = 0;
  let running: Promise<unknown> | null = null;

  return {
    /**
     * Sends a change, unless one is still running: the second tap of a double
     * click is the same change, not another one. Null when it was not sent.
     */
    async change<T>(send: () => Promise<T>): Promise<T | null> {
      if (running) return null;
      changes += 1;
      const sent = send();
      running = sent.catch(() => undefined);
      try {
        return await sent;
      } finally {
        running = null;
      }
    },

    /**
     * Reads, and answers null once a newer read has taken over. An answer that
     * may be from before a change is thrown away and asked for again.
     */
    async read<T>(ask: (newest: () => boolean) => Promise<T>) {
      const mine = ++reads;
      const newest = () => mine === reads;
      for (;;) {
        while (running) await running;
        if (!newest()) return null;
        const before = changes;
        const answer = await ask(newest);
        if (!newest()) return null;
        if (before === changes) return answer;
      }
    },
  };
}
