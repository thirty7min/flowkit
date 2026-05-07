const fs = require('fs');
const path = require('path');
const express = require('express');
const db = require('./db');

/* ============================================================
   ENV LOADER (.env.local then .env, no clobber of process.env)
   ============================================================ */
function loadEnvFile(p) {
  try {
    const content = fs.readFileSync(p, 'utf8');
    content.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const m = trimmed.match(/^([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/i);
      if (!m) return;
      let value = m[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!(m[1] in process.env)) process.env[m[1]] = value;
    });
  } catch (e) { /* file not present, ignore */ }
}
loadEnvFile(path.join(__dirname, '.env.local'));
loadEnvFile(path.join(__dirname, '.env'));

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

/* ============================================================
   PROJECTS
   ============================================================ */
app.get('/api/projects', (req, res) => {
  const rows = db.prepare('SELECT * FROM projects ORDER BY id').all();
  res.json(rows);
});

app.post('/api/projects', (req, res) => {
  const { name, description } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'name required' });
  const result = db.prepare('INSERT INTO projects (name, description, slug) VALUES (?, ?, ?)').run(name.trim(), description || '', db.genSlug());
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(result.lastInsertRowid);
  res.json(project);
});

app.put('/api/projects/:id', (req, res) => {
  const { name, description } = req.body;
  db.prepare('UPDATE projects SET name = COALESCE(?, name), description = COALESCE(?, description) WHERE id = ?')
    .run(name, description, req.params.id);
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  res.json(project);
});

