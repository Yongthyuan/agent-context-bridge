const $ = (id) => document.getElementById(id);

async function api(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
}

function renderList(id, rows, render) {
  const node = $(id);
  node.innerHTML = "";
  if (!rows.length) {
    node.append(Object.assign(document.createElement("p"), { className: "muted", textContent: "No entries" }));
    return;
  }
  for (const row of rows) {
    const item = document.createElement("div");
    item.className = "item";
    item.textContent = render(row);
    node.append(item);
  }
}

async function refresh() {
  const [agents, packs, sessions, timeline, sync, protocol, policy, team, remote, collab] = await Promise.all([
    api("/api/agents"),
    api("/api/registry/packs"),
    api("/api/sessions"),
    api("/api/timeline?limit=20"),
    api("/api/sync/status"),
    api("/api/protocol"),
    api("/api/policy/check?action=remote.push&agent=codex"),
    api("/api/team/audit"),
    api("/api/remote/status"),
    api("/api/collab/status"),
  ]);
  renderList("agents", agents.agents, (agent) => `${agent.displayPrefix} ${agent.displayName}`);
  renderList("packs", packs.packs, (pack) => `${pack.id} - ${pack.display_name}`);
  renderList("status", [
    `protocol ${protocol.protocol_version}`,
    `remote.push ${policy.allowed ? "allowed" : "denied"}`,
    `team ledger ${team.valid ? "valid" : "invalid"} (${team.entries} entries)`,
    `remote ${remote.enabled ? "enabled" : "disabled"} (${remote.bundle_count} bundles)`,
    `collab ${collab.mode} owner=${collab.owner} phase=${collab.phase}`,
  ], (entry) => entry);
  renderList("sessions", sessions.sessions, (session) => `${session.source_agent}:${session.id} ${session.title}`);
  renderList("timeline", timeline.timeline, (entry) => `${entry.source_agent}:${entry.session_id} ${entry.canonical_op} ${entry.summary}`);
  document.body.dataset.hookCoverage = sync.hook_coverage;
}

async function runSearch() {
  const query = encodeURIComponent($("query").value);
  const payload = await api(`/api/search?q=${query}&limit=20`);
  renderList("results", payload.results, (result) => `${result.source_agent}:${result.session_id} ${result.canonical_op} ${result.snippet}`);
}

$("refresh").addEventListener("click", refresh);
$("search").addEventListener("click", runSearch);
await refresh();
await runSearch();
