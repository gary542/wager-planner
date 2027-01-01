import { distanceToSegment } from "./routes.js?v=fr4";
import { OUTCOMES, formatCount } from "./permutations.js?v=fr4";
import {
  linkRouteIndex,
  linkSlot,
  overlayHopPoints,
  overlayRouteColour,
  skippedOverlayMatchIds,
  templateLineDash,
} from "./overlay.js?v=fr4";

const colours = ["#166944", "#9e3e14", "#285baa", "#803895", "#006c7c", "#952654"];
export function layerColour(layer) {
  return colours[layer.styleIndex % colours.length];
}

function measureOverlayGeometry(stack, matches) {
  const stackRect = stack.getBoundingClientRect();
  const geometry = new Map();
  for (const match of matches) {
    const card = stack.querySelector(`.match-card[data-match-id="${CSS.escape(match.id)}"]`);
    if (!card) return null;
    const boxes = {};
    for (const outcome of OUTCOMES) {
      const face = card.querySelector(`.outcome[data-outcome="${outcome}"]`);
      if (!face) return null;
      const rect = face.getBoundingClientRect();
      boxes[outcome] = {
        left: rect.left - stackRect.left,
        right: rect.right - stackRect.left,
        top: rect.top - stackRect.top,
        bottom: rect.bottom - stackRect.top,
      };
    }
    const cardRect = card.getBoundingClientRect();
    geometry.set(match.id, {
      boxes,
      card: {
        top: cardRect.top - stackRect.top,
        bottom: cardRect.bottom - stackRect.top,
      },
    });
  }
  return geometry;
}

function overlaySkipLane(stack, geometry) {
  let rightEdge = 0;
  for (const card of geometry.values()) {
    for (const outcome of OUTCOMES) {
      rightEdge = Math.max(rightEdge, card.boxes[outcome].right);
    }
  }
  const width = stack.clientWidth;
  const left = Math.min(width - 10, rightEdge + 12);
  const right = Math.max(left + 6, width - 6);
  return { left, right };
}

function skippedRowBounds(geometry, matchIds) {
  return matchIds.map((id) => {
    const boxes = geometry.get(id)?.boxes;
    if (!boxes) return null;
    const faces = OUTCOMES.map((outcome) => boxes[outcome]).filter(Boolean);
    if (faces.length === 0) return null;
    return {
      left: Math.min(...faces.map((box) => box.left)),
      right: Math.max(...faces.map((box) => box.right)),
      top: Math.min(...faces.map((box) => box.top)),
      bottom: Math.max(...faces.map((box) => box.bottom)),
    };
  }).filter(Boolean);
}

// Give each layer a separate band of the W/D/L boxes and skip lane. Only
// the x coordinates vary between routes sharing the same pair of picks.
function positionLink(link, geometry, ids, lane, layer, layerCount) {
  const start = geometry.get(link.fromMatchId);
  const end = geometry.get(link.toMatchId);
  const a = start.boxes[link.from];
  const b = end.boxes[link.to];
  const skipped = skippedOverlayMatchIds(ids, link.fromMatchId, link.toMatchId);
  const bounds = skippedRowBounds(geometry, skipped);
  const corridor = skipped.length ? {
    enterY: (start.card.bottom + geometry.get(skipped[0]).card.top) / 2,
    exitY: (geometry.get(skipped.at(-1)).card.bottom + end.card.top) / 2,
  } : {};
  const points = (edge) => {
    const fraction = (layer + edge) / layerCount;
    const x = (box) => box.left + (box.right - box.left) * (0.08 + 0.84 * fraction);
    return overlayHopPoints(
      { x: x(a), y: a.bottom }, { x: x(b), y: b.top }, bounds,
      lane.left + fraction * (lane.right - lane.left), corridor,
    );
  };
  const left = points(0);
  const right = points(1);
  return { ...link, points: left.map((p, i) => ({ ...p, dx: right[i].x - p.x })) };
}

function trace(ctx, link, fraction) {
  const [first] = link.points;
  ctx.moveTo(first.x + fraction * first.dx, first.y);
  for (let i = 1; i < link.points.length; i += 1) {
    const p = link.points[i];
    ctx.lineTo(p.x + fraction * p.dx, p.y);
  }
}

function traceRoute(ctx, plan, index, grouped) {
  ctx.beginPath();
  for (const links of plan.steps) {
    const digit = Math.floor(index / links[0].stride) % links.length;
    const link = links[digit];
    trace(ctx, link, grouped ? 0.5 : (linkSlot(link, index) + 0.5) / link.count);
  }
  ctx.stroke();
}

