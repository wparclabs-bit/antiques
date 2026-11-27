import { redirect } from "next/navigation";
import Link from "next/link";
import { getPendingTotpSession } from "@/lib/auth/session";
import { TotpChallengeForm } from "./totp-form";

// The page reads the session cookie, so it must render per request.
export const instant = false;

// Phase 5 step 3 (.scratch/phase-5/issues/03): the second step of a
// two-factor sign-in — the member proved their password, the session sits
// half-open, and this page flips it with a live 6-digit code. No pending
// session? Either they're done (fully signed in) or they never started —
// both route to the sensible place.
export default async function TotpChallengePage() {
  const pending = await getPendingTotpSession();
  if (!pending) {
    redirect("/family");
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-4">
        <TotpChallengeForm />
        <Link
          href="/family/login"
          className="text-center text-sm text-muted-foreground underline-offset-2 hover:underline"
        >
          Start over with a different account
        </Link>
      </div>
    </main>
  );
}
