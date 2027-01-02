# NextAuth Setup for TravleBuddy

Status: operational
Authority: Google OAuth and Auth.js configuration guidance
Related: [Knowledge map](README.md), [operating constraints](operating-constraints.md), [developer finish guide](developer-finish-guide.md)
Last reviewed: 2027-01-01

TravleBuddy currently uses Auth.js / NextAuth with Google OAuth.

Email and password auth is intentionally deferred because it requires password hashing, password reset, email verification, abuse protection, and extra security work.

---

# 1. Recommended Auth Choice

Use Google OAuth through Auth.js / NextAuth.

For this project:

- Provider: Google
- Database: Neon PostgreSQL
- ORM: Prisma
- App framework: Next.js App Router
- Deployment: Vercel
- Protected app area: `/home`, `/trips`, `/profile` and `/api/v1`

The project uses the Auth.js v5-style API through `next-auth@5.0.0-beta.32`.

The installed package set is:

```bash
npm install next-auth@5.0.0-beta.32 @auth/prisma-adapter @prisma/client
```

Legacy aliases remain local migration aids; new deployments should use `AUTH_*`.

---

# 2. Required Environment Variables

For the recommended Auth.js setup, add these locally in `.env`:

```text
AUTH_SECRET="long-random-secret"
AUTH_GOOGLE_ID="google-client-id"
AUTH_GOOGLE_SECRET="google-client-secret"
```

`AUTH_URL` is optional with Auth.js v5. Locally you may set it to `http://localhost:3000`, but on Vercel it is usually safer to leave it unset so Auth.js infers the current deployment host from request headers.

Keep database variables from the Neon setup:

```text
DATABASE_URL="neon-pooled-url"
DIRECT_URL="neon-direct-url"
```

For Vercel production, either leave `AUTH_URL` unset or set it to the exact production origin:

```text
AUTH_URL="https://your-production-domain.com"
```

For Vercel preview or branch deployments, do not set `AUTH_URL` to the production domain while testing from a preview domain. That can make the sign-in step set the PKCE cookie on one host while Google redirects the callback to another host, causing:

```text
InvalidCheck: pkceCodeVerifier value could not be parsed
```

If you need preview deployments to use a single Google OAuth redirect URI, configure:

```text
AUTH_REDIRECT_PROXY_URL="https://your-production-domain.com/api/auth"
```

Then add this Google redirect URI:

```text
https://your-production-domain.com/api/auth/callback/google
```

If staying on NextAuth v4, use:

```text
NEXTAUTH_SECRET="long-random-secret"
NEXTAUTH_URL="http://localhost:3000"
GOOGLE_CLIENT_ID="google-client-id"
GOOGLE_CLIENT_SECRET="google-client-secret"
```

Do not commit real values.

---

# 3. Generate the Auth Secret

Run:

```bash
npx auth secret
```

That creates a strong secret. If it creates `.env.local`, move the line into `.env` and delete `.env.local`, so there is one local env file.

---

# 4. Configure Google OAuth

In Google Cloud Console:

1. Create or open a Google Cloud project.
2. Configure the OAuth consent screen.
3. Create an OAuth Client ID.
4. Choose `Web application`.
5. Add authorized JavaScript origins:

```text
http://localhost:3000
https://your-production-domain.com
```

6. Add authorized redirect URIs:

```text
http://localhost:3000/api/auth/callback/google
https://your-production-domain.com/api/auth/callback/google
```

7. Copy the client ID and client secret into `.env`, GitHub Actions secrets, and Vercel environment variables as appropriate.

---

# 5. Prisma Auth Models

`prisma/schema.prisma` already holds `User`, `Account`, `Session` and `VerificationToken`. Schema changes follow [the Neon setup guide](neon-env-setup.md); do not use `prisma migrate dev`.

---

# 6. Prisma Client

`src/lib/db.ts` creates the client with the PostgreSQL driver adapter and connection and query time limits.

---

# 7. Auth Config

`src/lib/auth.ts` holds the configuration: the Prisma adapter, Google (and the development sign-in below), `/login` as the sign-in page, and JWT sessions. The `jwt` and `session` callbacks put the user ID on the session.

---

# 8. Auth Route Handler

