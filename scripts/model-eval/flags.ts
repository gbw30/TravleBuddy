/**
 * The flags of a script, strictly: one that is not known, given twice or
 * left without its value stops it. "--dryrun" must not start a paid run.
 */
export function readFlags(
  args: string[],
  known: { on: string[]; value: string[] },
): {
  has: (name: string) => boolean;
  get: (name: string) => string | undefined;
} {
  const found = new Map<string, string>();
  for (let at = 0; at < args.length; at += 1) {
    const name = args[at];
    const takes = known.value.includes(name);
    if (!takes && !known.on.includes(name))
      throw new Error(
        `Unknown: ${name}. Known: ${[...known.on, ...known.value].join(", ")}.`,
      );
    if (found.has(name)) throw new Error(`${name} is given twice.`);
    if (!takes) {
      found.set(name, "");
      continue;
    }
    const value = args[(at += 1)];
    if (!value || value.startsWith("--"))
      throw new Error(`${name} needs a value.`);
    found.set(name, value);
  }
  return { has: (name) => found.has(name), get: (name) => found.get(name) };
}
