import { useEffect, useMemo, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { AgentIdentity } from "@/components/AgentIdentity";
import { cn } from "@/lib/utils";
import "./teamz.css";

// La constellation d'une équipe : l'animateur au centre, les membres autour, et
// le FLUX entre eux. Les liens sont ceux que les agents ont dans leur prompt.
//
// En mode « story », le flux se raconte : un lien après l'autre, dans l'ordre
// du plan, un paquet de travail voyage de l'un à l'autre (aller simple pour une
// passation, aller-retour pour une consultation ou une relecture), l'agent qui
// le reçoit s'allume, et la légende dit qui, quoi et quand. Survoler un agent
// ou un lien met l'histoire en pause sur lui.

export interface ConstellationNode {
  id: string;
  name: string;
  accent?: string | null;
  lead?: boolean;
  live?: boolean;
  avatarUrl?: string | null;
  role?: string | null;
}

export interface ConstellationEdge { from: string; to: string; kind: string; count?: number; when?: string | null }

const KIND_VERB: Record<string, string> = { handoff: "passe la main à", consult: "consulte", review: "fait relire par" };
const KIND_SHORT: Record<string, string> = { handoff: "passe la main", consult: "consulte", review: "fait relire" };
const STEP_MS = 3000;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    setW(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);
  return { ref, w };
}

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const nodeSize = (n: ConstellationNode, total: number) => (n.lead && total >= 3 ? 52 : 40);

