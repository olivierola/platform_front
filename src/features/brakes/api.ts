// Les freins, côté écran (migration 0337) : les pauses en vigueur, le budget du
// mois, ce qui a été dépensé, ce qui attend, et le journal.
//
// L'écran ne décide rien : il lit les mêmes lignes que le moteur
// (backend/src/harness/brakes.ts) et passe par les fonctions de la base, qui
// vérifient le rôle. Sur une base où 0337 n'est pas passée, les lectures
// échouent : `available` est faux et aucune commande ne s'affiche.
import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { useCurrentContext } from "@/hooks/useCurrentContext";
import { usePostgresChanges } from "@/features/governance/aiops/realtime";

export type BrakeScope = "agent" | "team" | "project";

export interface AgentPause {
  id: string;
  scope: BrakeScope;
  project_id: string;
  agent_id: string | null;
  team_id: string | null;
  reason: string | null;
  paused_by: string | null;
  paused_by_name: string | null;
  paused_at: string;
}

const PAUSE_COLUMNS = "id, scope, project_id, agent_id, team_id, reason, paused_by, paused_by_name, paused_at";

/** La pause la plus large qui retient un agent : le projet, son équipe, puis lui. */
export function pauseFor(pauses: AgentPause[], target: { agentId?: string | null; teamId?: string | null }): AgentPause | null {
  return pauses.find((p) => p.scope === "project")
    ?? (target.teamId ? pauses.find((p) => p.scope === "team" && p.team_id === target.teamId) : undefined)
    ?? (target.agentId ? pauses.find((p) => p.scope === "agent" && p.agent_id === target.agentId) : undefined)
    ?? null;
}

/** Les pauses en vigueur dans le projet, en direct. */
export function usePauses() {
  const { projectId } = useCurrentContext();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["agent_pauses", projectId],
    enabled: !!projectId,
    retry: false,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("agent_pauses").select(PAUSE_COLUMNS)
        .eq("project_id", projectId!).is("resumed_at", null).order("paused_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as AgentPause[];
    },
  });
  usePostgresChanges({
    table: "agent_pauses", filter: `project_id=eq.${projectId}`, enabled: !!projectId && !q.isError,
    onEvent: () => qc.invalidateQueries({ queryKey: ["agent_pauses", projectId] }),
  });
  return { pauses: q.data ?? [], available: q.isSuccess, loading: q.isLoading };
}

/** Ce que la personne a le droit de faire ici. La base le revérifie. */
export function useBrakeRights() {
  const { role } = useCurrentContext();
  const { user } = useAuth();
  const admin = role === "owner" || role === "admin";
  const canPause = !!role && role !== "viewer";
  return {
    admin, canPause,
    /** « Tout arrêter » se lève par un administrateur ou par son auteur. */
    canResume: (p: AgentPause) => canPause && (p.scope !== "project" || admin || (!!user && p.paused_by === user.id)),
  };
}

export function useBrakeActions() {
  const { projectId } = useCurrentContext();
  const qc = useQueryClient();
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["agent_pauses", projectId] }),
    qc.invalidateQueries({ queryKey: ["run_holds", projectId] }),
    qc.invalidateQueries({ queryKey: ["gov_journal", projectId] }),
    qc.invalidateQueries({ queryKey: ["project_budget", projectId] }),
  ]);
  return {
    async pause(scope: BrakeScope, target: string, reason?: string) {
      const { error } = await supabase.rpc("agents_pause", { p_scope: scope, p_target: target, p_reason: reason?.trim() || null });
      if (error) throw new Error(error.message);
      await refresh();
    },
    async resume(p: AgentPause) {
      const { error } = await supabase.rpc("agents_resume", { p_scope: p.scope, p_target: p.agent_id ?? p.team_id ?? p.project_id });
      if (error) throw new Error(error.message);
      await refresh();
    },
    /** `null` retire le plafond. */
    async setBudget(monthlyUsd: number | null, alertPct: number) {
      const { error } = await supabase.rpc("project_budget_set", { p_project: projectId, p_monthly_usd: monthlyUsd, p_alert_pct: alertPct });
      if (error) throw new Error(error.message);
      await refresh();
    },
  };
}

