import type { NextRequest } from "next/server";

import { handleMcpPost, methodNotAllowed } from "@/lib/mcp/handler";
import { bearerOf } from "@/lib/mcp/token";

/**
 * The same MCP server with the token in the URL, for a client that cannot
 * send headers — a claude.ai custom connector takes only a URL. Treat that URL
 * as the password it is. A header, when present, wins.
 */

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  return handleMcpPost(request, bearerOf(request.headers.get("authorization")) ?? token);
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
