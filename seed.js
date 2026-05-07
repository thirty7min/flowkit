const db = require('./db');

/* If a project already exists, do nothing. Re-seed by deleting data.db. */
const existing = db.prepare('SELECT COUNT(*) AS c FROM projects').get().c;
if (existing > 0) {
  console.log('Database already has projects; skipping seed. Delete data.db to re-seed.');
  process.exit(0);
}

/* ============================================================
   ENTITY TEMPLATES
   These are the building blocks. Each is registered as a
   template in the Account Hierarchy project so the user can
   drop new copies onto any flow.
   ============================================================ */
const ENTITIES = {
  Account: {
    color: 'account',
    description: 'A single user identity. One person, one login. Fully functional on its own — can run a real business without ever creating an Organization.',
    short: 'A user identity. Fully functional on its own.',
    fields: [
      ['id', 'unique identifier'],
      ['email', 'primary contact, unique across system'],
      ['username', 'display handle'],
      ['password_hash', 'secure credentials'],
      ['avatar_url', 'profile image'],
      ['mfa_enabled', 'two-factor auth toggle'],
      ['created_at', 'signup timestamp'],
      ['business_info_id', 'nullable; populated when account operates as a business in solo mode. Migrates to Organization on upgrade.']
    ],
    capabilities: [
      'Authenticate with email + password (and optional MFA)',
      'Operate a single business without ever creating an Organization',
      'Own a personal Store directly in solo mode',
      'Belong to multiple Organizations and multiple Stores via memberships',
      'Place consumer orders with no business attribution',
      'Receive invitations to join an Organization or Store',
      'Upgrade to Organization mode (everything migrates up)'
    ]
  },
  Organization: {
    color: 'org',
    description: 'A business entity. Opt-in. Created when an Account needs multiple logins or multiple stores. Holds business info, credit, discounts, and the address book at the org level.',
    short: 'A business entity. Opt-in.',
    fields: [
      ['id', 'unique identifier'],
      ['legal_name', 'registered business name'],
      ['billing_address_id', 'FK to addresses table'],
      ['tax_id', 'primary tax ID for the business'],
      ['primary_owner_id', 'FK to Account, exactly one'],
      ['discount_tier', 'negotiated wholesale pricing'],
      ['credit_line_id', 'FK to credit_lines table'],
      ['default_tax_profile_id', 'FK to tax_profiles table'],
      ['created_at', 'often the upgrade date'],
      ['closed_at', 'soft-delete; never hard-deleted']
    ],
    capabilities: [
      'Own one or more Stores and optionally group them into Districts',
      'Hold the negotiated discount tier applied to all child Stores',
      'Hold the credit line, allocated out to Stores',
      'Hold the default tax profile (Stores in same state inherit)',
      'Members invited by email; roles assigned at Org and/or Store scope',
      'Owner has transfer rights for primary ownership',
      'Can be closed but never deleted'
    ]
  },
  District: {
    color: 'district',
    description: 'Optional regional grouping under an Organization. Used by large multi-region chains. Most orgs skip this entirely.',
    short: 'Optional regional grouping.',
    fields: [
      ['id', 'unique identifier'],
      ['organization_id', 'FK to parent Org'],
      ['name', 'e.g. "Northeast region"'],
      ['manager_account_id', 'nullable FK to the managing Account']
    ],
    capabilities: [
      'Group a subset of Stores under a regional manager',
      'Skipped entirely by 95% of customers',
      'Can be added later without restructuring existing Stores',
      'Pure scoping construct — no new capabilities granted'
    ]
  },
  Store: {
    color: 'store',
    description: 'A physical shop location. Always exists in the data model — owned by an Account in solo mode or an Organization in org mode. Where orders ship and staff work.',
    short: 'A physical shop location.',
    fields: [
      ['id', 'unique identifier'],
      ['owner_account_id', 'nullable FK; solo mode'],
      ['organization_id', 'nullable FK; org mode'],
      ['district_id', 'nullable FK to District'],
      ['store_name', 'display name'],
      ['physical_address_id', 'FK to addresses'],
      ['state', 'drives tax jurisdiction'],
      ['phone', 'store contact'],
      ['tax_profile_id', 'nullable; only when store needs its own tax ID'],
      ['credit_allocation_id', 'FK to credit_allocations'],
      ['store_credit_balance', 'returns/refunds balance, store-only'],
      ['shipping_defaults', 'JSON of per-store ship preferences'],
      ['closed_at', 'soft-delete; orders preserved']
    ],
    capabilities: [
      'Place orders attributed to the Store and inherited Org',
      'See only its own orders — sister stores cannot peek',
      'Hold its own tax ID when in a different state from Org',
      'Receive an auto-allocated slice of credit',
      'Maintain its own staff roster scoped to this Store',
      'Move from Account ownership to Org ownership during upgrade'
    ]
  },
  BusinessInfo: {
    color: 'account',
    description: 'A bundle of business attributes — legal name, tax ID, billing address. Lives on Account in solo mode, migrates to Organization on upgrade.',
    short: 'Business attributes (legal name, tax ID, billing).',
    fields: [
      ['id', 'unique identifier'],
      ['legal_name', 'registered business name'],
      ['tax_id', 'primary tax ID'],
      ['billing_address_id', 'FK to addresses'],
      ['dba_name', '"doing business as" alias'],
      ['business_type', 'sole prop, LLC, corp, etc.']
    ],
    capabilities: [
      'Attach to Account when operating as a solo business',
      'Migrate to Organization on upgrade (single atomic move)',
      'Be left null on Account for pure consumer accounts'
    ]
  },
  CreditLine: {
    color: 'org',
    description: 'The total credit ceiling and net terms agreement. Lives on the parent (Account in solo mode, Org in org mode). Split into per-Store allocations.',
    short: 'Total credit ceiling and net terms.',
    fields: [
      ['id', 'unique identifier'],
      ['owner_type', "'account' or 'org'"],
      ['owner_id', 'polymorphic owner reference'],
      ['total_limit', 'total credit ceiling'],
      ['unallocated', 'pool not yet assigned (always 0 in solo)'],
      ['net_terms', 'Net 30, Net 45, etc.'],
      ['approved_at', 'when MobileSentrix approved this line']
    ],
    capabilities: [
      'Hold the org-wide (or account-wide) credit ceiling',
      'Split into per-Store allocations',
      'Be rebalanced by Owner/Admin'
    ]
  },
  CreditAllocation: {
    color: 'org',
    description: "A Store's slice of the parent's credit line. What the Store actually draws from when ordering on terms.",
    short: "A Store's slice of the parent's credit line.",
    fields: [
      ['id', 'unique identifier'],
      ['credit_line_id', 'FK to parent line'],
      ['store_id', 'FK to Store'],
      ['allocated_limit', 'how much this Store can draw'],
      ['current_balance', 'currently outstanding amount']
    ],
    capabilities: [
      'Cap Store spending on net terms',
      'Be adjusted by Owner/Admin',
      'Auto-allocate full line in solo mode',
      'Return to unallocated pool when Store is closed'
    ]
  },
  TaxProfile: {
    color: 'neutral',
    description: 'A tax ID and exemption status, scoped to either an Org (default) or a Store (override for different states).',
    short: 'Tax ID and exemption, scoped to Org or Store.',
    fields: [
      ['id', 'unique identifier'],
      ['scope_type', "'org' or 'store'"],
      ['scope_id', 'polymorphic owner reference'],
      ['tax_id', 'registered tax ID for this jurisdiction'],
      ['state', 'state this profile applies to'],
      ['exempt', 'tax-exempt status'],
      ['cert_url', 'uploaded exemption certificate'],
      ['expires_at', 'cert expiration date']
    ],
    capabilities: [
      'Default at Org level, applies to Stores in same state',
      'Override at Store level for different states',
      'Carry tax-exempt status with uploaded certificate',
      'Lookup logic: Store first, fall back to Org'
    ]
  },
  Address: {
    color: 'neutral',
    description: 'A physical address. Polymorphic — owned by Account, Org, or Store. Used as shipping, billing, or tax addresses.',
    short: 'Polymorphic — owned by Account, Org, or Store.',
    fields: [
      ['id', 'unique identifier'],
      ['owner_type', "'account', 'org', or 'store'"],
      ['owner_id', 'polymorphic owner reference'],
      ['street1, street2, city, state, zip, country', 'physical address'],
      ['is_default_shipping', 'boolean'],
      ['is_default_billing', 'boolean'],
      ['is_tax_address', 'boolean'],
      ['label', '"warehouse", "main store"'],
      ['deleted_at', 'soft-delete; orders snapshot at order time']
    ],
    capabilities: [
      'Be owned by Account in solo mode',
      'Be owned by Org in org mode (shared across stores)',
      'Be owned by Store directly (store-specific)',
      'Migrate from Account to Org on upgrade',
      'Be snapshotted onto Orders to survive deletion'
    ]
  },
  Order: {
    color: 'neutral',
    description: 'A purchase. Tied to whoever placed it and (optionally) the Store and Org context.',
    short: 'A purchase. Account, optionally Store and Org.',
    fields: [
      ['id', 'unique identifier'],
      ['placed_by_account_id', 'Account that placed the order'],
      ['store_id', 'nullable; null for consumer orders'],
      ['organization_id', 'nullable; denormalized for fast queries'],
      ['shipping_address_snapshot', 'copied at order time'],
      ['billing_address_snapshot', 'copied at order time'],
      ['subtotal', 'line-item subtotal'],
      ['tax', 'computed tax'],
      ['total', 'subtotal + tax + fees'],
      ['payment_method', 'card, net terms, store credit'],
      ['placed_at', 'order timestamp']
    ],
    capabilities: [
      'Be placed by Account directly (consumer mode)',
      'Be placed on behalf of a Store (solo or org)',
      'Be visible only to Store members + Org admins (org mode)',
      'Carry an immutable address snapshot'
    ]
  },
  Invitation: {
    color: 'neutral',
    description: 'An emailed offer to join an Organization or a specific Store. Becomes a membership when accepted.',
    short: 'Emailed offer to join an Org or Store.',
    fields: [
      ['id', 'unique identifier'],
      ['organization_id', 'FK to Org doing the inviting'],
      ['store_id', 'nullable; for store-scoped invites'],
      ['email', 'recipient email'],
      ['role', 'role to assign on accept'],
      ['scope', "'org' or 'store'"],
      ['token', 'unique URL token'],
      ['invited_by_account_id', 'who sent it'],
      ['expires_at', 'invite expiration'],
      ['accepted_at', 'null until accepted'],
      ['declined_at', 'null until declined']
    ],
    capabilities: [
      'Be sent by Org Owner or Admin',
      'Be accepted by an existing Account or trigger Account creation',
      'Create either an organization_membership or store_membership',
      'Expire if not acted on',
      'Be revoked by the inviter before acceptance'
    ]
  }
};

