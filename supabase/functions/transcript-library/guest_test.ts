import { guestToken, isGuestBearer, privateHash, statusIds } from "./guest.ts";

Deno.test("publishable keys and missing credentials use guest quotas, not user authority", () => {
  if (
    !isGuestBearer(undefined, "legacy") || !isGuestBearer("legacy", "legacy") ||
    !isGuestBearer("sb_publishable_test", "legacy") ||
    isGuestBearer("user.jwt", "legacy")
  ) {
    throw new Error("incorrect credential classification");
  }
});

Deno.test("guest capabilities and poll IDs are bounded and validated", () => {
  if (guestToken({ guest_token: "a".repeat(64) }).length !== 64) {
    throw new Error("token");
  }
  for (const value of ["", "a", "g".repeat(64)]) {
    let rejected = false;
    try {
      guestToken({ guest_token: value });
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error("invalid token accepted");
  }
  for (
    const ids of [
      ["invalid"],
      Array(31).fill("00000000-0000-0000-0000-000000000000"),
    ]
  ) {
    let rejected = false;
    try {
      statusIds({ ids });
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error("invalid polling accepted");
  }
});
Deno.test("guest hashes are private, stable and separated by server secret", async () => {
  const a = await privateHash("ip:127.0.0.1", "server-secret");
  if (
    a.length !== 64 || a !== await privateHash("ip:127.0.0.1", "server-secret")
  ) throw new Error("unstable hash");
  if (a === await privateHash("ip:127.0.0.1", "another-secret")) {
    throw new Error("unkeyed hash");
  }
});
