import { afterEach, expect, test, vi } from "vitest";
import { bindLogger } from "./logger";

afterEach(() => vi.restoreAllMocks());

function capture(): string[] {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((m) => lines.push(String(m)));
  vi.spyOn(console, "warn").mockImplementation((m) => lines.push(String(m)));
  vi.spyOn(console, "error").mockImplementation((m) => lines.push(String(m)));
  return lines;
}

test("a log line carries the shape: t, level, module, event, requestId", () => {
  const lines = capture();
  bindLogger("auth", "req_123").info("signIn.success", { email: "a@b.c" });
  const parsed = JSON.parse(lines[0]);
  expect(parsed.level).toBe("info");
  expect(parsed.module).toBe("auth");
  expect(parsed.event).toBe("signIn.success");
  expect(parsed.requestId).toBe("req_123");
  expect(parsed.email).toBe("a@b.c");
  expect(typeof parsed.t).toBe("string");
});

test("a Neon URL never survives a log line", () => {
  const lines = capture();
  bindLogger("backup", "req_1").error("dump.failed", {
    url: "postgresql://owner:supersecret@ep-quiet.neon.tech/neondb?sslmode=require",
  });
  expect(lines[0]).toContain("<database-url>");
  expect(lines[0]).not.toContain("supersecret");
  expect(lines[0]).not.toContain("postgresql://");
});

test("sensitive keys are redacted, including nested ones", () => {
  const lines = capture();
  bindLogger("auth", "req_2").warn("signIn.failed", {
    passwordHash: "scrypt2$abcdef$0123456789",
    user: { sessionToken: "tok_abc", email: "a@b.c" },
  });
  const parsed = JSON.parse(lines[0]);
  expect(parsed.passwordHash).toBe("[redacted]");
  expect(parsed.user.sessionToken).toBe("[redacted]");
  expect(parsed.user.email).toBe("a@b.c");
});

test("a null requestId is still present on the line", () => {
  const lines = capture();
  bindLogger("backup", null).info("backup.done");
  expect(JSON.parse(lines[0]).requestId).toBeNull();
});
