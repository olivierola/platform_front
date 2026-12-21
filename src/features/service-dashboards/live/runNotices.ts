import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ToastProvider";
import { failureText } from "@/lib/failures";
import { agentChatHref } from "../agentView";
import { useLiteAgents } from "./teams";

/**
 * Prévenir quand un travail lancé se termine (lot 2, 16/12/2026).
 *
 * On confie une tâche à un agent, puis on va ailleurs : sans rien pour le dire,
 * il fallait revenir sur sa page pour savoir s'il avait fini. Ici, tant que
 * l'app est ouverte, les exécutions que la personne a lancées sont relues
 * toutes les 20 s ; celle qui passe de « en cours » à terminé, en échec ou en
 * question donne une notification, avec le livrable s'il y en a un et un
 * bouton qui y mène. Rien quand on regarde déjà la page de cet agent.
 */

interface MyRun {
  id: string; agent_id: string; status: string;
  conversation_id: string | null; error_message: string | null;
}

const ACTIVE = new Set(["queued", "running"]);
const ENDED = new Set(["succeeded", "failed", "awaiting_input", "paused"]);

export function useRunFinishedNotices(dashboardId: string | undefined, base: string) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: agents } = useLiteAgents(dashboardId ?? "");
  const ids = (agents ?? []).map((a) => a.id);
  const seen = useRef(new Map<string, string>());
  const here = useRef(location.pathname);
  here.current = location.pathname;

  const { data: runs } = useQuery({
    queryKey: ["sd_my_runs", dashboardId, user?.id, ids.join(",")],
    enabled: !!dashboardId && !!user && ids.length > 0,
    refetchInterval: 20_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 12 * 3_600_000).toISOString();
      const { data } = await supabase.from("internal_agent_runs")
        .select("id, agent_id, status, conversation_id, error_message")
        .eq("triggered_by", user!.id).is("parent_run_id", null).in("agent_id", ids)
        .gte("created_at", since).order("created_at", { ascending: false }).limit(30);
      return (data ?? []) as MyRun[];
    },
  });

  useEffect(() => {
    if (!runs) return;
    const first = seen.current.size === 0;
    for (const r of runs) {
      const before = seen.current.get(r.id);
      seen.current.set(r.id, r.status);
      // Le premier passage ne fait qu'apprendre l'état : on ne prévient que
      // d'un changement vu pendant que l'app était ouverte.
      if (first || !before || !ACTIVE.has(before) || !ENDED.has(r.status)) continue;
      if (here.current.includes(`/agent/${r.agent_id}`)) continue;
      void notify(r);
    }

    async function notify(r: MyRun) {
      const name = (agents ?? []).find((a) => a.id === r.agent_id)?.name ?? "Un agent";
      const href = agentChatHref(base, r.agent_id, r.conversation_id);
      const go = () => navigate(href);
      if (r.status === "failed") {
        toast.show({
          kind: "error", title: `${name} s'est arrêté`,
          description: failureText(r.error_message) || undefined,
          duration: 10_000, action: { label: "Voir", onClick: go },
        });
        return;
      }
      if (r.status === "paused") {
        const { data: hold } = await supabase.from("internal_agent_run_holds").select("reason").eq("run_id", r.id).maybeSingle();
        toast.show({
          kind: "info", title: `${name} est en attente`,
          description: (hold as { reason?: string } | null)?.reason || undefined,
          duration: 10_000, action: { label: "Voir", onClick: go },
        });
        return;
      }
      if (r.status === "awaiting_input") {
        toast.show({ kind: "info", title: `${name} a une question`, duration: 12_000, action: { label: "Répondre", onClick: go } });
        return;
      }
      const { data } = await supabase.from("internal_agent_deliverables")
        .select("name").eq("run_id", r.id).order("created_at", { ascending: false }).limit(1);
      const deliverable = ((data ?? []) as Array<{ name: string }>)[0]?.name;
      toast.show({
        kind: "success", title: `${name} a terminé`,
        description: deliverable ? `Livrable : ${deliverable}` : undefined,
        duration: 10_000, action: { label: deliverable ? "Voir le livrable" : "Voir", onClick: go },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runs]);
}
