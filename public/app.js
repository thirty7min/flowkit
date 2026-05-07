/* ============================================================
   FlowKit — frontend
   ============================================================ */

const COLORS = ['account', 'org', 'district', 'store', 'neutral'];
const COLOR_LABELS = { account: 'purple', org: 'teal', district: 'amber', store: 'coral', neutral: 'gray' };

const ICON_PENCIL = '<i class="ti ti-pencil" aria-hidden="true"></i>';
const ICON_TRASH = '<i class="ti ti-trash" aria-hidden="true"></i>';
const ICON_T = '<i class="ti ti-letter-t" aria-hidden="true"></i>';
const ICON_LINE_SOLID = '<i class="ti ti-minus" aria-hidden="true"></i>';
const ICON_LINE_DASHED = '<i class="ti ti-line-dashed" aria-hidden="true"></i>';

const refs = {
  themeToggle: document.getElementById('themeToggle'),
  projectList: document.getElementById('projectList'),
  flowList: document.getElementById('flowList'),
  flowsLabel: document.getElementById('flowsLabel'),
  flowsSidebar: document.getElementById('flowsSidebar'),
  flowsProjectName: document.getElementById('flowsProjectName'),
  entityList: document.getElementById('entityList'),
  addEntityBtn: document.getElementById('addEntityBtn'),
  addProjectBtn: document.getElementById('addProjectBtn'),
  addFlowBtn: document.getElementById('addFlowBtn'),
  addNodeBtn: document.getElementById('addNodeBtn'),
  layoutBtn: document.getElementById('layoutBtn'),
  multiDeleteBtn: document.getElementById('multiDeleteBtn'),
  multiDeleteCount: document.getElementById('multiDeleteCount'),
  stackBtn: document.getElementById('stackBtn'),
  stackCount: document.getElementById('stackCount'),
  unstackBtn: document.getElementById('unstackBtn'),
  sectionBtn: document.getElementById('sectionBtn'),
  sectionCount: document.getElementById('sectionCount'),
  unsectionBtn: document.getElementById('unsectionBtn'),
  canvasSections: document.getElementById('canvasSections'),
  quickActions: document.getElementById('quickActions'),
  aiFlowBtn: document.getElementById('aiFlowBtn'),
  chatPanel: document.getElementById('chatPanel'),
  chatTitle: document.getElementById('chatTitle'),
  chatMessages: document.getElementById('chatMessages'),
  chatInput: document.getElementById('chatInput'),
  chatSend: document.getElementById('chatSend'),
  chatForm: document.getElementById('chatForm'),
  chatClose: document.getElementById('chatClose'),
  chatClear: document.getElementById('chatClear'),
  undoBtn: document.getElementById('undoBtn'),
  redoBtn: document.getElementById('redoBtn'),
  flowName: document.getElementById('flowName'),
  flowDesc: document.getElementById('flowDesc'),
  saveStatus: document.getElementById('saveStatus'),
  canvasShell: document.getElementById('canvasShell'),
  canvasEmpty: document.getElementById('canvasEmpty'),
  canvasViewport: document.getElementById('canvasViewport'),
  canvasContent: document.getElementById('canvasContent'),
  canvasEdges: document.getElementById('canvasEdges'),
  canvasNodes: document.getElementById('canvasNodes'),
  canvasOverlay: document.getElementById('canvasOverlay'),
  canvasTools: document.getElementById('canvasTools'),
  fieldRefsLayer: document.getElementById('fieldRefsLayer'),
  edgeControls: document.getElementById('edgeControls'),
  edgeLabelInput: document.getElementById('edgeLabelInput'),
  edgeFromHandle: document.getElementById('edgeFromHandle'),
  edgeToHandle: document.getElementById('edgeToHandle'),
  inspector: document.getElementById('inspector'),
  inspectorEyebrow: document.getElementById('inspectorEyebrow'),
  inspectorTitle: document.getElementById('inspectorTitle'),
  inspectorBody: document.getElementById('inspectorBody'),
  inspectorClose: document.getElementById('inspectorClose'),
  modalRoot: document.getElementById('modalRoot'),
  modalTitle: document.getElementById('modalTitle'),
  modalBody: document.getElementById('modalBody'),
  modalFoot: document.getElementById('modalFoot'),
  toastStack: document.getElementById('toastStack')
};

const state = {
  projects: [],
  flows: [],
  templates: [],
  activeProject: null,
  activeFlow: null,
  nodes: [],
  edges: [],
  selection: { nodes: new Set(), edge: null },
  spacePressed: false,
  tool: 'hand',
  showFieldRefs: localStorage.getItem('flowkit-field-refs') === '1',
  expandedGroups: new Set(),
  sections: [],
  view: { x: 60, y: 60, scale: 1 },
  saveTimer: null,
  saving: false,
  pendingSave: false,
  history: [],
  historyIndex: -1,
  historyDebounce: null,
  hoverEdgeId: null,
  edgeHideTimer: null,
  editingEdgeId: null,
  desiredProjectSlug: null,
  desiredFlowSlug: null,
  suppressUrlUpdate: false,
  chatOpen: false,
  chatLoading: false,
  chatMessages: []
};

/* ============================================================
   UTILS
   ============================================================ */
const $ = (sel, root = document) => root.querySelector(sel);
const escape = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (prefix = 'n') => prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);

function showToast(message, kind = 'info') {
  const el = document.createElement('div');
  el.className = 'toast' + (kind === 'error' ? ' is-error' : kind === 'success' ? ' is-success' : '');
  el.textContent = message;
  refs.toastStack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 200ms';
    setTimeout(() => el.remove(), 200);
  }, 3200);
}

/* ============================================================
   API
   ============================================================ */
async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(text || res.statusText);
  }
  return res.json();
}

/* ============================================================
   THEME
   ============================================================ */
function initTheme() {
  const saved = localStorage.getItem('flowkit-theme') || 'light';
  applyTheme(saved);
  refs.themeToggle.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });
}
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('flowkit-theme', theme);
}

/* ============================================================
   SIDEBAR
   ============================================================ */
async function loadProjects() {
  state.projects = await api('/api/projects');
  renderProjects();
  // honor URL slug if present, else default to first
  if (!state.activeProject) {
    let target = null;
    if (state.desiredProjectSlug) {
      target = state.projects.find(p => p.slug === state.desiredProjectSlug);
      state.desiredProjectSlug = null;
    }
    if (!target && state.projects.length) target = state.projects[0];
    if (target) selectProject(target.id);
  } else {
    const found = state.projects.find(p => p.id === state.activeProject.id);
    if (!found && state.projects.length) selectProject(state.projects[0].id);
  }
}

function renderProjects() {
  const html = state.projects.map(p => {
    const active = state.activeProject && state.activeProject.id === p.id;
    return `
      <li class="sidebar-item ${active ? 'is-active' : ''}" data-project-id="${p.id}" role="button" tabindex="0">
        <span class="sidebar-item-name">${escape(p.name)}</span>
        <span class="sidebar-item-actions">
          <button class="sidebar-icon-btn" data-action="rename-project" data-project-id="${p.id}" title="Rename" aria-label="Rename">${ICON_PENCIL}</button>
          <button class="sidebar-icon-btn" data-action="delete-project" data-project-id="${p.id}" title="Delete" aria-label="Delete">${ICON_TRASH}</button>
        </span>
      </li>`;
  }).join('') || '<li class="sidebar-empty">No projects yet.</li>';
  refs.projectList.innerHTML = html;
  refs.projectList.querySelectorAll('.sidebar-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-action]')) return;
      selectProject(+el.dataset.projectId);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectProject(+el.dataset.projectId); }
    });
  });
  refs.projectList.querySelectorAll('[data-action="delete-project"]').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); deleteProject(+el.dataset.projectId); });
  });
  refs.projectList.querySelectorAll('[data-action="rename-project"]').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); renameProject(+el.dataset.projectId); });
  });
}

async function selectProject(id) {
  const project = state.projects.find(p => p.id === id);
  if (!project) return;
  state.activeProject = project;
  state.activeFlow = null;
  state.nodes = [];
  state.edges = [];
  clearSelection();
  refs.flowsProjectName.textContent = project.name;
  refs.flowsSidebar.classList.remove('is-empty');
  refs.addFlowBtn.disabled = false;
  renderProjects();
  renderInspectorEmpty();
  hideCanvas();
  await Promise.all([
    loadFlows(),
    loadTemplates()
  ]);
  if (!state.activeFlow) syncUrl();
}

async function loadFlows() {
  if (!state.activeProject) return;
  state.flows = await api(`/api/projects/${state.activeProject.id}/flows`);
  renderFlows();
  if (!state.activeFlow) {
    let target = null;
    if (state.desiredFlowSlug) {
      target = state.flows.find(f => f.slug === state.desiredFlowSlug);
      state.desiredFlowSlug = null;
    }
    if (!target && state.flows.length) target = state.flows[0];
    if (target) selectFlow(target.id);
    else syncUrl();
  }
}

function renderFlows() {
  if (!state.activeProject) {
    refs.flowList.innerHTML = '<li class="sidebar-empty">Pick a project first.</li>';
    return;
  }
  const html = state.flows.map(f => {
    const active = state.activeFlow && state.activeFlow.id === f.id;
    return `
      <li class="sidebar-item flow-item ${active ? 'is-active' : ''}" data-flow-id="${f.id}" role="button" tabindex="0" draggable="true">
        <span class="sidebar-item-name">${escape(f.name)}</span>
        <span class="sidebar-item-actions">
          <button class="sidebar-icon-btn" data-action="rename-flow" data-flow-id="${f.id}" title="Rename" aria-label="Rename">${ICON_PENCIL}</button>
          <button class="sidebar-icon-btn" data-action="delete-flow" data-flow-id="${f.id}" title="Delete" aria-label="Delete">${ICON_TRASH}</button>
        </span>
      </li>`;
  }).join('') || '<li class="sidebar-empty">No flows yet. Click + to add one.</li>';
  refs.flowList.innerHTML = html;
  refs.flowList.querySelectorAll('.flow-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-action]')) return;
      selectFlow(+el.dataset.flowId);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectFlow(+el.dataset.flowId); }
    });
    el.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('application/x-flowkit-flow', el.dataset.flowId);
      e.dataTransfer.effectAllowed = 'move';
      el.classList.add('is-dragging');
    });
    el.addEventListener('dragend', () => {
      el.classList.remove('is-dragging');
      refs.flowList.querySelectorAll('.flow-item').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    });
  });
  refs.flowList.querySelectorAll('[data-action="delete-flow"]').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); deleteFlow(+el.dataset.flowId); });
  });
  refs.flowList.querySelectorAll('[data-action="rename-flow"]').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); renameFlow(+el.dataset.flowId); });
  });
}

/* attach drag-over / drop on the flow list once */
function initFlowReorder() {
  refs.flowList.addEventListener('dragover', (e) => {
    if (!Array.from(e.dataTransfer.types).includes('application/x-flowkit-flow')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const target = e.target.closest('.flow-item');
    refs.flowList.querySelectorAll('.flow-item').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    if (target) {
      const rect = target.getBoundingClientRect();
      const before = (e.clientY - rect.top) < rect.height / 2;
      target.classList.add(before ? 'drop-before' : 'drop-after');
    }
  });
  refs.flowList.addEventListener('drop', async (e) => {
    if (!Array.from(e.dataTransfer.types).includes('application/x-flowkit-flow')) return;
    e.preventDefault();
    refs.flowList.querySelectorAll('.flow-item').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    const flowId = +e.dataTransfer.getData('application/x-flowkit-flow');
    if (!flowId) return;
    const target = e.target.closest('.flow-item');
    if (!target || !state.activeProject) return;
    const targetId = +target.dataset.flowId;
    if (targetId === flowId) return;
    const rect = target.getBoundingClientRect();
    const before = (e.clientY - rect.top) < rect.height / 2;

    const fromIdx = state.flows.findIndex(f => f.id === flowId);
    if (fromIdx < 0) return;
    const [moved] = state.flows.splice(fromIdx, 1);
    let toIdx = state.flows.findIndex(f => f.id === targetId);
    if (toIdx < 0) { state.flows.splice(fromIdx, 0, moved); return; }
    if (!before) toIdx++;
    state.flows.splice(toIdx, 0, moved);
    renderFlows();
    try {
      await api(`/api/projects/${state.activeProject.id}/flows/order`, {
        method: 'PUT',
        body: { flowIds: state.flows.map(f => f.id) }
      });
    } catch (err) {
      showToast('Reorder save failed: ' + err.message, 'error');
    }
  });
  refs.flowList.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget || !refs.flowList.contains(e.relatedTarget)) {
      refs.flowList.querySelectorAll('.flow-item').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    }
  });
}

function initEntityReorder() {
  refs.entityList.addEventListener('dragover', (e) => {
    if (!Array.from(e.dataTransfer.types).includes('application/x-flowkit-entity')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const target = e.target.closest('.entity-item');
    refs.entityList.querySelectorAll('.entity-item').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    if (target) {
      const rect = target.getBoundingClientRect();
      const before = (e.clientY - rect.top) < rect.height / 2;
      target.classList.add(before ? 'drop-before' : 'drop-after');
    }
  });
  refs.entityList.addEventListener('drop', async (e) => {
    if (!Array.from(e.dataTransfer.types).includes('application/x-flowkit-entity')) return;
    e.preventDefault();
    refs.entityList.querySelectorAll('.entity-item').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    const id = +e.dataTransfer.getData('application/x-flowkit-entity');
    if (!id) return;
    const target = e.target.closest('.entity-item');
    if (!target || !state.activeProject) return;
    const targetId = +target.dataset.entityId;
    if (targetId === id) return;
    const rect = target.getBoundingClientRect();
    const before = (e.clientY - rect.top) < rect.height / 2;

    const fromIdx = state.templates.findIndex(t => t.id === id);
    if (fromIdx < 0) return;
    const [moved] = state.templates.splice(fromIdx, 1);
    let toIdx = state.templates.findIndex(t => t.id === targetId);
    if (toIdx < 0) { state.templates.splice(fromIdx, 0, moved); return; }
    if (!before) toIdx++;
    state.templates.splice(toIdx, 0, moved);
    renderEntities();
    try {
      await api(`/api/projects/${state.activeProject.id}/templates/order`, {
        method: 'PUT',
        body: { templateIds: state.templates.map(t => t.id) }
      });
    } catch (err) {
      showToast('Reorder save failed: ' + err.message, 'error');
    }
  });
  refs.entityList.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget || !refs.entityList.contains(e.relatedTarget)) {
      refs.entityList.querySelectorAll('.entity-item').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    }
  });
}

async function loadTemplates() {
  if (!state.activeProject) return;
  state.templates = await api(`/api/projects/${state.activeProject.id}/templates`);
  renderEntities();
}

/* ============================================================
   ENTITIES (templates)
   ============================================================ */
function renderEntities() {
  if (!state.activeProject) {
    refs.entityList.innerHTML = '<li class="sidebar-empty">Pick a project first.</li>';
    refs.addEntityBtn.disabled = true;
    return;
  }
  refs.addEntityBtn.disabled = false;
  const html = state.templates.map(t => `
    <li class="sidebar-item entity-item" data-entity-id="${t.id}" draggable="true" tabindex="0" title="Drag onto the canvas">
      <span class="entity-pill" data-color="${t.color || 'neutral'}" style="margin-right:6px">${escape(t.name)}</span>
      <span class="sidebar-item-actions">
        <button class="sidebar-icon-btn" data-action="edit-entity" data-entity-id="${t.id}" title="Edit" aria-label="Edit">${ICON_PENCIL}</button>
        <button class="sidebar-icon-btn" data-action="delete-entity" data-entity-id="${t.id}" title="Delete" aria-label="Delete">${ICON_TRASH}</button>
      </span>
    </li>`).join('') || '<li class="sidebar-empty">No entities yet. Click + to define one.</li>';
  refs.entityList.innerHTML = html;
  refs.entityList.querySelectorAll('.entity-item').forEach(el => {
    el.addEventListener('dragstart', (e) => {
      const id = el.dataset.entityId;
      e.dataTransfer.setData('application/x-flowkit-entity', id);
      e.dataTransfer.setData('text/plain', id);
      e.dataTransfer.effectAllowed = 'copyMove';
      el.classList.add('is-dragging');
    });
    el.addEventListener('dragend', () => {
      el.classList.remove('is-dragging');
      refs.entityList.querySelectorAll('.entity-item').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const tmpl = state.templates.find(t => t.id === +el.dataset.entityId);
        if (tmpl) openEntityEditor(tmpl);
      }
    });
  });
  refs.entityList.querySelectorAll('[data-action="edit-entity"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const tmpl = state.templates.find(t => t.id === +el.dataset.entityId);
      if (tmpl) openEntityEditor(tmpl);
    });
  });
  refs.entityList.querySelectorAll('[data-action="delete-entity"]').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); deleteEntity(+el.dataset.entityId); });
  });
}

refs.addEntityBtn.addEventListener('click', () => {
  if (!state.activeProject) return;
  openEntityEditor(null);
});

