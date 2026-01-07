import * as d3 from "d3";

function parseFrenchDateTime(value) {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const [datePart, timePart] = trimmed.split(" ");
  if (!datePart || !timePart) return null;

  const [dd, mm, yyyy] = datePart.split("/").map((x) => Number.parseInt(x, 10));
  const [hh, min, ss] = timePart.split(":").map((x) => Number.parseInt(x, 10));
  if ([dd, mm, yyyy, hh, min, ss].some((n) => Number.isNaN(n))) return null;

  return new Date(yyyy, mm - 1, dd, hh, min, ss);
}

function parseZoomTransform(value) {
  if (!value || typeof value !== "string") return null;
  const m = value.match(/translate\(([-\d.]+),\s*([-\d.]+)\)\s*scale\(([-\d.]+)\)/);
  if (!m) return null;
  const x = Number.parseFloat(m[1]);
  const y = Number.parseFloat(m[2]);
  const k = Number.parseFloat(m[3]);
  if (![x, y, k].every((n) => Number.isFinite(n))) return null;
  return d3.zoomIdentity.translate(x, y).scale(k);
}

function polylineLength(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  let sum = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    sum += Math.hypot((b.x ?? 0) - (a.x ?? 0), (b.y ?? 0) - (a.y ?? 0));
  }
  return sum;
}

function isEntryActivity(activity) {
  return typeof activity === "string" && activity.trim() === "Entrée des Consultations";
}

function isExitActivity(activity) {
  return typeof activity === "string" && activity.trim() === "Sortie des Consultations";
}

function normalizeRow(row) {
  const start = parseFrenchDateTime(row["Timestamp start"]);
  const end = parseFrenchDateTime(row["Timestamp end"]);

  return {
    id: row.ID,
    activity: typeof row.Activity === "string" ? row.Activity.trim() : String(row.Activity ?? ""),
    category: row.Category,
    staff: row.Staff,
    start,
    end,
    raw: row,
  };
}

function sortByStartTime(a, b) {
  const ta = a.start?.getTime?.() ?? 0;
  const tb = b.start?.getTime?.() ?? 0;
  return ta - tb;
}

function findEntryAndExit(events) {
  const entry = events
    .filter((e) => isEntryActivity(e.activity) && e.start)
    .map((e) => e.start)
    .sort((a, b) => a.getTime() - b.getTime())[0];

  const exit = events
    .filter((e) => isExitActivity(e.activity) && (e.end || e.start))
    .map((e) => e.end || e.start)
    .sort((a, b) => b.getTime() - a.getTime())[0];

  return { entry: entry ?? null, exit: exit ?? null };
}

// Q3: nodes are chronological steps, edges connect successive steps.
export function buildPatientPath(rows, patientId) {
  const events = rows
    .filter((r) => r?.ID === patientId)
    .map(normalizeRow)
    .filter((e) => e.start)
    .sort(sortByStartTime);

  const { entry, exit } = findEntryAndExit(events);

  const scoped =
    entry && exit
      ? events.filter((e) => e.start && e.start >= entry && e.start <= exit)
      : events;

  const nodes = scoped.map((e, idx) => ({
    id: `step-${idx + 1}`,
    step: idx + 1,
    kind: "step",
    label: `${idx + 1}. ${e.activity}`,
    activity: e.activity,
    start: e.start ?? null,
    end: e.end ?? null,
  }));

  for (let i = 0; i < nodes.length; i += 1) {
    nodes[i].prevId = i > 0 ? nodes[i - 1].id : null;
    nodes[i].nextId = i < nodes.length - 1 ? nodes[i + 1].id : null;
  }

  const links = nodes.slice(0, -1).map((n, idx) => ({
    source: n.id,
    target: nodes[idx + 1].id,
  }));

  return { nodes, links, meta: { entry, exit } };
}

function buildUroPlanNodes(width, height) {
  // Coordinates fitted to the ZoomURO screenshot (viewBox 1100x700).
  // These are still approximate but aligned to the plan image overlay.
  const left = 80;
  const right = width - 80;

  const consultY = height - 88;
  const consultXs = [170, 310, 450, 590, 730, 870, 1010];

  return [
    { id: "room-entry", kind: "room", label: "Entry", fx: 130, fy: 420 },
    { id: "room-exit", kind: "room", label: "Exit", fx: 630, fy: 90 },

    { id: "room-nursing", kind: "room", label: "Nursing room", fx: 85, fy: 390 },
    { id: "room-notif", kind: "room", label: "Notification room", fx: 210, fy: 380 },
    { id: "room-wait", kind: "room", label: "Waiting room", fx: 560, fy: 290 },

    { id: "room-exam-1", kind: "room", label: "Exam room #1", fx: 520, fy: 150 },
    { id: "room-exam-2", kind: "room", label: "Exam room #2", fx: 520, fy: 220 },
    { id: "room-exam-3", kind: "room", label: "Exam room #3", fx: 900, fy: 175 },

    { id: "room-flow", kind: "room", label: "Flowmetry", fx: 955, fy: 430 },

    { id: "room-consult-1", kind: "room", label: "Consult. room #1", fx: consultXs[0], fy: consultY },
    { id: "room-consult-2", kind: "room", label: "Consult. room #2", fx: consultXs[1], fy: consultY },
    { id: "room-consult-3", kind: "room", label: "Consult. room #3", fx: consultXs[2], fy: consultY },
    { id: "room-consult-4", kind: "room", label: "Consult. room #4", fx: consultXs[3], fy: consultY },
    { id: "room-consult-5", kind: "room", label: "Consult. room #5", fx: consultXs[4], fy: consultY },
    { id: "room-consult-6", kind: "room", label: "Consult. room #6", fx: consultXs[5], fy: consultY },
    { id: "room-consult-7", kind: "room", label: "Consult. room #7", fx: consultXs[6], fy: consultY },
  ].map((n) => ({ ...n, fx: Math.max(left, Math.min(right, n.fx)), fy: Math.max(60, Math.min(height - 60, n.fy)) }));
}

function euclidean(a, b) {
  const dx = (a.fx ?? a.x ?? 0) - (b.fx ?? b.x ?? 0);
  const dy = (a.fy ?? a.y ?? 0) - (b.fy ?? b.y ?? 0);
  return Math.sqrt(dx * dx + dy * dy);
}

function buildAdjacency(nodesById, links, allowedKinds) {
  const adj = new Map();
  for (const l of links) {
    if (allowedKinds && !allowedKinds.has(l.kind)) continue;
    const a = nodesById.get(l.source);
    const b = nodesById.get(l.target);
    if (!a || !b) continue;
    const w = euclidean(a, b);

    if (!adj.has(l.source)) adj.set(l.source, []);
    if (!adj.has(l.target)) adj.set(l.target, []);
    adj.get(l.source).push({ to: l.target, w });
    adj.get(l.target).push({ to: l.source, w });
  }
  return adj;
}

