import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CircleNotchIcon as Loader2 } from "@phosphor-icons/react";
// Phosphor everywhere in this dashboard — one icon family, consistent weights
// (the app's Admin nav already uses it).
import {
  HouseIcon, RobotIcon, BrainIcon, GearSixIcon, ChartBarIcon, CalendarDotsIcon, FilesIcon,
  ChatsCircleIcon, ChatCircleDotsIcon, GraphIcon, DatabaseIcon, SlidersIcon, SquaresFourIcon,
  SparkleIcon, WarningIcon, MagnifyingGlassIcon, PlusIcon, CheckIcon, CaretDownIcon,
  DotsThreeIcon, PencilSimpleIcon, TrashIcon, HashIcon, SidebarSimpleIcon, UsersThreeIcon,
  TargetIcon, GlobeIcon, FlowArrowIcon, KanbanIcon, FlagIcon,
  NotePencilIcon, PushPinIcon, PackageIcon, CaretUpDownIcon, CubeIcon,
  PushPinSlashIcon, BookOpenIcon, TrayIcon, WrenchIcon, ArrowLeftIcon, CaretRightIcon,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AgentIdentity } from "@/components/AgentIdentity";
import { AgentOrb } from "@/components/AgentOrb";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { useCurrentContext } from "@/hooks/useCurrentContext";
import { cn } from "@/lib/utils";
import { accentFor, initialsOf, readableOn } from "@/lib/accent";
import { PAGE_PAD_X } from "@/components/PageHeader";
import { useLockDocumentScroll } from "@/hooks/useLockDocumentScroll";
import { usePressFeedback } from "@/hooks/usePressFeedback";
import { rememberServiceDashboard } from "@/app/PlaneLanding";
import {
  fetchServiceDashboards, fetchServiceDashboard, createServiceDashboard, deleteServiceDashboard, fetchRooms, renameRoom, deleteRoom,
  createRoom, deleteEmptyRooms, DEFAULT_DASHBOARD_SETTINGS,
  type ServiceDashboard, type Room,
} from "./model";
import { RoomView } from "./RoomView";
import { useCollaboratorInbox } from "./CollaboratorInbox";
import { SidebarProfileFooter } from "./SidebarProfileFooter";
import { SidebarGetStarted } from "./GetStarted";
import { DocsPage } from "./docs/DocsPage";
import {
  AgentsTab, WorkspaceMemoryTab, AgentDetailInDashboard,
  AgentConfigInDashboard,
} from "./ServiceDashboardTabs";
import { TrackerTab } from "@/features/tracker/TrackerTab";
import { fetchProjects as fetchTrackerProjects } from "@/features/tracker/model";
import { ProjectLogo } from "@/features/tracker/LogoPicker";
import { ComposioCatalog } from "@/features/integrations/ComposioCatalog";
import { CustomConnectorsPage } from "@/features/custom-connectors/CustomConnectorsPage";
import { PoolsTab } from "@/features/resource-pools/PoolsTab";
import { usePools } from "@/features/resource-pools/model";
import { fetchWorkflows } from "@/features/workflows/model";
import { TeamzTab } from "@/features/teamz/TeamzTab";
import { WorkflowsList } from "@/features/workflows/WorkflowsList";
import { CreationStudio, type StudioMode } from "./studio/CreationStudio";
import { STUDIO_KINDS } from "./studio/routes";
import { WorkflowDocument } from "@/features/workflows/WorkflowDocument";
import { DashboardSettingsTab, type DashboardSettingsSection } from "./DashboardSettings";
import { CreateAgentPage } from "./CreateAgent";
import { PublicAgentInDashboard } from "./PublicAgentInDashboard";
import { fetchAgentFolders } from "./agentFolders";
import { DashboardTile } from "./dashboardIcons";
import { MachinesTab } from "@/features/machines/MachinesTab";
import { EmbeddedAgentsTab } from "@/features/embedded-agents/EmbeddedAgentsTab";
import { AssistantProvider, useAssistant } from "@/lib/assistant-context";
import { AssistantPanel } from "@/features/ai-agent/AssistantPanel";
import { useConfirm } from "@/components/ConfirmProvider";
import { BrakeBanner } from "@/features/brakes/controls";
import { WorkbenchProvider, useWorkbench } from "./workbench";
import { DashboardNavbar } from "./DashboardNavbar";
import { WorkbenchPanelBody } from "./WorkbenchPanel";
import { LiveSpaceTab } from "./live/LiveSpace";
import { AssistantConsole } from "./AssistantConsole";
import { useRunFinishedNotices } from "./live/runNotices";
import { DashboardsPage } from "@/features/agent-dashboards/DashboardsPage";
import { DashboardPage } from "@/features/agent-dashboards/DashboardPage";
import { useLiteAgents } from "./live/teams";
import { applyParameters as applyDashboardParameters, fetchDashboards as fetchServiceDashboardsList } from "@/features/agent-dashboards/api";
import {
  ATELIER_KEYS, ATELIER_SECTION, MAIN_SECTIONS, SETTINGS_SECTION, itemActive, lastInSection, placeFor, railSections,
  rememberInSection, sectionFor, sectionOf, useNavMode, type NavMode, type Section, type SectionKey,
} from "./navSections";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Logo } from "@/components/Logo";

// ── Structure ────────────────────────────────────────────────────────────────
// (16/12/2026) Voir OneSidebar, plus bas : la barre unique de la suite Cyber.
// UNE seule barre latérale. Elle a longtemps tenu sur deux colonnes — un rail
// d'icônes pour les grandes sections, un panneau contextuel pour la navigation
// de la section choisie — et il fallait deviner quel rail portait une page
// avant de la voir. Tout est désormais listé au même endroit : le travail
// (Intelligence Space) et ce sur quoi il s'appuie, puis les rooms. Les
// paramètres et la documentation sont dans le menu du profil, en bas.
// Repliée, elle se réduit à une bande étroite qui garde le sélecteur de
// tableau, de quoi la redéployer et le compte.
//
// L'espace « Assistant » (Home, Missions, Schedules, rooms, messages) a été
// retiré : l'Intelligence Space porte déjà le travail et les rooms, et les
// conversations avec un agent s'ouvrent depuis l'onglet Agents. Ses adresses
// redirigent vers l'Intelligence Space (voir plus bas).