refs.aiFlowBtn.addEventListener('click', async () => {
  if (!state.activeProject) { showToast('Pick a project first', 'error'); return; }
  // If no flow selected, create a new one and switch to it before opening chat
  if (!state.activeFlow) {
    try {
      const flow = await api(`/api/projects/${state.activeProject.id}/flows`, {
        method: 'POST', body: { name: 'New flow' }
      });
      state.flows.push(flow);
      renderFlows();
      await selectFlow(flow.id);
    } catch (err) { showToast(err.message, 'error'); return; }
  }
  openChat();
});

/* ============================================================
   CHAT PANEL
   Per-flow AI conversation. History persisted in chat_messages.
   ============================================================ */
function openChat() {
  if (!state.activeFlow) return;
  state.chatOpen = true;
  refs.chatPanel.classList.add('is-open');
  refs.chatTitle.textContent = state.activeFlow.name;
  loadChatMessages();
  setTimeout(() => refs.chatInput.focus(), 260);
}

function closeChat() {
  state.chatOpen = false;
  refs.chatPanel.classList.remove('is-open');
}

refs.chatClose.addEventListener('click', closeChat);

async function loadChatMessages() {
  if (!state.activeFlow) return;
  try {
    const msgs = await api(`/api/flows/${state.activeFlow.id}/messages`);
    state.chatMessages = msgs;
    renderChat();
  } catch (err) {
    showToast('Failed to load chat: ' + err.message, 'error');
  }
}

function renderChat() {
  if (!state.chatMessages.length) {
    refs.chatMessages.innerHTML = `
      <div class="chat-empty">
        <span class="ai-spark"></span>
        Describe what you want to build or change in this flow.<br>
        <span style="font-size:11px;opacity:0.7">Existing entities and the current graph are sent for context.</span>
      </div>`;
  } else {
    refs.chatMessages.innerHTML = state.chatMessages.map(m => {
      const updated = m.meta === 'updated' ? ' has-update' : '';
      const loading = m.meta === 'loading' ? ' is-loading' : '';
      return `<div class="chat-message role-${m.role}${updated}${loading}">${escape(m.content)}</div>`;
    }).join('');
  }
  // scroll to bottom
  refs.chatMessages.scrollTop = refs.chatMessages.scrollHeight;
}

refs.chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sendChat();
});
refs.chatInput.addEventListener('input', () => {
  refs.chatSend.disabled = !refs.chatInput.value.trim() || state.chatLoading;
  // auto-grow
  refs.chatInput.style.height = 'auto';
  refs.chatInput.style.height = Math.min(refs.chatInput.scrollHeight, 150) + 'px';
});
refs.chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChat();
  }
});

async function sendChat() {
  const content = refs.chatInput.value.trim();
  if (!content || !state.activeFlow || state.chatLoading) return;
  const flowId = state.activeFlow.id;

  state.chatLoading = true;
  refs.chatSend.disabled = true;
  refs.chatInput.value = '';
  refs.chatInput.style.height = 'auto';

  // optimistic append
  state.chatMessages.push({ role: 'user', content });
  state.chatMessages.push({ role: 'assistant', content: 'Thinking…', meta: 'loading' });
  renderChat();

  try {
    const res = await api(`/api/flows/${flowId}/chat`, {
      method: 'POST', body: { content }
    });
    // ignore stale response if flow changed underneath us
    if (!state.activeFlow || state.activeFlow.id !== flowId) {
      state.chatLoading = false;
      return;
    }
    state.chatMessages.pop(); // drop loading placeholder
    state.chatMessages.push(res.assistant);
    renderChat();
    if (res.graphUpdated && res.graph) {
      state.nodes = res.graph.nodes.map(parseNode);
      state.edges = res.graph.edges;
      // graph is a freshly persisted snapshot; clear local pending save
      if (state.saveTimer) { clearTimeout(state.saveTimer); state.saveTimer = null; }
      renderCanvas();
      resetHistory();
      // refresh templates in case AI created new entities
      await loadTemplates();
    }
  } catch (err) {
    state.chatMessages.pop();
    state.chatMessages.push({ role: 'assistant', content: 'Error: ' + err.message, meta: 'error' });
    renderChat();
  } finally {
    state.chatLoading = false;
    refs.chatSend.disabled = !refs.chatInput.value.trim();
    refs.chatInput.focus();
  }
}

refs.chatClear.addEventListener('click', async () => {
  if (!state.activeFlow) return;
  openConfirmModal('Clear conversation?', 'This deletes the chat history for this flow. The flow itself stays as-is.', async () => {
    await api(`/api/flows/${state.activeFlow.id}/messages`, { method: 'DELETE' });
    state.chatMessages = [];
    renderChat();
  });
});

async function deleteEntity(id) {
  const t = state.templates.find(x => x.id === id);
  if (!t) return;
  openConfirmModal(`Delete entity "${t.name}"?`, 'Existing nodes that were created from this entity keep their data. New nodes can no longer be added from it.', async () => {
    await api(`/api/templates/${id}`, { method: 'DELETE' });
    state.templates = state.templates.filter(x => x.id !== id);
    renderEntities();
    showToast('Entity deleted', 'success');
  });
}

/* tab switching */
function setSidebarTab(tab) {
  refs.flowsSidebar.querySelectorAll('.sidebar-tab').forEach(b => {
    const active = b.dataset.tab === tab;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  refs.flowsSidebar.querySelectorAll('.sidebar-tab-panel').forEach(p => {
    p.hidden = p.dataset.panel !== tab;
  });
}

document.addEventListener('click', (e) => {
  const tab = e.target.closest('.sidebar-tab');
  if (tab && refs.flowsSidebar.contains(tab)) {
    setSidebarTab(tab.dataset.tab);
  }
});

async function selectFlow(id) {
  // Flush any pending save before switching
  if (state.saveTimer) {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    if (state.activeFlow) await persistGraph();
  }
  state.activeFlow = state.flows.find(f => f.id === id);
  if (!state.activeFlow) return;
  clearSelection();
  renderFlows();
  refs.flowName.textContent = state.activeFlow.name;
  refs.flowDesc.textContent = state.activeFlow.description || '';
  showCanvas();
  setSaveStatus('idle');
  refs.addNodeBtn.disabled = false;
  refs.layoutBtn.disabled = false;

  const data = await api(`/api/flows/${id}/graph`);
  state.nodes = data.nodes.map(parseNode);
  state.edges = data.edges;
  state.sections = (data.sections || []).map(s => ({ ...s, auto_size: s.auto_size !== 0 }));
  state.chatMessages = [];
  renderInspectorEmpty();
  renderCanvas();
  fitView();
  resetHistory();
  syncUrl();
  if (state.chatOpen) {
    refs.chatTitle.textContent = state.activeFlow.name;
    loadChatMessages();
  }
}

function parseNode(n) {
  return {
    ...n,
    data: typeof n.data === 'string' ? JSON.parse(n.data) : n.data
  };
}

/* ============================================================
   PROJECT / FLOW CRUD
   ============================================================ */
refs.addProjectBtn.addEventListener('click', () => {
  openTextModal('New project', 'Project name', '', async (name) => {
    const project = await api('/api/projects', { method: 'POST', body: { name } });
    state.projects.push(project);
    selectProject(project.id);
    showToast('Project created', 'success');
  });
});

refs.addFlowBtn.addEventListener('click', () => {
  if (!state.activeProject) return;
  openTextModal('New flow', 'Flow name', '', async (name) => {
    const flow = await api(`/api/projects/${state.activeProject.id}/flows`, { method: 'POST', body: { name } });
    state.flows.push(flow);
    renderFlows();
    selectFlow(flow.id);
    showToast('Flow created', 'success');
  });
});

async function deleteProject(id) {
  const project = state.projects.find(p => p.id === id);
  if (!project) return;
  openConfirmModal(`Delete project "${project.name}"?`, 'All flows, nodes, and edges in this project will be deleted. This cannot be undone.', async () => {
    await api(`/api/projects/${id}`, { method: 'DELETE' });
    state.projects = state.projects.filter(p => p.id !== id);
    if (state.activeProject && state.activeProject.id === id) {
      state.activeProject = null;
      state.activeFlow = null;
      state.flows = [];
      state.nodes = [];
      state.edges = [];
      refs.flowsProjectName.textContent = 'No project selected';
      refs.flowsSidebar.classList.add('is-empty');
      refs.addFlowBtn.disabled = true;
      hideCanvas();
    }
    if (state.projects.length) selectProject(state.projects[0].id);
    else { renderProjects(); renderFlows(); }
    showToast('Project deleted', 'success');
  });
}

async function deleteFlow(id) {
  const flow = state.flows.find(f => f.id === id);
  if (!flow) return;
  openConfirmModal(`Delete flow "${flow.name}"?`, 'All nodes and edges in this flow will be deleted. This cannot be undone.', async () => {
    await api(`/api/flows/${id}`, { method: 'DELETE' });
    state.flows = state.flows.filter(f => f.id !== id);
    if (state.activeFlow && state.activeFlow.id === id) {
      state.activeFlow = null;
      state.nodes = [];
      state.edges = [];
      hideCanvas();
    }
    renderFlows();
    if (state.flows.length && !state.activeFlow) selectFlow(state.flows[0].id);
    showToast('Flow deleted', 'success');
  });
}

async function renameProject(id) {
  const project = state.projects.find(p => p.id === id);
  if (!project) return;
  openTextModal('Rename project', 'New name', project.name, async (name) => {
    const updated = await api(`/api/projects/${id}`, { method: 'PUT', body: { name } });
    Object.assign(project, updated);
    renderProjects();
    if (state.activeProject && state.activeProject.id === id) {
      refs.flowsProjectName.textContent = project.name;
    }
  });
}

async function renameFlow(id) {
  const flow = state.flows.find(f => f.id === id);
  if (!flow) return;
  openTextModal('Rename flow', 'New name', flow.name, async (name) => {
    const updated = await api(`/api/flows/${id}`, { method: 'PUT', body: { name } });
    Object.assign(flow, updated);
    renderFlows();
    if (state.activeFlow && state.activeFlow.id === id) {
      refs.flowName.textContent = flow.name;
    }
  });
}

/* ============================================================
   CANVAS
   ============================================================ */
function showCanvas() {
  refs.canvasEmpty.hidden = true;
  refs.canvasViewport.hidden = false;
  refs.canvasTools.hidden = false;
  refs.canvasViewport.classList.toggle('is-pan-ready', state.tool === 'hand');
}
function hideCanvas() {
  refs.canvasEmpty.hidden = false;
  refs.canvasViewport.hidden = true;
  refs.canvasTools.hidden = true;
  refs.flowName.textContent = 'Pick a flow';
  refs.flowDesc.textContent = '';
  refs.saveStatus.textContent = '';
  refs.addNodeBtn.disabled = true;
  refs.layoutBtn.disabled = true;
  refs.undoBtn.disabled = true;
  refs.redoBtn.disabled = true;
  refs.multiDeleteBtn.hidden = true;
  refs.stackBtn.hidden = true;
  refs.unstackBtn.hidden = true;
  refs.sectionBtn.hidden = true;
  refs.unsectionBtn.hidden = true;
}

function applyView() {
  refs.canvasContent.style.transform = `translate(${state.view.x}px, ${state.view.y}px) scale(${state.view.scale})`;
  if (state.hoverEdgeId && !state.editingEdgeId) {
    const edge = state.edges.find(e => e.id === state.hoverEdgeId);
    if (edge) repositionEdgeControls(edge);
  }
  if (state.editingEdgeId) {
    const edge = state.edges.find(e => e.id === state.editingEdgeId);
    if (edge) repositionEdgeLabelInput(edge);
  }
  renderQuickActions();
}

function clientToCanvas(clientX, clientY) {
  const rect = refs.canvasViewport.getBoundingClientRect();
  return {
    x: (clientX - rect.left - state.view.x) / state.view.scale,
    y: (clientY - rect.top - state.view.y) / state.view.scale
  };
}

function renderCanvas() {
  applyView();
  renderNodes();
  renderEdges();
}

function leadOfGroup(gid) {
  const members = state.nodes.filter(n => n.group_id === gid);
  if (!members.length) return null;
  return members.slice().sort((a, b) =>
    a.x - b.x || a.y - b.y || String(a.id).localeCompare(String(b.id))
  )[0];
}

function renderNodes() {
  // determine collapsed-group leads & member counts
  const groupCount = new Map();
  state.nodes.forEach(n => {
    if (!n.group_id) return;
    groupCount.set(n.group_id, (groupCount.get(n.group_id) || 0) + 1);
  });
  const leads = new Set();
  groupCount.forEach((_, gid) => {
    if (state.expandedGroups.has(gid)) return;
    const lead = leadOfGroup(gid);
    if (lead) leads.add(lead.id);
  });

  const visible = state.nodes.filter(n => {
    if (n.parent_id) return false; // racked — rendered inside parent card
    if (!n.group_id) return true;
    if (state.expandedGroups.has(n.group_id)) return true;
    return leads.has(n.id);
  });

  refs.canvasNodes.innerHTML = visible.map(n => {
    const isLead = leads.has(n.id) && n.group_id;
    const ctx = isLead ? { stackCount: groupCount.get(n.group_id), groupId: n.group_id } : null;
    return nodeHtml(n, ctx);
  }).join('');
  refs.canvasNodes.querySelectorAll('.flow-node').forEach(el => attachNodeHandlers(el));
  renderSections();
}

function computeSectionAutoBox(members) {
  const PAD = 22;
  const minX = Math.min(...members.map(m => m.x)) - PAD;
  const minY = Math.min(...members.map(m => m.y)) - PAD;
  const maxX = Math.max(...members.map(m => m.x + (m.width || 220))) + PAD;
  const maxY = Math.max(...members.map(m => m.y + (m.height || 120))) + PAD;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function renderSections() {
  if (!refs.canvasSections) return;
  const sections = new Map();
  state.nodes.forEach(n => {
    if (!n.section_id) return;
    if (isNodeHiddenByCollapse(n)) return;
    if (!sections.has(n.section_id)) sections.set(n.section_id, []);
    sections.get(n.section_id).push(n);
  });

  let html = '';
  sections.forEach((members, sid) => {
    if (!members.length) return;
    let sec = state.sections.find(s => s.id === sid);
    if (!sec) {
      // a section is referenced by nodes but missing in state.sections — synthesize one
      sec = { id: sid, name: '', auto_size: true, x: null, y: null, width: null, height: null };
      state.sections.push(sec);
    }
    let box;
    if (!sec.auto_size && sec.width != null && sec.height != null) {
      box = { x: sec.x, y: sec.y, width: sec.width, height: sec.height };
    } else {
      box = computeSectionAutoBox(members);
    }
    const auto = sec.auto_size ? 'is-active' : '';
    const autoIcon = sec.auto_size ? 'arrows-maximize' : 'frame';
    const name = (sec.name || '').replace(/[<>]/g, '');
    html += `<div class="canvas-section" data-section-id="${sid}" style="left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px">
      <div class="section-label" data-section-id="${sid}" contenteditable="true" spellcheck="false">${escape(name)}</div>
      <button class="section-auto-toggle ${auto}" data-section-id="${sid}" type="button" title="Auto-size: ${sec.auto_size ? 'on' : 'off'}"><i class="ti ti-${autoIcon}" aria-hidden="true"></i></button>
      <div class="section-resize" data-section-id="${sid}" title="Drag to resize"></div>
    </div>`;
  });
  refs.canvasSections.innerHTML = html;
  attachSectionHandlers();
}

function attachSectionHandlers() {
  refs.canvasSections.querySelectorAll('.section-label').forEach(label => {
    label.addEventListener('mousedown', (e) => e.stopPropagation());
    label.addEventListener('blur', () => {
      const sid = label.dataset.sectionId;
      const sec = state.sections.find(s => s.id === sid);
      if (!sec) return;
      const text = label.textContent.trim();
      if (sec.name !== text) {
        sec.name = text;
        pushHistory();
        markDirty();
      }
    });
    label.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); label.blur(); }
      if (e.key === 'Escape') { e.preventDefault(); label.blur(); }
    });
  });
  refs.canvasSections.querySelectorAll('.section-auto-toggle').forEach(btn => {
    btn.addEventListener('mousedown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const sid = btn.dataset.sectionId;
      const sec = state.sections.find(s => s.id === sid);
      if (!sec) return;
      sec.auto_size = !sec.auto_size;
      if (sec.auto_size) { sec.x = sec.y = sec.width = sec.height = null; }
      renderSections();
      pushHistory();
      markDirty();
    });
  });
  refs.canvasSections.querySelectorAll('.section-resize').forEach(handle => {
    handle.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      e.stopImmediatePropagation();
      e.preventDefault();
      const sid = handle.dataset.sectionId;
      startSectionResize(sid, e);
    });
    handle.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); });
  });
}

