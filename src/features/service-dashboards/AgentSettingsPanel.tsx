import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeftIcon, CaretRightIcon, CircleNotchIcon as Loader2, PencilSimpleIcon, ArrowSquareOutIcon,
  CpuIcon, CheckIcon, PauseIcon,
} from "@phosphor-icons/react";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/lib/supabase";
import { agentModelValue, useAgentModelChoices } from "@/features/internal-agents/AgentHostedModel";
import { AgentModelRoutes } from "@/features/internal-agents/AgentModelRoutes";
import { AgentIdentity } from "@/components/AgentIdentity";
import type { InternalAgent } from "@/features/internal-agents/shared";
import { useBrakeRights, usePauses } from "@/features/brakes/api";
import { PauseDialog, pauseLine, ResumeButton, type PauseTarget } from "@/features/brakes/controls";
import { AGENT_QUESTIONS, AgentQuestionBody, InlineField, QuestionRow, type AgentQuestion } from "./AgentQuestions";
import { WhereItRuns } from "@/features/platforms/WhereItRuns";
import { placeModelLine, useAgentPlace } from "@/features/platforms/api";

// Les réglages d'un agent, dans le panneau de droite.
//
// On garde l'agent sous les yeux pendant qu'on lui parle : son nom et son
// titre se règlent sur place, le reste s'ouvre en sous-vue dans le même
// panneau, avec un retour. Depuis le lot 3 (16/12/2026), les sous-vues sont
// les quatre questions et « Avancé » de la page de configuration
// (AgentQuestions.tsx) : même rangement, même contenu, aux deux endroits.
// Le modèle reste visible ici, sous le nom et le titre : on veut voir sur
// quoi l'agent tourne sans aller dans « Avancé ».

type View = "home" | AgentQuestion;

export function AgentSettingsPanel({ agentId, dashboardId }: { agentId: string; dashboardId: string }) {
  const [view, setView] = useState<View>("home");
  // Changer d'agent revient à l'accueil : la sous-vue d'un autre agent n'a
  // pas de sens pour celui-ci.
  useEffect(() => { setView("home"); }, [agentId]);

  const { data: agent, isLoading } = useQuery({
    queryKey: ["sd_agent_full", agentId],
    queryFn: async () => {
      const { data } = await supabase.from("internal_agents").select("*").eq("id", agentId).maybeSingle();
      return data as InternalAgent | null;
    },
  });

  if (isLoading || !agent) {
    return <div className="flex h-full items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }

  if (view !== "home") {
    const meta = AGENT_QUESTIONS.find((q) => q.key === view)!;
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border/60 px-2">
          <button
            type="button" onClick={() => setView("home")}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Retour aux réglages"
          >
            <ArrowLeftIcon className="h-4 w-4" />
          </button>
          <span className="truncate text-[13px] font-medium">{meta.label}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
          <AgentQuestionBody q={view} agent={agent} dashboardId={dashboardId} compact />
        </div>
      </div>
    );
  }

  return <AgentSettingsHome agent={agent} dashboardId={dashboardId} onOpen={setView} />;
}