export function TeamConstellation({
  nodes, edges, height = 220, accent = "#8b7cf6", drawIn = false, visible, pulse, className, showLabels = true,
  story = false, detailed = false, focus, onFocusChange,
}: {
  nodes: ConstellationNode[];
  edges: ConstellationEdge[];
  height?: number;
  accent?: string;
  /** Les liens se dessinent à l'apparition (assemblage). */
  drawIn?: boolean;
  /** Les nœuds déjà « nés » (assemblage progressif) ; absent = tous. */
  visible?: Set<string>;
  /** Le lien à faire pulser : le dernier échange réel. */
  pulse?: { from: string; to: string } | null;
  className?: string;
  showLabels?: boolean;
  /** Raconte le flux lien par lien, avec sa légende. */
  story?: boolean;
  /** Le rôle sous le nom de chaque agent. */
  detailed?: boolean;
  /** Un agent mis en avant de l'extérieur (survol de sa ligne). */
  focus?: string | null;
  onFocusChange?: (id: string | null) => void;
}) {
  const { ref, w } = useWidth<HTMLDivElement>();
  const motion = !reducedMotion();
  const [hoverNode, setHoverNode] = useState<string | null>(null);
  const [hoverEdge, setHoverEdge] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(motion);
  const focusNode = focus ?? hoverNode;
  const arrowId = `tz-arrow-${accent.replace(/[^a-z0-9]/gi, "")}`;

  // Les positions, ajustées à la boîte : l'animateur au centre, les autres sur
  // une ellipse ; un agent du haut porte son nom AU-DESSUS, pour que les liens
  // qui descendent vers le centre ne traversent pas son libellé.
  const layout = useMemo(() => {
    const pos = new Map<string, { x: number; y: number }>();
    const above = new Set<string>();
    if (!w) return { pos, above };
    const lead = nodes.find((n) => n.lead);
    const centered = !!lead && nodes.length >= 3;
    const ring = centered ? nodes.filter((n) => n !== lead) : nodes;
    const unit = new Map<string, { x: number; y: number }>();
    if (centered) unit.set(lead!.id, { x: 0, y: 0 });
    if (ring.length === 2 && !centered) {
      unit.set(ring[0].id, { x: -0.7, y: 0 });
      unit.set(ring[1].id, { x: 0.7, y: 0 });
    } else {
      ring.forEach((n, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(ring.length, 1);
        unit.set(n.id, { x: Math.cos(a), y: Math.sin(a) });
      });
    }
    for (const n of ring) if ((unit.get(n.id)?.y ?? 0) < -0.35 && showLabels) above.add(n.id);
    const ys = [...unit.values()].map((u) => u.y);
    const ymin = Math.min(...ys), ymax = Math.max(...ys);
    const label = showLabels ? (detailed ? 34 : 20) : 0;
    const pad = 36 + label;
    const span = Math.max(ymax - ymin, 0.001);
    const rx = Math.min(w * 0.36, 270);
    for (const [id, u] of unit) {
      const y = ymax === ymin ? height / 2 - label / 2 : pad + ((u.y - ymin) / span) * (height - pad * 2);
      pos.set(id, { x: w / 2 + u.x * rx, y });
    }
    return { pos, above };
  }, [nodes, w, height, detailed, showLabels]);
  const pos = layout.pos;

  const paths = useMemo(() => edges.map((e, i) => {
    const a = pos.get(e.from), b = pos.get(e.to);
    const na = nodes.find((n) => n.id === e.from), nb = nodes.find((n) => n.id === e.to);
    if (!a || !b || !na || !nb) return null;
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const ta = nodeSize(na, nodes.length) / 2 + 9, tb = nodeSize(nb, nodes.length) / 2 + 11;
    const sx = a.x + ux * ta, sy = a.y + uy * ta;
    const ex = b.x - ux * tb, ey = b.y - uy * tb;
    // A→B et B→A ne se superposent pas : la courbure dépend du sens.
    const bend = (e.from < e.to ? 1 : -1) * Math.min(30, len * 0.16);
    const mx = (sx + ex) / 2 - uy * bend, my = (sy + ey) / 2 + ux * bend;
    return { key: `${e.from}>${e.to}:${e.kind}:${i}`, d: `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`, e, i };
  }).filter((p): p is NonNullable<typeof p> => !!p), [edges, pos, nodes]);

  const isVisible = (id: string) => !visible || visible.has(id);
  const nameOf = (id: string) => nodes.find((n) => n.id === id)?.name.split(" · ")[0] ?? id;

  // L'histoire avance d'un lien toutes les STEP_MS, sauf quand on regarde ailleurs.
  const paused = !playing || !!focusNode || hoverEdge !== null;
  useEffect(() => {
    if (!story || paused || paths.length < 2) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % paths.length), STEP_MS);
    return () => clearTimeout(t);
  }, [story, paused, step, paths.length]);

  const current = story && paths.length ? paths[(hoverEdge ?? step) % paths.length] : null;
  const related = (e: ConstellationEdge) => !focusNode || e.from === focusNode || e.to === focusNode;
  const neighbours = useMemo(() => {
    if (!focusNode) return null;
    const s = new Set([focusNode]);
    for (const e of edges) { if (e.from === focusNode) s.add(e.to); if (e.to === focusNode) s.add(e.from); }
    return s;
  }, [focusNode, edges]);

  const setNodeHover = (id: string | null) => { setHoverNode(id); onFocusChange?.(id); };

  return (
    <div className={cn("w-full", className)} style={{ ["--tz-accent" as string]: accent }}>
      <div ref={ref} className="relative w-full select-none" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} className="absolute inset-0 overflow-visible">
            <defs>
              <marker id={arrowId} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </marker>
            </defs>
            {paths.map(({ key, d, e, i }) => {
              if (!isVisible(e.from) || !isVisible(e.to)) return null;
              const hot = pulse && pulse.from === e.from && pulse.to === e.to;
              const active = current?.i === i && !focusNode;
              const dim = !!focusNode && !related(e);
              const base = e.kind === "handoff" ? 0.5 : 0.42;
              const weight = 1.4 + Math.min(e.count ?? 0, 6) * 0.3 + (hot ? 0.9 : 0);
              return (
                <g key={key} opacity={dim ? 0.12 : 1} className="transition-opacity duration-300">
                  <path
                    d={d}
                    stroke={accent}
                    strokeOpacity={active ? 0.25 : focusNode && !dim ? 0.9 : base}
                    strokeWidth={weight}
                    className={cn("tz-link", drawIn ? "tz-link-draw" : story ? `tz-line-${e.kind}` : `tz-link-${e.kind}`)}
                    style={drawIn ? { animationDelay: `${i * 120}ms` } : undefined}
                    markerEnd={e.kind === "consult" ? undefined : `url(#${arrowId})`}
                  />
                  {/* Le lien en cours : un tracé qui le parcourt et le paquet de travail. */}
                  {active && motion && (
                    <g key={`trace-${step}-${hoverEdge ?? ""}`}>
                      <path d={d} pathLength={1} stroke={accent} strokeWidth={2.2} className="tz-link tz-trace" />
                      <Packet d={d} kind={e.kind} color={accent} />
                    </g>
                  )}
                  {active && !motion && <path d={d} stroke={accent} strokeWidth={2.2} className="tz-link" />}
                  {/* L'ambiance des cartes : une passation coule doucement. */}
                  {!story && motion && !drawIn && e.kind === "handoff" && (
                    <circle r={hot ? 3 : 2.4} fill={accent}>
                      <animateMotion dur={`${2.4 + (i % 3) * 0.5}s`} repeatCount="indefinite" path={d} begin={`${(i % 4) * 0.45}s`} />
                    </circle>
                  )}
                  {story && (
                    <path
                      d={d} stroke="transparent" strokeWidth={14} fill="none" className="cursor-pointer"
                      onMouseEnter={() => setHoverEdge(i)} onMouseLeave={() => setHoverEdge(null)}
                      onClick={() => { setStep(i); setPlaying(false); }}
                    >
                      <title>{`${nameOf(e.from)} ${KIND_VERB[e.kind] ?? e.kind} ${nameOf(e.to)}`}</title>
                    </path>
                  )}
                </g>
              );
            })}
          </svg>
        )}
        {w > 0 && nodes.map((n, i) => {
          const p = pos.get(n.id);
          if (!p || !isVisible(n.id)) return null;
          const size = nodeSize(n, nodes.length);
          const source = !!current && !focusNode && current.e.from === n.id;
          const target = !!current && !focusNode && current.e.to === n.id;
          const lit = source || target || focusNode === n.id;
          const dim = !!neighbours && !neighbours.has(n.id);
          return (
            <div
              key={n.id}
              className={cn("absolute flex items-center transition-opacity duration-300", layout.above.has(n.id) ? "flex-col-reverse" : "flex-col", drawIn && "tz-materialize", dim && "opacity-40")}
              style={{ left: p.x, top: p.y, transform: `translate(-50%, ${showLabels ? (layout.above.has(n.id) ? `calc(-100% + ${(size + 8) / 2}px)` : `-${(size + 8) / 2}px`) : "-50%"})`, animationDelay: drawIn ? `${i * 90}ms` : undefined, ["--tz-accent" as string]: n.accent || accent }}
              onMouseEnter={story || onFocusChange ? () => setNodeHover(n.id) : undefined}
              onMouseLeave={story || onFocusChange ? () => setNodeHover(null) : undefined}
            >
              <span
                className="relative grid place-items-center rounded-full border bg-card transition-[border-color] duration-300"
                style={{ width: size + 8, height: size + 8, borderColor: lit ? accent : "hsl(var(--border))" }}
              >
                {n.live && <span className="tz-live-ring" />}
                {target && motion && <span key={`arrive-${step}`} className="tz-arrive-ring" style={{ animationDelay: current?.e.kind === "handoff" ? "1.05s" : "0.8s" }} />}
                <AgentIdentity url={n.avatarUrl ?? null} seed={n.name} size={size} interactive={false} state={n.live ? "working" : "default"} />
              </span>
              {showLabels && (
                <span className={cn("pointer-events-none flex flex-col items-center leading-tight", layout.above.has(n.id) ? "mb-1.5" : "mt-1.5")}>
                  <span className={cn("max-w-[120px] truncate text-[11.5px] font-medium", n.lead || lit ? "text-foreground" : "text-foreground/80")}>
                    {n.name.split(" · ")[0]}
                    {n.lead && <span className="ml-1 font-normal" style={{ color: accent }}>· anime</span>}
                  </span>
                  {detailed && n.role && <span className="mt-0.5 max-w-[170px] truncate text-[10.5px] text-muted-foreground">{n.role}</span>}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {story && paths.length > 0 && (
        <div className="flex min-h-[52px] items-center gap-3 border-t border-border/70 px-4 py-2.5">
          <Caption
            focusNode={focusNode}
            edge={current?.e ?? null}
            nodes={nodes}
            edges={edges}
            nameOf={nameOf}
            accent={accent}
          />
          <div className="hidden shrink-0 items-center gap-3 sm:flex">
            <Legend accent={accent} />
          </div>
          {motion && paths.length > 1 && (
            <div className="flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground">
              <span>{((hoverEdge ?? step) % paths.length) + 1} / {paths.length}</span>
              <button
                type="button"
                onClick={() => setPlaying((v) => !v)}
                className="grid h-6 w-6 place-items-center rounded-md hover:bg-secondary hover:text-foreground"
                aria-label={playing ? "Mettre le flux en pause" : "Rejouer le flux"}
              >
                {playing ? <PauseIcon className="h-3.5 w-3.5" weight="fill" /> : <PlayIcon className="h-3.5 w-3.5" weight="fill" />}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Ce qui se passe sur le lien en cours, ou ce que fait l'agent survolé. */
function Caption({ focusNode, edge, nodes, edges, nameOf, accent }: {
  focusNode: string | null;
  edge: ConstellationEdge | null;
  nodes: ConstellationNode[];
  edges: ConstellationEdge[];
  nameOf: (id: string) => string;
  accent: string;
}) {
  if (focusNode) {
    const n = nodes.find((x) => x.id === focusNode);
    const out = (kind: string) => edges.filter((e) => e.from === focusNode && e.kind === kind).map((e) => nameOf(e.to));
    const received = edges.filter((e) => e.to === focusNode && e.kind === "handoff").map((e) => nameOf(e.from));
    const parts = [
      out("handoff").length ? `passe la main à ${out("handoff").join(", ")}` : "",
      out("consult").length ? `consulte ${out("consult").join(", ")}` : "",
      out("review").length ? `fait relire par ${out("review").join(", ")}` : "",
      received.length ? `reçoit le travail de ${received.join(", ")}` : "",
    ].filter(Boolean);
    return (
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px]"><span className="font-medium">{n?.name.split(" · ")[0]}</span>{n?.role ? <span className="text-muted-foreground"> · {n.role}</span> : null}</div>
        <div className="truncate text-[11.5px] text-muted-foreground">{parts.join(" · ") || "Aucun lien"}</div>
      </div>
    );
  }
  if (!edge) return <div className="flex-1" />;
  return (
    <div key={`${edge.from}>${edge.to}:${edge.kind}`} className="tz-caption min-w-0 flex-1">
      <div className="truncate text-[12.5px]">
        <span className="font-medium">{nameOf(edge.from)}</span>
        <span className="text-muted-foreground"> {KIND_VERB[edge.kind] ?? edge.kind} </span>
        <span className="font-medium">{nameOf(edge.to)}</span>
      </div>
      {edge.when && <div className="truncate text-[11.5px] text-muted-foreground"><span style={{ color: accent }}>quand</span> {edge.when}</div>}
    </div>
  );
}

function Legend({ accent }: { accent: string }) {
  const item = (kind: string) => (
    <span key={kind} className="inline-flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
      <svg width="22" height="8" aria-hidden>
        <line x1="1" y1="4" x2="20" y2="4" stroke={accent} strokeWidth="1.6" strokeLinecap="round" className={`tz-line-${kind}`} />
      </svg>
      {KIND_SHORT[kind]}
    </span>
  );
  return <>{["handoff", "consult", "review"].map(item)}</>;
}

/** Le paquet de travail : il suit le lien (aller simple, ou aller-retour). */
function Packet({ d, kind, color }: { d: string; kind: string; color: string }) {
  const path = useRef<SVGPathElement | null>(null);
  const dot = useRef<SVGCircleElement | null>(null);
  useEffect(() => {
    const p = path.current, c = dot.current;
    if (!p || !c) return;
    const total = p.getTotalLength();
    const roundTrip = kind !== "handoff";
    const dur = roundTrip ? 1900 : 1150;
    const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
    const t0 = performance.now();
    let raf = 0;
    const place = (k: number) => {
      const q = roundTrip ? (k < 0.5 ? ease(k * 2) : ease(2 - k * 2)) : ease(k);
      const pt = p.getPointAtLength(q * total);
      c.setAttribute("cx", String(pt.x));
      c.setAttribute("cy", String(pt.y));
      c.setAttribute("opacity", k >= 1 ? "0" : "1");
    };
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      place(k);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    place(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [d, kind]);
  return (
    <>
      <path ref={path} d={d} fill="none" stroke="none" />
      <circle ref={dot} r={4.5} fill={color} stroke="hsl(var(--card))" strokeWidth={2} />
    </>
  );
}
