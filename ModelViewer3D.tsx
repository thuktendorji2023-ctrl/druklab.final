import { useEffect, useRef, useState } from 'react';
import { Box, Download, Loader2, Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { resolveStorageUrl } from '@/lib/supabase';

type Triangle = {
  v0: [number, number, number];
  v1: [number, number, number];
  v2: [number, number, number];
  n: [number, number, number];
};

function computeNormal(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
): [number, number, number] {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function parseStl(buffer: ArrayBuffer): Triangle[] {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const tris: Triangle[] = [];

  if (buffer.byteLength >= 84) {
    const faceCount = view.getUint32(80, true);
    const expectedLen = 84 + faceCount * 50;
    const isLikelyAscii =
      bytes.length >= 5 &&
      String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]).toLowerCase() === 'solid' &&
      expectedLen !== buffer.byteLength;

    if (!isLikelyAscii && expectedLen <= buffer.byteLength && faceCount > 0 && faceCount < 2000000) {
      let offset = 84;
      for (let i = 0; i < faceCount; i++) {
        const v0: [number, number, number] = [
          view.getFloat32(offset + 12, true),
          view.getFloat32(offset + 16, true),
          view.getFloat32(offset + 20, true),
        ];
        const v1: [number, number, number] = [
          view.getFloat32(offset + 24, true),
          view.getFloat32(offset + 28, true),
          view.getFloat32(offset + 32, true),
        ];
        const v2: [number, number, number] = [
          view.getFloat32(offset + 36, true),
          view.getFloat32(offset + 40, true),
          view.getFloat32(offset + 44, true),
        ];
        tris.push({ v0, v1, v2, n: computeNormal(v0, v1, v2) });
        offset += 50;
      }
      return tris;
    }
  }

  // ASCII STL fallback
  const text = new TextDecoder().decode(bytes);
  const vertexRegex = /vertex\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/g;
  const verts: [number, number, number][] = [];
  let match: RegExpExecArray | null;
  while ((match = vertexRegex.exec(text)) !== null) {
    verts.push([parseFloat(match[1]), parseFloat(match[2]), parseFloat(match[3])]);
    if (verts.length === 3) {
      tris.push({
        v0: verts[0],
        v1: verts[1],
        v2: verts[2],
        n: computeNormal(verts[0], verts[1], verts[2]),
      });
      verts.length = 0;
    }
  }
  return tris;
}

function parseObj(text: string): Triangle[] {
  const vertices: [number, number, number][] = [];
  const tris: Triangle[] = [];
  const lines = text.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        const x = parseFloat(parts[1]);
        const y = parseFloat(parts[2]);
        const z = parseFloat(parts[3]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          vertices.push([x, y, z]);
        }
      }
    } else if (line.startsWith('f ')) {
      const parts = line.slice(2).trim().split(/\s+/);
      const idxs: number[] = [];
      for (const token of parts) {
        const rawIdx = parseInt(token.split('/')[0], 10);
        if (!Number.isFinite(rawIdx)) continue;
        const resolved = rawIdx < 0 ? vertices.length + rawIdx : rawIdx - 1;
        if (resolved >= 0 && resolved < vertices.length) {
          idxs.push(resolved);
        }
      }
      for (let i = 1; i + 1 < idxs.length; i++) {
        const v0 = vertices[idxs[0]];
        const v1 = vertices[idxs[i]];
        const v2 = vertices[idxs[i + 1]];
        tris.push({ v0, v1, v2, n: computeNormal(v0, v1, v2) });
      }
    }
  }
  return tris;
}

