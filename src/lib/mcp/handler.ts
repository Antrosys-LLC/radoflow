import { NextResponse, type NextRequest } from "next/server";

import { buildAssistantTools } from "@/lib/assistant/tools";
import { canUseAssistant } from "@/lib/auth/antrosys";
import { sessionForProfile } from "@/lib/bot/auth";
import { createServiceClient } from "@/lib/supabase/service";

import { handleMessage, type JsonRpcRequest, type McpTool } from "./protocol";
import { signingKey, verifyToken } from "./token";
import { clientForProfile } from "./user-client";

/**
 * The RadoFlow MCP endpoint: the in-app assistant's read-only tools, for any
 * MCP client (Claude Code, Claude Desktop, claude.ai connectors).
 *
 * Who may call it is decided on every request, never by the token alone:
 *  1. the token's signature and expiry;
 *  2. the person is still active, and was not given new roles after the token
 *     was issued (`roles_changed_at`, the website's own re-login rule);
 *  3. they are leadership — owner, C-Level or Antrosys — the same line the
 *     assistant draws (`canUseAssistant`);
 *  4. every query runs signed in as them, so RLS answers as it does on screen.
 *
 * Nothing here writes. The tools are the assistant's, which are read-only by
 * construction.
 */

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

function refuse(status: number, message: string) {
  return json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message } },
    status,
    status === 401 ? { "WWW-Authenticate": 'Bearer realm="radoflow"' } : {},
  );
}

export async function handleMcpPost(request: NextRequest, token: string | null) {
  const key = signingKey();
  if (!key) return refuse(503, "The MCP endpoint is not configured on this server.");
  if (!token)
    return refuse(401, "Send your RadoFlow MCP token as 'Authorization: Bearer <token>'.");

  const check = verifyToken(token, key);
  if (!check.ok) {
    return refuse(
      401,
      check.reason === "expired"
        ? "This MCP token has expired. Create a new one under Settings in RadoFlow."
        : "This is not a valid RadoFlow MCP token.",
    );
  }
  const { profileId, issuedAt } = check.claims;

  const session = await sessionForProfile(profileId);
  if (!session) return refuse(403, "This account is not active.");

  const { data: stamp } = await createServiceClient()
    .from("profiles")
    .select("roles_changed_at")
    .eq("id", profileId)
    .maybeSingle();
  const changedAt = stamp?.roles_changed_at ? Date.parse(stamp.roles_changed_at) : null;
  if (changedAt !== null && changedAt > issuedAt * 1000) {
    return refuse(401, "Your access changed after this token was made. Create a new one.");
  }
  if (!canUseAssistant(session)) {
    return refuse(403, "The MCP endpoint is for owners, C-Level and Antrosys only.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }

  let supabase;
  try {
    supabase = await clientForProfile(profileId);
  } catch (error) {
    return refuse(503, error instanceof Error ? error.message : "Could not sign in.");
  }

  const built = buildAssistantTools(supabase as never);
  const tools = built.tools as unknown as McpTool[];
  const instructions = [
    `RadoFlow — attendance and payroll for Rado Dyeing & Textile. Read-only; acting as ${session.profile.fullName}.`,
    "Pakistan Standard Time (Asia/Karachi), Pakistani rupees.",
    built.contextNote,
  ].join(" ");

  const messages = (Array.isArray(body) ? body : [body]) as JsonRpcRequest[];
  const replies = (
    await Promise.all(messages.map((m) => handleMessage(m, tools, instructions)))
  ).filter((reply) => reply !== null);

  // Only notifications: accepted, nothing to say.
  if (replies.length === 0) return new NextResponse(null, { status: 202 });
  return json(Array.isArray(body) ? replies : replies[0]);
}

/** No server-initiated stream: this endpoint only answers POSTs. */
export function methodNotAllowed() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
