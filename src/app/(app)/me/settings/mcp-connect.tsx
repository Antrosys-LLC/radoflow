"use client";

import { useState, useTransition } from "react";
import { Copy, PlugZap } from "lucide-react";
import { toast } from "sonner";

import { Card } from "@/components/ui-kit";

import { createMcpToken } from "./mcp-actions";

/**
 * Connect Claude to RadoFlow over MCP.
 *
 * Leadership only (the page decides whether to draw it). The token appears
 * once, with the three ways to use it written out in full, because "paste the
 * token into the header" is not an instruction anybody can follow.
 */
export function McpConnect() {
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState<{ token: string; expiresAt: string } | null>(null);

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const endpoint = `${origin}/api/mcp`;

  function create() {
    startTransition(async () => {
      const result = await createMcpToken();
      if (result.ok) setToken({ token: result.token, expiresAt: result.expiresAt });
      else toast.error(result.message);
    });
  }

  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast.success("Copied"),
      () => toast.error("Could not copy — select it and copy by hand."),
    );

  const claudeCode = token
    ? `claude mcp add --transport http radoflow ${endpoint} --header "Authorization: Bearer ${token.token}"`
    : "";
  const connectorUrl = token ? `${endpoint}/${token.token}` : "";

  return (
    <Card className="p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
        <PlugZap className="size-4" aria-hidden />
        Connect Claude (MCP)
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Lets Claude answer questions about attendance, overtime, salaries, payroll, leave and
        headcount from RadoFlow, as you. Read only: it can never change a record. The token is shown
        once and lasts 180 days; treat it like your password.
      </p>

      {token ? (
        <div className="mt-3 space-y-3">
          <Snippet label="Claude Code — run in a terminal" value={claudeCode} onCopy={copy} />
          <Snippet
            label="claude.ai or Claude Desktop — Settings › Connectors › Add custom connector, URL:"
            value={connectorUrl}
            onCopy={copy}
          />
          <Snippet label="Token only" value={token.token} onCopy={copy} />
          <p className="text-xs text-muted-foreground">
            Expires {new Date(token.expiresAt).toLocaleDateString("en-GB")}. Lost it? Make another;
            old ones keep working until they expire or your role changes.
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={create}
          disabled={pending}
          className="mt-3 inline-flex items-center gap-2 rounded-2xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition-all hover:-translate-y-0.5 disabled:opacity-60"
        >
          <PlugZap className="size-4" aria-hidden />
          {pending ? "Creating…" : "Create MCP token"}
        </button>
      )}
    </Card>
  );
}

function Snippet({
  label,
  value,
  onCopy,
}: {
  label: string;
  value: string;
  onCopy: (text: string) => void;
}) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="mt-1 flex items-start gap-2 rounded-2xl bg-secondary px-3 py-2">
        <code className="min-w-0 flex-1 break-all font-mono text-xs text-foreground" dir="ltr">
          {value}
        </code>
        <button
          type="button"
          onClick={() => onCopy(value)}
          className="shrink-0 rounded-lg p-1 text-muted-foreground hover:text-primary"
          aria-label="Copy"
        >
          <Copy className="size-4" />
        </button>
      </div>
    </div>
  );
}
