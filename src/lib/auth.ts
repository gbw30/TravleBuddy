import NextAuth, { AuthError, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { NextResponse } from "next/server";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { db } from "@/lib/db";
import { areSignUpsOpen, env, isDevLoginEnabled } from "@/lib/env";
import {
  getAuthRouteDecision,
  getSessionUserId,
  getTokenUserId,
  guardSignUps,
  maySignIn,
} from "@/lib/auth-policy";

type PrismaAdapterClient = Parameters<typeof PrismaAdapter>[0];

const DEV_USER_EMAIL = "dev@travlebuddy.local";

// Signs in one fixed local user without Google. Registered only when
// isDevLoginEnabled(); authorize() checks again in case it is ever reached.
const devLogin = Credentials({
  id: "dev-login",
  name: "Development sign-in",
  credentials: {},
  async authorize() {
    if (!isDevLoginEnabled()) return null;
    const user = await db.user.upsert({
      where: { email: DEV_USER_EMAIL },
      update: {},
      // An explicit id keeps this working on a database that is behind on the
      // migration that gives users.id a default.
      create: {
        id: crypto.randomUUID(),
        email: DEV_USER_EMAIL,
        name: "Dev Traveller",
      },
    });
    return { id: user.id, email: user.email, name: user.name };
  },
});

const adapter = guardSignUps(
  PrismaAdapter(db as unknown as PrismaAdapterClient),
);

export const authConfig = {
  adapter,
  providers: [
    Google({
      clientId: env.AUTH_GOOGLE_ID,
      clientSecret: env.AUTH_GOOGLE_SECRET,
    }),
    ...(isDevLoginEnabled() ? [devLogin] : []),
  ],
  secret: env.AUTH_SECRET,
  redirectProxyUrl: env.AUTH_REDIRECT_PROXY_URL,
  trustHost: true,
  pages: {
    signIn: "/login",
    // While sign-ups are closed, a refused visitor comes back to /login, which
    // says so, instead of Auth.js's own "Access Denied" page.
    ...(areSignUpsOpen() ? {} : { error: "/login" }),
  },
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async signIn({ account, profile }) {
      try {
        return await maySignIn({ account, profile }, adapter.getUserByAccount!);
      } catch (error) {
        // Auth.js would call any other error "access denied", and a traveller
        // would read that their account has no access when the database failed.
        throw new AuthError("The account could not be looked up.", {
          cause: { err: error },
        });
      }
    },
    authorized({ request, auth }) {
      const { pathname } = request.nextUrl;
      const decision = getAuthRouteDecision(
        pathname,
        Boolean(auth?.user?.id),
        request.nextUrl.href,
      );

      if (decision.kind === "api-unauthorized") {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      if (decision.kind === "redirect") {
        return NextResponse.redirect(
          new URL(decision.destination, request.nextUrl),
        );
      }

      return true;
    },
    jwt({ token, user }) {
      const userId = getTokenUserId(user);

      if (userId) {
        token.id = userId;
      }

      return token;
    },
    session({ session, token }) {
      const userId = getSessionUserId(token);

      if (session.user && userId) {
        session.user.id = userId;
      }

      return session;
    },
  },
} satisfies NextAuthConfig;

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
