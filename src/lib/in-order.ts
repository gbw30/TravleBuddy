/**
 * Keeps the reads and the changes of one thing on screen in order, so that an
 * old answer never replaces a newer one (TB-SYS-07).
 */
export function inOrder() {
  let reads = 0;
  let changes = 0;
  let running: Promise<unknown> | null = null;
  const waiting = new Set<string>();

  return {
    /**
     * Sends a change. The second tap of a double click is the same change, not
     * another one: null, and nothing is sent. `what` says which change it is;
     * a different one waits for those before it. Without it every change is
     * taken for the same.
     */
    async change<T>(send: () => Promise<T>, what = ""): Promise<T | null> {
      if (waiting.has(what)) return null;
      waiting.add(what);
      try {
        while (running) await running;
        changes += 1;
        const sent = send();
        running = sent.catch(() => undefined);
        try {
          return await sent;
        } finally {
          running = null;
        }
      } finally {
        waiting.delete(what);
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
