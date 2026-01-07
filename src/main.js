import "./style.css";
import {
  buildPatientPath,
  buildPatientPlanOverlay,
  buildPatientPlanGraph,
  buildPatientRouteDistance,
  buildPatientPlanRouteDistance,
  renderPlanGraph,
  renderForceGraph,
} from "./patientGraph.js";

const $ = (sel) => document.querySelector(sel);

const svg = $("#graph");
const statusEl = $("#status");
const nodeDetailsEl = $("#nodeDetails");
const q5InfoEl = $("#q5Info");
const modeEl = $("#mode");
const patientIdEl = $("#patientId");
const refMetersEl = $("#refMeters");
const refPixelsEl = $("#refPixels");
const fileInputEl = $("#fileInput");
const loadBtnEl = $("#loadBtn");
const q5ControlsEl = $("#q5Controls");
const q5ResetEl = $("#q5Reset");
const q5PrevEl = $("#q5Prev");
const q5NextEl = $("#q5Next");

const BASE_URL = import.meta.env.BASE_URL || "./";
const PLAN_BACKGROUND_HREF = `${BASE_URL}1767819971394-876d376a-e7aa-4f14-a264-ebdf32970c5a_1.png`;

let datasetRows = null;

let q5StepIndex = 0;

function setStatus(text, type = "info") {
  statusEl.textContent = text;
  statusEl.dataset.type = type;
}


function setNodeDetails(text, type = "info") {
  if (!nodeDetailsEl) return;
  nodeDetailsEl.textContent = text;
  nodeDetailsEl.dataset.type = type;
}

function formatDateTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString();
}

function formatRouteTasksArrow(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const parts = arr.map((room, idx) => `task ${idx + 1} (${room})`);
  return parts.join(" -> ");
}

function formatRouteRoomsArrow(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  return arr.join(" -> ");
}

function updateControlsVisibility(mode) {
  const scaleLabel = refMetersEl?.closest?.("label");

  if (scaleLabel) scaleLabel.style.display = mode === "q5" ? "" : "none";
  if (q5ControlsEl) q5ControlsEl.style.display = mode === "q5" ? "flex" : "none";
}

function readScaleFromInputs() {
  const meters = Number.parseFloat(refMetersEl?.value ?? "");
  const pixels = Number.parseFloat(refPixelsEl?.value ?? "");
  if (!Number.isFinite(meters) || !Number.isFinite(pixels) || meters <= 0 || pixels <= 0) return null;
  return meters / pixels;
}

function chooseMetersPerPx(meta) {
  const manual = readScaleFromInputs();
  if (typeof manual === "number") return manual;
  const estimated = meta?.estimatedMetersPerPx;
  if (typeof estimated === "number" && Number.isFinite(estimated) && estimated > 0) return estimated;
  return null;
}

function setQ5Info(text, type = "info") {
  if (!q5InfoEl) return;
  q5InfoEl.textContent = text;
  q5InfoEl.dataset.type = type;
}

function persistScale() {
  const meters = refMetersEl?.value ?? "";
  const pixels = refPixelsEl?.value ?? "";
  try {
    localStorage.setItem("q5_refMeters", meters);
    localStorage.setItem("q5_refPixels", pixels);
  } catch {
    // ignore
  }
}

function restoreScale() {
  try {
    const meters = localStorage.getItem("q5_refMeters");
    const pixels = localStorage.getItem("q5_refPixels");
    if (refMetersEl && meters) refMetersEl.value = meters;
    if (refPixelsEl && pixels) refPixelsEl.value = pixels;
  } catch {
    // ignore
  }
}

async function readJsonFromFile(file) {
  const text = await file.text();
  return JSON.parse(text);
}