function shortestPath(adj, startId, endId) {
  if (!startId || !endId) return null;
  if (startId === endId) return [startId];

  const dist = new Map();
  const prev = new Map();
  const visited = new Set();

  dist.set(startId, 0);

  while (true) {
    let u = null;
    let best = Number.POSITIVE_INFINITY;
    for (const [k, d] of dist.entries()) {
      if (visited.has(k)) continue;
      if (d < best) {
        best = d;
        u = k;
      }
    }
    if (!u) return null;
    if (u === endId) break;
    visited.add(u);

    const edges = adj.get(u) ?? [];
    for (const e of edges) {
      if (visited.has(e.to)) continue;
      const alt = best + e.w;
      const cur = dist.get(e.to);
      if (cur == null || alt < cur) {
        dist.set(e.to, alt);
        prev.set(e.to, u);
      }
    }
  }

  const path = [];
  let cur = endId;
  while (cur != null) {
    path.push(cur);
    cur = prev.get(cur) ?? null;
  }
  path.reverse();
  return path[0] === startId ? path : null;
}

function mapActivityToRoomId(activity) {
  const a = (activity || "").toString();

  if (a === "Entrée des Consultations") return "room-entry";
  if (a === "Sortie des Consultations") return "room-exit";

  if (a.includes("S_Attente")) return "room-wait";
  if (a.includes("Débitmétrie") || a.includes("Debit") || a.includes("Débit")) return "room-flow";
  if (a.includes("Bureau_Annonce")) return "room-notif";
  if (a.includes("Bureau_Infirm") || a.includes("Infirm")) return "room-nursing";

  // Consultation boxes: map (1..7)
  const consultMatch = a.match(/Box_Consult\((\d+)\)/);
  if (consultMatch) {
    const n = Number.parseInt(consultMatch[1], 10);
    if (Number.isFinite(n) && n >= 1 && n <= 7) return `room-consult-${n}`;
    return "room-consult-1";
  }

  // Exam rooms: log has "Salle_Examen"; the plan has 3 exam rooms.
  if (a.includes("Salle_Examen")) {
    const examMatch = a.match(/Salle_Examen\((\d+)\)/);
    const n = examMatch ? Number.parseInt(examMatch[1], 10) : 1;
    if (Number.isFinite(n)) {
      const idx = ((n - 1) % 3) + 1;
      return `room-exam-${idx}`;
    }
    return "room-exam-1";
  }

  return "room-wait";
}

function buildUroPlanMesh(width, height) {
  // Corridor midlines (approximate) aligned to the provided ZoomURO screenshot.
  // This replaces the old placeholder grid so routing doesn't cut through rooms.
  // Coordinate system matches the 1100x700 viewBox.
  const nodes = [
    // Main bottom corridor in front of consultation rooms
    { id: "c-bottom-left", kind: "corridor", label: "", fx: 150, fy: 540 },
    { id: "c-bottom-mid", kind: "corridor", label: "", fx: 560, fy: 540 },
    { id: "c-bottom-right", kind: "corridor", label: "", fx: 1010, fy: 540 },

    // Vertical corridor around waiting/exam core
    { id: "c-core-top", kind: "corridor", label: "", fx: 630, fy: 110 },
    { id: "c-core-mid", kind: "corridor", label: "", fx: 630, fy: 250 },
    { id: "c-core-bottom", kind: "corridor", label: "", fx: 630, fy: 540 },

    // Left circulation near Entry / admin
    { id: "c-left-mid", kind: "corridor", label: "", fx: 170, fy: 420 },
    { id: "c-left-bottom", kind: "corridor", label: "", fx: 170, fy: 540 },

    // Right circulation near Flowmetry
    { id: "c-right-mid", kind: "corridor", label: "", fx: 980, fy: 420 },
    { id: "c-right-bottom", kind: "corridor", label: "", fx: 980, fy: 540 },

    // Top circulation near Exit and exam 3
    { id: "c-top-right", kind: "corridor", label: "", fx: 980, fy: 110 },
  ];

  const links = [
    // bottom corridor
    { source: "c-bottom-left", target: "c-bottom-mid", kind: "mesh" },
    { source: "c-bottom-mid", target: "c-bottom-right", kind: "mesh" },

    // core vertical
    { source: "c-core-top", target: "c-core-mid", kind: "mesh" },
    { source: "c-core-mid", target: "c-core-bottom", kind: "mesh" },

    // connect core to bottom
    { source: "c-core-bottom", target: "c-bottom-mid", kind: "mesh" },

    // left circulation connections
    { source: "c-left-mid", target: "c-left-bottom", kind: "mesh" },
    { source: "c-left-bottom", target: "c-bottom-left", kind: "mesh" },

    // right circulation connections
    { source: "c-right-mid", target: "c-right-bottom", kind: "mesh" },
    { source: "c-right-bottom", target: "c-bottom-right", kind: "mesh" },

    // top connections
    { source: "c-core-top", target: "c-top-right", kind: "mesh" },
    { source: "c-top-right", target: "c-right-mid", kind: "mesh" },
  ];

  return { nodes, links };
}

function buildDoorSpecs(roomNodes) {
  // Explicit door positions (approx) + which corridor node they connect to.
  // This removes the “nearest corridor” heuristic that caused invalid lines.
  const byId = new Map(roomNodes.map((r) => [r.id, r]));

  const door = (roomId, x, y, corridorId) => ({ id: `door-${roomId}`, roomId, x, y, corridorId });

  // Consult rooms: doors on the corridor just above the consult row.
  const consult = (n, x) => door(`room-consult-${n}`, x, 540, n <= 3 ? "c-bottom-left" : n <= 5 ? "c-bottom-mid" : "c-bottom-right");

  const specs = [
    // Entry/Exit connect directly to corridor nodes
    door("room-entry", 150, 420, "c-left-mid"),
    door("room-exit", 630, 110, "c-core-top"),

    // Admin / waiting / flowmetry
    door("room-nursing", 140, 420, "c-left-mid"),
    door("room-notif", 250, 420, "c-left-mid"),
    door("room-wait", 600, 310, "c-core-mid"),
    door("room-flow", 960, 470, "c-right-mid"),

    // Exams
    door("room-exam-1", 585, 150, "c-core-top"),
    door("room-exam-2", 585, 220, "c-core-mid"),
    door("room-exam-3", 860, 175, "c-top-right"),

    // Consults
    consult(1, 170),
    consult(2, 310),
    consult(3, 450),
    consult(4, 590),
    consult(5, 730),
    consult(6, 870),
    consult(7, 1010),
  ];

  // Filter to only doors we actually have rooms for (safety)
  return specs.filter((s) => byId.has(s.roomId));
}

function offsetPolylinePoints(points, offsetPx) {
  if (!Array.isArray(points) || points.length < 3 || !Number.isFinite(offsetPx) || offsetPx === 0) return points;
  // Offset only the internal points (typically corridor points) so endpoints stay on room/door.
  const out = points.map((p) => ({ ...p }));
  for (let i = 1; i < out.length - 1; i += 1) {
    const a = out[i - 1];
    const b = out[i];
    const c = out[i + 1];
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const len = Math.hypot(vx, vy) || 1;
    const nx = -vy / len;
    const ny = vx / len;
    b.x += nx * offsetPx;
    b.y += ny * offsetPx;
  }
  return out;
}

