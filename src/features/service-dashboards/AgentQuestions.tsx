import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BookOpenTextIcon, CheckIcon, ClockCounterClockwiseIcon, ClockIcon, IdentificationCardIcon, PathIcon, PlugsConnectedIcon,
  SlidersHorizontalIcon,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { WhereItRuns } from "@/features/platforms/WhereItRuns";
import { placeModelLine, useAgentPlace } from "@/features/platforms/api";
import type { InternalAgent } from "@/features/internal-agents/shared";
import { MemoryTab, SettingsTab } from "@/features/internal-agents/InternalAgentDetail";
import { InstructionsEditor } from "@/features/internal-agents/InstructionsEditor";
import { AgentAutomationsTab } from "@/features/internal-agents/AgentAutomationsTab";
import { AgentAvatarTab } from "@/features/internal-agents/AgentAvatarTab";
import { AgentPoolsPanel } from "@/features/resource-pools/AgentPoolsPanel";
import { MeetingSettings } from "@/features/meetings/MeetingSettings";
import type { MeetingSettingsValue } from "@/features/meetings/api";
import { WorkQuestion } from "@/features/agent-work/WorkQuestion";
import { VersionHistory } from "@/features/agent-work/VersionHistory";
import { AgentAutonomyTab } from "./AgentAutonomyTab";
import { AgentEventTriggers } from "./AgentEventTriggers";
import { AgentGoals } from "./AgentGoals";

// Régler un agent, en cinq questions (lot 3, 16/12/2026 ; la cinquième le 19/12).
//
// Les réglages d'un agent vivaient à trois endroits : la page de
// configuration (6 onglets, dont « Général » à 6 sections), le panneau de
// droite (7 vues) et Réglages › Agents. Ils se rangent maintenant en
// questions, un « Avancé » et un « Historique », définis ICI une fois : la page de configuration
// et le panneau de droite montrent les mêmes questions, avec le même contenu.
//
//   Qui il est         nom, titre, description, caractère, apparence
//   Ce qu'il sait      instructions et fichiers, mémoire
//   Ce qu'il peut faire  ressources (applis, outils), ce qui demande votre
//                      accord, réunions et voix
//   Comment il travaille  rythme, plan, vérification, moteur (0338)
//   Quand il travaille déclencheurs, objectifs, routines
//   Avancé             modèle, budgets, essaim, collaboration, usage, accès
//   Historique         ses versions, et le retour en arrière
//
// Rien n'a disparu : chaque réglage d'avant a sa place dans l'une d'elles.

export type AgentQuestion = "identity" | "knowledge" | "abilities" | "work" | "schedule" | "advanced" | "history";

export const AGENT_QUESTIONS: { key: AgentQuestion; label: string; hint: string; icon: PhosphorIcon }[] = [
  { key: "identity", label: "Qui il est", hint: "Nom, caractère, apparence", icon: IdentificationCardIcon },
  { key: "knowledge", label: "Ce qu'il sait", hint: "Instructions, fichiers, mémoire", icon: BookOpenTextIcon },
  { key: "abilities", label: "Ce qu'il peut faire", hint: "Applis, outils, ce qui demande votre accord", icon: PlugsConnectedIcon },
  { key: "work", label: "Comment il travaille", hint: "Rapide, rigoureux, prudent, ou à votre façon", icon: PathIcon },
  { key: "schedule", label: "Quand il travaille", hint: "Déclencheurs et routines", icon: ClockIcon },
  { key: "advanced", label: "Avancé", hint: "Modèle, budgets, accès", icon: SlidersHorizontalIcon },
  { key: "history", label: "Historique", hint: "Ce qui a changé, revenir en arrière", icon: ClockCounterClockwiseIcon },
];

/**
 * Les liens écrits du temps des onglets (?t=settings, ?t=connectors,
 * ?t=memory…) et des sections de Général (?s=usage…) mènent à la question
 * qui les a reçus. Rend aussi la section à ouvrir dans « Avancé ».
 */
