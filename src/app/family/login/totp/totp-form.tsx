"use client";

import { useActionState } from "react";
import { verifyTotpLogin, type AuthFormState } from "@/lib/auth/actions";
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

const initialState: AuthFormState = { error: null };

// The half-open session's finish line: one live 6-digit code from the
// member's authenticator app. Wrong codes burn the same lockout counter as
// wrong passwords.
export function TotpChallengeForm() {
  const [state, formAction, pending] = useActionState(
    verifyTotpLogin,
    initialState
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Two-factor code</CardTitle>
        <CardDescription>
          Enter the 6-digit number from your authenticator app. A fresh
          number appears every 30 seconds — use the newest one.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="totp-code">Code</Label>
            <Input
              id="totp-code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              autoFocus
              required
            />
          </div>
          {state.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          <Button type="submit" disabled={pending} className="self-start">
            {pending ? "Checking…" : "Verify and sign in"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