function roomRectSpec(roomId) {
  // Approximate rectangles (placeholders) so the “building structure” is visible.
  // These should be refined based on ZoomURO.pdf rectangles.
  if (roomId === "room-wait") return { w: 170, h: 80 };
  if (roomId === "room-notif") return { w: 150, h: 70 };
  if (roomId === "room-nursing") return { w: 150, h: 70 };
  if (roomId === "room-flow") return { w: 150, h: 70 };
  if (roomId?.startsWith("room-exam-")) return { w: 130, h: 70 };
  if (roomId?.startsWith("room-consult-")) return { w: 120, h: 60 };
  if (roomId === "room-entry" || roomId === "room-exit") return { w: 90, h: 50 };
  return { w: 120, h: 60 };
}

function estimateMetersPerPxFromRooms(roomNodes) {
  if (!Array.isArray(roomNodes) || roomNodes.length === 0) return null;

  const estimates = [];
  for (const r of roomNodes) {
    if (!r?.id || r.kind !== "room") continue;
    const rect = roomRectSpec(r.id);
    const pxArea = (rect?.w ?? 0) * (rect?.h ?? 0);
    if (!Number.isFinite(pxArea) || pxArea <= 0) continue;

    let areaM2 = 27;
    if (r.id === "room-wait") areaM2 = 30;
    else if (r.id === "room-entry" || r.id === "room-exit") areaM2 = 20;
    else if (r.id === "room-nursing" || r.id === "room-notif") areaM2 = 20;

    const metersPerPx = Math.sqrt(areaM2 / pxArea);
    if (Number.isFinite(metersPerPx) && metersPerPx > 0) estimates.push(metersPerPx);
  }

  if (estimates.length === 0) return null;
  estimates.sort((a, b) => a - b);
  const mid = Math.floor(estimates.length / 2);
  return estimates.length % 2 === 0 ? (estimates[mid - 1] + estimates[mid]) / 2 : estimates[mid];
}

function compressStepsIntoVisits(stepNodes) {
  const visits = [];
  for (const s of stepNodes) {
    const roomId = s.roomId;
    if (!roomId) continue;
    const prev = visits[visits.length - 1];
    const endCandidate = s.end ?? s.start;

    if (prev && prev.roomId === roomId) {
      prev.end = endCandidate ?? prev.end;
      prev.lastStepLabel = s.label;
      continue;
    }

    visits.push({
      roomId,
      start: s.start ?? null,
      end: endCandidate ?? null,
      firstStepLabel: s.label,
      lastStepLabel: s.label,
    });
  }
  return visits;
}

// Q4 spec: show plan mesh + patient graph from Entry->Exit where each node is centered on a room reference point.
// We represent the patient graph as room visits (compressed), each visit node placed exactly at its room reference point.
export function buildPatientPlanGraph(rows, patientId) {
  const width = 1100;
  const height = 700;

  const q3 = buildPatientPath(rows, patientId);
  const roomNodes = buildUroPlanNodes(width, height);
  const roomById = new Map(roomNodes.map((n) => [n.id, n]));

  const stepNodes = q3.nodes.map((n) => {
    const roomId = mapActivityToRoomId(n.activity);
    return { ...n, roomId };
  });

  const routeExpanded = stepNodes
    .map((s) => {
      const room = roomById.get(s.roomId);
      return room?.label ?? s.roomId;
    })
    .filter(Boolean);

  const visits = compressStepsIntoVisits(stepNodes);

  const routeCompressed = visits
    .map((v) => {
      const room = roomById.get(v.roomId);
      return room?.label ?? v.roomId;
    })
    .filter(Boolean);

  const visitNodes = visits.map((v, idx) => {
    const room = roomById.get(v.roomId);
    const roomFx = room?.fx;
    const roomFy = room?.fy;

    // If the patient visits the same room multiple times, offset markers slightly so they remain visible.
    // (Still “centered on the room reference point” conceptually; this is a visualization aid.)
    const roomVisitIndex = visits
      .slice(0, idx)
      .filter((x) => x.roomId === v.roomId).length;
    const angle = (roomVisitIndex * Math.PI) / 3;
    const radius = Math.min(12, 6 + roomVisitIndex * 3);
    const offX = roomVisitIndex === 0 ? 0 : Math.cos(angle) * radius;
    const offY = roomVisitIndex === 0 ? 0 : Math.sin(angle) * radius;

    return {
      id: `visit-${idx + 1}`,
      kind: "visit",
      step: idx + 1,
      label: `${idx + 1}. ${room?.label ?? v.roomId}`,
      roomId: v.roomId,
      start: v.start,
      end: v.end,
      prevId: idx > 0 ? `visit-${idx}` : null,
      nextId: idx < visits.length - 1 ? `visit-${idx + 2}` : null,
      // Fixed on top of room reference point.
      fx: typeof roomFx === "number" ? roomFx + offX : undefined,
      fy: typeof roomFy === "number" ? roomFy + offY : undefined,
    };
  });

  const routeLinks = visitNodes.slice(0, -1).map((n, idx) => ({
    source: n.id,
    target: visitNodes[idx + 1].id,
    kind: "route",
  }));

  const visitRoomLinks = visitNodes.map((n) => ({
    source: n.id,
    target: n.roomId,
    kind: "visit-room",
  }));

  const mesh = buildUroPlanMesh(width, height);

  const corridorById = new Map(mesh.nodes.map((n) => [n.id, n]));
  const doorSpecs = buildDoorSpecs(roomNodes);
  const doorNodes = doorSpecs
    .map((d) => ({ id: d.id, kind: "door-node", label: "", fx: d.x, fy: d.y, roomId: d.roomId, corridorId: d.corridorId }))
    .filter((d) => corridorById.has(d.corridorId));
  const roomToCorridorLinks = doorNodes.flatMap((d) => [
    { source: d.roomId, target: d.id, kind: "door" },
    { source: d.id, target: d.corridorId, kind: "door" },
  ]);

  // Build route paths that follow door + corridor mesh (no straight chords through rooms).
  // We compute a shortest path from the corridor node connected to each room.
  const allNodes = [...mesh.nodes, ...roomNodes, ...doorNodes];
  const nodesById = new Map(allNodes.map((n) => [n.id, n]));
  const meshAndDoorKinds = new Set(["mesh", "door"]);
  const adj = buildAdjacency(nodesById, [...mesh.links, ...roomToCorridorLinks], meshAndDoorKinds);

  const roomToDoorId = new Map(doorNodes.map((d) => [d.roomId, d.id]));
  const doorToCorridorId = new Map(doorNodes.map((d) => [d.id, d.corridorId]));

  const routePathLinks = [];
  for (let i = 0; i < visitNodes.length - 1; i += 1) {
    const aVisit = visitNodes[i];
    const bVisit = visitNodes[i + 1];
    const aRoom = nodesById.get(aVisit.roomId);
    const bRoom = nodesById.get(bVisit.roomId);
    const aDoor = nodesById.get(roomToDoorId.get(aVisit.roomId));
    const bDoor = nodesById.get(roomToDoorId.get(bVisit.roomId));
    const aCorr = doorToCorridorId.get(aDoor?.id);
    const bCorr = doorToCorridorId.get(bDoor?.id);

    const corridorPath = aCorr && bCorr ? shortestPath(adj, aCorr, bCorr) : null;

    const points = [];
    if (aRoom) points.push({ x: aRoom.fx, y: aRoom.fy });
    if (aDoor) points.push({ x: aDoor.fx, y: aDoor.fy });
    if (corridorPath) {
      for (const pid of corridorPath) {
        const p = nodesById.get(pid);
        if (p) points.push({ x: p.fx, y: p.fy });
      }
    }
    if (bDoor) points.push({ x: bDoor.fx, y: bDoor.fy });
    if (bRoom) points.push({ x: bRoom.fx, y: bRoom.fy });

    // De-duplicate consecutive identical points
    const cleaned = [];
    for (const p of points) {
      const last = cleaned[cleaned.length - 1];
      if (!last || last.x !== p.x || last.y !== p.y) cleaned.push(p);
    }

    // Reduce overlaps: apply a small alternating offset to internal points only.
    const lane = ((i % 5) - 2) * 2; // -4, -2, 0, +2, +4
    const routed = offsetPolylinePoints(cleaned, lane);

    routePathLinks.push({
      kind: "route-path",
      source: aVisit.id,
      target: bVisit.id,
      points: routed,
    });
  }

  const roomTasks = {};
  for (const s of stepNodes) {
    const room = roomById.get(s.roomId);
    const key = s.roomId;
    if (!roomTasks[key]) roomTasks[key] = { roomLabel: room?.label ?? key, tasks: [] };
    roomTasks[key].tasks.push({
      step: s.step,
      label: s.label,
      start: s.start ? s.start.toISOString() : null,
      end: s.end ? s.end.toISOString() : null,
    });
  }

  return {
    width,
    height,
    nodes: [...mesh.nodes, ...roomNodes, ...doorNodes, ...visitNodes],
    links: [...mesh.links, ...roomToCorridorLinks, ...routePathLinks, ...visitRoomLinks],
    meta: {
      ...q3.meta,
      routeExpanded,
      routeCompressed,
      roomTasks,
    },
  };
}

