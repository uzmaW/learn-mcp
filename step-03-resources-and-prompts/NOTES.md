# Step 03 - Resources and Prompts - Implementation Notes

## Overview
This step implements **MCP Resources** and **Prompts** using Workers KV for storage.

## What Was Built

### Resources
- **Resource Type**: `note://{uuid}` - Account notes accessible via MCP resources protocol
- **Template**: `note://{id}` with list, complete, and read capabilities
- **Storage**: Cloudflare Workers KV (NOTES namespace)
- **Operations**: 
  - `resources/list` - List all notes as resources
  - `resources/read` - Read a specific note by UUID
  - `resources/templates/list` - Template with autocomplete for ID

### Prompts
- **Prompt**: `summarize_notes` - Ready-made request to summarize account notes
- **Arguments**: Optional `tag` filter (sales, support, billing, other)
- **Returns**: Structured prompt message with instructions for the model

### Tools (4 tools)
1. `list_notes` - List notes with optional tag filter, pagination
2. `get_note` - Get a single note by UUID
3. `create_note` - Create a new note (triggers resource list changed notification)
3. `delete_note` - Delete a note by UUID (triggers resource list changed notification)

### Notifications
- Implements `notifications/resources/list_changed` when notes are created/deleted
- Uses `handler.notify.resourcesChanged()` to notify subscribed clients

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   index.ts                          │
├─────────────────────────────────────────────────────┤
│  McpServer                                          │
│    ├── Tools (4)                                    │
│    ├── Resources (1 template: note://{id})         │
│    │   ├── list: enumerate all notes               │
│    │   ├── complete: autocomplete for IDs          │
│    │   └── read: fetch note by ID                  │
│    └── Prompts (1: summarize_notes)                │
├─────────────────────────────────────────────────────┤
│  Workers KV (NOTES namespace)                       │
│    Keys: "note:{uuid}"                              │
│    Values: JSON Note objects                        │
└─────────────────────────────────────────────────────┘
```

## Key Implementation Details

### Resource Template
```typescript
new ResourceTemplate(noteUri("{id}"), {
  list: async () => { ... },    // resources/list
  complete: {                   // autocomplete
    id: async () => { ... }
  }
})
```

### Prompt with Arguments
```typescript
server.registerPrompt("summarize_notes", {
  argsSchema: z.object({
    tag: NoteTag.optional()
  }),
}, ({ tag }) => {...})
```

### Notifications
```typescript
notifyResourcesChanged = () => handler.notify.resourcesChanged();
// Called after create_note and delete_note
```

## Running Locally

```bash
cd /mnt/workingdir/piaic_projects/learn-mcp/step-03-resources-and-prompts
npm install
npx wrangler dev      # Requires NOOTES KV namespace
```

## Testing

```bash
npm test
# Runs vitest with mocked KV
```

## Deployment

```bash
npx wrangler deploy
# Creates KV namespace: wrangler kv:namespace create NOTES
# Binds to wrangler.jsonc
```

## Files Created/Modified
- `src/index.ts` - Main implementation (507 lines)
- `test/server.test.ts` - Unit tests
- `wrangler.jsonc` - KV bindings configuration
- `package.json` - Dependencies
- `tsconfig.json` / `vitest.config.ts` - Config
## Automated tests added in this build

```bash
cd step-03-resources-and-prompts
npm test          # 11 unit tests in the Workers runtime
npm run test:e2e  # boots wrangler dev and drives /mcp over Streamable HTTP
```

The e2e suite lists the note tools, creates a note, enumerates it through
`resources/list`, reads it through `resources/read`, checks the unknown-note
error path, lists and renders the `summarize_notes` prompt with its `tag`
argument, and deletes the note again.

## Bug found while testing

`delete_note` read the note inside its `try` block and then used the variable
after the block, so every delete answered "note is not defined". The read now
happens in a variable declared before the `try`, and the e2e suite covers it.