const TEMPLATE_ORDER = ['Account', 'Organization', 'District', 'Store', 'BusinessInfo', 'CreditLine', 'CreditAllocation', 'TaxProfile', 'Address', 'Order', 'Invitation'];

/* ============================================================
   FLOWS — each is a graph of nodes + edges placed on a canvas.
   Positions chosen to read top-to-bottom or left-to-right.
   ============================================================ */
const COL = { left: 80, mid: 360, right: 640, far: 920 };
const ROW = { r1: 80, r2: 240, r3: 400, r4: 560 };

function n(template, x, y, overrides = {}) {
  return Object.assign({ template, x, y }, overrides);
}

const FLOWS = [
  {
    name: 'Steady state',
    description: 'The full account hierarchy at rest. All entities present and connected.',
    nodes: [
      n('Account', 80, 280),
      n('Organization', 600, 80),
      n('District', 600, 280),
      n('Store', 600, 480),
      n('BusinessInfo', 80, 80),
      n('CreditLine', 340, 80),
      n('CreditAllocation', 880, 480),
      n('TaxProfile', 880, 280),
      n('Address', 340, 280),
      n('Order', 880, 80),
      n('Invitation', 340, 480)
    ],
    edges: [
      ['Account', 'Organization', 'memberships'],
      ['Account', 'Store', 'owns / staff', 'dashed'],
      ['Organization', 'District', 'optional', 'dashed'],
      ['Organization', 'Store', 'owns'],
      ['District', 'Store', 'groups', 'dashed'],
      ['Account', 'BusinessInfo', 'has (solo)', 'dashed'],
      ['Organization', 'BusinessInfo', 'has (org)'],
      ['Account', 'CreditLine', 'owns (solo)', 'dashed'],
      ['Organization', 'CreditLine', 'owns (org)'],
      ['CreditLine', 'CreditAllocation', 'splits'],
      ['Store', 'CreditAllocation', 'has'],
      ['Organization', 'TaxProfile', 'default'],
      ['Store', 'TaxProfile', 'override', 'dashed'],
      ['Account', 'Address', 'owns (solo)', 'dashed'],
      ['Organization', 'Address', 'owns (org)'],
      ['Store', 'Address', 'owns', 'dashed'],
      ['Account', 'Order', 'places'],
      ['Store', 'Order', 'belongs to'],
      ['Organization', 'Invitation', 'sends']
    ]
  },

  {
    name: 'Consumer signup',
    description: 'A person with no business signs up. Lightest possible footprint: only the Account row is created.',
    nodes: [
      n('Account', 480, 240)
    ],
    edges: []
  },

  {
    name: 'Consumer order',
    description: 'A consumer Account places an order. Order has null store_id and null organization_id.',
    nodes: [
      n('Account', 80, 240),
      n('Address', 480, 80),
      n('Order', 480, 400)
    ],
    edges: [
      ['Account', 'Address', 'creates at checkout'],
      ['Account', 'Order', 'places'],
      ['Address', 'Order', 'snapshotted', 'dashed']
    ]
  },

  {
    name: 'Solo business signup',
    description: 'Someone runs a real shop but does not need multiple logins or stores. Account, BusinessInfo, Address, Store, CreditLine, CreditAllocation, optional TaxProfile.',
    nodes: [
      n('Account', 80, 280),
      n('BusinessInfo', 360, 80),
      n('Address', 360, 280),
      n('Store', 640, 280),
      n('CreditLine', 360, 480),
      n('CreditAllocation', 640, 480),
      n('TaxProfile', 920, 280)
    ],
    edges: [
      ['Account', 'BusinessInfo', 'links'],
      ['Account', 'Address', 'owns'],
      ['Account', 'Store', 'owns'],
      ['Account', 'CreditLine', 'owns'],
      ['CreditLine', 'CreditAllocation', 'splits 100% to'],
      ['Store', 'CreditAllocation', 'has'],
      ['Store', 'TaxProfile', 'optional', 'dashed']
    ]
  },

  {
    name: 'Solo business places order',
    description: 'Solo business owner orders parts. Order has store_id but null organization_id.',
    nodes: [
      n('Account', 80, 280),
      n('BusinessInfo', 80, 80),
      n('Store', 360, 280),
      n('Address', 360, 80),
      n('TaxProfile', 360, 480),
      n('CreditAllocation', 640, 480),
      n('Order', 640, 240)
    ],
    edges: [
      ['Account', 'BusinessInfo', 'discount tier'],
      ['Account', 'Store', 'owns'],
      ['Account', 'Address', 'reads at checkout', 'dashed'],
      ['Store', 'TaxProfile', 'lookup', 'dashed'],
      ['CreditAllocation', 'Store', 'draws from', 'dashed'],
      ['Account', 'Order', 'places'],
      ['Store', 'Order', 'belongs to'],
      ['Address', 'Order', 'snapshotted', 'dashed']
    ]
  },

  {
    name: 'Solo upgrades to Org',
    description: 'A solo business grows. Everything attached to the Account migrates up to a new Organization in one atomic transaction. Order history is preserved.',
    nodes: [
      n('Account', 80, 80),
      n('Organization', 480, 80),
      n('BusinessInfo', 80, 280),
      n('Address', 280, 280),
      n('CreditLine', 480, 280),
      n('TaxProfile', 680, 280),
      n('Store', 480, 480),
      n('Order', 880, 480)
    ],
    edges: [
      ['Account', 'Organization', 'becomes primary owner'],
      ['BusinessInfo', 'Organization', 'owner_type → org'],
      ['Address', 'Organization', 'owner_type → org'],
      ['CreditLine', 'Organization', 'owner_type → org'],
      ['TaxProfile', 'Organization', 'scope_type → org'],
      ['Store', 'Organization', 'reparent', 'dashed'],
      ['Order', 'Organization', 'backfill org_id', 'dashed']
    ]
  },

  {
    name: 'Multi-store signup',
    description: 'A chain owner signs up explicitly. Org exists from the start. The Account is a member, not an owner of a personal Store.',
    nodes: [
      n('Account', 80, 80),
      n('Organization', 360, 80),
      n('Address', 80, 280),
      n('TaxProfile', 360, 280),
      n('CreditLine', 640, 280),
      n('Store', 360, 480),
      n('CreditAllocation', 640, 480)
    ],
    edges: [
      ['Account', 'Organization', 'primary_owner'],
      ['Organization', 'Address', 'owns'],
      ['Organization', 'TaxProfile', 'default'],
      ['Organization', 'CreditLine', 'owns'],
      ['Organization', 'Store', 'owns'],
      ['CreditLine', 'CreditAllocation', 'slice'],
      ['Store', 'CreditAllocation', 'has']
    ]
  },

  {
    name: 'Add another store',
    description: 'Post-upgrade or post-multi-signup, the Org grows. New Store inherits Org discount and tax defaults.',
    nodes: [
      n('Account', 80, 280),
      n('Organization', 360, 80),
      n('Store', 360, 280),
      n('Address', 360, 480),
      n('TaxProfile', 640, 280),
      n('CreditAllocation', 640, 480)
    ],
    edges: [
      ['Account', 'Organization', 'owner/admin'],
      ['Organization', 'Store', 'owns'],
      ['Store', 'Address', 'owns'],
      ['Store', 'TaxProfile', 'override (different state)', 'dashed'],
      ['Store', 'CreditAllocation', 'has (zero by default)']
    ]
  },

  {
    name: 'Invitation accepted',
    description: 'A staff member is invited. On accept, an organization_membership or store_membership is created.',
    nodes: [
      n('Account', 80, 280),
      n('Invitation', 360, 280),
      n('Organization', 640, 80),
      n('Store', 640, 480)
    ],
    edges: [
      ['Organization', 'Invitation', 'sends'],
      ['Invitation', 'Store', 'targets (if store-scoped)', 'dashed'],
      ['Account', 'Invitation', 'accepts'],
      ['Account', 'Organization', 'org_membership (if scope=org)', 'dashed'],
      ['Account', 'Store', 'store_membership (if scope=store)', 'dashed']
    ]
  },

  {
    name: 'B2B order in org mode',
    description: 'A staff member at a Store places an order. Visible only to Store members and Org admins.',
    nodes: [
      n('Account', 80, 280),
      n('Store', 360, 280),
      n('Organization', 360, 80),
      n('Address', 640, 80),
      n('TaxProfile', 640, 240),
      n('CreditAllocation', 640, 400),
      n('Order', 880, 280)
    ],
    edges: [
      ['Account', 'Store', 'store_membership'],
      ['Organization', 'Store', 'owns'],
      ['Organization', 'Address', 'reads at checkout', 'dashed'],
      ['Store', 'TaxProfile', 'lookup (store first)', 'dashed'],
      ['Store', 'CreditAllocation', 'draws from'],
      ['Account', 'Order', 'places'],
      ['Store', 'Order', 'belongs to'],
      ['Organization', 'Order', 'denormalized']
    ]
  },

  {
    name: 'District manager scope',
    description: 'A District is a pure scoping construct — narrows which Stores a manager can act on.',
    nodes: [
      n('Account', 80, 280),
      n('Organization', 360, 80),
      n('District', 360, 280),
      n('Store', 640, 200),
      n('Order', 880, 280)
    ],
    edges: [
      ['Organization', 'District', 'creates'],
      ['District', 'Account', 'manager_account_id'],
      ['District', 'Store', 'groups'],
      ['Store', 'Order', 'belongs to'],
      ['Account', 'Order', 'sees orders in district', 'dashed']
    ]
  },

  {
    name: 'Primary Owner transfer',
    description: 'Ownership moves to another Org member. Old owner is demoted to "owner". Exactly one Primary Owner always exists.',
    nodes: [
      n('Account', 80, 80, { label: 'Account (old owner)' }),
      n('Account', 80, 400, { label: 'Account (new owner)' }),
      n('Organization', 480, 240),
      n('Invitation', 800, 240, { label: 'Transfer record' })
    ],
    edges: [
      ['Account (old owner)', 'Organization', 'was primary_owner'],
      ['Account (old owner)', 'Transfer record', 'initiates'],
      ['Transfer record', 'Account (new owner)', 'sent to'],
      ['Account (new owner)', 'Organization', 'becomes primary_owner'],
      ['Account (old owner)', 'Organization', 'role → owner', 'dashed']
    ]
  },

  {
    name: 'Closure (never deletion)',
    description: 'Stores and Orgs can be soft-closed (closed_at timestamp) but never hard-deleted. Order history is preserved forever.',
    nodes: [
      n('Account', 80, 280),
      n('Organization', 360, 80),
      n('Store', 360, 280),
      n('CreditAllocation', 640, 280),
      n('CreditLine', 640, 80),
      n('Order', 360, 480)
    ],
    edges: [
      ['Account', 'Organization', 'owner action'],
      ['Account', 'Store', 'sets closed_at', 'dashed'],
      ['Organization', 'Store', 'cascades close'],
      ['Store', 'CreditAllocation', 'returns slice'],
      ['CreditAllocation', 'CreditLine', 'unallocated += slice'],
      ['Store', 'Order', 'preserved forever', 'dashed']
    ]
  }
];

