// Un agent qui tourne hors de Cyber : créé chez Claude, Microsoft Foundry ou
// Google depuis ici, relié tel qu'il y existe déjà, ou lancé par votre propre
// programme. Dans les trois cas, ses outils passent par Cyber.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { CircleNotchIcon as Loader2, CloudIcon, LinkIcon, TerminalWindowIcon, PlusIcon, CopyIcon, CheckIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { SoftCardOption, SoftField, SoftInput, SoftSelect, SoftTextarea, SoftToggle } from "@/components/ui/soft-form";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { ConnectAccountDialog } from "./ConnectAccount";
import { PLATFORM_LIMITS, PLATFORM_NAMES, platformsCall, usePlatforms, useRefreshPlatforms, type Provider, type RemoteAgent } from "./api";

type Way = "create" | "connect" | "external";

export function ElsewhereAgent({ dashboardId, workspaceId, projectId, base }: {
  dashboardId: string; workspaceId: string; projectId: string; base: string;
}) {
  const [way, setWay] = useState<Way>("create");
  return (
    <div className="mx-auto mt-10 max-w-2xl">
      <div className="grid grid-cols-3 gap-2">
        <SoftCardOption active={way === "create"} icon={CloudIcon} title="Le créer sur une plateforme" hint="Claude, Microsoft Foundry ou Google, réglé depuis Cyber." onClick={() => setWay("create")} />
        <SoftCardOption active={way === "connect"} icon={LinkIcon} title="Relier un agent existant" hint="Un agent qui y tourne déjà." onClick={() => setWay("connect")} />
        <SoftCardOption active={way === "external"} icon={TerminalWindowIcon} title="Il tourne chez vous" hint="Votre programme, avec les outils de Cyber." onClick={() => setWay("external")} />
      </div>
      <div className="mt-6">
        {way === "create" && <CreateThere dashboardId={dashboardId} workspaceId={workspaceId} projectId={projectId} base={base} />}
        {way === "connect" && <ConnectExisting dashboardId={dashboardId} workspaceId={workspaceId} projectId={projectId} base={base} />}
        {way === "external" && <RunsAtYours dashboardId={dashboardId} workspaceId={workspaceId} projectId={projectId} base={base} />}
      </div>
      <Limits />
    </div>
  );
}

/** Le compte où il tournera, ou en relier un. */
function AccountPicker({ workspaceId, projectId, value, onChange }: {
  workspaceId: string; projectId: string; value: string; onChange: (id: string) => void;
}) {
  const { platforms, isLoading, error } = usePlatforms(workspaceId, projectId);
  const [connecting, setConnecting] = useState(false);
  useEffect(() => { if (!value && platforms[0]) onChange(platforms[0].id); }, [platforms, value, onChange]);
  if (isLoading) return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
  return (
    <SoftField label="Compte">
      {error ? <p className="text-[12.5px] text-destructive">{error.message}</p> : (
        <div className="flex gap-2">
          {platforms.length > 0 && (
            <SoftSelect
              className="flex-1" value={value} onChange={onChange}
              options={platforms.map((p) => ({ value: p.id, label: `${p.name}${p.name === PLATFORM_NAMES[p.provider] ? "" : ` (${PLATFORM_NAMES[p.provider]})`}`, hint: p.status === "error" ? p.status_detail ?? "La clé ne marche plus." : undefined }))}
            />
          )}
          <Button variant="outline" onClick={() => setConnecting(true)} className={cn(!platforms.length && "w-full")}>
            <PlusIcon className="mr-1.5 h-3.5 w-3.5" /> Relier un compte
          </Button>
        </div>
      )}
      <ConnectAccountDialog open={connecting} onClose={() => setConnecting(false)} workspaceId={workspaceId} projectId={projectId} onConnected={(a) => onChange(a.id)} />
    </SoftField>
  );
}

function useProviderOf(workspaceId: string, projectId: string, platformId: string): Provider | null {
  const { platforms } = usePlatforms(workspaceId, projectId);
  return platforms.find((p) => p.id === platformId)?.provider ?? null;
}

