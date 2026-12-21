import { useEffect, useState } from "react";
import {
  ToolboxIcon,
  HouseIcon, TrayIcon, NotePencilIcon, RobotIcon, UsersThreeIcon, CubeIcon, KanbanIcon, FlowArrowIcon,
  ChartBarIcon, SquaresFourIcon, GraphIcon, PlugsConnectedIcon, StackIcon, BrainIcon,
  HouseSimpleIcon, BriefcaseIcon, GaugeIcon, PlugIcon,
  GearSixIcon, SlidersIcon, SparkleIcon, ChatsCircleIcon, WarningIcon,
  ChatCircleDotsIcon,
  DesktopTowerIcon, PulseIcon, FolderOpenIcon, ShareNetworkIcon, SlidersHorizontalIcon, PackageIcon,
  MagicWandIcon, ListChecksIcon, WrenchIcon, ScalesIcon, DatabaseIcon,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";

/**
 * La navigation du tableau de service, en questions (rapport du 18/11/2026,
 * refonte du 24/11/2026) : un RAIL étroit porte les sections, un PANNEAU à côté
 * porte ce qu'il y a dans la section ouverte.
 *
 *   Accueil     qu'est-ce qui m'attend ?
 *   Agents      qui travaille ?
 *   Travail     sur quoi ?
 *   Ressources  avec quoi ?
 *   Machines    où ?
 *   Suivi       est-ce que ça marche ?
 *
 * L'Espace 3D n'est plus une entrée du rail : on l'ouvre depuis une équipe.
 *
 * Plus les Paramètres, posés en bas du rail : les réglages du service.
 *
 * Les adresses ne changent pas : chaque page reste à son URL d'origine, c'est
 * sa section qui s'allume.
 *
 * Simplification du 24/11/2026 : le rail porte le NOM de chaque section sous
 * son icône (une icône seule ne disait pas ce qu'il y avait derrière), et
 * chaque ligne porte le nom de la page qu'elle ouvre. « Ressources » devient
 * « Outils », le Suivi parle français.
 */
export type SectionKey =
  | "accueil" | "equipe" | "travail" | "workflows" | "outils" | "pools" | "memoire"
  | "pilotage" | "machines" | "parametres"
  /** Le mode simple regroupe sous ce nom les sections d'atelier. */
  | "atelier";

export interface SectionItem {
  label: string;
  icon: PhosphorIcon;
  /** Le chemin sous le tableau : « agents », « projects/inbox », « memory/graph »… */
  path: string;
  /** D'autres onglets qui allument cette ligne (la fiche d'un agent allume « Tous les agents »). */
  alsoTabs?: string[];
  /** Vues qui N'allument PAS cette ligne, quand elle porte l'onglet nu et qu'une
   *  autre ligne de la section porte une de ses vues (« Toutes les routines »
   *  reste éteinte sur /workflows/new). */
  exclude?: string[];
  badge?: "inbox";
}

export interface Section {
  key: SectionKey;
  /** Le nom sous l'icône du rail : court, il est coupé au-delà de ~10 signes. */
  label: string;
  /** Le nom en tête du panneau, quand il tient une phrase de plus que le rail. */
  panelLabel?: string;
  question: string;
  icon: PhosphorIcon;
  items: SectionItem[];
  /** La page qu'ouvre le rail la première fois. Par défaut la première ligne —
   *  mais les ateliers mettent « Nouveau… » en tête (comme la planche de
   *  référence) alors qu'on y arrive pour voir ce qui existe déjà. */
  landing?: string;
}

export const SECTIONS: Section[] = [
  {
    // (05/12/2026) LA CONSOLE vit DANS l'Accueil, en première ligne.
    //
    // Elle a d'abord eu sa propre entrée de rail. C'était une entrée de trop :
    // le rail dit où l'on va, et la console ne mène nulle part, elle fait.
    // Sa place est en tête de la section où l'on arrive, au-dessus de ce qui
    // attend et de ce qu'il y a à valider.
    //
    // L'atterrissage ne change pas pour autant : on arrive toujours sur
    // l'accueil du service, et la console est la ligne juste au-dessus.
    key: "accueil", label: "Accueil", question: "Ce qui vous attend", icon: HouseSimpleIcon,
    landing: "projects",
    items: [
      // (16/12/2026, lot 2) La console n'a plus de ligne : elle est le haut
      // de l'accueil, et ses conversations sont listées sous ces lignes.
      { label: "Accueil", icon: HouseIcon, path: "projects" },
      { label: "À valider", icon: TrayIcon, path: "projects/inbox", badge: "inbox" },
      { label: "Notes", icon: NotePencilIcon, path: "projects/stickies" },
    ],
  },
  {
    key: "equipe", label: "Agents", question: "Qui travaille", icon: UsersThreeIcon,
    items: [
      { label: "Tous les agents", icon: RobotIcon, path: "agents", alsoTabs: ["agent", "agent-config", "public"] },
      { label: "Agents embarqués", icon: PackageIcon, path: "embedded" },
      { label: "Équipes", icon: UsersThreeIcon, path: "teamz", alsoTabs: ["live"] },
    ],
  },
  {
    key: "travail", label: "Travail", question: "Sur quoi", icon: BriefcaseIcon,
    items: [
      { label: "Missions", icon: KanbanIcon, path: "projects/all-projects" },
    ],
  },
  // Les trois ateliers (26/11/2026). Ils étaient trois lignes dans deux autres
  // sections ; chacun est maintenant une section à lui, et chacun s'ouvre sur
  // la même page de création : décrire ce qu'on veut à un agent, ou l'assembler
  // soi-même bloc à bloc.
  {
    key: "workflows", label: "Routines", question: "Ce qui s'exécute tout seul", icon: FlowArrowIcon,
    landing: "workflows",
    items: [
      { label: "Nouvelle routine", icon: MagicWandIcon, path: "workflows/new" },
      { label: "Toutes les routines", icon: FlowArrowIcon, path: "workflows", exclude: ["new"] },
    ],
  },
  {
    key: "outils", label: "Outils", question: "Ce que les agents peuvent faire", icon: PlugIcon,
    landing: "connectors",
    items: [
      { label: "Nouvel outil", icon: MagicWandIcon, path: "connectors/new" },
      { label: "Applications", icon: PlugsConnectedIcon, path: "connectors", exclude: ["new", "internal"] },
      { label: "Outils sur mesure", icon: WrenchIcon, path: "connectors/internal" },
    ],
  },
  {
    key: "pools", label: "Accès", question: "Ce qu'un agent a le droit d'atteindre", icon: StackIcon,
    landing: "pools",
    items: [
      /* « Nouveau set » a quitté la navigation (30/11/2026) : la page des sets
         porte déjà son bouton et sa tuile de création. */
      { label: "Profils d'accès", icon: StackIcon, path: "pools", exclude: ["new", "registre", "coherence"] },
      { label: "Registre", icon: ListChecksIcon, path: "pools/registre" },
      { label: "Cohérence", icon: ScalesIcon, path: "pools/coherence" },
    ],
  },
  {
    // « Connaissances » ne tient pas sous l'icône du rail (62 px) : le rail
    // dit « Mémoire », le panneau le titre entier.
    key: "memoire", label: "Mémoire", panelLabel: "Mémoire et connaissances",
    question: "Ce que les agents savent", icon: BrainIcon,
    items: [
      { label: "Graphe de connaissances", icon: ShareNetworkIcon, path: "memory/graph" },
      { label: "Base de connaissances", icon: DatabaseIcon, path: "memory/rag" },
    ],
  },
  {
    // Les postes où les agents travaillent (0304) : un compte Linux par agent.
    key: "machines", label: "Machines", question: "Où travaillent les agents", icon: DesktopTowerIcon,
    items: [
      { label: "Vue d'ensemble", icon: DesktopTowerIcon, path: "machines" },
      { label: "Activité", icon: PulseIcon, path: "machines/activite" },
      { label: "Fichiers", icon: FolderOpenIcon, path: "machines/fichiers" },
      { label: "Attributions", icon: ShareNetworkIcon, path: "machines/attributions" },
      { label: "Configuration", icon: SlidersHorizontalIcon, path: "machines/configuration" },
      { label: "Catalogue", icon: SquaresFourIcon, path: "machines/catalogue" },
    ],
  },
  {
    key: "pilotage", label: "Suivi", question: "Est-ce que ça marche", icon: GaugeIcon,
    items: [
      { label: "Tableaux de bord", icon: SquaresFourIcon, path: "dashboards" },
      { label: "Analyses", icon: ChartBarIcon, path: "projects/analytics" },
      { label: "Graphe du travail", icon: GraphIcon, path: "projects/workgraph" },
    ],
  },
  {
    key: "parametres", label: "Réglages", question: "Les réglages du service", icon: GearSixIcon,
    items: [
      { label: "Général", icon: SlidersIcon, path: "settings/general" },
      { label: "Navigation", icon: SquaresFourIcon, path: "settings/navigation" },
      { label: "Assistant", icon: SparkleIcon, path: "settings/assistant" },
      { label: "Agents", icon: RobotIcon, path: "settings/agents" },
      { label: "Équipes", icon: UsersThreeIcon, path: "settings/teams" },
      { label: "Discussions", icon: ChatsCircleIcon, path: "settings/rooms" },
      { label: "Zone de danger", icon: WarningIcon, path: "settings/danger" },
    ],
  },
];

/** Les sections du haut du rail ; les Paramètres vont en bas. */
export const MAIN_SECTIONS = SECTIONS.filter((s) => s.key !== "parametres");
export const SETTINGS_SECTION = SECTIONS.find((s) => s.key === "parametres")!;

const PILOTAGE_VIEWS = new Set(["analytics", "workgraph", "boards"]);
const ACCUEIL_VIEWS = new Set(["inbox", "stickies"]);

/** La section d'une page. `null` : une page hors sections (documentation). */
export function sectionOf(tab: string, sub?: string | null): SectionKey | null {
  switch (tab) {
    // La console est une page de l'Accueil, pas une section à elle.
    case "assistant":
      return "accueil";
    case "projects":
      if (!sub || ACCUEIL_VIEWS.has(sub)) return "accueil";
      if (PILOTAGE_VIEWS.has(sub)) return "pilotage";
      return "travail";
    case "agents": case "agent": case "agent-config": case "public": case "teamz": case "live": case "embedded":
      return "equipe";
    case "dashboards":
      return "pilotage";
    case "room":
      return "travail";
    case "workflows":
      return "workflows";
    case "connectors":
      return "outils";
    case "pools":
      return "pools";
    case "memory":
      return "memoire";
    case "machines":
      return "machines";
    case "settings":
      return "parametres";
    default:
      return null;
  }
}

/** La ligne allumée : même onglet, et même vue quand le chemin en porte une. */
export function itemActive(item: SectionItem, tab: string, sub?: string | null): boolean {
  const [t, s] = item.path.split("/");
  if (item.alsoTabs?.includes(tab)) return true;
  if (tab !== t) return false;
  if (item.exclude && sub && item.exclude.includes(sub)) return false;
  // « Nouvelle conversation » ne s'allume que sur le fil vierge : une fois une
  // conversation ouverte, c'est SA ligne qui est active, pas celle-ci.
  if (t === "assistant") return !sub;
  if (t === "settings") return (sub || "general") === s;
  if (t === "machines") return (sub ?? "") === (s ?? "");
  if (t === "projects") return s ? sub === s || (s === "analytics" && sub === "boards") : !sub;
  return !s || sub === s || (t === "memory" && !sub && s === "graph");
}

/** La dernière page ouverte dans chaque section : y revenir rouvre celle-là. */
export function lastInSection(dashboardId: string, key: SectionKey): string | null {
  try { return sessionStorage.getItem(`sd-section:${dashboardId}:${key}`); } catch { return null; }
}
export function rememberInSection(dashboardId: string, key: SectionKey, path: string): void {
  try { sessionStorage.setItem(`sd-section:${dashboardId}:${key}`, path); } catch { /* stockage bloqué */ }
}

// ── Le mode simple (lot 2, 16/12/2026) ──────────────────────────────────────
//
// Neuf sections et les Réglages, c'était neuf portes à comprendre avant de
// s'en servir. Par défaut, le rail n'en montre plus que quatre : Accueil,
// Agents, Travail (missions, discussions et routines) et Mémoire. Outils,
// Accès, Machines et Suivi passent sous « Atelier », une entrée du bas du rail
// qui les liste. Le mode expert rend le découpage complet. C'est un choix de
// chaque personne, gardé dans son navigateur : il ne change rien aux adresses.

export type NavMode = "simple" | "expert";

const NAV_MODE_KEY = "sd-nav-mode";
const NAV_MODE_EVENT = "sd-nav-mode";

function readNavMode(): NavMode {
  try { return localStorage.getItem(NAV_MODE_KEY) === "expert" ? "expert" : "simple"; } catch { return "simple"; }
}

export function useNavMode(): [NavMode, (m: NavMode) => void] {
  const [mode, setMode] = useState<NavMode>(readNavMode);
  useEffect(() => {
    const sync = () => setMode(readNavMode());
    window.addEventListener(NAV_MODE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(NAV_MODE_EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  const set = (m: NavMode) => {
    try { localStorage.setItem(NAV_MODE_KEY, m); } catch { /* stockage bloqué */ }
    window.dispatchEvent(new Event(NAV_MODE_EVENT));
  };
  return [mode, set];
}

/** Les sections que le mode simple range sous « Atelier ». */
export const ATELIER_KEYS: SectionKey[] = ["outils", "pools", "machines", "pilotage"];

export const ATELIER_SECTION: Section = {
  key: "atelier", label: "Atelier", question: "Outils, accès, machines et suivi", icon: ToolboxIcon,
  items: [],
};

const byKey = (k: SectionKey) => SECTIONS.find((s) => s.key === k)!;

/** Le Travail du mode simple porte aussi les routines. */
const SIMPLE_TRAVAIL: Section = {
  ...byKey("travail"),
  question: "Missions, discussions et routines",
  items: [
    ...byKey("travail").items,
    { label: "Routines", icon: FlowArrowIcon, path: "workflows" },
  ],
};

/** Les sections du haut du rail, selon le mode. */
export function railSections(mode: NavMode): Section[] {
  if (mode === "expert") return MAIN_SECTIONS;
  return [byKey("accueil"), byKey("equipe"), SIMPLE_TRAVAIL, byKey("memoire")];
}

/** Une section telle que le panneau la montre, selon le mode. */
export function sectionFor(mode: NavMode, key: SectionKey): Section {
  if (key === "atelier") return ATELIER_SECTION;
  if (mode === "simple" && key === "travail") return SIMPLE_TRAVAIL;
  return byKey(key) ?? SECTIONS[0];
}

/** Où se range une page dans le mode : la pastille allumée du rail, et la
 *  section que montre le panneau. Une page d'atelier allume « Atelier » et
 *  garde son propre panneau. */
export function placeFor(mode: NavMode, key: SectionKey | null): { rail: SectionKey | null; panel: SectionKey | null } {
  if (!key || mode === "expert") return { rail: key, panel: key };
  if (key === "workflows") return { rail: "travail", panel: "travail" };
  if (ATELIER_KEYS.includes(key)) return { rail: "atelier", panel: key };
  return { rail: key, panel: key };
}