function startSectionResize(sid, e) {
  const sec = state.sections.find(s => s.id === sid);
  if (!sec) return;
  // If currently auto-sized, snapshot current bbox first as the starting size
  if (sec.auto_size) {
    const members = state.nodes.filter(n => n.section_id === sid && !isNodeHiddenByCollapse(n));
    if (!members.length) return;
    const box = computeSectionAutoBox(members);
    sec.x = box.x; sec.y = box.y;
    sec.width = box.width; sec.height = box.height;
    sec.auto_size = false;
  }
  const startX = e.clientX, startY = e.clientY;
  const startW = sec.width, startH = sec.height;
  function move(ev) {
    const dx = (ev.clientX - startX) / state.view.scale;
    const dy = (ev.clientY - startY) / state.view.scale;
    sec.width = Math.max(140, startW + dx);
    sec.height = Math.max(100, startH + dy);
    renderSections();
  }
  function up() {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    pushHistory();
    markDirty();
  }
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

function rackHtml(parent) {
  const children = state.nodes.filter(c => c.parent_id === parent.id);
  if (!children.length) return '';
  return `<div class="rack">
    ${children.map(c => `
      <div class="rack-item" data-color="${c.color || 'neutral'}" data-rack-id="${c.id}">
        <span class="label">${escape(c.label)}</span>
        ${c.template_key ? `<span class="template">${escape(c.template_key.toLowerCase())}</span>` : ''}
      </div>
    `).join('')}
  </div>`;
}

function nodeHtml(n, ctx) {
  const data = n.data || {};
  const subtitle = data.short || data.description || '';
  const fieldCount = (data.fields || []).length;
  const capCount = (data.capabilities || []).length;
  const sel = isNodeSelected(n.id) ? ' is-selected' : '';
  const stackCls = ctx ? ' has-stack' : '';
  let stackHead = '';
  if (ctx) {
    const STACK_LIST_CAP = 6;
    const members = state.nodes.filter(x => x.group_id === ctx.groupId);
    members.sort((a, b) => a.y - b.y || a.x - b.x);
    const visible = members.slice(0, STACK_LIST_CAP);
    const overflow = members.length - visible.length;
    const itemsHtml = visible.map(m => `
      <div class="stack-list-item" data-color="${m.color || 'neutral'}" data-stack-member-id="${m.id}" data-group-id="${ctx.groupId}">
        <span class="label">${escape(m.label)}</span>
        ${m.template_key ? `<span class="template">${escape(m.template_key.toLowerCase())}</span>` : ''}
      </div>
    `).join('');
    stackHead = `
      <span class="stack-shadow layer-3" aria-hidden="true"></span>
      <span class="stack-shadow layer-2" aria-hidden="true"></span>
      <span class="stack-badge">${ctx.stackCount}</span>
      <span class="stack-toggle" data-action="expand-stack" data-group-id="${ctx.groupId}" role="button" tabindex="-1" title="Expand stack" aria-label="Expand stack"><i class="ti ti-stack-2" aria-hidden="true"></i></span>
      <div class="stack-list" data-group-id="${ctx.groupId}">
        ${itemsHtml}
        ${overflow > 0 ? `<div class="stack-list-more">+${overflow} more</div>` : ''}
      </div>
    `;
  }
  return `
    <button class="flow-node${sel}${stackCls}" data-node-id="${n.id}" data-color="${n.color || 'neutral'}"${n.group_id ? ` data-group-id="${n.group_id}"` : ''}
            style="left:${n.x}px; top:${n.y}px; width:${n.width}px; min-height:${n.height}px;">
      ${stackHead}
      <div class="flow-node-label">
        <span>${escape(n.label)}</span>
        ${n.template_key ? `<span class="flow-node-template">${escape(n.template_key.toLowerCase())}</span>` : ''}
      </div>
      ${subtitle ? `<div class="flow-node-desc">${escape(subtitle)}</div>` : ''}
      <div class="flow-node-meta">
        <span class="flow-node-stat">${fieldCount} fields</span>
        <span class="flow-node-stat">${capCount} capabilities</span>
      </div>
      ${rackHtml(n)}
      <span class="flow-node-port port-top" data-port="top" aria-label="Drag to connect"></span>
      <span class="flow-node-port port-right" data-port="right" aria-label="Drag to connect"></span>
      <span class="flow-node-port port-bottom" data-port="bottom" aria-label="Drag to connect"></span>
      <span class="flow-node-port port-left" data-port="left" aria-label="Drag to connect"></span>
      <span class="flow-node-delete" data-action="delete-node" role="button" tabindex="-1" title="Delete" aria-label="Delete">${ICON_TRASH}</span>
    </button>
  `;
}

function attachNodeHandlers(el) {
  el.addEventListener('mousedown', onNodeMouseDown);
  el.addEventListener('mouseenter', () => setFieldRefHover(el.dataset.nodeId));
  el.addEventListener('mouseleave', () => setFieldRefHover(null));
  const expandBtn = el.querySelector('[data-action="expand-stack"]');
  if (expandBtn) expandBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    toggleStackExpansion(expandBtn.dataset.groupId);
  });
  el.querySelectorAll('.rack-item').forEach(item => {
    item.addEventListener('mousedown', (ev) => { ev.stopPropagation(); });
    item.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      const id = item.dataset.rackId;
      if (id) {
        setNodeSelection([id]);
        applySelectionClasses();
        refreshInspector();
      }
    });
  });
  el.querySelectorAll('.stack-list-item').forEach(item => {
    item.addEventListener('mousedown', (ev) => { ev.stopPropagation(); });
    item.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      const gid = item.dataset.groupId;
      const memberId = item.dataset.stackMemberId;
      if (gid) state.expandedGroups.add(gid);
      if (memberId) setNodeSelection([memberId]);
      renderCanvas();
      refreshInspector();
    });
  });
  const del = el.querySelector('[data-action="delete-node"]');
  if (del) del.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    const id = el.dataset.nodeId;
    state.nodes = state.nodes.filter(n => n.id !== id);
    state.edges = state.edges.filter(ed => ed.from_node_id !== id && ed.to_node_id !== id);
    if (isNodeSelected(id)) {
      state.selection.nodes.delete(id);
      refreshInspector();
    }
    renderCanvas();
    pushHistory();
    markDirty();
  });
}

function onNodeMouseDown(e) {
  if (e.button !== 0) return;
  if (e.target.closest('[data-action="delete-node"]') || e.target.closest('[data-action="expand-stack"]')) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  const port = e.target.closest('[data-port]');
  const nodeEl = e.currentTarget;
  const node = state.nodes.find(n => n.id === nodeEl.dataset.nodeId);
  if (!node) return;
  if (port) {
    e.preventDefault();
    e.stopPropagation();
    startConnect(node, e.clientX, e.clientY, port.dataset.port);
    return;
  }
  e.preventDefault();

  // Shift+click toggles this node in/out of the multi-selection (no drag).
  if (e.shiftKey) {
    toggleNodeSelection(node.id);
    applySelectionClasses();
    refreshInspector();
    return;
  }

  // Alt+drag = duplicate. Clone the active selection (or this node if not in
  // it), expanded to include any group members, then start dragging.
  if (e.altKey) {
    let sourceIds = isNodeSelected(node.id) && state.selection.nodes.size > 0
      ? [...state.selection.nodes]
      : [node.id];
    sourceIds = expandIdsByGroup(sourceIds);
    const { cloneNodes, cloneEdges, idMap } = cloneNodesAndEdges(sourceIds, 0, 0);
    state.nodes.push(...cloneNodes);
    state.edges.push(...cloneEdges);
    setNodeSelection(cloneNodes.map(n => n.id));
    renderCanvas();
    refreshInspector();
    pushHistory();
    markDirty();
    const newId = idMap.get(node.id);
    const newNode = state.nodes.find(n => n.id === newId);
    const newEl = refs.canvasNodes.querySelector(`.flow-node[data-node-id="${newId}"]`);
    if (newNode && newEl) startNodeDrag(newNode, newEl, e.clientX, e.clientY);
    return;
  }

  // If clicked node isn't already in the selection, select just it before dragging.
  // If it is already selected (along with others), keep the multi-selection so
  // dragging this node moves the whole group.
  if (!isNodeSelected(node.id)) {
    setNodeSelection([node.id]);
    applySelectionClasses();
    refreshInspector();
  }

  startNodeDrag(node, nodeEl, e.clientX, e.clientY);
}

function startNodeDrag(node, el, startClientX, startClientY) {
  // Determine which nodes drag together (all currently selected).
  const dragIds = new Set(state.selection.nodes);
  if (!dragIds.has(node.id)) dragIds.add(node.id);
  const dragNodes = state.nodes.filter(n => dragIds.has(n.id));
  const startPositions = new Map();
  dragNodes.forEach(n => startPositions.set(n.id, { x: n.x, y: n.y }));

  el.classList.add('is-dragging');
  let moved = false;
  let rackTargetEl = null;

  // Snap candidates only from non-dragging nodes (also exclude children which aren't rendered)
  const SNAP_PX = 6;
  const others = state.nodes.filter(n => !dragIds.has(n.id) && !n.parent_id && !isNodeHiddenByCollapse(n));
  const xCandidates = [];
  const yCandidates = [];
  others.forEach(o => {
    xCandidates.push({ value: o.x, other: o });
    xCandidates.push({ value: o.x + o.width / 2, other: o });
    xCandidates.push({ value: o.x + o.width, other: o });
    yCandidates.push({ value: o.y, other: o });
    yCandidates.push({ value: o.y + o.height / 2, other: o });
    yCandidates.push({ value: o.y + o.height, other: o });
  });

  function findClosest(myValues, candidates, threshold) {
    let best = null;
    for (const my of myValues) {
      for (const c of candidates) {
        const diff = c.value - my;
        const abs = Math.abs(diff);
        if (abs <= threshold && (!best || abs < Math.abs(best.diff))) {
          best = { diff, target: c.value, other: c.other };
        }
      }
    }
    return best;
  }

  // Equal-spacing snap: if dragging between two other nodes on an axis,
  // snap to the position where gaps on each side are equal. Uses a wider,
  // distance-aware threshold so it's easy to find with widely-spaced cards.
  const SPACING_BASE_PX = 10;
  function spacingThreshold(gap) {
    // viewport pixels → canvas pixels
    const base = Math.max(SPACING_BASE_PX, Math.min(gap * 0.06, 28));
    return base / state.view.scale;
  }
  function findSpacingSnapX(currentX, currentY) {
    let best = null;
    for (const a of others) {
      for (const c of others) {
        if (a === c) continue;
        if (a.x + a.width >= c.x) continue;
        // require y-overlap between the dragged node's current Y range and BOTH a and c
        const dragY1 = currentY, dragY2 = currentY + node.height;
        const aOver = Math.min(a.y + a.height, dragY2) - Math.max(a.y, dragY1);
        const cOver = Math.min(c.y + c.height, dragY2) - Math.max(c.y, dragY1);
        if (aOver < 8 || cOver < 8) continue;
        const gap = c.x - (a.x + a.width);
        if (gap < node.width) continue; // can't fit equidistant
        const target = (a.x + a.width + c.x - node.width) / 2;
        const diff = target - currentX;
        const t = spacingThreshold(gap);
        if (Math.abs(diff) <= t && (!best || Math.abs(diff) < Math.abs(best.diff))) {
          best = { diff, target, leftNode: a, rightNode: c };
        }
      }
    }
    return best;
  }
  function findSpacingSnapY(currentX, currentY) {
    let best = null;
    for (const a of others) {
      for (const c of others) {
        if (a === c) continue;
        if (a.y + a.height >= c.y) continue;
        const dragX1 = currentX, dragX2 = currentX + node.width;
        const aOver = Math.min(a.x + a.width, dragX2) - Math.max(a.x, dragX1);
        const cOver = Math.min(c.x + c.width, dragX2) - Math.max(c.x, dragX1);
        if (aOver < 8 || cOver < 8) continue;
        const gap = c.y - (a.y + a.height);
        if (gap < node.height) continue;
        const target = (a.y + a.height + c.y - node.height) / 2;
        const diff = target - currentY;
        const t = spacingThreshold(gap);
        if (Math.abs(diff) <= t && (!best || Math.abs(diff) < Math.abs(best.diff))) {
          best = { diff, target, topNode: a, bottomNode: c };
        }
      }
    }
    return best;
  }
  // After snap, find every alignment that's now exactly true so we can
  // render a guide line for each (e.g. equal-height nodes show both
  // top-to-top and bottom-to-bottom guides simultaneously).
  function findAllExact(myValues, candidates, eps) {
    const out = [];
    for (const my of myValues) {
      for (const c of candidates) {
        if (Math.abs(c.value - my) < eps) out.push({ value: c.value, other: c.other });
      }
    }
    return out;
  }

  function move(e) {
    const rawDx = (e.clientX - startClientX) / state.view.scale;
    const rawDy = (e.clientY - startClientY) / state.view.scale;
    if (Math.abs(rawDx) > 1 || Math.abs(rawDy) > 1) moved = true;

    let dx = rawDx;
    let dy = rawDy;

    // Snap only based on the primary node's edges; entire group shifts by the same delta.
    let xMatches = [], yMatches = [];
    let spacingX = null, spacingY = null;
    if (!e.altKey && others.length) {
      const sp = startPositions.get(node.id);
      const newX = sp.x + dx;
      const newY = sp.y + dy;
      const threshold = SNAP_PX / state.view.scale;
      const myXs = [newX, newX + node.width / 2, newX + node.width];
      const myYs = [newY, newY + node.height / 2, newY + node.height];
      const xSnap = findClosest(myXs, xCandidates, threshold);
      const ySnap = findClosest(myYs, yCandidates, threshold);
      if (xSnap) dx += xSnap.diff;
      if (ySnap) dy += ySnap.diff;

      // After alignment snap, also try equal-spacing snap on each axis.
      const afterX = sp.x + dx;
      const afterY = sp.y + dy;
      if (!xSnap) {
        spacingX = findSpacingSnapX(afterX, afterY);
        if (spacingX) dx += spacingX.diff;
      }
      if (!ySnap) {
        spacingY = findSpacingSnapY(sp.x + dx, afterY);
        if (spacingY) dy += spacingY.diff;
      }

      const fx = sp.x + dx;
      const fy = sp.y + dy;
      const finalXs = [fx, fx + node.width / 2, fx + node.width];
      const finalYs = [fy, fy + node.height / 2, fy + node.height];
      const eps = 0.5 / state.view.scale;
      xMatches = findAllExact(finalXs, xCandidates, eps);
      yMatches = findAllExact(finalYs, yCandidates, eps);
      drawAlignmentGuides(xMatches, yMatches, fx, fy, node.width, node.height);
      if (spacingX || spacingY) drawSpacingGuides(spacingX, spacingY, { ...node, x: fx, y: fy });
    } else {
      clearAlignmentGuides();
    }

    // Apply same delta to every dragging node
    dragNodes.forEach(n => {
      const sp = startPositions.get(n.id);
      n.x = sp.x + dx;
      n.y = sp.y + dy;
      const ne = refs.canvasNodes.querySelector(`.flow-node[data-node-id="${n.id}"]`);
      if (ne) {
        ne.style.left = n.x + 'px';
        ne.style.top = n.y + 'px';
      }
    });
    renderEdges();
    renderSections();
    renderQuickActions();

    // Detect rack target (single-node drag, cursor inside another node's bbox)
    if (dragNodes.length === 1) {
      const cur = clientToCanvas(e.clientX, e.clientY);
      let target = null;
      for (const o of others) {
        if (cur.x >= o.x && cur.x <= o.x + o.width && cur.y >= o.y && cur.y <= o.y + o.height) {
          target = o; break;
        }
      }
      if (rackTargetEl && (!target || rackTargetEl.dataset.nodeId !== target.id)) {
        rackTargetEl.classList.remove('is-rack-target');
        rackTargetEl = null;
      }
      if (target && !rackTargetEl) {
        rackTargetEl = refs.canvasNodes.querySelector(`.flow-node[data-node-id="${target.id}"]`);
        if (rackTargetEl) rackTargetEl.classList.add('is-rack-target');
      }
    }
  }
  function up() {
    el.classList.remove('is-dragging');
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    clearAlignmentGuides();
    if (rackTargetEl) {
      rackTargetEl.classList.remove('is-rack-target');
      const targetId = rackTargetEl.dataset.nodeId;
      if (moved && dragNodes.length === 1 && targetId !== node.id) {
        node.parent_id = targetId;
        renderCanvas();
        refreshInspector();
        pushHistory();
        markDirty();
        return;
      }
    }
    if (moved) {
      pushHistory();
      markDirty();
    } else {
      // click — single-select this node (drops any prior multi-selection)
      selectItem('node', node.id);
    }
  }
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

function drawAlignmentGuides(xMatches, yMatches, nx, ny, nw, nh) {
  let svg = '';
  // dedupe by value, gathering all "other" nodes that share the same alignment
  const xByValue = new Map();
  (xMatches || []).forEach(m => {
    const arr = xByValue.get(m.value) || [];
    arr.push(m.other);
    xByValue.set(m.value, arr);
  });
  const yByValue = new Map();
  (yMatches || []).forEach(m => {
    const arr = yByValue.get(m.value) || [];
    arr.push(m.other);
    yByValue.set(m.value, arr);
  });

  xByValue.forEach((others, x) => {
    const ys = [ny, ny + nh];
    others.forEach(o => { ys.push(o.y, o.y + o.height); });
    const yMin = Math.min(...ys) - 14;
    const yMax = Math.max(...ys) + 14;
    svg += `<line class="snap-guide" x1="${x}" y1="${yMin}" x2="${x}" y2="${yMax}"/>`;
  });
  yByValue.forEach((others, y) => {
    const xs = [nx, nx + nw];
    others.forEach(o => { xs.push(o.x, o.x + o.width); });
    const xMin = Math.min(...xs) - 14;
    const xMax = Math.max(...xs) + 14;
    svg += `<line class="snap-guide" x1="${xMin}" y1="${y}" x2="${xMax}" y2="${y}"/>`;
  });

  refs.canvasOverlay.innerHTML = svg;
}

function clearAlignmentGuides() {
  if (refs.canvasOverlay.querySelector('.snap-guide, .spacing-mark')) refs.canvasOverlay.innerHTML = '';
}

function drawSpacingGuides(sx, sy, dragged) {
  let svg = refs.canvasOverlay.innerHTML;
  if (sx) {
    const a = sx.leftNode, c = sx.rightNode;
    const yMid = dragged.y + dragged.height / 2;
    // segments: A.right → dragged.left, dragged.right → C.left, both on yMid
    svg += `<line class="spacing-mark" x1="${a.x + a.width}" y1="${yMid}" x2="${dragged.x}" y2="${yMid}"/>`;
    svg += `<line class="spacing-mark" x1="${dragged.x + dragged.width}" y1="${yMid}" x2="${c.x}" y2="${yMid}"/>`;
    // tick marks
    const tickH = 6;
    [a.x + a.width, dragged.x, dragged.x + dragged.width, c.x].forEach(xx => {
      svg += `<line class="spacing-mark" x1="${xx}" y1="${yMid - tickH}" x2="${xx}" y2="${yMid + tickH}"/>`;
    });
  }
  if (sy) {
    const a = sy.topNode, c = sy.bottomNode;
    const xMid = dragged.x + dragged.width / 2;
    svg += `<line class="spacing-mark" x1="${xMid}" y1="${a.y + a.height}" x2="${xMid}" y2="${dragged.y}"/>`;
    svg += `<line class="spacing-mark" x1="${xMid}" y1="${dragged.y + dragged.height}" x2="${xMid}" y2="${c.y}"/>`;
    const tickW = 6;
    [a.y + a.height, dragged.y, dragged.y + dragged.height, c.y].forEach(yy => {
      svg += `<line class="spacing-mark" x1="${xMid - tickW}" y1="${yy}" x2="${xMid + tickW}" y2="${yy}"/>`;
    });
  }
  refs.canvasOverlay.innerHTML = svg;
}

function startConnect(fromNode, startClientX, startClientY, fromSide) {
  refs.canvasViewport.classList.add('is-connecting');
  let targetEl = null;
  function move(e) {
    const p = clientToCanvas(e.clientX, e.clientY);
    drawPreviewEdge(fromNode, p, fromSide);
    if (targetEl) targetEl.classList.remove('is-target');
    const hovered = document.elementFromPoint(e.clientX, e.clientY);
    const nodeEl = hovered ? hovered.closest('.flow-node') : null;
    if (nodeEl && nodeEl.dataset.nodeId !== fromNode.id) {
      targetEl = nodeEl;
      targetEl.classList.add('is-target');
    } else {
      targetEl = null;
    }
  }
  function up(e) {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    refs.canvasViewport.classList.remove('is-connecting');
    refs.canvasOverlay.innerHTML = '';
    if (targetEl) targetEl.classList.remove('is-target');
    const hovered = document.elementFromPoint(e.clientX, e.clientY);
    const nodeEl = hovered ? hovered.closest('.flow-node') : null;
    // detect dropped-on port for to_side too
    const portEl = hovered ? hovered.closest('[data-port]') : null;
    const toSide = portEl ? portEl.dataset.port : null;
    if (nodeEl && nodeEl.dataset.nodeId !== fromNode.id) {
      const toId = nodeEl.dataset.nodeId;
      const exists = state.edges.find(e => e.from_node_id === fromNode.id && e.to_node_id === toId);
      if (!exists) {
        state.edges.push({
          id: uid('e'),
          from_node_id: fromNode.id,
          to_node_id: toId,
          from_side: fromSide || null,
          to_side: toSide || null,
          label: null,
          style: 'solid'
        });
        renderEdges();
        pushHistory();
        markDirty();
      }
    }
  }
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

function drawPreviewEdge(fromNode, toPoint, fromSide) {
  const fcx = fromNode.x + fromNode.width / 2;
  const fcy = fromNode.y + fromNode.height / 2;
  const dx = toPoint.x - fcx;
  const dy = toPoint.y - fcy;
  const horizontal = Math.abs(dx) > Math.abs(dy);
  const fSide = fromSide || (horizontal ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'bottom' : 'top'));
  const [sx, sy] = portPosition(fromNode, fSide);
  const ex = toPoint.x;
  const ey = toPoint.y;
  const dist = Math.max(40, Math.hypot(ex - sx, ey - sy) * 0.35);
  const offset = (s, d) => {
    if (s === 'right')  return [ d, 0];
    if (s === 'left')   return [-d, 0];
    if (s === 'top')    return [0, -d];
    if (s === 'bottom') return [0,  d];
    return [0, 0];
  };
  const [ox1, oy1] = offset(fSide, dist);
  const cx1 = sx + ox1, cy1 = sy + oy1;
  const cx2 = (sx + ex) / 2, cy2 = (sy + ey) / 2;
  const d = `M ${sx} ${sy} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${ex} ${ey}`;
  refs.canvasOverlay.innerHTML = `<path class="preview-edge" d="${d}"></path>`;
}

function isNodeHiddenByCollapse(n) {
  if (!n.group_id || state.expandedGroups.has(n.group_id)) return false;
  const lead = leadOfGroup(n.group_id);
  return !lead || lead.id !== n.id;
}

function renderEdges() {
  let html = '';
  state.edges.forEach(e => {
    const from = state.nodes.find(n => n.id === e.from_node_id);
    const to = state.nodes.find(n => n.id === e.to_node_id);
    if (!from || !to) return;
    // hide edges connected to a node that's currently hidden by a collapsed stack
    if (isNodeHiddenByCollapse(from) || isNodeHiddenByCollapse(to)) return;
    html += edgeHtml(e, from, to);
  });
  refs.canvasEdges.innerHTML = html;
  refs.canvasEdges.querySelectorAll('path.edge-hit').forEach(el => {
    el.addEventListener('click', (ev) => { ev.stopPropagation(); selectItem('edge', el.dataset.edgeId); });
    el.addEventListener('mouseenter', () => showEdgeControls(el.dataset.edgeId));
    el.addEventListener('mouseleave', scheduleHideEdgeControls);
  });
  renderFieldRefs();
  // reposition / refresh edge controls if currently shown
  if (state.hoverEdgeId && !state.editingEdgeId) {
    const edge = state.edges.find(e => e.id === state.hoverEdgeId);
    if (!edge) hideEdgeControls();
    else repositionEdgeControls(edge);
  }
}

function renderEdgesForNode(_nodeId) {
  // simplest: re-render all edges (cheap enough for typical sizes)
  renderEdges();
}

function portPosition(node, side) {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  if (side === 'top')    return [cx, node.y];
  if (side === 'right')  return [node.x + node.width, cy];
  if (side === 'bottom') return [cx, node.y + node.height];
  if (side === 'left')   return [node.x, cy];
  return [cx, cy];
}

function calcEdgeGeo(from, to, fromSide, toSide) {
  const fcx = from.x + from.width / 2;
  const fcy = from.y + from.height / 2;
  const tcx = to.x + to.width / 2;
  const tcy = to.y + to.height / 2;
  const dx = tcx - fcx;
  const dy = tcy - fcy;
  const horizontal = Math.abs(dx) > Math.abs(dy);

  const fSide = fromSide || (horizontal ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'bottom' : 'top'));
  const tSide = toSide   || (horizontal ? (dx > 0 ? 'left' : 'right') : (dy > 0 ? 'top' : 'bottom'));

  const [sx, sy] = portPosition(from, fSide);
  const [ex, ey] = portPosition(to, tSide);

  const dist = Math.max(40, Math.hypot(ex - sx, ey - sy) * 0.35);
  const offset = (side, d) => {
    if (side === 'right')  return [ d, 0];
    if (side === 'left')   return [-d, 0];
    if (side === 'top')    return [0, -d];
    if (side === 'bottom') return [0,  d];
    return [0, 0];
  };
  const [ox1, oy1] = offset(fSide, dist);
  const [ox2, oy2] = offset(tSide, dist);
  const cx1 = sx + ox1, cy1 = sy + oy1;
  const cx2 = ex + ox2, cy2 = ey + oy2;

  const path = `M ${sx} ${sy} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${ex} ${ey}`;
  const midX = (sx + ex) / 2;
  const midY = (sy + ey) / 2;
  const tangentAngle = Math.atan2(ey - cy2, ex - cx2);
  return { path, midX, midY, sx, sy, ex, ey, tangentAngle };
}

