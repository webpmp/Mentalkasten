import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { getStroke } from 'perfect-freehand';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowsDiagonal,
  IconArrowUpRight,
  IconChevronDown,
  IconCircle,
  IconEraser,
  IconGridDots,
  IconHexagon,
  IconLine,
  IconPencil,
  IconPointer,
  IconSquare,
  IconTrash,
  IconTriangle,
  IconTypography,
} from '@tabler/icons-react';
import { NoteSketch } from '../types/note';

type BoxShapeKind = 'rect' | 'circle' | 'triangle' | 'hexagon';
type ConnectorKind = 'line' | 'arrow' | 'doubleArrow';
type ShapeKind = ConnectorKind | BoxShapeKind;
type SketchObjectType = 'pen' | ShapeKind | 'text';
type SketchTool = 'select' | SketchObjectType | 'eraser';

function isBoxShape(t: string): t is BoxShapeKind {
  return t === 'rect' || t === 'circle' || t === 'triangle' || t === 'hexagon';
}

function isBoxObject(el: SketchObject): el is BoxObject {
  return isBoxShape(el.type);
}

function isConnector(t: string): t is ConnectorKind {
  return t === 'line' || t === 'arrow' || t === 'doubleArrow';
}

function isLineObject(el: SketchObject): el is LineObject {
  return isConnector(el.type);
}

interface StrokePoint {
  x: number;
  y: number;
  pressure?: number;
}

interface BaseSketchObject {
  id: string;
  color: string;
  strokeWidth: number;
  rotation: number;
}

interface PenObject extends BaseSketchObject {
  type: 'pen';
  points: StrokePoint[];
}

interface LineObject extends BaseSketchObject {
  type: ConnectorKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface BoxObject extends BaseSketchObject {
  type: BoxShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TextObject extends BaseSketchObject {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
}

type SketchObject = PenObject | LineObject | BoxObject | TextObject;

type HandleKind = 'p1' | 'p2' | 'nw' | 'ne' | 'sw' | 'se' | 'rotate';

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export interface SketchCanvasHandle {
  hasStrokes: () => boolean;
  exportSketch: () => NoteSketch | null;
}

interface SketchCanvasProps {
  onInsertSketch: (sketch: NoteSketch) => void;
  onCancel?: () => void;
  compact?: boolean;
}

interface ColorSwatch {
  id: string;
  label: string;
  hex: string;
  lightBorder?: boolean;
}

const COLOR_PALETTES: Array<{ group: string; swatches: ColorSwatch[] }> = [
  {
    group: 'Ink & Neutrals',
    swatches: [
      { id: 'charcoal', label: 'Charcoal ink', hex: '#1C1917' },
      { id: 'slate', label: 'Slate gray', hex: '#334155' },
      { id: 'sepia', label: 'Warm sepia', hex: '#6B5B4D' },
      { id: 'paper-white', label: 'Paper white', hex: '#FAF9F6', lightBorder: true },
    ],
  },
  {
    group: 'Editorial Accents',
    swatches: [
      { id: 'terracotta', label: 'Terracotta', hex: '#B4533C' },
      { id: 'forest', label: 'Forest green', hex: '#2F5D4A' },
      { id: 'indigo', label: 'Muted indigo', hex: '#3B4D7A' },
      { id: 'amber', label: 'Warm amber', hex: '#B47B2B' },
    ],
  },
];

type StrokeWidthId = 'thin' | 'medium' | 'bold';

const STROKE_WIDTH_OPTIONS: Array<{
  id: StrokeWidthId;
  label: string;
  size: number;
  dotClass: string;
}> = [
  { id: 'thin', label: 'Thin stroke', size: 3.0, dotClass: 'w-1.5 h-1.5' },
  { id: 'medium', label: 'Medium stroke', size: 5.4, dotClass: 'w-2.5 h-2.5' },
  { id: 'bold', label: 'Bold stroke', size: 8.6, dotClass: 'w-3.5 h-3.5' },
];

const STROKE_WIDTH_PX: Record<StrokeWidthId, number> = {
  thin: 3.0,
  medium: 5.4,
  bold: 8.6,
};

const CONNECTOR_OPTIONS: Array<{
  id: ConnectorKind;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string; stroke?: number }>;
}> = [
  { id: 'line', label: 'Line', title: 'Straight line (hold Shift to snap 45°)', icon: IconLine },
  { id: 'arrow', label: 'Arrow', title: 'Arrow (hold Shift to snap 45°)', icon: IconArrowUpRight },
  { id: 'doubleArrow', label: 'Double Arrow', title: 'Double arrow (hold Shift to snap 45°)', icon: IconArrowsDiagonal },
];

const SHAPE_OPTIONS: Array<{
  id: BoxShapeKind | 'text';
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string; stroke?: number }>;
}> = [
  { id: 'rect', label: 'Rectangle', title: 'Rectangle (hold Shift for square)', icon: IconSquare },
  { id: 'circle', label: 'Circle', title: 'Circle (hold Shift for circle)', icon: IconCircle },
  { id: 'triangle', label: 'Triangle', title: 'Triangle (hold Shift for equilateral)', icon: IconTriangle },
  { id: 'hexagon', label: 'Hexagon', title: 'Hexagon (hold Shift for regular hexagon)', icon: IconHexagon },
  { id: 'text', label: 'Text', title: 'Text', icon: IconTypography },
];

const TOOL_OPTIONS: Array<{
  id: SketchTool;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string; stroke?: number }>;
}> = [
  {
    id: 'select',
    label: 'Select',
    title: 'Select, move, resize, or rotate',
    icon: IconPointer,
  },
  {
    id: 'pen',
    label: 'Freehand pen',
    title: 'Freehand pen',
    icon: IconPencil,
  },
  {
    id: 'line',
    label: 'Line',
    title: 'Straight line (hold Shift to snap 45°)',
    icon: IconLine,
  },
  {
    id: 'arrow',
    label: 'Arrow',
    title: 'Arrow (hold Shift to snap 45°)',
    icon: IconArrowUpRight,
  },
  ...SHAPE_OPTIONS,
  {
    id: 'eraser',
    label: 'Eraser',
    title: 'Eraser',
    icon: IconEraser,
  },
];

function normalizeHexColor(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return null;
}

function isLightHex(hex: string): boolean {
  const norm = normalizeHexColor(hex);
  if (!norm) return false;
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.82;
}