function AgentSettingsHome({ agent, dashboardId, onOpen }: {
  agent: InternalAgent; dashboardId: string; onOpen: (v: View) => void;
}) {
  const navigate = useNavigate();
  const { workspaceSlug, projectSlug } = useParams();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 1600);
    return () => clearTimeout(t);
  }, [saved]);

  /** Une écriture par champ, à la sortie du champ. Les trois clés lisent le
   *  même agent sous des noms différents (fiche, page de config, onglets). */
  async function patch(field: string, values: Record<string, unknown>) {
    const { error } = await supabase.from("internal_agents")
      .update({ ...values, updated_at: new Date().toISOString() }).eq("id", agent.id);
    if (error) return;
    setSaved(field);
    queryClient.invalidateQueries({ queryKey: ["sd_agent_full", agent.id] });
    queryClient.invalidateQueries({ queryKey: ["internal_agent", agent.id] });
    queryClient.invalidateQueries({ queryKey: ["sd_panel_agents", dashboardId] });
  }

  const { options: modelOptions, patchFor } = useAgentModelChoices(agent.project_id);
  const modelValue = agentModelValue(agent);
  const place = useAgentPlace(agent);

  return (
    <div className="h-full overflow-y-auto">
      <div className="px-4 pb-10 pt-6">
        <div className="flex justify-center">
          <button
            type="button" onClick={() => onOpen("identity")} title="Changer l'avatar"
            className="group relative rounded-2xl"
          >
            <AgentIdentity style={agent.avatar_style ?? "orb"} url={agent.avatar_url} seed={agent.name} size={64} rounded="rounded-2xl" />
            <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors group-hover:text-foreground">
              <PencilSimpleIcon className="h-3 w-3" />
            </span>
          </button>
        </div>

        <div className="mt-6 space-y-4">
          <InlineField
            label="Nom" value={agent.name} saved={saved === "name"}
            onCommit={(v) => v.trim() && v.trim() !== agent.name && patch("name", { name: v.trim() })}
          />
          <InlineField
            label="Titre" value={agent.role ?? ""} placeholder="Ce que fait votre agent, en quelques mots"
            saved={saved === "role"}
            onCommit={(v) => v.trim() !== (agent.role ?? "") && patch("role", { role: v.trim() || null })}
          />
        </div>

        <Group label="Cerveau">
          <div className="flex items-center gap-3 px-3 py-2.5">
            <CpuIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="text-[13px] font-medium">Modèle</span>
            {place ? (
              <span className="ml-auto min-w-0 max-w-[60%] truncate px-2 text-[12px] text-muted-foreground">{placeModelLine(place)}</span>
            ) : <div className="ml-auto min-w-0 max-w-[60%]">
              <Select value={modelValue} onValueChange={(v) => patch("model", patchFor(v))}>
                <SelectTrigger className="h-8 border-0 bg-transparent px-2 text-[12px] text-muted-foreground shadow-none hover:bg-muted focus:ring-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {modelOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value} className="text-[12.5px]">{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>}
            {saved === "model" && <CheckIcon className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
          </div>
        </Group>
        {!place && <AgentModelRoutes key={`${agent.id}:${agent.hosted_provider_id ?? ""}`} agent={agent} className="mt-3" />}

        <WhereItRuns agent={agent}>{(body) => <Group label="Où il tourne">{body}</Group>}</WhereItRuns>

        <Group>
          {AGENT_QUESTIONS.map((q) => (
            <QuestionRow key={q.key} q={q.key} onOpen={onOpen}
              trailing={<CaretRightIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />} />
          ))}
        </Group>

        <Group>
          <button
            type="button"
            onClick={() => navigate(`/app/${workspaceSlug}/${projectSlug}/service/${dashboardId}/agent-config/${agent.id}`)}
            className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
          >
            <ArrowSquareOutIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="text-[13px] font-medium">Ouvrir en pleine page</span>
          </button>
          <PauseRow agent={agent} />
        </Group>
      </div>
    </div>
  );
}

/** Mettre cet agent en pause, ou lever sa pause. */
function PauseRow({ agent }: { agent: InternalAgent }) {
  const { pauses, available } = usePauses();
  const { canPause } = useBrakeRights();
  const [target, setTarget] = useState<PauseTarget | null>(null);
  const own = pauses.find((p) => p.scope === "agent" && p.agent_id === agent.id);
  if (!available || (!own && !canPause)) return null;
  if (own) {
    return (
      <div className="flex items-center gap-3 px-3 py-2.5">
        <PauseIcon className="h-4 w-4 shrink-0 text-amber-500" />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium">En pause</div>
          <div className="text-[12px] text-muted-foreground">{pauseLine(own)}</div>
        </div>
        <ResumeButton pause={own} className="h-8 shrink-0" />
      </div>
    );
  }
  return (
    <>
      <button
        type="button" onClick={() => setTarget({ scope: "agent", id: agent.id, name: agent.name })}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
      >
        <PauseIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="text-[13px] font-medium">Mettre en pause</span>
      </button>
      <PauseDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}

function Group({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      {label && <h3 className="mb-1.5 px-1 text-[12px] font-medium text-muted-foreground">{label}</h3>}
      <div className="divide-y divide-border/50 overflow-hidden rounded-xl border border-border/60 bg-card/60">
        {children}
      </div>
    </section>
  );
}
