"use client";

import { useRef } from "react";

import { button, buttonSecond, navLink } from "@/components/keepsake/styles";

export function shouldSubmitSignOut(confirmed: boolean) {
  return confirmed;
}

export function SignOutConfirmForm({
  action,
}: {
  action: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);

  return (
    <form
      action={action}
      onSubmit={(event) => {
        const { submitter } = event.nativeEvent as SubmitEvent;
        if (!shouldSubmitSignOut(submitter === confirm.current)) {
          event.preventDefault();
          dialog.current?.showModal();
        }
      }}
    >
      <button type="submit" className={navLink}>
        {/* The same underline space as the nav links, so the baselines match. */}
        <span className="border-b-[1.5px] border-transparent py-1.5">
          Sign out
        </span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="sign-out-title"
        className="m-auto w-[min(92vw,26rem)] rounded-2xl bg-card p-7 text-ink shadow-lift backdrop:bg-ink/40"
      >
        <h2
          id="sign-out-title"
          className="font-headline text-[26px] leading-tight tracking-serif"
        >
          Sign out of TravleBuddy?
        </h2>
        <div className="mt-6 flex flex-wrap gap-3">
          <button ref={confirm} type="submit" className={button}>
            Sign out
          </button>
          <button
            type="button"
            className={buttonSecond}
            onClick={() => dialog.current?.close()}
          >
            Stay
          </button>
        </div>
      </dialog>
    </form>
  );
}
