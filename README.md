# FlowKit

A flow-diagram editor backed by SQLite. Two-level navigation (Projects → Flows) with a draggable, connectable node canvas. Comes pre-seeded with the **Account Hierarchy** project (13 flows) modeling a GitHub-style B2B account model.

## Run

```bash
npm install
npm start
```

Open http://localhost:3000

The first time you start, the database is auto-seeded with the Account Hierarchy project.

## Useful scripts

```bash
npm start    # run the server (auto-seeds if data.db is empty)
npm run seed # seed manually (no-op if data already exists)
npm run reset # delete data.db and re-seed from scratch
```

## AI entity generation (optional)

The entity editor has a "Generate with AI" panel that drafts fields and capabilities from a plain-English description. To enable it, drop your Anthropic key into `.env.local` (gitignored):

```
# .env.local
ANTHROPIC_API_KEY=sk-ant-...
```

Restart the server. Without the key, the panel still appears but the Generate button returns a 503 with a clear message. Uses Claude Haiku 4.5 with tool_use for guaranteed structured output, plus prompt caching on the system prompt and tool schema.

## What's in the box

- **Sidebar** — Projects (top) and Flows (bottom). Add, rename, delete either.
- **Canvas** — drag nodes, hover-and-drag the right-side port to connect, click an edge or node to select, Delete/Backspace to remove. Mouse-wheel to zoom, click-and-drag empty space to pan.
- **Inspector** — edits the selected node (label, color, description) or edge (label, style).
- **Add node** — pick from the project's templates (entity definitions) or define a custom node.
- **Auto-save** — debounced 500 ms after any change, also flushes on flow switch.

## Project layout

```
server.js   — Express API
db.js       — SQLite schema (better-sqlite3)
seed.js     — initial data: Account Hierarchy + 11 entity templates + 13 flows
public/
  index.html
  styles.css
  app.js
```

## API surface

- `GET /api/projects`, `POST /api/projects`, `PUT /api/projects/:id`, `DELETE /api/projects/:id`
- `GET /api/projects/:id/flows`, `POST /api/projects/:id/flows`
- `PUT /api/flows/:id`, `DELETE /api/flows/:id`
- `GET /api/flows/:id/graph` — full nodes + edges
- `PUT /api/flows/:id/graph` — replace nodes + edges atomically
- `GET /api/projects/:id/templates`, `POST /api/projects/:id/templates`, `DELETE /api/templates/:id`

## Notes

- Edge geometry is calculated client-side as a cubic bezier between node-edge midpoints chosen by the relative direction of the two nodes.
- Saves replace the entire graph for a flow inside a single transaction. The client sends string IDs (UUIDs) generated locally so no remap is needed on round-trip.
- Polymorphic relationships (Address, BusinessInfo, CreditLine, TaxProfile) are encoded just as labels on edges — the data model is in seed.js.