/** Un agent de Cyber, nommé, rangé dans ce service. */
async function newAgent(o: { workspaceId: string; projectId: string; dashboardId: string; userId: string; name: string; instructions: string }) {
  const { data: auth } = await supabase.auth.getUser();
  const { data, error } = await supabase.from("internal_agents").insert({
    workspace_id: o.workspaceId, project_id: o.projectId, service_dashboard_id: o.dashboardId,
    name: o.name.trim(), instructions: o.instructions.trim() || null, description: o.instructions.trim().slice(0, 140) || null,
    created_by: auth.user?.id ?? o.userId, chat_enabled: true, mission_enabled: true,
  }).select("id").single();
  if (error) throw new Error(error.message);
  return (data as { id: string }).id;
}

function CreateThere({ dashboardId, workspaceId, projectId, base }: { dashboardId: string; workspaceId: string; projectId: string; base: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const refresh = useRefreshPlatforms();
  const [platformId, setPlatformId] = useState("");
  const provider = useProviderOf(workspaceId, projectId, platformId);
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [model, setModel] = useState("");
  const [sandbox, setSandbox] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const models = useQuery({
    queryKey: ["agent_platform_models", platformId],
    enabled: !!platformId,
    queryFn: () => platformsCall<{ models: string[]; default: string | null }>("models", { platform_id: platformId }),
  });
  useEffect(() => { setModel(models.data?.default ?? ""); }, [models.data]);

  async function create() {
    if (!user) return;
    setBusy(true); setError(null);
    let agentId: string | null = null;
    try {
      agentId = await newAgent({ workspaceId, projectId, dashboardId, userId: user.id, name, instructions });
      await platformsCall("place", { agent_id: agentId, platform_id: platformId, model, sandbox });
      await refresh();
      qc.invalidateQueries({ queryKey: ["sd_agents", dashboardId] });
      qc.invalidateQueries({ queryKey: ["sd_panel_agents", dashboardId] });
      navigate(`${base}/agent/${agentId}`);
    } catch (e) {
      // Pas créé là-bas : l'agent de Cyber ne reste pas à moitié fait.
      if (agentId) await supabase.from("internal_agents").delete().eq("id", agentId);
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  const list = models.data?.models ?? [];
  return (
    <div className="space-y-4">
      <AccountPicker workspaceId={workspaceId} projectId={projectId} value={platformId} onChange={setPlatformId} />
      <SoftField label="Nom"><SoftInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Relances clients" /></SoftField>
      <SoftField label="Ce qu'il doit faire">
        <SoftTextarea rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Relancer les factures en retard, poliment, une fois par semaine." />
      </SoftField>
      {provider && (
        <SoftField label="Modèle">
          {list.length ? (
            <SoftSelect value={model} onChange={setModel} options={list.map((m) => ({ value: m, label: m }))} />
          ) : (
            <SoftInput value={model} onChange={(e) => setModel(e.target.value)} placeholder={provider === "foundry" ? "Le nom du modèle déployé dans votre projet" : "Celui de la plateforme"} />
          )}
        </SoftField>
      )}
      {provider === "claude" && <SoftToggle label="Lui prêter un ordinateur (fichiers, commandes), sans accès au web" checked={sandbox} onChange={setSandbox} />}
      <p className="text-[12px] text-muted-foreground">Ses consignes et ses outils de Cyber y sont écrits, puis mis à jour à chaque changement. Il se lance, se plafonne et s'arrête d'ici.</p>
      {error && <p className="text-[12.5px] text-destructive">{error}</p>}
      <div className="flex justify-end">
        <Button onClick={create} disabled={busy || !platformId || !name.trim() || (provider === "foundry" && !model.trim())}>
          {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Créer
        </Button>
      </div>
    </div>
  );
}

function ConnectExisting({ dashboardId, workspaceId, projectId, base }: { dashboardId: string; workspaceId: string; projectId: string; base: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const refresh = useRefreshPlatforms();
  const [platformId, setPlatformId] = useState("");
  const [picked, setPicked] = useState<RemoteAgent | null>(null);
  const [managed, setManaged] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agents = useQuery({
    queryKey: ["agent_platform_agents", platformId],
    enabled: !!platformId,
    retry: false,
    queryFn: () => platformsCall<{ agents: RemoteAgent[] }>("agents", { platform_id: platformId }),
  });
  useEffect(() => { setPicked(null); }, [platformId]);

  async function connect() {
    if (!picked) return;
    setBusy(true); setError(null);
    try {
      const out = await platformsCall<{ agent_id: string }>("connect_agent", {
        platform_id: platformId, remote_id: picked.id, managed: managed && !picked.read_only, service_dashboard_id: dashboardId,
      });
      await refresh();
      qc.invalidateQueries({ queryKey: ["sd_agents", dashboardId] });
      qc.invalidateQueries({ queryKey: ["sd_panel_agents", dashboardId] });
      navigate(`${base}/agent/${out.agent_id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  const free = (agents.data?.agents ?? []).filter((a) => !a.linked_agent_id && a.enabled);
  return (
    <div className="space-y-4">
      <AccountPicker workspaceId={workspaceId} projectId={projectId} value={platformId} onChange={setPlatformId} />
      {platformId && (
        <SoftField label="Agent">
          {agents.isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            : agents.error ? <p className="text-[12.5px] text-destructive">{(agents.error as Error).message}</p>
            : !free.length ? <p className="text-[13px] text-muted-foreground">Aucun agent à relier sur ce compte.</p>
            : (
              <div className="divide-y divide-border/50 overflow-hidden rounded-xl border border-border/60">
                {free.map((a) => (
                  <button key={a.id} type="button" onClick={() => setPicked(a)}
                    className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors", picked?.id === a.id ? "bg-primary/10" : "hover:bg-muted/50")}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium">{a.name}</div>
                      <div className="truncate text-[12px] text-muted-foreground">{[a.model, a.version && `version ${a.version}`, a.tools.length ? `${a.tools.length} outil(s)` : null].filter(Boolean).join(" · ")}</div>
                    </div>
                    {picked?.id === a.id && <CheckIcon className="h-4 w-4 text-primary" />}
                  </button>
                ))}
              </div>
            )}
        </SoftField>
      )}
      {picked && (
        <div className="grid grid-cols-2 gap-2">
          <SoftCardOption active={managed && !picked.read_only} disabled={!!picked.read_only} title="Cyber règle ses réglages"
            hint="Ses consignes et ses outils viennent de Cyber, et y sont écrits." onClick={() => setManaged(true)} />
          <SoftCardOption active={!managed || !!picked.read_only} title="Le garder tel quel"
            hint="Ses réglages restent ceux de là-bas. Cyber le lance, le plafonne et valide ses actions." onClick={() => setManaged(false)} />
        </div>
      )}
      {picked?.read_only && <p className="text-[12px] text-muted-foreground">{picked.read_only}</p>}
      {error && <p className="text-[12.5px] text-destructive">{error}</p>}
      <div className="flex justify-end">
        <Button onClick={connect} disabled={busy || !picked}>{busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Relier</Button>
      </div>
    </div>
  );
}

function RunsAtYours({ dashboardId, workspaceId, projectId, base }: { dashboardId: string; workspaceId: string; projectId: string; base: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ agentId: string; key: string; url: string } | null>(null);

  async function create() {
    if (!user) return;
    setBusy(true); setError(null);
    let agentId: string | null = null;
    try {
      agentId = await newAgent({ workspaceId, projectId, dashboardId, userId: user.id, name, instructions: "" });
      const out = await platformsCall<{ key: string; tools_url: string }>("external", { agent_id: agentId });
      qc.invalidateQueries({ queryKey: ["sd_agents", dashboardId] });
      setMade({ agentId, key: out.key, url: out.tools_url });
    } catch (e) {
      if (agentId) await supabase.from("internal_agents").delete().eq("id", agentId);
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  if (made) {
    return (
      <div className="space-y-4">
        <KeyShown url={made.url} secret={made.key} />
        <div className="flex justify-end"><Button onClick={() => navigate(`${base}/agent/${made.agentId}`)}>Ouvrir l'agent</Button></div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <SoftField label="Nom"><SoftInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Mon agent" /></SoftField>
      <p className="text-[12px] text-muted-foreground">Votre programme garde son modèle. Il appelle les outils de Cyber avec une clé : mêmes accès, mêmes validations, mêmes traces qu'un agent d'ici. Cyber ne le lance pas lui-même.</p>
      {error && <p className="text-[12.5px] text-destructive">{error}</p>}
      <div className="flex justify-end">
        <Button onClick={create} disabled={busy || !name.trim()}>{busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Créer sa clé</Button>
      </div>
    </div>
  );
}

/** La clé, montrée une seule fois, et ce qu'il faut mettre dans le programme. */
export function KeyShown({ url, secret }: { url: string; secret: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (what: string, text: string) => { void navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(null), 1500); };
  const config = JSON.stringify({ mcpServers: { cyber: { type: "http", url, headers: { Authorization: `Bearer ${secret}` } } } }, null, 2);
  const row = (label: string, value: string, what: string) => (
    <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2">
      <span className="w-20 shrink-0 text-[12px] text-muted-foreground">{label}</span>
      <code className="min-w-0 flex-1 truncate text-[12px]">{value}</code>
      <button type="button" onClick={() => copy(what, value)} className="text-muted-foreground hover:text-foreground" aria-label={`Copier ${label}`}>
        {copied === what ? <CheckIcon className="h-3.5 w-3.5 text-emerald-500" /> : <CopyIcon className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
  return (
    <div className="space-y-2">
      <p className="text-[13px] font-medium">Sa clé, montrée une seule fois</p>
      {row("Adresse", url, "url")}
      {row("Clé", secret, "key")}
      <div className="relative">
        <pre className="overflow-hidden rounded-xl bg-muted/50 p-3 text-[11.5px] leading-relaxed">{config}</pre>
        <button type="button" onClick={() => copy("config", config)} className="absolute right-2 top-2 text-muted-foreground hover:text-foreground" aria-label="Copier la configuration">
          {copied === "config" ? <CheckIcon className="h-3.5 w-3.5 text-emerald-500" /> : <CopyIcon className="h-3.5 w-3.5" />}
        </button>
      </div>
      <p className="text-[12px] text-muted-foreground">Une action à valider répond « en attente » ; l'outil approval_status dit plus tard ce qu'il en est.</p>
    </div>
  );
}

function Limits() {
  const rows: Array<[string, keyof (typeof PLATFORM_LIMITS)["claude"]]> = [
    ["Versions", "versions"], ["Arrêt", "stop"], ["Plafond", "cap"], ["Accord avant un outil", "ask"],
  ];
  return (
    <section className="mt-10">
      <h3 className="mb-2 text-[12px] font-medium text-muted-foreground">Ce que chaque plateforme permet</h3>
      <div className="overflow-hidden rounded-xl border border-border/60">
        <table className="w-full text-[12.5px]">
          <thead className="bg-muted/40 text-left text-muted-foreground">
            <tr><th className="px-3 py-2 font-medium" />{(Object.keys(PLATFORM_NAMES) as Provider[]).map((p) => <th key={p} className="px-3 py-2 font-medium">{PLATFORM_NAMES[p]}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {rows.map(([label, k]) => (
              <tr key={k}>
                <td className="px-3 py-2 text-muted-foreground">{label}</td>
                {(Object.keys(PLATFORM_NAMES) as Provider[]).map((p) => <td key={p} className="px-3 py-2">{PLATFORM_LIMITS[p][k]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-muted-foreground">
        Les outils propres à la plateforme (exécution de code, recherche web) ne passent pas par Cyber. Le coût des agents Foundry et Google est estimé. Claude est en bêta, Google en aperçu.
      </p>
    </section>
  );
}
