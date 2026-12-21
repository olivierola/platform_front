import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  ArrowCounterClockwiseIcon, CircleNotchIcon, ShieldCheckIcon, SlidersIcon, XIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { AgentIdentity } from "@/components/AgentIdentity";
import { BrandLogo } from "@/components/BrandLogo";
import { useToast } from "@/components/ToastProvider";
import { callEdge } from "@/lib/edge";
import { cn } from "@/lib/utils";
import { connectorActionProvider } from "@/features/internal-agents/connectorActionProviders";

// Créer un agent en le décrivant (lot 3, 16/12/2026).
//
// Une phrase → une fiche : son rôle et ce qu'il fera, les applis à connecter,
// ce qu'il demandera avant d'agir. On la relit, on la corrige à la marge, et
// on crée l'agent, ou on l'ouvre dans le formulaire (« Ajuster »). La fiche
// vient du serveur (internal-agent-a2a, agent_design) ; la création aussi
// (agent_create), pour qu'un agent décrit soit configuré comme un agent
// d'équipe : mêmes outils, mêmes défauts, mêmes validations.

/** La fiche telle que le serveur la rend (agent-draft.ts, AgentDraft). */
export interface AgentDraftView {
  key: string;
  name: string;
  role: string;
  persona: string;
  soul: string;
  mission: string;
  responsibilities: string[];
  method: string[];
  quality: string[];
  limits: string[];
  deliverables: string[];
  tools: Array<{ kind: string; name?: string; config?: Record<string, unknown> }>;
  connectors?: string[];
  skills?: string[];
  asks_before: string[];
  accent?: string;
  emoji?: string;
}

interface DesignResponse {
  draft: AgentDraftView;
  prompt: string;
  origin: "designer" | "fallback";
  connected: string[];
}

/** Ce que « Ajuster » passe au formulaire. */
export interface AgentPrefill {
  name: string;
  instructions: string;
  soul: string;
  apps: string[];
  tools: Array<{ kind: string; name?: string; config?: Record<string, unknown> }>;
  requireApproval: boolean;
}

const EXAMPLES = [
  "Relancer par e-mail les devis restés sans réponse depuis une semaine",
  "Faire chaque lundi la veille de nos concurrents",
  "Trier les tickets du support et préparer les réponses",
];

const APP_NAMES: Record<string, string> = {
  gmail: "Gmail", googlesheets: "Google Sheets", googlecalendar: "Google Agenda", googledrive: "Google Drive",
  googledocs: "Google Docs", hubspot: "HubSpot", linkedin: "LinkedIn", github: "GitHub", outlook: "Outlook",
};
const appName = (slug: string) =>
  APP_NAMES[slug] ?? connectorActionProvider(slug)?.name ?? slug.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const TOOL_LABELS: Record<string, string> = {
  web_search: "recherche sur le web", web_fetch: "lecture de pages web", rag_search: "base de connaissances",
  tracker: "suivi du travail", vibe_code: "code", testing: "tests", support: "file du support",
  leads: "prospects", soc: "sécurité", security_scan: "analyse de sécurité", simulation: "simulation",
  governance: "gouvernance", edge_function: "fonction interne",
};

const SECTION = "text-[11px] font-medium uppercase tracking-wide text-muted-foreground";