// ── Le budget du mois ───────────────────────────────────────────────────────

export interface ProjectBudgetState {
  /** Pas de ligne : pas de plafond. */
  budget: { monthlyUsd: number; alertPct: number } | null;
  /** La dépense depuis le début du mois (UTC), telle que le moteur la compte. */
  spend: { models: number; infra: number; total: number; from: string };
}

export type BudgetLevel = "none" | "ok" | "alert" | "reached";

/** Où en est le budget. Le plafond atteint est celui que le moteur applique. */
export function budgetLevel(s: ProjectBudgetState | undefined | null): BudgetLevel {
  if (!s?.budget) return "none";
  const { monthlyUsd, alertPct } = s.budget;
  if (s.spend.total >= monthlyUsd) return "reached";
  return s.spend.total >= (monthlyUsd * alertPct) / 100 ? "alert" : "ok";
}

export function useProjectBudget() {
  const { projectId } = useCurrentContext();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["project_budget", projectId],
    enabled: !!projectId,
    retry: false,
    refetchInterval: 30_000,
    queryFn: async (): Promise<ProjectBudgetState> => {
      const [b, s] = await Promise.all([
        supabase.from("project_ai_budgets").select("monthly_usd, alert_pct").eq("project_id", projectId!).maybeSingle(),
        supabase.rpc("project_ai_spend", { p_project: projectId }),
      ]);
      if (b.error) throw new Error(b.error.message);
      if (s.error) throw new Error(s.error.message);
      const row = ((Array.isArray(s.data) ? s.data[0] : s.data) ?? {}) as Record<string, unknown>;
      const budget = b.data as { monthly_usd: number | string; alert_pct: number } | null;
      return {
        budget: budget ? { monthlyUsd: Number(budget.monthly_usd), alertPct: Number(budget.alert_pct) } : null,
        spend: {
          models: Number(row.models_usd ?? 0), infra: Number(row.infra_usd ?? 0), total: Number(row.total_usd ?? 0),
          from: String(row.month_start ?? ""),
        },
      };
    },
  });
  usePostgresChanges({
    table: "project_ai_budgets", filter: `project_id=eq.${projectId}`, enabled: !!projectId && !q.isError,
    onEvent: () => qc.invalidateQueries({ queryKey: ["project_budget", projectId] }),
  });
  return { state: q.data, level: budgetLevel(q.data), available: q.isSuccess, loading: q.isLoading, error: q.error as Error | null };
}

// ── Les travaux en attente ──────────────────────────────────────────────────

export interface HeldRun {
  run_id: string;
  agent_id: string;
  kind: "pause" | "budget" | "plan";
  reason: string;
  held_at: string;
  agent: string;
  team_id: string | null;
  title: string | null;
  cost: number;
}

