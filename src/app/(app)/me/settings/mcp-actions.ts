"use server";

import { canUseAssistant } from "@/lib/auth/antrosys";
import { requireSession } from "@/lib/auth/session";
import { createToken, signingKey } from "@/lib/mcp/token";

export type McpTokenResult =
  { ok: true; token: string; expiresAt: string } | { ok: false; message: string };

/**
 * Makes an MCP access token for the signed-in person.
 *
 * Always for themselves — the id comes from the session, never the form — and
 * only for leadership, the same people the endpoint will accept. The token is
 * shown once and never stored; losing it means making another.
 */
export async function createMcpToken(): Promise<McpTokenResult> {
  const session = await requireSession();
  if (!canUseAssistant(session)) {
    return { ok: false, message: "Only owners, C-Level and Antrosys can connect Claude." };
  }
  const key = signingKey();
  if (!key) return { ok: false, message: "The MCP endpoint is not configured on this server." };

  const { token, claims } = createToken(session.userId, key);
  return { ok: true, token, expiresAt: new Date(claims.expiresAt * 1000).toISOString() };
}
