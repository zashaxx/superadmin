import { describe, expect, it } from "vitest";
import { Submission } from "./submission";

describe("logical command submissions", () => {
  it("retains the key for a deliberate retry, and never for different data, scope or a new successful intent", () => {
    const submit = new Submission();
    const input = {
      scope: { kind: "authority", grantId: "grant-a" },
      path: "/authority/grants",
      method: "POST",
      version: 2,
      body: { reason: "coverage", flags: { pii: false } },
    } as const;
    const first = submit.key(input);
    expect(
      submit.key({
        ...input,
        body: { flags: { pii: false }, reason: "coverage" },
      }),
    ).toBe(first);
    expect(submit.key({ ...input, version: 3 })).not.toBe(first);
    const later = submit.key(input);
    expect(
      submit.key({
        ...input,
        scope: { kind: "authority", grantId: "grant-b" },
      }),
    ).not.toBe(later);
    const before = submit.key(input);
    submit.complete(before);
    expect(submit.key(input)).not.toBe(before);
  });
});