/** Les exécutions arrêtées par un frein, qui reprendront d'elles-mêmes. */
export function useHeldRuns() {
  const { projectId } = useCurrentContext();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["run_holds", projectId],
    enabled: !!projectId,
    retry: false,
    refetchInterval: 15_000,
    queryFn: async (): Promise<HeldRun[]> => {
      const { data, error } = await supabase.from("internal_agent_run_holds")
        .select("run_id, agent_id, kind, reason, held_at").eq("project_id", projectId!)
        .order("held_at", { ascending: true }).limit(200);
      if (error) throw new Error(error.message);
      const holds = (data ?? []) as Array<Pick<HeldRun, "run_id" | "agent_id" | "kind" | "reason" | "held_at">>;
      if (!holds.length) return [];
      const [agents, runs] = await Promise.all([
        supabase.from("internal_agents").select("id, name, service_dashboard_id").in("id", [...new Set(holds.map((h) => h.agent_id))]),
        supabase.from("internal_agent_runs").select("id, status, mission_id, conversation_id, cost_usd").in("id", holds.map((h) => h.run_id)),
      ]);
      const agentOf = new Map(((agents.data ?? []) as Array<{ id: string; name: string; service_dashboard_id: string | null }>).map((a) => [a.id, a]));
      const runOf = new Map(((runs.data ?? []) as Array<{ id: string; status: string; mission_id: string | null; conversation_id: string | null; cost_usd: number | null }>).map((r) => [r.id, r]));
      const list = [...runOf.values()];
      const mids = [...new Set(list.map((r) => r.mission_id).filter(Boolean))] as string[];
      const cids = [...new Set(list.map((r) => r.conversation_id).filter(Boolean))] as string[];
      const none = Promise.resolve({ data: [] as unknown[] });
      const [ms, cs] = await Promise.all([
        mids.length ? supabase.from("internal_agent_missions").select("id, title").in("id", mids) : none,
        cids.length ? supabase.from("internal_agent_conversations").select("id, title").in("id", cids) : none,
      ]);
      const titleOf = new Map(([...(ms.data ?? []), ...(cs.data ?? [])] as Array<{ id: string; title: string | null }>).map((t) => [t.id, t.title]));
      return holds.flatMap((h) => {
        const run = runOf.get(h.run_id);
        // Annulé pendant l'attente : la ligne disparaît au prochain passage du moteur.
        if (!run || run.status !== "paused") return [];
        const a = agentOf.get(h.agent_id);
        return [{
          ...h, agent: a?.name ?? "Agent", team_id: a?.service_dashboard_id ?? null, cost: Number(run.cost_usd ?? 0),
          title: titleOf.get(run.mission_id ?? "") ?? titleOf.get(run.conversation_id ?? "") ?? null,
        }];
      });
    },
  });
  usePostgresChanges({
    table: "internal_agent_run_holds", filter: `project_id=eq.${projectId}`, enabled: !!projectId && !q.isError,
    onEvent: () => qc.invalidateQueries({ queryKey: ["run_holds", projectId] }),
  });
  return { held: q.data ?? [], loading: q.isLoading };
}

// ── Les noms (agents et équipes du projet) ──────────────────────────────────

export function useBrakeNames() {
  const { projectId } = useCurrentContext();
  const { data } = useQuery({
    queryKey: ["brake_names", projectId],
    enabled: !!projectId,
    staleTime: 60_000,
    queryFn: async () => {
      const [a, t] = await Promise.all([
        supabase.from("internal_agents").select("id, name, service_dashboard_id").eq("project_id", projectId!).eq("is_archived", false).limit(1000),
        supabase.from("service_dashboards").select("id, name").eq("project_id", projectId!).limit(200),
      ]);
      return {
        agents: (a.data ?? []) as Array<{ id: string; name: string; service_dashboard_id: string | null }>,
        teams: (t.data ?? []) as Array<{ id: string; name: string }>,
      };
    },
  });
  return useMemo(() => {
    const agents = new Map((data?.agents ?? []).map((a) => [a.id, a]));
    const teams = new Map((data?.teams ?? []).map((t) => [t.id, t.name]));
    return {
      agents, teams, agentCount: agents.size,
      countIn: (teamId: string) => [...agents.values()].filter((a) => a.service_dashboard_id === teamId).length,
      nameOf: (p: AgentPause) => p.scope === "project" ? "Tout le projet"
        : p.scope === "team" ? teams.get(p.team_id ?? "") ?? "Une équipe"
          : agents.get(p.agent_id ?? "")?.name ?? "Un agent",
    };
  }, [data]);
}

// ── Le journal ──────────────────────────────────────────────────────────────

export interface JournalRow {
  id: string;
  actor_name: string | null;
  action: string;
  entity_type: string | null;
  entity_label: string | null;
  detail: Record<string, unknown>;
  /** system : noté par la base sur ce qui s'est passé ; declared : annoncé par une page. */
  origin: "system" | "declared";
  created_at: string;
}

