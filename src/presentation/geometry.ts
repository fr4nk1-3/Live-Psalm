import { createId, normaliseObject } from './defaults';
import {
  MIN_OBJECT_SIZE,
  PresentationObject,
  PresentationTheme
} from './types';

/** Geometry and object-stack helpers. All coordinates are logical canvas units. */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal';
  /** Logical canvas coordinate of the guide line. */
  position: number;
  kind: 'edge' | 'center' | 'grid' | 'gap';
  /** Optional extent for gap guides (logical coordinates). */
  start?: number;
  end?: number;
}

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type ArrangeAction = 'forward' | 'backward' | 'front' | 'back';

export function objectRect(object: PresentationObject): Rect {
  return { x: object.x, y: object.y, width: object.width, height: object.height };
}

export function selectionBounds(objects: PresentationObject[]): Rect | null {
  if (objects.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const object of objects) {
    left = Math.min(left, object.x);
    top = Math.min(top, object.y);
    right = Math.max(right, object.x + object.width);
    bottom = Math.max(bottom, object.y + object.height);
  }
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** Point-in-object test that accounts for rotation. */
export function hitTestObject(object: PresentationObject, x: number, y: number): boolean {
  const cx = object.x + object.width / 2;
  const cy = object.y + object.height / 2;
  let px = x;
  let py = y;
  if (object.rotation) {
    const angle = (-object.rotation * Math.PI) / 180;
    const dx = x - cx;
    const dy = y - cy;
    px = cx + dx * Math.cos(angle) - dy * Math.sin(angle);
    py = cy + dx * Math.sin(angle) + dy * Math.cos(angle);
  }
  return (
    px >= object.x &&
    px <= object.x + object.width &&
    py >= object.y &&
    py <= object.y + object.height
  );
}

/** Top-most object under a point (visible and unlocked first). */
export function hitTest(
  objects: PresentationObject[],
  x: number,
  y: number,
  options: { includeLocked?: boolean; includeHidden?: boolean } = {}
): PresentationObject | null {
  const ordered = [...objects].sort((a, b) => b.zIndex - a.zIndex);
  for (const object of ordered) {
    if (!options.includeHidden && !object.visible) continue;
    if (!options.includeLocked && object.locked) continue;
    if (hitTestObject(object, x, y)) return object;
  }
  return null;
}

/** Expands selection so a group is always selected as a unit. */
export function expandSelectionForGroups(
  objects: PresentationObject[],
  ids: string[],
  individual = false
): string[] {
  if (individual) return ids;
  const groups = new Set<string>();
  objects.forEach(object => {
    if (object.groupId && ids.includes(object.id)) groups.add(object.groupId);
  });
  if (groups.size === 0) return ids;
  const next = new Set(ids);
  objects.forEach(object => {
    if (object.groupId && groups.has(object.groupId)) next.add(object.id);
  });
  return [...next];
}

export function selectedObjects(objects: PresentationObject[], ids: string[]): PresentationObject[] {
  return objects.filter(object => ids.includes(object.id));
}

export function normaliseZOrder(objects: PresentationObject[]): PresentationObject[] {
  const ordered = [...objects].sort((a, b) => a.zIndex - b.zIndex);
  ordered.forEach((object, index) => {
    object.zIndex = index;
  });
  return ordered;
}

export function translateObjects(
  objects: PresentationObject[],
  ids: string[],
  dx: number,
  dy: number
): PresentationObject[] {
  return objects.map(object =>
    ids.includes(object.id) && !object.locked
      ? { ...object, x: object.x + dx, y: object.y + dy }
      : object
  );
}

function nearestDelta(value: number, targets: number[], threshold: number): { delta: number; target: number } | null {
  let best: { delta: number; target: number } | null = null;
  for (const target of targets) {
    const delta = target - value;
    if (Math.abs(delta) > threshold) continue;
    if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { delta, target };
  }
  return best;
}

export interface MoveSnapOptions {
  canvas: { width: number; height: number };
  /** Objects that are *not* moving. */
  others: PresentationObject[];
  snapToGrid: boolean;
  gridSize: number;
  snapToObjects: boolean;
  /** Distance in logical units within which snapping engages. */
  threshold: number;
  equalSpacing: boolean;
}

export interface MoveSnapResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

/**
 * Computes a snapped translation for the current selection.
 *
 * Snapping works on the selection's bounding box: each of its edges and its
 * centre is compared to sibling edges/centres, the canvas edges/centre, and the
 * grid. The nearest candidate on each axis wins, which is what makes dragging
 * feel magnetic rather than jumpy.
 */
export function snapMove(
  ids: string[],
  objects: PresentationObject[],
  dx: number,
  dy: number,
  options: MoveSnapOptions
): MoveSnapResult {
  const moving = selectedObjects(objects, ids);
  const bounds = selectionBounds(moving);
  if (!bounds) return { dx, dy, guides: [] };

  const xTargets: { value: number; kind: SnapGuide['kind'] }[] = [];
  const yTargets: { value: number; kind: SnapGuide['kind'] }[] = [];
  const { canvas } = options;
  xTargets.push({ value: 0, kind: 'edge' }, { value: canvas.width / 2, kind: 'center' }, { value: canvas.width, kind: 'edge' });
  yTargets.push({ value: 0, kind: 'edge' }, { value: canvas.height / 2, kind: 'center' }, { value: canvas.height, kind: 'edge' });
  if (options.snapToObjects) {
    for (const other of options.others) {
      if (!other.visible || ids.includes(other.id)) continue;
      xTargets.push(
        { value: other.x, kind: 'edge' },
        { value: other.x + other.width / 2, kind: 'center' },
        { value: other.x + other.width, kind: 'edge' }
      );
      yTargets.push(
        { value: other.y, kind: 'edge' },
        { value: other.y + other.height / 2, kind: 'center' },
        { value: other.y + other.height, kind: 'edge' }
      );
    }
  }

  const xLines = [bounds.x + dx, bounds.x + bounds.width / 2 + dx, bounds.x + bounds.width + dx];
  const yLines = [bounds.y + dy, bounds.y + bounds.height / 2 + dy, bounds.y + bounds.height + dy];

  let bestX: { delta: number; target: number; kind: SnapGuide['kind'] } | null = null;
  let bestY: { delta: number; target: number; kind: SnapGuide['kind'] } | null = null;
  for (const line of xLines) {
    for (const candidate of xTargets) {
      const delta = candidate.value - line;
      if (Math.abs(delta) > options.threshold) continue;
      if (!bestX || Math.abs(delta) < Math.abs(bestX.delta)) {
        bestX = { delta, target: candidate.value, kind: candidate.kind };
      }
    }
  }
  for (const line of yLines) {
    for (const candidate of yTargets) {
      const delta = candidate.value - line;
      if (Math.abs(delta) > options.threshold) continue;
      if (!bestY || Math.abs(delta) < Math.abs(bestY.delta)) {
        bestY = { delta, target: candidate.value, kind: candidate.kind };
      }
    }
  }

  let nextDx = dx;
  let nextDy = dy;
  const guides: SnapGuide[] = [];
  if (bestX) {
    nextDx = dx + bestX.delta;
    guides.push({ orientation: 'vertical', position: bestX.target, kind: bestX.kind });
  } else if (options.snapToGrid && options.gridSize > 0) {
    const target = Math.round((bounds.x + dx) / options.gridSize) * options.gridSize;
    nextDx = dx + (target - (bounds.x + dx));
  }
  if (bestY) {
    nextDy = dy + bestY.delta;
    guides.push({ orientation: 'horizontal', position: bestY.target, kind: bestY.kind });
  } else if (options.snapToGrid && options.gridSize > 0) {
    const target = Math.round((bounds.y + dy) / options.gridSize) * options.gridSize;
    nextDy = dy + (target - (bounds.y + dy));
  }

  // Equal-spacing assistance: when the selection sits between two siblings, a
  // candidate position gives it the same gap on both sides.
  if (options.equalSpacing && options.snapToObjects) {
    const gapX = equalGapDelta(bounds, nextDx, options.others, 'x', options.threshold);
    if (gapX) {
      nextDx += gapX.delta;
      guides.push({
        orientation: 'vertical',
        position: gapX.position,
        kind: 'gap',
        start: gapX.start,
        end: gapX.end
      });
    }
    const gapY = equalGapDelta(bounds, nextDy, options.others, 'y', options.threshold);
    if (gapY) {
      nextDy += gapY.delta;
      guides.push({
        orientation: 'horizontal',
        position: gapY.position,
        kind: 'gap',
        start: gapY.start,
        end: gapY.end
      });
    }
  }

  return { dx: nextDx, dy: nextDy, guides };
}

function equalGapDelta(
  bounds: Rect,
  delta: number,
  others: PresentationObject[],
  axis: 'x' | 'y',
  threshold: number
): { delta: number; position: number; start: number; end: number } | null {
  const size = axis === 'x' ? bounds.width : bounds.height;
  const position = (axis === 'x' ? bounds.x : bounds.y) + delta;
  const intervals = others
    .filter(object => object.visible)
    .map(object => ({
      start: axis === 'x' ? object.x : object.y,
      end: axis === 'x' ? object.x + object.width : object.y + object.height
    }))
    .sort((a, b) => a.start - b.start);
  let best: { delta: number; position: number; start: number; end: number } | null = null;
  for (let index = 0; index < intervals.length - 1; index += 1) {
    const left = intervals[index];
    const right = intervals[index + 1];
    const available = right.start - left.end;
    if (available <= size) continue;
    const candidate = left.end + (available - size) / 2;
    const gap = candidate - left.end;
    if (Math.abs(candidate - position) > threshold) continue;
    if (!best || Math.abs(candidate - position) < Math.abs(best.position - position)) {
      best = {
        delta: candidate - position,
        position: candidate + size / 2,
        start: left.end,
        end: right.start
      };
      if (gap < 0) best = null;
    }
  }
  return best;
}

export function alignObjects(
  objects: PresentationObject[],
  ids: string[],
  canvas: { width: number; height: number },
  edge: AlignEdge,
  relativeTo: 'selection' | 'canvas'
): PresentationObject[] {
  const moving = selectedObjects(objects, ids);
  if (moving.length === 0) return objects;
  const reference: Rect =
    relativeTo === 'selection' && moving.length > 1
      ? selectionBounds(moving) || { x: 0, y: 0, width: canvas.width, height: canvas.height }
      : { x: 0, y: 0, width: canvas.width, height: canvas.height };
  return objects.map(object => {
    if (!ids.includes(object.id) || object.locked) return object;
    const next = { ...object };
    if (edge === 'left') next.x = reference.x;
    if (edge === 'center') next.x = reference.x + (reference.width - object.width) / 2;
    if (edge === 'right') next.x = reference.x + reference.width - object.width;
    if (edge === 'top') next.y = reference.y;
    if (edge === 'middle') next.y = reference.y + (reference.height - object.height) / 2;
    if (edge === 'bottom') next.y = reference.y + reference.height - object.height;
    next.x = Math.round(next.x);
    next.y = Math.round(next.y);
    return next;
  });
}

export function distributeObjects(
  objects: PresentationObject[],
  ids: string[],
  axis: 'horizontal' | 'vertical'
): PresentationObject[] {
  const moving = objects.filter(object => ids.includes(object.id) && !object.locked);
  if (moving.length < 3) return objects;
  const sorted = [...moving].sort((a, b) =>
    axis === 'horizontal' ? a.x + a.width / 2 - (b.x + b.width / 2) : a.y + a.height / 2 - (b.y + b.height / 2)
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const start = axis === 'horizontal' ? first.x : first.y;
  const end = axis === 'horizontal' ? last.x + last.width : last.y + last.height;
  const totalSize = sorted.reduce(
    (sum, object) => sum + (axis === 'horizontal' ? object.width : object.height),
    0
  );
  const gap = (end - start - totalSize) / (sorted.length - 1);
  let cursor = start;
  const positions = new Map<string, number>();
  for (const object of sorted) {
    positions.set(object.id, Math.round(cursor));
    cursor += (axis === 'horizontal' ? object.width : object.height) + gap;
  }
  return objects.map(object => {
    const position = positions.get(object.id);
    if (position === undefined) return object;
    return axis === 'horizontal' ? { ...object, x: position } : { ...object, y: position };
  });
}

export function arrangeObjects(
  objects: PresentationObject[],
  ids: string[],
  action: ArrangeAction
): PresentationObject[] {
  const ordered = [...objects].sort((a, b) => a.zIndex - b.zIndex);
  const selected = ordered.filter(object => ids.includes(object.id));
  if (selected.length === 0) return objects;
  const others = ordered.filter(object => !ids.includes(object.id));
  let next: PresentationObject[];
  if (action === 'front') {
    next = [...others, ...selected];
  } else if (action === 'back') {
    next = [...selected, ...others];
  } else {
    next = [...ordered];
    if (action === 'forward') {
      for (let index = next.length - 2; index >= 0; index -= 1) {
        if (ids.includes(next[index].id) && !ids.includes(next[index + 1].id)) {
          [next[index], next[index + 1]] = [next[index + 1], next[index]];
        }
      }
    } else {
      for (let index = 1; index < next.length; index += 1) {
        if (ids.includes(next[index].id) && !ids.includes(next[index - 1].id)) {
          [next[index], next[index - 1]] = [next[index - 1], next[index]];
        }
      }
    }
  }
  return next.map((object, index) => ({ ...object, zIndex: index }));
}

export function reorderLayer(
  objects: PresentationObject[],
  sourceId: string,
  targetId: string,
  position: 'above' | 'below' = 'above'
): PresentationObject[] {
  const ordered = [...objects].sort((a, b) => a.zIndex - b.zIndex);
  const from = ordered.findIndex(object => object.id === sourceId);
  const to = ordered.findIndex(object => object.id === targetId);
  if (from < 0 || to < 0 || from === to) return objects;
  const [moved] = ordered.splice(from, 1);
  const targetIndex = ordered.findIndex(object => object.id === targetId);
  ordered.splice(position === 'above' ? targetIndex + 1 : targetIndex, 0, moved);
  return ordered.map((object, index) => ({ ...object, zIndex: index }));
}

export function duplicateObjects(
  objects: PresentationObject[],
  ids: string[],
  offset = 32
): { objects: PresentationObject[]; newIds: string[] } {
  const sources = objects.filter(object => ids.includes(object.id));
  if (sources.length === 0) return { objects, newIds: [] };
  const groupMap = new Map<string, string>();
  const maxZ = objects.reduce((max, object) => Math.max(max, object.zIndex), -1);
  const copies = sources.map((source, index) => {
    const copy: PresentationObject = JSON.parse(JSON.stringify(source));
    copy.id = createId('obj');
    copy.name = source.name;
    copy.x += offset;
    copy.y += offset;
    copy.zIndex = maxZ + 1 + index;
    if (source.groupId) {
      if (!groupMap.has(source.groupId)) groupMap.set(source.groupId, createId('group'));
      copy.groupId = groupMap.get(source.groupId);
    }
    return copy;
  });
  return { objects: [...objects, ...copies], newIds: copies.map(copy => copy.id) };
}

export function groupObjects(objects: PresentationObject[], ids: string[]): PresentationObject[] {
  if (ids.length < 2) return objects;
  const groupId = createId('group');
  return objects.map(object => (ids.includes(object.id) ? { ...object, groupId } : object));
}

export function ungroupObjects(objects: PresentationObject[], ids: string[]): PresentationObject[] {
  return objects.map(object => {
    if (!ids.includes(object.id) || !object.groupId) return object;
    const next = { ...object };
    delete next.groupId;
    return next;
  });
}

/** Rebuilds a normalised object after a structural edit (used by paste/import). */
export function sanitiseObject(
  input: unknown,
  theme: PresentationTheme
): PresentationObject | null {
  return normaliseObject(input, theme);
}

export function clampObjectFrame(object: PresentationObject): PresentationObject {
  return {
    ...object,
    width: Math.max(MIN_OBJECT_SIZE, object.width),
    height: Math.max(MIN_OBJECT_SIZE, object.height)
  };
}

export function snapValueToGrid(value: number, gridSize: number): number {
  if (gridSize <= 0) return value;
  return Math.round(value / gridSize) * gridSize;
}
