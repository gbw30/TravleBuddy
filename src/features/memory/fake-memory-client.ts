// A stand-in for the Memory service's tables, for tests. It keeps rows in
// memory and honours the `where` it is given, so a query that forgets to
// name the traveller shows up as a failing test.

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

function matches(row: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([key, wanted]) => {
    if (wanted && typeof wanted === "object" && "in" in wanted) {
      return (wanted as { in: unknown[] }).in.includes(row[key]);
    }
    if (wanted && typeof wanted === "object" && "lt" in wanted) {
      // As in SQL, null is before nothing.
      return row[key] != null && row[key] < (wanted as { lt: Date }).lt;
    }
    // A column never written reads as null.
    return wanted === null ? row[key] == null : row[key] === wanted;
  });
}

function table(rows: Row[], uniqueName?: string) {
  let serial = 0;
  const add = (data: Row) => {
    serial += 1;
    const row: Row = {
      id: `${uniqueName ?? "row"}-${serial}`,
      createdAt: new Date(Date.UTC(2027, 0, 1, 0, 0, serial)),
      ...data,
    };
    rows.push(row);
    return row;
  };
  const unique = (where: Where) =>
    uniqueName && where[uniqueName] ? (where[uniqueName] as Where) : where;
  return {
    findMany: async (args: { where?: Where; take?: number; orderBy?: Row }) => {
      const found = rows.filter((row) => matches(row, args?.where));
      const [key, way] = Object.entries(args?.orderBy ?? {})[0] ?? [];
      if (key) {
        const at = (row: Row) => Number(row[key] ?? 0);
        found.sort((a, b) => at(a) - at(b));
        if (way === "desc") found.reverse();
      }
      return found.slice(0, args?.take);
    },
    count: async (args: { where: Where }) =>
      rows.filter((row) => matches(row, args.where)).length,
    findFirst: async (args: { where: Where }) =>
      rows.find((row) => matches(row, args.where)) ?? null,
    findUnique: async (args: { where: Where }) =>
      rows.find((row) => matches(row, unique(args.where))) ?? null,
    create: async (args: { data: Row }) => add(args.data),
    createMany: async (args: { data: Row[]; skipDuplicates?: boolean }) => {
      args.data
        .filter(
          (data) =>
            !args.skipDuplicates || !rows.some((row) => matches(row, data)),
        )
        .forEach(add);
    },
    deleteMany: async (args: { where: Where }) => {
      const kept = rows.filter((row) => !matches(row, args.where));
      const count = rows.length - kept.length;
      rows.splice(0, rows.length, ...kept);
      return { count };
    },
    updateMany: async (args: { where: Where; data: Row }) => {
      const found = rows.filter((row) => matches(row, args.where));
      found.forEach((row) => Object.assign(row, args.data));
      return { count: found.length };
    },
    update: async (args: { where: Where; data: Row }) => {
      const row = rows.find((item) => matches(item, unique(args.where)));
      if (row) Object.assign(row, args.data);
      return row;
    },
    upsert: async (args: { where: Where; create: Row; update: Row }) => {
      const row = rows.find((item) => matches(item, unique(args.where)));
      if (!row) return add(args.create);
      for (const [key, value] of Object.entries(args.update)) {
        row[key] =
          value && typeof value === "object" && "increment" in value
            ? (row[key] as number) + (value as { increment: number }).increment
            : value;
      }
      return row;
    },
  };
}

export function fakeMemoryClient() {
  const rows = {
    profiles: [] as Row[],
    entries: [] as Row[],
    notes: [] as Row[],
    history: [] as Row[],
    forgotten: [] as Row[],
    tripProfiles: [] as Row[],
    traceRequests: [] as Row[],
  };
  const client = {
    profile: table(rows.profiles),
    profileEntry: table(rows.entries, "userId_topic_value"),
    profileNote: table(rows.notes),
    profileHistory: table(rows.history),
    forgottenEvidence: table(rows.forgotten, "userId_topic_value"),
    tripProfile: table(rows.tripProfiles),
    traceRequest: table(rows.traceRequests),
    // Only the lock a trace request takes on its trip's row.
    $queryRaw: async () => [],
  };
  return { client: client as never, rows };
}