// Q5: compute task-by-task path (Entry -> ... -> Exit) on the same plan mesh and return per-step + total distance.
export function buildPatientPlanRouteDistance(rows, patientId) {
  const width = 1100;
  const height = 700;

  const q3 = buildPatientPath(rows, patientId);
  const roomNodes = buildUroPlanNodes(width, height);
  const roomById = new Map(roomNodes.map((n) => [n.id, n]));

  const stepNodes = q3.nodes.map((n) => {
    const roomId = mapActivityToRoomId(n.activity);
    return { ...n, roomId };
  });

  const routeExpanded = stepNodes
    .map((s) => {
      const room = roomById.get(s.roomId);
      return room?.label ?? s.roomId;
    })
    .filter(Boolean);

  const visits = compressStepsIntoVisits(stepNodes);
  const routeCompressed = visits
    .map((v) => {
      const room = roomById.get(v.roomId);
      return room?.label ?? v.roomId;
    })
    .filter(Boolean);

  const roomTasks = {};
  for (const s of stepNodes) {
    const room = roomById.get(s.roomId);
    const key = s.roomId;
    if (!roomTasks[key]) roomTasks[key] = { roomLabel: room?.label ?? key, tasks: [] };
    roomTasks[key].tasks.push({
      step: s.step,
      label: s.label,
      start: s.start ? s.start.toISOString() : null,
      end: s.end ? s.end.toISOString() : null,
    });
  }

  // Task nodes centered on room reference points with small per-room offsets.
  const roomStepCount = new Map();
  const taskNodes = stepNodes.map((s, idx) => {
    const room = roomById.get(s.roomId);
    const count = (roomStepCount.get(s.roomId) ?? 0) + 1;
    roomStepCount.set(s.roomId, count);

    const angle = (count * Math.PI) / 3;
    const radius = Math.min(14, 4 + count * 2);
    const offX = count === 1 ? 0 : Math.cos(angle) * radius;
    const offY = count === 1 ? 0 : Math.sin(angle) * radius;

    return {
      id: `task-${idx + 1}`,
      kind: "task",
      step: idx + 1,
      label: `${idx + 1}. ${room?.label ?? s.roomId}`,
      roomId: s.roomId,
      start: s.start ?? null,
      end: s.end ?? null,
      prevId: idx > 0 ? `task-${idx}` : null,
      nextId: idx < stepNodes.length - 1 ? `task-${idx + 2}` : null,
      fx: typeof room?.fx === "number" ? room.fx + offX : undefined,
      fy: typeof room?.fy === "number" ? room.fy + offY : undefined,
    };
  });

  const mesh = buildUroPlanMesh(width, height);
  const corridorById = new Map(mesh.nodes.map((n) => [n.id, n]));
  const doorSpecs = buildDoorSpecs(roomNodes);
  const doorNodes = doorSpecs
    .map((d) => ({ id: d.id, kind: "door-node", label: "", fx: d.x, fy: d.y, roomId: d.roomId, corridorId: d.corridorId }))
    .filter((d) => corridorById.has(d.corridorId));
  const roomToCorridorLinks = doorNodes.flatMap((d) => [
    { source: d.roomId, target: d.id, kind: "door" },
    { source: d.id, target: d.corridorId, kind: "door" },
  ]);

  const allNodes = [...mesh.nodes, ...roomNodes, ...doorNodes];
  const nodesById = new Map(allNodes.map((n) => [n.id, n]));
  const meshAndDoorKinds = new Set(["mesh", "door"]);
  const adj = buildAdjacency(nodesById, [...mesh.links, ...roomToCorridorLinks], meshAndDoorKinds);

  const roomToDoorId = new Map(doorNodes.map((d) => [d.roomId, d.id]));
  const doorToCorridorId = new Map(doorNodes.map((d) => [d.id, d.corridorId]));

  const routePathLinks = [];
  const perStepDistancePx = [];
  for (let i = 0; i < taskNodes.length - 1; i += 1) {
    const aTask = taskNodes[i];
    const bTask = taskNodes[i + 1];
    const aRoom = nodesById.get(aTask.roomId);
    const bRoom = nodesById.get(bTask.roomId);

    // If two consecutive tasks are in the same room, the patient does not move.
    if (aTask.roomId && aTask.roomId === bTask.roomId && aRoom) {
      const routed = [{ x: aRoom.fx, y: aRoom.fy }];
      const len = 0;
      perStepDistancePx.push(len);
      routePathLinks.push({
        kind: "route-path",
        source: aTask.id,
        target: bTask.id,
        points: routed,
        distancePx: len,
        stepIndex: i + 1,
      });
      continue;
    }

    const aDoor = nodesById.get(roomToDoorId.get(aTask.roomId));
    const bDoor = nodesById.get(roomToDoorId.get(bTask.roomId));
    const aCorr = doorToCorridorId.get(aDoor?.id);
    const bCorr = doorToCorridorId.get(bDoor?.id);

    const corridorPath = aCorr && bCorr ? shortestPath(adj, aCorr, bCorr) : null;

    const points = [];
    if (aRoom) points.push({ x: aRoom.fx, y: aRoom.fy });
    if (aDoor) points.push({ x: aDoor.fx, y: aDoor.fy });
    if (corridorPath) {
      for (const pid of corridorPath) {
        const p = nodesById.get(pid);
        if (p) points.push({ x: p.fx, y: p.fy });
      }
    }
    if (bDoor) points.push({ x: bDoor.fx, y: bDoor.fy });
    if (bRoom) points.push({ x: bRoom.fx, y: bRoom.fy });

    const cleaned = [];
    for (const p of points) {
      const last = cleaned[cleaned.length - 1];
      if (!last || last.x !== p.x || last.y !== p.y) cleaned.push(p);
    }

    const lane = ((i % 5) - 2) * 2;
    const routed = offsetPolylinePoints(cleaned, lane);
    const len = polylineLength(routed);
    perStepDistancePx.push(len);

    routePathLinks.push({
      kind: "route-path",
      source: aTask.id,
      target: bTask.id,
      points: routed,
      distancePx: len,
      stepIndex: i + 1,
    });
  }

  const totalDistancePx = perStepDistancePx.reduce((a, b) => a + b, 0);
  const estimatedMetersPerPx = estimateMetersPerPxFromRooms(roomNodes);
  const cumulativeDistancePx = (k) => {
    const n = Math.max(0, Math.min(k, perStepDistancePx.length));
    let sum = 0;
    for (let i = 0; i < n; i += 1) sum += perStepDistancePx[i];
    return sum;
  };

  return {
    width,
    height,
    nodes: [...mesh.nodes, ...roomNodes, ...doorNodes, ...taskNodes],
    links: [...mesh.links, ...roomToCorridorLinks, ...routePathLinks],
    meta: {
      ...q3.meta,
      routeExpanded,
      routeCompressed,
      roomTasks,
      totalDistancePx,
      estimatedMetersPerPx,
      routeStepCount: perStepDistancePx.length,
      cumulativeDistancePx,
    },
  };
}