/* ============================================================
   INSERT
   ============================================================ */
const projectId = db.prepare('INSERT INTO projects (name, description, slug) VALUES (?, ?, ?)')
  .run('Account Hierarchy', 'GitHub-style B2B account model: Account is fully functional alone, Organization is opt-in, District is rare, Store always exists.', db.genSlug())
  .lastInsertRowid;

const insertTemplate = db.prepare('INSERT INTO templates (project_id, template_key, name, color, data, position) VALUES (?, ?, ?, ?, ?, ?)');
TEMPLATE_ORDER.forEach((key, idx) => {
  const ent = ENTITIES[key];
  insertTemplate.run(projectId, key, key, ent.color, JSON.stringify({
    description: ent.description,
    short: ent.short,
    fields: ent.fields.map(([n, d]) => ({ name: n, desc: d })),
    capabilities: ent.capabilities
  }), idx);
});

const insertFlow = db.prepare('INSERT INTO flows (project_id, name, description, position, slug) VALUES (?, ?, ?, ?, ?)');
const insertNode = db.prepare(`
  INSERT INTO nodes (id, flow_id, template_key, label, color, data, x, y, width, height)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const insertEdge = db.prepare(`
  INSERT INTO edges (id, flow_id, from_node_id, to_node_id, label, style)
  VALUES (?, ?, ?, ?, ?, ?)
`);

let nodeCounter = 0;
let edgeCounter = 0;
const newNodeId = () => 'n' + (++nodeCounter).toString(36).padStart(4, '0');
const newEdgeId = () => 'e' + (++edgeCounter).toString(36).padStart(4, '0');

FLOWS.forEach((flow, idx) => {
  const flowId = insertFlow.run(projectId, flow.name, flow.description || '', idx, db.genSlug()).lastInsertRowid;

  // Nodes — store by label so edges can reference them by label
  const idByLabel = new Map();
  flow.nodes.forEach(spec => {
    const ent = ENTITIES[spec.template];
    if (!ent) throw new Error('Unknown template: ' + spec.template);
    const id = newNodeId();
    const label = spec.label || spec.template;
    insertNode.run(
      id, flowId,
      spec.template,
      label,
      ent.color,
      JSON.stringify({
        description: ent.description,
        short: ent.short,
        fields: ent.fields.map(([n, d]) => ({ name: n, desc: d })),
        capabilities: ent.capabilities
      }),
      spec.x, spec.y, 220, 120
    );
    idByLabel.set(label, id);
  });

  flow.edges.forEach(([from, to, label, style]) => {
    const fromId = idByLabel.get(from);
    const toId = idByLabel.get(to);
    if (!fromId || !toId) {
      console.warn(`[${flow.name}] edge skipped: ${from} -> ${to} (missing node)`);
      return;
    }
    insertEdge.run(newEdgeId(), flowId, fromId, toId, label || null, style || 'solid');
  });
});

console.log(`Seeded project "Account Hierarchy" with ${TEMPLATE_ORDER.length} templates and ${FLOWS.length} flows.`);
