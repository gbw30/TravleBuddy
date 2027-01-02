import { redirect } from "next/navigation";
import { buttonLarge, quietLarge } from "@/components/keepsake/styles";
import { signIn, signOut } from "@/lib/auth";
import { areSignUpsOpen } from "@/lib/env";
import { SignOutConfirmForm } from "./sign-out-confirm-form";

export function SignInButton({
  redirectTo = "/home",
  className = buttonLarge,
}: {
  redirectTo?: string;
  className?: string;
}) {
  return (
    <form
      action={async () => {
        "use server";
        // While sign-ups are closed, let a person who was refused pick another
        // account: Google would otherwise use the same one again.
        await signIn(
          "google",
          { redirectTo },
          areSignUpsOpen() ? undefined : { prompt: "select_account" },
        );
      }}
    >
      <button type="submit" className={className}>
        Sign in with Google
      </button>
    </form>
  );
}

/** Shown on the login page only when the development sign-in is enabled. */
export function DevSignInButton({
  redirectTo = "/home",
}: {
  redirectTo?: string;
}) {
  return (
    <form
      action={async () => {
        "use server";
        // Redirect ourselves with a relative path: Auth.js would send the
        // browser to AUTH_URL, which is the wrong port when dev runs elsewhere.
        await signIn("dev-login", { redirect: false });
        redirect(redirectTo);
      }}
    >
      <button type="submit" className={quietLarge}>
        Sign in as dev user
      </button>
    </form>
  );
}

export function SignOutButton() {
  async function signOutAction() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return <SignOutConfirmForm action={signOutAction} />;
}
