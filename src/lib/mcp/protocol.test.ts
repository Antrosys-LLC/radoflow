import { describe, expect, it } from "vitest";
import * as z from "zod/v4";

import { handleMessage, type McpTool } from "./protocol";

const schema = z.object({ query: z.string() });
const echo: McpTool = {
  name: "echo",
  description: "Echoes the query",
  input_schema: z.toJSONSchema(schema),
  parse: (args) => schema.parse(args),
  run: (async ({ query }: { query: string }) => `you said ${query}`) as never,
};
const broken: McpTool = {
  ...echo,
  name: "broken",
  run: (async () => {
    throw new Error("database unreachable");
  }) as never,
};

const call = (method: string, params?: Record<string, unknown>, id = 1) =>
  handleMessage({ jsonrpc: "2.0", id, method, params }, [echo, broken], "Read-only.");

describe("MCP protocol", () => {
  it("agrees a protocol version and says it has tools", async () => {
    const reply = await call("initialize", { protocolVersion: "2025-03-26" });
    expect(reply).toMatchObject({
      id: 1,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: { name: "radoflow" },
        instructions: "Read-only.",
      },
    });
    const future = await call("initialize", { protocolVersion: "2099-01-01" });
    expect(future).toMatchObject({ result: { protocolVersion: "2025-06-18" } });
  });

  it("lists tools with their JSON schema, all marked read-only", async () => {
    const reply = (await call("tools/list")) as { result: { tools: Record<string, unknown>[] } };
    expect(reply.result.tools.map((t) => t["name"])).toEqual(["echo", "broken"]);
    expect(reply.result.tools[0]).toMatchObject({
      inputSchema: { type: "object", properties: { query: { type: "string" } } },
      annotations: { readOnlyHint: true },
    });
  });

  it("runs a tool and returns its text", async () => {
    expect(await call("tools/call", { name: "echo", arguments: { query: "hi" } })).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: { content: [{ type: "text", text: "you said hi" }], isError: false },
    });
  });

  it("reports bad arguments and failures as tool errors, not protocol errors", async () => {
    const bad = await call("tools/call", { name: "echo", arguments: { query: 5 } });
    expect(bad).toMatchObject({ result: { isError: true } });
    const failed = await call("tools/call", { name: "broken", arguments: { query: "x" } });
    expect(failed).toMatchObject({
      result: { isError: true, content: [{ text: "broken failed: database unreachable" }] },
    });
  });

  it("answers an unknown tool or method with a JSON-RPC error", async () => {
    expect(await call("tools/call", { name: "nope" })).toMatchObject({ error: { code: -32602 } });
    expect(await call("sampling/createMessage")).toMatchObject({ error: { code: -32601 } });
  });

  it("sends nothing back for a notification", async () => {
    expect(
      await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, [echo], ""),
    ).toBeNull();
  });
});