function readGltfBufferSlice(
  json: Record<string, unknown>,
  binChunk: ArrayBuffer | null,
  accessorIdx: number,
): { count: number; type: string; componentType: number; view: DataView; byteOffset: number; stride: number } | null {
  const accessors = json.accessors as Record<string, unknown>[] | undefined;
  const bufferViews = json.bufferViews as Record<string, unknown>[] | undefined;
  if (!accessors || !bufferViews || !accessors[accessorIdx]) return null;
  const acc = accessors[accessorIdx];
  const bvIdx = acc.bufferView as number | undefined;
  if (bvIdx === undefined || !bufferViews[bvIdx]) return null;
  const bv = bufferViews[bvIdx];

  let rawBuffer = binChunk;
  if (!rawBuffer) {
    const buffers = json.buffers as { uri?: string }[] | undefined;
    const bIdx = (bv.buffer as number | undefined) ?? 0;
    const uri = buffers?.[bIdx]?.uri;
    if (uri && uri.startsWith('data:')) {
      const b64 = uri.split(',')[1] ?? '';
      const binStr = atob(b64);
      const arr = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) arr[i] = binStr.charCodeAt(i);
      rawBuffer = arr.buffer;
    }
  }
  if (!rawBuffer) return null;

  const bvOffset = (bv.byteOffset as number | undefined) ?? 0;
  const accOffset = (acc.byteOffset as number | undefined) ?? 0;
  const stride = (bv.byteStride as number | undefined) ?? 0;
  return {
    count: (acc.count as number) ?? 0,
    type: (acc.type as string) ?? 'SCALAR',
    componentType: (acc.componentType as number) ?? 5126,
    view: new DataView(rawBuffer),
    byteOffset: bvOffset + accOffset,
    stride,
  };
}

function parseGltfOrGlb(buffer: ArrayBuffer, isGlb: boolean): Triangle[] {
  let json: Record<string, unknown> | null = null;
  let binChunk: ArrayBuffer | null = null;

  if (isGlb) {
    if (buffer.byteLength < 20) return [];
    const view = new DataView(buffer);
    const magic = view.getUint32(0, true);
    if (magic !== 0x46546c67) return [];
    let offset = 12;
    while (offset + 8 <= buffer.byteLength) {
      const chunkLen = view.getUint32(offset, true);
      const chunkType = view.getUint32(offset + 4, true);
      const dataStart = offset + 8;
      if (chunkType === 0x4e4f534a) {
        const jsonText = new TextDecoder().decode(new Uint8Array(buffer, dataStart, chunkLen));
        json = JSON.parse(jsonText) as Record<string, unknown>;
      } else if (chunkType === 0x004e4942) {
        binChunk = buffer.slice(dataStart, dataStart + chunkLen);
      }
      offset = dataStart + chunkLen;
    }
  } else {
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer))) as Record<string, unknown>;
  }

  if (!json) return [];
  const meshes = (json.meshes as { primitives?: { attributes?: { POSITION?: number }; indices?: number }[] }[]) ?? [];
  const tris: Triangle[] = [];

  for (const mesh of meshes) {
    for (const prim of mesh.primitives ?? []) {
      const posIdx = prim.attributes?.POSITION;
      if (posIdx === undefined) continue;
      const posSlice = readGltfBufferSlice(json, binChunk, posIdx);
      if (!posSlice) continue;
      const posStep = posSlice.stride || 12;
      const verts: [number, number, number][] = [];
      for (let i = 0; i < posSlice.count; i++) {
        const off = posSlice.byteOffset + i * posStep;
        if (off + 12 > posSlice.view.byteLength) break;
        verts.push([
          posSlice.view.getFloat32(off, true),
          posSlice.view.getFloat32(off + 4, true),
          posSlice.view.getFloat32(off + 8, true),
        ]);
      }

      if (prim.indices !== undefined) {
        const idxSlice = readGltfBufferSlice(json, binChunk, prim.indices);
        if (!idxSlice) continue;
        const elemSize = idxSlice.componentType === 5125 ? 4 : idxSlice.componentType === 5123 ? 2 : 1;
        const step = idxSlice.stride || elemSize;
        const indices: number[] = [];
        for (let i = 0; i < idxSlice.count; i++) {
          const off = idxSlice.byteOffset + i * step;
          if (off + elemSize > idxSlice.view.byteLength) break;
          const idx =
            elemSize === 4
              ? idxSlice.view.getUint32(off, true)
              : elemSize === 2
                ? idxSlice.view.getUint16(off, true)
                : idxSlice.view.getUint8(off);
          indices.push(idx);
        }
        for (let i = 0; i + 2 < indices.length; i += 3) {
          const v0 = verts[indices[i]];
          const v1 = verts[indices[i + 1]];
          const v2 = verts[indices[i + 2]];
          if (v0 && v1 && v2) tris.push({ v0, v1, v2, n: computeNormal(v0, v1, v2) });
        }
      } else {
        for (let i = 0; i + 2 < verts.length; i += 3) {
          const v0 = verts[i];
          const v1 = verts[i + 1];
          const v2 = verts[i + 2];
          tris.push({ v0, v1, v2, n: computeNormal(v0, v1, v2) });
        }
      }
    }
  }
  return tris;
}