export function DescribeAgent({ dashboardId, base, onAdjust, onManual }: {
  dashboardId: string;
  base: string;
  onAdjust: (p: AgentPrefill) => void;
  onManual: () => void;
}) {
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [design, setDesign] = useState<DesignResponse | null>(null);

  // La rédaction prend de quelques secondes à une minute : on montre le temps
  // qui passe plutôt qu'un bouton qui tourne sans fin.
  useEffect(() => {
    if (!busy) return;
    setElapsed(0);
    const t0 = Date.now();
    const id = window.setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [busy]);

  async function propose() {
    const text = brief.trim();
    if (text.length < 8 || busy) return;
    setBusy(true); setError(null);
    try {
      const res = await callEdge<DesignResponse>("internal-agent-a2a", { action: "agent_design", dashboard_id: dashboardId, brief: text });
      setDesign(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "La fiche n'a pas pu être rédigée.");
    } finally { setBusy(false); }
  }

  if (design) {
    return (
      <DraftSheet
        key={design.draft.key + design.prompt.length}
        dashboardId={dashboardId} base={base} design={design}
        onRestart={() => setDesign(null)}
        onAdjust={onAdjust}
      />
    );
  }

  return (
    <div className="mx-auto mt-10 w-full max-w-[740px] rounded-3xl border border-border/60 bg-card/40 p-8 shadow-sm">
      <h1 className="text-[26px] font-semibold tracking-tight">Que doit faire votre agent ?</h1>
      <textarea
        value={brief}
        onChange={(e) => setBrief(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void propose(); } }}
        autoFocus rows={3} disabled={busy}
        placeholder="Ex. : relancer par e-mail les devis restés sans réponse depuis une semaine"
        className="mt-5 w-full resize-none rounded-2xl border border-border/60 bg-background/60 px-4 py-3 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/60 focus:border-border"
      />
      <div className="mt-3 flex flex-wrap gap-1.5">
        {EXAMPLES.map((ex) => (
          <button
            key={ex} onClick={() => setBrief(ex)} disabled={busy}
            className="rounded-lg border border-border/60 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            {ex}
          </button>
        ))}
      </div>

      {error && <p className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}

      <div className="mt-6 flex items-center gap-3">
        <button onClick={onManual} className="text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline">
          Remplir la fiche vous-même
        </button>
        {busy && <span className="ml-auto text-xs text-muted-foreground">Rédaction de sa fiche · {elapsed} s</span>}
        <Button onClick={propose} disabled={busy || brief.trim().length < 8} className={cn("rounded-md px-5", !busy && "ml-auto")}>
          {busy && <CircleNotchIcon className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          Proposer sa fiche
        </Button>
      </div>
    </div>
  );
}

function DraftSheet({ dashboardId, base, design, onRestart, onAdjust }: {
  dashboardId: string;
  base: string;
  design: DesignResponse;
  onRestart: () => void;
  onAdjust: (p: AgentPrefill) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { draft } = design;
  const [name, setName] = useState(draft.name);
  const [role, setRole] = useState(draft.role);
  const [apps, setApps] = useState<string[]>(draft.connectors ?? []);
  const [asks, setAsks] = useState<string[]>(draft.asks_before);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const edited: AgentDraftView = { ...draft, name: name.trim() || draft.name, role: role.trim() || draft.role, connectors: apps, asks_before: asks };
  const tools = draft.tools.map((t) => TOOL_LABELS[t.kind]).filter(Boolean);

  async function create() {
    if (creating) return;
    setCreating(true); setError(null);
    try {
      const res = await callEdge<{ agent_id: string; name: string; missing: string[] }>("internal-agent-a2a", {
        action: "agent_create", dashboard_id: dashboardId, draft: edited,
      });
      queryClient.invalidateQueries({ queryKey: ["sd_agents", dashboardId] });
      queryClient.invalidateQueries({ queryKey: ["sd_panel_agents", dashboardId] });
      if (res.missing.length) {
        toast.show({
          kind: "info", title: `${res.name} est prêt`, duration: 10000,
          description: `Connectez ${res.missing.map(appName).join(", ")} pour qu'il s'en serve.`,
          action: { label: "Connecter", onClick: () => navigate(`${base}/agent-config/${res.agent_id}?t=abilities`) },
        });
      } else {
        toast.success(`${res.name} est prêt`);
      }
      navigate(`${base}/agent/${res.agent_id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Création impossible.");
      setCreating(false);
    }
  }

  function adjust() {
    // Le prompt rendu porte le nom et le rôle d'origine sur sa première ligne.
    const instructions = design.prompt.replace(/^# .*$/m, `# ${edited.name}, ${edited.role}`);
    onAdjust({ name: edited.name, instructions, soul: draft.soul, apps, tools: draft.tools, requireApproval: asks.length > 0 });
  }

  return (
    <div className="mx-auto mt-10 w-full max-w-[740px] rounded-3xl border border-border/60 bg-card/40 p-8 shadow-sm">
      <div className="flex items-center gap-4">
        <AgentIdentity seed={edited.name} size={60} rounded="rounded-2xl" />
        <div className="min-w-0 flex-1">
          <input
            value={name} onChange={(e) => setName(e.target.value)} aria-label="Nom de l'agent"
            className="w-full bg-transparent text-[26px] font-semibold tracking-tight focus:outline-none"
          />
          <input
            value={role} onChange={(e) => setRole(e.target.value)} aria-label="Son rôle"
            className="w-full bg-transparent text-sm text-muted-foreground focus:text-foreground focus:outline-none"
          />
        </div>
      </div>

      <div className="my-6 border-t border-border/60" />

      <section>
        <h2 className={SECTION}>Ce qu'il fera</h2>
        {draft.mission && <p className="mt-2 text-sm leading-relaxed">{draft.mission}</p>}
        {draft.responsibilities.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {draft.responsibilities.map((r) => (
              <li key={r} className="flex gap-2 text-sm text-muted-foreground">
                <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-muted-foreground/60" />{r}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-7">
        <h2 className={SECTION}>Applis à connecter</h2>
        {apps.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Aucune</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {apps.map((slug) => {
              const ok = design.connected.includes(slug);
              return (
                <span key={slug} className="flex items-center gap-1.5 rounded-lg bg-sidebar-accent px-2 py-1 text-xs">
                  <BrandLogo slug={slug} className="h-3.5 w-3.5" /> {appName(slug)}
                  <span className={cn("text-[11px]", ok ? "text-emerald-500" : "text-muted-foreground")}>{ok ? "connectée" : "à connecter"}</span>
                  <button onClick={() => setApps((v) => v.filter((s) => s !== slug))} aria-label={`Retirer ${appName(slug)}`} className="text-muted-foreground hover:text-foreground">
                    <XIcon className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}
        {tools.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Aussi : {tools.join(", ")}</p>}
      </section>

      <section className="mt-7">
        <h2 className={SECTION}>Ce qu'il vous demandera avant d'agir</h2>
        {asks.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Rien : il lit et rédige, sans agir dans vos applis.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {asks.map((a) => (
              <li key={a} className="group flex items-center gap-2 text-sm">
                <ShieldCheckIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">{a}</span>
                <button onClick={() => setAsks((v) => v.filter((x) => x !== a))} aria-label="Retirer" className="text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100">
                  <XIcon className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {design.origin === "fallback" && (
        <p className="mt-6 text-xs text-muted-foreground">Aucun modèle n'a répondu : cette fiche reprend le rôle le plus proche du catalogue.</p>
      )}
      {error && <p className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}

      <div className="mt-7 flex items-center gap-2">
        <Button variant="ghost" onClick={onRestart} disabled={creating} className="rounded-md text-muted-foreground">
          <ArrowCounterClockwiseIcon className="mr-1.5 h-3.5 w-3.5" /> Recommencer
        </Button>
        <Button variant="outline" onClick={adjust} disabled={creating} className="ml-auto rounded-md">
          <SlidersIcon className="mr-1.5 h-3.5 w-3.5" /> Ajuster
        </Button>
        <Button onClick={create} disabled={creating || !edited.name.trim()} className="rounded-md px-5">
          {creating && <CircleNotchIcon className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          Créer l'agent
        </Button>
      </div>
    </div>
  );
}
