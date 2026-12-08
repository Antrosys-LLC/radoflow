import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Personal access tokens for the MCP endpoint.
 *
 * A token says one thing — "this request acts for profile P, issued at I,
 * good until E" — signed so nobody can write their own. Nothing is stored:
 * the signature is the whole proof, which is why this needs no table and no
 * migration. What a token can *reach* is decided again on every request
 * (active, leadership, signed in as that person so RLS applies), never by the
 * token itself.
 *
 * Revoking:
 *  - one person's tokens: changing their roles stamps `roles_changed_at`, and a
 *    token issued before that stamp is refused — the same rule the website
 *    applies to a browser session.
 *  - everybody's: set or change `MCP_TOKEN_SECRET` on the server.
 */

export const TOKEN_PREFIX = "rfmcp_";

/** How long a token is good for unless asked otherwise. */
export const DEFAULT_TOKEN_DAYS = 180;

export interface TokenClaims {
  /** Profile id the token acts for. */
  profileId: string;
  /** Issued at, epoch seconds. */
  issuedAt: number;
  /** Expires at, epoch seconds. */
  expiresAt: number;
}

/**
 * The signing key. `MCP_TOKEN_SECRET` when set; otherwise derived from the
 * service-role key, which the server always holds and which never leaves it —
 * so the endpoint works without a new variable, and rotating either one
 * revokes every token.
 */
export function signingKey(env: Record<string, string | undefined> = process.env): Buffer | null {
  const explicit = env["MCP_TOKEN_SECRET"];
  if (explicit && explicit.length >= 16) return Buffer.from(explicit);
  const service = env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!service || service.length < 16) return null;
  return createHmac("sha256", service).update("radoflow-mcp-token-v1").digest();
}

const b64 = (data: Buffer | string) => Buffer.from(data).toString("base64url");

function sign(payload: string, key: Buffer): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

export function createToken(
  profileId: string,
  key: Buffer,
  now: number = Date.now(),
  days: number = DEFAULT_TOKEN_DAYS,
): { token: string; claims: TokenClaims } {
  const issuedAt = Math.floor(now / 1000);
  const claims: TokenClaims = { profileId, issuedAt, expiresAt: issuedAt + days * 86_400 };
  const payload = b64(
    JSON.stringify({ p: claims.profileId, i: claims.issuedAt, e: claims.expiresAt }),
  );
  return { token: `${TOKEN_PREFIX}${payload}.${sign(payload, key)}`, claims };
}

export type TokenCheck =
  { ok: true; claims: TokenClaims } | { ok: false; reason: "malformed" | "signature" | "expired" };

export function verifyToken(token: string, key: Buffer, now: number = Date.now()): TokenCheck {
  if (!token.startsWith(TOKEN_PREFIX)) return { ok: false, reason: "malformed" };
  const [payload, signature, extra] = token.slice(TOKEN_PREFIX.length).split(".");
  if (!payload || !signature || extra !== undefined) return { ok: false, reason: "malformed" };

  const expected = Buffer.from(sign(payload, key));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const { p, i, e } = (parsed ?? {}) as { p?: unknown; i?: unknown; e?: unknown };
  if (typeof p !== "string" || typeof i !== "number" || typeof e !== "number") {
    return { ok: false, reason: "malformed" };
  }
  if (Math.floor(now / 1000) >= e) return { ok: false, reason: "expired" };
  return { ok: true, claims: { profileId: p, issuedAt: i, expiresAt: e } };
}

/** The bearer token from an `Authorization` header, if there is one. */
export function bearerOf(header: string | null): string | null {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  return match ? match[1]! : null;
}