export function renderPlanGraph(svgEl, graph, options = {}) {
  const rect = svgEl.getBoundingClientRect();
  const viewWidth = graph.width || 1100;
  const viewHeight = graph.height || 700;
  const width = Math.max(300, Math.floor(rect.width || viewWidth));
  const stableHeight = Number.parseFloat(svgEl.getAttribute("data-stable-height") || "");
  const height = Number.isFinite(stableHeight) && stableHeight > 0 ? stableHeight : Math.max(300, Math.floor(rect.height || viewHeight));

  const svg = d3.select(svgEl);
  const prevTransformStr = svg.attr("data-panzoom") || null;
  svg.selectAll("*").remove();

  svg.attr("viewBox", `0 0 ${viewWidth} ${viewHeight}`);
  svg.attr("width", width);
  svg.attr("height", height);

  // Freeze the rendered height after the first render to prevent layout changes (e.g. header text wrapping)
  // from altering the SVG pixel size and causing zoom/pan drift on re-render.
  if (!Number.isFinite(stableHeight) || stableHeight <= 0) {
    svgEl.setAttribute("data-stable-height", String(height));
  }

  svg
    .append("rect")
    .attr("width", viewWidth)
    .attr("height", viewHeight)
    .attr("fill", "#0b1220");

  const g = svg.append("g");

  if (options.backgroundImageHref) {
    g
      .append("image")
      .attr("href", options.backgroundImageHref)
      .attr("x", 0)
      .attr("y", 0)
      .attr("width", viewWidth)
      .attr("height", viewHeight)
      .attr("preserveAspectRatio", "none")
      .attr("opacity", 1);
  }
  const zoomBehavior = d3
    .zoom()
    .scaleExtent([0.5, 4])
    .on("zoom", (event) => {
      g.attr("transform", event.transform);
      svg.attr("data-panzoom", event.transform.toString());
    });

  svg.call(zoomBehavior);

  if (prevTransformStr) {
    const parsed = parseZoomTransform(prevTransformStr);
    if (parsed) {
      svg.call(zoomBehavior.transform, parsed);
      svg.attr("data-panzoom", parsed.toString());
    }
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));

  // Draw room rectangles first (so the “building structure” is visible).
  const roomNodes = graph.nodes.filter((n) => n.kind === "room");
  const roomRectSel = g
    .append("g")
    .selectAll("rect")
    .data(roomNodes)
    .join("rect")
    .attr("x", (d) => (d.fx ?? 0) - roomRectSpec(d.id).w / 2)
    .attr("y", (d) => (d.fy ?? 0) - roomRectSpec(d.id).h / 2)
    .attr("width", (d) => roomRectSpec(d.id).w)
    .attr("height", (d) => roomRectSpec(d.id).h)
    .attr("rx", 10)
    .attr("fill", "#0f172a")
    .attr("stroke", "#1f2a44")
    .attr("stroke-width", 2)
    .attr("opacity", 0.9)
    .style("pointer-events", "all");

  const linkLayer = g.append("g");

  const lineLinks = graph.links.filter((l) => l.kind !== "route-path");
  const maxRouteIndex = typeof options.maxRouteIndex === "number" ? options.maxRouteIndex : null;
  const pathLinksRaw = graph.links.filter((l) => l.kind === "route-path" && Array.isArray(l.points));
  const pathLinks =
    typeof maxRouteIndex === "number"
      ? pathLinksRaw.filter((l) => (typeof l.stepIndex === "number" ? l.stepIndex <= maxRouteIndex : true))
      : pathLinksRaw;

  const link = linkLayer
    .selectAll("line")
    .data(lineLinks)
    .join("line")
    .attr("stroke", (d) => {
      if (d.kind === "mesh") return "#233252";
      if (d.kind === "door") return "#334155";
      if (d.kind === "visit-room") return "#22c55e";
      if (d.kind === "route") return "#f59e0b";
      return "#94a3b8";
    })
    .attr("stroke-opacity", (d) => {
      if (d.kind === "mesh") return 0.55;
      if (d.kind === "door") return 0.7;
      if (d.kind === "visit-room") return 0.25;
      if (d.kind === "route") return 0.95;
      return 0.65;
    })
    .attr("stroke-width", (d) => {
      if (d.kind === "route") return 3;
      if (d.kind === "visit-room") return 2;
      if (d.kind === "mesh") return 2.2;
      return 1.8;
    })
    .attr("stroke-dasharray", (d) => (d.kind === "visit-room" || d.kind === "door" ? "3 6" : null));

  const pathSel = linkLayer
    .selectAll("path")
    .data(pathLinks)
    .join("path")
    .attr("fill", "none")
    .attr("stroke", "#f59e0b")
    .attr("stroke-opacity", 0.95)
    .attr("stroke-width", 3)
    .attr(
      "d",
      (d) =>
        d.points && d.points.length
          ? `M ${d.points
              .map((p) => `${Number(p.x).toFixed(2)} ${Number(p.y).toFixed(2)}`)
              .join(" L ")}`
          : "",
    );

  // Add link distance tooltips (mesh/door edges + route polylines)
  const tooltip = (() => {
    const sel = d3.select("body").selectAll("#linkTooltip").data([0]);
    sel
      .join("div")
      .attr("id", "linkTooltip")
      .style("position", "fixed")
      .style("z-index", "9999")
      .style("pointer-events", "none")
      .style("display", "none")
      .style("max-width", "420px")
      .style("background", "rgba(2, 6, 23, 0.92)")
      .style("border", "1px solid rgba(148, 163, 184, 0.25)")
      .style("border-radius", "10px")
      .style("padding", "8px 10px")
      .style("color", "#e2e8f0")
      .style("font", "12px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto");
    return d3.select("body").select("#linkTooltip");
  })();

  function showLinkTooltip(event, text) {
    if (!text) return;
    tooltip.style("display", "block").text(text);
    const x = Math.min(window.innerWidth - 20, event.clientX + 14);
    const y = Math.min(window.innerHeight - 20, event.clientY + 14);
    tooltip.style("left", `${x}px`).style("top", `${y}px`);
  }

  function hideLinkTooltip() {
    tooltip.style("display", "none");
  }

  link
    .on("mousemove", (event, d) => {
      const a = nodeById.get(d.source);
      const b = nodeById.get(d.target);
      if (!a || !b) return;
      const px = euclidean(a, b);
      let text = `Edge distance: ${px.toFixed(1)} px`;
      if (typeof options.metersPerPx === "number") text += ` (${(px * options.metersPerPx).toFixed(2)} m)`;
      showLinkTooltip(event, text);
    })
    .on("mouseleave", hideLinkTooltip);

  pathSel
    .on("mousemove", (event, d) => {
      const px = typeof d.distancePx === "number" ? d.distancePx : polylineLength(d.points);
      let text = `Path distance: ${px.toFixed(1)} px`;
      if (typeof options.metersPerPx === "number") text += ` (${(px * options.metersPerPx).toFixed(2)} m)`;
      showLinkTooltip(event, text);
    })
    .on("mouseleave", hideLinkTooltip);

  const node = g
    .append("g")
    .selectAll("g")
    .data(graph.nodes)
    .join("g")
    .attr("transform", (d) => `translate(${d.fx ?? d.x ?? 0},${d.fy ?? d.y ?? 0})`);

  node
    .append("circle")
    .attr("r", (d) => {
      if (d.kind === "room") return 12;
      if (d.kind === "visit") return 10;
      if (d.kind === "task") return 9;
      if (d.kind === "door-node") return 4;
      return 3;
    })
    .attr("fill", (d) => {
      if (d.kind === "room") return "#a78bfa";
      if (d.kind === "visit") return "#38bdf8";
      if (d.kind === "task") return "#38bdf8";
      if (d.kind === "door-node") return "#94a3b8";
      return "#0f172a";
    })
    .attr("stroke", (d) => {
      if (d.kind === "room") return "#8b5cf6";
      if (d.kind === "visit") return "#0ea5e9";
      if (d.kind === "task") return "#0ea5e9";
      if (d.kind === "door-node") return "#cbd5e1";
      return "#233252";
    })
    .attr("stroke-width", (d) => (d.kind === "corridor" ? 1 : 2));

  node
    .filter((d) => d.kind === "room" || d.kind === "visit" || d.kind === "task")
    .append("text")
    .text((d) => d.label)
    .attr("x", 14)
    .attr("y", 4)
    .attr("fill", "#e2e8f0")
    .attr("stroke", "#020617")
    .attr("stroke-width", 4)
    .attr("paint-order", "stroke")
    .attr("font-size", 12)
    .attr("font-family", "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto")
    .attr("opacity", (d) => (d.kind === "visit" || d.kind === "task" ? 0.9 : 1));

  const tooltipRoom = (() => {
    const sel = d3.select("body").selectAll("#planTooltip").data([0]);
    sel
      .join("div")
      .attr("id", "planTooltip")
      .style("position", "fixed")
      .style("z-index", "9999")
      .style("pointer-events", "none")
      .style("display", "none")
      .style("max-width", "420px")
      .style("background", "rgba(2, 6, 23, 0.92)")
      .style("border", "1px solid rgba(148, 163, 184, 0.25)")
      .style("border-radius", "10px")
      .style("padding", "10px 12px")
      .style("color", "#e2e8f0")
      .style("font", "12px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto");
    return d3.select("body").select("#planTooltip");
  })();

  function showTooltip(event, text) {
    if (!text) return;
    tooltipRoom.style("display", "block").text(text);
    const x = Math.min(window.innerWidth - 20, event.clientX + 14);
    const y = Math.min(window.innerHeight - 20, event.clientY + 14);
    tooltipRoom.style("left", `${x}px`).style("top", `${y}px`);
  }

  function hideTooltip() {
    tooltipRoom.style("display", "none");
  }

  function onRoomHover(event, d) {
    const rt = graph?.meta?.roomTasks?.[d.id];
    if (!rt || !Array.isArray(rt.tasks) || rt.tasks.length === 0) {
      hideTooltip();
      return;
    }
    const lines = [`${rt.roomLabel}`];

    for (const t of rt.tasks) {
      const s = t.start ? new Date(t.start).toLocaleString() : "";
      const e = t.end ? new Date(t.end).toLocaleString() : "";
      const range = s && e ? `${s} → ${e}` : s || e;
      lines.push(`${t.label}${range ? ` (${range})` : ""}`);
    }
    showTooltip(event, lines.join("\n"));
  }

  roomRectSel.on("mousemove", onRoomHover).on("mouseleave", hideTooltip);

  node.filter((d) => d.kind === "room").on("mousemove", onRoomHover).on("mouseleave", hideTooltip);

  function updatePositions() {
    link
      .attr("x1", (d) => (nodeById.get(d.source)?.fx ?? nodeById.get(d.source)?.x ?? 0))
      .attr("y1", (d) => (nodeById.get(d.source)?.fy ?? nodeById.get(d.source)?.y ?? 0))
      .attr("x2", (d) => (nodeById.get(d.target)?.fx ?? nodeById.get(d.target)?.x ?? 0))
      .attr("y2", (d) => (nodeById.get(d.target)?.fy ?? nodeById.get(d.target)?.y ?? 0));
  }

  updatePositions();

  // No highlight/unhighlight: click only updates the info panel (and a simple outline).
  let selectedId = null;
  function applySelectionOutline() {
    node.selectAll("circle").attr("stroke-width", (d) => (d.id === selectedId ? 4 : d.kind === "corridor" ? 1 : 2));
  }

  node.on("click", (event, d) => {
    if (d.kind !== "visit" && d.kind !== "task") return;
    selectedId = d.id;
    applySelectionOutline();

    if (typeof options.onSelect === "function") {
      const room = d.roomId ? nodeById.get(d.roomId) : null;
      const prev = d.prevId ? nodeById.get(d.prevId) : null;
      const next = d.nextId ? nodeById.get(d.nextId) : null;
      options.onSelect({
        id: d.id,
        label: d.label,
        roomLabel: room?.label ?? null,
        start: d.start ? d.start.toISOString() : null,
        end: d.end ? d.end.toISOString() : null,
        prevLabel: prev?.label ?? null,
        nextLabel: next?.label ?? null,
        routeExpanded: Array.isArray(graph?.meta?.routeExpanded) ? graph.meta.routeExpanded : null,
        routeCompressed: Array.isArray(graph?.meta?.routeCompressed) ? graph.meta.routeCompressed : null,
      });
    }
  });

  // Always display side informations: auto-select last visit (or first if only one)
  const defaultNode = graph.nodes.filter((n) => n.kind === "visit" || n.kind === "task").slice(-1)[0];
  if (defaultNode) {
    selectedId = defaultNode.id;
    applySelectionOutline();
    if (typeof options.onSelect === "function") {
      const room = defaultNode.roomId ? nodeById.get(defaultNode.roomId) : null;
      const prev = defaultNode.prevId ? nodeById.get(defaultNode.prevId) : null;
      const next = defaultNode.nextId ? nodeById.get(defaultNode.nextId) : null;
      options.onSelect({
        id: defaultNode.id,
        label: defaultNode.label,
        roomLabel: room?.label ?? null,
        start: defaultNode.start ? defaultNode.start.toISOString() : null,
        end: defaultNode.end ? defaultNode.end.toISOString() : null,
        prevLabel: prev?.label ?? null,
        nextLabel: next?.label ?? null,
        routeExpanded: Array.isArray(graph?.meta?.routeExpanded) ? graph.meta.routeExpanded : null,
        routeCompressed: Array.isArray(graph?.meta?.routeCompressed) ? graph.meta.routeCompressed : null,
      });
    }
  } else {
    applySelectionOutline();
  }
}

