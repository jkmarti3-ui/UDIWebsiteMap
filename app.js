/* ============================================================
   app.js - main application: state, init, events, sync, export
   ============================================================ */

// ---------- STATE ----------
const state = {
  AUDIT: JSON.parse(localStorage.getItem("udi-audit-v3") || "{}"),
  SHEET_URL: localStorage.getItem("udi-sheet-url") || "",
  rawData: null,
  rootNode: null,
  selectedNode: null,
  svg: null,
  gMain: null,
  treeLayout: null,
  zoomBehavior: null,
  currentTransform: null
};

// ---------- INIT ----------

async function init() {
  document.getElementById("loading").style.display = "block";
  document.getElementById("tree-svg").style.display = "none";

  let urls = [...BUILTIN_URLS];
  let source = "built-in data";

  if (state.SHEET_URL) {
    try {
      const fetched = await fetchFromSheet(state.SHEET_URL);
      if (fetched && fetched.length > 0) {
        urls = fetched;
        source = "Google Sheet · " + new Date().toLocaleTimeString();
      }
    } catch (e) {
      console.warn("Sheet fetch failed, using built-in", e);
      source = "built-in (sheet unreachable)";
    }
  }

  document.getElementById("url-count").textContent = urls.length;
  document.getElementById("data-source").textContent = source;
  state.rawData = urls;
  state.rootNode = d3.hierarchy(buildTree(urls));

  // Collapse everything beyond root
  if (state.rootNode.children) state.rootNode.children.forEach(collapse);

  setupSvg(state);
  update(state, state.rootNode);
  refreshStats();

  document.getElementById("loading").style.display = "none";
  document.getElementById("tree-svg").style.display = "block";
  setTimeout(() => centerView(state, 0), 50);
}

async function fetchFromSheet(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error("Fetch failed");
  const text = await resp.text();
  const lines = text.split(/\r?\n/);
  const urls = [];
  lines.forEach((line, idx) => {
    if (idx === 0 && /url/i.test(line)) return;
    let val = line.split(",")[0].trim().replace(/^"|"$/g, "").trim();
    if (val && val.startsWith("http")) urls.push(val);
  });
  return urls;
}

// ---------- SIDEBAR ----------

function showDetail(d) {
  document.getElementById("empty").style.display = "none";
  document.getElementById("detail").classList.add("show");
  document.getElementById("d-name").textContent = d.data.name;

  const kids = (d.children || d._children || []).length;
  const total = leafCount(d);
  let sub;
  if (d.depth === 0) sub = total + " pages total";
  else if (kids === 0) sub = "Individual page";
  else if (kids === total) sub = kids + " sub-pages";
  else sub = kids + " sub-pages · " + total + " total";
  document.getElementById("d-sub").textContent = sub;

  const urlEl = document.getElementById("d-url");
  if (d.data.url) {
    urlEl.innerHTML = `<a href="${d.data.url}" target="_blank" rel="noopener">${d.data.url}</a>`;
  } else {
    urlEl.textContent = "Section — no direct URL";
  }

  const data = state.AUDIT[nodeKey(d)] || { status: null, notes: "" };
  document.getElementById("d-notes").value = data.notes;
  document.querySelectorAll(".status-chip").forEach(c =>
    c.classList.toggle("active", c.dataset.status === data.status)
  );
  document.getElementById("open-page").style.display = d.data.url ? "inline-flex" : "none";
}

// Expose to tree.js
window.showDetail = showDetail;

function refreshStats() {
  const counts = { keep: 0, revise: 0, merge: 0, remove: 0 };
  Object.values(state.AUDIT).forEach(d => { if (d.status) counts[d.status]++; });
  document.getElementById("stat-total").textContent = state.rawData ? state.rawData.length : 0;
  document.getElementById("stat-keep").textContent = counts.keep;
  document.getElementById("stat-revise").textContent = counts.revise;
  document.getElementById("stat-merge").textContent = counts.merge;
  document.getElementById("stat-remove").textContent = counts.remove;
}

function saveAudit() {
  localStorage.setItem("udi-audit-v3", JSON.stringify(state.AUDIT));
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._timeout);
  t._timeout = setTimeout(() => t.classList.remove("show"), 1600);
}

// ---------- EVENTS ----------

document.getElementById("expand-all").addEventListener("click", () => {
  state.rootNode.each(d => { if (d._children) { d.children = d._children; d._children = null; } });
  update(state, state.rootNode);
});

document.getElementById("collapse-all").addEventListener("click", () => {
  if (state.rootNode.children) state.rootNode.children.forEach(collapse);
  update(state, state.rootNode);
  setTimeout(() => centerView(state, 400), 280);
});

