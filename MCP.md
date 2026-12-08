# RadoFlow MCP server

RadoFlow exposes the in-app assistant's tools over the
[Model Context Protocol](https://modelcontextprotocol.io), so Claude (Claude Code,
Claude Desktop, claude.ai) can answer questions straight from RadoFlow.

- **Endpoint:** `https://radoflow-production.up.railway.app/api/mcp`
  (Streamable HTTP, stateless JSON; POST only)
- **Read only.** The 15 tools are the assistant's (`src/lib/assistant/tools.ts`):
  departments, finding a person, a person's details, salary calculation and cost,
  attendance summaries, live attendance, late check-ins, overtime, headcount,
  leave balances and requests, the calendar and payroll summaries. Nothing can
  change a record.
- **Who:** owners, C-Level and Antrosys only — the same people who may use the
  assistant (`canUseAssistant`).

## Getting a token

Sign in to RadoFlow → **Settings** → **Connect Claude (MCP)** → **Create MCP
token**. The token is shown once, lasts 180 days, and is not stored anywhere:
lose it and make another. Treat it like a password.

## Connecting

**Claude Code**

```bash
claude mcp add --transport http radoflow https://radoflow-production.up.railway.app/api/mcp \
  --header "Authorization: Bearer rfmcp_…"
```

**claude.ai / Claude Desktop** — Settings › Connectors › Add custom connector,
with the token in the URL (a connector cannot send a header):

```
https://radoflow-production.up.railway.app/api/mcp/rfmcp_…
```

That URL is the password; anyone holding it can read what you can.

## How it decides who you are

Checked on every request (`src/lib/mcp/handler.ts`):

1. The token's signature and expiry (`src/lib/mcp/token.ts`). Tokens are HMAC
   signed with `MCP_TOKEN_SECRET`, or, when that is unset, a key derived from
   `SUPABASE_SERVICE_ROLE_KEY`. Nothing is stored — no table, no migration.
2. The person is still `active`, and their roles were not changed after the
   token was issued (`profiles.roles_changed_at`, the website's re-login rule).
3. They are leadership.
4. Every query runs **signed in as them** (`src/lib/mcp/user-client.ts`: a
   magic-link token generated with the admin API — no email is sent — and
   exchanged for a session), so Row Level Security answers exactly as it does on
   their screen.

## Revoking

- **One person:** changing their roles stamps `roles_changed_at`; every token
  they made before that stops working.
- **Everybody:** set (or change) `MCP_TOKEN_SECRET` on Railway and redeploy.
