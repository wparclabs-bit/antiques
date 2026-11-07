"use client";

import { useActionState } from "react";
import {
  resetFamilyMemberPassword,
  type PasswordFormState,
} from "@/lib/auth/actions";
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

const initialState: PasswordFormState = { error: null, message: null };

type Member = { id: string; name: string; email: string };

// An Owner hands a family member a fresh password (they forgot theirs, or a
// device walked away): the member's other sessions are signed out as part of
// the reset. Your own account is not in the list — change yours above.
export function ResetMemberForm({ members }: { members: Member[] }) {
  const [state, formAction, pending] = useActionState(
    resetFamilyMemberPassword,
    initialState
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reset a member&rsquo;s password</CardTitle>
        <CardDescription>
          Sets a new password they can sign in with — share it in person.
          Their other signed-in browsers are logged out.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="reset-member">Family member</Label>
            <select
              id="reset-member"
              name="userId"
              required
              className="border-input bg-background flex h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
            >
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} ({member.email})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="reset-next">New password</Label>
            <Input
              id="reset-next"
              name="next"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="reset-confirm">Repeat the new password</Label>
            <Input
              id="reset-confirm"
              name="confirm"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
            />
          </div>
          {state.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          {state.message ? (
            <p role="status" className="text-sm text-emerald-600">
              {state.message}
            </p>
          ) : null}
          <Button type="submit" disabled={pending} className="self-start">
            {pending ? "Resetting…" : "Reset password"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