function edgeHtml(edge, from, to) {
  const geo = calcEdgeGeo(from, to, edge.from_side, edge.to_side);
  const selected = isEdgeSelected(edge.id);
  const cls = ['edge-hit'];
  if (edge.style === 'dashed') cls.push('is-dashed');
  if (selected) cls.push('is-selected');
  const arrow = arrowHead(geo.ex, geo.ey, geo.tangentAngle, selected);
  // visible path + invisible wider hit path on top
  let label = '';
  if (edge.label) {
    const w = (edge.label.length * 6.5) + 12;
    label = `
      <rect class="edge-label-bg" x="${geo.midX - w/2}" y="${geo.midY - 8}" width="${w}" height="16" rx="3"></rect>
      <text class="edge-label" x="${geo.midX}" y="${geo.midY}">${escape(edge.label)}</text>
    `;
  }
  return `
    <path class="${cls.join(' ')}" d="${geo.path}" data-edge-id="${edge.id}" stroke-width="22" stroke="transparent" vector-effect="non-scaling-stroke"></path>
    <path class="${cls.join(' ')}" d="${geo.path}" data-edge-id="${edge.id}" pointer-events="none"></path>
    ${arrow}
    ${label}
  `;
}

function arrowHead(x, y, angle, selected) {
  const size = 7;
  const cls = selected ? 'edge-arrow is-selected' : 'edge-arrow';
  const a = angle;
  const x1 = x - Math.cos(a) * size + Math.cos(a + Math.PI / 2) * size * 0.5;
  const y1 = y - Math.sin(a) * size + Math.sin(a + Math.PI / 2) * size * 0.5;
  const x2 = x - Math.cos(a) * size - Math.cos(a + Math.PI / 2) * size * 0.5;
  const y2 = y - Math.sin(a) * size - Math.sin(a + Math.PI / 2) * size * 0.5;
  return `<polygon class="${cls}" points="${x},${y} ${x1},${y1} ${x2},${y2}"></polygon>`;
}

/* ============================================================
   PAN / ZOOM
   ============================================================ */
refs.canvasViewport.addEventListener('mousedown', (e) => {
  if (e.target.closest('.flow-node')) return;
  if (e.button !== 0 && e.button !== 1) return;
  e.preventDefault();

  // Pan: middle-click, space-bar held, or hand tool active. Otherwise rubber-band.
  const wantsPan = e.button === 1 || state.spacePressed || state.tool === 'hand';

  if (wantsPan) {
    refs.canvasViewport.classList.add('is-panning');
    const startX = e.clientX, startY = e.clientY;
    const origX = state.view.x, origY = state.view.y;
    function move(ev) {
      state.view.x = origX + (ev.clientX - startX);
      state.view.y = origY + (ev.clientY - startY);
      applyView();
    }
    function up() {
      refs.canvasViewport.classList.remove('is-panning');
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    return;
  }

  // Rubber-band selection
  const startCanvas = clientToCanvas(e.clientX, e.clientY);
  const startSelectionIds = e.shiftKey ? new Set(state.selection.nodes) : new Set();
  let moved = false;

  function move(ev) {
    const dx = ev.clientX - e.clientX;
    const dy = ev.clientY - e.clientY;
    if (!moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) moved = true;
    if (!moved) return;

    const cur = clientToCanvas(ev.clientX, ev.clientY);
    const x1 = Math.min(startCanvas.x, cur.x);
    const y1 = Math.min(startCanvas.y, cur.y);
    const x2 = Math.max(startCanvas.x, cur.x);
    const y2 = Math.max(startCanvas.y, cur.y);
    refs.canvasOverlay.innerHTML = `<rect class="rubber-band" x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" rx="2"/>`;

    const intersected = new Set();
    state.nodes.forEach(n => {
      if (n.x < x2 && n.x + n.width > x1 && n.y < y2 && n.y + n.height > y1) {
        intersected.add(n.id);
      }
    });
    const combined = new Set([...startSelectionIds, ...intersected]);
    state.selection.nodes = combined;
    state.selection.edge = null;
    applySelectionClasses();
  }

  function up() {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    refs.canvasOverlay.innerHTML = '';
    if (!moved) {
      // simple click on empty canvas → clear selection (unless shift held)
      if (!e.shiftKey) {
        clearSelection();
        applySelectionClasses();
        renderEdges();
      }
    }
    refreshInspector();
  }

  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
});

// Track space-bar for pan-mode override
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.target.matches('input, textarea, [contenteditable]')) {
    if (!state.spacePressed) {
      state.spacePressed = true;
      refs.canvasViewport.classList.add('is-pan-ready');
    }
    e.preventDefault();
  }
});
document.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    state.spacePressed = false;
    refs.canvasViewport.classList.remove('is-pan-ready');
  }
});

/* drag-and-drop entity OR flow onto canvas */
refs.canvasViewport.addEventListener('dragover', (e) => {
  if (!state.activeFlow) return;
  const types = Array.from(e.dataTransfer.types);
  if (types.includes('application/x-flowkit-entity') || types.includes('application/x-flowkit-flow')) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    refs.canvasViewport.classList.add('is-drop-target');
  }
});
refs.canvasViewport.addEventListener('dragleave', (e) => {
  if (e.target === refs.canvasViewport) refs.canvasViewport.classList.remove('is-drop-target');
});
refs.canvasViewport.addEventListener('drop', async (e) => {
  refs.canvasViewport.classList.remove('is-drop-target');
  if (!state.activeFlow) { showToast('Open a flow first', 'error'); return; }

  // Flow drop — copy all of that flow's nodes/edges in
  const droppedFlowId = e.dataTransfer.getData('application/x-flowkit-flow');
  if (droppedFlowId) {
    e.preventDefault();
    if (+droppedFlowId === state.activeFlow.id) {
      showToast('Cannot drop a flow onto itself', 'error');
      return;
    }
    try {
      const pos = clientToCanvas(e.clientX, e.clientY);
      const src = await api(`/api/flows/${droppedFlowId}/graph`);
      if (!src.nodes || !src.nodes.length) { showToast('That flow has no nodes', 'error'); return; }
      const xs = src.nodes.map(n => n.x);
      const ys = src.nodes.map(n => n.y);
      const xs2 = src.nodes.map(n => n.x + (n.width || 220));
      const ys2 = src.nodes.map(n => n.y + (n.height || 120));
      const minX = Math.min(...xs), minY = Math.min(...ys);
      const maxX = Math.max(...xs2), maxY = Math.max(...ys2);
      // center the dropped group on the cursor
      const dx = pos.x - (minX + (maxX - minX) / 2);
      const dy = pos.y - (minY + (maxY - minY) / 2);
      const idMap = new Map();
      const addedNodes = src.nodes.map(n => {
        const newId = uid('n');
        idMap.set(n.id, newId);
        return {
          id: newId,
          template_key: n.template_key,
          label: n.label,
          color: n.color,
          data: typeof n.data === 'string' ? JSON.parse(n.data) : (n.data || {}),
          x: n.x + dx,
          y: n.y + dy,
          width: n.width || 220,
          height: n.height || 120
        };
      });
      const addedEdges = src.edges
        .map(ed => ({
          id: uid('e'),
          from_node_id: idMap.get(ed.from_node_id),
          to_node_id: idMap.get(ed.to_node_id),
          label: ed.label,
          style: ed.style
        }))
        .filter(ed => ed.from_node_id && ed.to_node_id);
      state.nodes.push(...addedNodes);
      state.edges.push(...addedEdges);
      // Select all added nodes — user can drag them as a group
      setNodeSelection(addedNodes.map(n => n.id));
      renderCanvas();
      refreshInspector();
      pushHistory();
      markDirty();
      const fname = src.flow ? src.flow.name : 'flow';
      showToast(`Added ${addedNodes.length} node${addedNodes.length === 1 ? '' : 's'} from "${fname}"`, 'success');
    } catch (err) {
      showToast('Drop failed: ' + err.message, 'error');
    }
    return;
  }

  // Entity drop — single node
  const id = e.dataTransfer.getData('application/x-flowkit-entity') || e.dataTransfer.getData('text/plain');
  if (!id) return;
  const tmpl = state.templates.find(t => t.id === +id);
  if (!tmpl) return;
  e.preventDefault();
  const pos = clientToCanvas(e.clientX, e.clientY);
  const node = {
    id: uid('n'),
    template_key: tmpl.template_key || tmpl.name,
    label: tmpl.name,
    color: tmpl.color || 'neutral',
    data: tmpl.data || {},
    x: pos.x - 110,
    y: pos.y - 60,
    width: 220,
    height: 120
  };
  state.nodes.push(node);
  renderCanvas();
  selectItem('node', node.id);
  pushHistory();
  markDirty();
});