export function ServiceDashboardPage() {
  // Même verrou que l'AppShell : cette coque est hors d'AppShell et doit donc
  // le poser elle-même.
  useLockDocumentScroll();
  // Chaque bouton s'enfonce sous le doigt (voir usePressFeedback).
  usePressFeedback();
  const { workspaceSlug, projectSlug, dashboardId, tab, sub, leaf } = useParams();
  // Le chemin choisi dans le studio (« avec l'IA » ou « composer ») vit dans
  // l'adresse : un lien partagé rouvre le même écran.
  const [searchParams, setSearchParams] = useSearchParams();
  const { workspaceId, projectId } = useCurrentContext();
  const navigate = useNavigate();
  const base = `/app/${workspaceSlug}/${projectSlug}/service/${dashboardId}`;
  // Une notification quand un travail lancé se termine, où que l'on soit.
  useRunFinishedNotices(dashboardId, base);

  // Le tableau ouvert devient la page d'arrivée de la prochaine visite : on
  // reprend où l'on en était (voir PlaneLanding).
  useEffect(() => {
    if (projectId && dashboardId) rememberServiceDashboard(projectId, dashboardId);
  }, [projectId, dashboardId]);

  const { data: dashboards } = useQuery({
    queryKey: ["service_dashboards", projectId],
    enabled: !!projectId,
    queryFn: () => fetchServiceDashboards(projectId!),
  });
  // L'espace affiché, lu par son identifiant (dans l'adresse) sans attendre le
  // projet : la liste, elle, ne sert qu'au sélecteur.
  const { data: currentById, isFetched: currentFetched } = useQuery({
    queryKey: ["service_dashboard", dashboardId],
    enabled: !!dashboardId,
    queryFn: () => fetchServiceDashboard(dashboardId!),
  });
  const current = (dashboards ?? []).find((d) => d.id === dashboardId) ?? currentById ?? null;
  const settings = current?.settings ?? DEFAULT_DASHBOARD_SETTINGS;

  const isRoom = tab === "room" && !!sub;
  const isAgent = tab === "agent" && !!sub;
  // An agent's configuration is a page of its own, not a panel over its chat.
  const isAgentConfig = tab === "agent-config" && !!sub;
  // A public (customer-facing) agent's own pages — the builder that used to be
  // a separate module route (/agent/builder/:id/:tab), now hosted here.
  const isPublicAgent = tab === "public" && !!sub;
  const isCreateAgent = tab === "agents" && sub === "new";
  // Le studio : /workflows/new, /connectors/new, /pools/new — la page qui crée
  // un workflow, un outil ou un set d'outils (studio/CreationStudio.tsx).
  const studioKind = sub === "new" && tab ? STUDIO_KINDS[tab] ?? null : null;
  // /workflows/:id opens the canvas, which owns the whole content area.
  const isWorkflowEditor = tab === "workflows" && !!sub && sub !== "new";
  // Unknown tabs (old links, e.g. the retired /new-room) fall back to the
  // dashboard's landing page rather than rendering an empty content area.
  const KNOWN = ["home", "agents", "dashboards", "live", "teamz", "schedules", "dashboard", "missions", "projects", "memory", "artifacts", "connectors", "pools", "workflows", "machines", "embedded", "settings", "docs", "assistant"];
  const activeTab = isRoom ? "room"
    : isAgent ? "agent"
    : isAgentConfig ? "agent-config"
    : isPublicAgent ? "public"
    : (tab && KNOWN.includes(tab) ? tab : settings.landing);

  // Une mission ouverte devient un onglet de la barre du haut, comme un agent.
  // `sub` porte aussi les vues du suivi (inbox, analytics…) : seule une
  // mission CONNUE compte — même requête que la barre latérale, même cache.
  const { data: missions } = useQuery({
    queryKey: ["pj_projects", dashboardId],
    enabled: !!dashboardId,
    queryFn: () => fetchTrackerProjects(dashboardId!),
  });
  const activeMissionId = activeTab === "projects" && sub && (missions ?? []).some((m) => m.id === sub) ? sub : null;

  // Deux onglets ont déménagé dans le module de travail — le Dashboard vers ses
  // analytics, les Artefacts vers son Wiki.
  // où il est devenu l'onglet « Agents ». On REDIRIGE plutôt que de retirer le
  // slug de KNOWN : les liens déjà partagés continuent d'arriver quelque part,
  // et le réglage « page d'atterrissage » d'un service qui pointait dessus ne
  // laisse pas son propriétaire devant un écran vide.
  useEffect(() => {
    if (activeTab === "dashboard") navigate(`${base}/projects/analytics`, { replace: true });
    // Les artefacts ont rejoint le Wiki : mêmes documents, même endroit.
    if (activeTab === "artifacts") navigate(`${base}/projects/wiki`, { replace: true });
    // L'ancien espace Assistant : son travail et ses rooms sont dans l'Intelligence Space.
    if (activeTab === "home" || activeTab === "missions" || activeTab === "schedules") navigate(`${base}/projects`, { replace: true });
    // La liste Memories a quitté Ressources : ses souvenirs sont dans le graphe.
    if (activeTab === "memory" && sub === "memories") navigate(`${base}/memory/graph`, { replace: true });
    // La console commence sur l'accueil (lot 2) : sans conversation ni demande,
    // il n'y a rien à montrer ici.
    if (activeTab === "assistant" && (!sub || (sub === "new" && !searchParams.get("q")))) navigate(`${base}/projects`, { replace: true });
  }, [activeTab, sub, base, navigate, searchParams]);

  /**
   * QUI fait défiler : le contenu, ou son conteneur — jamais les deux.
   *
   * Deux familles d'écrans cohabitent ici, et elles ne se gouvernent pas
   * pareil :
   *
   *   · les pages en `min-h-full` (Assistant, Agents, Documentation, Workflows,
   *     Réglages) s'étirent avec leur contenu et comptent sur `<main>` pour
   *     défiler ;
   *   · les écrans en `h-full` (tout le module de travail, la mémoire, une
   *     room, la fiche d'un agent) se bornent à la hauteur disponible et
   *     portent LEUR PROPRE zone défilante à l'intérieur.
   *
   * Laisser `overflow-y-auto` sur `<main>` dans le second cas produit deux
   * conteneurs de défilement imbriqués — donc DEUX BARRES côte à côte, dont
   * l'extérieure ne fait glisser que quelques pixels de débordement résiduel.
   * C'est exactement ce qu'on voyait sur Analytics.
   *
   * On coupe donc le défilement de `<main>` pour cette seconde famille. La
   * liste est explicite plutôt que devinée : se tromper dans un sens donne une
   * barre en trop, dans l'autre une page qu'on ne peut plus faire défiler du
   * tout — le second défaut est bien plus grave, donc rien n'y entre sans
   * avoir été vérifié.
   */
  // La console porte SA zone défilante (le fil) sous un composer ancré en
  // bas : elle rejoint la seconde famille, sinon le composer s'éloigne au fil
  // de la conversation au lieu de rester sous la main.
  const SELF_SCROLLING = ["projects", "memory", "room", "agent", "agent-config", "public", "live", "assistant"];
  // L'éditeur de workflow rejoint la seconde famille depuis qu'il porte une vue
  // graphe et une console ancrée en bas : les deux ont besoin d'une hauteur
  // bornée, qu'un conteneur qui s'étire avec son contenu ne donne jamais. La
  // LISTE des workflows, elle, coule toujours normalement — d'où le test sur
  // l'éditeur et pas sur l'onglet.
  // Le studio porte ses propres zones défilantes (la colonne de l'agent et le
  // canevas défilent chacune de leur côté) : il rejoint la seconde famille.
  const mainScrolls = !SELF_SCROLLING.includes(activeTab) && !isWorkflowEditor && !studioKind;

  // La section de la page ouverte : son groupe est déplié dans la barre.
  const activeSection = sectionOf(activeTab, sub);
  // Le mode simple range quatre sections sous « Atelier » (navSections.ts).
  const [navMode] = useNavMode();
  useEffect(() => {
    if (!activeSection || !dashboardId) return;
    // Revenir sur une section rouvre la dernière page qu'on y a vue.
    const path = [activeTab, sub, leaf].filter(Boolean).join("/");
    rememberInSection(dashboardId, activeSection, path);
  }, [activeSection, activeTab, sub, leaf, dashboardId]);

  // Masquée (Ctrl B), la barre laisse dans la barre du haut de quoi la rouvrir.
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("sd-sidebar-collapsed") === "1"; } catch { return false; }
  });
  const toggleCollapsed = () => setCollapsed((v) => {
    const next = !v;
    try { localStorage.setItem("sd-sidebar-collapsed", next ? "1" : "0"); } catch { /* noop */ }
    return next;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") { e.preventDefault(); toggleCollapsed(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let untouched = true;
    try { untouched = localStorage.getItem("sd-sidebar-collapsed") === null; } catch { /* noop */ }
    if (untouched && settings.sidebar_collapsed) setCollapsed(true);
  }, [current?.id, settings.sidebar_collapsed]);

  // No skin of its own: the person's theme (ThemeProvider) already paints
  // <html>, so a service dashboard looks like the rest of their app. A
  // per-service override would drift out of step the moment they changed the
  // theme somewhere else.

  return (
    // The SaaS assistant lives here too: internal agents are configured through
    // it (see ToolSetupReminder), and this is now the only place an agent opens.
    <AssistantProvider>
    <WorkbenchProvider dashboardId={dashboardId!} activeAgentId={isAgent || isAgentConfig ? sub! : null} agentConfigOpen={isAgentConfig} activeMissionId={activeMissionId}>
    {/* Le RAIL tient toute la hauteur de la page, détaché, et la barre du haut
        commence à sa droite : c'est lui la première colonne, pas une barre
        posée sous un bandeau. */}
    <div className="flex h-screen w-full overflow-hidden bg-[hsl(var(--sd-ground))] text-foreground">
      {/* La barre latérale unique, posée sur le fond (Ctrl B la masque). */}
      <aside className={cn("h-full shrink-0 overflow-hidden transition-[width] duration-300", collapsed ? "w-0" : "w-[272px]")}>
        {!collapsed && (
          <OneSidebar
            dashboardId={dashboardId!} base={base} mode={navMode} activeSection={activeSection}
            tab={activeTab} sub={sub} leaf={leaf} onCollapse={toggleCollapsed}
            current={current} dashboards={dashboards ?? []}
            workspaceId={workspaceId} projectId={projectId}
          />
        )}
      </aside>

      {/* UN SEUL BLOC : la barre du haut, le panneau de section et le contenu
          y vivent ensemble, sur la même étendue bleue. Le contenu n'a pas de
          fond de page à lui — il est posé sur le bleu du bloc. */}
      <div className={cn("sd-field my-2 mr-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl", collapsed && "ml-2")}>
      {/* ── Navbar : sélecteur, agents ouverts, en-tête du panneau ── */}
      <DashboardNavbar
        // Le service se choisit dans la barre latérale ; masquée, la barre du
        // haut garde de quoi la rouvrir et changer de service.
        selector={collapsed ? (
          <div className="flex items-center gap-1">
            <ShowSidebar onClick={toggleCollapsed} />
            <DashboardSelector current={current} dashboards={dashboards ?? []} />
          </div>
        ) : null}
        leftWidth={0}
        collapsed
        base={base}
        dashboardId={dashboardId!}
        liveActive={activeTab === "live"}
      />

      {/* Ce qui retient les agents : arrêt général, pause de l'équipe, budget du mois. */}
      <BrakeBanner teamId={dashboardId} className="px-2 pb-2" />

      <div className="flex min-h-0 flex-1">
      {/* Le contenu, puis le panneau de droite : deux surfaces posées sur le
          fond, côte à côte. Sous la barre du haut, sans marge en haut — c'est
          elle qui donne l'air. */}
      <div className="flex min-w-0 flex-1 gap-2 p-2 pt-0">
        <div className="flex min-w-0 flex-1 overflow-hidden rounded-xl border border-border/60 bg-background">

      {/* ── Content ── */}
      <main className={cn(
        "relative min-w-0 flex-1 bg-background",
        mainScrolls ? "overflow-y-auto" : "overflow-hidden",
      )}>
        {!current && (dashboards !== undefined || currentFetched) ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Cet espace est introuvable.</div>
        ) : !current || !workspaceId || !projectId ? (
          // La liste des espaces se charge encore : ce n'est pas « introuvable ».
          <div className="flex h-full items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : isRoom ? (
          <RoomView dashboardId={dashboardId!} roomId={sub!} workspaceId={workspaceId} />
        ) : isWorkflowEditor ? (
          <WorkflowDocument workflowId={sub!} onBack={() => navigate(`${base}/workflows`)} />
        ) : isAgent ? (
          <AgentDetailInDashboard dashboardId={dashboardId!} agentId={sub!} />
        ) : isAgentConfig ? (
          <AgentConfigInDashboard dashboardId={dashboardId!} agentId={sub!} />
        ) : isPublicAgent ? (
          <PublicAgentInDashboard dashboardId={dashboardId!} agentId={sub!} />
        ) : isCreateAgent ? (
          <CreateAgentPage dashboardId={dashboardId!} workspaceId={workspaceId} projectId={projectId} />
        ) : studioKind ? (
          <CreationStudio
            kind={studioKind}
            dashboardId={dashboardId!} workspaceId={workspaceId} projectId={projectId} base={base}
            mode={searchParams.get("mode") === "compose" ? "compose" : "ia"}
            onMode={(m: StudioMode) => setSearchParams((prev) => {
              const n = new URLSearchParams(prev);
              if (m === "ia") n.delete("mode"); else n.set("mode", m);
              return n;
            }, { replace: true })}
          />
        ) : (
          <>
            {/* La console : tout l'écran, et la conversation dans l'adresse.
                Un fil neuf arrive de l'accueil avec sa demande (?q=). */}
            {activeTab === "assistant" && sub && (
              <AssistantConsole
                key={sub}
                workspaceId={workspaceId} projectId={projectId}
                conversationId={sub !== "new" ? sub : null}
                initialPrompt={sub === "new" ? searchParams.get("q") : null}
                initialModel={sub === "new" ? searchParams.get("model") : null}
                onConversation={(id) => navigate(id ? `${base}/assistant/${id}` : `${base}/projects`, { replace: true })}
              />
            )}
            {activeTab === "agents" && <AgentsTab dashboardId={dashboardId!} />}
            {activeTab === "dashboards" && (sub
              ? <DashboardPage key={sub} serviceId={dashboardId!} dashboardId={sub} sbase={base} />
              : <DashboardsPage serviceId={dashboardId!} workspaceId={workspaceId} projectId={projectId} sbase={base} />)}
            {/* Le Live Space : les agents dans leurs locaux, en direct. Plein
                cadre, comme le canevas des workflows. */}
            {activeTab === "teamz" && <TeamzTab dashboardId={dashboardId!} dashboardName={current.name} />}
            {activeTab === "live" && (
              <LiveSpaceTab dashboardId={dashboardId!} dashboardName={current.name} workspaceId={workspaceId} projectId={projectId} />
            )}
            {activeTab === "projects" && (
              <TrackerTab
                dashboardId={dashboardId!} workspaceId={workspaceId} projectId={projectId}
                selectedProjectId={sub ?? null}
                section={leaf ?? null}
                onSelectProject={(id) => navigate(id ? `${base}/projects/${id}` : `${base}/projects`)}
                onSelectSection={(s) => navigate(`${base}/projects/${sub}/${s}`)}
              />
            )}
            {activeTab === "memory" && (
              <WorkspaceMemoryTab
                workspaceId={workspaceId} dashboardId={dashboardId!} projectId={projectId}
                view={sub === "rag" ? "graph" : sub || "graph"}
                part={sub === "rag" ? "rag" : leaf ?? null}
                onPart={(p) => navigate(p === "rag" ? `${base}/memory/rag` : p ? `${base}/memory/graph/${p}` : `${base}/memory/graph`)}
              />
            )}
            {/* La passerelle de ressources (0291) : /pools, /pools/:poolId,
                /pools/registre, /pools/coherence. */}
            {activeTab === "pools" && (
              <PoolsTab dashboardId={dashboardId!} base={`${base}/pools`} sub={sub ?? null} />
            )}
            {activeTab === "connectors" && (
              <ToolsTabs active={sub === "internal" ? "internal" : "space"} onSelect={(t) => navigate(`${base}/connectors/${t}`)} />
            )}
            {activeTab === "connectors" && sub === "internal" && <CustomConnectorsPage serviceDashboardId={dashboardId!} />}
            {activeTab === "connectors" && sub !== "internal" && (
              <ComposioCatalog serviceDashboardId={dashboardId!} scope={sub === "personal" ? "personal" : "dashboard"} />
            )}
            {/* The list pads itself; the canvas must be FULL-BLEED — a dotted
                infinite surface inside a padded box reads as a widget, not as a
                workspace. `sub` is the workflow id. */}
            {activeTab === "workflows" && !sub && (
              <WorkflowsList
                dashboardId={dashboardId!} workspaceId={workspaceId} projectId={projectId}
                onOpen={(id) => navigate(`${base}/workflows/${id}`)}
                onNew={() => navigate(`${base}/workflows/new`)}
              />
            )}
            {activeTab === "machines" && <MachinesTab dashboardId={dashboardId!} base={base} sub={sub ?? null} />}
            {activeTab === "embedded" && <EmbeddedAgentsTab dashboardId={dashboardId!} base={base} />}
            {activeTab === "docs" && (
              <DocsPage
                article={sub ?? null}
                onSelect={(slug) => navigate(slug ? `${base}/docs/${slug}` : `${base}/docs`)}
              />
            )}
            {activeTab === "settings" && (
              <DashboardSettingsTab
                dashboard={current} workspaceId={workspaceId} projectId={projectId}
                section={(sub || "general") as DashboardSettingsSection}
                onSection={(s) => navigate(`${base}/settings/${s}`)}
              />
            )}
          </>
        )}

      </main>
        </div>
        <WorkbenchSide />
        {/* L'assistant ouvert depuis la barre du haut : il partage la zone de
            contenu, comme le panneau de droite qu'il remplace le temps qu'il
            est ouvert ; son en-tête est dans la barre, au-dessus de lui. */}
        <AssistantPanel variant="docked" />
      </div>
      </div>
      </div>
    </div>
    </WorkbenchProvider>
    </AssistantProvider>
  );
}

