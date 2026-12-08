/**
 * The Model Context Protocol, as much of it as a read-only tool server needs.
 *
 * Streamable HTTP, stateless: every POST carries one JSON-RPC message (or a
 * batch) and gets plain JSON back — no SSE stream, no session id, so it runs
 * on any number of instances behind Railway's router. Kept free of Next and
 * Supabase so it can be tested as the pure function it is.
 */

export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;

export const SERVER_INFO = { name: "radoflow", title: "RadoFlow", version: "1.0.0" };

/** What every tool from `buildAssistantTools` already is. */
export interface McpTool {
  name: string;
  description?: string;
  input_schema: unknown;
  parse: (args: unknown) => unknown;
  run: (args: never) => unknown;
}

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown> | undefined;
}

type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: string | number | null; result: unknown }
  | { jsonrpc: "2.0"; id: string | number | null; error: { code: number; message: string } };

const result = (id: string | number | null, value: unknown): JsonRpcResponse => ({
  jsonrpc: "2.0",
  id,
  result: value,
});
const failure = (id: string | number | null, code: number, message: string): JsonRpcResponse => ({
  jsonrpc: "2.0",
  id,
  error: { code, message },
});

function textOf(output: unknown): string {
  if (typeof output === "string") return output;
  if (Array.isArray(output)) {
    return output
      .map((block) =>
        block && typeof block === "object" && "text" in block
          ? String(block.text)
          : JSON.stringify(block),
      )
      .join("\n");
  }
  return JSON.stringify(output);
}

/**
 * Answers one JSON-RPC message. A notification (no `id`) gets `null`: nothing
 * is sent back for it.
 */
export async function handleMessage(
  message: JsonRpcRequest,
  tools: readonly McpTool[],
  instructions: string,
): Promise<JsonRpcResponse | null> {
  const id = message.id ?? null;
  const isNotification = message.id === undefined;

  if (message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return isNotification ? null : failure(id, -32600, "Invalid request");
  }
  if (isNotification) return null;

  switch (message.method) {
    case "initialize": {
      const asked = String(message.params?.["protocolVersion"] ?? "");
      const protocolVersion = (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(asked)
        ? asked
        : SUPPORTED_PROTOCOL_VERSIONS[0];
      return result(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions,
      });
    }

    case "ping":
      return result(id, {});

    case "tools/list":
      return result(id, {
        tools: tools.map((tool) => ({
          name: tool.name,
          description: tool.description ?? "",
          inputSchema: tool.input_schema,
          annotations: { readOnlyHint: true, openWorldHint: false },
        })),
      });

    case "tools/call": {
      const name = String(message.params?.["name"] ?? "");
      const tool = tools.find((t) => t.name === name);
      if (!tool) return failure(id, -32602, `Unknown tool: ${name}`);

      let args: unknown;
      try {
        args = tool.parse(message.params?.["arguments"] ?? {});
      } catch (error) {
        return result(id, {
          content: [{ type: "text", text: `Invalid arguments for ${name}: ${String(error)}` }],
          isError: true,
        });
      }

      try {
        const output = await tool.run(args as never);
        return result(id, { content: [{ type: "text", text: textOf(output) }], isError: false });
      } catch (error) {
        return result(id, {
          content: [
            {
              type: "text",
              text: `${name} failed: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        });
      }
    }

    // Asked for by some clients whether or not they are advertised.
    case "resources/list":
      return result(id, { resources: [] });
    case "prompts/list":
      return result(id, { prompts: [] });

    default:
      return failure(id, -32601, `Method not found: ${message.method}`);
  }
}
