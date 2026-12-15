import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  X,
} from 'lucide-react';

type Vec3 = { x: number; y: number; z: number };

type HubNodeDef = {
  id: string;
  label: string;
  brief: string;
  point: Vec3;
};

function spherePoint(lat: number, lon: number): Vec3 {
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.sin(lon),
    y: Math.sin(lat),
    z: cosLat * Math.cos(lon),
  };
}

const HUB_NODES: HubNodeDef[] = [
  {
    id: 'what',
    label: 'What is Druk Lab',
    brief:
      'A calm, member-owned space for projects and learning—solo notes, hands-on builds, and shared classes or clubs.',
    point: spherePoint(-0.26, -0.22),
  },
  {
    id: 'write',
    label: 'Document',
    brief:
      'Document your projects and learning with flexible sections, 3D models, weekly logs, and reflections.',
    point: spherePoint(0.24, 0.85),
  },
  {
    id: 'visibility',
    label: 'Private, Community, or Public',
    brief:
      'Everything starts Private by default. Share with a Community (class, club, or group) or publish to Public anytime.',
    point: spherePoint(-0.36, 2.15),
  },
  {
    id: 'explore',
    label: 'Communities & Explore',
    brief:
      'Work solo on personal projects, submit to community assignments, and explore Public projects and learning.',
    point: spherePoint(0.34, -2.68),
  },
  {
    id: 'join',
    label: 'Join',
    brief:
      'Log in or sign up to start documenting your projects and learning—no community required.',
    point: spherePoint(0.08, -1.38),
  },
];

const TWO_PI = Math.PI * 2;
const REST_TILT_X = 0.14;
const AUTO_ROT_SPEED = 0.17;

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % TWO_PI;
  if (diff > Math.PI) diff -= TWO_PI;
  if (diff < -Math.PI) diff += TWO_PI;
  return diff;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function distToRect(px: number, py: number, rect: DOMRect): number {
  const dx = px < rect.left ? rect.left - px : px > rect.right ? px - rect.right : 0;
  const dy = py < rect.top ? rect.top - py : py > rect.bottom ? py - rect.bottom : 0;
  return Math.hypot(dx, dy);
}

function buildFibonacciSphere(count: number): { points: Vec3[]; edges: [number, number][] } {
  const points: Vec3[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    points.push({
      x: Math.cos(theta) * r,
      y,
      z: Math.sin(theta) * r,
    });
  }

  const edges: [number, number][] = [];
  const maxDistSq = 0.54 * 0.54;
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      const dx = points[i].x - points[j].x;
      const dy = points[i].y - points[j].y;
      const dz = points[i].z - points[j].z;
      if (dx * dx + dy * dy + dz * dz < maxDistSq) {
        edges.push([i, j]);
      }
    }
  }
  return { points, edges };
}