function createSketchId(): string {
  return `sk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function detectIsIPad(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function detectHasTouch(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

function getSvgPathFromStroke(stroke: number[][]): Path2D {
  const path = new Path2D();
  if (!stroke.length) return path;

  const d: (string | number)[] = [];
  const [first, ...rest] = stroke;
  d.push('M', first[0], first[1], 'Q');

  for (let i = 0; i < rest.length; i += 1) {
    const p0 = i === 0 ? first : rest[i - 1];
    const p1 = rest[i];
    const mx = (p0[0] + p1[0]) / 2;
    const my = (p0[1] + p1[1]) / 2;
    d.push(p0[0], p0[1], mx, my);
  }
  d.push('Z');
  return new Path2D(d.join(' '));
}

function createObjectId(): string {
  return `obj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

let textMeasureCtx: CanvasRenderingContext2D | null = null;
function measureTextWidth(text: string, fontSize: number): number {
  if (typeof document === 'undefined') {
    return Math.max(24, text.length * fontSize * 0.56);
  }
  if (!textMeasureCtx) {
    const c = document.createElement('canvas');
    textMeasureCtx = c.getContext('2d');
  }
  if (!textMeasureCtx) {
    return Math.max(24, text.length * fontSize * 0.56);
  }
  textMeasureCtx.font = `500 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  return Math.max(16, textMeasureCtx.measureText(text).width);
}

function getObjectBounds(el: SketchObject): Bounds {
  let minX = 0;
  let minY = 0;
  let maxX = 0;
  let maxY = 0;

  if (el.type === 'pen') {
    if (el.points.length === 0) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0, cx: 0, cy: 0, width: 0, height: 0 };
    }
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
    for (const p of el.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = Math.max(4, el.strokeWidth * 0.7);
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;
  } else if (el.type === 'line' || el.type === 'arrow') {
    minX = Math.min(el.x1, el.x2);
    minY = Math.min(el.y1, el.y2);
    maxX = Math.max(el.x1, el.x2);
    maxY = Math.max(el.y1, el.y2);
  } else if (el.type === 'text') {
    const measuredW = measureTextWidth(el.text, el.fontSize);
    const estHeight = Math.max(18, el.fontSize * 1.25);
    minX = el.x;
    minY = el.y - el.fontSize * 0.85;
    maxX = el.x + measuredW;
    maxY = minY + estHeight;
  } else if (isBoxObject(el)) {
    minX = Math.min(el.x, el.x + el.width);
    minY = Math.min(el.y, el.y + el.height);
    maxX = Math.max(el.x, el.x + el.width);
    maxY = Math.max(el.y, el.y + el.height);
  }

  const width = maxX - minX;
  const height = maxY - minY;
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    width,
    height,
  };
}

function toLocalPoint(px: number, py: number, cx: number, cy: number, rotation: number): { x: number; y: number } {
  if (!rotation) return { x: px, y: py };
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

function toWorldPoint(px: number, py: number, cx: number, cy: number, rotation: number): { x: number; y: number } {
  if (!rotation) return { x: px, y: py };
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

const ROTATE_HANDLE_OFFSET = 28;
const HANDLE_HIT_RADIUS = 18;
const HANDLE_DRAW_RADIUS = 7;

function getObjectHandles(el: SketchObject, zoom = 1): Array<{ kind: HandleKind; x: number; y: number }> {
  const b = getObjectBounds(el);

  if (isLineObject(el)) {
    const p1 = toWorldPoint(el.x1, el.y1, b.cx, b.cy, el.rotation);
    const p2 = toWorldPoint(el.x2, el.y2, b.cx, b.cy, el.rotation);
    return [
      { kind: 'p1', x: p1.x, y: p1.y },
      { kind: 'p2', x: p2.x, y: p2.y },
    ];
  }

  const rotateWorld = toWorldPoint(b.cx, b.minY - ROTATE_HANDLE_OFFSET / zoom, b.cx, b.cy, el.rotation);
  return [
    { kind: 'nw', ...toWorldPoint(b.minX, b.minY, b.cx, b.cy, el.rotation) },
    { kind: 'ne', ...toWorldPoint(b.maxX, b.minY, b.cx, b.cy, el.rotation) },
    { kind: 'sw', ...toWorldPoint(b.minX, b.maxY, b.cx, b.cy, el.rotation) },
    { kind: 'se', ...toWorldPoint(b.maxX, b.maxY, b.cx, b.cy, el.rotation) },
    { kind: 'rotate', x: rotateWorld.x, y: rotateWorld.y },
  ];
}

function hitTestHandle(el: SketchObject, x: number, y: number, zoom = 1): HandleKind | null {
  const handles = getObjectHandles(el, zoom);
  const hitRadius = HANDLE_HIT_RADIUS / zoom;
  for (const h of handles) {
    if (Math.hypot(x - h.x, y - h.y) <= hitRadius) {
      return h.kind;
    }
  }
  return null;
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hitTestObject(el: SketchObject, wx: number, wy: number, tolerance = 14): boolean {
  const b = getObjectBounds(el);
  const local = toLocalPoint(wx, wy, b.cx, b.cy, el.rotation);
  const lx = local.x;
  const ly = local.y;

  if (el.type === 'line' || el.type === 'arrow') {
    return pointToSegmentDist(lx, ly, el.x1, el.y1, el.x2, el.y2) <= tolerance + el.strokeWidth * 0.5;
  }

  if (el.type === 'pen') {
    if (lx < b.minX - tolerance || lx > b.maxX + tolerance || ly < b.minY - tolerance || ly > b.maxY + tolerance) {
      return false;
    }
    for (let i = 0; i < el.points.length; i += 1) {
      const p1 = el.points[i];
      if (i === 0) {
        if (Math.hypot(lx - p1.x, ly - p1.y) <= tolerance + el.strokeWidth * 0.5) return true;
      } else {
        const p0 = el.points[i - 1];
        if (pointToSegmentDist(lx, ly, p0.x, p0.y, p1.x, p1.y) <= tolerance + el.strokeWidth * 0.5) {
          return true;
        }
      }
    }
    return false;
  }

  // rect / circle: allow clicking inside or near the outline
  return lx >= b.minX - tolerance && lx <= b.maxX + tolerance && ly >= b.minY - tolerance && ly <= b.maxY + tolerance;
}

function renderObjectToContext(ctx: CanvasRenderingContext2D, el: SketchObject) {
  const b = getObjectBounds(el);
  ctx.save();
  if (el.rotation) {
    ctx.translate(b.cx, b.cy);
    ctx.rotate(el.rotation);
    ctx.translate(-b.cx, -b.cy);
  }

  ctx.globalCompositeOperation = 'source-over';

  if (el.type === 'pen') {
    if (el.points.length > 0) {
      const inputPoints = el.points.map((p) => [p.x, p.y, p.pressure ?? 0.5]);
      const outline = getStroke(inputPoints, {
        size: el.strokeWidth,
        thinning: 0.55,
        smoothing: 0.55,
        streamline: 0.5,
        simulatePressure: el.points.every((p) => (p.pressure ?? 0.5) === 0.5),
      });
      if (outline.length) {
        const path = getSvgPathFromStroke(outline);
        ctx.fillStyle = el.color;
        ctx.fill(path);
      }
    }
    ctx.restore();
    return;
  }

  if (el.type === 'text') {
    ctx.font = `500 ${el.fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = el.color;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(el.text, el.x, el.y);
    ctx.restore();
    return;
  }

  const lineWidth = Math.max(1.8, el.strokeWidth * 0.7);
  ctx.strokeStyle = el.color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.type === 'line') {
    ctx.beginPath();
    ctx.moveTo(el.x1, el.y1);
    ctx.lineTo(el.x2, el.y2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (el.type === 'arrow' || el.type === 'doubleArrow') {
    const dx = el.x2 - el.x1;
    const dy = el.y2 - el.y1;
    const dist = Math.hypot(dx, dy);
    if (dist >= 1) {
      const angle = Math.atan2(dy, dx);
      const headLen = Math.min(Math.max(11, lineWidth * 4.2), Math.max(8, dist * 0.48));
      const headAngle = Math.PI / 6.5;

      ctx.beginPath();
      ctx.moveTo(el.x1, el.y1);
      ctx.lineTo(el.x2, el.y2);
      ctx.moveTo(
        el.x2 - headLen * Math.cos(angle - headAngle),
        el.y2 - headLen * Math.sin(angle - headAngle)
      );
      ctx.lineTo(el.x2, el.y2);
      ctx.lineTo(
        el.x2 - headLen * Math.cos(angle + headAngle),
        el.y2 - headLen * Math.sin(angle + headAngle)
      );
      if (el.type === 'doubleArrow') {
        const revAngle = angle + Math.PI;
        ctx.moveTo(
          el.x1 - headLen * Math.cos(revAngle - headAngle),
          el.y1 - headLen * Math.sin(revAngle - headAngle)
        );
        ctx.lineTo(el.x1, el.y1);
        ctx.lineTo(
          el.x1 - headLen * Math.cos(revAngle + headAngle),
          el.y1 - headLen * Math.sin(revAngle + headAngle)
        );
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (el.type === 'rect') {
    const x = Math.min(el.x, el.x + el.width);
    const y = Math.min(el.y, el.y + el.height);
    const w = Math.abs(el.width);
    const h = Math.abs(el.height);
    if (w >= 0.5 || h >= 0.5) {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (el.type === 'circle') {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const rx = Math.abs(el.width) / 2;
    const ry = Math.abs(el.height) / 2;
    if (rx >= 0.5 || ry >= 0.5) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (el.type === 'triangle') {
    const x = Math.min(el.x, el.x + el.width);
    const y = Math.min(el.y, el.y + el.height);
    const w = Math.abs(el.width);
    const h = Math.abs(el.height);
    if (w >= 0.5 || h >= 0.5) {
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.stroke();
    }
  } else if (el.type === 'hexagon') {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const rx = Math.abs(el.width) / 2;
    const ry = Math.abs(el.height) / 2;
    if (rx >= 0.5 || ry >= 0.5) {
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI / 3) * i - Math.PI / 2;
        const px = cx + rx * Math.cos(angle);
        const py = cy + ry * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  ctx.restore();
}

function renderSelectionOverlay(ctx: CanvasRenderingContext2D, el: SketchObject, zoom = 1) {
  const b = getObjectBounds(el);
  const handles = getObjectHandles(el, zoom);
  const inv = 1 / zoom;

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';

  // Bounding box outline in rotated space
  ctx.save();
  if (el.rotation) {
    ctx.translate(b.cx, b.cy);
    ctx.rotate(el.rotation);
    ctx.translate(-b.cx, -b.cy);
  }
  ctx.strokeStyle = '#3B82F6';
  ctx.lineWidth = 1.5 * inv;
  ctx.setLineDash([5 * inv, 4 * inv]);
  if (!isLineObject(el)) {
    ctx.strokeRect(b.minX, b.minY, b.width, b.height);
    // Stem to rotation handle (only for rect, circle, triangle, hexagon, pen, text)
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(b.cx, b.minY);
    ctx.lineTo(b.cx, b.minY - ROTATE_HANDLE_OFFSET * inv);
    ctx.stroke();
  }
  ctx.restore();

  // Draw crisp, touch-friendly circular handles in world space at constant screen size
  for (const h of handles) {
    ctx.beginPath();
    ctx.arc(
      h.x,
      h.y,
      (h.kind === 'rotate' ? HANDLE_DRAW_RADIUS + 0.5 : HANDLE_DRAW_RADIUS) * inv,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = h.kind === 'rotate' ? '#EFF6FF' : '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2 * inv;
    ctx.strokeStyle = '#3B82F6';
    ctx.stroke();
  }

  ctx.restore();
}

function renderElementsToContext(
  ctx: CanvasRenderingContext2D,
  elements: SketchObject[],
  width: number,
  height: number,
  selectedId?: string | null,
  view?: { zoom: number; panX: number; panY: number }
) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);

  if (view && (view.zoom !== 1 || view.panX !== 0 || view.panY !== 0)) {
    ctx.translate(view.panX, view.panY);
    ctx.scale(view.zoom, view.zoom);
  }

  for (const el of elements) {
    renderObjectToContext(ctx, el);
  }

  if (selectedId) {
    const selected = elements.find((e) => e.id === selectedId);
    if (selected) {
      renderSelectionOverlay(ctx, selected, view?.zoom ?? 1);
    }
  }

  ctx.restore();
}

export const SketchCanvas = forwardRef<SketchCanvasHandle, SketchCanvasProps>(
  function SketchCanvas({ onInsertSketch, onCancel, compact = false }, ref) {
    const isIPad = useMemo(() => detectIsIPad(), []);
    const hasTouch = useMemo(() => detectHasTouch(), []);

    const [tool, setTool] = useState<SketchTool>('pen');
    const [strokeWidth, setStrokeWidth] = useState<StrokeWidthId>('thin');
    const [penColor, setPenColor] = useState<string>('#1C1917');
    const [hexInput, setHexInput] = useState<string>('#1C1917');
    const [colorMenuOpen, setColorMenuOpen] = useState(false);
    const [mobileToolMenuOpen, setMobileToolMenuOpen] = useState(false);
    const [mobileStrokeMenuOpen, setMobileStrokeMenuOpen] = useState(false);
    const [desktopStrokeMenuOpen, setDesktopStrokeMenuOpen] = useState(false);
    const [desktopShapesMenuOpen, setDesktopShapesMenuOpen] = useState(false);
    const [desktopConnectorMenuOpen, setDesktopConnectorMenuOpen] = useState(false);
    const [desktopEraserMenuOpen, setDesktopEraserMenuOpen] = useState(false);
    const [lastBoxShape, setLastBoxShape] = useState<BoxShapeKind | 'text'>('rect');
    const [lastConnector, setLastConnector] = useState<ConnectorKind>('line');
    const [pendingText, setPendingText] = useState<{
      x: number;
      y: number;
      value: string;
    } | null>(null);
    const textInputRef = useRef<HTMLInputElement | null>(null);
    const mobileToolRef = useRef<HTMLDivElement | null>(null);
    const mobileStrokeRef = useRef<HTMLDivElement | null>(null);
    const desktopStrokeRef = useRef<HTMLDivElement | null>(null);
    const desktopShapesRef = useRef<HTMLDivElement | null>(null);
    const desktopConnectorRef = useRef<HTMLDivElement | null>(null);
    const desktopEraserRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (
        !mobileToolMenuOpen &&
        !mobileStrokeMenuOpen &&
        !desktopStrokeMenuOpen &&
        !desktopShapesMenuOpen &&
        !desktopEraserMenuOpen
      ) {
        return;
      }
      const handlePointerDown = (e: PointerEvent) => {
        if (mobileToolMenuOpen && mobileToolRef.current && !mobileToolRef.current.contains(e.target as Node)) {
          setMobileToolMenuOpen(false);
        }
        if (mobileStrokeMenuOpen && mobileStrokeRef.current && !mobileStrokeRef.current.contains(e.target as Node)) {
          setMobileStrokeMenuOpen(false);
        }
        if (desktopStrokeMenuOpen && desktopStrokeRef.current && !desktopStrokeRef.current.contains(e.target as Node)) {
          setDesktopStrokeMenuOpen(false);
        }
        if (desktopShapesMenuOpen && desktopShapesRef.current && !desktopShapesRef.current.contains(e.target as Node)) {
          setDesktopShapesMenuOpen(false);
        }
        if (desktopEraserMenuOpen && desktopEraserRef.current && !desktopEraserRef.current.contains(e.target as Node)) {
          setDesktopEraserMenuOpen(false);
        }
      };
      document.addEventListener('pointerdown', handlePointerDown);
      return () => document.removeEventListener('pointerdown', handlePointerDown);
    }, [mobileToolMenuOpen, mobileStrokeMenuOpen, desktopStrokeMenuOpen, desktopShapesMenuOpen, desktopEraserMenuOpen]);
    const [colorMenuPos, setColorMenuPos] = useState<{
      top: number;
      left: number;
    } | null>(null);

    const [showDotGrid, setShowDotGrid] = useState(true);
    const [penOnly, setPenOnly] = useState<boolean>(isIPad);
    const [view, setView] = useState<{ zoom: number; panX: number; panY: number }>({
      zoom: 1,
      panX: 0,
      panY: 0,
    });
    const touchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const pinchStateRef = useRef<{
      startDist: number;
      startZoom: number;
      startPanX: number;
      startPanY: number;
      startMidX: number;
      startMidY: number;
    } | null>(null);

    const [elements, setElements] = useState<SketchObject[]>([]);
    const [redoStack, setRedoStack] = useState<SketchObject[]>([]);
    const [activeElement, setActiveElement] = useState<SketchObject | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const dragStateRef = useRef<{
      mode: 'move' | 'handle';
      handle?: HandleKind;
      objectId: string;
      startX: number;
      startY: number;
      startAngle: number;
      origObject: SketchObject;
      origBounds: Bounds;
    } | null>(null);
    const eraseCommittedRef = useRef(false);

    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const colorBtnRef = useRef<HTMLButtonElement | null>(null);
    const colorPopoverRef = useRef<HTMLDivElement | null>(null);
    const activePointerIdRef = useRef<number | null>(null);
    const canvasDimsRef = useRef<{ width: number; height: number }>({
      width: 640,
      height: 300,
    });

    const canvasHeight = compact ? 240 : 300;
    const numericSize = STROKE_WIDTH_PX[strokeWidth];

    const selectColor = useCallback((hex: string, closePopover = false) => {
      const normalized = normalizeHexColor(hex);
      if (!normalized) return;
      setPenColor(normalized);
      setHexInput(normalized);
      setTool((prev) => (prev === 'eraser' ? 'pen' : prev));
      if (closePopover) {
        setColorMenuOpen(false);
      }
    }, []);

    // Anchor floating color picker popover cleanly in viewport (never clipped by overflow-x-auto toolbar)
    const updateColorMenuPosition = useCallback(() => {
      const btn = colorBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popoverWidth = 260;
      const popoverEstHeight = 252;
      const pad = 12;

      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < popoverEstHeight + pad && rect.top > popoverEstHeight;
      const top = openUpward
        ? Math.max(pad, rect.top - popoverEstHeight - 8)
        : Math.min(window.innerHeight - popoverEstHeight - pad, rect.bottom + 8);

      const centeredLeft = rect.left + rect.width / 2 - popoverWidth / 2;
      const left = Math.max(
        pad,
        Math.min(centeredLeft, window.innerWidth - popoverWidth - pad)
      );

      setColorMenuPos({ top, left });
    }, []);

    useEffect(() => {
      if (!colorMenuOpen) return;
      updateColorMenuPosition();

      const handlePointerDown = (e: PointerEvent) => {
        const target = e.target as Node | null;
        if (
          colorBtnRef.current?.contains(target) ||
          colorPopoverRef.current?.contains(target)
        ) {
          return;
        }
        setColorMenuOpen(false);
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setColorMenuOpen(false);
          colorBtnRef.current?.focus();
        }
      };

      const handleReposition = () => updateColorMenuPosition();

      document.addEventListener('pointerdown', handlePointerDown);
      window.addEventListener('keydown', handleKeyDown, true);
      window.addEventListener('resize', handleReposition);
      window.addEventListener('scroll', handleReposition, true);

      return () => {
        document.removeEventListener('pointerdown', handlePointerDown);
        window.removeEventListener('keydown', handleKeyDown, true);
        window.removeEventListener('resize', handleReposition);
        window.removeEventListener('scroll', handleReposition, true);
      };
    }, [colorMenuOpen, updateColorMenuPosition]);

    // Resize canvas crisply for HiDPI displays (Retina iPads & phones)
    const syncCanvasDimensions = useCallback(() => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const rect = container.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const height = Math.max(180, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvasDimsRef.current = { width, height };
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderElementsToContext(
          ctx,
          activeElement ? [...elements, activeElement] : elements,
          width,
          height,
          tool === 'select' ? selectedId : null,
          view
        );
      }
    }, [activeElement, elements, canvasHeight, selectedId, tool, view]);

    useEffect(() => {
      syncCanvasDimensions();
      const container = containerRef.current;
      if (!container || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => syncCanvasDimensions());
      observer.observe(container);
      return () => observer.disconnect();
    }, [syncCanvasDimensions]);

    // Redraw whenever committed elements, live preview, or selection update
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { width, height } = canvasDimsRef.current;
      renderElementsToContext(
        ctx,
        activeElement ? [...elements, activeElement] : elements,
        width,
        height,
        tool === 'select' ? selectedId : null,
        view
      );
    }, [elements, activeElement, selectedId, tool, view]);

    /**
     * Export a crisp, transparent-background PNG tightly cropped to all drawn strokes & shapes
     * with clean padding so diagrams adapt seamlessly to any card theme.
     */
    const buildTransparentSketch = useCallback(
      (sourceElements: SketchObject[], scale = 2): NoteSketch | null => {
        if (sourceElements.length === 0) return null;
        const { width, height } = canvasDimsRef.current;
        const offscreen = document.createElement('canvas');
        const fullW = Math.floor(width * scale);
        const fullH = Math.floor(height * scale);
        offscreen.width = fullW;
        offscreen.height = fullH;
        const ctx = offscreen.getContext('2d');
        if (!ctx) return null;

        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        renderElementsToContext(ctx, sourceElements, width, height);

        // Compute tight non-transparent bounding box to trim excess blank margins
        const imgData = ctx.getImageData(0, 0, fullW, fullH).data;
        let minX = fullW;
        let minY = fullH;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < fullH; y += 1) {
          const rowOffset = y * fullW * 4;
          for (let x = 0; x < fullW; x += 1) {
            if (imgData[rowOffset + x * 4 + 3] > 6) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        // If all strokes were erased away, return null
        if (maxX < minX || maxY < minY) {
          return null;
        }

        const pad = Math.round(18 * scale);
        const cropX = Math.max(0, minX - pad);
        const cropY = Math.max(0, minY - pad);
        const cropW = Math.min(fullW - cropX, maxX - minX + 1 + pad * 2);
        const cropH = Math.min(fullH - cropY, maxY - minY + 1 + pad * 2);

        const cropped = document.createElement('canvas');
        cropped.width = Math.max(1, cropW);
        cropped.height = Math.max(1, cropH);
        const cropCtx = cropped.getContext('2d');
        if (!cropCtx) return null;

        cropCtx.drawImage(
          offscreen,
          cropX,
          cropY,
          cropW,
          cropH,
          0,
          0,
          cropW,
          cropH
        );

        return {
          id: createSketchId(),
          dataUrl: cropped.toDataURL('image/png'),
          createdAt: Date.now(),
        };
      },
      []
    );

    // Expose imperative handle so Quick Capture's top-bar Save Card can attach an active sketch directly
    useImperativeHandle(
      ref,
      () => ({
        hasStrokes: () => elements.length > 0,
        exportSketch: () => buildTransparentSketch(elements, 2),
      }),
      [elements, buildTransparentSketch]
    );

    const getScreenPoint = (
      e: React.PointerEvent<HTMLCanvasElement>
    ): { x: number; y: number } => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    const clampView = (zoom: number, panX: number, panY: number) => {
      const z = Math.max(1, Math.min(4, zoom));
      if (z <= 1.001) return { zoom: 1, panX: 0, panY: 0 };
      const { width, height } = canvasDimsRef.current;
      const minX = width - width * z;
      const minY = height - height * z;
      return {
        zoom: z,
        panX: Math.min(0, Math.max(minX, panX)),
        panY: Math.min(0, Math.max(minY, panY)),
      };
    };

    const getPointFromPointerEvent = (
      e: React.PointerEvent<HTMLCanvasElement>
    ): StrokePoint => {
      const screen = getScreenPoint(e);
      const pressure =
        e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
      return {
        x: (screen.x - view.panX) / view.zoom,
        y: (screen.y - view.panY) / view.zoom,
        pressure,
      };
    };

    const shouldAcceptPointer = (
      e: React.PointerEvent<HTMLCanvasElement>
    ): boolean => {
      if (e.pointerType === 'mouse') return e.button === 0;
      if (e.pointerType === 'pen') return true;
      if (e.pointerType === 'touch') return !penOnly;
      return true;
    };

    const blurTextInput = useCallback(() => {
      textInputRef.current?.blur();
      const active = document.activeElement as HTMLElement | null;
      if (active && active === textInputRef.current) {
        active.blur();
      }
    }, []);

    const closeAllMenus = useCallback(() => {
      setColorMenuOpen(false);
      setMobileToolMenuOpen(false);
      setMobileStrokeMenuOpen(false);
      setDesktopStrokeMenuOpen(false);
      setDesktopShapesMenuOpen(false);
      setDesktopConnectorMenuOpen(false);
      setDesktopEraserMenuOpen(false);
    }, []);

    useEffect(() => {
      if (tool !== 'text') {
        blurTextInput();
      }
    }, [tool, blurTextInput]);

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      closeAllMenus();
      if (tool !== 'text') {
        blurTextInput();
      }
      if (e.pointerType === 'touch') {
        const sp = getScreenPoint(e);
        touchPointersRef.current.set(e.pointerId, sp);
        if (touchPointersRef.current.size === 2) {
          e.preventDefault();
          const pts = Array.from(touchPointersRef.current.values());
          const dx = pts[1].x - pts[0].x;
          const dy = pts[1].y - pts[0].y;
          pinchStateRef.current = {
            startDist: Math.max(10, Math.hypot(dx, dy)),
            startZoom: view.zoom,
            startPanX: view.panX,
            startPanY: view.panY,
            startMidX: (pts[0].x + pts[1].x) / 2,
            startMidY: (pts[0].y + pts[1].y) / 2,
          };
          // Cancel any in-progress 1-finger stroke so no stray dots are left behind
          activePointerIdRef.current = null;
          setActiveElement(null);
          dragStateRef.current = null;
          return;
        }
      }
      if (!shouldAcceptPointer(e)) return;
      if (tool === 'text') {
        e.preventDefault();
        setErrorMsg(null);
        const pt = getPointFromPointerEvent(e);
        setPendingText({ x: pt.x, y: pt.y, value: '' });
        const inputEl = textInputRef.current;
        if (inputEl) {
          const sx = Math.min(
            Math.max(8, canvasDimsRef.current.width - 56),
            Math.max(8, pt.x * view.zoom + view.panX)
          );
          const sy = Math.max(8, pt.y * view.zoom + view.panY - 20);
          inputEl.style.left = `${sx}px`;
          inputEl.style.top = `${sy}px`;
          inputEl.style.width = '3ch';
          inputEl.value = '';
          inputEl.focus({ preventScroll: true });
        }
        return;
      }

      e.preventDefault();
      if (colorMenuOpen) setColorMenuOpen(false);
      e.currentTarget.setPointerCapture(e.pointerId);
      activePointerIdRef.current = e.pointerId;
      setErrorMsg(null);

      const pt = getPointFromPointerEvent(e);

      if (tool === 'select') {
        // First check handles on the currently selected object
        if (selectedId) {
          const sel = elements.find((el) => el.id === selectedId);
          if (sel) {
            const handle = hitTestHandle(sel, pt.x, pt.y, view.zoom);
            if (handle) {
              const origBounds = getObjectBounds(sel);
              dragStateRef.current = {
                mode: 'handle',
                handle,
                objectId: sel.id,
                startX: pt.x,
                startY: pt.y,
                startAngle: Math.atan2(pt.y - origBounds.cy, pt.x - origBounds.cx),
                origObject: sel.type === 'pen' ? { ...sel, points: sel.points.map((p) => ({ ...p })) } : { ...sel },
                origBounds,
              };
              return;
            }
          }
        }

        // Hit test objects from top-most to bottom-most
        let hit: SketchObject | null = null;
        for (let i = elements.length - 1; i >= 0; i -= 1) {
          if (hitTestObject(elements[i], pt.x, pt.y)) {
            hit = elements[i];
            break;
          }
        }

        if (hit) {
          setSelectedId(hit.id);
          const origBounds = getObjectBounds(hit);
          dragStateRef.current = {
            mode: 'move',
            objectId: hit.id,
            startX: pt.x,
            startY: pt.y,
            startAngle: 0,
            origObject: hit.type === 'pen' ? { ...hit, points: hit.points.map((p) => ({ ...p })) } : { ...hit },
            origBounds,
          };
        } else {
          setSelectedId(null);
          dragStateRef.current = null;
        }
        return;
      }

      if (tool === 'eraser') {
        eraseCommittedRef.current = false;
        setElements((prev) => {
          const hitIndex = [...prev].reverse().findIndex((el) => hitTestObject(el, pt.x, pt.y, 14));
          if (hitIndex === -1) return prev;
          const realIndex = prev.length - 1 - hitIndex;
          eraseCommittedRef.current = true;
          return [...prev.slice(0, realIndex), ...prev.slice(realIndex + 1)];
        });
        return;
      }

      if (tool === 'pen') {
        setActiveElement({
          id: createObjectId(),
          type: 'pen',
          color: penColor,
          strokeWidth: numericSize,
          rotation: 0,
          points: [pt],
        });
      } else if (isConnector(tool)) {
        setActiveElement({
          id: createObjectId(),
          type: tool,
          color: penColor,
          strokeWidth: numericSize,
          rotation: 0,
          x1: pt.x,
          y1: pt.y,
          x2: pt.x,
          y2: pt.y,
        });
      } else {
        setActiveElement({
          id: createObjectId(),
          type: tool,
          color: penColor,
          strokeWidth: numericSize,
          rotation: 0,
          x: pt.x,
          y: pt.y,
          width: 0,
          height: 0,
        });
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
        touchPointersRef.current.set(e.pointerId, getScreenPoint(e));
        if (pinchStateRef.current && touchPointersRef.current.size >= 2) {
          e.preventDefault();
          const pts = Array.from(touchPointersRef.current.values());
          const dx = pts[1].x - pts[0].x;
          const dy = pts[1].y - pts[0].y;
          const dist = Math.max(10, Math.hypot(dx, dy));
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;
          const p = pinchStateRef.current;
          const nextZoom = Math.max(1, Math.min(4, p.startZoom * (dist / p.startDist)));
          const worldMidX = (p.startMidX - p.startPanX) / p.startZoom;
          const worldMidY = (p.startMidY - p.startPanY) / p.startZoom;
          const nextPanX = midX - worldMidX * nextZoom;
          const nextPanY = midY - worldMidY * nextZoom;
          setView(clampView(nextZoom, nextPanX, nextPanY));
          return;
        }
      }
      if (activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      const pt = getPointFromPointerEvent(e);

      if (tool === 'select') {
        const drag = dragStateRef.current;
        if (!drag) return;
        const { origObject, origBounds } = drag;

        setElements((prev) =>
          prev.map((el) => {
            if (el.id !== drag.objectId) return el;

            if (drag.mode === 'move') {
              const dx = pt.x - drag.startX;
              const dy = pt.y - drag.startY;
              if (origObject.type === 'pen') {
                return {
                  ...origObject,
                  points: origObject.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
                };
              }
        if (isLineObject(origObject)) {
                return {
                  ...origObject,
                  x1: origObject.x1 + dx,
                  y1: origObject.y1 + dy,
                  x2: origObject.x2 + dx,
                  y2: origObject.y2 + dy,
                };
              }
              if (origObject.type === 'text') {
                return {
                  ...origObject,
                  x: origObject.x + dx,
                  y: origObject.y + dy,
                };
              }
              if (isBoxObject(origObject)) {
                return {
                  ...origObject,
                  x: origObject.x + dx,
                  y: origObject.y + dy,
                };
              }
              return el;
            }

            // Handle dragging
            if (drag.handle === 'rotate') {
              const angle = Math.atan2(pt.y - origBounds.cy, pt.x - origBounds.cx);
              return {
                ...origObject,
                rotation: origObject.rotation + (angle - drag.startAngle),
              };
            }

            const local = toLocalPoint(pt.x, pt.y, origBounds.cx, origBounds.cy, origObject.rotation);

            if (isLineObject(origObject) && (drag.handle === 'p1' || drag.handle === 'p2')) {
              if (drag.handle === 'p1') {
                return { ...origObject, x1: local.x, y1: local.y };
              }
              return { ...origObject, x2: local.x, y2: local.y };
            }

            // Corner handles for rect / circle / pen bounding box
            let newMinX = origBounds.minX;
            let newMinY = origBounds.minY;
            let newMaxX = origBounds.maxX;
            let newMaxY = origBounds.maxY;
            if (drag.handle === 'nw' || drag.handle === 'sw') newMinX = local.x;
            if (drag.handle === 'ne' || drag.handle === 'se') newMaxX = local.x;
            if (drag.handle === 'nw' || drag.handle === 'ne') newMinY = local.y;
            if (drag.handle === 'sw' || drag.handle === 'se') newMaxY = local.y;

            if (isBoxObject(origObject)) {
              return {
                ...origObject,
                x: Math.min(newMinX, newMaxX),
                y: Math.min(newMinY, newMaxY),
                width: Math.max(4, Math.abs(newMaxX - newMinX)),
                height: Math.max(4, Math.abs(newMaxY - newMinY)),
              };
            }

            if (origObject.type === 'text') {
              const origRadius = Math.max(10, Math.hypot(origBounds.width / 2, origBounds.height / 2));
              const newRadius = Math.max(6, Math.hypot(local.x - origBounds.cx, local.y - origBounds.cy));
              const scale = newRadius / origRadius;
              const nextFontSize = Math.max(10, Math.min(120, Math.round(origObject.fontSize * scale * 10) / 10));
              const nextW = measureTextWidth(origObject.text, nextFontSize);
              const nextH = Math.max(18, nextFontSize * 1.25);
              return {
                ...origObject,
                fontSize: nextFontSize,
                x: origBounds.cx - nextW / 2,
                y: origBounds.cy - nextH / 2 + nextFontSize * 0.85,
              };
            }

            if (origObject.type === 'pen') {
              const oldW = Math.max(1, origBounds.width);
              const oldH = Math.max(1, origBounds.height);
              const scaleX = (newMaxX - newMinX) / oldW;
              const scaleY = (newMaxY - newMinY) / oldH;
              return {
                ...origObject,
                points: origObject.points.map((p) => ({
                  ...p,
                  x: newMinX + (p.x - origBounds.minX) * scaleX,
                  y: newMinY + (p.y - origBounds.minY) * scaleY,
                })),
              };
            }

            return el;
          })
        );
        return;
      }

      if (tool === 'eraser') {
        setElements((prev) => {
          const hitIndex = [...prev].reverse().findIndex((el) => hitTestObject(el, pt.x, pt.y, 14));
          if (hitIndex === -1) return prev;
          const realIndex = prev.length - 1 - hitIndex;
          eraseCommittedRef.current = true;
          return [...prev.slice(0, realIndex), ...prev.slice(realIndex + 1)];
        });
        return;
      }

      setActiveElement((prev) => {
        if (!prev) return null;
        if (prev.type === 'pen') {
          return { ...prev, points: [...prev.points, pt] };
        }
        if (isLineObject(prev)) {
          let x2 = pt.x;
          let y2 = pt.y;
          if (e.shiftKey) {
            const dx = pt.x - prev.x1;
            const dy = pt.y - prev.y1;
            const dist = Math.hypot(dx, dy);
            if (dist > 0) {
              const snapped = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
              x2 = prev.x1 + Math.cos(snapped) * dist;
              y2 = prev.y1 + Math.sin(snapped) * dist;
            }
          }
          return { ...prev, x2, y2 };
        }
        if (isBoxObject(prev)) {
          const dx = pt.x - prev.x;
          const dy = pt.y - prev.y;
          if (e.shiftKey) {
            const side = Math.max(Math.abs(dx), Math.abs(dy));
            return {
              ...prev,
              width: dx < 0 ? -side : side,
              height: dy < 0 ? -side : side,
            };
          }
          return { ...prev, width: dx, height: dy };
        }
        return prev;
      });
    };

    const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'touch') {
        touchPointersRef.current.delete(e.pointerId);
        if (touchPointersRef.current.size < 2) {
          pinchStateRef.current = null;
        }
      }
      if (activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      activePointerIdRef.current = null;

      if (tool === 'select') {
        dragStateRef.current = null;
        return;
      }

      if (tool === 'eraser') {
        if (eraseCommittedRef.current) {
          setRedoStack([]);
          eraseCommittedRef.current = false;
        }
        return;
      }

      setActiveElement((current) => {
        if (!current) return null;
        if (current.type === 'pen') {
          if (current.points.length > 0) {
            setElements((prev) => [...prev, current]);
            setRedoStack([]);
          }
        } else if (isLineObject(current)) {
          const dist = Math.hypot(current.x2 - current.x1, current.y2 - current.y1);
          if (dist >= 4) {
            setElements((prev) => [...prev, current]);
            setRedoStack([]);
          }
        } else if (isBoxObject(current)) {
          const dist = Math.hypot(current.width, current.height);
          if (dist >= 4) {
            const normalized: BoxObject = {
              ...current,
              x: current.width < 0 ? current.x + current.width : current.x,
              y: current.height < 0 ? current.y + current.height : current.y,
              width: Math.abs(current.width),
              height: Math.abs(current.height),
            };
            setElements((prev) => [...prev, normalized]);
            setRedoStack([]);
          }
        }
        return null;
      });
    };

    const handleUndo = () => {
      setElements((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        setRedoStack((r) => [...r, last]);
        if (selectedId === last.id) setSelectedId(null);
        return prev.slice(0, -1);
      });
    };

    const handleRedo = () => {
      setRedoStack((prev) => {
        if (prev.length === 0) return prev;
        const restored = prev[prev.length - 1];
        setElements((s) => [...s, restored]);
        return prev.slice(0, -1);
      });
    };

    const handleDeleteSelected = useCallback(() => {
      if (!selectedId) return;
      setElements((prev) => prev.filter((el) => el.id !== selectedId));
      setRedoStack([]);
      setSelectedId(null);
    }, [selectedId]);

    useEffect(() => {
      if (tool !== 'select' || !selectedId) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Backspace' && e.key !== 'Delete') return;
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        handleDeleteSelected();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [tool, selectedId, handleDeleteSelected]);

    const commitPendingText = useCallback(() => {
      blurTextInput();
      setPendingText((current) => {
        if (!current) return null;
        const trimmed = current.value.trim();
        if (trimmed) {
          const fontSize = Math.round(14 + numericSize * 2.2);
          const obj: TextObject = {
            id: createObjectId(),
            type: 'text',
            x: current.x,
            y: current.y,
            text: trimmed,
            fontSize,
            color: penColor,
            strokeWidth: numericSize,
            rotation: 0,
          };
          setElements((prev) => [...prev, obj]);
          setRedoStack([]);
        }
        return null;
      });
    }, [numericSize, penColor]);

    const handleClear = () => {
      blurTextInput();
      setPendingText(null);
      setElements([]);
      setRedoStack([]);
      setActiveElement(null);
      setSelectedId(null);
      setErrorMsg(null);
    };

    const handleInsertSketch = () => {
      blurTextInput();
      if (elements.length === 0) {
        setErrorMsg('Draw a sketch or diagram before inserting.');
        return;
      }
      const sketch = buildTransparentSketch(elements, 2);
      if (!sketch) {
        setErrorMsg('Canvas is blank—draw a sketch before inserting.');
        return;
      }
      onInsertSketch(sketch);
      setElements([]);
      setRedoStack([]);
      setActiveElement(null);
      setSelectedId(null);
      setErrorMsg(null);
    };

    const colorPopoverPortal =
      colorMenuOpen && colorMenuPos && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={colorPopoverRef}
              role="dialog"
              aria-label="Choose stroke color"
              style={{ top: colorMenuPos.top, left: colorMenuPos.left }}
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              className="fixed z-[70] w-[260px] rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_16px_40px_-10px_rgba(0,0,0,0.18)] p-3.5 space-y-3 no-print"
            >
              {COLOR_PALETTES.map((palette) => (
                <div key={palette.group} className="space-y-1.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-0.5">
                    {palette.group}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {palette.swatches.map((swatch) => {
                      const active =
                        penColor.toUpperCase() === swatch.hex.toUpperCase();
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          onClick={() => selectColor(swatch.hex, true)}
                          aria-label={swatch.label}
                          aria-pressed={active}
                          title={`${swatch.label} (${swatch.hex})`}
                          className="min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-muted)]/70 transition-colors cursor-pointer"
                        >
                          <span
                            className={`w-9 h-9 min-w-[36px] min-h-[36px] rounded-full transition-transform ${
                              swatch.lightBorder
                                ? 'border border-[var(--border-strong)]'
                                : 'border border-black/10'
                            } ${
                              active
                                ? 'ring-2 ring-offset-2 ring-[var(--text-primary)] ring-offset-[var(--surface)] scale-105'
                                : 'hover:scale-105'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Custom Color Picker + Hex Input */}
              <div className="pt-2.5 border-t border-[var(--border)]/70 space-y-1.5">
                <label
                  htmlFor="sketch-custom-hex"
                  className="block text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-0.5"
                >
                  Custom Color
                </label>
                <div className="flex items-center gap-2">
                  <label
                    className="relative w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 inline-flex items-center justify-center cursor-pointer shrink-0 hover:border-[var(--border-strong)] transition-colors"
                    title="Pick any custom color"
                  >
                    <span
                      className={`w-7 h-7 rounded-lg ${
                        isLightHex(penColor)
                          ? 'border border-[var(--border-strong)]'
                          : 'border border-black/10'
                      }`}
                      style={{ backgroundColor: penColor }}
                      aria-hidden="true"
                    />
                    <input
                      type="color"
                      aria-label="Pick custom stroke color"
                      value={penColor}
                      onChange={(e) => selectColor(e.target.value, false)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </label>

                  <input
                    id="sketch-custom-hex"
                    type="text"
                    value={hexInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHexInput(val);
                      const parsed = normalizeHexColor(val);
                      if (parsed) {
                        setPenColor(parsed);
                        setTool((prev) => (prev === 'eraser' ? 'pen' : prev));
                      }
                    }}
                    onBlur={() => {
                      const parsed = normalizeHexColor(hexInput);
                      if (parsed) {
                        setPenColor(parsed);
                        setHexInput(parsed);
                      } else {
                        setHexInput(penColor);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const parsed = normalizeHexColor(hexInput);
                        if (parsed) {
                          selectColor(parsed, true);
                        }
                      }
                    }}
                    placeholder="#1C1917"
                    maxLength={7}
                    spellCheck={false}
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] font-mono text-sm uppercase tracking-wide text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:bg-[var(--surface)] focus:border-[var(--border-strong)]"
                  />
                </div>
              </div>
            </div>,
            document.body
          )
        : null;

    const activeToolMeta = TOOL_OPTIONS.find((t) => t.id === tool) ?? TOOL_OPTIONS[0];
    const ActiveToolIcon = activeToolMeta.icon;
    const activeStrokeMeta =
      STROKE_WIDTH_OPTIONS.find((s) => s.id === strokeWidth) ?? STROKE_WIDTH_OPTIONS[1];

    const activeConnectorMeta =
      CONNECTOR_OPTIONS.find((c) => c.id === (isConnector(tool) ? tool : lastConnector)) ??
      CONNECTOR_OPTIONS[0];
    const ActiveConnectorIcon = activeConnectorMeta.icon;
    const isConnectorToolActive = isConnector(tool);

    const activeShapeMeta =
      SHAPE_OPTIONS.find((s) => s.id === (isBoxShape(tool) || tool === 'text' ? tool : lastBoxShape)) ??
      SHAPE_OPTIONS[0];
    const ActiveShapeIcon = activeShapeMeta.icon;
    const isShapeToolActive = isBoxShape(tool) || tool === 'text';

    return (
      <div className="w-full flex flex-col gap-2.5 md:gap-3">
        {/* Mobile Compact Non-Scrolling 7-Control Sketch Toolbar (< 768px) */}
        <div className="md:hidden shrink-0 flex items-center justify-between gap-1 py-0.5">
          {/* 1. Tool Dropdown Button */}
          <div ref={mobileToolRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMobileToolMenuOpen((v) => !v);
                setMobileStrokeMenuOpen(false);
                setColorMenuOpen(false);
              }}
              aria-haspopup="listbox"
              aria-expanded={mobileToolMenuOpen}
              aria-label={`Tool: ${activeToolMeta.label}`}
              title={`Tool: ${activeToolMeta.label}`}
              className="h-9 px-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] inline-flex items-center gap-1 text-[var(--text-primary)] cursor-pointer"
            >
              <ActiveToolIcon className="w-4 h-4" stroke={1.75} aria-hidden="true" />
              <IconChevronDown className="w-3 h-3 text-[var(--text-muted)]" stroke={1.75} aria-hidden="true" />
            </button>
            {mobileToolMenuOpen && (
              <div
                role="listbox"
                aria-label="Sketch drawing tool"
                className="absolute left-0 top-[calc(100%+6px)] z-50 w-40 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1"
              >
                {TOOL_OPTIONS.map((item) => {
                  const Icon = item.icon;
                  const active = tool === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setTool(item.id);
                        setMobileToolMenuOpen(false);
                      }}
                      className={`w-full px-2.5 min-h-[38px] rounded-lg flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Ink Color Picker Button */}
          <button
            type="button"
            onClick={() => {
              setMobileToolMenuOpen(false);
              setMobileStrokeMenuOpen(false);
              setColorMenuOpen((v) => !v);
            }}
            aria-haspopup="dialog"
            aria-expanded={colorMenuOpen}
            aria-label={`Stroke color (${penColor})`}
            title="Choose stroke color"
            className="w-9 h-9 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <span
              className={`w-5 h-5 rounded-full ring-2 ring-offset-2 ring-[var(--text-primary)]/25 ring-offset-[var(--surface)] ${
                isLightHex(penColor)
                  ? 'border border-[var(--border-strong)]'
                  : 'border border-black/10'
              } ${tool === 'eraser' ? 'opacity-50' : ''}`}
              style={{ backgroundColor: penColor }}
              aria-hidden="true"
            />
          </button>

          {/* 3. Stroke Thickness Dropdown Button */}
          <div ref={mobileStrokeRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMobileStrokeMenuOpen((v) => !v);
                setMobileToolMenuOpen(false);
                setColorMenuOpen(false);
              }}
              aria-haspopup="listbox"
              aria-expanded={mobileStrokeMenuOpen}
              aria-label={`Stroke width: ${activeStrokeMeta.label}`}
              title={`Stroke width: ${activeStrokeMeta.label}`}
              className="h-9 px-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] inline-flex items-center gap-1 text-[var(--text-primary)] cursor-pointer"
            >
              <span className="w-4 h-4 inline-flex items-center justify-center">
                <span className={`${activeStrokeMeta.dotClass} rounded-full bg-current`} aria-hidden="true" />
              </span>
              <IconChevronDown className="w-3 h-3 text-[var(--text-muted)]" stroke={1.75} aria-hidden="true" />
            </button>
            {mobileStrokeMenuOpen && (
              <div
                role="listbox"
                aria-label="Stroke width"
                className="absolute left-1/2 -translate-x-1/2 top-[calc(100%+6px)] z-50 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1 flex items-center gap-1"
              >
                {STROKE_WIDTH_OPTIONS.map((opt) => {
                  const active = strokeWidth === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      aria-label={opt.label}
                      title={opt.label}
                      onClick={() => {
                        setStrokeWidth(opt.id);
                        setMobileStrokeMenuOpen(false);
                      }}
                      className={`w-9 h-9 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]/60'
                      }`}
                    >
                      <span className={`${opt.dotClass} rounded-full bg-current`} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. Grid Toggle */}
          <button
            type="button"
            onClick={() => setShowDotGrid((v) => !v)}
            aria-pressed={showDotGrid}
            aria-label="Toggle dot grid"
            title="Toggle dot grid"
            className={`w-9 h-9 inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
              showDotGrid
                ? 'theme-cta border-transparent'
                : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)]'
            }`}
          >
            <IconGridDots className="w-4 h-4" stroke={1.75} aria-hidden="true" />
          </button>

          {/* 5. Undo */}
          <button
            type="button"
            onClick={handleUndo}
            disabled={elements.length === 0}
            aria-label="Undo last stroke or shape"
            title="Undo"
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer transition-colors shrink-0"
          >
            <IconArrowBackUp className="w-4 h-4" stroke={1.75} />
          </button>

          {/* 6. Redo */}
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Redo last stroke or shape"
            title="Redo"
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer transition-colors shrink-0"
          >
            <IconArrowForwardUp className="w-4 h-4" stroke={1.75} />
          </button>

          {/* 7. Clear */}
          <button
            type="button"
            onClick={handleClear}
            disabled={elements.length === 0}
            aria-label="Clear sketch canvas"
            title="Clear canvas"
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--danger-fg)] hover:bg-[var(--danger-bg)] disabled:opacity-35 cursor-pointer transition-colors shrink-0"
          >
            <IconTrash className="w-4 h-4" stroke={1.75} />
          </button>
        </div>

        {/* Desktop & Tablet Expanded Sketch Toolbar (>= 768px) */}
        <div className="hidden md:flex shrink-0 items-center gap-1.5 py-0.5 -mx-0.5 px-0.5">
          {/* 1. Tools Pill Group: Select, Pen, Connectors dropdown, Shapes dropdown, Eraser/Delete dropdown */}
          <div
            className="inline-flex items-center p-1 gap-0.5 md:gap-0 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] shrink-0"
            role="radiogroup"
            aria-label="Sketch drawing tool"
          >
            {TOOL_OPTIONS.filter(
              (item) => item.id === 'select' || item.id === 'pen'
            ).map((item) => {
              const Icon = item.icon;
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={item.label}
                  title={item.title}
                  onClick={() => {
                    closeAllMenus();
                    setTool(item.id);
                  }}
                  className={`w-8 h-8 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] inline-flex items-center justify-center rounded-full transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                </button>
              );
            })}

            {/* Connectors Dropdown: Line, Arrow, Double Arrow */}
            <div ref={desktopConnectorRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !desktopConnectorMenuOpen;
                  closeAllMenus();
                  setDesktopConnectorMenuOpen(next);
                }}
                aria-haspopup="listbox"
                aria-expanded={desktopConnectorMenuOpen}
                aria-label={`Connector: ${activeConnectorMeta.label}`}
                title={`Connectors (${activeConnectorMeta.label})`}
                className={`h-8 md:h-11 md:min-h-[44px] px-2 md:px-2.5 inline-flex items-center gap-0.5 rounded-full transition-all cursor-pointer ${
                  isConnectorToolActive
                    ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ActiveConnectorIcon className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                <IconChevronDown className="w-3 h-3 text-[var(--text-muted)]" stroke={1.75} aria-hidden="true" />
              </button>
              {desktopConnectorMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Connectors"
                  className="absolute left-0 top-[calc(100%+6px)] z-50 w-40 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1"
                >
                  {CONNECTOR_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = tool === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setLastConnector(opt.id);
                          setTool(opt.id);
                          closeAllMenus();
                        }}
                        className={`w-full px-2.5 min-h-[38px] rounded-lg flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Shapes Dropdown: Rectangle, Circle, Triangle, Hexagon */}
            <div ref={desktopShapesRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !desktopShapesMenuOpen;
                  closeAllMenus();
                  setDesktopShapesMenuOpen(next);
                }}
                aria-haspopup="listbox"
                aria-expanded={desktopShapesMenuOpen}
                aria-label={`Shape: ${activeShapeMeta.label}`}
                title={`Shapes (${activeShapeMeta.label})`}
                className={`h-8 md:h-11 md:min-h-[44px] px-2 md:px-2.5 inline-flex items-center gap-0.5 rounded-full transition-all cursor-pointer ${
                  isShapeToolActive
                    ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ActiveShapeIcon className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                <IconChevronDown className="w-3 h-3 text-[var(--text-muted)]" stroke={1.75} aria-hidden="true" />
              </button>
              {desktopShapesMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Shapes"
                  className="absolute left-0 top-[calc(100%+6px)] z-50 w-40 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1"
                >
                  {SHAPE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = tool === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setLastBoxShape(opt.id);
                          setTool(opt.id);
                          setDesktopShapesMenuOpen(false);
                        }}
                        className={`w-full px-2.5 min-h-[38px] rounded-lg flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <span
              className="w-px h-5 bg-[var(--border)] mx-0.5 shrink-0"
              aria-hidden="true"
            />

            {/* Eraser / Delete Selected Dropdown */}
            <div ref={desktopEraserRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !desktopEraserMenuOpen;
                  closeAllMenus();
                  setDesktopEraserMenuOpen(next);
                }}
                aria-haspopup="menu"
                aria-expanded={desktopEraserMenuOpen}
                aria-label="Eraser and delete options"
                title="Eraser / Delete selected"
                className={`h-8 md:h-11 md:min-h-[44px] px-2 md:px-2.5 inline-flex items-center gap-0.5 rounded-full transition-all cursor-pointer ${
                  tool === 'eraser'
                    ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <IconEraser className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                <IconChevronDown className="w-3 h-3 text-[var(--text-muted)]" stroke={1.75} aria-hidden="true" />
              </button>
              {desktopEraserMenuOpen && (
                <div
                  role="menu"
                  aria-label="Eraser actions"
                  className="absolute left-0 top-[calc(100%+6px)] z-50 w-44 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setTool('eraser');
                      setDesktopEraserMenuOpen(false);
                    }}
                    className={`w-full px-2.5 min-h-[38px] rounded-lg flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
                      tool === 'eraser'
                        ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60'
                    }`}
                  >
                    <IconEraser className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                    <span>Eraser</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!selectedId}
                    onClick={() => {
                      handleDeleteSelected();
                      setDesktopEraserMenuOpen(false);
                    }}
                    className="w-full px-2.5 min-h-[38px] rounded-lg flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors text-[var(--danger-fg)] hover:bg-[var(--danger-bg)] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <IconTrash className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                    <span>Delete selected</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 2. Style Controls: Single-Swatch Color Picker + Compact Stroke Width */}
          <button
            ref={colorBtnRef}
            type="button"
            onClick={() => setColorMenuOpen((v) => !v)}
            aria-haspopup="dialog"
            aria-expanded={colorMenuOpen}
            aria-label={`Stroke color (${penColor})`}
            title="Choose stroke color"
            className={`w-8 h-8 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] rounded-full border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              colorMenuOpen
                ? 'bg-[var(--surface)] border-[var(--text-primary)]/40 shadow-xs'
                : 'bg-[var(--surface-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
            }`}
          >
            <span
              className={`w-5 h-5 md:w-6 md:h-6 rounded-full ring-2 ring-offset-2 ring-[var(--text-primary)]/25 ring-offset-[var(--surface)] transition-transform ${
                isLightHex(penColor)
                  ? 'border border-[var(--border-strong)]'
                  : 'border border-black/10'
              } ${tool === 'eraser' ? 'opacity-50' : ''}`}
              style={{ backgroundColor: penColor }}
              aria-hidden="true"
            />
          </button>

          <div ref={desktopStrokeRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = !desktopStrokeMenuOpen;
                closeAllMenus();
                setDesktopStrokeMenuOpen(next);
              }}
              aria-haspopup="listbox"
              aria-expanded={desktopStrokeMenuOpen}
              aria-label={`Stroke width: ${activeStrokeMeta.label}`}
              title={`Stroke width: ${activeStrokeMeta.label}`}
              className="h-11 min-h-[44px] px-2.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] inline-flex items-center gap-1.5 text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
            >
              <span className="w-4 h-4 inline-flex items-center justify-center">
                <span className={`${activeStrokeMeta.dotClass} rounded-full bg-current`} aria-hidden="true" />
              </span>
              <IconChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" stroke={1.75} aria-hidden="true" />
            </button>
            {desktopStrokeMenuOpen && (
              <div
                role="listbox"
                aria-label="Stroke width"
                className="absolute left-1/2 -translate-x-1/2 top-[calc(100%+6px)] z-50 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1 flex items-center gap-1"
              >
                {STROKE_WIDTH_OPTIONS.map((opt) => {
                  const active = strokeWidth === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      aria-label={opt.label}
                      title={opt.label}
                      onClick={() => {
                        setStrokeWidth(opt.id);
                        setDesktopStrokeMenuOpen(false);
                      }}
                      className={`w-10 h-10 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]/60'
                      }`}
                    >
                      <span className={`${opt.dotClass} rounded-full bg-current`} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Dot-Grid Toggle */}
          <button
            type="button"
            onClick={() => setShowDotGrid((v) => !v)}
            aria-pressed={showDotGrid}
            aria-label="Toggle dot grid"
            title="Toggle dot grid"
            className={`w-11 h-11 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer shrink-0 ${
              showDotGrid
                ? 'theme-cta border-transparent'
                : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)] hover:bg-[var(--surface-muted)]'
            }`}
          >
            <IconGridDots className="w-4 h-4" stroke={1.75} aria-hidden="true" />
          </button>

          {/* 3. History & Actions: Undo / Redo / Clear */}
          <div className="inline-flex items-center gap-0.5 shrink-0 ml-auto pl-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={elements.length === 0}
              aria-label="Undo last stroke or shape"
              title="Undo"
              className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer transition-colors"
            >
              <IconArrowBackUp className="w-4 h-4" stroke={1.75} />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="Redo last stroke or shape"
              title="Redo"
              className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer transition-colors"
            >
              <IconArrowForwardUp className="w-4 h-4" stroke={1.75} />
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={elements.length === 0}
              aria-label="Clear sketch canvas"
              title="Clear canvas"
              className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--danger-fg)] hover:bg-[var(--danger-bg)] disabled:opacity-35 cursor-pointer transition-colors"
            >
              <IconTrash className="w-4 h-4" stroke={1.75} />
            </button>
          </div>
        </div>

        {/* Pressure-Sensitive HTML5 Drawing & Diagram Canvas */}
        <div
          ref={containerRef}
          className={`relative w-full aspect-[16/9] min-h-[240px] max-h-[60vh] rounded-xl border border-[var(--border)] overflow-hidden select-none touch-none overscroll-none ${
            showDotGrid ? 'handwrite-dot-grid' : 'bg-[var(--surface)]'
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
            style={{ touchAction: 'none' }}
            className={`absolute inset-0 block w-full h-full touch-none ${
              tool === 'select'
                ? 'cursor-default'
                : tool === 'eraser'
                  ? 'cursor-cell'
                  : 'cursor-crosshair'
            }`}
          />

          <input
            ref={textInputRef}
            type="text"
            tabIndex={pendingText ? 0 : -1}
            aria-hidden={!pendingText}
            value={pendingText?.value ?? ''}
            onChange={(e) =>
              setPendingText((prev) => (prev ? { ...prev, value: e.target.value } : null))
            }
            onBlur={commitPendingText}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitPendingText();
                blurTextInput();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setPendingText(null);
                blurTextInput();
              }
            }}
            onPointerDown={(e) => e.stopPropagation()}
            size={Math.max(3, (pendingText?.value.length ?? 0) + 1)}
            style={{
              left: pendingText
                ? Math.min(
                    Math.max(8, canvasDimsRef.current.width - 56),
                    Math.max(8, pendingText.x * view.zoom + view.panX)
                  )
                : -9999,
              top: pendingText
                ? Math.max(8, pendingText.y * view.zoom + view.panY - 20)
                : -9999,
              width: `${Math.max(3, (pendingText?.value.length ?? 0) + 1)}ch`,
              minWidth: '3ch',
              color: penColor,
              fontSize: `${Math.round((14 + numericSize * 2.2) * view.zoom)}px`,
            }}
            className={`absolute z-20 max-w-[85%] px-1 py-0.5 rounded bg-[var(--surface)]/90 border border-[var(--border-strong)] font-sans font-medium focus:outline-none shadow-xs ${
              pendingText ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
            }`}
          />

          {view.zoom > 1.001 && (
            <button
              type="button"
              onClick={() => setView({ zoom: 1, panX: 0, panY: 0 })}
              aria-label="Reset zoom to 100%"
              title="Reset zoom"
              className="absolute bottom-2 right-2 z-20 px-2.5 py-1 rounded-full bg-[var(--surface)]/90 border border-[var(--border)] shadow-xs text-[11px] font-medium tabular-nums text-[var(--text-primary)] hover:bg-[var(--surface-muted)] cursor-pointer transition-colors"
            >
              {view.zoom.toFixed(1)}×
            </button>
          )}
        </div>

        {errorMsg && (
          <p className="text-sm font-medium" style={{ color: 'var(--danger-fg)' }}>
            {errorMsg}
          </p>
        )}

        {/* Canvas Footer Controls */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pt-2">
          {hasTouch ? (
            <button
              type="button"
              onClick={() => setPenOnly((v) => !v)}
              aria-pressed={penOnly}
              title="Restrict drawing to Apple Pencil / stylus so your palm or finger can scroll"
              className={`hidden md:inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-sm font-medium rounded-full border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                penOnly
                  ? 'badge-literature'
                  : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <span>{penOnly ? 'Stylus Only' : 'Touch + Stylus'}</span>
            </button>
          ) : (
            <span className="hidden md:inline-flex text-xs sm:text-sm text-[var(--text-muted)] min-h-[44px] items-center">
              Saves as a transparent drawing alongside your note
            </span>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-4 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer"
              >
                Cancel
              </button>
            )}

            <button
              type="button"
              onClick={handleInsertSketch}
              disabled={elements.length === 0}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] text-sm font-medium theme-cta disabled:opacity-45 rounded-full shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Insert Sketch</span>
            </button>
          </div>
        </div>

        {colorPopoverPortal}
      </div>
    );
  }
);