async function fetchDefaultJson() {
  const res = await fetch(`${BASE_URL}csvjson.json`, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not fetch /csvjson.json");
  return res.json();
}

function isValidRow(row) {
  return (
    row &&
    typeof row === "object" &&
    "ID" in row &&
    "Timestamp start" in row &&
    "Activity" in row
  );
}

function validateDataset(rows) {
  if (!Array.isArray(rows)) return { ok: false, reason: "JSON root must be an array." };
  if (rows.length === 0) return { ok: false, reason: "JSON array is empty." };
  const sample = rows.slice(0, 20);
  const allOk = sample.every(isValidRow);
  if (!allOk) {
    return {
      ok: false,
      reason:
        "Invalid format. Expected an array of objects with keys: ID, Timestamp start, Activity (and optionally Timestamp end, Category, Staff).",
    };
  }
  return { ok: true };
}

function renderFromDataset() {
  if (!datasetRows) {
    setStatus("Dataset not loaded yet.", "error");
    return;
  }

  const patientId = Number.parseInt(patientIdEl.value, 10);
  if (Number.isNaN(patientId)) {
    setStatus("Invalid patient ID.", "error");
    return;
  }

  const mode = modeEl?.value === "q5" ? "q5" : modeEl?.value === "q4" ? "q4" : "q3";
  updateControlsVisibility(mode);

  if (mode !== "q5") q5StepIndex = 0;
  const result =
    mode === "q5"
      ? buildPatientPlanRouteDistance(datasetRows, patientId)
      : mode === "q4"
        ? buildPatientPlanGraph(datasetRows, patientId)
        : buildPatientPath(datasetRows, patientId);

  const nodes = result?.nodes ?? [];
  const links = result?.links ?? [];
  const meta = result?.meta ?? {};

  setNodeDetails("Click a node to see details here.", "info");

  const metersPerPx = chooseMetersPerPx(meta);

  const simTotalSteps = typeof meta?.routeStepCount === "number" ? meta.routeStepCount : 0;
  const simIndex = Math.max(0, Math.min(q5StepIndex, simTotalSteps));
  const cumPx = typeof meta?.cumulativeDistancePx === "function" ? meta.cumulativeDistancePx(simIndex) : null;

  if (mode === "q5") {
    const tasks = (result?.nodes ?? []).filter((n) => n?.kind === "task").sort((a, b) => (a.step ?? 0) - (b.step ?? 0));
    const current = simIndex <= 0 ? tasks[0] : tasks[Math.min(simIndex - 1, tasks.length - 1)];
    const next = tasks[Math.min(simIndex, tasks.length - 1)];

    const curLabel = current?.label ?? "?";
    const nextLabel = next?.label ?? "?";
    const curStart = current?.start ? formatDateTime(current.start) : null;
    const nextStart = next?.start ? formatDateTime(next.start) : null;

    const distLine = (() => {
      if (typeof cumPx !== "number") return null;
      if (typeof metersPerPx === "number") return `Cumulative distance: ${(cumPx * metersPerPx).toFixed(2)} m`;
      return `Cumulative distance: ${cumPx.toFixed(1)} px`;
    })();

    const lines = [
      `Step ${simIndex}/${simTotalSteps}`,
      `You are in: ${curLabel}${curStart ? ` (start: ${curStart})` : ""}`,
      `Going to: ${nextLabel}${nextStart ? ` (start: ${nextStart})` : ""}`,
      distLine,
      typeof metersPerPx === "number" && meta?.estimatedMetersPerPx && !readScaleFromInputs()
        ? `Scale: estimated (${metersPerPx.toFixed(4)} m/px)`
        : typeof metersPerPx === "number"
          ? `Scale: manual (${metersPerPx.toFixed(4)} m/px)`
          : "Scale: px only",
    ].filter(Boolean);

    setQ5Info(lines.join("\n"), "success");
  } else {
    setQ5Info("", "info");
  }

  const commonOptions = {
    totalDistancePx: meta?.totalDistancePx ?? null,
    metersPerPx,
    maxRouteIndex: mode === "q5" ? simIndex : null,
    cumulativeDistancePx: mode === "q5" ? cumPx : null,
    onSelect: (info) => {
      if (!info) return;

      const expandedArrow = formatRouteTasksArrow(info.routeExpanded);
      const compressedArrow = formatRouteRoomsArrow(info.routeCompressed);

      const lines = [
        `Selected: ${info.label}`,
        info.roomLabel ? `Room: ${info.roomLabel}` : null,
        info.start ? `Start: ${formatDateTime(info.start)}` : null,
        info.end ? `End: ${formatDateTime(info.end)}` : null,
        info.prevLabel ? `Previous: ${info.prevLabel}` : null,
        info.nextLabel ? `Next: ${info.nextLabel}` : null,
        info.totalDistance != null ? `Total distance: ${info.totalDistance}` : null,
        mode === "q5" && typeof cumPx === "number"
          ? (() => {
              if (typeof metersPerPx === "number") return `Cumulative distance: ${(cumPx * metersPerPx).toFixed(2)} m`;
              return `Cumulative distance: ${cumPx.toFixed(1)} px`;
            })()
          : null,
        expandedArrow ? `Route (per task):\n${expandedArrow}` : null,
        compressedArrow ? `Route (compressed path):\n${compressedArrow}` : null,
      ].filter(Boolean);

      setNodeDetails(lines.join("\n"), "success");
    },
  };

  if (mode === "q4" || mode === "q5") {
    renderPlanGraph(svg, result, {
      ...commonOptions,
      backgroundImageHref: PLAN_BACKGROUND_HREF,
    });
  } else {
    renderForceGraph(svg, nodes, links, commonOptions);
  }

  const distanceLine =
    mode === "q5" && meta?.totalDistancePx != null
      ? (() => {
          const px = meta.totalDistancePx;
          const metersPerPx = chooseMetersPerPx(meta);
          if (typeof metersPerPx === "number") {
            const totalM = (px * metersPerPx).toFixed(2);
            const cumM = typeof cumPx === "number" ? (cumPx * metersPerPx).toFixed(2) : null;
            return ` | distance: ${cumM ?? "0.00"}/${totalM} m`;
          }
          const cum = typeof cumPx === "number" ? cumPx.toFixed(1) : "0.0";
          return ` | distance: ${cum}/${px.toFixed(1)} px`;
        })()
      : "";

  setStatus(
    `Rendered patient ${patientId}: ${nodes.length} nodes, ${links.length} links (from ${meta.entry?.toISOString?.() ?? "?"} to ${meta.exit?.toISOString?.() ?? "?"})${distanceLine}.`,
    "success",
  );
}

async function onLoadAndRender() {
  try {
    const file = fileInputEl.files?.[0];
    if (file) {
      setStatus("Validating uploaded JSON...", "info");
      const rows = await readJsonFromFile(file);
      const validation = validateDataset(rows);
      if (!validation.ok) {
        setStatus(validation.reason, "error");
        return;
      }
      datasetRows = rows;
      setStatus("New dataset loaded. Rendering...", "info");
    }

    renderFromDataset();
  } catch (e) {
    setStatus(String(e?.message ?? e), "error");
  }
}

loadBtnEl.addEventListener("click", onLoadAndRender);

modeEl?.addEventListener("change", () => {
  q5StepIndex = 0;
  renderFromDataset();
});

q5ResetEl?.addEventListener("click", () => {
  q5StepIndex = 0;
  renderFromDataset();
});

q5PrevEl?.addEventListener("click", () => {
  q5StepIndex = Math.max(0, q5StepIndex - 1);
  renderFromDataset();
});

q5NextEl?.addEventListener("click", () => {
  q5StepIndex += 1;
  renderFromDataset();
});

refMetersEl?.addEventListener("input", () => {
  persistScale();
  renderFromDataset();
});

refPixelsEl?.addEventListener("input", () => {
  persistScale();
  renderFromDataset();
});


async function init() {
  try {
    restoreScale();
    updateControlsVisibility(modeEl?.value === "q5" ? "q5" : modeEl?.value === "q4" ? "q4" : "q3");
    setStatus("Loading /csvjson.json...", "info");
    const rows = await fetchDefaultJson();
    const validation = validateDataset(rows);
    if (!validation.ok) {
      setStatus(`Default dataset invalid: ${validation.reason}`, "error");
      return;
    }
    datasetRows = rows;
    setStatus("Default dataset loaded. Rendering...", "info");
    renderFromDataset();
  } catch (e) {
    setStatus(String(e?.message ?? e), "error");
  }
}

init();
