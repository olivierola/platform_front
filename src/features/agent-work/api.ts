// Comment un agent travaille, ses versions, et la comparaison de deux réglages
// (migrations 0338 et 0339).
//
// Les réglages eux-mêmes sont lus par le même fichier que le moteur
// (work-settings.ts) : ce qui s'affiche est ce qui s'applique.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { usePostgresChanges } from "@/features/governance/aiops/realtime";
import type { InternalAgent } from "@/features/internal-agents/shared";
import {
  packWorkSettings, presetSettings, workSettings, type WorkPreset, type WorkSettings,
} from "@/shared/work-settings";

export * from "@/shared/work-settings";

export const PRESET_TEXT: Record<WorkPreset, { label: string; hint: string }> = {
  auto: { label: "Automatique", hint: "Il s'adapte à chaque demande." },
  fast: { label: "Rapide", hint: "Réponse directe, modèle léger, pas de relecture." },
  thorough: { label: "Rigoureux", hint: "Modèle puissant, plan écrit, travail relu." },
  careful: { label: "Prudent", hint: "Vous validez son plan et chaque écriture." },
  custom: { label: "Sur mesure", hint: "Vous réglez chaque étape." },
};

/** Les listes qui montrent cet agent, sous leurs différents noms. */
export function useAgentRefresh(agent: Pick<InternalAgent, "id">, dashboardId?: string) {
  const qc = useQueryClient();
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ["sd_agent_full", agent.id] }),
    qc.invalidateQueries({ queryKey: ["internal_agent", agent.id] }),
    qc.invalidateQueries({ queryKey: ["agent_versions", agent.id] }),
    ...(dashboardId ? [
      qc.invalidateQueries({ queryKey: ["sd_panel_agents", dashboardId] }),
      qc.invalidateQueries({ queryKey: ["sd_agents", dashboardId] }),
    ] : []),
  ]);
}

export async function saveWork(agentId: string, w: WorkSettings): Promise<void> {
  const { data, error } = await supabase.from("internal_agents")
    .update({ work_settings: packWorkSettings(w), updated_at: new Date().toISOString() }).eq("id", agentId).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Vous n'avez pas accès aux réglages de cet agent.");
}

// ── Les versions ────────────────────────────────────────────────────────────

export interface AgentSheet {
  agent: Record<string, unknown>;
  tools: Array<{ id: string; name: string; enabled: boolean }>;
  skills: Array<{ id: string; name: string }>;
  pools: Array<{ id: string; name: string }>;
  mcp: Array<{ id: string; name: string }>;
}
export interface AgentVersion {
  id: string;
  number: number;
  sheet: AgentSheet;
  changes: string[];
  note: string | null;
  author_name: string | null;
  updated_at: string;
}

export function useAgentVersions(agentId: string) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["agent_versions", agentId],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("agent_versions")
        .select("id, number, sheet, changes, note, author_name, updated_at")
        .eq("agent_id", agentId).order("number", { ascending: false }).limit(50);
      if (error) throw new Error(error.message);
      return (data ?? []) as AgentVersion[];
    },
  });
  usePostgresChanges({
    table: "agent_versions", filter: `agent_id=eq.${agentId}`, enabled: !q.isError,
    onEvent: () => qc.invalidateQueries({ queryKey: ["agent_versions", agentId] }),
  });
  return { versions: q.data ?? [], loading: q.isLoading, error: q.error as Error | null };
}

/** Remet les réglages d'une version. Rend ce qui n'a pas pu revenir. */
export async function restoreVersion(id: string): Promise<string[]> {
  const { data, error } = await supabase.rpc("agent_version_restore", { p_version: id });
  if (error) throw new Error(error.message);
  return ((data as { missing?: string[] } | null)?.missing ?? []).filter(Boolean);
}