function normalizeTriangles(raw: Triangle[], maxTris = 12000): Triangle[] {
  if (raw.length === 0) return [];
  const step = raw.length > maxTris ? Math.ceil(raw.length / maxTris) : 1;
  const sampled = step === 1 ? raw : raw.filter((_, i) => i % step === 0);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (const t of sampled) {
    for (const v of [t.v0, t.v1, t.v2]) {
      if (v[0] < minX) minX = v[0];
      if (v[1] < minY) minY = v[1];
      if (v[2] < minZ) minZ = v[2];
      if (v[0] > maxX) maxX = v[0];
      if (v[1] > maxY) maxY = v[1];
      if (v[2] > maxZ) maxZ = v[2];
    }
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1;
  const scale = 1.8 / span;

  return sampled.map((t) => ({
    v0: [(t.v0[0] - cx) * scale, (t.v0[1] - cy) * scale, (t.v0[2] - cz) * scale],
    v1: [(t.v1[0] - cx) * scale, (t.v1[1] - cy) * scale, (t.v1[2] - cz) * scale],
    v2: [(t.v2[0] - cx) * scale, (t.v2[1] - cy) * scale, (t.v2[2] - cz) * scale],
    n: t.n,
  }));
}

export function ModelViewer3D({
  src,
  fileName,
}: {
  src: string;
  fileName: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [triangles, setTriangles] = useState<Triangle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [zoom, setZoom] = useState(1);

  const rotRef = useRef({ rotY: 0.55, rotX: 0.35, dragging: false, lastX: 0, lastY: 0 });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const wireframeRef = useRef(wireframe);
  wireframeRef.current = wireframe;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    async function load() {
      const url = await resolveStorageUrl(src);
      if (cancelled) return;
      if (!url) {
        setError('Could not load 3D file URL.');
        setLoading(false);
        return;
      }
      setResolvedUrl(url);
      try {
        const res = await fetch(url);
        const buf = await res.arrayBuffer();
        if (cancelled) return;
        const ext = (fileName.split('.').pop() ?? '').toLowerCase();
        let parsed: Triangle[] = [];
        if (ext === 'stl') {
          parsed = parseStl(buf);
        } else if (ext === 'obj') {
          parsed = parseObj(new TextDecoder().decode(new Uint8Array(buf)));
        } else if (ext === 'glb') {
          parsed = parseGltfOrGlb(buf, true);
        } else if (ext === 'gltf') {
          parsed = parseGltfOrGlb(buf, false);
        } else {
          setError(`Preview supports .stl, .obj, .glb, and .gltf files.`);
          setLoading(false);
          return;
        }
        const norm = normalizeTriangles(parsed);
        if (norm.length === 0) {
          setError('No 3D mesh geometry found in this file.');
        } else {
          setTriangles(norm);
        }
      } catch {
        if (!cancelled) setError('Unable to parse 3D model file.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [src, fileName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || triangles.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const render = () => {
      const width = canvas.clientWidth || 520;
      const height = canvas.clientHeight || 300;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const isDark = document.documentElement.dataset.theme !== 'light';
      const { rotY, rotX } = rotRef.current;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const scale = Math.min(width, height) * 0.34 * zoomRef.current;
      const fov = 4.2;

      const project = (v: [number, number, number]) => {
        const x1 = v[0] * cosY - v[2] * sinY;
        const z1 = v[0] * sinY + v[2] * cosY;
        const y2 = v[1] * cosX - z1 * sinX;
        const z2 = v[1] * sinX + z1 * cosX;
        const persp = fov / (fov - z2);
        return {
          sx: cx + x1 * scale * persp,
          sy: cy - y2 * scale * persp,
          z: z2,
        };
      };

      const projectedTris = triangles.map((t) => {
        const p0 = project(t.v0);
        const p1 = project(t.v1);
        const p2 = project(t.v2);
        // Rotate normal for directional light
        const nx1 = t.n[0] * cosY - t.n[2] * sinY;
        const nz1 = t.n[0] * sinY + t.n[2] * cosY;
        const ny2 = t.n[1] * cosX - nz1 * sinX;
        const nz2 = t.n[1] * sinX + nz1 * cosX;
        const light = Math.max(0.18, Math.min(1, 0.35 + (nx1 * 0.35 + ny2 * 0.55 + nz2 * 0.75) * 0.65));
        return { p0, p1, p2, zAvg: (p0.z + p1.z + p2.z) / 3, light };
      });

      projectedTris.sort((a, b) => a.zAvg - b.zAvg);

      for (const item of projectedTris) {
        ctx.beginPath();
        ctx.moveTo(item.p0.sx, item.p0.sy);
        ctx.lineTo(item.p1.sx, item.p1.sy);
        ctx.lineTo(item.p2.sx, item.p2.sy);
        ctx.closePath();

        if (!wireframeRef.current) {
          const r = isDark ? Math.round(78 + item.light * 86) : Math.round(52 + item.light * 78);
          const g = isDark ? Math.round(126 + item.light * 102) : Math.round(96 + item.light * 106);
          const b = isDark ? Math.round(82 + item.light * 76) : Math.round(56 + item.light * 72);
          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          ctx.fill();
        }
        ctx.lineWidth = wireframeRef.current ? 0.9 : 0.4;
        ctx.strokeStyle = wireframeRef.current
          ? isDark
            ? 'rgba(182, 232, 174, 0.72)'
            : 'rgba(46, 86, 42, 0.75)'
          : isDark
            ? 'rgba(18, 28, 20, 0.35)'
            : 'rgba(255, 255, 255, 0.25)';
        ctx.stroke();
      }
    };

    const tick = () => {
      if (!rotRef.current.dragging) {
        rotRef.current.rotY += 0.004;
      }
      render();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [triangles]);

  return (
    <div className="model-viewer-card">
      <div className="model-viewer-head">
        <span className="model-viewer-title">
          <Box size={15} /> {fileName}
          {triangles.length > 0 && <small>{triangles.length.toLocaleString()} tris</small>}
        </span>
        <div className="model-viewer-controls">
          <button
            type="button"
            className="outline-button compact"
            onClick={() => setWireframe((w) => !w)}
            title="Toggle wireframe"
          >
            <Maximize2 size={13} /> {wireframe ? 'Shaded' : 'Wireframe'}
          </button>
          <button
            type="button"
            className="outline-button compact"
            onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(2))))}
            aria-label="Zoom in"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            className="outline-button compact"
            onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.2).toFixed(2))))}
            aria-label="Zoom out"
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            className="outline-button compact"
            onClick={() => {
              rotRef.current.rotY = 0.55;
              rotRef.current.rotX = 0.35;
              setZoom(1);
            }}
            aria-label="Reset 3D view"
          >
            <RotateCcw size={13} />
          </button>
          {resolvedUrl && (
            <a
              className="outline-button compact"
              href={resolvedUrl}
              download={fileName}
              rel="noopener noreferrer"
            >
              <Download size={13} /> Download
            </a>
          )}
        </div>
      </div>

      {loading ? (
        <div className="model-viewer-state">
          <Loader2 size={22} className="spin" />
          <span>Loading 3D model...</span>
        </div>
      ) : error ? (
        <div className="model-viewer-state">
          <Box size={22} />
          <span>{error}</span>
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className="model-viewer-canvas"
          onPointerDown={(e) => {
            rotRef.current.dragging = true;
            rotRef.current.lastX = e.clientX;
            rotRef.current.lastY = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!rotRef.current.dragging) return;
            const dx = e.clientX - rotRef.current.lastX;
            const dy = e.clientY - rotRef.current.lastY;
            rotRef.current.rotY += dx * 0.01;
            rotRef.current.rotX = Math.max(-1.45, Math.min(1.45, rotRef.current.rotX + dy * 0.01));
            rotRef.current.lastX = e.clientX;
            rotRef.current.lastY = e.clientY;
          }}
          onPointerUp={(e) => {
            rotRef.current.dragging = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              /* ignore */
            }
          }}
          onPointerCancel={() => {
            rotRef.current.dragging = false;
          }}
        />
      )}
      {!loading && !error && <p className="model-viewer-hint">Drag to rotate 3D model</p>}
    </div>
  );
}