export function resolveQuestion(t: string | null, s?: string | null): { q: AgentQuestion; section?: string } | null {
  if (!t) return null;
  if (AGENT_QUESTIONS.some((x) => x.key === t)) return { q: t as AgentQuestion };
  switch (t) {
    case "settings":
      if (s === "memory") return { q: "knowledge" };
      if (s && ["advanced", "usage", "access", "danger", "analytics", "members", "mobile", "collaboration", "autonomy"].includes(s)) {
        return { q: "advanced", section: s };
      }
      return { q: "identity" };
    case "avatar": return { q: "identity" };
    case "instructions": case "memory": return { q: "knowledge" };
    case "connectors": case "tools": case "mcp": case "skills": case "autonomy": case "meetings": return { q: "abilities" };
    case "automations": case "missions": return { q: "schedule" };
    case "analytics": return { q: "advanced", section: "usage" };
    default: return null;
  }
}

const SUB = "text-[11px] font-medium uppercase tracking-wide text-muted-foreground";

function Divider() {
  return <div className="mx-auto my-10 max-w-3xl border-t border-border/60" />;
}

/** Le contenu d'une question, le même dans la page et dans le panneau. */
export function AgentQuestionBody({ q, agent, dashboardId, compact }: {
  q: AgentQuestion;
  agent: InternalAgent;
  dashboardId: string;
  /** Dans le panneau de droite : plus serré. */
  compact?: boolean;
}) {
  const gap = compact ? <div className="my-6 border-t border-border/60" /> : <Divider />;
  switch (q) {
    case "identity":
      return (
        <div>
          <IdentityFields agent={agent} dashboardId={dashboardId} />
          {gap}
          <AgentAvatarTab agent={agent} />
        </div>
      );
    case "knowledge":
      return (
        <div>
          <InstructionsEditor agent={agent} />
          {gap}
          <h2 className={cn(SUB, "mb-4")}>Mémoire</h2>
          <MemoryTab agent={agent} />
        </div>
      );
    case "abilities":
      return (
        <div>
          {/* Tout ce que l'agent atteint vient de ses pools (0310). */}
          <AgentPoolsPanel agent={agent} dashboardId={dashboardId} />
          {gap}
          <AgentAutonomyTab agent={agent} />
          {gap}
          <h2 className={cn(SUB, "mb-4")}>Réunions et voix</h2>
          <MeetingSettings agent={agent as InternalAgent & { meeting_enabled?: boolean; meeting_settings?: MeetingSettingsValue | null }} />
        </div>
      );
    case "work":
      return <WorkQuestion agent={agent} dashboardId={dashboardId} compact={compact} />;
    case "history":
      return <VersionHistory agent={agent} dashboardId={dashboardId} />;
    case "schedule":
      return (
        // Les événements d'abord : « quand X arrive » est ce qui fait agir un
        // agent de lui-même ; les routines, plus bas, tournent à l'horloge.
        <div>
          <AgentEventTriggers agent={agent} />
          {gap}
          <AgentGoals agent={agent} />
          {gap}
          <AgentAutomationsTab agent={agent} />
        </div>
      );
    case "advanced":
      return <AdvancedBody agent={agent} />;
  }
}

function AdvancedBody({ agent }: { agent: InternalAgent }) {
  const place = useAgentPlace(agent);
  return (
    <div>
      <WhereItRuns agent={agent}>{(body) => (
        <section className="mx-auto mb-6 max-w-3xl">
          <h2 className={cn(SUB, "mb-3")}>Où il tourne</h2>
          <div className="overflow-hidden rounded-xl border border-border/60 bg-card/60">{body}</div>
        </section>
      )}</WhereItRuns>
      <SettingsTab agent={agent} embedded hideIdentity omit={["memory"]} bare modelNote={place ? placeModelLine(place) : undefined} />
    </div>
  );
}

