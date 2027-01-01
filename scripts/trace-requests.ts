// The requests travellers sent with "Ask where a place fact comes from", each
// with its answer ready to copy into an email (TB-TRU-09, TB-TRU-10):
//   npm run trace:requests                     lists the open requests
//   npm run trace:requests -- answered <id>    closes one, and deletes old ones
// DB_TARGET=qa or DB_TARGET=prod aims it at QA_* or PROD_* from .env, as for Prisma.
import "dotenv/config";

import { disconnectDb } from "@/lib/db";
import {
  runTraceCommand,
  traceDatabase,
  traceFailure,
} from "@/use-cases/trace-requests";

async function main() {
  const database = traceDatabase(process.env);
  if ("refused" in database) {
    console.error(database.refused);
    process.exitCode = 1;
    return;
  }
  // `db` connects on first use, so it opens the one chosen here.
  process.env.DATABASE_URL = database.url;
  try {
    const { text, code } = await runTraceCommand(
      process.argv.slice(2),
      database.name,
    );
    console.log(text);
    process.exitCode = code;
  } catch (error) {
    console.error(traceFailure(error, database.name));
    process.exitCode = 1;
  } finally {
    await disconnectDb();
  }
}

void main();
