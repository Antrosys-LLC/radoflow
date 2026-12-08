import { describe, expect, it } from "vitest";

import { bearerOf, createToken, signingKey, TOKEN_PREFIX, verifyToken } from "./token";

const key = Buffer.from("a-test-key-that-is-long-enough");
const now = Date.UTC(2026, 11, 8);

describe("MCP access tokens", () => {
  it("round-trips who the token acts for", () => {
    const { token } = createToken("profile-1", key, now, 30);
    expect(token.startsWith(TOKEN_PREFIX)).toBe(true);
    const check = verifyToken(token, key, now + 1000);
    expect(check).toEqual({
      ok: true,
      claims: { profileId: "profile-1", issuedAt: now / 1000, expiresAt: now / 1000 + 30 * 86_400 },
    });
  });

  it("refuses a token signed with another key", () => {
    const { token } = createToken("profile-1", key, now);
    expect(verifyToken(token, Buffer.from("some-other-key-entirely!!"), now)).toEqual({
      ok: false,
      reason: "signature",
    });
  });

  it("refuses a token whose payload was rewritten", () => {
    const { token } = createToken("profile-1", key, now);
    const [, signature] = token.slice(TOKEN_PREFIX.length).split(".");
    const forged = Buffer.from(JSON.stringify({ p: "owner", i: now / 1000, e: 9e9 })).toString(
      "base64url",
    );
    expect(verifyToken(`${TOKEN_PREFIX}${forged}.${signature}`, key, now).ok).toBe(false);
  });

  it("refuses an expired token", () => {
    const { token } = createToken("profile-1", key, now, 1);
    expect(verifyToken(token, key, now + 2 * 86_400_000)).toEqual({ ok: false, reason: "expired" });
  });

  it("refuses anything that is not one of its tokens", () => {
    expect(verifyToken("Bearer nonsense", key, now).ok).toBe(false);
    expect(verifyToken(`${TOKEN_PREFIX}abc`, key, now).ok).toBe(false);
    expect(verifyToken(`${TOKEN_PREFIX}a.b.c`, key, now).ok).toBe(false);
  });

  it("derives a key from the service key, and prefers an explicit secret", () => {
    const service = "service-role-key-0123456789";
    const derived = signingKey({ SUPABASE_SERVICE_ROLE_KEY: service });
    expect(derived).not.toBeNull();
    expect(derived!.toString()).not.toContain(service);
    const explicit = signingKey({
      SUPABASE_SERVICE_ROLE_KEY: service,
      MCP_TOKEN_SECRET: "x".repeat(32),
    });
    expect(explicit!.equals(derived!)).toBe(false);
    expect(signingKey({})).toBeNull();
  });

  it("reads a bearer header", () => {
    expect(bearerOf("Bearer rfmcp_abc.def")).toBe("rfmcp_abc.def");
    expect(bearerOf("bearer  rfmcp_x ")).toBe("rfmcp_x");
    expect(bearerOf(null)).toBeNull();
    expect(bearerOf("Basic abc")).toBeNull();
  });
});