export function useJournal(limit: number, brakesOnly: boolean) {
  const { projectId } = useCurrentContext();
  const q = useQuery({
    queryKey: ["gov_journal", projectId, limit, brakesOnly],
    enabled: !!projectId,
    retry: false,
    refetchInterval: 30_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      let query = supabase.from("gov_audit_events")
        .select("id, actor_name, action, entity_type, entity_label, detail, origin, created_at")
        .eq("project_id", projectId!).order("created_at", { ascending: false }).limit(limit + 1);
      if (brakesOnly) query = query.in("action", BRAKE_ACTIONS);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as JournalRow[];
      return { rows: rows.slice(0, limit), more: rows.length > limit };
    },
  });
  return { rows: q.data?.rows ?? [], more: !!q.data?.more, loading: q.isLoading, error: q.error as Error | null };
}

const BRAKE_ACTIONS = [
  "agent.paused", "agent.resumed", "team.paused", "team.resumed", "project.paused", "project.resumed",
  "budget.set", "budget.removed", "budget.alert", "budget.reached", "agent.limits_changed",
];

const dollars = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $` : "?";
};

const LIMIT_LABEL: Record<string, string> = {
  max_run_cost_usd: "plafond par exécution", max_steps: "nombre d'étapes", autonomy_level: "autonomie",
  mission_enabled: "missions", is_archived: "archivage",
};
const show = (key: string, v: unknown) => v === null || v === undefined ? "aucun"
  : key === "max_run_cost_usd" ? dollars(v)
    : typeof v === "boolean" ? (v ? "oui" : "non") : String(v);

const ENTITY_LABEL: Record<string, string> = { guardrail: "Garde-fou", role: "Rôle", policy: "Politique", ai_system: "Système d'IA" };
const VERB: Record<string, string> = { created: "créé", updated: "modifié", deleted: "supprimé" };

/** Une ligne du journal, en français. */
export function journalText(r: Pick<JournalRow, "action" | "entity_type" | "entity_label" | "detail">): { title: string; detail?: string } {
  const name = r.entity_label ?? "";
  const d = r.detail ?? {};
  const reason = typeof d.reason === "string" && d.reason ? `« ${d.reason} »` : undefined;
  switch (r.action) {
    case "agent.paused": return { title: `Pause de ${name}`, detail: reason };
    case "agent.resumed": return { title: `Reprise de ${name}` };
    case "team.paused": return { title: `Pause de l'équipe ${name}`, detail: reason };
    case "team.resumed": return { title: `Reprise de l'équipe ${name}` };
    case "project.paused": return { title: "Tous les agents arrêtés", detail: reason };
    case "project.resumed": return { title: "Tous les agents ont repris" };
    case "budget.set": return {
      title: `Budget du mois : ${dollars(d.after)}`,
      detail: [d.before !== undefined ? `avant : ${dollars(d.before)}` : "", `alerte à ${String(d.alert_pct ?? 80)} %`].filter(Boolean).join(", "),
    };
    case "budget.removed": return { title: "Plafond du mois retiré", detail: `il était de ${dollars(d.before)}` };
    case "budget.alert": return { title: `Budget du mois : seuil de ${String(d.alert_pct ?? 80)} % atteint`, detail: `${dollars(d.spent)} sur ${dollars(d.monthly_usd)}` };
    case "budget.reached": return { title: "Budget du mois atteint, les agents attendent", detail: `${dollars(d.spent)} sur ${dollars(d.monthly_usd)}` };
    case "agent.limits_changed": return {
      title: `Limites de ${name} modifiées`,
      detail: Object.entries(d).map(([k, v]) => {
        const c = (v ?? {}) as { before?: unknown; after?: unknown };
        return `${LIMIT_LABEL[k] ?? k} : ${show(k, c.before)} puis ${show(k, c.after)}`;
      }).join(" ; "),
    };
  }
  const [entity, verb] = r.action.split(".");
  if (ENTITY_LABEL[entity] && VERB[verb]) return { title: `${ENTITY_LABEL[entity]} ${VERB[verb]}`, detail: name || undefined };
  return { title: r.action.replace(/[._]+/g, " ").replace(/^./, (c) => c.toUpperCase()), detail: name || undefined };
}
