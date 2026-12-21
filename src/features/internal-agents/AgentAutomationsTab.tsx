import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CircleNotchIcon as Loader2,
  WarningIcon as AlertTriangle,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { SectionHead, EmptyLine } from "@/features/service-dashboards/ScheduleSection";
import { ConnectorDialog } from "@/features/integrations/ConnectorDialog";
import { findProvider } from "@/lib/providers";
import { connectorActionProvider } from "./connectorActionProviders";
import { AGENT_AUTOMATIONS, automationsByCategory, nextRunAt, type AgentAutomation } from "./agentAutomations";
import type { InternalAgent } from "./shared";

interface AutomationRow {
  id: string;
  key: string;
  enabled: boolean;
  mission_id: string | null;
  config: { providers?: string[] } | null;
}
interface AgentTool { id: string; kind: string; config: Record<string, any> }

const SCHEDULE_LABEL: Record<string, string> = { daily: "Quotidien", weekly: "Hebdomadaire", monthly: "Mensuel" };

export function AgentAutomationsTab({ agent }: { agent: InternalAgent }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [connectSlug, setConnectSlug] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);

  const { data: automations } = useQuery({
    queryKey: ["internal_agent_automations", agent.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("internal_agent_automations")
        .select("id, key, enabled, mission_id, config")
        .eq("agent_id", agent.id);
      return (data ?? []) as AutomationRow[];
    },
  });
  const { data: connectors } = useQuery({
    queryKey: ["project_connectors_for_tools", agent.project_id],
    queryFn: async () => {
      const { data } = await supabase.from("connectors").select("provider, status").eq("project_id", agent.project_id);
      return (data ?? []) as Array<{ provider: string; status: string }>;
    },
  });
  const { data: tools } = useQuery({
    queryKey: ["internal_agent_tools", agent.id],
    queryFn: async () => {
      const { data } = await supabase.from("internal_agent_tools").select("id, kind, config").eq("agent_id", agent.id);
      return (data ?? []) as AgentTool[];
    },
  });

  const enabledByKey = new Map((automations ?? []).map((a) => [a.key, a]));
  const connectedSet = new Set((connectors ?? []).filter((c) => c.status === "connected").map((c) => c.provider));
  const grantedProviders = new Set(
    (tools ?? []).filter((t) => t.kind === "connector_action").map((t) => String(t.config?.provider ?? "")),
  );

  const missingProviders = (a: AgentAutomation) => a.providers.filter((p) => !connectedSet.has(p));

  async function enable(a: AgentAutomation) {
    if (!user || !agent.workspace_id || !agent.project_id) return;
    setBusy(a.key);
    try {
      // 1. Grant the connector-action tools the automation needs (idempotent).
      for (const slug of a.providers) {
        if (grantedProviders.has(slug)) continue;
        const p = connectorActionProvider(slug);
        await supabase.from("internal_agent_tools").insert({
          agent_id: agent.id,
          kind: "connector_action",
          name: p ? `Use ${p.name}` : `Use ${slug}`,
          description: p?.description ?? null,
          config: { provider: slug },
          requires_approval: false,
        });
      }
      // 2. Spawn the scheduled mission the agent scheduler will run.
      const { data: mission } = await supabase
        .from("internal_agent_missions")
        .insert({
          agent_id: agent.id,
          workspace_id: agent.workspace_id,
          project_id: agent.project_id,
          title: a.missionTitle,
          brief: a.missionBrief,
          expected_deliverables: [],
          priority: "normal",
          tags: ["automation", a.key],
          schedule: a.schedule,
          next_run_at: nextRunAt(a.schedule),
          status: "active",
          board_column: "backlog",
          created_by: user.id,
        })
        .select("id")
        .single();
      // 3. Record the enabled automation.
      await supabase.from("internal_agent_automations").insert({
        agent_id: agent.id,
        workspace_id: agent.workspace_id,
        project_id: agent.project_id,
        key: a.key,
        enabled: true,
        mission_id: mission?.id ?? null,
        config: { providers: a.providers },
        created_by: user.id,
      });
      queryClient.invalidateQueries({ queryKey: ["internal_agent_automations", agent.id] });
      queryClient.invalidateQueries({ queryKey: ["internal_agent_tools", agent.id] });
      queryClient.invalidateQueries({ queryKey: ["internal_agent_missions", agent.id] });
      // 4. If a required tool isn't connected, prompt to connect it now.
      const missing = missingProviders(a);
      if (missing.length) setConnectSlug(missing[0]);
    } finally {
      setBusy(null);
    }
  }

  async function disable(a: AgentAutomation) {
    const row = enabledByKey.get(a.key);
    if (!row) return;
    setBusy(a.key);
    try {
      if (row.mission_id) await supabase.from("internal_agent_missions").delete().eq("id", row.mission_id);
      await supabase.from("internal_agent_automations").delete().eq("id", row.id);
      queryClient.invalidateQueries({ queryKey: ["internal_agent_automations", agent.id] });
      queryClient.invalidateQueries({ queryKey: ["internal_agent_missions", agent.id] });
    } finally {
      setBusy(null);
    }
  }

  const active = AGENT_AUTOMATIONS.filter((a) => enabledByKey.has(a.key));

  function row(a: AgentAutomation, on: boolean) {
    const Icon = a.icon;
    const missing = missingProviders(a);
    return (
      <li key={a.key} className="flex items-center gap-3 px-3 py-2.5">
        <span className={cn(
          "grid h-7 w-7 shrink-0 place-items-center rounded-md",
          on ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
        )}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-13 font-medium" title={a.description}>{a.name}</div>
          <div className="mt-0.5 truncate text-11 text-muted-foreground">
            {SCHEDULE_LABEL[a.schedule]} · {a.providers.map((slug) => connectorActionProvider(slug)?.name ?? slug).join(", ")}
          </div>
          {on && missing.length > 0 && (
            <button
              type="button"
              onClick={() => setConnectSlug(missing[0])}
              title="La routine ne peut pas tourner tant que ce n'est pas connecté"
              className="mt-0.5 inline-flex items-center gap-1 text-11 text-amber-600 hover:underline dark:text-amber-400"
            >
              <AlertTriangle className="h-3 w-3" />
              À connecter : {missing.map((slug) => connectorActionProvider(slug)?.name ?? slug).join(", ")}
            </button>
          )}
        </div>
        <Button
          size="sm"
          variant={on ? "ghost" : "outline"}
          className="h-7 shrink-0 px-2.5 text-12"
          disabled={busy === a.key}
          onClick={() => (on ? disable(a) : enable(a))}
        >
          {busy === a.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : on ? "Désactiver" : "Activer"}
        </Button>
      </li>
    );
  }

  return (
    <section className="mx-auto max-w-3xl">
      <SectionHead
        title="Routines"
        hint="À heure fixe, à partir d'une recette"
        count={active.length}
        onAdd={() => setBrowsing((v) => !v)}
        open={browsing}
      />

      {active.length > 0 ? (
        <ul className="divide-y divide-border/60 rounded-xl border border-border/70 bg-card">
          {active.map((a) => row(a, true))}
        </ul>
      ) : !browsing && <EmptyLine>Aucune routine</EmptyLine>}

      {browsing && (
        <div className="mt-4 space-y-4">
          {automationsByCategory().map(({ category, items }) => {
            const rest = items.filter((a) => !enabledByKey.has(a.key));
            if (!rest.length) return null;
            return (
              <div key={category}>
                <h3 className="mb-1.5 text-11 font-medium uppercase tracking-wide text-muted-foreground">{category}</h3>
                <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
                  {rest.map((a) => row(a, false))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      <ConnectorDialog
        open={!!connectSlug}
        onOpenChange={(o) => { if (!o) setConnectSlug(null); }}
        provider={connectSlug ? findProvider(connectSlug) ?? null : null}
        workspaceId={agent.workspace_id}
        projectId={agent.project_id}
        onConnected={() => {
          setConnectSlug(null);
          queryClient.invalidateQueries({ queryKey: ["project_connectors_for_tools", agent.project_id] });
        }}
      />
    </section>
  );
}