/** Tools : les applications et les outils customisés, deux onglets d'une même page. */
function ToolsTabs({ active, onSelect }: { active: "space" | "internal"; onSelect: (t: "space" | "internal") => void }) {
  return (
    <div className={cn("sticky top-0 z-10 flex gap-1 border-b border-border/60 bg-background pt-3", PAGE_PAD_X)}>
      {([["space", "Applications"], ["internal", "Outils sur mesure"]] as const).map(([k, label]) => (
        <button
          key={k} type="button" onClick={() => onSelect(k)}
          className={cn(
            "-mb-px border-b-2 px-3 pb-2 text-sm transition-colors",
            active === k ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Le panneau de droite : sa largeur est celle de l'en-tête qui le coiffe dans
 *  la barre du haut, et sa poignée gauche le redimensionne. Masqué sous `lg` —
 *  à côté d'un contenu déjà étroit, il n'y aurait plus rien de lisible. */
function WorkbenchSide() {
  const wb = useWorkbench();
  const assistant = useAssistant();
  // L'assistant ouvert prend la place du panneau : une seule colonne à droite.
  if (!wb?.panelOpen || assistant.open) return null;
  return (
    <aside
      className="relative hidden shrink-0 flex-col overflow-hidden rounded-xl border border-border/60 bg-[hsl(var(--sd-panel))] lg:flex"
      style={{ width: wb.panelWidth }}
    >
      {!wb.wide && (
        <div
          onMouseDown={wb.startResize}
          className="absolute inset-y-0 left-0 z-20 w-1.5 cursor-col-resize transition-colors hover:bg-primary/30"
          title="Glisser pour redimensionner"
        />
      )}
      <div className="min-h-0 flex-1">
        <WorkbenchPanelBody />
      </div>
    </aside>
  );
}

// En-tête de la barre latérale : la recherche, toujours visible, et de quoi
// replier la barre. Le sélecteur de tableau a rejoint la barre du haut.
/**
 * Les rooms et les messages directs.
 *
 * Rendus dans la barre latérale, sous les projets : une room est une
 * conversation sur du travail, et la ranger ailleurs que le board casse le fil
 * de la pensée.
 */
function RoomsAndMessages({
  base, dashboardId, activeTab, sub, dashboardName, workspaceId, projectId,
  showMessages = true,
}: {
  base: string; dashboardId: string; activeTab: string; sub?: string;
  dashboardName: string; workspaceId: string | null; projectId: string | null;
  /** Les messages directs avec les agents. Coupés là où l'onglet Agents les
   *  liste déjà, pour ne pas énumérer trois fois la même chose. */
  showMessages?: boolean;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);

  const { data: agents } = useLiteAgents(dashboardId);
  const dms = (agents ?? []).filter((a) => !a.is_orchestrator);
  const [roomsOpen, toggleRooms] = useCollapsed(`sd-panel-rooms-${dashboardId}`);
  const [dmsOpen, toggleDms] = useCollapsed(`sd-panel-dms-${dashboardId}`);

  const { data: rooms } = useQuery({
    queryKey: ["service_rooms", dashboardId],
    queryFn: () => fetchRooms(dashboardId),
  });

  // Une section repliée garde la ligne où l'on se trouve : perdre le
  // surlignage de sa position est ce qui fait qu'une barre repliée paraît
  // cassée.
  const visibleRooms = roomsOpen
    ? (rooms ?? [])
    : (rooms ?? []).filter((r) => activeTab === "room" && sub === r.id);
  const visibleDms = dmsOpen ? dms : dms.filter((a) => activeTab === "agent" && sub === a.id);

  async function newRoom() {
    if (!user || !workspaceId || !projectId || creating) return;
    setCreating(true);
    try {
      const id = await createRoom({ id: dashboardId, name: dashboardName }, workspaceId, projectId, user.id, "Nouvelle discussion");
      queryClient.invalidateQueries({ queryKey: ["service_rooms", dashboardId] });
      if (id) navigate(`${base}/room/${id}`);
    } finally { setCreating(false); }
  }

  return (
    <>
      <PanelSection
        label="Discussions"
        open={roomsOpen}
        onToggle={toggleRooms}
        count={(rooms ?? []).length}
        onAdd={newRoom}
        menu={[
          { label: "Nettoyer les discussions vides", onSelect: async () => {
            await deleteEmptyRooms(dashboardId);
            queryClient.invalidateQueries({ queryKey: ["service_rooms", dashboardId] });
          } },
          { label: "Paramètres des rooms", onSelect: () => navigate(`${base}/settings/rooms`) },
        ]}
      />
      {(roomsOpen || visibleRooms.length > 0) && (
        <div className="space-y-0.5 px-2.5">
          {visibleRooms.length === 0
            ? <p className="px-2.5 py-1 text-[13px] text-muted-foreground">Rien pour l'instant.</p>
            : visibleRooms.map((r) => (
              <RoomRow key={r.id} r={r} active={activeTab === "room" && sub === r.id} base={base} dashboardId={dashboardId} />
            ))}
        </div>
      )}

      {showMessages && (
        <PanelSection
          label="Messages"
          open={dmsOpen}
          onToggle={toggleDms}
          count={dms.length}
          onAdd={() => navigate(`${base}/agents/new`)}
        />
      )}
      {showMessages && (dmsOpen || visibleDms.length > 0) && (
        <div className="space-y-0.5 px-2.5">
          {visibleDms.length === 0
            ? <p className="px-2.5 py-1 text-[13px] text-muted-foreground">Rien pour l'instant.</p>
            : visibleDms.map((a) => (
              <PanelItem
                key={a.id} active={activeTab === "agent" && sub === a.id}
                onClick={() => navigate(`${base}/agent/${a.id}`)}
                leading={<AgentIdentity url={a.avatar_url} seed={a.name} size={18} rounded="rounded-md" />}
                label={a.name}
              />
            ))}
        </div>
      )}
    </>
  );
}

/**
 * L'état replié d'une section de la barre latérale, retenu par navigateur.
 *
 * Il est persisté parce qu'une section qu'on replie est une section dont on ne
 * veut plus : la rouvrir à chaque chargement annulerait le geste. La clé porte
 * l'identifiant du tableau, pour que deux services n'imposent pas l'un à
 * l'autre leur mise en forme. `defaultOpen` vaut pour qui n'a encore rien
 * choisi : les paramètres et la documentation partent repliés, on n'y va pas
 * tous les jours.
 */
function useCollapsed(key: string, defaultOpen = true): [boolean, () => void] {
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? defaultOpen : saved !== "0";
    } catch { return defaultOpen; }
  });
  const toggle = () => setOpen((v) => {
    const next = !v;
    try { localStorage.setItem(key, next ? "1" : "0"); } catch { /* navigation privée */ }
    return next;
  });
  return [open, toggle];
}

// Le panneau du roster a été retiré : l'onglet Agents porte déjà la liste,
// avec ses dossiers et ses cartes. Deux énumérations de la même chose ne
// donnaient aucun accès nouveau, seulement un panneau plus long à parcourir
// avant d'atteindre les rooms.


/**
 * Un projet dans la sidebar. Ouvert, il déplie SES sections — c'est la
 * structure de Plane, et elle vaut mieux qu'une barre d'onglets flottante pour
 * une raison précise : les sections d'un projet et la liste des projets sont la
 * même navigation. Les séparer en deux barres oblige à retenir laquelle porte
 * quoi, et à faire deux gestes pour passer d'un Work items à un autre.
 */
function ProjectNavItem({
  project, base, open, activeSection, onOpen,
}: {
  project: { id: string; name: string; identifier: string; logo_props?: Record<string, unknown>; room_id?: string | null };
  base: string;
  open: boolean;
  activeSection?: string;
  onOpen: () => void;
}) {

  const navigate = useNavigate();

  // Cycles, Modules, Views et Pages ont quitté la barre : Livrables porte déjà
  // ce que le projet produit, et les trois autres découpaient un travail que
  // les work items suffisent à suivre.
  const SECTIONS: { slug: string; label: string; icon: PhosphorIcon }[] = [
    // Le cadrage par l'équipe d'agents (0295) : brief, concertation, plan. Une
    // mission décidée dans une room (0326) montre son pilotage à la place.
    { slug: "kickoff", label: project.room_id ? "Pilotage" : "Cadrage", icon: FlagIcon },
    { slug: "overview", label: "Overview", icon: SquaresFourIcon },
    { slug: "issues", label: "Tâches", icon: KanbanIcon },
    // Qui porte le projet, puis ce qui en sort. Les deux sont ici et pas
    // seulement dans le menu de l'en-tête : cette liste EST la navigation du
    // projet, et une section qui n'y figure pas n'existe pas pour qui ne
    // pense pas à ouvrir un menu à trois points.
    { slug: "crew", label: "Équipage", icon: UsersThreeIcon },
    { slug: "deliverables", label: "Livrables", icon: PackageIcon },
  ];

  return (
    <>
      <PanelItem
        active={open && !activeSection}
        onClick={onOpen}
        leading={
          // L'emoji quand il existe, le préfixe sinon : sur quinze projets aux
          // noms qui commencent pareil, c'est lui qu'on repère au coin de l'œil.
          <ProjectLogo logo={project.logo_props} fallback={project.identifier} size={14} />
        }
        label={project.name}
      />
      {open && (
        // Le retrait aligne les sections sous le nom du projet : sans lui, elles
        // se lisent comme des destinations d'espace, au même rang que Projets.
        <div className="space-y-0.5 pl-4">
          {SECTIONS.map((s) => (
            <PanelItem
              key={s.slug}
              active={activeSection === s.slug}
              onClick={() => navigate(`${base}/projects/${project.id}/${s.slug}`)}
              leading={<s.icon className="h-4 w-4" />}
              label={s.label}
            />
          ))}
        </div>
      )}
    </>
  );
}

function PanelItem({ active, onClick, leading, label, tone, trailing }: {
  active: boolean; onClick: () => void; leading: React.ReactNode; label: React.ReactNode; tone?: "danger";
  /** Une action propre à la ligne (épingler, par exemple), à sa droite. */
  trailing?: React.ReactNode;
}) {
  // Le conteneur est un div, pas un bouton : imbriquer l'action d'épinglage
  // DANS le bouton de navigation donnerait un bouton dans un bouton — HTML
  // invalide, et un clic sur l'épingle qui navigue quand même.
  return (
    <div
      className={cn(
        "group/nav flex w-full items-center gap-3 rounded-xl pl-3 transition-colors",
        trailing ? "pr-1" : "pr-3",
        // (01/12/2026) `nav-on` / `nav-off` : la plaque grise en sombre comme
        // sur la référence, le lavis bleu en clair. Seule une règle CSS peut
        // dépendre du thème.
        active ? (tone === "danger" ? "bg-destructive/10 text-destructive" : "nav-on")
          : tone === "danger" ? "text-destructive/80 hover:bg-destructive/10"
          : "nav-off text-sidebar-foreground",
      )}
    >
      <button
        onClick={onClick}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 py-2 text-left text-[14.5px]",
          active && "font-medium",
        )}
      >
        {/* L'icône HÉRITE de la couleur de la ligne : peinte en `text-primary`
            elle sortait en citron sur la plaque grise du mode sombre. */}
        <span className={cn(
          "flex h-5 w-5 shrink-0 items-center justify-center",
          active && tone !== "danger" ? "text-current" : "text-muted-foreground",
        )}>{leading}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </button>
      {trailing}
    </div>
  );
}

function PanelSection({ label, onAdd, menu, open, onToggle, count }: {
  label: string; onAdd?: () => void; menu?: { label: string; onSelect: () => void }[];
  /** Pass both to make the header fold its list; the count then shows while
   *  folded, so a collapsed section still says how much is under it. */
  open?: boolean; onToggle?: () => void; count?: number;
}) {
  return (
    <div className="flex items-center gap-1 px-4 pb-2 pt-6">
      {onToggle ? (
        <button
          onClick={onToggle}
          aria-expanded={open}
          title={open ? `Replier · ${label}` : `Déplier · ${label}`}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-muted-foreground transition-colors hover:text-foreground"
        >
          <CaretDownIcon className={cn("h-4 w-4 shrink-0 transition-transform", !open && "-rotate-90")} />
          <span className="min-w-0 truncate text-[12px] font-semibold uppercase tracking-[0.07em]">{label}</span>
          {count != null && count > 0 && <CountChip n={count} />}
        </button>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
          <span className="min-w-0 truncate text-[12px] font-semibold uppercase tracking-[0.07em]">{label}</span>
          {count != null && count > 0 && <CountChip n={count} />}
        </span>
      )}
      {onAdd && (
        <button onClick={onAdd} title={`Ajouter · ${label}`} className="rounded p-1 text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground">
          <PlusIcon className="h-3.5 w-3.5" />
        </button>
      )}
      {menu && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="rounded p-1 text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground">
              <DotsThreeIcon className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="rounded-xl">
            {menu.map((m) => (
              <DropdownMenuItem key={m.label} onSelect={() => m.onSelect()}>{m.label}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** Le compte d'une section (« MENU 3 ») : une pastille grise, chiffres alignés. */
function CountChip({ n }: { n: number }) {
  return (
    <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-muted px-1 text-[10.5px] font-medium tabular-nums text-muted-foreground">
      {n > 99 ? "99+" : n}
    </span>
  );
}

// A recent-room row with a hover ⋯ menu to rename or delete the room.
function RoomRow({ r, active, base, dashboardId }: { r: Room; active: boolean; base: string; dashboardId: string }) {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(r.title || "");

  async function doRename() {
    await renameRoom(r.id, name);
    queryClient.invalidateQueries({ queryKey: ["service_rooms", dashboardId] });
    setRenaming(false);
  }
  async function doDelete() {
    if (!(await confirm("Supprimer cette discussion et tous ses messages ?"))) return;
    await deleteRoom(r.id);
    queryClient.invalidateQueries({ queryKey: ["service_rooms", dashboardId] });
    if (active) navigate(`${base}/home`);
  }

  return (
    <div className={cn("group flex items-center rounded-xl pr-1 transition-colors", active ? "nav-on" : "nav-off")}>
      <button
        onClick={() => navigate(`${base}/room/${r.id}`)}
        className={cn("flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left text-[14.5px]", active ? "font-medium" : "text-sidebar-foreground")}
      >
        <HashIcon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-current" : "text-muted-foreground")} />
        <span className="min-w-0 flex-1 truncate">{r.title || "Sans titre"}</span>
      </button>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button
            onClick={(e) => e.stopPropagation()}
            className={cn("shrink-0 rounded p-1 text-muted-foreground transition-opacity hover:bg-background/60 hover:text-foreground", menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100")}
            aria-label="Options de la discussion"
          >
            <DotsThreeIcon className="h-3.5 w-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="rounded-xl">
          <DropdownMenuItem onSelect={() => { setName(r.title || ""); setRenaming(true); }}><PencilSimpleIcon className="mr-2 h-3.5 w-3.5" /> Renommer</DropdownMenuItem>
          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => doDelete()}><TrashIcon className="mr-2 h-3.5 w-3.5" /> Supprimer</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Renommer la discussion</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") doRename(); }} placeholder="Nom de la discussion" />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRenaming(false)}>Annuler</Button>
              <Button onClick={doRename} disabled={!name.trim()}>Enregistrer</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Dashboard selector — the coloured tile at the top of the sidebar. Unfolded,
// the name sits next to it and opens the same menu; folded, the tile alone.
function DashboardSelector({ current, dashboards, label }: {
  current: ServiceDashboard | null; dashboards: ServiceDashboard[]; label?: string;
}) {
  const confirm = useConfirm();
  const { workspaceSlug, projectSlug } = useParams();
  const { workspaceId, projectId } = useCurrentContext();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const base = `/app/${workspaceSlug}/${projectSlug}`;
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function create() {
    if (!name.trim() || !workspaceId || !projectId) return;
    setSaving(true);
    try {
      const d = await createServiceDashboard(workspaceId, projectId, user?.id ?? null, { name });
      queryClient.invalidateQueries({ queryKey: ["service_dashboards", projectId] });
      setCreating(false); setName("");
      if (d) navigate(`${base}/service/${d.id}`);
    } finally { setSaving(false); }
  }
  async function remove(id: string) {
    if (!(await confirm("Supprimer ce dashboard de service ? Les agents qu'il contient ne seront pas supprimés (juste dissociés)."))) return;
    await deleteServiceDashboard(id);
    queryClient.invalidateQueries({ queryKey: ["service_dashboards", projectId] });
    navigate(base);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {label ? (
            <button
              className="-ml-1 flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-muted/60"
              title={current?.name ?? "Dashboard"}
            >
              <DashboardTile icon={current?.icon} color={current?.color ?? "bg-indigo-500"} size={22} />
              <span className="min-w-0 truncate text-[14px] font-semibold tracking-tight">{label}</span>
              <CaretUpDownIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </button>
          ) : (
            <button className="rounded-lg transition-transform hover:scale-105" title={current?.name ?? "Dashboard"}>
              <DashboardTile icon={current?.icon} color={current?.color ?? "bg-indigo-500"} size={28} />
            </button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="bottom" className="w-64 rounded-2xl p-1.5">
          <DropdownMenuLabel className="text-[10px] uppercase text-muted-foreground">Services</DropdownMenuLabel>
          {dashboards.map((d) => (
            <DropdownMenuItem key={d.id} className={cn("group rounded-xl", current?.id === d.id && "bg-accent")} onSelect={() => navigate(`${base}/service/${d.id}`)}>
              <DashboardTile icon={d.icon} color={d.color} size={24} className="mr-2" />
              <span className="min-w-0 flex-1 truncate">{d.name}</span>
              {current?.id === d.id && <CheckIcon className="h-3.5 w-3.5 shrink-0 text-primary" />}
              <span onClick={(e) => { e.stopPropagation(); remove(d.id); }} className="ml-1 shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"><TrashIcon className="h-3.5 w-3.5" /></span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem className="rounded-xl text-primary" onSelect={(e) => { e.preventDefault(); setCreating(true); }}>
            <PlusIcon className="mr-2 h-4 w-4" /> Nouveau dashboard de service
          </DropdownMenuItem>

        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Nouveau dashboard de service</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} placeholder="ex. Marketing, Support, Finance…" />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCreating(false)}>Annuler</Button>
              <Button onClick={create} disabled={!name.trim() || saving}>{saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Créer</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}


// ── La barre latérale unique (lot 3, 16/12/2026) ─────────────────────────────
//
// La même structure que Cyberlogie et Cyberbuild : UNE barre, posée sur le
// fond, qui porte la suite, la recherche (Ctrl K), ce qui attend, puis les
// sections, chacune repliable sur ses pages et sur ce qui lui est propre (les
// agents, les missions et les discussions, les conversations…). Ctrl B la
// masque. Elle remplace le rail d'icônes et le panneau de section du
// 18/11/2026 : on n'a plus rien à réapprendre d'un outil de la suite à l'autre.
// Le mode simple y range Outils, Accès, Machines et Suivi sous « Atelier » ;
// le mode expert les remet chacun à leur place. Toutes les pages d'avant y
// sont, et toutes passent par Ctrl K.

function OneSidebar({ dashboardId, base, mode, activeSection, tab, sub, leaf, onCollapse, current, dashboards, workspaceId, projectId }: {
  dashboardId: string; base: string; mode: NavMode; activeSection: SectionKey | null;
  tab: string; sub?: string; leaf?: string; onCollapse: () => void;
  current: ServiceDashboard | null; dashboards: ServiceDashboard[];
  workspaceId: string | null; projectId: string | null;
}) {
  const navigate = useNavigate();
  const { workspaceSlug, projectSlug } = useParams();
  const { workspace } = useCurrentContext();
  const inboxCount = useCollaboratorInbox(dashboardId).data?.length ?? 0;
  const [searchOpen, setSearchOpen] = useState(false);
  const place = placeFor(mode, activeSection);
  // Le groupe de la page ouverte est déplié ; les autres se déplient au clic.
  const [open, setOpen] = useState<Set<string>>(() => new Set([place.rail ?? "accueil"]));
  useEffect(() => {
    const k = place.rail;
    if (k) setOpen((s) => (s.has(k) ? s : new Set([...s, k])));
  }, [place.rail]);
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen((o) => !o); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const goSection = (k: SectionKey) => {
    const sec = sectionFor("expert", k);
    navigate(`${base}/${lastInSection(dashboardId, k) ?? sec.landing ?? sec.items[0].path}`);
  };

  /** Les pages d'une section, en lignes fines sous son titre. */
  const pages = (s: Section) => (
    <div className="mb-1 ml-[21px] space-y-0.5 border-l border-sidebar-border/70 pl-2.5">
      {/* « À valider » a son raccourci en tête de barre : pas deux fois. */}
      {s.items.filter((it) => it.badge !== "inbox").map((it) => {
        const on = itemActive(it, tab, sub);
        return (
          <button
            key={it.path} onClick={() => navigate(`${base}/${it.path}`)}
            className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13.5px] transition-colors",
              on ? "nav-on font-medium text-foreground" : "nav-off text-sidebar-foreground")}
          >
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.badge === "inbox" && inboxCount > 0 && <InboxBadge n={inboxCount} />}
          </button>
        );
      })}
    </div>
  );

  /** Ce qui est propre à une section : ses agents, ses missions, ses discussions… */
  const extras = (k: SectionKey) => {
    switch (k) {
      case "equipe": return <TeamList base={base} dashboardId={dashboardId} activeAgentId={tab === "agent" || tab === "agent-config" ? sub : undefined} />;
      case "travail": return (
        <>
          <MissionList base={base} dashboardId={dashboardId} activeProjectId={tab === "projects" ? sub : undefined} activeSection={tab === "projects" ? leaf : undefined} />
          <RoomsAndMessages
            base={base} dashboardId={dashboardId} activeTab={tab} sub={sub}
            dashboardName={current?.name ?? ""} workspaceId={workspaceId} projectId={projectId} showMessages={false}
          />
        </>
      );
      case "accueil": return <PanelConversations base={base} projectId={projectId} activeId={tab === "assistant" ? sub : undefined} />;
      case "workflows": return <PanelWorkflows base={base} dashboardId={dashboardId} activeId={tab === "workflows" ? sub : undefined} />;
      case "pools": return <PanelPools base={base} projectId={projectId} activeId={tab === "pools" ? sub : undefined} />;
      case "pilotage": return <PanelDashboards base={base} dashboardId={dashboardId} activeId={tab === "dashboards" ? sub : undefined} />;
      default: return null;
    }
  };

  const group = (s: Section, depth = 0) => {
    const isOpen = open.has(s.key);
    const here = place.rail === s.key || (depth > 0 && place.panel === s.key);
    return (
      <div key={s.key}>
        <button
          onClick={() => toggle(s.key)}
          aria-expanded={isOpen}
          title={s.question}
          className={cn("nav-off flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[14px] transition-colors",
            here ? "font-medium text-foreground" : "text-sidebar-foreground")}
        >
          <s.icon weight={here ? "fill" : "regular"} className="h-[18px] w-[18px] shrink-0" />
          <span className="flex-1 truncate text-left">{s.label}</span>
          {!isOpen && s.key === "accueil" && inboxCount > 0 && <InboxBadge n={inboxCount} />}
          <CaretRightIcon className={cn("h-3 w-3 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
        </button>
        {isOpen && (
          s.key === "atelier" ? (
            <div className="mb-1 ml-[13px] border-l border-sidebar-border/70 pl-1.5">
              {ATELIER_KEYS.map((k) => group(sectionFor("expert", k), depth + 1))}
            </div>
          ) : (
            <>
              {pages(sectionFor(mode, s.key))}
              {extras(s.key)}
            </>
          )
        )}
      </div>
    );
  };

  return (
    <div className="flex h-full w-[272px] flex-col px-3 pb-3 pt-3">
      <div className="flex items-center justify-between px-1.5">
        <Link to={`${base}/projects`} aria-label="Accueil" className="grid h-8 w-8 place-items-center rounded-lg lv-ramp-bg text-white"><Logo size={16} color="#ffffff" /></Link>
        <button onClick={onCollapse} aria-label="Masquer la barre latérale" title="Masquer la barre latérale (Ctrl B)" className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
          <SidebarSimpleIcon className="h-[18px] w-[18px]" />
        </button>
      </div>

      {/* L'espace de travail */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="mt-3 flex w-full items-center gap-2.5 rounded-xl border border-border/80 bg-background/40 px-2.5 py-2 text-left transition-colors hover:bg-accent/60">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[#ef7d4d] text-[12px] font-semibold text-white">{(workspace?.name || "C").slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium leading-tight">Cyberpo</span>
              {workspace?.name && <span className="block truncate text-[11.5px] leading-tight text-muted-foreground">{workspace.name}</span>}
            </span>
            <CaretDownIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[248px]">
          <DropdownMenuItem onClick={() => navigate("/orgs")}>Changer d'espace de travail</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Le service ouvert, et le choix d'un autre */}
      <div className="mt-2 px-1.5">
        <DashboardSelector current={current} dashboards={dashboards} label={current?.name ?? "Service"} />
      </div>

      {/* Les raccourcis */}
      <nav className="mt-2 space-y-0.5">
        <button onClick={() => setSearchOpen(true)} className="nav-off flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[14px] text-sidebar-foreground transition-colors">
          <MagnifyingGlassIcon className="h-[18px] w-[18px] shrink-0" /><span className="flex-1 text-left">Rechercher</span><kbd className="font-mono text-[10.5px] text-muted-foreground">Ctrl K</kbd>
        </button>
        <button onClick={() => navigate(`${base}/projects/inbox`)}
          className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[14px] transition-colors",
            tab === "projects" && sub === "inbox" ? "nav-on font-medium text-foreground" : "nav-off text-sidebar-foreground")}>
          <TrayIcon className="h-[18px] w-[18px] shrink-0" /><span className="flex-1 text-left">À valider</span>{inboxCount > 0 && <InboxBadge n={inboxCount} />}
        </button>
      </nav>

      <div className="mt-3 min-h-0 flex-1 space-y-0.5 overflow-y-auto pb-2 scrollbar-hide">
        {railSections(mode).map((s) => group(s))}
        {mode === "simple" && group(ATELIER_SECTION)}
        {/* Les premiers pas, sur l'Accueil seulement, sous les sections */}
        {place.rail === "accueil" && <div className="pt-3"><SidebarGetStarted dashboardId={dashboardId} /></div>}
      </div>
      <button onClick={() => goSection("parametres")}
        className={cn("mt-1 flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[14px] transition-colors",
          activeSection === "parametres" ? "nav-on font-medium text-foreground" : "nav-off text-sidebar-foreground")}>
        <SETTINGS_SECTION.icon className="h-[18px] w-[18px] shrink-0" /><span className="flex-1 text-left">Réglages</span>
      </button>
      <div className="mt-2"><SidebarProfileFooter /></div>

      <SidebarPalette open={searchOpen} onOpenChange={setSearchOpen} base={base} dashboardId={dashboardId} />
    </div>
  );
}

function InboxBadge({ n }: { n: number }) {
  return (
    <span className="min-w-[20px] rounded-full bg-amber-500/15 px-1.5 text-center text-[11px] font-semibold tabular-nums text-amber-700 dark:text-amber-400">
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** Le bouton qui rouvre la barre masquée, dans la barre du haut. */
function ShowSidebar({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label="Afficher la barre latérale" title="Afficher la barre latérale (Ctrl B)"
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
      <SidebarSimpleIcon className="h-[18px] w-[18px]" />
    </button>
  );
}

/**
 * Ctrl K : une action, une page, un agent, une discussion ou un livrable.
 * Les pages viennent de navSections (toutes, mode simple ou expert) ; les
 * discussions et les livrables se cherchent à partir de deux lettres, comme
 * le champ de recherche de l'ancien panneau.
 */
function SidebarPalette({ open, onOpenChange, base, dashboardId }: {
  open: boolean; onOpenChange: (o: boolean) => void; base: string; dashboardId: string;
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const { data: agents } = useLiteAgents(dashboardId);
  const term = q.trim();
  const agentIds = (agents ?? []).map((a) => a.id);
  const { data: hits } = useQuery({
    queryKey: ["sd_palette_search", dashboardId, agentIds.join(","), term],
    enabled: open && term.length >= 2,
    queryFn: async () => {
      const like = `%${term.replace(/[%_]/g, (m) => `\\${m}`)}%`;
      const [rooms, arts] = await Promise.all([
        supabase.from("service_rooms").select("id, title").eq("dashboard_id", dashboardId).ilike("title", like).limit(6),
        agentIds.length
          ? supabase.from("internal_agent_deliverables").select("id, agent_id, name").in("agent_id", agentIds).ilike("name", like).limit(6)
          : Promise.resolve({ data: [] }),
      ]);
      return {
        rooms: (rooms.data ?? []) as Array<{ id: string; title: string | null }>,
        arts: (arts.data ?? []) as Array<{ id: string; agent_id: string; name: string }>,
      };
    },
  });
  useEffect(() => { if (!open) setQ(""); }, [open]);
  const go = (to: string) => { onOpenChange(false); navigate(to); };
  const ACTIONS: Array<{ label: string; to: string; icon: PhosphorIcon; words: string }> = [
    { label: "Demander quelque chose aux agents", to: "projects", icon: ChatCircleDotsIcon, words: "demander console question assistant" },
    { label: "Créer un agent", to: "agents/new", icon: RobotIcon, words: "nouvel agent créer décrire" },
    { label: "Relire ce qui attend ma validation", to: "projects/inbox", icon: TrayIcon, words: "valider approuver demandes" },
    { label: "Lancer une mission", to: "projects/all-projects", icon: KanbanIcon, words: "mission projet travail" },
    { label: "Nouvelle routine", to: "workflows/new", icon: FlowArrowIcon, words: "routine automatiser workflow planifier" },
  ];
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Une action, une page, un agent…" value={q} onValueChange={setQ} />
      <CommandList>
        <CommandEmpty>Rien ne correspond.</CommandEmpty>
        <CommandGroup heading="Actions">
          {ACTIONS.map((a) => (
            <CommandItem key={a.to} value={`${a.label} ${a.words}`} onSelect={() => go(`${base}/${a.to}`)}>
              <a.icon className="mr-2 h-4 w-4 text-muted-foreground" />{a.label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        {!!agents?.length && (
          <CommandGroup heading="Agents">
            {agents.map((a) => (
              <CommandItem key={a.id} value={`agent ${a.name}`} onSelect={() => go(`${base}/agent/${a.id}`)}>
                <AgentIdentity url={a.avatar_url} seed={a.name} size={16} rounded="rounded-md" interactive={false} className="mr-2" />{a.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {!!(hits?.rooms.length || hits?.arts.length) && (
          <CommandGroup heading="Discussions et livrables">
            {hits!.rooms.map((r) => (
              <CommandItem key={`r-${r.id}`} value={`discussion ${r.title ?? ""} ${term}`} onSelect={() => go(`${base}/room/${r.id}`)}>
                <ChatsCircleIcon className="mr-2 h-4 w-4 text-muted-foreground" />{r.title || "Sans titre"}
              </CommandItem>
            ))}
            {hits!.arts.map((d) => (
              <CommandItem key={`d-${d.id}`} value={`livrable ${d.name} ${term}`} onSelect={() => go(`${base}/projects/wiki`)}>
                <FilesIcon className="mr-2 h-4 w-4 text-muted-foreground" />{d.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading="Pages">
          {[...MAIN_SECTIONS, SETTINGS_SECTION].flatMap((s) => s.items.map((it) => (
            <CommandItem key={`${s.key}:${it.path}`} value={`${s.label} ${it.label} ${s.question}`} onSelect={() => go(`${base}/${it.path}`)} className="items-start py-2">
              <it.icon className="mr-2 mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              <span className="ml-3 shrink-0 text-[11.5px] text-muted-foreground">{s.label}</span>
            </CommandItem>
          )))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

/** Équipe : les collaborateurs du service, une ligne chacun. */
function TeamList({ base, dashboardId, activeAgentId }: { base: string; dashboardId: string; activeAgentId?: string }) {
  const navigate = useNavigate();
  const { data: agents } = useLiteAgents(dashboardId);
  const [open, toggle] = useCollapsed(`sd-panel-team-${dashboardId}`);
  const list = (agents ?? []).filter((a) => !a.is_orchestrator);
  const visible = open ? list : list.filter((a) => a.id === activeAgentId);
  return (
    <>
      <PanelSection label="Agents" open={open} onToggle={toggle} count={list.length} />
      <nav className="space-y-0.5 px-2.5">
        {visible.map((a) => (
          <PanelItem
            key={a.id}
            active={activeAgentId === a.id}
            onClick={() => navigate(`${base}/agent/${a.id}`)}
            leading={<AgentIdentity url={a.avatar_url} seed={a.name} size={18} rounded="rounded-md" />}
            label={a.name}
          />
        ))}
        {open && !list.length && <p className="px-2.5 py-1.5 text-[12px] text-muted-foreground">Aucun agent.</p>}
      </nav>
    </>
  );
}

/** Travail : les missions du tracker, chacune dépliable sur ses sections. */
function MissionList({ base, dashboardId, activeProjectId, activeSection }: {
  base: string; dashboardId: string; activeProjectId?: string; activeSection?: string;
}) {
  const navigate = useNavigate();
  const [open, toggle] = useCollapsed(`sd-panel-missions-${dashboardId}`);
  const { data: projects } = useQuery({
    queryKey: ["pj_projects", dashboardId],
    queryFn: () => fetchTrackerProjects(dashboardId),
  });
  const list = projects ?? [];
  const visible = open ? list : list.filter((p) => p.id === activeProjectId);
  return (
    <>
      <PanelSection label="Missions en cours" open={open} onToggle={toggle} count={list.length} />
      <nav className="space-y-0.5 px-2.5">
        {visible.map((p) => (
          <ProjectNavItem
            key={p.id} project={p} base={base}
            open={activeProjectId === p.id}
            activeSection={activeSection}
            onOpen={() => navigate(`${base}/projects/${p.id}`)}
          />
        ))}
        {open && !list.length && <p className="px-2.5 py-1.5 text-[12px] text-muted-foreground">Aucune mission.</p>}
      </nav>
    </>
  );
}

/** Workflows : les derniers ouverts, comme la planche de référence les montre
 *  sous les deux premières lignes de la section. */
/**
 * Les conversations de la console, les plus récentes en tête.
 *
 * Elles sont lues sur `ai_conversations` comme l'historique du panneau, avec
 * la MÊME clé de cache (`assistant_convos`) : une conversation ouverte ici et
 * une conversation ouverte là sont la même chose, et la liste ne doit pas
 * diverger selon la porte par laquelle on est entré.
 */
function PanelConversations({ base, projectId, activeId }: { base: string; projectId: string | null; activeId?: string }) {
  const navigate = useNavigate();
  const { data } = useQuery({
    queryKey: ["assistant_convos", projectId],
    enabled: !!projectId,
    queryFn: async () => {
      const { data } = await supabase
        .from("ai_conversations")
        .select("id, title, updated_at")
        .eq("project_id", projectId!)
        .order("updated_at", { ascending: false })
        .limit(25);
      return (data ?? []) as Array<{ id: string; title: string | null; updated_at: string }>;
    },
  });
  const list = data ?? [];
  if (!list.length) return null;
  return (
    <>
      <PanelSection label="Conversations" count={list.length} />
      <nav className="space-y-0.5 px-2.5">
        {list.map((c) => (
          <PanelItem
            key={c.id}
            active={activeId === c.id}
            onClick={() => navigate(`${base}/assistant/${c.id}`)}
            leading={<ChatCircleDotsIcon className="h-4 w-4" />}
            label={c.title?.trim() || "Sans titre"}
          />
        ))}
      </nav>
    </>
  );
}

function PanelWorkflows({ base, dashboardId, activeId }: { base: string; dashboardId: string; activeId?: string }) {
  const navigate = useNavigate();
  const { data } = useQuery({
    queryKey: ["workflows", dashboardId],
    queryFn: () => fetchWorkflows(dashboardId),
  });
  const list = (data ?? []).slice(0, 8);
  if (!list.length) return null;
  return (
    <>
      <PanelSection label="Routines récentes" count={list.length} />
      <nav className="space-y-0.5 px-2.5">
        {list.map((w) => (
          <PanelItem
            key={w.id}
            active={activeId === w.id}
            onClick={() => navigate(`${base}/workflows/${w.id}`)}
            leading={<FlowArrowIcon className="h-3.5 w-3.5" />}
            label={w.name}
          />
        ))}
      </nav>
    </>
  );
}

/**
 * Sets d'outils : ceux du projet, le plus souvent moins de dix.
 *
 * (30/11/2026) Une ligne par set, avec la même icône et le même gris, donnait
 * dix lignes qu'on ne distinguait qu'en les lisant une à une — et les noms se
 * ressemblent (« Accès de Camille », « Accès de Camille (1) »…). Chaque set
 * porte donc sa pastille de couleur, calculée sur son identifiant : stable
 * d'une session à l'autre, et c'est elle qu'on reconnaît avant le texte. La
 * seconde ligne dit ce que le set CONTIENT, ce qui achève de les séparer.
 */
function PanelPools({ base, projectId, activeId }: { base: string; projectId: string | null; activeId?: string }) {
  const navigate = useNavigate();
  const { data } = usePools(projectId);
  const list = (data ?? []).slice(0, 10);
  if (!list.length) return null;
  return (
    <>
      <PanelSection label="Profils d'accès" count={list.length} />
      <nav className="space-y-px px-2.5">
        {list.map((p) => {
          const on = activeId === p.id;
          const colour = accentFor(p.id);
          const n = p.items.length;
          const agents = p.agents.length;
          return (
            <button
              key={p.id}
              onClick={() => navigate(`${base}/pools/${p.id}`)}
              aria-current={on ? "true" : undefined}
              title={p.description || p.name}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                on ? "nav-on" : "nav-off",
              )}
            >
              <span
                className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-[9px] text-[10px] font-bold leading-none tracking-tight"
                style={{ background: colour, color: readableOn(colour) }}
                aria-hidden
              >
                {initialsOf(p.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn(
                  "block truncate text-[14px] font-medium leading-tight",
                  !on && "text-sidebar-foreground",
                )}>
                  {p.name}
                </span>
                <span className="mt-0.5 block truncate text-[11.5px] leading-tight text-muted-foreground">
                  {n ? `${n} ressource${n > 1 ? "s" : ""}` : "vide"}
                  {agents > 0 && ` · ${agents} agent${agents > 1 ? "s" : ""}`}
                  {!p.service_dashboard_id && " · tout le projet"}
                </span>
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

/** Pilotage : les dashboards épinglés à l'accueil, puis les plus récents. */
function PanelDashboards({ base, dashboardId, activeId }: { base: string; dashboardId: string; activeId?: string }) {
  const navigate = useNavigate();
  const { data } = useQuery({
    queryKey: ["agent_dashboards", dashboardId],
    queryFn: () => fetchServiceDashboardsList(dashboardId),
  });
  const live = (data ?? []).filter((d) => !d.is_template);
  const pinned = live.filter((d) => d.pinned);
  const recent = live.filter((d) => !d.pinned).slice(0, 6);
  const row = (d: (typeof live)[number]) => (
    <PanelItem
      key={d.id}
      active={activeId === d.id}
      onClick={() => navigate(`${base}/dashboards/${d.id}`)}
      leading={d.pinned ? <PushPinIcon weight="fill" className="h-3.5 w-3.5" /> : <SquaresFourIcon className="h-3.5 w-3.5" />}
      label={applyDashboardParameters(d.name, d.parameters)}
    />
  );
  return (
    <>
      {pinned.length > 0 && (
        <>
          <PanelSection label="Épinglés à l'accueil" count={pinned.length} />
          <nav className="space-y-0.5 px-2.5">{pinned.map(row)}</nav>
        </>
      )}
      {recent.length > 0 && (
        <>
          <PanelSection label="Récents" count={recent.length} />
          <nav className="space-y-0.5 px-2.5">{recent.map(row)}</nav>
        </>
      )}
    </>
  );
}
