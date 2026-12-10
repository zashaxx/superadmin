import { describe, expect, it } from "vitest";
import { tenantSlugSchema } from "./tenant-slug";

describe("hospital slug feedback", () => {
  it.each(["city-care", "hospital123", "a-1", "a".repeat(63)])(
    "accepts %s",
    (slug) => {
      expect(tenantSlugSchema.safeParse(slug).success).toBe(true);
    },
  );
  it.each([
    "",
    "ab",
    "a".repeat(64),
    "City-care",
    "-city",
    "city-",
    "city--care",
    "city.care",
    "xn--city",
    "admin",
    "api",
    "support",
    `pending-${"a".repeat(32)}`,
  ])("rejects %s", (slug) => {
    expect(tenantSlugSchema.safeParse(slug).success).toBe(false);
  });
});
