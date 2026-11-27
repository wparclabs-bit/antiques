"use client";

import { useActionState } from "react";
import {
  confirmTotpEnrollment,
  disableTotp,
  signOutEverywhere,
  startTotpEnrollment,
} from "@/lib/auth/actions";
import { TOTP_IDLE_STATE } from "@/lib/auth/constants";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Phase 5 step 3 (.scratch/phase-5/issues/03): the Settings → Security card.
// Three states, driven by the server-provided status plus the enrollment
// action's result: off (set up → QR + live-code confirm), mid-setup (QR
// showing), and on (disable with password re-entry + sign-out-everywhere).
// MFA is optional per member — Decision D2.
export function SecurityCard({
  enabled,
  pendingSetup,
  confirmedAt,
}: {
  enabled: boolean;
  pendingSetup: boolean;
  confirmedAt: string | null;
}) {
  const [startState, startAction, startPending] = useActionState(
    startTotpEnrollment,
    TOTP_IDLE_STATE
  );
  const [confirmState, confirmAction, confirmPending] = useActionState(
    confirmTotpEnrollment,
    TOTP_IDLE_STATE
  );
  const [disableState, disableAction, disablePending] = useActionState(
    disableTotp,
    { error: null, message: null }
  );

  const showingQr = Boolean(startState.otpauthUri) && !confirmState.confirmed;
  const setupInProgress = pendingSetup && !showingQr && !confirmState.confirmed;
  const isOn = enabled || confirmState.confirmed;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Two-factor sign-in</CardTitle>
        <CardDescription>
          After your password, sign-in asks for a 6-digit number from an
          authenticator app on your phone (Google Authenticator, Authy, …).
          Optional — each family member decides for themselves.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {isOn ? (
          <>
            <p role="status" className="text-sm text-emerald-600">
              Two-factor sign-in is on{confirmedAt && !confirmState.confirmed ? ` since ${confirmedAt}` : ""}.
            </p>
            <form action={disableAction} className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="totp-disable-password">Your password, to turn it off</Label>
                <Input
                  id="totp-disable-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </div>
              {disableState.error ? (
                <p role="alert" className="text-sm text-destructive">
                  {disableState.error}
                </p>
              ) : null}
              {disableState.message ? (
                <p role="status" className="text-sm text-emerald-600">
                  {disableState.message}
                </p>
              ) : null}
              <Button type="submit" variant="outline" disabled={disablePending} className="self-start">
                {disablePending ? "Turning off…" : "Turn off two-factor"}
              </Button>
            </form>
            <form action={signOutEverywhere}>
              <Button type="submit" variant="destructive" className="self-start">
                Sign out on every device (this one too)
              </Button>
            </form>
            <p className="text-xs text-muted-foreground">
              Every signed-in browser is logged out; you sign back in with your
              password and a fresh code.
            </p>
          </>
        ) : showingQr ? (
          <>
            <p className="text-sm text-muted-foreground">
              Scan this with your authenticator app, then enter the 6-digit
              number it shows to finish.
            </p>
            <div
              className="w-52 self-start rounded-xl bg-white p-3 [&_svg]:h-auto [&_svg]:w-full"
              // Server-generated SVG by the qrcode library from the secret
              // this same session minted — not page input.
              dangerouslySetInnerHTML={{ __html: startState.qrSvg ?? "" }}
            />
            <p className="text-xs text-muted-foreground">
              Can&apos;t scan? Key this code into the app instead:{" "}
              <span className="font-mono">{startState.secret}</span>
            </p>
            <form action={confirmAction} className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="totp-confirm-code">The 6-digit code</Label>
                <Input
                  id="totp-confirm-code"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={6}
                  required
                />
              </div>
              {confirmState.error ? (
                <p role="alert" className="text-sm text-destructive">
                  {confirmState.error}
                </p>
              ) : null}
              <Button type="submit" disabled={confirmPending} className="self-start">
                {confirmPending ? "Checking…" : "Confirm and turn on"}
              </Button>
            </form>
          </>
        ) : setupInProgress ? (
          <>
            <p role="status" className="text-sm text-amber-600">
              A setup was started earlier but never confirmed — start fresh to
              get a new code.
            </p>
            <form action={startAction}>
              <Button type="submit" disabled={startPending} className="self-start">
                {startPending ? "Preparing…" : "Set up two-factor sign-in"}
              </Button>
            </form>
          </>
        ) : (
          <>
            {startState.error ? (
              <p role="alert" className="text-sm text-destructive">
                {startState.error}
              </p>
            ) : null}
            <form action={startAction}>
              <Button type="submit" disabled={startPending} className="self-start">
                {startPending ? "Preparing…" : "Set up two-factor sign-in"}
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