const FIELD: Record<string, string> = {
  name: "Nom", description: "Description", role: "Titre",
  avatar_url: "Apparence", avatar_style: "Apparence", avatar_emoji: "Apparence", accent_color: "Apparence",
  persona: "Caractère", soul: "Caractère", instructions: "Instructions", instruction_blocks: "Instructions", preferences: "Préférences",
  model: "Modèle", hosted_provider_id: "Modèle", hosted_model: "Modèle", hosted_endpoint_url: "Modèle", hosted_server_id: "Modèle", model_routes: "Modèle",
  temperature: "Créativité", work_settings: "Comment il travaille", max_steps: "Nombre d'étapes", max_run_cost_usd: "Budget par travail",
  autonomy_level: "Autonomie", self_learning: "Apprentissage", skills: "Compétences",
  chat_enabled: "Conversation", mission_enabled: "Missions", collaboration_enabled: "Collaboration",
  swarm_enabled: "Travail en groupe", swarm_max_concurrency: "Travail en groupe",
  meeting_enabled: "Réunions", meeting_settings: "Réunions",
  tools: "Outils", pools: "Accès", mcp: "Serveurs MCP",
};
const LISTS = ["tools", "skills", "pools", "mcp"] as const;

export const changeLabels = (changes: string[]): string[] => [...new Set(changes.map((c) => FIELD[c] ?? c))];

const PLAN_TEXT = { auto: "selon la demande", none: "aucun", list: "toujours", approve: "à valider par vous" };
const VERIFY_TEXT = { auto: "selon la demande", none: "aucune", strict: "toujours" };
const TIER_TEXT = { auto: "automatique", light: "léger", standard: "standard", heavy: "puissant" };

/** Les réglages de travail, ligne par ligne. */
export function workLines(raw: unknown): string[] {
  const w = workSettings(raw);
  return [
    `Mode : ${PRESET_TEXT[w.preset].label}`,
    `Plan : ${PLAN_TEXT[w.plan]}`,
    `Modèle : ${TIER_TEXT[w.models.act]}`,
    `Vérification : ${VERIFY_TEXT[w.verify.mode]}${w.verify.reviewer ? ", avec un relecteur" : ""}`,
    ...(w.askBeforeWriting ? ["Demande avant d'écrire"] : []),
    ...w.verify.conditions.map((c) => `Condition : ${c}`),
    ...(w.engine !== "claude" ? [`Moteur : ${w.engine}`] : []),
  ];
}

const plain = (key: string, v: unknown): string => {
  if (key === "work_settings") return workLines(v).join("\n");
  if (v === null || v === undefined || v === "") return "vide";
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (key === "max_run_cost_usd") return `${Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} $`;
  if (typeof v === "object") return JSON.stringify(v, null, 2);
  return String(v);
};

export interface SheetChange { label: string; before: string; after: string }

/** Avant et après, pour chaque réglage changé. */
export function sheetDiff(before: AgentSheet | undefined, after: AgentSheet, keys: string[]): SheetChange[] {
  if (!before) return [];
  return keys.flatMap((k): SheetChange[] => {
    const list = LISTS.find((l) => l === k && Array.isArray(after[l]));
    // « skills » est aussi une colonne de l'agent : on montre celle qui a bougé.
    if (list && JSON.stringify(before[list]) !== JSON.stringify(after[list])) {
      const show = (s: AgentSheet) => (s[list] as Array<{ name: string; enabled?: boolean }>).map((x) => (x.enabled === false ? `${x.name} (désactivé)` : x.name));
      const a = show(before), b = show(after);
      const gone = a.filter((x) => !b.includes(x)), added = b.filter((x) => !a.includes(x));
      return [{ label: FIELD[k] ?? k, before: gone.join(", ") || "rien de retiré", after: added.join(", ") || "rien d'ajouté" }];
    }
    return [{ label: FIELD[k] ?? k, before: plain(k, before.agent[k]), after: plain(k, after.agent[k]) }];
  });
}

// ── Comparer deux réglages ──────────────────────────────────────────────────

export type Side = "a" | "b";
export interface ComparisonTask { id: string; text: string; expected: string | null }
export interface Comparison {
  id: string;
  agent_id: string;
  side_a: { label: string; work: Record<string, unknown> };
  side_b: { label: string; work: Record<string, unknown> };
  tasks: ComparisonTask[];
  attempts: number;
  max_usd: number;
  status: "running" | "done" | "stopped";
  stop_reason: string | null;
  created_by_name: string | null;
  created_at: string;
}
export interface ComparisonRun {
  id: string; task_id: string; side: Side; attempt: number; status: "queued" | "running" | "done";
  run_id: string | null; ok: boolean | null; verdict: string | null; answer: string | null;
  cost_usd: number | null; duration_ms: number | null; steps: number | null;
}