`src/app/api/auth/[...nextauth]/route.ts` serves Auth.js. Sign-in requests from a device without a session are counted against the fair-use limit ([HTTP API](api/v1.md#fair-use)).

---

# 9. Protect Routes

Since this project uses Next.js 16, it uses `src/proxy.ts` instead of `middleware.ts`. It matches `/login`, `/home`, `/profile`, `/trips` and `/api/v1`; the rules are in `src/lib/auth-routes.ts`. The proxy does not replace ownership checks.

---

# 10. Enforce Trip Ownership

Every trip query takes the session's user ID and is made by the service that owns the table ([service borders](architecture/service-borders.md)). Users may only access trips where `trip.userId === session.user.id`; another traveller's trip answers 404.

---

# 11. Type the Session User ID

`src/types/next-auth.d.ts` adds `id` to the session user and to the JWT.

---

# 12. Test Locally

Run:

```bash
npm run prisma:validate
npm run prisma:generate
npm run typecheck
npm run dev
```

The app validates auth environment variables at server startup through Zod. If `AUTH_SECRET`, `AUTH_GOOGLE_ID`, or `AUTH_GOOGLE_SECRET` is missing, startup should fail with the variable name and validation message. `AUTH_URL` is optional because Auth.js can infer the active deployment host.

Next.js calls `src/instrumentation.ts` once per server instance. On Node.js it explicitly invokes `validateServerEnv()` before readiness; importing the lazy environment proxy alone does not validate startup. Keep every secret server-only and without a `NEXT_PUBLIC_` prefix.

Open:

```text
http://localhost:3000/login
```

You should see the Google sign-in option.

---

# 13. Deployment Checklist

Add the same auth variables to Vercel:

```text
AUTH_SECRET
AUTH_URL
AUTH_GOOGLE_ID
AUTH_GOOGLE_SECRET
DATABASE_URL
DIRECT_URL
```

Add production Google OAuth redirect URI:

```text
https://your-production-domain.com/api/auth/callback/google
```

Production database changes are applied before the merge to `main`, after approval, as [the Neon setup guide](neon-env-setup.md) describes (`DB_TARGET=prod npx prisma migrate deploy`).

For QA, do not run migrations from report-only verification. Use the protected `QA - Protected Migrations` workflow documented in `qa/README.md`; it validates exact Git/database/migration identity and never auto-rolls back. For deployment-protected Vercel QA, store `VERCEL_AUTOMATION_BYPASS_SECRET` in the protected GitHub environment. Playwright sends it only as Vercel protection headers and does not log it.

## Closing and opening sign-ups

From the release of Milestone 10 on, production takes no new sign-ups until the product owner opens it (TB-ACC-03). Two variables decide:

| Variable                 | Value                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| `SIGN_UPS`               | `open` or `closed`. Unset or anything else: closed on production, open everywhere else                   |
| `SIGN_UP_ALLOWED_EMAILS` | Google addresses that may make an account while closed, comma separated. Keep them out of the repository |

Production means that `VERCEL_ENV` is `production`, or that it is missing from a production build. So production stays closed when the Vercel project does not expose its system environment variables. A preview without them is closed too, and so is `npm start` on your own computer: set `SIGN_UPS` to `open` there if you need it.

To close production:

1. In Vercel, set `SIGN_UPS` to `closed` and `SIGN_UP_ALLOWED_EMAILS` to the allowed addresses, both for the Production environment only.
2. Deploy production again. Vercel gives a changed variable only to new deployments.
3. Open `/login` on the production address while signed out. It says "TravleBuddy isn’t open yet".

To open production:

1. In Vercel, set `SIGN_UPS` to `open` for the Production environment.
2. Deploy production again.
3. Open `/login` on the production address while signed out. Its headline is "Sign in".

Old deployments: one built before this change, or with `SIGN_UPS` set to `open`, can still make accounts in the production database, at its own Vercel address or after an Instant Rollback to it. Vercel's Deployment Protection must therefore cover the generated addresses, or the product owner removes those deployments. Protection does not help after a rollback, because the public address then serves the old deployment.

While closed:

- An account that already exists signs in as before, and nobody who is signed in is signed out.
- An address on the list can make an account, if Google says the address is verified.
- Anyone else comes back from Google to `/login`, which says that TravleBuddy isn't open yet. No row is written.

Two guards in `src/lib/auth-policy.ts` hold this. `maySignIn` is the `signIn` callback, which Auth.js asks before it writes anything. `guardSignUps` wraps the adapter's `createUser` and `linkAccount`, the only functions with which Auth.js makes an account.

A preview that signs in through production's address (`AUTH_REDIRECT_PROXY_URL`) decides by its own settings. Production sees another origin in the request's `state` and sends the browser on before it contacts Google or asks `maySignIn`.

How the team's agents get in, whatever `SIGN_UPS` says:

- **Locally,** with the development sign-in below.
- **On the QA preview,** the QA runs write their own travellers into the QA database and make their sessions with `AUTH_SECRET` (`qa/runtime/fixtures.ts`, `qa/runtime/session.ts`). `VERCEL_AUTOMATION_BYPASS_SECRET` takes them past Vercel's protection of the preview. No sign-up is asked for, so the preview can be closed too: set `SIGN_UPS` to `closed` for the Preview environment. Without it a preview is open to whoever can reach it.
- **In production,** no agent makes an account. Agents test on the QA preview. (Developer, 2027-01-02.)

## Signing in without Google during local development

Set `AUTH_DEV_LOGIN="1"` in `.env` to add a **Sign in as dev user** button to `/login`. It signs in one fixed user (`dev@travlebuddy.local`), created in whichever database `DATABASE_URL` points to, and works on any port because it does not go through Google.

It takes effect only when `NODE_ENV` is `development`, which is true for `npm run dev` and false for every built or deployed version, so the flag does nothing on Vercel. Remove the line to go back to Google only.
