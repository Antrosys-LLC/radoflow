import type { NextRequest } from "next/server";

import { handleMcpPost, methodNotAllowed } from "@/lib/mcp/handler";
import { bearerOf } from "@/lib/mcp/token";

/**
 * RadoFlow's MCP server (Streamable HTTP). The token goes in the
 * `Authorization: Bearer` header. See MCP.md.
 */

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return handleMcpPost(request, bearerOf(request.headers.get("authorization")));
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
