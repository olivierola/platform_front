// Les agents qui tournent chez Claude, Microsoft Foundry ou Google, et ceux
// lancés ailleurs (0341). Tout passe par la fonction agent-platforms : les clés
// ne reviennent jamais à l'écran.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { callEdge } from "@/lib/edge";

export type Provider = "claude" | "foundry" | "google";

export const PLATFORM_NAMES: Record<Provider, string> = { claude: "Claude", foundry: "Microsoft Foundry", google: "Google" };

/** Ce que chaque plateforme permet, dit simplement (rapport « tour de contrôle », lot 4). */
export const PLATFORM_LIMITS: Record<Provider, { versions: string; stop: string; cap: string; ask: string; note?: string }> = {
  claude: { versions: "Oui, figées", stop: "Oui", cap: "Oui, en dollars", ask: "Pour chaque outil relié", note: "En bêta." },
  foundry: { versions: "Oui, avec retour arrière", stop: "Coupure réversible", cap: "Tenu par Cyber seulement", ask: "Pour les outils reliés" },
  google: { versions: "Non : Cyber renvoie ses réglages à chaque travail", stop: "Oui", cap: "En jetons, estimé", ask: "Non", note: "En aperçu." },
};

export interface PlatformAccount {
  id: string;
  provider: Provider;
  name: string;
  config: { endpoint?: string; tenant_id?: string; client_id?: string };
  status: "ok" | "error";
  status_detail: string | null;
  checked_at: string | null;
  agents: number;
}

export interface Known { system: string; model: string | null; tools: string; names: string[] }

export interface AgentPlace {
  agent_id: string;
  provider: Provider | "external";
  platform_id: string | null;
  origin: "created" | "connected";
  managed: boolean;
  remote_id: string | null;
  remote_version: string | null;
  model: string | null;
  options: { sandbox: boolean; own_tools: string[] };
  changed: { version: string | null; fields: string[]; known: Known | null } | null;
  changed_at: string | null;
  remote_off: boolean;
  status_detail: string | null;
  checked_at: string | null;
}

export interface RemoteAgent {
  id: string; name: string; model: string | null; version: string | null; enabled: boolean;
  read_only: string | null; tools: string[]; linked_agent_id: string | null;
}

export async function platformsCall<T = Record<string, unknown>>(action: string, body: Record<string, unknown>): Promise<T> {
  const out = await callEdge<{ ok: boolean; error?: string } & T>("agent-platforms", { action, ...body });
  if (!out?.ok) throw new Error(out?.error ?? "La plateforme n'a pas répondu.");
  return out;
}

/** Les comptes reliés du projet et l'endroit où tourne chaque agent. */
export function usePlatforms(workspaceId: string | null | undefined, projectId: string | null | undefined) {
  const query = useQuery({
    queryKey: ["agent_platforms", projectId],
    enabled: !!workspaceId && !!projectId,
    retry: false,
    queryFn: () => platformsCall<{ platforms: PlatformAccount[]; places: AgentPlace[]; tools_url: string }>("list", { workspace_id: workspaceId, project_id: projectId }),
  });
  return {
    platforms: query.data?.platforms ?? [],
    places: query.data?.places ?? [],
    toolsUrl: query.data?.tools_url ?? "",
    isLoading: query.isLoading,
    error: query.error as Error | null,
  };
}

export function useRefreshPlatforms() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["agent_platforms"] });
}

/** « Chez Claude · version 3 », « Lancé ailleurs », ou null : il tourne dans Cyber. */
export function placeLine(p: AgentPlace | null | undefined): string | null {
  if (!p) return null;
  if (p.provider === "external") return "Lancé ailleurs";
  return `Chez ${PLATFORM_NAMES[p.provider]}${p.remote_version ? ` · version ${p.remote_version}` : ""}`;
}

/** L'endroit où tourne cet agent ; null s'il tourne dans Cyber, undefined en chargement. */
export function useAgentPlace(agent: { id: string; workspace_id: string; project_id: string } | null | undefined) {
  const { places, isLoading, error } = usePlatforms(agent?.workspace_id, agent?.project_id);
  if (!agent || isLoading) return undefined;
  if (error) return null;
  return places.find((p) => p.agent_id === agent.id) ?? null;
}

/** Ce qui remplace le choix du modèle quand l'agent tourne ailleurs. */
export function placeModelLine(p: AgentPlace): string {
  if (p.provider === "external") return "Choisi par votre programme.";
  return `${p.model ?? "Celui de l'agent"}, chez ${PLATFORM_NAMES[p.provider]}.`;
}

export const CHANGED_FIELDS: Record<string, string> = { consignes: "ses consignes", "modèle": "son modèle", outils: "ses outils", "supprimé": "il a été supprimé" };
