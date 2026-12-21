import { useState } from "react";
import { HeaderSwarm, HEADER_SWARM } from "@/components/PageHeader";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import {
  EyeIcon, LightbulbIcon, HandshakeIcon, RocketLaunchIcon, CaretRightIcon,
  CheckCircleIcon, WarningIcon, ProhibitIcon, SealCheckIcon,
  CircleNotchIcon as Loader2,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import { useToast } from "@/components/ToastProvider";
import { useConfirm } from "@/components/ConfirmProvider";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { type InternalAgent } from "@/features/internal-agents/shared";
import { formatRelative } from "@/features/tracker/pickers";
import { SoloActions } from "@/features/agent-solo/SoloActions";
import { actionName } from "@/features/agent-solo/api";

/**
 * « Autonomie » : ce que l'agent peut faire sans demander.
 *
 * D'abord le niveau (une décision), puis les actions une à une : ce qu'il fait
 * seul, ce qu'il peut gagner, ce qu'il a fait. Le barème de l'équipe, l'analyse
 * du risque et le journal des décisions restent à un clic, dans les détails.
 */

export type AutonomyLevel = "observer" | "propose" | "assisted" | "autonomous";

export const AUTONOMY_META: Record<AutonomyLevel, { label: string; short: string; icon: PhosphorIcon; desc: string }> = {
  observer: {
    label: "Observateur", short: "Observe", icon: EyeIcon,
    desc: "Lit, analyse et rédige. N'écrit jamais dans vos outils.",
  },
  propose: {
    label: "Proposer", short: "Propose", icon: LightbulbIcon,
    desc: "Prépare chaque action et vous la soumet.",
  },
  assisted: {
    label: "Assisté", short: "Assisté", icon: HandshakeIcon,
    desc: "Demande avant d'écrire. Vous pouvez lui confier des actions une à une, une fois qu'il les réussit.",
  },
  autonomous: {
    label: "Autonome", short: "Autonome", icon: RocketLaunchIcon,
    desc: "Agit seul. Payer, supprimer ou donner un accès reste votre décision.",
  },
};

const LEVEL_ORDER: AutonomyLevel[] = ["observer", "propose", "assisted", "autonomous"];

const RISK_LABEL = ["Lecture", "Écriture interne", "Visible par un tiers", "Irréversible"];
const RISK_HINT = [
  "lister, chercher, lire",
  "brouillon, statut, note interne",
  "e-mail à un client, publication",
  "paiement, suppression, accès",
];

interface EnvPolicy { approve_at: number | null; block_at: number | null }
interface TeamPolicy { interactive: EnvPolicy; autonomous: EnvPolicy; autopilot_ceiling: number }
// Miroir de DEFAULT_TEAM_POLICY (backend/src/edge/_shared/policyguard.ts).
const DEFAULT_POLICY: TeamPolicy = {
  interactive: { approve_at: 2, block_at: null },
  autonomous: { approve_at: 2, block_at: null },
  autopilot_ceiling: 3,
};

function normEnv(raw: unknown, d: EnvPolicy): EnvPolicy {
  const r = (raw ?? {}) as Partial<EnvPolicy>;
  const lvl = (v: unknown, fb: number | null) => (v === null ? null : [0, 1, 2, 3].includes(Number(v)) ? Number(v) : fb);
  return { approve_at: lvl(r.approve_at, d.approve_at), block_at: lvl(r.block_at, d.block_at) };
}
function normPolicy(raw: unknown): TeamPolicy {
  const r = (raw ?? {}) as Partial<TeamPolicy>;
  const c = Number(r.autopilot_ceiling);
  return {
    interactive: normEnv(r.interactive, DEFAULT_POLICY.interactive),
    autonomous: normEnv(r.autonomous, DEFAULT_POLICY.autonomous),
    autopilot_ceiling: [0, 1, 2, 3, 4].includes(c) ? c : DEFAULT_POLICY.autopilot_ceiling,
  };
}

type Outcome = "alone" | "ask" | "trust" | "block";

/** What happens to an action of `risk` for this level — the same order of
 *  rules as policyGate, read for a person instead of executed. */
function outcomeFor(level: AutonomyLevel, risk: number, env: EnvPolicy, ceiling: number, jevOn: boolean): Outcome {
  if (risk === 0) return "alone";
  if (level === "observer") return "block";
  if (env.block_at != null && risk >= env.block_at) return "block";
  if (level === "propose") return "ask";
  const autonomous = level === "autonomous" && jevOn;
  if (autonomous) return risk < ceiling ? "alone" : "ask";
  // Assisté : une écriture se demande, sauf si l'action lui a été confiée (0340).
  return risk < Math.min(3, ceiling) ? "trust" : "ask";
}

const OUTCOME_META: Record<Outcome, { label: string; icon: PhosphorIcon; tone: string }> = {
  alone: { label: "Seul", icon: CheckCircleIcon, tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  trust: { label: "Demande, sauf action confiée", icon: SealCheckIcon, tone: "bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  ask: { label: "Demande", icon: WarningIcon, tone: "bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  block: { label: "Refusé", icon: ProhibitIcon, tone: "bg-red-500/10 text-red-700 dark:text-red-400" },
};

export function AgentAutonomyTab({ agent }: { agent: InternalAgent & { autonomy_level?: string | null } }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { workspaceSlug, projectSlug } = useParams();
  const adminBase = `/app/${workspaceSlug}/${projectSlug}/admin`;
  const level = (LEVEL_ORDER.includes(agent.autonomy_level as AutonomyLevel) ? agent.autonomy_level : "assisted") as AutonomyLevel;
  const dashboardId = (agent as { service_dashboard_id?: string | null }).service_dashboard_id ?? null;

  // L'analyse du risque (Jev) : « Autonome » ne s'applique que lorsqu'elle est active.
  const { data: jevMode } = useQuery({
    queryKey: ["typesafe_policy_guard_mode", agent.workspace_id],
    queryFn: async () => {
      const { data } = await supabase.from("typesafe_settings").select("features").eq("workspace_id", agent.workspace_id).maybeSingle();
      const f = ((data as { features?: Record<string, { mode?: string }> } | null)?.features ?? {}).policy_guard;
      return (f?.mode ?? "off") as "off" | "shadow" | "on";
    },
  });
  const jevOn = jevMode === "on";
  const [details, setDetails] = useState(false);

  // Jev stays actionable from here: off, shadow or on, written exactly like the
  // « Jugement rapide » screen (one jsonb per workspace, owners/admins only).
  // Taking effect needs no deploy — the edge caches the setting 60 s at most.
  async function setJevMode(mode: "off" | "shadow" | "on") {
    if (mode === jevMode) return;
    const { data } = await supabase.from("typesafe_settings").select("features").eq("workspace_id", agent.workspace_id).maybeSingle();
    const features = ((data as { features?: Record<string, { mode?: string; threshold?: number }> } | null)?.features ?? {});
    const prev = features.policy_guard ?? {};
    const { error } = await supabase.from("typesafe_settings").upsert({
      workspace_id: agent.workspace_id,
      features: { ...features, policy_guard: { threshold: 0.5, ...prev, mode } },
      updated_at: new Date().toISOString(),
    }, { onConflict: "workspace_id" });
    if (error) {
      toast.error("Réglage non enregistré", "Seuls les propriétaires et administrateurs de l'espace peuvent le changer.");
      return;
    }
    qc.invalidateQueries({ queryKey: ["typesafe_policy_guard_mode", agent.workspace_id] });
    qc.invalidateQueries({ queryKey: ["typesafe_settings", agent.workspace_id] });
    toast.success(
      mode === "on" ? "Analyse du risque active" : mode === "shadow" ? "Analyse du risque en essai" : "Analyse du risque éteinte",
      "Pour tout l'espace, d'ici une minute.",
    );
  }

  const { data: policy } = useQuery({
    queryKey: ["policyguard_policy", agent.project_id, dashboardId],
    queryFn: async () => {
      const { data } = await supabase.from("policyguard_policies").select("service_dashboard_id, policy").eq("project_id", agent.project_id);
      const rows = (data ?? []) as Array<{ service_dashboard_id: string | null; policy: unknown }>;
      const team = dashboardId ? rows.find((r) => r.service_dashboard_id === dashboardId) : null;
      const project = rows.find((r) => r.service_dashboard_id === null);
      return { policy: normPolicy((team ?? project)?.policy), source: team ? "équipe" : project ? "projet" : "défaut" };
    },
  });
  const grid = policy?.policy ?? DEFAULT_POLICY;

  const { data: decisions } = useQuery({
    queryKey: ["policy_decisions_agent", agent.id],
    enabled: details,
    queryFn: async () => {
      const { data } = await supabase.from("policy_decisions")
        .select("id, tool, action, risk_level, applied_decision, decision, reason, mode, environment, created_at")
        .eq("agent_id", agent.id).order("created_at", { ascending: false }).limit(15);
      return (data ?? []) as Array<{ id: number; tool: string; action: string; risk_level: number; applied_decision: string;
        decision: string; reason: string | null; mode: string; environment: string; created_at: string }>;
    },
  });

  async function setLevel(next: AutonomyLevel) {
    if (next === level) return;
    if (next === "autonomous" && !(await confirm({
      title: `Rendre ${agent.name} autonome ?`,
      description: jevOn
        ? "Il agira sans demander. Payer, supprimer ou donner un accès demandera toujours votre accord."
        : "L'analyse du risque est éteinte dans cet espace : tant qu'elle l'est, il continuera de demander comme en Assisté. Vous la trouverez dans « Plus de détails ».",
      confirmText: "Rendre autonome",
      destructive: false,
    }))) return;
    const { error } = await supabase.from("internal_agents").update({ autonomy_level: next }).eq("id", agent.id);
    if (error) { toast.error("Changement impossible", error.message); return; }
    qc.invalidateQueries({ queryKey: ["sd_agent_full", agent.id] });
    qc.invalidateQueries({ queryKey: ["sd_agents"] });
    qc.invalidateQueries({ queryKey: ["sd_inbox"] });
    qc.invalidateQueries({ queryKey: ["agent_rights", agent.id] });
    toast.success(`${agent.name} : ${AUTONOMY_META[next].label}`);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <header className={HEADER_SWARM}>
        <HeaderSwarm />
        <h2 className="text-xl font-semibold tracking-tight">Ce que {agent.name} peut faire seul</h2>
      </header>

      {/* Le niveau. */}
      <section>
                <div className="grid gap-2.5 sm:grid-cols-2">
          {LEVEL_ORDER.map((l) => {
            const m = AUTONOMY_META[l];
            const on = l === level;
            return (
              <button
                key={l} type="button" onClick={() => void setLevel(l)}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors",
                  on ? "border-primary/50 bg-primary/5 ring-2 ring-primary/15" : "border-border/70 hover:border-border hover:bg-muted/40",
                )}
              >
                <span className={cn("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg", on ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                  <m.icon weight={on ? "fill" : "regular"} className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    {m.label}
                    {l === "assisted" && <span className="text-[11px] font-normal text-muted-foreground">par défaut</span>}
                    {l === "autonomous" && !jevOn && <span className="text-[11px] font-normal text-amber-600">inactif, voir les détails</span>}
                  </span>
                  <span className="mt-0.5 block text-12 leading-snug text-muted-foreground">{m.desc}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <SoloActions agent={agent} autonomy={level === "autonomous" && !jevOn ? "assisted" : level} />

      <section>
        <button type="button" aria-expanded={details} onClick={() => setDetails((d) => !d)}
          className="flex items-center gap-1.5 text-13 text-muted-foreground hover:text-foreground">
          <CaretRightIcon className={cn("h-3.5 w-3.5 transition-transform", details && "rotate-90")} /> Plus de détails
        </button>
        {details && (
          <div className="mt-5 space-y-8">
          {/* Ce que le niveau donne, avec le barème réel de l'équipe. */}
          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h4 className="text-13 font-medium">Selon le risque de l'action</h4>
              <button type="button" onClick={() => navigate(`${adminBase}/gov-policyguard`)} className="text-12 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Barème : {policy?.source ?? "défaut"}</button>
            </div>
            <div className="overflow-hidden rounded-xl border border-border/70">
              <table className="w-full text-12">
                <thead className="bg-muted/40 text-left text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-normal">Action</th>
                    <th className="px-3 py-2 font-normal">En conversation</th>
                    <th className="px-3 py-2 font-normal">En mission</th>
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2, 3].map((risk) => (
                    <tr key={risk} className="border-t border-border/60">
                      <td className="px-3 py-2">
                        <div className="font-medium">{RISK_LABEL[risk]}</div>
                        <div className="text-11 text-muted-foreground">{RISK_HINT[risk]}</div>
                      </td>
                      {(["interactive", "autonomous"] as const).map((env) => {
                        const o = OUTCOME_META[outcomeFor(level, risk, grid[env], grid.autopilot_ceiling, jevOn)];
                        return (
                          <td key={env} className="px-3 py-2">
                            <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium", o.tone)}>
                              <o.icon weight="fill" className="h-3 w-3" /> {o.label}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* L'analyse du risque, pour tout l'espace. */}
          <section>
            <h4 className="text-13 font-medium">Analyse du risque</h4>
            <p className="mt-1 text-12 text-muted-foreground">Note chaque action avant qu'elle parte. « Autonome » en a besoin. Réglage commun à tout l'espace.</p>
            <div className="mt-2.5 inline-flex rounded-lg border border-border bg-background p-0.5" role="radiogroup" aria-label="Analyse du risque">
              {([["off", "Éteinte"], ["shadow", "En essai"], ["on", "Active"]] as const).map(([m, label]) => (
                <button
                  key={m} type="button" role="radio" aria-checked={jevMode === m}
                  title={m === "shadow" ? "Note les actions sans rien changer" : undefined}
                  onClick={() => void setJevMode(m)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-12 transition-colors",
                    jevMode === m ? "bg-foreground font-medium text-background" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          {/* Ce qui a été décidé, action par action. */}
          <section>
            <h4 className="mb-3 text-13 font-medium">Passé, demandé ou refusé</h4>
            {decisions === undefined ? (
              <div className="flex justify-center py-6"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>
            ) : decisions.length === 0 ? (
              <p className="rounded-xl border border-border/70 px-4 py-5 text-center text-12 text-muted-foreground">
                Aucune décision pour l'instant.
              </p>
            ) : (
              <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
                {decisions.map((d) => {
                  const o = d.applied_decision === "allow" ? OUTCOME_META.alone : d.applied_decision === "block" ? OUTCOME_META.block : OUTCOME_META.ask;
                  return (
                    <li key={d.id} className="flex items-start gap-3 px-3.5 py-2.5">
                      <span className={cn("mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-11 font-medium", o.tone)}>
                        <o.icon weight="fill" className="h-3 w-3" />
                        {d.applied_decision === "allow" ? "Passée" : d.applied_decision === "block" ? "Refusée" : "Demandée"}
                      </span>
                      <div className="min-w-0 flex-1" title={d.reason ?? undefined}>
                        <div className="truncate text-13">{actionName(d.tool, d.action)}</div>
                        <div className="text-11 text-muted-foreground">
                          {RISK_LABEL[d.risk_level] ?? "?"}, {d.environment === "interactive" ? "en conversation" : "en mission"}
                        </div>
                      </div>
                      <span className="shrink-0 text-11 text-muted-foreground">{formatRelative(d.created_at)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          </div>
        )}
      </section>
    </div>
  );
}