refs.canvasViewport.addEventListener('wheel', (e) => {
  e.preventDefault();
  const rect = refs.canvasViewport.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;
  const oldScale = state.view.scale;
  const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
  const newScale = Math.max(0.3, Math.min(2.5, oldScale * factor));
  // keep mouse point fixed in canvas coordinates
  state.view.x = px - (px - state.view.x) * (newScale / oldScale);
  state.view.y = py - (py - state.view.y) * (newScale / oldScale);
  state.view.scale = newScale;
  applyView();
}, { passive: false });

refs.layoutBtn.addEventListener('click', async () => {
  if (!state.activeFlow) return;
  const wasDisabled = refs.layoutBtn.disabled;
  refs.layoutBtn.disabled = true;
  try {
    const res = await api(`/api/flows/${state.activeFlow.id}/layout`, { method: 'POST' });
    state.nodes = res.nodes.map(parseNode);
    state.edges = res.edges;
    if (res.sections) state.sections = res.sections.map(s => ({ ...s, auto_size: s.auto_size !== 0 }));
    renderCanvas();
    pushHistory();
    showToast('Layout applied', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    refs.layoutBtn.disabled = wasDisabled;
  }
});

refs.multiDeleteBtn.addEventListener('click', () => {
  if (state.selection.nodes.size > 1) deleteSelection();
});

refs.stackBtn.addEventListener('click', stackSelectedNodes);
refs.unstackBtn.addEventListener('click', unstackSelectedNodes);
refs.sectionBtn.addEventListener('click', sectionSelectedNodes);
refs.unsectionBtn.addEventListener('click', unsectionSelectedNodes);

function stackSelectedNodes() {
  const ids = [...state.selection.nodes];
  if (ids.length < 2) return;
  const gid = 'g-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  ids.forEach(id => {
    const n = state.nodes.find(x => x.id === id);
    if (n) n.group_id = gid;
  });
  state.expandedGroups.delete(gid);
  const lead = leadOfGroup(gid);
  if (lead) setNodeSelection([lead.id]);
  renderCanvas();
  refreshInspector();
  pushHistory();
  markDirty();
  showToast(`Stacked ${ids.length} nodes`, 'success');
}

function unstackSelectedNodes() {
  const groupIds = new Set();
  state.selection.nodes.forEach(id => {
    const n = state.nodes.find(x => x.id === id);
    if (n && n.group_id) groupIds.add(n.group_id);
  });
  if (!groupIds.size) return;
  let count = 0;
  state.nodes.forEach(n => {
    if (groupIds.has(n.group_id)) { n.group_id = null; count++; }
  });
  groupIds.forEach(g => state.expandedGroups.delete(g));
  renderCanvas();
  refreshInspector();
  pushHistory();
  markDirty();
  showToast(`Unstacked ${count} nodes`, 'success');
}

function sectionSelectedNodes() {
  const ids = [...state.selection.nodes];
  if (ids.length < 2) return;
  const sid = newSectionId();
  ids.forEach(id => {
    const n = state.nodes.find(x => x.id === id);
    if (n) n.section_id = sid;
  });
  state.sections.push({
    id: sid, name: 'Group', auto_size: true,
    x: null, y: null, width: null, height: null
  });
  renderCanvas();
  refreshInspector();
  pushHistory();
  markDirty();
  showToast(`Grouped ${ids.length} nodes`, 'success');
}

function unsectionSelectedNodes() {
  const sectionIds = new Set();
  state.selection.nodes.forEach(id => {
    const n = state.nodes.find(x => x.id === id);
    if (n && n.section_id) sectionIds.add(n.section_id);
  });
  if (!sectionIds.size) return;
  let count = 0;
  state.nodes.forEach(n => {
    if (sectionIds.has(n.section_id)) { n.section_id = null; count++; }
  });
  state.sections = state.sections.filter(s => !sectionIds.has(s.id));
  renderCanvas();
  refreshInspector();
  pushHistory();
  markDirty();
  showToast(`Ungrouped ${count} nodes`, 'success');
}

function toggleStackExpansion(gid) {
  if (!gid) return;
  if (state.expandedGroups.has(gid)) state.expandedGroups.delete(gid);
  else state.expandedGroups.add(gid);
  renderCanvas();
}

/* ============================================================
   CONTEXT MENU
   ============================================================ */
const ctxMenu = document.getElementById('contextMenu');

function buildContextMenu(opts) {
  // opts.items: array of { label, icon, shortcut, danger, disabled, action }
  ctxMenu.innerHTML = opts.items.map((it, i) => {
    if (it.divider) return '<div class="context-divider"></div>';
    const cls = ['context-item'];
    if (it.danger) cls.push('is-danger');
    return `<button class="${cls.join(' ')}" data-idx="${i}" type="button" ${it.disabled ? 'disabled' : ''}>
      ${it.icon ? `<i class="ti ti-${it.icon}" aria-hidden="true"></i>` : '<span style="width:13px"></span>'}
      <span>${escape(it.label)}</span>
      ${it.shortcut ? `<span class="context-item-shortcut">${escape(it.shortcut)}</span>` : ''}
    </button>`;
  }).join('');
  ctxMenu.querySelectorAll('.context-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = +btn.dataset.idx;
      const item = opts.items[idx];
      hideContextMenu();
      if (item && typeof item.action === 'function') item.action();
    });
  });
}

function showContextMenu(x, y, items) {
  buildContextMenu({ items });
  ctxMenu.hidden = false;
  // position; flip if it'd overflow viewport
  const w = ctxMenu.offsetWidth || 200;
  const h = ctxMenu.offsetHeight || 200;
  const vw = window.innerWidth, vh = window.innerHeight;
  let lx = x, ly = y;
  if (x + w > vw - 8) lx = Math.max(8, x - w);
  if (y + h > vh - 8) ly = Math.max(8, y - h);
  ctxMenu.style.left = lx + 'px';
  ctxMenu.style.top = ly + 'px';
}

function hideContextMenu() { ctxMenu.hidden = true; }

document.addEventListener('mousedown', (e) => {
  if (!ctxMenu.hidden && !ctxMenu.contains(e.target)) hideContextMenu();
});
window.addEventListener('blur', hideContextMenu);
window.addEventListener('scroll', hideContextMenu, true);

refs.canvasViewport.addEventListener('contextmenu', (e) => {
  if (!state.activeFlow) return;
  e.preventDefault();
  const rackItem = e.target.closest('.rack-item');
  if (rackItem) {
    const id = rackItem.dataset.rackId;
    if (!isNodeSelected(id)) setNodeSelection([id]);
    refreshInspector();
    showNodeContextMenu(e.clientX, e.clientY);
    return;
  }
  const nodeEl = e.target.closest('.flow-node');
  const edgePath = e.target.closest('path.edge-hit');

  if (nodeEl) {
    const id = nodeEl.dataset.nodeId;
    if (!isNodeSelected(id)) setNodeSelection([id]);
    applySelectionClasses();
    refreshInspector();
    showNodeContextMenu(e.clientX, e.clientY);
  } else if (edgePath) {
    const eid = edgePath.dataset.edgeId;
    selectItem('edge', eid);
    showEdgeContextMenu(e.clientX, e.clientY, eid);
  } else {
    showCanvasContextMenu(e.clientX, e.clientY);
  }
});

function showNodeContextMenu(x, y) {
  const sel = [...state.selection.nodes].map(id => state.nodes.find(n => n.id === id)).filter(Boolean);
  const count = sel.length;
  const stacked = sel.filter(n => n.group_id);
  const sectioned = sel.filter(n => n.section_id);
  const allUnstacked = sel.length >= 2 && stacked.length === 0;
  const allUnsectioned = sel.length >= 2 && sectioned.length === 0;
  const items = [
    {
      label: count > 1 ? `Duplicate ${count} nodes` : 'Duplicate',
      icon: 'copy',
      shortcut: '⌥-drag',
      action: () => duplicateSelectedNodes()
    },
    { divider: true },
    {
      label: count > 1 ? `Stack ${count} nodes` : 'Stack',
      icon: 'stack-2',
      shortcut: 'S',
      disabled: !allUnstacked,
      action: () => stackSelectedNodes()
    },
    {
      label: 'Unstack',
      icon: 'stack-pop',
      shortcut: '⇧S',
      disabled: stacked.length === 0,
      action: () => unstackSelectedNodes()
    },
    {
      label: count > 1 ? `Group ${count} nodes` : 'Group',
      icon: 'border-all',
      shortcut: 'G',
      disabled: !allUnsectioned,
      action: () => sectionSelectedNodes()
    },
    {
      label: 'Ungroup',
      icon: 'border-none',
      shortcut: '⇧G',
      disabled: sectioned.length === 0,
      action: () => unsectionSelectedNodes()
    },
    {
      label: 'Unrack',
      icon: 'arrow-up-right',
      disabled: sel.every(n => !n.parent_id),
      action: () => unrackSelectedNodes()
    },
    { divider: true },
    {
      label: count > 1 ? `Delete ${count} nodes` : 'Delete',
      icon: 'trash',
      shortcut: '⌫',
      danger: true,
      action: () => deleteSelection()
    }
  ];
  showContextMenu(x, y, items);
}

function unrackSelectedNodes() {
  let count = 0;
  state.selection.nodes.forEach(id => {
    const n = state.nodes.find(x => x.id === id);
    if (n && n.parent_id) {
      const parent = state.nodes.find(p => p.id === n.parent_id);
      if (parent) {
        n.x = parent.x + parent.width + 30;
        n.y = parent.y;
      }
      n.parent_id = null;
      count++;
    }
  });
  if (count) {
    renderCanvas();
    refreshInspector();
    pushHistory();
    markDirty();
    showToast(`Unracked ${count} node${count === 1 ? '' : 's'}`, 'success');
  }
}

function showEdgeContextMenu(x, y, edgeId) {
  const items = [
    {
      label: 'Edit label',
      icon: 'letter-t',
      action: () => startEditEdgeLabel(edgeId)
    },
    {
      label: 'Toggle style',
      icon: 'line-dashed',
      action: () => {
        const ed = state.edges.find(x => x.id === edgeId);
        if (!ed) return;
        ed.style = ed.style === 'dashed' ? 'solid' : 'dashed';
        renderEdges();
        pushHistory();
        markDirty();
      }
    },
    { divider: true },
    {
      label: 'Delete edge',
      icon: 'trash',
      danger: true,
      action: () => {
        state.edges = state.edges.filter(x => x.id !== edgeId);
        if (state.selection.edge === edgeId) {
          state.selection.edge = null;
          refreshInspector();
        }
        renderEdges();
        pushHistory();
        markDirty();
      }
    }
  ];
  showContextMenu(x, y, items);
}

function showCanvasContextMenu(x, y) {
  const items = [
    {
      label: 'Add node',
      icon: 'plus',
      action: () => openAddNodeModal()
    },
    {
      label: 'Auto layout',
      icon: 'binary-tree',
      action: () => refs.layoutBtn.click()
    },
    { divider: true },
    {
      label: state.showFieldRefs ? 'Hide field refs' : 'Show field refs',
      icon: 'link',
      action: () => {
        state.showFieldRefs = !state.showFieldRefs;
        localStorage.setItem('flowkit-field-refs', state.showFieldRefs ? '1' : '0');
        const btn = refs.canvasTools.querySelector('[data-toggle="fieldRefs"]');
        if (btn) {
          btn.classList.toggle('is-active', state.showFieldRefs);
          btn.setAttribute('aria-pressed', state.showFieldRefs ? 'true' : 'false');
        }
        renderFieldRefs();
      }
    }
  ];
  showContextMenu(x, y, items);
}

// Pull every group member into the source set when any one of them is selected
// so duplicating a stack/group copies the whole group as one unit.
function expandIdsByGroup(ids) {
  const set = new Set(ids);
  ids.forEach(id => {
    const n = state.nodes.find(x => x.id === id);
    if (!n) return;
    if (n.group_id) {
      state.nodes.forEach(other => { if (other.group_id === n.group_id) set.add(other.id); });
    }
    if (n.section_id) {
      state.nodes.forEach(other => { if (other.section_id === n.section_id) set.add(other.id); });
    }
  });
  return [...set];
}

