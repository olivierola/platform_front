// Ce qu'un agent fait sans demander (0340) : ses preuves, ses droits et leurs
// limites, ses dernières actions. Les règles viennent du même fichier que le
// moteur (action-rules.ts) : ce qui s'affiche est ce qui s'applique.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { usePostgresChanges } from "@/features/governance/aiops/realtime";
import type { Bounds } from "@/shared/action-rules";

export * from "@/shared/action-rules";

export interface Right {
  scope: string; tool: string; action: string; level: number;
  /** Réussites vérifiées d'affilée, et combien il en faut (nul : jamais). */
  verified: number; total: number; needed: number | null; ready: boolean;
  right_id: string | null;
  state: "none" | "active" | "suspended" | "revoked" | "changed" | "expired";
  state_reason: string | null; bounds: Partial<Bounds>; expires_at: string | null;
  granted_by_name: string | null; granted_at: string | null;
  used_today: number; last_at: string | null; broken_at: string | null; broken_why: string | null;
}

export interface DoneAction {
  id: string; summary: string; tool: string; action: string; level: number;
  origin: "person" | "alone" | "autopilot";
  status: "scheduled" | "running" | "done" | "failed" | "cancelled" | "undone" | "unknown";
  due_at: string | null; finished_at: string | null; created_at: string; result: string | null;
  check_status: "none" | "pending" | "ok" | "wrong" | "unknown"; check_detail: string | null;
  review: "asked" | "ok" | "wrong" | null; review_note: string | null;
  undo: unknown; undo_asked_at: string | null; undo_error: string | null;
}

/** Le compte rendu à l'équipe ne se confie pas : il part déjà tout seul. */
const HIDDEN = new Set(["send_email:send_email_interne"]);

export function useRights(agentId: string | undefined) {
  const qc = useQueryClient();
  const rights = useQuery({
    queryKey: ["agent_rights", agentId],
    enabled: !!agentId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("agent_rights_overview", { p_agent: agentId });
      if (error) throw new Error(error.message);
      return ((data ?? []) as Right[]).filter((r) => !HIDDEN.has(r.scope));
    },
  });
  const actions = useQuery({
    queryKey: ["agent_actions", agentId],
    enabled: !!agentId,
    queryFn: async () => {
      const { data, error } = await supabase.from("agent_actions")
        .select("id, summary, tool, action, level, origin, status, due_at, finished_at, created_at, result, check_status, check_detail, review, review_note, undo, undo_asked_at, undo_error")
        .eq("agent_id", agentId!).order("created_at", { ascending: false }).limit(20);
      if (error) throw new Error(error.message);
      return (data ?? []) as DoneAction[];
    },
  });
  usePostgresChanges({ table: "agent_actions", filter: `agent_id=eq.${agentId}`, enabled: !!agentId, onEvent: () => refreshSolo(qc) });
  return { rights: rights.data ?? [], actions: actions.data ?? [], loading: rights.isLoading || actions.isLoading, error: rights.error ?? actions.error };
}

export function refreshSolo(qc: QueryClient) {
  for (const key of ["agent_rights", "agent_actions", "sd_inbox", "agents_overview"]) qc.invalidateQueries({ queryKey: [key] });
}

async function call(fn: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as unknown;
}
export const grantRight = (agentId: string, scope: string, bounds: Partial<Bounds>, days: number) =>
  call("agent_right_grant", { p_agent: agentId, p_scope: scope, p_bounds: bounds, p_days: days });
export const revokeRight = (id: string) => call("agent_right_revoke", { p_id: id });
export const reviewAction = (id: string, ok: boolean, note?: string) => call("agent_action_review", { p_id: id, p_ok: ok, p_note: note ?? null });
/** fault : c'était une erreur de l'agent, il redemandera. */
export const undoAction = (id: string, fault: boolean) => call("agent_action_undo", { p_id: id, p_fault: fault });

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
export const dayOf = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

/** Ses limites, en une ligne. */
export function boundsLine(r: Pick<Right, "bounds" | "level" | "expires_at">): string {
  const b = r.bounds;
  const n = b.recipients?.list?.length ?? 0;
  const line = [
    r.level >= 2 ? (b.recipients?.mode === "list" ? `vers ${plural(n, "destinataire choisi", "destinataires choisis")}` : "vers les destinataires déjà acceptés") : "",
    `${b.per_day ?? 20} par jour`,
    (b.from_hour ?? 0) > 0 || (b.to_hour ?? 24) < 24 ? `de ${b.from_hour} h à ${b.to_hour} h` : "",
    b.weekdays_only ? "en semaine" : "",
    b.max_amount != null ? `montant jusqu'à ${b.max_amount.toLocaleString("fr-FR")}` : "",
    b.delay_minutes ? `part après ${b.delay_minutes} min` : "",
    r.expires_at ? `jusqu'au ${dayOf(r.expires_at)}` : "",
  ].filter(Boolean).join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** Où en est une action, en deux mots. */
export function actionState(a: DoneAction): { label: string; tone: "ok" | "wait" | "bad" | "off" } {
  if (a.undo_asked_at && a.status === "done") return a.undo_error ? { label: "Non annulée", tone: "bad" } : { label: "Annulation…", tone: "wait" };
  switch (a.status) {
    case "scheduled": return { label: a.due_at ? `Part à ${hhmm(a.due_at)}` : "Programmé", tone: "wait" };
    case "running": return { label: "En cours", tone: "wait" };
    case "failed": return { label: "Pas faite", tone: "bad" };
    case "cancelled": return { label: "Annulée", tone: "off" };
    case "undone": return { label: "Défaite", tone: "off" };
    case "unknown": return { label: "À vérifier", tone: "bad" };
  }
  if (a.review === "wrong") return { label: "Erreur", tone: "bad" };
  if (a.review === "ok" || a.check_status === "ok") return { label: "Vérifiée", tone: "ok" };
  if (a.check_status === "wrong") return { label: "Erreur", tone: "bad" };
  if (a.check_status === "pending") return { label: "Vérification…", tone: "wait" };
  return { label: "À confirmer", tone: "off" };
}

/** Une personne peut-elle encore dire ce qu'elle en pense ? */
export const canReview = (a: DoneAction) => (a.status === "done" || a.status === "unknown") && (a.review === "asked" || (!a.review && a.check_status !== "ok" && a.check_status !== "pending"));
export const canUndo = (a: DoneAction) => a.status === "scheduled" || (a.status === "done" && !!a.undo && !a.undo_asked_at);
