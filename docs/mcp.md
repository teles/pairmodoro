# MCP server

AI assistants that speak MCP (Claude, ChatGPT, Cursor and others) connect to
`https://pairmodoro.com/mcp`, with no account and no login.

## Tools

- **`create_room`** creates a room (short or long session, a name in English, Portuguese or
  Spanish, an optional goal) and returns the link. Nobody joins through MCP: whoever opens the link
  first becomes the admin, as with Slack rooms. With `startOnJoin`, the first focus starts by
  itself when that person joins, skipping the lobby, and whoever comes later joins the running
  clock. It only applies that first time: "one more round" goes back to the lobby.
- **`get_room`** takes the link or the code and tells the phase, the time left, the cycle, who is
  in the room and the tomatoes in the basket. It is the same preview as `GET /api/rooms/{slug}`:
  tasks and chat stay out.

## Connecting

- **Claude:** in Settings, Connectors, add a custom connector with the address.
- **Claude Code:** `claude mcp add --transport http pairmodoro https://pairmodoro.com/mcp`
- **Other apps:** a remote server over HTTP (Streamable HTTP), at the same address.

Clients like claude.ai keep the tool list from when the connector was added. After a tool
changes, reconnect the connector to see it.

## How it's built

There are two paths, and the client can't tell them apart.

- **Fast path** (`worker/mcp.ts`): the requests every 2025 client makes (`initialize`,
  notifications, `ping`, `tools/list` and the two tools with valid arguments) get a hand-written
  answer, with no library. It costs under 1 ms of CPU.
- **Official library** (`worker/mcp-sdk.ts`, `@modelcontextprotocol/server` with zod): everything
  else, such as the 2026-07-28 revision, batches, invalid arguments, unknown methods and error
  responses. It only loads when one of these arrives. Loading it costs tens of milliseconds of CPU
  the first time in each isolate, above the free plan's 10 ms per request.

Both paths use the same tools, in `worker/mcp-tools.ts`. When in doubt, the fast path hands the
request to the library. `worker/mcp-parity.test.ts` sends the same requests to both and checks
that status, headers and body come out identical, so a library update that changes the format
shows up there.

Each request builds a new server, with no stored session. The tool descriptions are in English:
the reader is the assistant, which answers in the person's language.

## Limits

60 requests per minute per IP on `/mcp`. Creating a room through MCP is counted apart from
creating it on the site, because an assistant running on a server shares its IP with many people.
Requests from another site in a browser are refused (403). `pnpm smoke:api` also checks the MCP
endpoint.