function newGroupId() { return 'g-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }
function newSectionId() { return 's-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }

// Clones a set of source node ids. Returns { cloneNodes, cloneEdges, idMap, groupIdMap }.
function cloneNodesAndEdges(sourceIds, dx, dy) {
  const sourceSet = new Set(sourceIds);
  const idMap = new Map();
  const groupIdMap = new Map();
  const sectionIdMap = new Map();
  const cloneNodes = [];
  sourceIds.forEach(srcId => {
    const src = state.nodes.find(n => n.id === srcId);
    if (!src) return;
    const newId = uid('n');
    idMap.set(srcId, newId);
    let newGid = null;
    if (src.group_id) {
      if (!groupIdMap.has(src.group_id)) groupIdMap.set(src.group_id, newGroupId());
      newGid = groupIdMap.get(src.group_id);
    }
    let newSid = null;
    if (src.section_id) {
      if (!sectionIdMap.has(src.section_id)) sectionIdMap.set(src.section_id, newSectionId());
      newSid = sectionIdMap.get(src.section_id);
    }
    cloneNodes.push({
      ...src,
      id: newId,
      data: src.data ? JSON.parse(JSON.stringify(src.data)) : null,
      x: src.x + dx,
      y: src.y + dy,
      group_id: newGid,
      section_id: newSid
    });
  });
  const cloneEdges = state.edges
    .filter(ed => sourceSet.has(ed.from_node_id) && sourceSet.has(ed.to_node_id))
    .map(ed => ({
      id: uid('e'),
      from_node_id: idMap.get(ed.from_node_id),
      to_node_id: idMap.get(ed.to_node_id),
      label: ed.label,
      style: ed.style,
      from_side: ed.from_side || null,
      to_side: ed.to_side || null
    }));
  return { cloneNodes, cloneEdges, idMap, groupIdMap };
}

function duplicateSelectedNodes() {
  if (!state.selection.nodes.size) return;
  const sourceIds = expandIdsByGroup([...state.selection.nodes]);
  const { cloneNodes, cloneEdges } = cloneNodesAndEdges(sourceIds, 24, 24);
  state.nodes.push(...cloneNodes);
  state.edges.push(...cloneEdges);
  setNodeSelection(cloneNodes.map(n => n.id));
  renderCanvas();
  refreshInspector();
  pushHistory();
  markDirty();
}

/* Canvas tool toggle (select / hand) */
function setTool(name) {
  state.tool = name;
  refs.canvasTools.querySelectorAll('.canvas-tool').forEach(b => {
    const on = b.dataset.tool === name;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  refs.canvasViewport.classList.toggle('is-pan-ready', name === 'hand' || state.spacePressed);
}
refs.canvasTools.addEventListener('click', (e) => {
  const tool = e.target.closest('[data-tool]');
  if (tool) { setTool(tool.dataset.tool); return; }
  const toggle = e.target.closest('[data-toggle]');
  if (toggle && toggle.dataset.toggle === 'fieldRefs') {
    state.showFieldRefs = !state.showFieldRefs;
    localStorage.setItem('flowkit-field-refs', state.showFieldRefs ? '1' : '0');
    toggle.classList.toggle('is-active', state.showFieldRefs);
    toggle.setAttribute('aria-pressed', state.showFieldRefs ? 'true' : 'false');
    renderFieldRefs();
  }
});

/* ============================================================
   FIELD REFERENCES (auto-inferred FK-style relationships)
   Match `<entity>_id` field names to other nodes by template_key
   or label, and draw a faint dashed line. Toggleable.
   ============================================================ */
function normalizeKey(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

function matchFieldToNode(fieldName, nodes, sourceId) {
  if (!fieldName || typeof fieldName !== 'string' || !fieldName.endsWith('_id')) return null;
  const stem = fieldName.slice(0, -3);
  const stemNorm = normalizeKey(stem);
  if (!stemNorm) return null;
  let best = null;
  for (const n of nodes) {
    if (n.id === sourceId) continue;
    const candidates = [n.template_key, n.label].filter(Boolean);
    for (const c of candidates) {
      const cNorm = normalizeKey(c);
      if (!cNorm || cNorm.length < 2) continue;
      let score = 0;
      if (cNorm === stemNorm) score = 100;                                  // organization_id → Organization
      else if (stemNorm.endsWith(cNorm)) score = 70;                        // manager_account_id → Account
      else if (stemNorm.includes(cNorm) && cNorm.length >= 4) score = 30;   // billing_address_idx → Address
      if (score > 0 && (!best || score > best.score)) best = { node: n, score };
    }
  }
  return best ? best.node : null;
}

function computeFieldReferences() {
  if (!state.showFieldRefs) return [];
  // skip pairs that already have a real edge in either direction
  const explicit = new Set();
  state.edges.forEach(e => {
    explicit.add(e.from_node_id + '|' + e.to_node_id);
    explicit.add(e.to_node_id + '|' + e.from_node_id);
  });
  const out = [];
  state.nodes.forEach(fromNode => {
    if (isNodeHiddenByCollapse(fromNode)) return;
    const fields = (fromNode.data && fromNode.data.fields) || [];
    fields.forEach(f => {
      const target = matchFieldToNode(f.name, state.nodes, fromNode.id);
      if (!target) return;
      if (isNodeHiddenByCollapse(target)) return;
      const k = fromNode.id + '|' + target.id;
      if (explicit.has(k)) return;
      out.push({ from: fromNode, to: target, label: f.name });
    });
  });
  return out;
}

let hoveredFieldRefNode = null;

function renderFieldRefs() {
  if (!refs.fieldRefsLayer) return;
  if (!state.showFieldRefs) { refs.fieldRefsLayer.innerHTML = ''; return; }
  const list = computeFieldReferences();
  const hov = hoveredFieldRefNode;
  let html = '';
  list.forEach(({ from, to, label }) => {
    const involved = hov && (from.id === hov || to.id === hov);
    const dim = hov && !involved;
    const cls = ['field-ref'];
    if (involved) cls.push('is-highlighted');
    if (dim) cls.push('is-dim');
    const geo = calcEdgeGeo(from, to, null, null);
    html += `<path class="${cls.join(' ')}" d="${geo.path}"/>`;
    if (involved && label) {
      const text = label;
      const w = Math.max(28, text.length * 6 + 12);
      html += `<rect class="field-ref-label-bg" x="${geo.midX - w / 2}" y="${geo.midY - 8}" width="${w}" height="16" rx="4"/>`;
      html += `<text class="field-ref-label" x="${geo.midX}" y="${geo.midY + 1}">${escape(text)}</text>`;
    }
  });
  refs.fieldRefsLayer.innerHTML = html;
}

function setFieldRefHover(nodeId) {
  if (hoveredFieldRefNode === nodeId) return;
  hoveredFieldRefNode = nodeId;
  if (state.showFieldRefs) renderFieldRefs();
}

function fitView() {
  if (!state.nodes.length) return;
  const xs = state.nodes.flatMap(n => [n.x, n.x + n.width]);
  const ys = state.nodes.flatMap(n => [n.y, n.y + n.height]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const padding = 60;
  const w = maxX - minX + padding * 2;
  const h = maxY - minY + padding * 2;
  const rect = refs.canvasViewport.getBoundingClientRect();
  const scale = Math.min(rect.width / w, rect.height / h, 1.2);
  state.view.scale = scale;
  state.view.x = (rect.width - (maxX - minX) * scale) / 2 - minX * scale;
  state.view.y = (rect.height - (maxY - minY) * scale) / 2 - minY * scale;
  applyView();
}

/* ============================================================
   SELECTION + DELETE
   ============================================================ */
function isNodeSelected(id) { return state.selection.nodes.has(id); }
function isEdgeSelected(id) { return state.selection.edge === id; }
function clearSelection() { state.selection.nodes.clear(); state.selection.edge = null; }
function setNodeSelection(ids) {
  state.selection.nodes = new Set(ids);
  state.selection.edge = null;
}
function toggleNodeSelection(id) {
  if (state.selection.nodes.has(id)) state.selection.nodes.delete(id);
  else state.selection.nodes.add(id);
  state.selection.edge = null;
}

function applySelectionClasses() {
  refs.canvasNodes.querySelectorAll('.flow-node').forEach(el => {
    el.classList.toggle('is-selected', isNodeSelected(el.dataset.nodeId));
  });
}

function renderQuickActions() {
  const qa = refs.quickActions;
  if (!qa || !state.activeFlow) { if (qa) qa.hidden = true; return; }
  const sel = state.selection;
  let items = [];
  let bbox = null;

  if (sel.edge) {
    const ed = state.edges.find(x => x.id === sel.edge);
    if (ed) {
      const from = state.nodes.find(n => n.id === ed.from_node_id);
      const to = state.nodes.find(n => n.id === ed.to_node_id);
      if (from && to) {
        const geo = calcEdgeGeo(from, to, ed.from_side, ed.to_side);
        bbox = { x: geo.midX, y: geo.midY, w: 0, h: 0 };
        items = [
          { icon: 'letter-t', title: 'Edit label', action: () => startEditEdgeLabel(ed.id) },
          { icon: ed.style === 'dashed' ? 'line-dashed' : 'minus', title: 'Toggle style', action: () => {
            ed.style = ed.style === 'dashed' ? 'solid' : 'dashed';
            renderEdges(); pushHistory(); markDirty();
          } },
          { icon: 'trash', title: 'Delete edge', danger: true, action: () => {
            state.edges = state.edges.filter(x => x.id !== ed.id);
            state.selection.edge = null;
            renderEdges(); refreshInspector(); pushHistory(); markDirty();
          } }
        ];
      }
    }
  } else if (sel.nodes.size > 0) {
    const nodes = [...sel.nodes].map(id => state.nodes.find(n => n.id === id))
      .filter(Boolean).filter(n => !isNodeHiddenByCollapse(n));
    if (nodes.length) {
      const minX = Math.min(...nodes.map(n => n.x));
      const minY = Math.min(...nodes.map(n => n.y));
      const maxX = Math.max(...nodes.map(n => n.x + (n.width || 220)));
      const maxY = Math.max(...nodes.map(n => n.y + (n.height || 120)));
      bbox = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };

      const allUnstacked = nodes.length >= 2 && nodes.every(n => !n.group_id);
      const anyStacked = nodes.some(n => n.group_id);
      const allUnsectioned = nodes.length >= 2 && nodes.every(n => !n.section_id);
      const anySectioned = nodes.some(n => n.section_id);

      items = [{ icon: 'copy', title: 'Duplicate (⌥-drag)', action: duplicateSelectedNodes }];
      if (allUnstacked) items.push({ icon: 'stack-2', title: 'Stack (S)', action: stackSelectedNodes });
      if (anyStacked) items.push({ icon: 'stack-pop', title: 'Unstack (⇧S)', action: unstackSelectedNodes });
      if (allUnsectioned) items.push({ icon: 'border-all', title: 'Group (G)', action: sectionSelectedNodes });
      if (anySectioned) items.push({ icon: 'border-none', title: 'Ungroup (⇧G)', action: unsectionSelectedNodes });
      items.push({ icon: 'trash', title: 'Delete (⌫)', danger: true, action: deleteSelection });
    }
  }

  if (!items.length || !bbox) { qa.hidden = true; return; }

  qa.innerHTML = items.map((it, i) =>
    `<button class="qa-btn ${it.danger ? 'is-danger' : ''}" data-idx="${i}" type="button" title="${escape(it.title)}" aria-label="${escape(it.title)}"><i class="ti ti-${it.icon}" aria-hidden="true"></i></button>`
  ).join('');
  qa.querySelectorAll('.qa-btn').forEach(btn => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const idx = +btn.dataset.idx;
      const it = items[idx];
      if (it && typeof it.action === 'function') it.action();
    });
  });

  // position above bbox top-center, in viewport coords
  const cx = bbox.x + bbox.w / 2;
  const cy = bbox.y;
  const vpRect = refs.canvasViewport.getBoundingClientRect();
  const vpX = cx * state.view.scale + state.view.x;
  const vpY = cy * state.view.scale + state.view.y;
  qa.style.left = (vpRect.left + vpX) + 'px';
  qa.style.top = (vpRect.top + vpY - 4) + 'px';
  qa.hidden = false;
}

function refreshInspector() {
  // Update toolbar multi-delete button
  const n = state.selection.nodes.size;
  if (n > 1) {
    refs.multiDeleteBtn.hidden = false;
    refs.multiDeleteCount.textContent = String(n);
  } else {
    refs.multiDeleteBtn.hidden = true;
    refs.multiDeleteCount.textContent = '';
  }

  // Stack / Unstack and Group / Ungroup toolbar visibility
  const selectedNodes = [...state.selection.nodes].map(id => state.nodes.find(x => x.id === id)).filter(Boolean);
  const unstacked = selectedNodes.filter(x => !x.group_id);
  const stacked = selectedNodes.filter(x => x.group_id);
  if (selectedNodes.length >= 2 && unstacked.length === selectedNodes.length) {
    refs.stackBtn.hidden = false;
    refs.stackCount.textContent = String(selectedNodes.length);
  } else {
    refs.stackBtn.hidden = true;
  }
  refs.unstackBtn.hidden = stacked.length === 0;

  const unsectioned = selectedNodes.filter(x => !x.section_id);
  const sectioned = selectedNodes.filter(x => x.section_id);
  if (selectedNodes.length >= 2 && unsectioned.length === selectedNodes.length) {
    refs.sectionBtn.hidden = false;
    refs.sectionCount.textContent = String(selectedNodes.length);
  } else {
    refs.sectionBtn.hidden = true;
  }
  refs.unsectionBtn.hidden = sectioned.length === 0;
  renderQuickActions();

  if (state.selection.edge) {
    const e = state.edges.find(x => x.id === state.selection.edge);
    if (e) renderInspectorEdge(e); else renderInspectorEmpty();
  } else if (n === 1) {
    const id = [...state.selection.nodes][0];
    const node = state.nodes.find(x => x.id === id);
    if (node) renderInspectorNode(node); else renderInspectorEmpty();
  } else {
    // 0 or many selected — no inspector content (toolbar handles bulk action)
    renderInspectorEmpty();
  }
}

// Compat shim: many callers do selectItem(kind, id) for single select.
function selectItem(kind, id) {
  if (kind === 'node') {
    setNodeSelection([id]);
  } else if (kind === 'edge') {
    clearSelection();
    state.selection.edge = id;
  } else {
    clearSelection();
  }
  applySelectionClasses();
  renderEdges();
  refreshInspector();
}

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, [contenteditable]')) return;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (state.selection.nodes.size || state.selection.edge) {
      e.preventDefault();
      deleteSelection();
    }
  }
  if (e.key === 'Escape') {
    if (!ctxMenu.hidden) hideContextMenu();
    else if (refs.modalRoot.hidden === false) closeModal();
    else selectItem(null, null);
  }
  if (e.key === 'v' || e.key === 'V') { e.preventDefault(); setTool('select'); }
  if (e.key === 'h' || e.key === 'H') { e.preventDefault(); setTool('hand'); }
  if (e.key === 's' || e.key === 'S') {
    e.preventDefault();
    if (e.shiftKey) unstackSelectedNodes();
    else stackSelectedNodes();
  }
  if (e.key === 'g' || e.key === 'G') {
    e.preventDefault();
    if (e.shiftKey) unsectionSelectedNodes();
    else sectionSelectedNodes();
  }
});

function deleteSelection() {
  const nodeIds = state.selection.nodes;
  const edgeId = state.selection.edge;
  if (!nodeIds.size && !edgeId) return;
  if (nodeIds.size) {
    const ids = new Set(nodeIds);
    state.nodes = state.nodes.filter(n => !ids.has(n.id));
    state.edges = state.edges.filter(e => !ids.has(e.from_node_id) && !ids.has(e.to_node_id));
    // drop any sections that no longer have members
    const usedSections = new Set();
    state.nodes.forEach(n => { if (n.section_id) usedSections.add(n.section_id); });
    state.sections = state.sections.filter(s => usedSections.has(s.id));
  }
  if (edgeId) {
    state.edges = state.edges.filter(e => e.id !== edgeId);
  }
  clearSelection();
  renderCanvas();
  refreshInspector();
  pushHistory();
  markDirty();
}

/* ============================================================
   INSPECTOR
   ============================================================ */
refs.inspectorClose.addEventListener('click', () => {
  selectItem(null, null);
});

function renderInspectorEmpty() {
  refs.inspector.hidden = true;
}

function renderInspectorNode(node) {
  refs.inspector.hidden = false;
  refs.inspectorEyebrow.innerHTML = `<span class="entity-pill" data-color="${node.color || 'neutral'}">${escape(node.template_key || 'custom')}</span><span>node</span>`;
  refs.inspectorTitle.textContent = node.label;

  const data = node.data || {};
  const fields = data.fields || [];
  const caps = data.capabilities || [];

  let body = '';
  body += `
    <section class="inspector-section">
      <span class="inspector-section-label">label</span>
      <input class="input-text" id="inspLabel" value="${escape(node.label)}" />
    </section>
    <section class="inspector-section">
      <span class="inspector-section-label">color</span>
      <div class="color-row">
        ${COLORS.map(c => `<button class="color-swatch ${node.color === c ? 'is-active' : ''}" data-color="${c}" title="${COLOR_LABELS[c]}" type="button"></button>`).join('')}
      </div>
    </section>
    <section class="inspector-section">
      <span class="inspector-section-label">description</span>
      <textarea class="input-textarea" id="inspDesc" rows="3">${escape(data.short || data.description || '')}</textarea>
    </section>
  `;

  body += `
    <section class="inspector-section">
      <span class="inspector-section-label">fields <span id="fieldCount" style="opacity:0.7">(${fields.length})</span></span>
      <div class="list-editor" id="inspFields"></div>
    </section>
    <section class="inspector-section">
      <span class="inspector-section-label">capabilities <span id="capCount" style="opacity:0.7">(${caps.length})</span></span>
      <div class="list-editor" id="inspCaps"></div>
    </section>
    <section class="inspector-actions">
      <button class="btn btn-danger" id="inspDelete" type="button">Delete node</button>
    </section>
  `;

  refs.inspectorBody.innerHTML = body;

  // ensure node.data exists with arrays we can mutate
  node.data = node.data || {};
  if (!Array.isArray(node.data.fields)) node.data.fields = fields.map(f => ({ ...f }));
  if (!Array.isArray(node.data.capabilities)) node.data.capabilities = [...caps];

  const onListChange = () => {
    const fc = document.getElementById('fieldCount');
    const cc = document.getElementById('capCount');
    if (fc) fc.textContent = `(${node.data.fields.length})`;
    if (cc) cc.textContent = `(${node.data.capabilities.length})`;
    // update the canvas node's stat row in place
    const cardMeta = refs.canvasNodes.querySelector(`.flow-node[data-node-id="${node.id}"] .flow-node-meta`);
    if (cardMeta) {
      const stats = cardMeta.querySelectorAll('.flow-node-stat');
      if (stats[0]) stats[0].textContent = `${node.data.fields.length} fields`;
      if (stats[1]) stats[1].textContent = `${node.data.capabilities.length} capabilities`;
    }
    pushHistoryDebounced();
    markDirty();
  };

  renderListEditor($('#inspFields'), node.data.fields, 'field', onListChange);
  renderListEditor($('#inspCaps'), node.data.capabilities, 'capability', onListChange);

  $('#inspLabel').addEventListener('input', (e) => {
    node.label = e.target.value;
    refs.inspectorTitle.textContent = node.label;
    const el = refs.canvasNodes.querySelector(`.flow-node[data-node-id="${node.id}"] .flow-node-label > span`);
    if (el) el.textContent = node.label;
    pushHistoryDebounced();
    markDirty();
  });
  $('#inspDesc').addEventListener('input', (e) => {
    node.data = node.data || {};
    node.data.short = e.target.value;
    const el = refs.canvasNodes.querySelector(`.flow-node[data-node-id="${node.id}"] .flow-node-desc`);
    if (el) el.textContent = node.data.short;
    pushHistoryDebounced();
    markDirty();
  });
  refs.inspectorBody.querySelectorAll('.color-swatch').forEach(s => {
    s.addEventListener('click', () => {
      node.color = s.dataset.color;
      const el = refs.canvasNodes.querySelector(`.flow-node[data-node-id="${node.id}"]`);
      if (el) el.dataset.color = node.color;
      refs.inspectorBody.querySelectorAll('.color-swatch').forEach(b => b.classList.toggle('is-active', b.dataset.color === node.color));
      refs.inspectorEyebrow.querySelector('.entity-pill').setAttribute('data-color', node.color);
      pushHistory();
      markDirty();
    });
  });
  $('#inspDelete').addEventListener('click', () => deleteSelection());
}

function renderInspectorEdge(edge) {
  refs.inspector.hidden = false;
  const fromNode = state.nodes.find(n => n.id === edge.from_node_id);
  const toNode = state.nodes.find(n => n.id === edge.to_node_id);
  refs.inspectorEyebrow.innerHTML = '<span>edge</span>';
  refs.inspectorTitle.textContent = `${fromNode ? fromNode.label : '?'} → ${toNode ? toNode.label : '?'}`;

  refs.inspectorBody.innerHTML = `
    <section class="inspector-section">
      <span class="inspector-section-label">label</span>
      <input class="input-text" id="edgeLabel" value="${escape(edge.label || '')}" placeholder="optional" />
    </section>
    <section class="inspector-section">
      <span class="inspector-section-label">style</span>
      <div class="color-row">
        <button class="btn ${edge.style === 'solid' ? 'btn-primary' : ''}" data-style="solid" type="button">Solid</button>
        <button class="btn ${edge.style === 'dashed' ? 'btn-primary' : ''}" data-style="dashed" type="button">Dashed</button>
      </div>
    </section>
    <section class="inspector-actions">
      <button class="btn btn-danger" id="inspDeleteEdge" type="button">Delete edge</button>
    </section>
  `;

  $('#edgeLabel').addEventListener('input', (e) => {
    edge.label = e.target.value || null;
    renderEdges();
    pushHistoryDebounced();
    markDirty();
  });
  refs.inspectorBody.querySelectorAll('[data-style]').forEach(b => {
    b.addEventListener('click', () => {
      edge.style = b.dataset.style;
      refs.inspectorBody.querySelectorAll('[data-style]').forEach(x => x.classList.toggle('btn-primary', x.dataset.style === edge.style));
      renderEdges();
      pushHistory();
      markDirty();
    });
  });
  $('#inspDeleteEdge').addEventListener('click', () => deleteSelection());
}

/* ============================================================
   ENTITY EDITOR MODAL
   Reusable editor for templates AND for editing nodes' data.
   ============================================================ */