export function useComparisons(agentId: string) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["agent_comparisons", agentId],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("agent_comparisons")
        .select("id, agent_id, side_a, side_b, tasks, attempts, max_usd, status, stop_reason, created_by_name, created_at")
        .eq("agent_id", agentId).order("created_at", { ascending: false }).limit(20);
      if (error) throw new Error(error.message);
      return (data ?? []) as Comparison[];
    },
  });
  usePostgresChanges({
    table: "agent_comparisons", filter: `agent_id=eq.${agentId}`, enabled: !q.isError,
    onEvent: () => qc.invalidateQueries({ queryKey: ["agent_comparisons", agentId] }),
  });
  return { comparisons: q.data ?? [], loading: q.isLoading, error: q.error as Error | null };
}

export function useComparisonRuns(c: Comparison) {
  const qc = useQueryClient();
  const key = ["agent_comparison_runs", c.id];
  const q = useQuery({
    queryKey: key,
    refetchInterval: c.status === "running" ? 5_000 : false,
    queryFn: async () => {
      const { data, error } = await supabase.from("agent_comparison_runs")
        .select("id, task_id, side, attempt, status, run_id, ok, verdict, answer, cost_usd, duration_ms, steps").eq("comparison_id", c.id);
      if (error) throw new Error(error.message);
      return ((data ?? []) as ComparisonRun[]).map((r) => ({ ...r, cost_usd: r.cost_usd === null ? null : Number(r.cost_usd) }));
    },
  });
  usePostgresChanges({
    table: "agent_comparison_runs", filter: `comparison_id=eq.${c.id}`, enabled: c.status === "running",
    onEvent: () => qc.invalidateQueries({ queryKey: key }),
  });
  return { runs: q.data ?? [], loading: q.isLoading };
}

export interface SideScore {
  done: number;
  /** Contrôles rendus : un contrôle qui n'a pas répondu ne compte ni pour ni contre. */
  graded: number;
  passed: number;
  /** Missions réussies à chaque essai, parmi celles jugées à chaque essai. */
  steady: number;
  steadyOf: number;
  cost: number;
  meanCost: number;
  meanMs: number;
}

export function scoreOf(runs: ComparisonRun[], side: Side, attempts: number): SideScore {
  const done = runs.filter((r) => r.side === side && r.status === "done");
  const graded = done.filter((r) => r.ok !== null);
  const byTask = new Map<string, ComparisonRun[]>();
  for (const r of graded) byTask.set(r.task_id, [...(byTask.get(r.task_id) ?? []), r]);
  const full = [...byTask.values()].filter((l) => l.length === attempts);
  const timed = done.filter((r) => r.duration_ms !== null);
  const cost = done.reduce((n, r) => n + (r.cost_usd ?? 0), 0);
  return {
    done: done.length, graded: graded.length, passed: graded.filter((r) => r.ok).length,
    steady: full.filter((l) => l.every((r) => r.ok)).length, steadyOf: full.length,
    cost, meanCost: done.length ? cost / done.length : 0,
    meanMs: timed.length ? timed.reduce((n, r) => n + (r.duration_ms ?? 0), 0) / timed.length : 0,
  };
}

