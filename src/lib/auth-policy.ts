import type { Adapter } from "next-auth/adapters";
import { areSignUpsOpen, isDevLoginEnabled, isSignUpAllowed } from "./env";
import {
  isLoginRoute,
  isProtectedApiRoute,
  isProtectedPageRoute,
} from "./auth-routes";

export type AuthRouteDecision =
  | {
      kind: "allow";
    }
  | {
      kind: "redirect";
      destination: string;
    }
  | {
      kind: "api-unauthorized";
    };

export function getAuthRouteDecision(
  pathname: string,
  isSignedIn: boolean,
  requestHref: string,
): AuthRouteDecision {
  if (isLoginRoute(pathname) && isSignedIn) {
    return {
      kind: "redirect",
      destination: "/home",
    };
  }

  if (isProtectedApiRoute(pathname) && !isSignedIn) {
    return {
      kind: "api-unauthorized",
    };
  }

  if (isProtectedPageRoute(pathname) && !isSignedIn) {
    const loginUrl = new URL("/login", requestHref);
    loginUrl.searchParams.set("callbackUrl", requestHref);

    return {
      kind: "redirect",
      destination: loginUrl.toString(),
    };
  }

  return {
    kind: "allow",
  };
}

export function getTokenUserId(user: { id?: string } | null | undefined) {
  return user?.id ?? null;
}

export function getSessionUserId(token: { id?: unknown } | null | undefined) {
  return typeof token?.id === "string" ? token.id : null;
}

type SignInAttempt = {
  account?: { provider: string; providerAccountId: string } | null;
  profile?: { email?: string | null; email_verified?: boolean | null };
};

/**
 * The first guard (TB-ACC-03): while sign-ups are closed, only an account that
 * already exists gets in, or an allowed address that Google has verified.
 * Auth.js asks this before it writes anything.
 */
export async function maySignIn(
  { account, profile }: SignInAttempt,
  getUserByAccount: NonNullable<Adapter["getUserByAccount"]>,
) {
  if (areSignUpsOpen()) return true;
  if (!account) return false;
  if (account.provider === "dev-login") return isDevLoginEnabled();

  const { provider, providerAccountId } = account;
  if (await getUserByAccount({ provider, providerAccountId })) return true;

  return (
    provider === "google" &&
    profile?.email_verified === true &&
    isSignUpAllowed(profile.email)
  );
}

/**
 * The second guard (TB-ACC-03), around the only two functions with which
 * Auth.js makes an account. It holds whatever path leads to them. Its errors
 * are logged, so they never name an address.
 */
export function guardSignUps(adapter: Adapter): Adapter {
  return {
    ...adapter,
    async createUser(user) {
      if (!areSignUpsOpen() && !isSignUpAllowed(user.email)) {
        throw new Error("Sign-ups are closed: no user was made.");
      }
      return adapter.createUser!(user);
    },
    async linkAccount(account) {
      if (!areSignUpsOpen()) {
        const owner = await adapter.getUser!(account.userId);
        if (!isSignUpAllowed(owner?.email)) {
          throw new Error("Sign-ups are closed: no account was linked.");
        }
      }
      return (await adapter.linkAccount!(account)) ?? null;
    },
  };
}