/** Qui il est : ce qui se lit sur sa fiche. Chaque champ s'enregistre à la sortie. */
function IdentityFields({ agent, dashboardId }: { agent: InternalAgent; dashboardId: string }) {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState<string | null>(null);
  const a = agent as InternalAgent & { soul?: string | null };

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 1600);
    return () => clearTimeout(t);
  }, [saved]);

  async function patch(field: string, values: Record<string, unknown>) {
    const { error } = await supabase.from("internal_agents")
      .update({ ...values, updated_at: new Date().toISOString() }).eq("id", agent.id);
    if (error) return;
    setSaved(field);
    queryClient.invalidateQueries({ queryKey: ["sd_agent_full", agent.id] });
    queryClient.invalidateQueries({ queryKey: ["internal_agent", agent.id] });
    queryClient.invalidateQueries({ queryKey: ["sd_panel_agents", dashboardId] });
    queryClient.invalidateQueries({ queryKey: ["sd_agents", dashboardId] });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <InlineField
        label="Nom" value={agent.name} saved={saved === "name"}
        onCommit={(v) => v.trim() && v.trim() !== agent.name && patch("name", { name: v.trim() })}
      />
      <InlineField
        label="Titre" value={agent.role ?? ""} placeholder="Ce que fait votre agent, en quelques mots"
        saved={saved === "role"}
        onCommit={(v) => v.trim() !== (agent.role ?? "") && patch("role", { role: v.trim() || null })}
      />
      <InlineField
        label="Description" value={agent.description ?? ""} multiline
        placeholder="À quoi il sert, pour qui, et ce qu'on peut lui demander"
        saved={saved === "description"}
        onCommit={(v) => v !== (agent.description ?? "") && patch("description", { description: v })}
      />
      <InlineField
        label="Caractère" value={a.soul ?? ""} multiline
        placeholder="Sa voix, ce à quoi il tient, ce qu'il refuse même quand on insiste"
        saved={saved === "soul"}
        onCommit={(v) => v !== (a.soul ?? "") && patch("soul", { soul: v.trim() || null })}
      />
    </div>
  );
}

/** Un champ qui s'enregistre à la sortie, pas à la frappe : chaque lettre
 *  tapée ne doit pas devenir une écriture en base. ⏎ valide une ligne simple,
 *  Échap annule. */
export function InlineField({ label, value, placeholder, multiline, saved, onCommit }: {
  label: string; value: string; placeholder?: string; multiline?: boolean; saved?: boolean;
  onCommit: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  // Échap annule : le blur qui suit ne doit rien écrire.
  const cancelled = useRef(false);
  const cls = "w-full rounded-xl border border-border/60 bg-card/60 px-3 py-2 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 hover:border-border focus:border-primary/50 focus:bg-card";
  const onBlur = () => {
    if (cancelled.current) { cancelled.current = false; return; }
    onCommit(draft);
  };
  const cancel = (el: HTMLElement) => { cancelled.current = true; setDraft(value); el.blur(); };

  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-1.5 px-1 text-[12px] font-medium text-muted-foreground">
        {label}
        {saved && <CheckIcon className="h-3 w-3 text-emerald-500" />}
      </span>
      {multiline ? (
        <textarea
          value={draft} rows={3} placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={onBlur}
          onKeyDown={(e) => { if (e.key === "Escape") cancel(e.currentTarget); }}
          className={cn(cls, "resize-y leading-relaxed")}
        />
      ) : (
        <input
          value={draft} placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={onBlur}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") cancel(e.currentTarget);
          }}
          className={cls}
        />
      )}
    </label>
  );
}

/** Un lien vers une question, pour les listes (panneau, page d'agent). */
export function QuestionRow({ q, onOpen, trailing }: { q: AgentQuestion; onOpen: (q: AgentQuestion) => void; trailing?: ReactNode }) {
  const meta = AGENT_QUESTIONS.find((x) => x.key === q)!;
  return (
    <button
      type="button" onClick={() => onOpen(q)}
      className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
    >
      <meta.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{meta.label}</span>
        <span className="block truncate text-[12px] text-muted-foreground">{meta.hint}</span>
      </span>
      {trailing}
    </button>
  );
}
