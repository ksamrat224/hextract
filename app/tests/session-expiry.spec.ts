import { test, expect } from "@playwright/test";
import {
  SESSION_CLOCK_MARGIN_SECONDS,
  SESSION_LIFETIME_SECONDS,
  sessionExpiryFromClusterTime,
} from "../src/lib/chain";

test("session expiry stays inside the onchain authorization window despite browser clock skew", () => {
  const chainNow = 1_800_000_000;
  const expiry = sessionExpiryFromClusterTime(chainNow);
  expect(SESSION_LIFETIME_SECONDS).toBe(240);
  expect(expiry - chainNow).toBe(240 - SESSION_CLOCK_MARGIN_SECONDS);
  const originalNow = Date.now;
  try {
    for (const browserClockSkew of [-120, -1, 0, 1, 120]) {
      Date.now = () => (chainNow + browserClockSkew) * 1000;
      expect(sessionExpiryFromClusterTime(chainNow)).toBe(expiry);
    }
  } finally {
    Date.now = originalNow;
  }
  for (const elapsed of [0, 1, SESSION_CLOCK_MARGIN_SECONDS]) {
    expect(expiry).toBeLessThanOrEqual(chainNow + elapsed + 240);
    expect(expiry).toBeGreaterThan(chainNow + elapsed);
  }
  expect(() => sessionExpiryFromClusterTime(0)).toThrow("Invalid Solana clock");
});