// Canvas controls
document.getElementById("btn-zoom-in").addEventListener("click", () => {
  state.svg.transition().duration(200).call(state.zoomBehavior.scaleBy, 1.3);
});
document.getElementById("btn-zoom-out").addEventListener("click", () => {
  state.svg.transition().duration(200).call(state.zoomBehavior.scaleBy, 1 / 1.3);
});
document.getElementById("btn-fit").addEventListener("click", () => fitToView(state, 450));
document.getElementById("btn-center").addEventListener("click", () => centerView(state, 400));

// Window resize
window.addEventListener("resize", () => {
  if (!state.svg) return;
  const rect = document.getElementById("tree-container").getBoundingClientRect();
  state.svg.attr("viewBox", `0 0 ${rect.width} ${rect.height}`);
});

// Notes textarea
document.getElementById("d-notes").addEventListener("input", (e) => {
  if (!state.selectedNode) return;
  const k = nodeKey(state.selectedNode);
  if (!state.AUDIT[k]) state.AUDIT[k] = { status: null, notes: "" };
  state.AUDIT[k].notes = e.target.value;
  saveAudit();
  update(state, state.rootNode);
});

// Status chips
document.querySelectorAll(".status-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    if (!state.selectedNode) return;
    const k = nodeKey(state.selectedNode);
    if (!state.AUDIT[k]) state.AUDIT[k] = { status: null, notes: "" };
    const cur = state.AUDIT[k].status;
    const next = cur === chip.dataset.status ? null : chip.dataset.status;
    state.AUDIT[k].status = next;
    document.querySelectorAll(".status-chip").forEach(c =>
      c.classList.toggle("active", c.dataset.status === next)
    );
    saveAudit();
    refreshStats();
    update(state, state.rootNode);
    if (next) showToast("Marked as " + next);
  });
});

// Clear button
document.getElementById("clear-page").addEventListener("click", () => {
  if (!state.selectedNode) return;
  if (!confirm("Clear all notes and decisions for this page?")) return;
  delete state.AUDIT[nodeKey(state.selectedNode)];
  document.getElementById("d-notes").value = "";
  document.querySelectorAll(".status-chip").forEach(c => c.classList.remove("active"));
  saveAudit();
  refreshStats();
  update(state, state.rootNode);
  showToast("Cleared");
});

// Open page button
document.getElementById("open-page").addEventListener("click", () => {
  const link = document.querySelector("#d-url a");
  if (link) window.open(link.href, "_blank", "noopener");
});

// Export CSV
document.getElementById("export-btn").addEventListener("click", () => {
  const rows = [["URL or Section", "Name", "Status", "Notes"]];
  state.rootNode.each(d => {
    const k = nodeKey(d);
    const data = state.AUDIT[k];
    if (data && (data.status || data.notes)) {
      rows.push([
        d.data.url || ("/" + d.data.path),
        d.data.name,
        data.status || "",
        (data.notes || "").replace(/"/g, '""')
      ]);
    }
  });
  if (rows.length === 1) { showToast("No notes to export yet"); return; }
  const csv = rows.map(r => r.map(c => '"' + c + '"').join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "udi-audit-" + new Date().toISOString().slice(0, 10) + ".csv";
  a.click();
  showToast("Exported " + (rows.length - 1) + " entries");
});

// Sync modal
document.getElementById("sync-btn").addEventListener("click", () => {
  document.getElementById("sheet-url").value = state.SHEET_URL;
  document.getElementById("sync-modal").classList.add("show");
});
document.getElementById("modal-cancel").addEventListener("click", () => {
  document.getElementById("sync-modal").classList.remove("show");
});
document.getElementById("modal-clear").addEventListener("click", () => {
  state.SHEET_URL = "";
  localStorage.removeItem("udi-sheet-url");
  document.getElementById("sync-modal").classList.remove("show");
  showToast("Using built-in URL list");
  init();
});
document.getElementById("modal-save").addEventListener("click", async () => {
  const url = document.getElementById("sheet-url").value.trim();
  if (!url) { alert("Please paste your published Google Sheets CSV URL"); return; }
  state.SHEET_URL = url;
  localStorage.setItem("udi-sheet-url", url);
  document.getElementById("sync-modal").classList.remove("show");
  showToast("Syncing from Google Sheet...");
  await init();
  showToast("Synced!");
});
document.getElementById("sync-modal").addEventListener("click", (e) => {
  if (e.target.id === "sync-modal") document.getElementById("sync-modal").classList.remove("show");
});

// Boot
init();