function openEntityEditor(template) {
  const isNew = !template;
  const draft = {
    name: template ? template.name : '',
    color: template ? template.color || 'neutral' : 'neutral',
    description: template && template.data ? (template.data.description || template.data.short || '') : '',
    short: template && template.data ? (template.data.short || '') : '',
    fields: template && template.data && Array.isArray(template.data.fields) ? template.data.fields.map(f => ({ ...f })) : [],
    capabilities: template && template.data && Array.isArray(template.data.capabilities) ? [...template.data.capabilities] : []
  };

  const body = `
    <form class="modal-form" id="entityForm">
      <div class="ai-control" id="aiControl">
        <button class="ai-toggle" id="aiToggle" type="button">
          <span class="ai-spark" aria-hidden="true"></span>
          <span>Generate with AI</span>
        </button>
      </div>
      <div class="field-input-row">
        <label class="field-label">Name</label>
        <input class="input-text" id="entName" value="${escape(draft.name)}" placeholder="e.g. Account, Webhook, Payment" />
      </div>
      <div class="field-input-row">
        <label class="field-label">Color</label>
        <div class="color-row" id="entColor">
          ${COLORS.map(c => `<button class="color-swatch ${c === draft.color ? 'is-active' : ''}" data-color="${c}" title="${COLOR_LABELS[c]}" type="button"></button>`).join('')}
        </div>
      </div>
      <div class="field-input-row">
        <label class="field-label">Short description (one line)</label>
        <input class="input-text" id="entShort" value="${escape(draft.short)}" placeholder="A user identity. Fully functional on its own." />
      </div>
      <div class="field-input-row">
        <label class="field-label">Long description (optional)</label>
        <textarea class="input-textarea" id="entDesc" rows="2">${escape(draft.description)}</textarea>
      </div>
      <div class="field-input-row">
        <label class="field-label">Fields</label>
        <div class="list-editor" id="entFields"></div>
      </div>
      <div class="field-input-row">
        <label class="field-label">Capabilities</label>
        <div class="list-editor" id="entCaps"></div>
      </div>
    </form>
  `;

  const footer = `
    ${template ? '<button class="btn btn-danger" id="entDelete" type="button">Delete</button>' : ''}
    <span style="flex:1"></span>
    <button class="btn btn-ghost" data-close-modal type="button">Cancel</button>
    <button class="btn btn-primary" id="entSave" type="button">${isNew ? 'Create' : 'Save'}</button>
  `;

  openModal(isNew ? 'New entity' : 'Edit entity', body, footer);
  refs.modalRoot.querySelector('.modal-shell').classList.add('is-wide');

  // color swatches
  refs.modalBody.querySelectorAll('#entColor .color-swatch').forEach(b => {
    b.addEventListener('click', () => {
      draft.color = b.dataset.color;
      refs.modalBody.querySelectorAll('#entColor .color-swatch').forEach(x => x.classList.toggle('is-active', x.dataset.color === draft.color));
    });
  });

  // field/capability editors
  renderListEditor($('#entFields'), draft.fields, 'field', () => {});
  renderListEditor($('#entCaps'), draft.capabilities, 'capability', () => {});

  // AI generation — two-state control
  const aiControl = $('#aiControl');
  const collapseAi = () => {
    aiControl.innerHTML = `
      <button class="ai-toggle" id="aiToggle" type="button">
        <span class="ai-spark" aria-hidden="true"></span>
        <span>Generate with AI</span>
      </button>`;
    $('#aiToggle').addEventListener('click', expandAi);
  };
  const expandAi = () => {
    aiControl.innerHTML = `
      <div class="ai-form">
        <textarea class="input-textarea" id="aiPrompt" placeholder="e.g. A subscription plan with monthly billing, trial periods, cancellation, and usage limits"></textarea>
        <div class="ai-form-actions">
          <button class="btn" id="aiCancel" type="button">Cancel</button>
          <button class="btn btn-primary" id="aiGenerate" type="button">Generate</button>
        </div>
      </div>`;
    $('#aiPrompt').focus();
    $('#aiCancel').addEventListener('click', collapseAi);
    $('#aiGenerate').addEventListener('click', runAi);
  };
  const runAi = async () => {
    const prompt = $('#aiPrompt').value.trim();
    if (!prompt) { showToast('Describe the entity first', 'error'); $('#aiPrompt').focus(); return; }
    const btn = $('#aiGenerate');
    btn.disabled = true;
    btn.textContent = 'Generating…';
    try {
      const result = await api('/api/ai/generate-entity', {
        method: 'POST',
        body: {
          description: prompt,
          projectContext: state.activeProject ? `${state.activeProject.name}: ${state.activeProject.description || ''}`.trim() : null
        }
      });
      if (result.name) $('#entName').value = result.name;
      if (result.short) $('#entShort').value = result.short;
      if (result.description) $('#entDesc').value = result.description;
      if (result.color && COLORS.includes(result.color)) {
        draft.color = result.color;
        refs.modalBody.querySelectorAll('#entColor .color-swatch').forEach(x =>
          x.classList.toggle('is-active', x.dataset.color === draft.color));
      }
      if (Array.isArray(result.fields)) {
        draft.fields.length = 0;
        result.fields.forEach(f => draft.fields.push({ name: f.name || '', desc: f.desc || '' }));
        renderListEditor($('#entFields'), draft.fields, 'field', () => {});
      }
      if (Array.isArray(result.capabilities)) {
        draft.capabilities.length = 0;
        result.capabilities.forEach(c => { if (c) draft.capabilities.push(c); });
        renderListEditor($('#entCaps'), draft.capabilities, 'capability', () => {});
      }
      collapseAi();
      showToast('Drafted by AI — review and save', 'success');
    } catch (err) {
      showToast('Generation failed: ' + err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Generate';
    }
  };
  $('#aiToggle').addEventListener('click', expandAi);

  $('#entSave').addEventListener('click', async () => {
    const name = $('#entName').value.trim();
    if (!name) { showToast('Name required', 'error'); return; }
    const data = {
      description: $('#entDesc').value.trim(),
      short: $('#entShort').value.trim(),
      fields: draft.fields.filter(f => f.name && f.name.trim()),
      capabilities: draft.capabilities.filter(c => c && c.trim())
    };
    const body = { name, color: draft.color, data };
    try {
      if (isNew) {
        const created = await api(`/api/projects/${state.activeProject.id}/templates`, {
          method: 'POST', body: { ...body, template_key: name.toLowerCase().replace(/[^a-z0-9]+/g, '-') }
        });
        state.templates.push(created);
      } else {
        const updated = await api(`/api/templates/${template.id}`, { method: 'PUT', body });
        const idx = state.templates.findIndex(t => t.id === template.id);
        if (idx >= 0) state.templates[idx] = updated;
      }
      renderEntities();
      closeModal();
      showToast(isNew ? 'Entity created' : 'Entity saved', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  if (template) {
    $('#entDelete').addEventListener('click', () => {
      closeModal();
      deleteEntity(template.id);
    });
  }

  setTimeout(() => $('#entName') && $('#entName').focus(), 60);
}

/* ============================================================
   LIST EDITOR (shared by entity editor + node inspector)
   `kind` is 'field' (name + desc) or 'capability' (single text)
   ============================================================ */
function renderListEditor(container, list, kind, onChange) {
  const items = list.map((item, i) => {
    if (kind === 'field') {
      return `
        <div class="list-editor-row" data-idx="${i}">
          <input type="text" class="input-text input-name" data-key="name" placeholder="field_name" value="${escape(item.name || '')}" />
          <input type="text" class="input-text input-desc" data-key="desc" placeholder="description" value="${escape(item.desc || '')}" />
          <button class="row-remove" data-action="remove" type="button" aria-label="Remove">×</button>
        </div>`;
    } else {
      return `
        <div class="list-editor-row is-single" data-idx="${i}">
          <textarea class="input-textarea" rows="1" placeholder="capability text">${escape(item || '')}</textarea>
          <button class="row-remove" data-action="remove" type="button" aria-label="Remove">×</button>
        </div>`;
    }
  }).join('');

  container.innerHTML = items + `<button class="list-add-btn" data-action="add" type="button">+ Add ${kind}</button>`;

  container.querySelectorAll('.list-editor-row').forEach(row => {
    const idx = +row.dataset.idx;
    if (kind === 'field') {
      row.querySelectorAll('input').forEach(inp => {
        inp.addEventListener('input', () => {
          const key = inp.dataset.key;
          list[idx][key] = inp.value;
          onChange();
        });
      });
    } else {
      const ta = row.querySelector('textarea');
      const autoGrow = () => {
        ta.style.height = 'auto';
        ta.style.height = ta.scrollHeight + 'px';
      };
      ta.addEventListener('input', () => {
        list[idx] = ta.value;
        autoGrow();
        onChange();
      });
      // initial size after the textarea is in the DOM
      requestAnimationFrame(autoGrow);
    }
    row.querySelector('[data-action="remove"]').addEventListener('click', () => {
      list.splice(idx, 1);
      renderListEditor(container, list, kind, onChange);
      onChange();
    });
  });

  container.querySelector('[data-action="add"]').addEventListener('click', () => {
    list.push(kind === 'field' ? { name: '', desc: '' } : '');
    renderListEditor(container, list, kind, onChange);
    onChange();
    const newRow = container.querySelectorAll('.list-editor-row');
    if (newRow.length) {
      const lastInput = newRow[newRow.length - 1].querySelector('input, textarea');
      if (lastInput) lastInput.focus();
    }
  });
}

/* ============================================================
   ADD NODE MODAL
   ============================================================ */
refs.addNodeBtn.addEventListener('click', () => {
  if (!state.activeFlow) return;
  openAddNodeModal();
});

function openAddNodeModal() {
  const templates = state.templates;
  let body = '';
  if (templates.length) {
    body += `<div class="modal-divider">From template</div>`;
    body += `<div class="template-grid">`;
    templates.forEach(t => {
      const desc = (t.data && (t.data.short || t.data.description)) || '';
      body += `<button class="template-card" data-template-id="${t.id}" data-color="${t.color || 'neutral'}" type="button">
        <span class="template-card-name">${escape(t.name)}</span>
        ${desc ? `<span class="template-card-desc">${escape(desc.slice(0, 80))}</span>` : ''}
      </button>`;
    });
    body += `</div>`;
  }
  body += `<div class="modal-divider">${templates.length ? 'Or create custom' : 'Custom node'}</div>`;
  body += `
    <div class="field-input-row">
      <label class="field-label">Label</label>
      <input class="input-text" id="customNodeLabel" placeholder="e.g. Webhook" />
    </div>
    <div class="field-input-row">
      <label class="field-label">Color</label>
      <div class="color-row" id="customColorRow">
        ${COLORS.map((c, i) => `<button class="color-swatch ${i === 4 ? 'is-active' : ''}" data-color="${c}" type="button" title="${COLOR_LABELS[c]}"></button>`).join('')}
      </div>
    </div>
    <div class="field-input-row">
      <label class="field-label">Description (optional)</label>
      <textarea class="input-textarea" id="customNodeDesc" rows="2"></textarea>
    </div>
  `;

  openModal('Add node', body, `
    <button class="btn btn-ghost" data-close-modal type="button">Cancel</button>
    <button class="btn btn-primary" id="customNodeAdd" type="button">Add custom</button>
  `);

  refs.modalBody.querySelectorAll('.template-card').forEach(el => {
    el.addEventListener('click', () => {
      const tid = +el.dataset.templateId;
      const tmpl = state.templates.find(t => t.id === tid);
      if (!tmpl) return;
      addNodeFromTemplate(tmpl);
      closeModal();
    });
  });
  let selectedColor = 'neutral';
  refs.modalBody.querySelectorAll('#customColorRow .color-swatch').forEach(b => {
    b.addEventListener('click', () => {
      selectedColor = b.dataset.color;
      refs.modalBody.querySelectorAll('#customColorRow .color-swatch').forEach(x => x.classList.toggle('is-active', x.dataset.color === selectedColor));
    });
  });
  $('#customNodeAdd').addEventListener('click', () => {
    const label = $('#customNodeLabel').value.trim();
    if (!label) { showToast('Label required', 'error'); return; }
    const desc = $('#customNodeDesc').value.trim();
    addCustomNode(label, selectedColor, desc);
    closeModal();
  });
  setTimeout(() => $('#customNodeLabel') && $('#customNodeLabel').focus(), 80);
}

function addNodeFromTemplate(tmpl) {
  const center = canvasCenter();
  const node = {
    id: uid('n'),
    template_key: tmpl.template_key || tmpl.name,
    label: tmpl.name,
    color: tmpl.color || 'neutral',
    data: tmpl.data || {},
    x: center.x - 110,
    y: center.y - 60,
    width: 220,
    height: 120
  };
  state.nodes.push(node);
  renderCanvas();
  selectItem('node', node.id);
  pushHistory();
  markDirty();
}

function addCustomNode(label, color, desc) {
  const center = canvasCenter();
  const node = {
    id: uid('n'),
    template_key: null,
    label,
    color,
    data: desc ? { short: desc } : {},
    x: center.x - 110,
    y: center.y - 60,
    width: 220,
    height: 120
  };
  state.nodes.push(node);
  renderCanvas();
  selectItem('node', node.id);
  pushHistory();
  markDirty();
}

function canvasCenter() {
  const rect = refs.canvasViewport.getBoundingClientRect();
  return clientToCanvas(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

/* ============================================================
   MODAL
   ============================================================ */
function openModal(title, body, footer) {
  refs.modalTitle.textContent = title || '';
  refs.modalBody.innerHTML = body || '';
  refs.modalFoot.innerHTML = footer || '';
  refs.modalRoot.hidden = false;
}
function closeModal() {
  refs.modalRoot.hidden = true;
  refs.modalTitle.textContent = '';
  refs.modalBody.innerHTML = '';
  refs.modalFoot.innerHTML = '';
}

// Single delegated close handler — survives any modal content rebuild
refs.modalRoot.addEventListener('click', (e) => {
  if (e.target.closest('[data-close-modal]')) {
    e.preventDefault();
    closeModal();
  }
});

function openTextModal(title, label, initial, onSubmit) {
  openModal(title, `
    <div class="field-input-row">
      <label class="field-label">${escape(label)}</label>
      <input class="input-text" id="modalText" value="${escape(initial)}" />
    </div>
  `, `
    <button class="btn btn-ghost" data-close-modal type="button">Cancel</button>
    <button class="btn btn-primary" id="modalSubmit" type="button">Save</button>
  `);
  setTimeout(() => {
    const inp = $('#modalText');
    if (inp) { inp.focus(); inp.select(); }
  }, 60);
  const submit = async () => {
    const v = $('#modalText').value.trim();
    if (!v) { showToast('Required', 'error'); return; }
    try { await onSubmit(v); closeModal(); }
    catch (err) { showToast(err.message, 'error'); }
  };
  $('#modalSubmit').addEventListener('click', submit);
  $('#modalText').addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
}

function openConfirmModal(title, message, onConfirm) {
  openModal(title, `<div style="font-size:13px;color:var(--text-muted);line-height:1.5">${escape(message)}</div>`, `
    <button class="btn btn-ghost" data-close-modal type="button">Cancel</button>
    <button class="btn btn-danger" id="modalConfirm" type="button">Delete</button>
  `);
  $('#modalConfirm').addEventListener('click', async () => {
    try { await onConfirm(); closeModal(); }
    catch (err) { showToast(err.message, 'error'); }
  });
}

/* ============================================================
   UNDO / REDO
   Per-flow snapshot history. Snapshot at commit points (drag end,
   add/delete, color/style change) and debounced for text input.
   ============================================================ */
const HISTORY_LIMIT = 80;

function snapshotState() {
  return {
    nodes: state.nodes.map(n => ({
      ...n,
      data: n.data ? JSON.parse(JSON.stringify(n.data)) : null
    })),
    edges: state.edges.map(e => ({ ...e })),
    sections: state.sections.map(s => ({ ...s })),
    selection: { nodes: [...state.selection.nodes], edge: state.selection.edge }
  };
}

function pushHistory() {
  if (state.historyDebounce) { clearTimeout(state.historyDebounce); state.historyDebounce = null; }
  state.history = state.history.slice(0, state.historyIndex + 1);
  state.history.push(snapshotState());
  if (state.history.length > HISTORY_LIMIT) state.history.shift();
  state.historyIndex = state.history.length - 1;
  updateUndoRedoButtons();
}

function pushHistoryDebounced() {
  if (state.historyDebounce) clearTimeout(state.historyDebounce);
  state.historyDebounce = setTimeout(() => { state.historyDebounce = null; pushHistory(); }, 350);
}

function resetHistory() {
  state.history = [];
  state.historyIndex = -1;
  if (state.historyDebounce) { clearTimeout(state.historyDebounce); state.historyDebounce = null; }
  pushHistory();
}

function undo() {
  if (state.historyDebounce) { clearTimeout(state.historyDebounce); state.historyDebounce = null; pushHistory(); }
  if (state.historyIndex <= 0) return;
  state.historyIndex--;
  restoreSnapshot(state.history[state.historyIndex]);
  markDirty();
}

function redo() {
  if (state.historyIndex >= state.history.length - 1) return;
  state.historyIndex++;
  restoreSnapshot(state.history[state.historyIndex]);
  markDirty();
}

function restoreSnapshot(snap) {
  state.nodes = snap.nodes.map(n => ({ ...n, data: n.data ? JSON.parse(JSON.stringify(n.data)) : null }));
  state.edges = snap.edges.map(e => ({ ...e }));
  state.sections = (snap.sections || []).map(s => ({ ...s }));
  // restore selection — drop ids that no longer exist
  const nodeIds = new Set(state.nodes.map(n => n.id));
  const edgeIds = new Set(state.edges.map(e => e.id));
  state.selection.nodes = new Set((snap.selection.nodes || []).filter(id => nodeIds.has(id)));
  state.selection.edge = snap.selection.edge && edgeIds.has(snap.selection.edge) ? snap.selection.edge : null;
  renderCanvas();
  refreshInspector();
  updateUndoRedoButtons();
}

function updateUndoRedoButtons() {
  const noFlow = !state.activeFlow;
  refs.undoBtn.disabled = noFlow || state.historyIndex <= 0;
  refs.redoBtn.disabled = noFlow || state.historyIndex >= state.history.length - 1;
}

refs.undoBtn.addEventListener('click', undo);
refs.redoBtn.addEventListener('click', redo);

document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey)) return;
  const k = e.key.toLowerCase();
  if (k === 'z') {
    // skip native undo when target is an input — let browser handle text undo there
    if (e.target.matches('input, textarea, [contenteditable]')) return;
    e.preventDefault();
    if (e.shiftKey) redo(); else undo();
  } else if (k === 'y') {
    if (e.target.matches('input, textarea, [contenteditable]')) return;
    e.preventDefault();
    redo();
  }
});

/* ============================================================
   AUTO-SAVE
   ============================================================ */
function markDirty() {
  setSaveStatus('dirty');
  if (state.saveTimer) clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(persistGraph, 500);
}

async function persistGraph() {
  if (!state.activeFlow) return;
  if (state.saving) { state.pendingSave = true; return; }
  state.saving = true;
  setSaveStatus('saving');
  try {
    const body = {
      nodes: state.nodes.map(n => ({
        id: n.id,
        template_key: n.template_key,
        label: n.label,
        subtitle: n.subtitle || null,
        color: n.color,
        data: n.data,
        x: n.x, y: n.y,
        width: n.width, height: n.height,
        group_id: n.group_id || null,
        section_id: n.section_id || null,
        parent_id: n.parent_id || null
      })),
      edges: state.edges.map(e => ({
        id: e.id,
        from_node_id: e.from_node_id,
        to_node_id: e.to_node_id,
        label: e.label,
        style: e.style,
        from_side: e.from_side || null,
        to_side: e.to_side || null
      })),
      sections: state.sections.map(s => ({
        id: s.id,
        name: s.name || null,
        x: s.x, y: s.y, width: s.width, height: s.height,
        auto_size: s.auto_size !== false
      }))
    };
    await api(`/api/flows/${state.activeFlow.id}/graph`, { method: 'PUT', body });
    setSaveStatus('saved');
  } catch (err) {
    showToast('Save failed: ' + err.message, 'error');
    setSaveStatus('error');
  } finally {
    state.saving = false;
    if (state.pendingSave) {
      state.pendingSave = false;
      persistGraph();
    }
  }
}

function setSaveStatus(s) {
  refs.saveStatus.classList.remove('is-dirty', 'is-saving', 'is-saved', 'is-error');
  if (s === 'dirty') { refs.saveStatus.textContent = 'unsaved'; refs.saveStatus.classList.add('is-dirty'); }
  else if (s === 'saving') { refs.saveStatus.textContent = 'saving…'; refs.saveStatus.classList.add('is-saving'); }
  else if (s === 'saved') {
    refs.saveStatus.textContent = 'saved';
    refs.saveStatus.classList.add('is-saved');
    setTimeout(() => { if (refs.saveStatus.textContent === 'saved') refs.saveStatus.textContent = ''; }, 1400);
  }
  else if (s === 'error') { refs.saveStatus.textContent = 'error'; }
  else refs.saveStatus.textContent = '';
}

window.addEventListener('beforeunload', (e) => {
  if (state.saveTimer) {
    // try a synchronous best-effort flush
    persistGraph();
  }
});

/* ============================================================
   EDGE HOVER CONTROLS
   T (edit label) · style toggle (icon reflects current style) ·
   trash (delete). Appears when hovering an edge or the controls
   themselves; hides 250ms after leaving both.
   ============================================================ */
function showEdgeControls(edgeId) {
  if (state.editingEdgeId) return;
  cancelEdgeHide();
  const edge = state.edges.find(e => e.id === edgeId);
  if (!edge) return;
  state.hoverEdgeId = edgeId;
  // refresh icons to match current style
  const btns = refs.edgeControls.querySelectorAll('.ec-btn');
  if (btns[0]) btns[0].innerHTML = ICON_T;
  if (btns[1]) btns[1].innerHTML = edge.style === 'dashed' ? ICON_LINE_DASHED : ICON_LINE_SOLID;
  if (btns[2]) btns[2].innerHTML = ICON_TRASH;
  refs.edgeControls.hidden = false;
  repositionEdgeControls(edge);
}

function repositionEdgeControls(edge) {
  const from = state.nodes.find(n => n.id === edge.from_node_id);
  const to = state.nodes.find(n => n.id === edge.to_node_id);
  if (!from || !to) return;
  const geo = calcEdgeGeo(from, to, edge.from_side, edge.to_side);
  const vpMidX = geo.midX * state.view.scale + state.view.x;
  const vpMidY = geo.midY * state.view.scale + state.view.y;
  refs.edgeControls.style.left = vpMidX + 'px';
  refs.edgeControls.style.top = (vpMidY - 22) + 'px';
  // endpoint handles
  const fromX = geo.sx * state.view.scale + state.view.x;
  const fromY = geo.sy * state.view.scale + state.view.y;
  const toX = geo.ex * state.view.scale + state.view.x;
  const toY = geo.ey * state.view.scale + state.view.y;
  refs.edgeFromHandle.style.left = fromX + 'px';
  refs.edgeFromHandle.style.top = fromY + 'px';
  refs.edgeToHandle.style.left = toX + 'px';
  refs.edgeToHandle.style.top = toY + 'px';
  refs.edgeFromHandle.hidden = false;
  refs.edgeToHandle.hidden = false;
  refs.edgeFromHandle.dataset.edgeId = edge.id;
  refs.edgeToHandle.dataset.edgeId = edge.id;
}

function hideEdgeControls() {
  refs.edgeControls.hidden = true;
  refs.edgeFromHandle.hidden = true;
  refs.edgeToHandle.hidden = true;
  state.hoverEdgeId = null;
}

function scheduleHideEdgeControls() {
  cancelEdgeHide();
  state.edgeHideTimer = setTimeout(() => {
    state.edgeHideTimer = null;
    hideEdgeControls();
  }, 600);
}

function cancelEdgeHide() {
  if (state.edgeHideTimer) {
    clearTimeout(state.edgeHideTimer);
    state.edgeHideTimer = null;
  }
}

refs.edgeControls.addEventListener('mouseenter', cancelEdgeHide);
refs.edgeControls.addEventListener('mouseleave', scheduleHideEdgeControls);
refs.edgeFromHandle.addEventListener('mouseenter', cancelEdgeHide);
refs.edgeFromHandle.addEventListener('mouseleave', scheduleHideEdgeControls);
refs.edgeToHandle.addEventListener('mouseenter', cancelEdgeHide);
refs.edgeToHandle.addEventListener('mouseleave', scheduleHideEdgeControls);
refs.edgeFromHandle.addEventListener('mousedown', (e) => startEndpointDrag(e, 'from'));
refs.edgeToHandle.addEventListener('mousedown', (e) => startEndpointDrag(e, 'to'));

function startEndpointDrag(e, which) {
  e.preventDefault();
  e.stopPropagation();
  const edgeId = state.hoverEdgeId;
  if (!edgeId) return;
  const edge = state.edges.find(x => x.id === edgeId);
  if (!edge) return;
  const fixedNodeId = which === 'from' ? edge.to_node_id : edge.from_node_id;
  const fixedNode = state.nodes.find(n => n.id === fixedNodeId);
  if (!fixedNode) return;

  refs.edgeControls.hidden = true;
  refs.edgeFromHandle.hidden = true;
  refs.edgeToHandle.hidden = true;
  refs.canvasViewport.classList.add('is-connecting');

  let targetEl = null;
  let targetNodeId = null;

  function move(ev) {
    const cur = clientToCanvas(ev.clientX, ev.clientY);
    drawPreviewEdge(fixedNode, cur);
    if (targetEl) targetEl.classList.remove('is-target');
    const hovered = document.elementFromPoint(ev.clientX, ev.clientY);
    const nodeEl = hovered ? hovered.closest('.flow-node') : null;
    if (nodeEl && nodeEl.dataset.nodeId !== fixedNodeId) {
      targetEl = nodeEl;
      targetEl.classList.add('is-target');
      targetNodeId = nodeEl.dataset.nodeId;
    } else {
      targetEl = null;
      targetNodeId = null;
    }
  }
  function up() {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    refs.canvasOverlay.innerHTML = '';
    refs.canvasViewport.classList.remove('is-connecting');
    if (targetEl) targetEl.classList.remove('is-target');
    if (targetNodeId) {
      if (which === 'from') edge.from_node_id = targetNodeId;
      else edge.to_node_id = targetNodeId;
      renderEdges();
      pushHistory();
      markDirty();
    }
    state.hoverEdgeId = null;
  }
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

refs.edgeControls.querySelector('[data-act="text"]').addEventListener('click', (e) => {
  e.stopPropagation();
  const id = state.hoverEdgeId;
  if (!id) return;
  startEditEdgeLabel(id);
});

refs.edgeControls.querySelector('[data-act="style"]').addEventListener('click', (e) => {
  e.stopPropagation();
  const edge = state.edges.find(x => x.id === state.hoverEdgeId);
  if (!edge) return;
  edge.style = edge.style === 'dashed' ? 'solid' : 'dashed';
  renderEdges();
  // re-set icon (mouseenter on new path will re-call showEdgeControls but ensure now)
  const btns = refs.edgeControls.querySelectorAll('.ec-btn');
  btns[1].innerHTML = edge.style === 'dashed' ? ICON_LINE_DASHED : ICON_LINE_SOLID;
  pushHistory();
  markDirty();
});

refs.edgeControls.querySelector('[data-act="delete"]').addEventListener('click', (e) => {
  e.stopPropagation();
  const id = state.hoverEdgeId;
  if (!id) return;
  state.edges = state.edges.filter(x => x.id !== id);
  if (state.selection.edge === id) {
    state.selection.edge = null;
    refreshInspector();
  }
  hideEdgeControls();
  renderEdges();
  pushHistory();
  markDirty();
});

/* inline label edit */
function repositionEdgeLabelInput(edge) {
  const from = state.nodes.find(n => n.id === edge.from_node_id);
  const to = state.nodes.find(n => n.id === edge.to_node_id);
  if (!from || !to) return;
  const geo = calcEdgeGeo(from, to, edge.from_side, edge.to_side);
  const vpX = geo.midX * state.view.scale + state.view.x;
  const vpY = geo.midY * state.view.scale + state.view.y;
  refs.edgeLabelInput.style.left = vpX + 'px';
  refs.edgeLabelInput.style.top = vpY + 'px';
}

function startEditEdgeLabel(edgeId) {
  const edge = state.edges.find(e => e.id === edgeId);
  if (!edge) return;
  state.editingEdgeId = edgeId;
  refs.edgeControls.hidden = true;
  const inp = refs.edgeLabelInput;
  inp.value = edge.label || '';
  inp.hidden = false;
  repositionEdgeLabelInput(edge);
  inp.focus();
  inp.select();

  const commit = () => {
    if (state.editingEdgeId !== edgeId) return;
    const newLabel = inp.value.trim() || null;
    if (newLabel !== edge.label) {
      edge.label = newLabel;
      renderEdges();
      pushHistory();
      markDirty();
    }
    cleanup();
  };
  const cancel = () => { cleanup(); };
  const cleanup = () => {
    inp.hidden = true;
    state.editingEdgeId = null;
    inp.removeEventListener('keydown', onKey);
    inp.removeEventListener('blur', commit);
    document.removeEventListener('mousedown', onDocMouseDown, true);
  };
  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(); }
    else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
  };
  // Capture-phase doc listener — fires before canvas mousedown so an
  // outside click commits the edit even though the canvas calls
  // preventDefault (which would otherwise suppress blur).
  const onDocMouseDown = (e) => {
    if (!inp.contains(e.target)) commit();
  };
  inp.addEventListener('keydown', onKey);
  inp.addEventListener('blur', commit);
  document.addEventListener('mousedown', onDocMouseDown, true);
}

/* ============================================================
   URL ROUTING
   /p/<projectSlug>/f/<flowSlug>  → both selected
   /p/<projectSlug>               → just project
   /                              → default (first project, first flow)
   ============================================================ */
function parsePath(path) {
  const m = (path || window.location.pathname).match(/^\/p\/([a-z0-9]{1,16})(?:\/f\/([a-z0-9]{1,16}))?\/?$/i);
  if (m) return { projectSlug: m[1], flowSlug: m[2] || null };
  return { projectSlug: null, flowSlug: null };
}

function urlForState() {
  if (state.activeProject && state.activeFlow) return `/p/${state.activeProject.slug}/f/${state.activeFlow.slug}`;
  if (state.activeProject) return `/p/${state.activeProject.slug}`;
  return '/';
}

function syncUrl() {
  if (state.suppressUrlUpdate) return;
  const target = urlForState();
  if (window.location.pathname !== target) {
    history.pushState({}, '', target);
  }
}

window.addEventListener('popstate', async () => {
  const { projectSlug, flowSlug } = parsePath();
  state.suppressUrlUpdate = true;
  try {
    if (projectSlug) {
      const project = state.projects.find(p => p.slug === projectSlug);
      if (project) {
        if (!state.activeProject || state.activeProject.id !== project.id) {
          state.desiredFlowSlug = flowSlug;
          await selectProjectInternal(project.id);
        } else if (flowSlug) {
          const flow = state.flows.find(f => f.slug === flowSlug);
          if (flow && (!state.activeFlow || state.activeFlow.id !== flow.id)) {
            await selectFlow(flow.id);
          }
        }
      }
    }
  } finally {
    state.suppressUrlUpdate = false;
  }
});

// thin wrapper so popstate can call selectProject without triggering pushState
async function selectProjectInternal(id) { return selectProject(id); }

/* ============================================================
   BOOT
   ============================================================ */
/* ============================================================
   PANEL RESIZE
   Drag the inner edge of the inspector or chat panel to resize.
   Width persists in localStorage and is applied via CSS variables.
   ============================================================ */
function applyStoredWidths() {
  const ins = parseInt(localStorage.getItem('flowkit-inspector-w') || '0', 10);
  if (ins) document.documentElement.style.setProperty('--inspector-w', ins + 'px');
  const ch = parseInt(localStorage.getItem('flowkit-chat-w') || '0', 10);
  if (ch) document.documentElement.style.setProperty('--chat-w', ch + 'px');
}

function initPanelResize() {
  document.querySelectorAll('.resize-handle').forEach(handle => {
    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const which = handle.dataset.resize;
      const cssVar = which === 'chat' ? '--chat-w' : '--inspector-w';
      const storeKey = which === 'chat' ? 'flowkit-chat-w' : 'flowkit-inspector-w';
      const min = which === 'chat' ? 320 : 280;
      const max = 720;
      // current width (use computed style on the panel since the var may not be set yet)
      const panel = which === 'chat' ? refs.chatPanel : refs.inspector;
      const startW = panel ? panel.getBoundingClientRect().width : (which === 'chat' ? 420 : 360);
      const startX = e.clientX;
      handle.classList.add('is-active');
      document.body.classList.add('is-resizing');
      function move(ev) {
        const dx = startX - ev.clientX; // dragging left grows the right-side panel
        const w = Math.max(min, Math.min(max, startW + dx));
        document.documentElement.style.setProperty(cssVar, w + 'px');
      }
      function up() {
        handle.classList.remove('is-active');
        document.body.classList.remove('is-resizing');
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        const final = parseInt(getComputedStyle(document.documentElement).getPropertyValue(cssVar), 10);
        if (final) localStorage.setItem(storeKey, final);
      }
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
  });
}

async function init() {
  applyStoredWidths();
  initPanelResize();
  initTheme();
  initFlowReorder();
  initEntityReorder();
  // restore field-refs toggle visual
  if (state.showFieldRefs) {
    const btn = refs.canvasTools.querySelector('[data-toggle="fieldRefs"]');
    if (btn) {
      btn.classList.add('is-active');
      btn.setAttribute('aria-pressed', 'true');
    }
  }
  const { projectSlug, flowSlug } = parsePath();
  state.desiredProjectSlug = projectSlug;
  state.desiredFlowSlug = flowSlug;
  // initial URL: replace so we don't add an extra history entry on first navigation
  state.suppressUrlUpdate = true;
  try {
    await loadProjects();
  } catch (err) {
    showToast('Failed to load: ' + err.message, 'error');
  }
  state.suppressUrlUpdate = false;
  // replace URL with the resolved state so the bar reflects what's actually selected
  history.replaceState({}, '', urlForState());
}

init();