// Invert the fan at the pointer position. Hit testing uses one entry per
// distinct connection, regardless of how many routes have been painted.
function nearestLine(plans, x, y, grouped) {
  let best = null;
  let distance = 9;
  for (const plan of plans) {
    for (const links of plan.steps) {
      for (const link of links) {
        for (let i = 1; i < link.points.length; i += 1) {
          const a = link.points[i - 1];
          const b = link.points[i];
          if (y < a.y - distance || y > b.y + distance) continue;
          const t = a.y === b.y ? 0 : Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y)));
          const left = a.x + (b.x - a.x) * t;
          const span = a.dx + (b.dx - a.dx) * t;
          const slot = grouped ? 0 : Math.max(0, Math.min(link.count - 1, Math.floor((x - left) / span * link.count)));
          const f = grouped ? 0.5 : (slot + 0.5) / link.count;
          const d = distanceToSegment(x, y, a.x + a.dx * f, a.y, b.x + b.dx * f, b.y);
          if (d < distance) {
            best = { template: plan.template, index: linkRouteIndex(link, slot), link, slot };
            distance = d;
          }
        }
      }
    }
  }
  return best;
}

/**
 * Draw every link immediately. In individual mode, paint every route in
 * short batches, without retaining a path or a hit record for every bet.
 */
export function drawOverlay(stack, matches, sources, ctx, front, grouped, status, highlight) {
  const geometry = measureOverlayGeometry(stack, matches);
  if (!geometry || !ctx || !front) return;
  const ids = matches.map((match) => match.id);
  const lane = overlaySkipLane(stack, geometry);
  const plans = sources.filter((source) => source.steps.length).map((source, i, layers) => ({
    ...source,
    steps: source.steps.map((links) =>
      links.map((link) => positionLink(link, geometry, ids, lane, i, layers.length))),
  }));
  const total = plans.reduce((sum, plan) => sum + plan.total, 0);
  const canvas = ctx.canvas;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = grouped ? 0.9 : 0.24;
  ctx.lineWidth = grouped ? 3 : 1;
  for (const plan of plans) {
    ctx.strokeStyle = layerColour(plan.template);
    ctx.setLineDash(templateLineDash(plan.template.styleIndex));
    ctx.beginPath();
    for (const links of plan.steps) {
      for (const link of links) trace(ctx, link, 0.5);
    }
    ctx.stroke();
  }

  stack.pickLine = (x, y) => nearestLine(plans, x, y, grouped);
  const cards = new Map([...stack.querySelectorAll(".match-card")].map((card) => [card.dataset.matchId, card]));
  stack.highlightRoute = (selection) => {
    stack.querySelectorAll(".is-on-route").forEach((box) => box.classList.remove("is-on-route"));
    const layer = sources.find((source) => source.template.id === selection?.templateId);
    layer?.template.matches.forEach((match, i) => {
      cards.get(match.id)?.querySelector(`.outcome[data-outcome="${selection.picks[i]}"]`)?.classList.add("is-on-route");
    });
    front.clearRect(0, 0, stack.clientWidth, stack.clientHeight);
    const plan = plans.find((item) => item.template.id === selection?.templateId);
    canvas.style.opacity = plan ? "0.24" : "1";
    if (!plan) return;
    front.lineCap = "round";
    front.lineJoin = "round";
    front.lineWidth = 5;
    front.strokeStyle = overlayRouteColour(selection.index, plan.total).css;
    front.setLineDash(templateLineDash(plan.template.styleIndex));
    traceRoute(front, plan, selection.index, grouped);
  };
  stack.highlightRoute(highlight);

  cancelAnimationFrame(stack.paintFrame);
  if (grouped || !total) return;
  ctx.globalAlpha = total > 250 ? 0.67 : 0.94;
  ctx.lineWidth = total > 250 ? 1 : total > 24 ? 1.6 : 3;
  let layer = 0;
  let index = 0;
  let painted = 0;
  const batch = () => {
    if (!stack.isConnected) return;
    const deadline = performance.now() + 6;
    let budget = 2500;
    while (layer < plans.length && budget > 0 && performance.now() < deadline) {
      const plan = plans[layer];
      if (index === 0) ctx.setLineDash(templateLineDash(plan.template.styleIndex));
      ctx.strokeStyle = overlayRouteColour(index, plan.total).css;
      traceRoute(ctx, plan, index, false);
      budget -= plan.steps.length;
      index += 1;
      painted += 1;
      if (index === plan.total) {
        index = 0;
        layer += 1;
      }
    }
    if (layer < plans.length) {
      status.textContent = `Drawing individual routes · ${formatCount(painted)} of ${formatCount(total)}`;
      stack.paintFrame = requestAnimationFrame(batch);
    } else {
      status.textContent = `All ${formatCount(total)} routes drawn. Tap a line to follow it.`;
    }
  };
  batch();
}