/** Ce que la comparaison permet de dire, sans en dire plus. */
export function conclusion(c: Comparison, a: SideScore, b: SideScore): { winner: Side | null; text: string } {
  if (c.status === "running") return { winner: null, text: "Comparaison en cours." };
  if (!a.graded || !b.graded) return { winner: null, text: "Pas assez de résultats pour conclure." };
  const ra = a.passed / a.graded, rb = b.passed / b.graded;
  const better: Side = rb > ra ? "b" : "a";
  const label = (s: Side) => (s === "a" ? c.side_a.label : c.side_b.label);
  // Moins de deux réussites d'écart : ce peut être le hasard.
  if (Math.abs(ra - rb) * Math.min(a.graded, b.graded) >= 2) return { winner: better, text: `${label(better)} réussit mieux.` };
  const cheaper: Side = b.meanCost < a.meanCost ? "b" : "a";
  const [low, high] = [Math.min(a.meanCost, b.meanCost), Math.max(a.meanCost, b.meanCost)];
  if (high > 0 && low <= high * 0.8) return { winner: cheaper, text: `Réussite comparable. ${label(cheaper)} coûte ${Math.round((1 - low / high) * 100)} % de moins.` };
  return { winner: null, text: "Les deux réglages se valent." };
}

export async function startComparison(o: {
  agentId: string; a: { label: string; work: WorkSettings }; b: { label: string; work: WorkSettings };
  tasks: Array<{ text: string; expected: string }>; attempts: number; maxUsd: number;
}): Promise<string> {
  const { data, error } = await supabase.rpc("agent_comparison_start", {
    p_agent: o.agentId,
    p_a: { label: o.a.label, work: packWorkSettings(o.a.work) }, p_b: { label: o.b.label, work: packWorkSettings(o.b.work) },
    p_tasks: o.tasks, p_attempts: o.attempts, p_max_usd: o.maxUsd,
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function stopComparison(id: string): Promise<void> {
  const { error } = await supabase.rpc("agent_comparison_stop", { p_id: id });
  if (error) throw new Error(error.message);
}

/** Les dernières demandes faites à cet agent, pour les rejouer. */
export function usePastRequests(agentId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["agent_past_requests", agentId],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const [m, c] = await Promise.all([
        supabase.from("internal_agent_missions").select("title, brief, created_at").eq("agent_id", agentId).order("created_at", { ascending: false }).limit(20),
        supabase.from("internal_agent_messages").select("content, created_at").eq("agent_id", agentId).eq("role", "user").order("created_at", { ascending: false }).limit(40),
      ]);
      const list = [
        ...((m.data ?? []) as Array<{ title: string; brief: string | null; created_at: string }>).map((x) => ({ text: (x.brief || x.title).trim(), at: x.created_at })),
        // Une réponse courte (« oui », « continue ») ne se rejoue pas seule.
        ...((c.data ?? []) as Array<{ content: string; created_at: string }>).map((x) => ({ text: x.content.trim(), at: x.created_at })).filter((x) => x.text.length >= 25),
      ];
      const seen = new Set<string>();
      return list.sort((x, y) => y.at.localeCompare(x.at)).filter((x) => x.text && !seen.has(x.text) && !!seen.add(x.text)).slice(0, 25);
    },
  });
}

/** Les réglages proposés à la comparaison : celui de l'agent, les modes, ses versions. */
export function workChoices(agent: InternalAgent, versions: AgentVersion[]): Array<{ key: string; label: string; work: WorkSettings }> {
  const now = workSettings(agent.work_settings);
  const sameAs = (w: WorkSettings) => JSON.stringify(packWorkSettings(w));
  const seen = new Set([sameAs(now)]);
  const presets = (["auto", "fast", "thorough", "careful"] as WorkPreset[]).map((p) => {
    const work = presetSettings(p, now.engine);
    work.verify.conditions = now.verify.conditions;
    return { key: p, label: PRESET_TEXT[p].label, work };
  }).filter((x) => !seen.has(sameAs(x.work)) && !!seen.add(sameAs(x.work)));
  const old = versions.flatMap((v) => {
    const work = workSettings(v.sheet.agent?.work_settings);
    if (seen.has(sameAs(work))) return [];
    seen.add(sameAs(work));
    return [{ key: v.id, label: `Version ${v.number} (${PRESET_TEXT[work.preset].label})`, work }];
  });
  return [{ key: "now", label: `Réglage actuel (${PRESET_TEXT[now.preset].label})`, work: now }, ...presets, ...old];
}

export const usd = (n: number): string =>
  `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 0.1 ? 4 : 2 })} $`;
export const seconds = (ms: number): string => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);