app.delete('/api/projects/:id', (req, res) => {
  db.prepare('DELETE FROM projects WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

/* ============================================================
   FLOWS
   ============================================================ */
app.get('/api/projects/:id/flows', (req, res) => {
  const rows = db.prepare('SELECT * FROM flows WHERE project_id = ? ORDER BY position, id').all(req.params.id);
  res.json(rows);
});

app.post('/api/projects/:id/flows', (req, res) => {
  const { name, description } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'name required' });
  const max = db.prepare('SELECT MAX(position) AS p FROM flows WHERE project_id = ?').get(req.params.id);
  const position = (max && max.p != null ? max.p : -1) + 1;
  const result = db.prepare('INSERT INTO flows (project_id, name, description, position, slug) VALUES (?, ?, ?, ?, ?)')
    .run(req.params.id, name.trim(), description || '', position, db.genSlug());
  const flow = db.prepare('SELECT * FROM flows WHERE id = ?').get(result.lastInsertRowid);
  res.json(flow);
});

app.put('/api/projects/:id/flows/order', (req, res) => {
  const { flowIds } = req.body;
  if (!Array.isArray(flowIds)) return res.status(400).json({ error: 'flowIds array required' });
  const upd = db.prepare('UPDATE flows SET position = ? WHERE id = ? AND project_id = ?');
  const tx = db.transaction(() => {
    flowIds.forEach((id, i) => upd.run(i, id, req.params.id));
  });
  tx();
  res.json({ ok: true });
});

app.put('/api/flows/:id', (req, res) => {
  const { name, description } = req.body;
  db.prepare('UPDATE flows SET name = COALESCE(?, name), description = COALESCE(?, description) WHERE id = ?')
    .run(name, description, req.params.id);
  const flow = db.prepare('SELECT * FROM flows WHERE id = ?').get(req.params.id);
  res.json(flow);
});

app.delete('/api/flows/:id', (req, res) => {
  db.prepare('DELETE FROM flows WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

/* ============================================================
   FLOW GRAPH (nodes + edges)
   ============================================================ */
app.get('/api/flows/:id/graph', (req, res) => {
  const flow = db.prepare('SELECT * FROM flows WHERE id = ?').get(req.params.id);
  if (!flow) return res.status(404).json({ error: 'flow not found' });
  const nodes = db.prepare('SELECT * FROM nodes WHERE flow_id = ?').all(req.params.id);
  const edges = db.prepare('SELECT * FROM edges WHERE flow_id = ?').all(req.params.id);
  const sections = db.prepare('SELECT * FROM sections WHERE flow_id = ?').all(req.params.id);
  nodes.forEach(n => { n.data = n.data ? JSON.parse(n.data) : null; });
  res.json({ flow, nodes, edges, sections });
});

app.put('/api/flows/:id/graph', (req, res) => {
  const flowId = +req.params.id;
  const flow = db.prepare('SELECT id FROM flows WHERE id = ?').get(flowId);
  if (!flow) return res.status(404).json({ error: 'flow not found' });

  const { nodes = [], edges = [] } = req.body;

  const insertNode = db.prepare(`
    INSERT INTO nodes (id, flow_id, template_key, label, subtitle, color, data, x, y, width, height, group_id, section_id, parent_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertEdge = db.prepare(`
    INSERT INTO edges (id, flow_id, from_node_id, to_node_id, label, style, from_side, to_side)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertSection = db.prepare(`
    INSERT INTO sections (id, flow_id, name, x, y, width, height, auto_size)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM sections WHERE flow_id = ?').run(flowId);
    db.prepare('DELETE FROM edges WHERE flow_id = ?').run(flowId);
    db.prepare('DELETE FROM nodes WHERE flow_id = ?').run(flowId);
    nodes.forEach(n => {
      insertNode.run(
        n.id, flowId,
        n.template_key || null,
        n.label || 'Untitled',
        n.subtitle || null,
        n.color || 'neutral',
        n.data ? JSON.stringify(n.data) : null,
        Number(n.x) || 0, Number(n.y) || 0,
        Number(n.width) || 220, Number(n.height) || 120,
        n.group_id || null,
        n.section_id || null,
        n.parent_id || null
      );
    });
    edges.forEach(e => {
      insertEdge.run(
        e.id, flowId,
        e.from_node_id, e.to_node_id,
        e.label || null,
        e.style || 'solid',
        e.from_side || null,
        e.to_side || null
      );
    });
    (req.body.sections || []).forEach(s => {
      insertSection.run(
        s.id, flowId,
        s.name || null,
        s.x != null ? Number(s.x) : null,
        s.y != null ? Number(s.y) : null,
        s.width != null ? Number(s.width) : null,
        s.height != null ? Number(s.height) : null,
        s.auto_size === false ? 0 : 1
      );
    });
  });

  try { tx(); } catch (err) { return res.status(400).json({ error: err.message }); }

  const out = {
    nodes: db.prepare('SELECT * FROM nodes WHERE flow_id = ?').all(flowId),
    edges: db.prepare('SELECT * FROM edges WHERE flow_id = ?').all(flowId),
    sections: db.prepare('SELECT * FROM sections WHERE flow_id = ?').all(flowId)
  };
  out.nodes.forEach(n => { n.data = n.data ? JSON.parse(n.data) : null; });
  res.json(out);
});

/* ============================================================
   TEMPLATES
   ============================================================ */
app.get('/api/projects/:id/templates', (req, res) => {
  const rows = db.prepare('SELECT * FROM templates WHERE project_id = ? ORDER BY position, id').all(req.params.id);
  rows.forEach(r => { r.data = r.data ? JSON.parse(r.data) : null; });
  res.json(rows);
});

app.post('/api/projects/:id/templates', (req, res) => {
  const { template_key, name, color, data } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'name required' });
  const key = template_key || name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const max = db.prepare('SELECT MAX(position) AS p FROM templates WHERE project_id = ?').get(req.params.id);
  const position = (max && max.p != null ? max.p : -1) + 1;
  const result = db.prepare('INSERT INTO templates (project_id, template_key, name, color, data, position) VALUES (?, ?, ?, ?, ?, ?)')
    .run(req.params.id, key, name.trim(), color || 'neutral', data ? JSON.stringify(data) : null, position);
  const tmpl = db.prepare('SELECT * FROM templates WHERE id = ?').get(result.lastInsertRowid);
  if (tmpl.data) tmpl.data = JSON.parse(tmpl.data);
  res.json(tmpl);
});

app.put('/api/projects/:id/templates/order', (req, res) => {
  const { templateIds } = req.body;
  if (!Array.isArray(templateIds)) return res.status(400).json({ error: 'templateIds array required' });
  const upd = db.prepare('UPDATE templates SET position = ? WHERE id = ? AND project_id = ?');
  const tx = db.transaction(() => {
    templateIds.forEach((id, i) => upd.run(i, id, req.params.id));
  });
  tx();
  res.json({ ok: true });
});

app.put('/api/templates/:id', (req, res) => {
  const { name, color, data } = req.body;
  const cur = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  if (!cur) return res.status(404).json({ error: 'template not found' });
  db.prepare('UPDATE templates SET name = ?, color = ?, data = ? WHERE id = ?').run(
    name != null ? name : cur.name,
    color != null ? color : cur.color,
    data !== undefined ? (data ? JSON.stringify(data) : null) : cur.data,
    req.params.id
  );
  const tmpl = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  if (tmpl.data) tmpl.data = JSON.parse(tmpl.data);
  res.json(tmpl);
});

app.delete('/api/templates/:id', (req, res) => {
  db.prepare('DELETE FROM templates WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

/* ============================================================
   AI — generate an entity definition from a description
   Uses Claude Haiku 4.5 with tool_use for guaranteed structured
   output. Caches the system prompt + tool definition.
   ============================================================ */
const AI_SYSTEM_PROMPT = `You design entity definitions for a flow-diagram editor. The editor uses entities to model database tables, services, or any node in a system flow.

When given a user description, produce a structured entity with:
- name: PascalCase, singular (e.g. "Account", "BusinessInfo", "Webhook")
- color: pick the most fitting category
  • account = purple, for user/identity entities
  • org = teal, for business or org-wide entities
  • store = coral, for location-specific entities
  • district = amber, for grouping/regional entities
  • neutral = gray, for supporting/utility entities (logs, addresses, settings)
- short: a one-line tagline (under 80 chars) that fits on a card
- description: a longer paragraph explaining what this entity is and when it's used
- fields: 5–12 typical database columns. Each has:
  • name: snake_case
  • desc: one-line description, no trailing period
  Always include id and created_at. Add foreign keys where relevant.
- capabilities: 4–8 things this entity can do or represents in the system. Each is a complete sentence in active voice, no trailing period.

Match the user's tone. Use realistic technical fields and capabilities; avoid fluff.`;

const AI_TOOL = {
  name: 'create_entity',
  description: 'Produce a structured entity definition.',
  input_schema: {
    type: 'object',
    required: ['name', 'color', 'short', 'description', 'fields', 'capabilities'],
    properties: {
      name: { type: 'string', description: 'PascalCase entity name' },
      color: { type: 'string', enum: ['account', 'org', 'district', 'store', 'neutral'] },
      short: { type: 'string', description: 'One-line tagline' },
      description: { type: 'string', description: 'Longer description paragraph' },
      fields: {
        type: 'array',
        items: {
          type: 'object',
          required: ['name', 'desc'],
          properties: {
            name: { type: 'string', description: 'snake_case field name' },
            desc: { type: 'string', description: 'short description' }
          }
        }
      },
      capabilities: { type: 'array', items: { type: 'string' } }
    }
  }
};

/* ============================================================
   AI CHAT — per-flow iterative editor
   ============================================================ */
const AI_CHAT_SYSTEM_PROMPT = `You are a collaborative flow-diagram designer. The user iterates on a flow with you. Each turn you can:

1. Reply with text only — to clarify, suggest, or ask questions
2. Use the update_flow tool to apply changes to the graph

When you call update_flow, return the COMPLETE new state of nodes and edges. Existing node IDs (provided in the user's context block) will be preserved (and their position kept) when reused. New nodes you introduce get auto-laid-out near the existing graph.

Rules:
- Be concise. Match the user's intent. Don't change things they didn't ask about.
- Reuse existing entities when possible. Only define new entities if nothing fits.
- Always include a brief reply (in tool input's \`message\` field, or as plain text if not using the tool).
- For the very first turn on an empty flow: generate the full flow from scratch.

Edges use short labels (1-3 words). Use \`dashed\` style for optional/conditional relationships.`;

const AI_UPDATE_FLOW_TOOL = {
  name: 'update_flow',
  description: 'Apply changes to the active flow. Provide the COMPLETE new graph state.',
  input_schema: {
    type: 'object',
    required: ['message', 'nodes', 'edges'],
    properties: {
      message: { type: 'string', description: 'Brief reply to the user shown in chat' },
      new_entities: {
        type: 'array',
        description: 'Entities to define that are not in the existing list. Use sparingly.',
        items: {
          type: 'object',
          required: ['name', 'color'],
          properties: {
            name: { type: 'string' },
            color: { type: 'string', enum: ['account', 'org', 'district', 'store', 'neutral'] },
            short: { type: 'string' },
            description: { type: 'string' },
            fields: { type: 'array', items: { type: 'object', required: ['name','desc'], properties: { name:{type:'string'}, desc:{type:'string'} } } },
            capabilities: { type: 'array', items: { type: 'string' } }
          }
        }
      },
      nodes: {
        type: 'array',
        description: 'Complete set of nodes after the change. To reuse an existing node, use its existing id.',
        items: {
          type: 'object',
          required: ['id', 'entity'],
          properties: {
            id: { type: 'string' },
            entity: { type: 'string', description: 'name of an existing or new entity' },
            label: { type: 'string' }
          }
        }
      },
      edges: {
        type: 'array',
        items: {
          type: 'object',
          required: ['from', 'to'],
          properties: {
            from: { type: 'string' },
            to: { type: 'string' },
            label: { type: 'string' },
            style: { type: 'string', enum: ['solid', 'dashed'] }
          }
        }
      }
    }
  }
};

function newId(prefix) { return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }

/* ============================================================
   LAYOUT ENGINE
   - smartPlaceNodes: keep existing positions, place new nodes
     at their topological column near their connected neighbors
   - fullLayoutNodes: clean from-scratch BFS layout, used by the
     Auto Layout button
   ============================================================ */
const LAYOUT = {
  COL_W: 290,
  ROW_H: 165,
  NODE_W: 220,
  NODE_H: 130,
  ROW_GAP: 30,
  PAD: 80
};

function buildAdjacency(nodeIds, edges) {
  const incoming = new Map();
  const outgoing = new Map();
  nodeIds.forEach(id => { incoming.set(id, new Set()); outgoing.set(id, new Set()); });
  edges.forEach(e => {
    if (incoming.has(e.to) && outgoing.has(e.from)) {
      incoming.get(e.to).add(e.from);
      outgoing.get(e.from).add(e.to);
    }
  });
  return { incoming, outgoing };
}

function bfsLevels(nodeIds, incoming, outgoing) {
  const level = new Map();
  const queue = [];
  nodeIds.forEach(id => {
    if (incoming.get(id).size === 0) { level.set(id, 0); queue.push(id); }
  });
  if (!queue.length && nodeIds.length) {
    const first = nodeIds[0];
    level.set(first, 0);
    queue.push(first);
  }
  let head = 0;
  while (head < queue.length) {
    const id = queue[head++];
    const lvl = level.get(id);
    for (const next of outgoing.get(id)) {
      const nl = lvl + 1;
      if (!level.has(next) || level.get(next) < nl) {
        level.set(next, nl);
        queue.push(next);
      }
    }
  }
  nodeIds.forEach(id => { if (!level.has(id)) level.set(id, 0); });
  return level;
}

function smartPlaceNodes(allNodeIds, edges, existingPositions) {
  const { incoming, outgoing } = buildAdjacency(allNodeIds, edges);
  const level = bfsLevels(allNodeIds, incoming, outgoing);

  // base coordinates from existing graph
  let baseX = LAYOUT.PAD;
  let baseY = LAYOUT.PAD;
  if (existingPositions.size > 0) {
    const ps = [...existingPositions.values()];
    baseX = Math.min(...ps.map(p => p.x));
    baseY = Math.min(...ps.map(p => p.y));
  }

  // column index per node
  const colByNode = new Map();
  allNodeIds.forEach(id => {
    if (existingPositions.has(id)) {
      const pos = existingPositions.get(id);
      colByNode.set(id, Math.max(0, Math.round((pos.x - baseX) / LAYOUT.COL_W)));
    } else {
      colByNode.set(id, level.get(id));
    }
  });

  // group by column
  const byCol = new Map();
  allNodeIds.forEach(id => {
    const c = colByNode.get(id);
    if (!byCol.has(c)) byCol.set(c, []);
    byCol.get(c).push(id);
  });

  // result: existing keep positions, new placed below
  const result = new Map();
  existingPositions.forEach((pos, id) => result.set(id, { x: pos.x, y: pos.y }));

  // sort columns ascending so we place left-to-right (new nodes can lean on placed ones)
  const sortedCols = [...byCol.keys()].sort((a, b) => a - b);
  sortedCols.forEach(col => {
    const ids = byCol.get(col);
    const fresh = ids.filter(id => !existingPositions.has(id));
    if (!fresh.length) return;

    const colX = baseX + col * LAYOUT.COL_W;
    fresh.forEach(id => {
      // bias toward avg y of placed neighbors
      const connectedYs = [];
      for (const up of incoming.get(id)) if (result.has(up)) connectedYs.push(result.get(up).y);
      for (const down of outgoing.get(id)) if (result.has(down)) connectedYs.push(result.get(down).y);
      let preferY = connectedYs.length
        ? connectedYs.reduce((a, b) => a + b, 0) / connectedYs.length
        : baseY;

      // snap to row grid based at baseY
      preferY = baseY + Math.round((preferY - baseY) / (LAYOUT.NODE_H + LAYOUT.ROW_GAP)) * (LAYOUT.NODE_H + LAYOUT.ROW_GAP);

      // current occupied Y in this column
      const occupied = ids
        .filter(otherId => result.has(otherId))
        .map(otherId => result.get(otherId).y);

      // walk to a non-overlapping slot
      let y = preferY;
      let step = 0;
      while (occupied.some(oy => Math.abs(oy - y) < LAYOUT.NODE_H + LAYOUT.ROW_GAP)) {
        step++;
        // alternate down/up around preferY
        y = preferY + ((step % 2 === 1 ? 1 : -1) * Math.ceil(step / 2)) * (LAYOUT.NODE_H + LAYOUT.ROW_GAP);
      }
      result.set(id, { x: colX, y });
    });
  });

  return result;
}

function fullLayoutNodes(allNodeIds, edges) {
  const { incoming, outgoing } = buildAdjacency(allNodeIds, edges);
  const level = bfsLevels(allNodeIds, incoming, outgoing);

  // Group by level, order within level to minimize edge crossings (simple heuristic:
  // sort by avg y-position of incoming neighbors in the previous level)
  const byLevel = new Map();
  allNodeIds.forEach(id => {
    const l = level.get(id);
    if (!byLevel.has(l)) byLevel.set(l, []);
    byLevel.get(l).push(id);
  });
  const sortedLevels = [...byLevel.keys()].sort((a, b) => a - b);

  // initial assignment by insertion order
  const yIndex = new Map();
  sortedLevels.forEach(l => {
    byLevel.get(l).forEach((id, i) => yIndex.set(id, i));
  });

  // 2 passes of barycenter ordering for crossing reduction
  for (let pass = 0; pass < 2; pass++) {
    sortedLevels.forEach(l => {
      const ids = byLevel.get(l).slice();
      ids.sort((a, b) => {
        const aRefs = [...incoming.get(a)].filter(x => yIndex.has(x));
        const bRefs = [...incoming.get(b)].filter(x => yIndex.has(x));
        const avg = (arr) => arr.length ? arr.reduce((s, x) => s + yIndex.get(x), 0) / arr.length : yIndex.get(a) || 0;
        return avg(aRefs) - avg(bRefs);
      });
      ids.forEach((id, i) => yIndex.set(id, i));
      byLevel.set(l, ids);
    });
  }

  // produce final positions, vertically centering the graph
  const maxRows = Math.max(...sortedLevels.map(l => byLevel.get(l).length));
  const result = new Map();
  sortedLevels.forEach(l => {
    const ids = byLevel.get(l);
    const offset = Math.floor((maxRows - ids.length) / 2);
    ids.forEach((id, i) => {
      result.set(id, {
        x: LAYOUT.PAD + l * LAYOUT.COL_W,
        y: LAYOUT.PAD + (offset + i) * LAYOUT.ROW_H
      });
    });
  });
  return result;
}

function applyFlowUpdate(flowId, input) {
  const flow = db.prepare('SELECT project_id FROM flows WHERE id = ?').get(flowId);
  if (!flow) return null;

  const tx = db.transaction(() => {
    // Create any new entities first
    const tmplsByName = new Map();
    db.prepare('SELECT * FROM templates WHERE project_id = ?').all(flow.project_id)
      .forEach(t => tmplsByName.set(t.name, t));

    (input.new_entities || []).forEach(ent => {
      if (!ent.name || tmplsByName.has(ent.name)) return;
      const data = {
        short: ent.short || '',
        description: ent.description || '',
        fields: Array.isArray(ent.fields) ? ent.fields : [],
        capabilities: Array.isArray(ent.capabilities) ? ent.capabilities : []
      };
      const r = db.prepare('INSERT INTO templates (project_id, template_key, name, color, data) VALUES (?, ?, ?, ?, ?)').run(
        flow.project_id,
        ent.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        ent.name,
        ent.color || 'neutral',
        JSON.stringify(data)
      );
      const created = db.prepare('SELECT * FROM templates WHERE id = ?').get(r.lastInsertRowid);
      tmplsByName.set(ent.name, created);
    });

    // Snapshot existing positions and memberships so reused nodes keep them
    const oldPos = new Map();
    const oldGroup = new Map();
    const oldSection = new Map();
    db.prepare('SELECT id, x, y, group_id, section_id FROM nodes WHERE flow_id = ?').all(flowId)
      .forEach(n => {
        oldPos.set(n.id, { x: n.x, y: n.y });
        if (n.group_id) oldGroup.set(n.id, n.group_id);
        if (n.section_id) oldSection.set(n.id, n.section_id);
      });

    // Resolve each AI node to a real id (keep existing where possible)
    const idMap = new Map();
    const resolved = (input.nodes || []).map(n => {
      const realId = oldPos.has(n.id) ? n.id : newId('n');
      idMap.set(n.id, realId);
      return { aiNode: n, realId };
    });

    // Build edges (with real ids) so layout can use them
    const realEdges = (input.edges || [])
      .map(e => ({ from: idMap.get(e.from), to: idMap.get(e.to) }))
      .filter(e => e.from && e.to);

    // Smart placement: keep existing nodes' positions, place new nodes by topology
    const allRealIds = resolved.map(r => r.realId);
    const positions = smartPlaceNodes(allRealIds, realEdges, oldPos);

    // Replace graph
    db.prepare('DELETE FROM edges WHERE flow_id = ?').run(flowId);
    db.prepare('DELETE FROM nodes WHERE flow_id = ?').run(flowId);

    const insN = db.prepare(`INSERT INTO nodes (id, flow_id, template_key, label, color, data, x, y, width, height, group_id, section_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    resolved.forEach(r => {
      const t = tmplsByName.get(r.aiNode.entity);
      const pos = positions.get(r.realId) || { x: 80, y: 80 };
      insN.run(
        r.realId, flowId,
        t ? (t.template_key || t.name) : null,
        r.aiNode.label || r.aiNode.entity,
        t ? t.color : 'neutral',
        t ? t.data : null,
        pos.x, pos.y,
        220, 120,
        oldGroup.get(r.realId) || null,
        oldSection.get(r.realId) || null
      );
    });

    const insE = db.prepare(`INSERT INTO edges (id, flow_id, from_node_id, to_node_id, label, style) VALUES (?, ?, ?, ?, ?, ?)`);
    (input.edges || []).forEach(e => {
      const from = idMap.get(e.from);
      const to = idMap.get(e.to);
      if (!from || !to) return;
      insE.run(newId('e'), flowId, from, to, e.label || null, e.style === 'dashed' ? 'dashed' : 'solid');
    });
  });

  tx();

  const nodes = db.prepare('SELECT * FROM nodes WHERE flow_id = ?').all(flowId);
  nodes.forEach(n => { n.data = n.data ? JSON.parse(n.data) : null; });
  const edges = db.prepare('SELECT * FROM edges WHERE flow_id = ?').all(flowId);
  return { nodes, edges };
}

app.post('/api/flows/:id/layout', (req, res) => {
  const flowId = +req.params.id;
  const flow = db.prepare('SELECT id FROM flows WHERE id = ?').get(flowId);
  if (!flow) return res.status(404).json({ error: 'flow not found' });
  const allNodes = db.prepare('SELECT id, group_id, parent_id, x, y FROM nodes WHERE flow_id = ?').all(flowId);
  if (!allNodes.length) return res.json({ nodes: [], edges: [], sections: [] });

  // Determine the "lead" of each stack so we can lay out only visible nodes
  const groupLeads = new Map();
  allNodes.forEach(n => {
    if (n.parent_id || !n.group_id) return;
    const cur = groupLeads.get(n.group_id);
    if (!cur ||
        n.x < cur.x ||
        (n.x === cur.x && n.y < cur.y) ||
        (n.x === cur.x && n.y === cur.y && String(n.id) < String(cur.id))) {
      groupLeads.set(n.group_id, n);
    }
  });

  // Layout participants: not racked, and either ungrouped or the stack's lead.
  const participants = allNodes.filter(n => {
    if (n.parent_id) return false;
    if (!n.group_id) return true;
    const lead = groupLeads.get(n.group_id);
    return lead && lead.id === n.id;
  });
  if (!participants.length) return res.json({ nodes: [], edges: [], sections: [] });
  const participantIds = new Set(participants.map(p => p.id));

  // Only edges between participants matter for layout direction
  const allEdges = db.prepare('SELECT from_node_id AS [from], to_node_id AS [to] FROM edges WHERE flow_id = ?').all(flowId);
  const layoutEdges = allEdges.filter(e => participantIds.has(e.from) && participantIds.has(e.to));

  const positions = fullLayoutNodes(participants.map(p => p.id), layoutEdges);

  const upd = db.prepare('UPDATE nodes SET x = ?, y = ? WHERE id = ?');
  const tx = db.transaction(() => {
    positions.forEach((p, id) => upd.run(p.x, p.y, id));
    // Members of a stack get parked at the lead's position so they don't end up far away
    groupLeads.forEach((lead, gid) => {
      const leadPos = positions.get(lead.id);
      if (!leadPos) return;
      allNodes.forEach(m => {
        if (m.group_id === gid && m.id !== lead.id && !m.parent_id) {
          upd.run(leadPos.x + 18, leadPos.y + 18, m.id);
        }
      });
    });
  });
  tx();

  const nodes = db.prepare('SELECT * FROM nodes WHERE flow_id = ?').all(flowId);
  nodes.forEach(n => { n.data = n.data ? JSON.parse(n.data) : null; });
  const dbEdges = db.prepare('SELECT * FROM edges WHERE flow_id = ?').all(flowId);
  const dbSections = db.prepare('SELECT * FROM sections WHERE flow_id = ?').all(flowId);
  res.json({ nodes, edges: dbEdges, sections: dbSections });
});

app.get('/api/flows/:id/messages', (req, res) => {
  const rows = db.prepare('SELECT id, role, content, meta, created_at FROM chat_messages WHERE flow_id = ? ORDER BY id').all(req.params.id);
  res.json(rows);
});

app.delete('/api/flows/:id/messages', (req, res) => {
  db.prepare('DELETE FROM chat_messages WHERE flow_id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/flows/:id/chat', async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(503).json({ error: 'ANTHROPIC_API_KEY not configured. Add it to .env.local and restart.' });
  const flowId = +req.params.id;
  const { content } = req.body;
  if (!content || !String(content).trim()) return res.status(400).json({ error: 'content required' });

  const flow = db.prepare('SELECT * FROM flows WHERE id = ?').get(flowId);
  if (!flow) return res.status(404).json({ error: 'flow not found' });
  const project = db.prepare('SELECT name, description FROM projects WHERE id = ?').get(flow.project_id);
  const nodes = db.prepare('SELECT id, label, template_key FROM nodes WHERE flow_id = ?').all(flowId);
  const edges = db.prepare('SELECT from_node_id, to_node_id, label, style FROM edges WHERE flow_id = ?').all(flowId);
  const templates = db.prepare('SELECT name, color, data FROM templates WHERE project_id = ?').all(flow.project_id);
  const history = db.prepare('SELECT role, content FROM chat_messages WHERE flow_id = ? ORDER BY id').all(flowId);

  const tmplSummary = templates.map(t => {
    const d = t.data ? JSON.parse(t.data) : {};
    return `- ${t.name} (${t.color}): ${d.short || d.description || ''}`.trim();
  }).join('\n') || '(no entities yet)';
  const nodeSummary = nodes.map(n => `- id="${n.id}" entity="${n.template_key || 'custom'}" label="${n.label}"`).join('\n') || '(empty flow)';
  const edgeSummary = edges.map(e => `- from="${e.from_node_id}" to="${e.to_node_id}" label="${e.label || ''}" style="${e.style || 'solid'}"`).join('\n') || '(none)';

  const userMessage = `Current flow: "${flow.name}"  ${flow.description ? '— ' + flow.description : ''}
Project: "${project.name}"

Existing entities (reuse these where possible):
${tmplSummary}

Current nodes (reuse these IDs to keep position):
${nodeSummary}

Current edges:
${edgeSummary}

User: ${content}`;

  const claudeMessages = [];
  history.forEach(m => claudeMessages.push({ role: m.role, content: m.content }));
  claudeMessages.push({ role: 'user', content: userMessage });

  try {
    const aiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 4096,
        system: [{ type: 'text', text: AI_CHAT_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        tools: [{ ...AI_UPDATE_FLOW_TOOL, cache_control: { type: 'ephemeral' } }],
        messages: claudeMessages
      })
    });
    if (!aiRes.ok) {
      const text = await aiRes.text();
      return res.status(502).json({ error: `Anthropic API ${aiRes.status}: ${text.slice(0, 300)}` });
    }
    const data = await aiRes.json();
    const blocks = data.content || [];
    const textBlocks = blocks.filter(b => b.type === 'text').map(b => b.text);
    const toolBlock = blocks.find(b => b.type === 'tool_use');

    let assistantText = textBlocks.join('\n').trim();
    if (toolBlock && toolBlock.input && toolBlock.input.message) {
      assistantText = (assistantText ? assistantText + '\n\n' : '') + toolBlock.input.message;
    }
    if (!assistantText) assistantText = toolBlock ? 'Updated the flow.' : '(no response)';

    db.prepare('INSERT INTO chat_messages (flow_id, role, content) VALUES (?, ?, ?)').run(flowId, 'user', content);
    const meta = toolBlock ? 'updated' : null;
    const ins = db.prepare('INSERT INTO chat_messages (flow_id, role, content, meta) VALUES (?, ?, ?, ?)').run(flowId, 'assistant', assistantText, meta);
    const assistantId = ins.lastInsertRowid;

    let graphUpdated = false;
    let graph = null;
    if (toolBlock && toolBlock.input) {
      const out = applyFlowUpdate(flowId, toolBlock.input);
      if (out) { graphUpdated = true; graph = out; }
    }
    res.json({
      assistant: { id: assistantId, role: 'assistant', content: assistantText, meta },
      graphUpdated,
      graph
    });
  } catch (err) {
    console.error('AI chat failed:', err);
    res.status(500).json({ error: err.message });
  }
});

/* ============================================================
   AI — generate a full flow (nodes + edges, optionally new
   entities). Server auto-lays-out nodes by topology.
   ============================================================ */
const AI_FLOW_SYSTEM_PROMPT = `You design flow diagrams for a node editor. Given a flow description, the project, and the existing entities, produce a structured flow with:

- name: sentence case, descriptive but short (e.g. "User onboarding", "Order checkout")
- description: one-line summary
- nodes: 3–12 nodes that represent entities involved in the flow. Reference existing entities by name where possible. Define new entities only when nothing fits.
- edges: how nodes connect, with short labels (1–3 words). Use dashed for optional/conditional relationships.

Each node has a unique \`id\` (e.g. "n1") and an \`entity\` field naming an existing or newly defined entity. Edges reference these ids in \`from\` and \`to\`.

Be concise. Match the tone and naming of existing entities. Reuse over creation.`;

const AI_FLOW_TOOL = {
  name: 'create_flow',
  description: 'Produce a structured flow definition.',
  input_schema: {
    type: 'object',
    required: ['name', 'description', 'nodes', 'edges'],
    properties: {
      name: { type: 'string' },
      description: { type: 'string' },
      new_entities: {
        type: 'array',
        description: 'Entities to define that are not in the existing list. Use sparingly.',
        items: {
          type: 'object',
          required: ['name', 'color', 'short'],
          properties: {
            name: { type: 'string', description: 'PascalCase' },
            color: { type: 'string', enum: ['account', 'org', 'district', 'store', 'neutral'] },
            short: { type: 'string' },
            description: { type: 'string' },
            fields: {
              type: 'array',
              items: {
                type: 'object',
                required: ['name', 'desc'],
                properties: { name: { type: 'string' }, desc: { type: 'string' } }
              }
            },
            capabilities: { type: 'array', items: { type: 'string' } }
          }
        }
      },
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'entity'],
          properties: {
            id: { type: 'string', description: 'unique within this flow (e.g. "n1")' },
            entity: { type: 'string', description: 'name of an existing entity or a new_entity defined above' },
            label: { type: 'string', description: 'optional override; defaults to entity name' }
          }
        }
      },
      edges: {
        type: 'array',
        items: {
          type: 'object',
          required: ['from', 'to'],
          properties: {
            from: { type: 'string' },
            to: { type: 'string' },
            label: { type: 'string' },
            style: { type: 'string', enum: ['solid', 'dashed'] }
          }
        }
      }
    }
  }
};

function autoLayoutNodes(nodes, edges) {
  if (!nodes.length) return [];
  const incoming = new Map();
  const outgoing = new Map();
  nodes.forEach(n => { incoming.set(n.id, 0); outgoing.set(n.id, []); });
  edges.forEach(e => {
    if (incoming.has(e.to)) incoming.set(e.to, incoming.get(e.to) + 1);
    if (outgoing.has(e.from)) outgoing.get(e.from).push(e.to);
  });
  const level = new Map();
  const queue = [];
  nodes.forEach(n => {
    if (incoming.get(n.id) === 0) { level.set(n.id, 0); queue.push(n.id); }
  });
  if (!queue.length) { level.set(nodes[0].id, 0); queue.push(nodes[0].id); }
  let head = 0;
  while (head < queue.length) {
    const id = queue[head++];
    const lvl = level.get(id);
    for (const next of outgoing.get(id) || []) {
      const nextLvl = lvl + 1;
      if (!level.has(next) || level.get(next) < nextLvl) {
        level.set(next, nextLvl);
        queue.push(next);
      }
    }
  }
  nodes.forEach(n => { if (!level.has(n.id)) level.set(n.id, 0); });
  const byLevel = new Map();
  nodes.forEach(n => {
    const l = level.get(n.id);
    if (!byLevel.has(l)) byLevel.set(l, []);
    byLevel.get(l).push(n);
  });
  const COL_W = 300;
  const ROW_H = 170;
  const out = nodes.map(n => ({ ...n }));
  byLevel.forEach((arr, l) => {
    arr.forEach((n, ri) => {
      const o = out.find(x => x.id === n.id);
      o.x = 80 + l * COL_W;
      o.y = 80 + ri * ROW_H;
    });
  });
  return out;
}

app.post('/api/projects/:id/ai/generate-flow', async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(503).json({ error: 'ANTHROPIC_API_KEY not configured. Add it to .env.local and restart the server.' });
  const { description } = req.body;
  if (!description || !String(description).trim()) return res.status(400).json({ error: 'description required' });

  const project = db.prepare('SELECT name, description FROM projects WHERE id = ?').get(req.params.id);
  if (!project) return res.status(404).json({ error: 'project not found' });
  const templates = db.prepare('SELECT name, color, data FROM templates WHERE project_id = ?').all(req.params.id);
  const summary = templates.map(t => {
    const d = t.data ? JSON.parse(t.data) : {};
    return `- ${t.name} (${t.color}): ${d.short || d.description || ''}`.trim();
  }).join('\n') || '(no entities yet)';

  const userMessage = `Project: ${project.name}\n${project.description || ''}\n\nExisting entities:\n${summary}\n\nFlow description:\n${description}`;

  try {
    const aiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 4096,
        system: [{ type: 'text', text: AI_FLOW_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        tools: [{ ...AI_FLOW_TOOL, cache_control: { type: 'ephemeral' } }],
        tool_choice: { type: 'tool', name: 'create_flow' },
        messages: [{ role: 'user', content: userMessage }]
      })
    });
    if (!aiRes.ok) {
      const text = await aiRes.text();
      return res.status(502).json({ error: `Anthropic API ${aiRes.status}: ${text.slice(0, 300)}` });
    }
    const data = await aiRes.json();
    const toolUse = (data.content || []).find(c => c.type === 'tool_use');
    if (!toolUse || !toolUse.input) return res.status(502).json({ error: 'No tool_use in Anthropic response' });

    const result = toolUse.input;
    result.nodes = autoLayoutNodes(result.nodes || [], result.edges || []);
    res.json(result);
  } catch (err) {
    console.error('AI flow generation failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ai/generate-entity', async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return res.status(503).json({ error: 'ANTHROPIC_API_KEY not configured. Add it to .env.local and restart the server.' });
  }
  const { description, projectContext } = req.body;
  if (!description || !String(description).trim()) {
    return res.status(400).json({ error: 'description required' });
  }

  const userMessage = projectContext
    ? `Project context: ${projectContext}\n\nEntity description:\n${description}`
    : description;

  try {
    const aiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 2048,
        system: [{
          type: 'text',
          text: AI_SYSTEM_PROMPT,
          cache_control: { type: 'ephemeral' }
        }],
        tools: [{ ...AI_TOOL, cache_control: { type: 'ephemeral' } }],
        tool_choice: { type: 'tool', name: 'create_entity' },
        messages: [{ role: 'user', content: userMessage }]
      })
    });

    if (!aiRes.ok) {
      const text = await aiRes.text();
      console.error('Anthropic API error:', aiRes.status, text);
      return res.status(502).json({ error: `Anthropic API ${aiRes.status}: ${text.slice(0, 300)}` });
    }
    const data = await aiRes.json();
    const toolUse = (data.content || []).find(c => c.type === 'tool_use');
    if (!toolUse || !toolUse.input) {
      return res.status(502).json({ error: 'No tool_use block in Anthropic response' });
    }
    res.json(toolUse.input);
  } catch (err) {
    console.error('AI generation failed:', err);
    res.status(500).json({ error: err.message });
  }
});

/* ============================================================
   SPA FALLBACK — direct loads to /p/<slug>/... return index.html
   ============================================================ */
app.get(/^\/p\/[a-z0-9]+(\/f\/[a-z0-9]+)?\/?$/i, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

/* ============================================================
   AUTO-SEED
   ============================================================ */
const projectCount = db.prepare('SELECT COUNT(*) AS c FROM projects').get().c;
if (projectCount === 0) {
  console.log('No projects found; running seed...');
  require('./seed');
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`FlowKit running on http://localhost:${PORT}`);
});