export function KnowledgeSphereCanvas({
  interactive = true,
  showHubs = false,
  className = '',
}: {
  interactive?: boolean;
  showHubs?: boolean;
  className?: string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hubBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const cardRef = useRef<HTMLDivElement>(null);

  const [activeHubId, setActiveHubId] = useState<string | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const activeHubRef = useRef<string | null>(null);
  const reducedMotionRef = useRef<boolean>(reducedMotion);

  const rotationRef = useRef({
    rotY: 0.14,
    rotX: REST_TILT_X,
    velY: 0,
    velX: 0,
    isDragging: false,
    autoBlend: 1,
  });

  const activationRef = useRef<{
    id: string | null;
    mode: 'hover' | 'focus' | 'click';
    startX: number;
    startY: number;
    activatedAt: number;
    lastDistToZone: number;
  }>({
    id: null,
    mode: 'hover',
    startX: 0,
    startY: 0,
    activatedAt: 0,
    lastDistToZone: 0,
  });

  const dragMetaRef = useRef({
    down: false,
    dragging: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    pointerId: -1,
    lastPointerDownTime: 0,
    lastPointerType: 'mouse',
  });

  const snapToHub = useCallback((hubId: string) => {
    const hub = HUB_NODES.find((h) => h.id === hubId);
    if (!hub) return;
    const p = hub.point;
    const targetY = Math.atan2(p.x, p.z);
    const rXZ = Math.hypot(p.x, p.z);
    const targetX = Math.atan2(p.y, rXZ);
    const rot = rotationRef.current;
    rot.rotY = rot.rotY + shortestAngleDiff(rot.rotY, targetY);
    rot.rotX = clamp(targetX, -1.22, 1.22);
    rot.velX = 0;
    rot.velY = 0;
  }, []);

  const setActiveHub = useCallback(
    (
      id: string | null,
      mode: 'hover' | 'focus' | 'click' = 'hover',
      clientX = 0,
      clientY = 0,
    ) => {
      activeHubRef.current = id;
      setActiveHubId(id);
      activationRef.current = {
        id,
        mode,
        startX: clientX,
        startY: clientY,
        activatedAt: performance.now(),
        lastDistToZone: 0,
      };
      if (id) {
        rotationRef.current.velX = 0;
        rotationRef.current.velY = 0;
        if (reducedMotionRef.current) {
          snapToHub(id);
        }
      }
    },
    [snapToHub],
  );

  // Track prefers-reduced-motion changes dynamically
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      reducedMotionRef.current = mq.matches;
      setReducedMotion(mq.matches);
      if (mq.matches) {
        rotationRef.current.velX = 0;
        rotationRef.current.velY = 0;
      }
    };
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Main 3D projection, canvas render, and interactive drag/rotation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isCompact = (canvas.clientWidth || 420) < 340;
    const { points, edges } = buildFibonacciSphere(isCompact ? 68 : 96);

    // Precompute nearest 3 mesh points to each hub so hubs visually connect into the sphere
    const hubAnchors = HUB_NODES.map((hub) => {
      const nearest = points
        .map((pt, idx) => ({
          idx,
          distSq:
            (pt.x - hub.point.x) ** 2 + (pt.y - hub.point.y) ** 2 + (pt.z - hub.point.z) ** 2,
        }))
        .sort((a, b) => a.distSq - b.distSq)
        .slice(0, 3)
        .map((item) => item.idx);
      return { hub, nearest };
    });

    let width = canvas.clientWidth || 420;
    let height = canvas.clientHeight || 420;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      if (!canvas) return;
      width = canvas.clientWidth || 420;
      height = canvas.clientHeight || 420;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    let pointerX: number | null = null;
    let pointerY: number | null = null;

    const projected = points.map(() => ({ sx: 0, sy: 0, z: 0, scale: 1, glow: 0 }));
    const hubProjected = HUB_NODES.map(() => ({ sx: 0, sy: 0, z: 0, scale: 1 }));

    const projectPoint = (p: Vec3, cosY: number, sinY: number, cosX: number, sinX: number, cx: number, cy: number, radius: number, fov: number) => {
      const x1 = p.x * cosY - p.z * sinY;
      const z1 = p.x * sinY + p.z * cosY;
      const y2 = p.y * cosX - z1 * sinX;
      const z2 = p.y * sinX + z1 * cosX;
      const worldZ = z2 * radius;
      const persp = fov / (fov - worldZ);
      return {
        sx: cx + x1 * radius * persp,
        sy: cy + y2 * radius * persp,
        z: z2,
        scale: persp,
      };
    };

    const drawFrame = (now: number) => {
      const isDark = document.documentElement.dataset.theme !== 'light';
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * (showHubs ? 0.39 : 0.37);
      const fov = radius * 3.2;

      const rot = rotationRef.current;
      const cosY = Math.cos(rot.rotY);
      const sinY = Math.sin(rot.rotY);
      const cosX = Math.cos(rot.rotX);
      const sinX = Math.sin(rot.rotX);

      const hoverRadius = radius * 0.58;

      for (let i = 0; i < points.length; i++) {
        const res = projectPoint(points[i], cosY, sinY, cosX, sinX, cx, cy, radius, fov);
        let glow = 0;
        if (pointerX !== null && pointerY !== null && !rot.isDragging) {
          const dist = Math.hypot(res.sx - pointerX, res.sy - pointerY);
          if (dist < hoverRadius) {
            glow = Math.pow(1 - dist / hoverRadius, 1.6);
          }
        }
        projected[i].sx = res.sx;
        projected[i].sy = res.sy;
        projected[i].z = res.z;
        projected[i].scale = res.scale;
        projected[i].glow = glow;
      }

      if (showHubs) {
        for (let h = 0; h < HUB_NODES.length; h++) {
          const res = projectPoint(
            HUB_NODES[h].point,
            cosY,
            sinY,
            cosX,
            sinX,
            cx,
            cy,
            radius,
            fov,
          );
          hubProjected[h].sx = res.sx;
          hubProjected[h].sy = res.sy;
          hubProjected[h].z = res.z;
          hubProjected[h].scale = res.scale;
        }
      }

      // Draw thin knowledge-network connecting lines
      for (let e = 0; e < edges.length; e++) {
        const [i, j] = edges[e];
        const a = projected[i];
        const b = projected[j];
        const avgZ = (a.z + b.z) * 0.5;
        const depthAlpha = Math.max(0.08, Math.min(0.42, (avgZ + 1) * 0.21));
        const edgeGlow = Math.max(a.glow, b.glow);
        const alpha = Math.min(0.9, depthAlpha + edgeGlow * 0.45);

        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.lineWidth = edgeGlow > 0.1 ? 0.8 + edgeGlow * 1.1 : 0.75;
        ctx.strokeStyle = isDark
          ? edgeGlow > 0.15
            ? `rgba(185, 238, 173, ${alpha.toFixed(3)})`
            : `rgba(148, 189, 142, ${alpha.toFixed(3)})`
          : edgeGlow > 0.15
            ? `rgba(53, 90, 49, ${alpha.toFixed(3)})`
            : `rgba(76, 117, 71, ${alpha.toFixed(3)})`;
        ctx.stroke();
      }

      // Draw extra glowing spokes from each hub node into its nearest sphere vertices
      if (showHubs) {
        const currentActive = activeHubRef.current;
        for (let h = 0; h < hubAnchors.length; h++) {
          const hp = hubProjected[h];
          const isActive = currentActive === hubAnchors[h].hub.id;
          const depthAlpha = Math.max(0.16, Math.min(0.65, (hp.z + 1) * 0.34));
          const alpha = isActive ? 0.88 : depthAlpha;
          ctx.lineWidth = isActive ? 1.5 : 1;
          ctx.strokeStyle = isDark
            ? `rgba(188, 244, 176, ${alpha.toFixed(3)})`
            : `rgba(53, 90, 49, ${alpha.toFixed(3)})`;
          for (const idx of hubAnchors[h].nearest) {
            const pt = projected[idx];
            ctx.beginPath();
            ctx.moveTo(hp.sx, hp.sy);
            ctx.lineTo(pt.sx, pt.sy);
            ctx.stroke();
          }
        }
      }

      // Draw sphere nodes back-to-front
      const order = points.map((_, idx) => idx).sort((i, j) => projected[i].z - projected[j].z);
      for (let k = 0; k < order.length; k++) {
        const pt = projected[order[k]];
        const depth = (pt.z + 1) * 0.5;
        const baseR = (1.5 + depth * 1.9) * pt.scale;
        const dotR = baseR + pt.glow * 2.8;
        const alpha = Math.min(1, 0.26 + depth * 0.68 + pt.glow * 0.35);

        if (pt.glow > 0.06 || depth > 0.72) {
          const haloR = dotR * (pt.glow > 0.06 ? 4.2 : 2.5);
          const grad = ctx.createRadialGradient(pt.sx, pt.sy, 0, pt.sx, pt.sy, haloR);
          const haloColor = isDark
            ? pt.glow > 0.06
              ? `rgba(196, 246, 184, ${(0.42 * pt.glow + 0.12).toFixed(3)})`
              : `rgba(148, 189, 142, ${(0.18 * depth).toFixed(3)})`
            : `rgba(76, 117, 71, ${(0.26 * pt.glow + 0.1).toFixed(3)})`;
          grad.addColorStop(0, haloColor);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, haloR, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, dotR, 0, Math.PI * 2);
        if (isDark) {
          ctx.fillStyle =
            pt.glow > 0.18
              ? `rgba(229, 255, 222, ${alpha.toFixed(3)})`
              : `rgba(156, 206, 149, ${alpha.toFixed(3)})`;
        } else {
          ctx.fillStyle =
            pt.glow > 0.18
              ? `rgba(38, 72, 41, ${alpha.toFixed(3)})`
              : `rgba(76, 117, 71, ${alpha.toFixed(3)})`;
        }
        ctx.fill();
      }

      // Draw glowing halos & pulse rings at hub coordinates + sync DOM button positions
      if (showHubs) {
        const currentActive = activeHubRef.current;
        const isReduced = reducedMotionRef.current;
        let activeSx = cx;
        let activeSy = cy;

        for (let h = 0; h < HUB_NODES.length; h++) {
          const hub = HUB_NODES[h];
          const hp = hubProjected[h];
          const isActive = currentActive === hub.id;
          const depth = (hp.z + 1) * 0.5; // 0 (back) -> 1 (front)

          // Canvas radial glow behind hub node
          const haloRadius = isActive ? 36 : 16 + depth * 12;
          const haloGrad = ctx.createRadialGradient(hp.sx, hp.sy, 0, hp.sx, hp.sy, haloRadius);
          const haloAlpha = isActive ? 0.55 : 0.14 + depth * 0.22;
          haloGrad.addColorStop(
            0,
            isDark
              ? `rgba(202, 252, 189, ${haloAlpha.toFixed(3)})`
              : `rgba(76, 117, 71, ${(haloAlpha * 0.7).toFixed(3)})`,
          );
          haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = haloGrad;
          ctx.beginPath();
          ctx.arc(hp.sx, hp.sy, haloRadius, 0, Math.PI * 2);
          ctx.fill();

          if (isActive && !isReduced) {
            const pulseT = (now % 1600) / 1600;
            const ringR = 11 + pulseT * 24;
            const ringAlpha = (1 - pulseT) * 0.72;
            ctx.beginPath();
            ctx.arc(hp.sx, hp.sy, ringR, 0, Math.PI * 2);
            ctx.lineWidth = 1.6;
            ctx.strokeStyle = isDark
              ? `rgba(210, 255, 198, ${ringAlpha.toFixed(3)})`
              : `rgba(53, 90, 49, ${ringAlpha.toFixed(3)})`;
            ctx.stroke();
          }

          if (isActive) {
            activeSx = hp.sx;
            activeSy = hp.sy;
          }

          // Update accessible DOM button transform & depth styling directly at 60fps
          const btnEl = hubBtnRefs.current[hub.id];
          if (btnEl) {
            const scale = isActive ? 1.08 : 0.8 + depth * 0.24;
            const opacity = isActive ? 1 : 0.34 + depth * 0.66;
            const zIndex = isActive ? 30 : Math.round(10 + depth * 15);
            btnEl.style.transform = `translate3d(${hp.sx.toFixed(1)}px, ${hp.sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
            btnEl.style.opacity = opacity.toFixed(3);
            btnEl.style.zIndex = String(zIndex);
          }
        }

        // Position glass card right next to the active hub node without clipping the viewport
        const cardEl = cardRef.current;
        if (cardEl && currentActive) {
          const vw = window.innerWidth;
          if (vw < 640) {
            const safeX = clamp(activeSx, width * 0.42, width * 0.58);
            const safeY = clamp(activeSy + 28, height * 0.44, height - 12);
            cardEl.style.left = `${safeX.toFixed(1)}px`;
            cardEl.style.top = `${safeY.toFixed(1)}px`;
          } else {
            const overhang = Math.max(0, (vw - width) * 0.5);
            const cardW = Math.min(276, vw - 32);
            const maxLeft = Math.max(width * 0.44, width + overhang - cardW - 16);
            const safeX = clamp(activeSx + 26, width * 0.44, Math.min(width * 0.72, maxLeft));
            const safeY = clamp(activeSy, 56, height - 56);
            cardEl.style.left = `${safeX.toFixed(1)}px`;
            cardEl.style.top = `${safeY.toFixed(1)}px`;
          }
        }
      }
    };

    drawFrame(performance.now());

    if (!interactive) {
      const ro = new ResizeObserver(() => {
        resize();
        drawFrame(performance.now());
      });
      ro.observe(canvas);
      return () => ro.disconnect();
    }

    const ro = new ResizeObserver(() => {
      resize();
      drawFrame(performance.now());
    });
    ro.observe(canvas);

    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      const rot = rotationRef.current;
      const isReduced = reducedMotionRef.current;
      const activeId = activeHubRef.current;

      if (!rot.isDragging) {
        if (activeId) {
          // Smoothly rotate so the active hub node turns to face the front
          const hub = HUB_NODES.find((h) => h.id === activeId);
          if (hub) {
            const targetY = Math.atan2(hub.point.x, hub.point.z);
            const rXZ = Math.hypot(hub.point.x, hub.point.z);
            const targetX = clamp(Math.atan2(hub.point.y, rXZ), -1.22, 1.22);

            if (isReduced) {
              rot.rotY = rot.rotY + shortestAngleDiff(rot.rotY, targetY);
              rot.rotX = targetX;
            } else {
              const ease = 1 - Math.exp(-5.4 * dt);
              rot.rotY += shortestAngleDiff(rot.rotY, targetY) * ease;
              rot.rotX += (targetX - rot.rotX) * ease;
            }
          }
          rot.velX = 0;
          rot.velY = 0;
          rot.autoBlend = 0;
        } else if (!isReduced) {
          // Apply drag inertia and blend cleanly back into slow auto-rotation
          const speedMag = Math.hypot(rot.velX, rot.velY);
          if (speedMag > 0.002) {
            rot.rotY += rot.velY * dt;
            rot.rotX = clamp(rot.rotX + rot.velX * dt, -1.22, 1.22);
            const friction = Math.exp(-3.4 * dt);
            rot.velY *= friction;
            rot.velX *= friction;
          } else {
            rot.velY = 0;
            rot.velX = 0;
          }

          const targetBlend = clamp(1 - speedMag * 1.4, 0, 1);
          rot.autoBlend += (targetBlend - rot.autoBlend) * Math.min(1, dt * 3.5);
          rot.rotY += AUTO_ROT_SPEED * rot.autoBlend * dt;
          rot.rotX += (REST_TILT_X - rot.rotX) * Math.min(1, dt * 0.85 * rot.autoBlend);
        }
      }

      drawFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    const onStagePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        pointerX = e.clientX - rect.left;
        pointerY = e.clientY - rect.top;
      } else {
        pointerX = null;
        pointerY = null;
      }
    };

    window.addEventListener('pointermove', onStagePointerMove, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onStagePointerMove);
      ro.disconnect();
    };
  }, [interactive, showHubs]);

  // Global drag + hover-leave + outside-tap + Escape listeners
  useEffect(() => {
    if (!interactive) return;

    const onPointerMove = (e: PointerEvent) => {
      const dm = dragMetaRef.current;

      // Handle active drag-to-rotate
      if (dm.down) {
        const dx = e.clientX - dm.lastX;
        const dy = e.clientY - dm.lastY;
        const totalDist = Math.hypot(e.clientX - dm.downX, e.clientY - dm.downY);

        if (!dm.dragging && totalDist > 5) {
          dm.dragging = true;
          dm.moved = true;
          rotationRef.current.isDragging = true;
          rotationRef.current.velX = 0;
          rotationRef.current.velY = 0;
          if (activeHubRef.current) {
            setActiveHub(null);
          }
          if (stageRef.current && dm.pointerId >= 0) {
            try {
              stageRef.current.setPointerCapture(dm.pointerId);
            } catch {
              /* ignore */
            }
          }
        }

        if (dm.dragging) {
          const now = performance.now();
          const dt = Math.max(0.008, (now - dm.lastTime) / 1000);
          const sens = 0.0072;
          const dRotY = -dx * sens;
          const dRotX = -dy * sens;

          rotationRef.current.rotY += dRotY;
          rotationRef.current.rotX = clamp(rotationRef.current.rotX + dRotX, -1.22, 1.22);

          if (!reducedMotionRef.current) {
            const instVelY = clamp(dRotY / dt, -5.5, 5.5);
            const instVelX = clamp(dRotX / dt, -4.0, 4.0);
            rotationRef.current.velY = rotationRef.current.velY * 0.45 + instVelY * 0.55;
            rotationRef.current.velX = rotationRef.current.velX * 0.45 + instVelX * 0.55;
          }

          dm.lastTime = now;
        }

        dm.lastX = e.clientX;
        dm.lastY = e.clientY;
        return;
      }

      // Smart hover-leave check: keeps card open while node rotates under stationary mouse,
      // and closes promptly once the user moves away from the node & card.
      const act = activationRef.current;
      if (act.id && act.mode === 'hover') {
        const btnEl = hubBtnRefs.current[act.id];
        const cardEl = cardRef.current;
        const overBtn = btnEl ? distToRect(e.clientX, e.clientY, btnEl.getBoundingClientRect()) <= 6 : false;
        const overCard = cardEl ? distToRect(e.clientX, e.clientY, cardEl.getBoundingClientRect()) <= 8 : false;

        if (overBtn || overCard) {
          act.lastDistToZone = 0;
          return;
        }

        const movedFromHoverOrigin = Math.hypot(e.clientX - act.startX, e.clientY - act.startY);
        const elapsed = performance.now() - act.activatedAt;

        if (movedFromHoverOrigin > 22 && elapsed > 360) {
          const distBtn = btnEl ? distToRect(e.clientX, e.clientY, btnEl.getBoundingClientRect()) : 999;
          const distCard = cardEl ? distToRect(e.clientX, e.clientY, cardEl.getBoundingClientRect()) : 999;
          const minDist = Math.min(distBtn, distCard);

          if (minDist > 34 && minDist >= act.lastDistToZone - 1) {
            setActiveHub(null);
            return;
          }
          act.lastDistToZone = minDist;
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const dm = dragMetaRef.current;
      if (!dm.down) return;

      const wasDragging = dm.dragging;
      dm.down = false;
      dm.dragging = false;
      rotationRef.current.isDragging = false;

      if (stageRef.current && dm.pointerId >= 0) {
        try {
          if (stageRef.current.hasPointerCapture(dm.pointerId)) {
            stageRef.current.releasePointerCapture(dm.pointerId);
          }
        } catch {
          /* ignore */
        }
      }
      dm.pointerId = -1;

      if (wasDragging) {
        // Keep dm.moved briefly so synthetic click after drag doesn't toggle a hub
        window.setTimeout(() => {
          dragMetaRef.current.moved = false;
        }, 60);
      } else if (
        activeHubRef.current &&
        activationRef.current.mode === 'click' &&
        stageRef.current &&
        !stageRef.current.contains(e.target as Node)
      ) {
        setActiveHub(null);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeHubRef.current) {
        setActiveHub(null);
      }
    };

    const onDocumentPointerDown = (e: PointerEvent) => {
      if (
        activeHubRef.current &&
        activationRef.current.mode === 'click' &&
        stageRef.current &&
        !stageRef.current.contains(e.target as Node)
      ) {
        setActiveHub(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onDocumentPointerDown);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onDocumentPointerDown);
    };
  }, [interactive, setActiveHub]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    if ((e.target as HTMLElement).closest('.sphere-glass-card')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const dm = dragMetaRef.current;
    dm.down = true;
    dm.dragging = false;
    dm.moved = false;
    dm.downX = e.clientX;
    dm.downY = e.clientY;
    dm.lastX = e.clientX;
    dm.lastY = e.clientY;
    dm.lastTime = performance.now();
    dm.pointerId = e.pointerId;
    dm.lastPointerDownTime = performance.now();
    dm.lastPointerType = e.pointerType || 'mouse';
  };

  const handleStagePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activeHubRef.current && activationRef.current.mode === 'hover') {
      setActiveHub(null);
    }
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragMetaRef.current.moved) return;
    const target = e.target as HTMLElement;
    if (!target.closest('.sphere-hub-node') && !target.closest('.sphere-glass-card')) {
      if (activeHubRef.current) {
        setActiveHub(null);
      }
    }
  };

  const activeHub = HUB_NODES.find((h) => h.id === activeHubId) ?? null;
  const [displayHub, setDisplayHub] = useState<HubNodeDef | null>(null);

  useEffect(() => {
    if (activeHub) {
      setDisplayHub(activeHub);
    }
  }, [activeHub]);

  return (
    <div
      ref={stageRef}
      className={`sphere-stage${showHubs ? ' has-hubs' : ''}`}
      onPointerDown={handleStagePointerDown}
      onPointerLeave={handleStagePointerLeave}
      onClick={handleStageClick}
      role={showHubs ? 'region' : undefined}
      aria-label={showHubs ? 'Interactive Druk Lab knowledge sphere' : undefined}
    >
      <canvas
        ref={canvasRef}
        className={`sphere-canvas ${className}`.trim()}
        aria-hidden={showHubs ? true : undefined}
        aria-label={showHubs ? undefined : 'Interactive 3D knowledge network sphere'}
      />

      {showHubs && (
        <div className="sphere-hub-layer">
          {HUB_NODES.map((hub) => {
            const isActive = activeHubId === hub.id;
            return (
              <button
                key={hub.id}
                ref={(el) => {
                  hubBtnRefs.current[hub.id] = el;
                }}
                type="button"
                className={`sphere-hub-node${isActive ? ' is-active' : ''}`}
                aria-expanded={isActive}
                aria-controls={isActive ? 'sphere-hub-card' : undefined}
                onPointerEnter={(e) => {
                  if (reducedMotionRef.current) return;
                  if (e.pointerType === 'touch') return;
                  if (dragMetaRef.current.dragging) return;
                  setActiveHub(hub.id, 'hover', e.clientX, e.clientY);
                }}
                onFocus={() => {
                  const isPointerTriggered =
                    performance.now() - dragMetaRef.current.lastPointerDownTime < 280;
                  if (isPointerTriggered) return;
                  setActiveHub(hub.id, 'focus');
                }}
                onBlur={(e) => {
                  const next = e.relatedTarget as Node | null;
                  if (next && stageRef.current?.contains(next)) {
                    if ((next as HTMLElement).closest('.sphere-glass-card')) return;
                    if ((next as HTMLElement).closest('.sphere-hub-node')) return;
                  }
                  if (
                    activationRef.current.id === hub.id &&
                    activationRef.current.mode === 'focus'
                  ) {
                    setActiveHub(null);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (dragMetaRef.current.moved) return;
                  const isTouch = dragMetaRef.current.lastPointerType === 'touch';
                  if (reducedMotionRef.current || isTouch) {
                    setActiveHub(activeHubRef.current === hub.id ? null : hub.id, 'click');
                  } else {
                    setActiveHub(
                      activeHubRef.current === hub.id && activationRef.current.mode === 'click'
                        ? null
                        : hub.id,
                      'click',
                    );
                  }
                }}
              >
                <span className="sphere-hub-dot" aria-hidden="true" />
                <span className="sphere-hub-label">{hub.label}</span>
              </button>
            );
          })}

          <div
            ref={cardRef}
            id="sphere-hub-card"
            role="status"
            aria-live="polite"
            aria-hidden={!activeHub}
            className={`sphere-glass-card${activeHub ? ' is-visible' : ''}`}
          >
            {displayHub && (
              <>
                <div className="sphere-glass-card-head">
                  <span className="sphere-glass-card-title">
                    <span className="eyebrow-dot" aria-hidden="true" />
                    {displayHub.label}
                  </span>
                  <button
                    type="button"
                    className="sphere-glass-close"
                    tabIndex={activeHub ? 0 : -1}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveHub(null);
                    }}
                    aria-label={`Close ${displayHub.label} brief`}
                  >
                    <X size={14} />
                  </button>
                </div>
                <p className="sphere-glass-card-brief">{displayHub.brief}</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function PublicHomePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const heroStageRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const ctaSectionRef = useRef<HTMLElement>(null);
  const [ctaVisible, setCtaVisible] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      setCtaVisible(true);
      return;
    }

    const onScroll = () => {
      const vh = window.innerHeight || 800;
      const progress = Math.max(0, Math.min(1, window.scrollY / (vh * 0.72)));
      if (heroStageRef.current) {
        const scale = 1 - progress * 0.16;
        const opacity = 1 - progress * 0.65;
        heroStageRef.current.style.transform = `scale(${scale.toFixed(3)})`;
        heroStageRef.current.style.opacity = `${opacity.toFixed(3)}`;
      }
      if (backdropRef.current) {
        backdropRef.current.style.opacity = `${(1 - progress * 0.85).toFixed(3)}`;
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.target === ctaSectionRef.current) {
            setCtaVisible(true);
          }
        }
      },
      { threshold: 0.14 },
    );

    if (ctaSectionRef.current) observer.observe(ctaSectionRef.current);

    return () => {
      window.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, []);

  const scrollToAccess = () => {
    ctaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="public-landing">
      <section className="hero-fullscreen" aria-label="Druk Lab interactive sphere">
        <div className="hero-backdrop" ref={backdropRef} aria-hidden="true">
          <div className="hero-green-glow" />
          <div className="hero-huge-wordmark">DRUK LAB</div>
        </div>

        <div className="hero-centerpiece" ref={heroStageRef}>
          <div className="sphere-frame">
            <KnowledgeSphereCanvas showHubs />
          </div>
          <p className="hero-sphere-hint">
            Drag to rotate · Hover, tap, or tab a node
          </p>
          <button
            type="button"
            className="scroll-hint-btn"
            onClick={scrollToAccess}
            aria-label="Scroll to workspace login"
          >
            <ArrowDown size={18} />
          </button>
        </div>
      </section>

      <section
        ref={ctaSectionRef}
        className={`landing-final-cta reveal-section${ctaVisible ? ' is-visible' : ''}`}
      >
        <div className="section-inner">
          <div className="public-cta-banner">
            <div>
              <p className="eyebrow">
                <span className="eyebrow-dot" />
                GET ACCESS
              </p>
              <h2>Log in to access your workspace</h2>
              <p className="body-copy">
                Keep personal projects and learning notes Private, collaborate inside any class, club, or group Community, or publish Public work for members to explore.
              </p>
            </div>
            <div className="button-row">
              <button type="button" className="dark-button" onClick={() => onNavigate('/login')}>
                Log in <ArrowUpRight size={16} />
              </button>
              <button type="button" className="light-button" onClick={() => onNavigate('/signup')}>
                Sign up <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
