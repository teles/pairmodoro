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

Each request builds a new server, with no stored session, using the official library
(`@modelcontextprotocol/server`). It serves clients of both the 2025 specification and the
2026-07-28 one. The tool descriptions are in English: the reader is the assistant, which answers
in the person's language. The code only loads when someone calls `/mcp`, so it weighs neither on
the Worker's startup nor on the rooms'.

## Limits

60 requests per minute per IP on `/mcp`. Creating a room through MCP is counted apart from
creating it on the site, because an assistant running on a server shares its IP with many people.
Requests from another site in a browser are refused (403). `pnpm smoke:api` also checks the MCP
endpoint.