// Q4: add room nodes (fixed positions) and link each patient step to its room.
export function buildPatientPlanOverlay(rows, patientId) {
  const q3 = buildPatientPath(rows, patientId);

  // Use a stable coordinate system matching the SVG base size.
  const width = 1100;
  const height = 700;
  const roomNodes = buildUroPlanNodes(width, height);
  const roomIdSet = new Set(roomNodes.map((n) => n.id));

  const stepNodes = q3.nodes.map((n) => {
    const roomId = mapActivityToRoomId(n.activity);
    return {
      ...n,
      roomId: roomIdSet.has(roomId) ? roomId : "room-wait",
    };
  });

  const overlayLinks = stepNodes.map((n) => ({
    source: n.id,
    target: n.roomId,
    kind: "step-room",
  }));

  const stepLinks = q3.links.map((l) => ({ ...l, kind: "step-step" }));

  return {
    nodes: [...roomNodes, ...stepNodes],
    links: [...stepLinks, ...overlayLinks],
    meta: q3.meta,
  };
}

// Q5: compute a route (Entry -> ... -> Exit) and an approximate total distance.
// We approximate distance as the sum of Euclidean distances between room reference points.
export function buildPatientRouteDistance(rows, patientId) {
  const q4 = buildPatientPlanOverlay(rows, patientId);

  const roomById = new Map(q4.nodes.filter((n) => n.kind === "room").map((n) => [n.id, n]));
  const steps = q4.nodes.filter((n) => n.kind === "step");

  // Compress consecutive steps mapped to the same room.
  const visits = [];
  for (const s of steps) {
    const roomId = s.roomId;
    if (!roomId) continue;
    const prev = visits[visits.length - 1];
    const endCandidate = s.end ?? s.start;

    if (prev && prev.roomId === roomId) {
      prev.end = endCandidate ?? prev.end;
      prev.lastStepLabel = s.label;
      continue;
    }

    visits.push({
      roomId,
      start: s.start ?? null,
      end: endCandidate ?? null,
      firstStepLabel: s.label,
      lastStepLabel: s.label,
    });
  }

  // Build visit nodes (so repeated rooms can appear multiple times in sequence).
  const visitNodes = visits.map((v, idx) => {
    const room = roomById.get(v.roomId);
    return {
      id: `visit-${idx + 1}`,
      kind: "visit",
      step: idx + 1,
      label: `${idx + 1}. ${room?.label ?? v.roomId}`,
      roomId: v.roomId,
      start: v.start,
      end: v.end,
      prevId: idx > 0 ? `visit-${idx}` : null,
      nextId: idx < visits.length - 1 ? `visit-${idx + 2}` : null,
    };
  });

  const routeLinks = visitNodes.slice(0, -1).map((n, idx) => ({
    source: n.id,
    target: visitNodes[idx + 1].id,
    kind: "route",
  }));

  const visitRoomLinks = visitNodes.map((n) => ({
    source: n.id,
    target: n.roomId,
    kind: "visit-room",
  }));

  let totalDistancePx = 0;
  for (let i = 0; i < visits.length - 1; i += 1) {
    const a = roomById.get(visits[i].roomId);
    const b = roomById.get(visits[i + 1].roomId);
    if (!a || !b) continue;
    totalDistancePx += euclidean(a, b);
  }

  return {
    nodes: [...q4.nodes.filter((n) => n.kind === "room"), ...visitNodes],
    links: [...routeLinks, ...visitRoomLinks],
    meta: {
      ...q4.meta,
      totalDistancePx,
    },
  };
}

