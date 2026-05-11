/* ============================================================
   tree.js - tree building utilities + D3 rendering
   ============================================================ */

// Layout constants
const NODE_W = 200;
const NODE_H = 30;
const LEVEL_GAP = 240;
const SIBLING_GAP = 36;

// ---------- TREE BUILDING ----------

function prettify(seg) {
  if (!seg) return "Home";
  return seg.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase())
    .replace(/\bUdi\b/g, "UDI").replace(/\bAsu\b/g, "ASU").replace(/\bRok\b/g, "ROK")
    .replace(/\bUae\b/g, "UAE").replace(/\bUsa\b/g, "USA").replace(/\bAi\b/g, "AI")
    .replace(/\bUk\b/g, "UK").replace(/\bUs\b/g, "US").replace(/\bGenai\b/g, "GenAI")
    .replace(/\bCop\b/g, "CoP").replace(/\bCscu\b/g, "CSCU").replace(/\bIii\b/g, "III")
    .replace(/\bUmbc\b/g, "UMBC").replace(/\bDr\b/g, "Dr.").replace(/\bUsiu\b/g, "USIU")
    .replace(/\bIei\b/g, "IEI").replace(/\bSa\b/g, "SA").replace(/\bDlsu\b/g, "DLSU");
}

// Group orphan single pages under "Individual Pages"
function buildTree(urls) {
  const root = { name: "udi.asu.edu", children: [], path: "" };
  const grouped = {};
  let homeUrl = null;

  urls.forEach(url => {
    const clean = url.trim();
    if (!clean || !clean.startsWith("http")) return;
    const path = clean.replace(/^https?:\/\/udi\.asu\.edu/, "").replace(/^\//, "");
    if (!path) { homeUrl = clean; return; }
    const top = path.split("/")[0];
    if (!grouped[top]) grouped[top] = [];
    grouped[top].push({ url: clean, path });
  });

  // Separate into real sections vs individual pages
  const individualPages = [];
  const realSections = [];
  Object.keys(grouped).forEach(top => {
    const items = grouped[top];
    const hasNested = items.some(it => it.path.includes("/"));
    if (items.length === 1 && !hasNested) {
      individualPages.push(items[0]);
    } else {
      realSections.push({ top, items });
    }
  });

  // Build real sections
  realSections.sort((a, b) => a.top.localeCompare(b.top));
  realSections.forEach(({ top, items }) => {
    const topNode = { name: prettify(top), children: [], path: top };
    const lookup = { [top]: topNode };
    items.forEach(({ url, path }) => {
      const parts = path.split("/");
      let curPath = "";
      parts.forEach((part, i) => {
        const newPath = curPath ? curPath + "/" + part : part;
        if (i === 0) {
          curPath = newPath;
          if (i === parts.length - 1) lookup[newPath].url = url;
          return;
        }
        if (!lookup[newPath]) {
          const node = { name: prettify(part), children: [], path: newPath };
          lookup[newPath] = node;
          lookup[curPath].children.push(node);
        }
        if (i === parts.length - 1) lookup[newPath].url = url;
        curPath = newPath;
      });
    });
    function sortRec(n) {
      n.children.sort((a, b) => a.name.localeCompare(b.name));
      n.children.forEach(sortRec);
    }
    sortRec(topNode);
    root.children.push(topNode);
  });

  // Add Individual Pages bucket
  if (individualPages.length > 0) {
    individualPages.sort((a, b) => a.path.localeCompare(b.path));
    const indNode = {
      name: "Individual Pages",
      children: individualPages.map(it => ({
        name: prettify(it.path),
        children: [],
        path: it.path,
        url: it.url
      })),
      path: "__individual__"
    };
    root.children.push(indNode);
  }

  if (homeUrl) root.url = homeUrl;
  return root;
}

// ---------- HELPERS ----------

function nodeKey(node) {
  return node.data ? (node.data.path || "__home__") : (node.path || "__home__");
}

function collapse(d) {
  if (d.children) { d._children = d.children; d._children.forEach(collapse); d.children = null; }
}

function leafCount(d) {
  if (!d.children && !d._children) return d.data.url ? 1 : 0;
  const kids = d.children || d._children || [];
  let c = d.data.url ? 1 : 0;
  kids.forEach(k => c += leafCount(k));
  return c;
}

function truncate(s, n) {
  return s.length > n ? s.substring(0, n - 1) + "…" : s;
}

function diagonal(d) {
  const sx = d.source.y + NODE_W;
  const sy = d.source.x;
  const tx = d.target.y;
  const ty = d.target.x;
  const midX = sx + (tx - sx) / 2;
  return `M${sx},${sy} H${midX} V${ty} H${tx}`;
}

// ---------- D3 RENDERING ----------

function setupSvg(state) {
  state.svg = d3.select("#tree-svg");
  state.svg.selectAll("*").remove();

  const container = document.getElementById("tree-container");
  const rect = container.getBoundingClientRect();
  state.svg.attr("viewBox", `0 0 ${rect.width} ${rect.height}`)
           .attr("preserveAspectRatio", "xMidYMid meet");

  state.gMain = state.svg.append("g").attr("class", "zoom-layer");

  state.zoomBehavior = d3.zoom()
    .scaleExtent([0.2, 2.5])
    .filter((event) => {
      if (event.type === "wheel") return true;
      return !event.target.closest(".node");
    })
    .on("zoom", (event) => {
      state.gMain.attr("transform", event.transform);
      state.currentTransform = event.transform;
      document.getElementById("zoom-pct").textContent = Math.round(event.transform.k * 100) + "%";
    })
    .on("start", () => document.getElementById("tree-container").classList.add("grabbing"))
    .on("end", () => document.getElementById("tree-container").classList.remove("grabbing"));

  state.svg.call(state.zoomBehavior);
  state.treeLayout = d3.tree().nodeSize([SIBLING_GAP, LEVEL_GAP]);

  // Pan/zoom hint
  const hint = document.getElementById("hint-overlay");
  hint.classList.add("show");
  setTimeout(() => hint.classList.remove("show"), 2800);
}

function fitToView(state, duration = 500) {
  if (!state.rootNode || !state.zoomBehavior) return;
  const nodes = state.rootNode.descendants();
  let minX = Infinity, maxX = -Infinity, maxY = 0;
  nodes.forEach(d => {
    if (d.x < minX) minX = d.x;
    if (d.x > maxX) maxX = d.x;
    if (d.y > maxY) maxY = d.y;
  });
  const treeHeight = (maxX - minX) + 80;
  const treeWidth = maxY + NODE_W + 80;
  const rect = document.getElementById("tree-container").getBoundingClientRect();
  const scale = Math.min(rect.width / treeWidth, rect.height / treeHeight, 1);
  const treeCx = (maxY + NODE_W) / 2;
  const treeCy = (minX + maxX) / 2;
  const tx = rect.width / 2 - treeCx * scale;
  const ty = rect.height / 2 - treeCy * scale;
  state.svg.transition().duration(duration)
    .call(state.zoomBehavior.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
}

function centerView(state, duration = 400) {
  if (!state.rootNode || !state.zoomBehavior) return;
  const rect = document.getElementById("tree-container").getBoundingClientRect();
  state.svg.transition().duration(duration)
    .call(state.zoomBehavior.transform, d3.zoomIdentity.translate(60, rect.height / 2).scale(1));
}

function update(state, source) {
  state.treeLayout(state.rootNode);
  const nodes = state.rootNode.descendants();
  const links = state.rootNode.links();

  // LINKS
  const link = state.gMain.selectAll(".link").data(links, d => nodeKey(d.target));
  link.enter().insert("path", "g")
    .attr("class", "link")
    .attr("d", d => {
      const x = (source.x0 !== undefined ? source.x0 : source.x);
      const y = (source.y0 !== undefined ? source.y0 : source.y);
      return `M${y + NODE_W},${x} H${y + NODE_W} V${x} H${y + NODE_W}`;
    })
    .merge(link)
    .transition().duration(260)
    .attr("d", diagonal);
  link.exit().transition().duration(260)
    .attr("d", d => `M${source.y + NODE_W},${source.x} H${source.y + NODE_W} V${source.x} H${source.y + NODE_W}`)
    .remove();

  // NODES
  const node = state.gMain.selectAll(".node").data(nodes, d => nodeKey(d));
  const nodeEnter = node.enter().append("g")
    .attr("class", "node")
    .attr("transform", d => {
      const x = (source.x0 !== undefined ? source.x0 : source.x);
      const y = (source.y0 !== undefined ? source.y0 : source.y);
      return `translate(${y},${x})`;
    })
    .on("click", (event, d) => {
      event.stopPropagation();
      if (d.children) { d._children = d.children; d.children = null; }
      else if (d._children) { d.children = d._children; d._children = null; }
      state.selectedNode = d;
      window.showDetail(d);
      update(state, d);
    });

  // Pill background
  nodeEnter.append("rect")
    .attr("class", "node-bg")
    .attr("x", 0).attr("y", -NODE_H/2)
    .attr("width", NODE_W).attr("height", NODE_H)
    .attr("rx", 6).attr("ry", 6);

  // Decision indicator bar (left edge)
  nodeEnter.append("rect")
    .attr("class", "decision-bar")
    .attr("x", 0).attr("y", -NODE_H/2)
    .attr("width", 8).attr("height", NODE_H)
    .attr("rx", 4).attr("ry", 4);

  // Label
  nodeEnter.append("text")
    .attr("class", "node-label")
    .attr("x", 16).attr("y", 0);

  // Count pill (right side)
  const iconGroup = nodeEnter.append("g").attr("class", "toggle-icon-group");
  iconGroup.append("rect")
    .attr("class", "count-pill-bg")
    .attr("y", -10).attr("height", 20)
    .attr("rx", 10).attr("ry", 10);
  iconGroup.append("text")
    .attr("class", "count-pill-text")
    .attr("y", 0);

  // (Note dot kept for backward compatibility but hidden via CSS)
  nodeEnter.append("circle")
    .attr("class", "note-dot")
    .attr("cx", 6).attr("cy", -NODE_H/2 + 5).attr("r", 4);

  // MERGE
  const nodeUpdate = nodeEnter.merge(node);
  nodeUpdate.transition().duration(260)
    .attr("transform", d => `translate(${d.y},${d.x})`);

  nodeUpdate.attr("class", d => {
    const hasKids = !!(d.children || d._children);
    const isRoot = d.depth === 0;
    let cls = "node ";
    if (isRoot) cls += "root ";
    else if (!hasKids) cls += "leaf ";
    else if (d.children) cls += "section expanded ";
    else cls += "section collapsed ";
    if (state.selectedNode && nodeKey(state.selectedNode) === nodeKey(d)) cls += "selected ";
    const a = state.AUDIT[nodeKey(d)];
    if (a && (a.notes || a.status)) cls += "has-note ";
    if (a && a.status) cls += "decision-" + a.status + " ";
    return cls.trim();
  });

  nodeUpdate.select(".node-label")
    .text(d => truncate(d.data.name, 22));

  // Count pill text + dynamic sizing
  nodeUpdate.select(".count-pill-text")
    .text(d => {
      const hasKids = !!(d.children || d._children);
      return hasKids ? leafCount(d) : "";
    })
    .attr("x", d => {
      const hasKids = !!(d.children || d._children);
      if (!hasKids) return 0;
      const digits = String(leafCount(d)).length;
      const pillW = Math.max(22, digits * 8 + 12);
      return NODE_W - 8 - pillW / 2;
    });

  nodeUpdate.select(".count-pill-bg")
    .attr("width", d => {
      const hasKids = !!(d.children || d._children);
      if (!hasKids) return 0;
      const digits = String(leafCount(d)).length;
      return Math.max(22, digits * 8 + 12);
    })
    .attr("x", d => {
      const hasKids = !!(d.children || d._children);
      if (!hasKids) return 0;
      const digits = String(leafCount(d)).length;
      const pillW = Math.max(22, digits * 8 + 12);
      return NODE_W - 8 - pillW;
    });

  nodeUpdate.select(".toggle-icon-group")
    .style("display", d => (d.children || d._children) ? "block" : "none");

  // EXIT
  node.exit().transition().duration(260)
    .attr("transform", d => `translate(${source.y},${source.x})`)
    .style("opacity", 0)
    .remove();

  nodes.forEach(d => { d.x0 = d.x; d.y0 = d.y; });
}
