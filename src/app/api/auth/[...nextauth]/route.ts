import type { NextRequest } from "next/server";

import { handlers } from "@/lib/auth";

import { fairly } from "../../v1/respond";

// NextAuth's routes are the only API a device reaches without sign-in (the
// proxy answers 401 for /api/v1 before any work is done). Each request counts
// against the device's own limit: its cookie and its signature (TB-SYS-16).
// A counter that fails (the database is slow or down) never blocks sign-in:
// the request goes on uncounted. NextAuth's own failure is never retried.
const counted =
  (handler: (request: NextRequest) => Promise<Response>) =>
  async (request: NextRequest) => {
    let started = false;
    try {
      return await fairly(request, null, ["unsigned"], () => {
        started = true;
        return handler(request);
      });
    } catch (error) {
      if (started) throw error;
      console.error("A sign-in request could not be counted", error);
      return handler(request);
    }
  };

export const GET = counted((request) => handlers.GET(request));
export const POST = counted((request) => handlers.POST(request));