export function renderForceGraph(svgEl, nodes, links) {
  let options = {};
  if (arguments.length >= 4) options = arguments[3] ?? {};

  const rect = svgEl.getBoundingClientRect();
  const width = Math.max(300, Math.floor(rect.width || 1100));
  const height = Math.max(300, Math.floor(rect.height || 700));
  const isQ4 = links.some((l) => l.kind === "step-room");
  const isQ5 = links.some((l) => l.kind === "route");

  const svg = d3.select(svgEl);
  svg.selectAll("*").remove();

  // Keep SVG internal coordinates aligned with its actual rendered size.
  svg.attr("viewBox", `0 0 ${width} ${height}`);
  svg.attr("width", width);
  svg.attr("height", height);

  svg
    .append("rect")
    .attr("width", width)
    .attr("height", height)
    .attr("fill", "#0b1220");

  // Clip anything that would go outside the canvas.
  const clipId = `clip-${Math.random().toString(16).slice(2)}`;
  svg
    .append("defs")
    .append("filter")
    .attr("id", "glow-green")
    .attr("x", "-50%")
    .attr("y", "-50%")
    .attr("width", "200%")
    .attr("height", "200%")
    .call((f) => {
      f.append("feGaussianBlur").attr("stdDeviation", "3").attr("result", "coloredBlur");
      const merge = f.append("feMerge");
      merge.append("feMergeNode").attr("in", "coloredBlur");
      merge.append("feMergeNode").attr("in", "SourceGraphic");
    });

  svg
    .append("defs")
    .append("clipPath")
    .attr("id", clipId)
    .append("rect")
    .attr("x", 0)
    .attr("y", 0)
    .attr("width", width)
    .attr("height", height);

  const viewport = svg.append("g").attr("clip-path", `url(#${clipId})`);

  const link = viewport
    .append("g")
    .selectAll("line")
    .data(links)
    .join("line")
    .attr("stroke", (d) => {
      if (d.kind === "step-room" || d.kind === "visit-room") return "#22c55e";
      if (d.kind === "route") return "#f59e0b";
      return "#94a3b8";
    })
    .attr("stroke-opacity", (d) => {
      if (d.kind === "step-room" || d.kind === "visit-room") return 0.12;
      if (d.kind === "route") return 0.95;
      return 0.65;
    })
    .attr("stroke-dasharray", (d) => {
      if (d.kind === "step-room" || d.kind === "visit-room") return "2 6";
      return null;
    })
    .attr("stroke-width", (d) => {
      if (d.kind === "route") return 3.2;
      return 1.6;
    })
    .attr("filter", null);

  const node = viewport
    .append("g")
    .selectAll("g")
    .data(nodes)
    .join("g")
    .call(
      d3
        .drag()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended),
    );

  node
    .append("circle")
    .attr("r", (d) => (d.kind === "room" ? 12 : 10))
    .attr("fill", (d) => {
      if (d.kind === "room") return "#a78bfa";
      if (d.kind === "visit") return "#38bdf8";
      return "#38bdf8";
    })
    .attr("stroke", (d) => {
      if (d.kind === "room") return "#8b5cf6";
      if (d.kind === "visit") return "#0ea5e9";
      return "#0ea5e9";
    })
    .attr("stroke-width", 2);

  // Text halo for readability.
  const label = node
    .append("text")
    .text((d) => d.label)
    .attr("x", 16)
    .attr("y", 4)
    .attr("fill", "#e2e8f0")
    .attr("stroke", "#020617")
    .attr("stroke-width", 4)
    .attr("paint-order", "stroke")
    .attr("font-size", 12)
    .attr("font-family", "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto");

  // In Q4 mode show step labels, but slightly lighter to reduce clutter.
  label.attr("opacity", (d) => {
    if (isQ4 && d.kind === "step") return 0.55;
    if (isQ5 && d.kind === "visit") return 0.85;
    return 1;
  });

  const roomRadius = 12;
  const stepRadius = 10;
  const padding = Math.max(roomRadius, stepRadius) + 10;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  const simulation = d3
    .forceSimulation(nodes)
    .velocityDecay(0.35)
    .force(
      "link",
      d3
        .forceLink(links)
        .id((d) => d.id)
        .distance((l) => {
          if (l.kind === "step-room" || l.kind === "visit-room") return 55;
          if (l.kind === "route") return 70;
          return 85;
        })
        .strength((l) => {
          if (l.kind === "step-room" || l.kind === "visit-room") return 0.35;
          if (l.kind === "route") return 0.8;
          return 0.6;
        }),
    )
    .force("charge", d3.forceManyBody().strength((n) => (n.kind === "room" ? -500 : -220)))
    .force("center", d3.forceCenter(width / 2, height / 2))
    .force(
      "collide",
      d3
        .forceCollide()
        .radius((n) => (n.kind === "room" ? roomRadius + 30 : stepRadius + 28))
        .strength(1),
    )
    // In Q4, pull each step node near its mapped room to shorten the mapping lines.
    .force(
      "x",
      d3
        .forceX((n) => {
          if ((isQ4 && n.kind === "step") || (isQ5 && n.kind === "visit")) {
            const room = n.roomId ? nodes.find((x) => x.id === n.roomId) : null;
            return room?.fx ?? room?.x ?? width / 2;
          }
          return width / 2;
        })
        .strength((n) => {
          if (isQ4 && n.kind === "step") return 0.35;
          if (isQ5 && n.kind === "visit") return 0.4;
          return 0;
        }),
    )
    .force(
      "y",
      d3
        .forceY((n) => {
          if ((isQ4 && n.kind === "step") || (isQ5 && n.kind === "visit")) {
            const room = n.roomId ? nodes.find((x) => x.id === n.roomId) : null;
            return room?.fy ?? room?.y ?? height / 2;
          }
          return height / 2;
        })
        .strength((n) => {
          if (isQ4 && n.kind === "step") return 0.35;
          if (isQ5 && n.kind === "visit") return 0.4;
          return 0;
        }),
    )
    .on("tick", ticked);

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  let selectedId = null;

  function applySelection() {
    const selected = selectedId ? nodeById.get(selectedId) : null;
    const prev = selected?.prevId ? nodeById.get(selected.prevId) : null;
    const next = selected?.nextId ? nodeById.get(selected.nextId) : null;
    const room = selected?.roomId ? nodeById.get(selected.roomId) : null;

    const highlightIds = new Set(
      [selected?.id, prev?.id, next?.id, room?.id].filter(Boolean),
    );

    node.selectAll("circle")
      .attr("opacity", (d) => (selected ? (highlightIds.has(d.id) ? 1 : 0.55) : 1))
      .attr("stroke-width", (d) => (selected && d.id === selected.id ? 3 : 2));

    label
      .attr("opacity", (d) => {
        if (!isQ4) return 1;
        if (!selected) return d.kind === "step" ? 0.55 : 1;
        if (d.kind === "room") return highlightIds.has(d.id) ? 1 : 0.85;
        return highlightIds.has(d.id) ? 1 : 0.35;
      })
      .attr("fill", (d) => {
        if (!selected) return "#e2e8f0";
        return highlightIds.has(d.id) ? "#ffffff" : "#cbd5e1";
      });

    link
      .attr("stroke-opacity", (l) => {
        if (l.kind === "step-room" || l.kind === "visit-room") {
          if (!selected || !room) return 0.12;
          return l.source.id === selected.id && l.target.id === room.id ? 0.95 : 0.06;
        }

        if (l.kind === "step-step" || l.kind === "route") {
          if (!selected) return l.kind === "route" ? 0.95 : 0.65;
          const sid = selected.id;
          const pid = prev?.id;
          const nid = next?.id;
          const isNeighborEdge =
            (pid && l.source.id === pid && l.target.id === sid) ||
            (nid && l.source.id === sid && l.target.id === nid);
          return isNeighborEdge ? 0.95 : l.kind === "route" ? 0.2 : 0.25;
        }

        return 0.65;
      })
      .attr("stroke-width", (l) => {
        if (l.kind === "step-room" || l.kind === "visit-room") {
          if (!selected || !room) return 1.6;
          return l.source.id === selected.id && l.target.id === room.id ? 2.8 : 1.0;
        }
        if (l.kind === "route") return 3.2;
        return 1.6;
      })
      .attr("filter", (l) => {
        if (l.kind !== "step-room" && l.kind !== "visit-room") return null;
        if (!selected || !room) return null;
        return l.source.id === selected.id && l.target.id === room.id ? "url(#glow-green)" : null;
      });

    if (typeof options.onSelect === "function") {
      if (!selected || (selected.kind !== "step" && selected.kind !== "visit")) {
        options.onSelect(null);
        return;
      }

      const totalDistance =
        isQ5 && typeof options.totalDistancePx === "number"
          ? typeof options.metersPerPx === "number"
            ? `${(options.totalDistancePx * options.metersPerPx).toFixed(2)} m (calibrated)`
            : `${options.totalDistancePx.toFixed(1)} px (needs calibration)`
          : null;

      options.onSelect({
        id: selected.id,
        label: selected.label,
        roomLabel: room?.label ?? null,
        start: selected.start ? selected.start.toISOString() : null,
        end: selected.end ? selected.end.toISOString() : null,
        prevLabel: prev?.label ?? null,
        nextLabel: next?.label ?? null,
        totalDistance,
      });
    }
  }

  applySelection();

  node.on("click", (event, d) => {
    if (d.kind !== "step" && d.kind !== "visit") return;
    selectedId = d.id;
    applySelection();
  });

  function ticked() {
    for (const n of nodes) {
      n.x = clamp(n.x, padding, width - padding);
      n.y = clamp(n.y, padding, height - padding);
    }

    link
      .attr("x1", (d) => d.source.x)
      .attr("y1", (d) => d.source.y)
      .attr("x2", (d) => d.target.x)
      .attr("y2", (d) => d.target.y);

    node.attr("transform", (d) => `translate(${d.x},${d.y})`);
  }

  function dragstarted(event, d) {
    if (d.kind === "step" || d.kind === "visit") {
      selectedId = d.id;
      applySelection();
    }
    if (!event.active) simulation.alphaTarget(0.6).restart();
    d.fx = d.x;
    d.fy = d.y;
  }

  function dragged(event, d) {
    d.fx = event.x;
    d.fy = event.y;
  }

  function dragended(event, d) {
    if (!event.active) simulation.alphaTarget(0);
    d.fx = null;
    d.fy = null;
  }
}
