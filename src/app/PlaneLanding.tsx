import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router-dom";
import { CircleNotchIcon as Loader2 } from "@phosphor-icons/react";
import { useCurrentContext } from "@/hooks/useCurrentContext";
import { useAuth } from "@/lib/auth-context";
import { createServiceDashboard, fetchServiceDashboards } from "@/features/service-dashboards/model";

/**
 * L'entrée d'un projet : son tableau de service (Cyberpo).
 *   1. le dernier visité, s'il existe encore ;
 *   2. sinon le premier, dans l'ordre choisi par l'équipe ;
 *   3. sinon aucun n'existe : on en crée un, le seul endroit de ce front.
 */

const LAST_KEY = (projectId: string) => `founderos.last-service-dashboard.${projectId}`;

/** Mémorise le tableau ouvert, pour y revenir à la prochaine arrivée. */
export function rememberServiceDashboard(projectId: string, dashboardId: string) {
  try { window.localStorage.setItem(LAST_KEY(projectId), dashboardId); } catch { /* sans conséquence */ }
}

function lastServiceDashboard(projectId: string): string | null {
  try { return window.localStorage.getItem(LAST_KEY(projectId)); } catch { return null; }
}

function Spinner() {
  return (
    <div className="flex h-[60vh] items-center justify-center">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  );
}

export function PlaneLanding() {
  const { workspaceSlug, projectSlug } = useParams();
  const { workspaceId, projectId } = useCurrentContext();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const creating = useRef(false);

  const { data: dashboards, isLoading } = useQuery({
    queryKey: ["service_dashboards_landing", projectId],
    enabled: !!projectId,
    queryFn: () => fetchServiceDashboards(projectId!),
  });

  const empty = !!dashboards && dashboards.length === 0;
  useEffect(() => {
    if (!empty || !workspaceId || !projectId || creating.current) return;
    creating.current = true;
    createServiceDashboard(workspaceId, projectId, user?.id ?? null, { name: "Cyberpo" })
      .then(() => queryClient.invalidateQueries({ queryKey: ["service_dashboards_landing", projectId] }))
      .finally(() => { creating.current = false; });
  }, [empty, workspaceId, projectId, user?.id, queryClient]);

  if (!projectId || isLoading || !dashboards?.length) return <Spinner />;

  const last = lastServiceDashboard(projectId);
  const target = dashboards.find((d) => d.id === last) ?? dashboards[0];
  return <Navigate to={`/app/${workspaceSlug}/${projectSlug}/service/${target.id}/projects`} replace />;
}
