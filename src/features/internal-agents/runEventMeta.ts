// Shared presentation helpers for agent run events — used by the live
// RunTimeline (chat) and the Artifacts tab. One place so the "what does this
// tool call mean to a human" logic stays consistent everywhere.
import type React from "react";
import { createElement } from "react";
import {
  GlobeIcon as Globe,
  MagnifyingGlassIcon as Search,
  FileTextIcon as FileText,
  TerminalWindowIcon as TerminalSquare,
  PackageIcon as Package,
  BrainIcon as Brain,
  TargetIcon as Target,
  ChatsIcon as MessagesSquare,
  TreeViewIcon as ListTree,
  EnvelopeSimpleIcon as Mail,
  CpuIcon as Cpu,
  DownloadSimpleIcon as Download,
  FolderIcon as FolderCog,
} from "@phosphor-icons/react";

// Hybrid namespaces execution tools (runner_* / sandbox_*). The world a call ran
// in, or null for un-namespaced tools (single-world agents / non-execution tools).
export function toolEnv(tool: string): "runner" | "sandbox" | null {
  if (tool.startsWith("runner_")) return "runner";
  if (tool.startsWith("sandbox_")) return "sandbox";
  return null;
}

// Strip the world prefix so the summary/icon logic matches on the base tool —
// except the sandbox's own descriptive tools (sandbox_browser / sandbox_env),
// which are their own switch cases and must keep their full name.
function baseTool(tool: string): string {
  if (tool.startsWith("runner_")) return tool.slice("runner_".length);
  if (tool.startsWith("sandbox_")) {
    const rest = tool.slice("sandbox_".length);
    return rest === "browser" || rest === "env" ? tool : rest;
  }
  return tool;
}

// Ce que fait un appel d'outil, en une phrase française au présent, comme on
// le dirait d'un collègue : « Cherche « tarifs 2027 » sur le web », « Lit la
// page example.com », « Envoie un e-mail à paul@… ». (Lot 2, 16/12/2026 : les
// étapes se lisaient en anglais technique, « $ npm i », « Write → a.md ».)
// Le détail brut reste dans la ligne dépliée de l'outil.
const clip = (s: unknown, n = 48) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const quoted = (s: unknown, n = 48) => {
  const t = clip(s, n);
  return t ? `« ${t} »` : "";
};
const host = (u: unknown) => {
  try { return new URL(String(u)).host.replace(/^www\./, ""); } catch { return clip(u, 40); }
};
const fileName = (f: unknown) => String(f ?? "").split("/").filter(Boolean).pop() ?? "";
const brand = (slug: string) => slug.replace(/[_-]+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());

/** Les verbes et les objets les plus courants d'une action d'application
 *  (GMAIL_SEND_EMAIL, slack_post_message…), pour « Envoie un e-mail avec Gmail ». */
const APP_VERB: Record<string, string> = {
  send: "Envoie", create: "Crée", add: "Ajoute", update: "Met à jour", edit: "Modifie", patch: "Modifie",
  delete: "Supprime", remove: "Supprime", get: "Lit", fetch: "Lit", read: "Lit", list: "Liste",
  search: "Cherche", find: "Cherche", query: "Interroge", reply: "Répond à", post: "Publie",
  upload: "Dépose", move: "Déplace", archive: "Archive", schedule: "Planifie", invite: "Invite",
};
const APP_NOUN: Record<string, string> = {
  email: "un e-mail", emails: "des e-mails", mail: "un e-mail", message: "un message", messages: "des messages",
  event: "un événement", events: "des événements", meeting: "une réunion", issue: "un ticket", issues: "des tickets",
  ticket: "un ticket", tickets: "des tickets", contact: "un contact", contacts: "des contacts", deal: "une affaire",
  deals: "des affaires", lead: "un prospect", leads: "des prospects", file: "un fichier", files: "des fichiers",
  page: "une page", pages: "des pages", task: "une tâche", tasks: "des tâches", row: "une ligne", rows: "des lignes",
  comment: "un commentaire", comments: "des commentaires", document: "un document", documents: "des documents",
  draft: "un brouillon", drafts: "des brouillons", channel: "un canal", channels: "des canaux", record: "une fiche",
  records: "des fiches", note: "une note", notes: "des notes", invoice: "une facture", invoices: "des factures",
  user: "un utilisateur", users: "des utilisateurs", folder: "un dossier", sheet: "une feuille", spreadsheet: "un tableur",
};

function appSentence(toolkit: string, action: string): string {
  const words = action.toLowerCase().split(/[_\s-]+/).filter(Boolean);
  const verb = APP_VERB[words[0] ?? ""];
  const noun = words.slice(1).map((w) => APP_NOUN[w]).find(Boolean);
  const app = brand(toolkit);
  return verb && noun ? `${verb} ${noun} avec ${app}` : `Utilise ${app}`;
}

/** La phrase d'un appel d'outil. */
export function toolSummary(tool: string, args: any): string {
  const a = args ?? {};
  switch (baseTool(tool)) {
    case "shell_exec": return a.command ? `Exécute ${quoted(a.command, 40)}` : "Exécute une commande";
    case "python_exec": return "Exécute un script Python";
    case "nodejs_exec": return "Exécute un script Node";
    case "jupyter_exec": return "Calcule dans un carnet";
    case "file_write": return `Écrit ${fileName(a.file) || "un fichier"}`;
    case "file_read": return `Lit ${fileName(a.file) || "un fichier"}`;
    case "file_edit": return `Modifie ${fileName(a.file) || "un fichier"}`;
    case "list_files": return "Parcourt ses fichiers";
    case "file_search": return a.grep ? `Cherche ${quoted(a.grep, 35)} dans ses fichiers` : "Cherche des fichiers";
    case "manage_files": return "Range ses fichiers";
    case "download_file": return a.url ? `Télécharge un fichier depuis ${host(a.url)}` : "Télécharge un fichier";
    case "run_background": return "Lance une tâche de fond";
    case "list_processes": case "machine_info": return "Vérifie son poste de travail";
    case "process_logs": return "Lit le journal d'une tâche de fond";
    case "process_stop": return "Arrête une tâche de fond";
    case "sandbox_browser": case "browse_web": case "user_browser":
      return a.url ? `Ouvre ${host(a.url)}` : "Navigue sur le web";
    case "sandbox_env": return "Prépare son environnement";
    case "http_get": case "http_request": case "read_url": return a.url ? `Lit la page ${host(a.url)}` : "Lit une page web";
    case "web_search": return a.query ? `Cherche ${quoted(a.query)} sur le web` : "Cherche sur le web";
    case "deep_research": return a.query ? `Fait une recherche approfondie : ${quoted(a.query)}` : "Fait une recherche approfondie";
    case "search_knowledge": return a.query ? `Consulte la base de connaissances : ${quoted(a.query)}` : "Consulte la base de connaissances";
    case "search_context": case "search_history": case "search_past_work": case "recall_findings":
      return "Relit le travail déjà fait";
    case "query_table": return a.table ? `Interroge la table ${clip(a.table, 30)}` : "Interroge une table";
    case "create_deliverable": return a.name ? `Prépare le livrable ${quoted(a.name)}` : "Prépare un livrable";
    case "create_artifact": case "update_artifact": case "add_block": case "report_section": return "Rédige le document";
    case "update_todos": return "Met à jour son plan";
    case "update_plan_step": return "Avance dans son plan";
    case "use_skill": return a.slug ? `Applique la compétence ${clip(a.slug, 30)}` : "Applique une compétence";
    case "load_toolset": case "need_tools": return "Charge les outils dont il a besoin";
    case "create_task": return a.title ? `Crée la tâche ${quoted(a.title)}` : "Crée une tâche";
    case "create_mission": return a.title ? `Crée la mission ${quoted(a.title)}` : "Crée une mission";
    case "propose_mission": return a.title ? `Propose la mission ${quoted(a.title)}` : "Propose une mission";
    case "delegate_mission": return a.title ? `Confie ${quoted(a.title)} à un autre agent` : "Confie du travail à un autre agent";
    case "spawn_parallel_agents": return "Répartit le travail entre plusieurs agents";
    case "send_message_to_agent": return "Écrit à un autre agent";
    case "save_memory": return "Retient une information";
    case "search_memory": return a.query ? `Se souvient de ${quoted(a.query)}` : "Fouille sa mémoire";
    case "team_memory": return "Consulte la mémoire de l'équipe";
    case "ask_user": return "Pose une question";
    case "say": return "Donne des nouvelles";
    case "send_email": return a.to ? `Envoie un e-mail à ${clip(a.to, 40)}` : "Envoie un e-mail";
    case "render_ui": return "Prépare un affichage";
    case "vibe_code": return "Écrit du code";
    case "create_workflow": return "Crée une routine";
    default: {
      // Une application : use_<slug>, mcp_<serveur>_<outil>, ou un slug
      // Composio en majuscules qui répète son application (GMAIL_SEND_EMAIL).
      const t = baseTool(tool);
      if (t.startsWith("use_")) return `Utilise ${brand(t.slice(4))}`;
      if (t.startsWith("mcp_")) return `Utilise ${brand(t.slice(4).split("_")[0] ?? "un serveur")}`;
      const m = t.match(/^([A-Z0-9]+)_([A-Z0-9_]+)$/);
      if (m) return appSentence(m[1], m[2]);
      return `Utilise l'outil ${t.replace(/_/g, " ")}`;
    }
  }
}

// Icon component (not JSX — this is a .ts module) per tool family.
export function toolIcon(toolName: string): React.ReactNode {
  const cls = { className: "h-3.5 w-3.5" };
  const tool = baseTool(toolName);
  if (tool.includes("browser") || tool === "browse_web" || tool === "http_get" || tool === "read_url") return createElement(Globe, cls);
  if (tool === "download_file") return createElement(Download, cls);
  if (tool === "manage_files") return createElement(FolderCog, cls);
  if (tool.includes("process") || tool === "run_background" || tool === "list_processes" || tool === "machine_info") return createElement(Cpu, cls);
  if (tool.includes("search") || tool === "deep_research") return createElement(Search, cls);
  if (tool.includes("file") || tool === "list_files") return createElement(FileText, cls);
  if (tool.includes("python") || tool.includes("nodejs") || tool.includes("shell") || tool.includes("jupyter")) return createElement(TerminalSquare, cls);
  if (tool === "create_deliverable") return createElement(Package, cls);
  if (tool.includes("memory")) return createElement(Brain, cls);
  if (tool.includes("mission") || tool === "create_task") return createElement(Target, cls);
  if (tool === "send_message_to_agent" || tool === "ask_user") return createElement(MessagesSquare, cls);
  if (tool === "update_todos" || tool === "update_plan_step") return createElement(ListTree, cls);
  if (tool === "send_email") return createElement(Mail, cls);
  return createElement(TerminalSquare, cls);
}

export interface RunTodo {
  id: string;
  title: string;
  status: "pending" | "active" | "done" | "blocked";
  /** Id of the parent task when this item is a subtask (recursive decomposition). */
  parent_id?: string;
  note?: string;
}

export interface RunEventRow {
  id: string;
  run_id: string;
  kind: string;
  payload: any;
  created_at: string;
}

// ── Tool → category, for the ToolCallsSection rows ──────────────────────────
// The category drives the icon, so it has to name the thing a human would
// recognise: for an integration that is the connector slug (→ its real logo),
// for everything else the capability family. The runtime encodes the first
// case in the tool name — `use_<slug>` for connectors and Composio toolkits,
// `mcp_<server>_<tool>` for MCP servers (see slugToToolName /
// buildInternalToolset in _shared/internal-agent-tools.ts).
const FAMILY_BY_TOOL: Array<[RegExp, string]> = [
  [/^(browse_web|http_get|http_request|read_url|user_browser|sandbox_browser)$/, "web"],
  [/^(web_search|deep_research|search_knowledge|search_context|search_history|search_past_work|recall_findings)$/, "search"],
  [/^(file_|list_files|manage_files|download_file)/, "files"],
  [/^(shell_exec|python_exec|nodejs_exec|jupyter_exec|run_background|list_processes|process_|machine_info|sandbox_env)/, "execution"],
  [/^(create_deliverable|create_artifact|update_artifact|read_artifact|list_artifacts|publish_artifact|add_block|report_section)$/, "artifacts"],
  [/memory$/, "memory"],
  [/^(create_mission|list_missions|move_mission|delegate_mission|propose_mission|create_task)$/, "missions"],
  [/^(spawn_parallel_agents|create_agent|list_team_agents|send_message_to_agent)$/, "handoff"],
  [/^(ask_user|say)$/, "messaging"],
  // Guider quelqu'un dans SON écran n'est ni du web ni de la messagerie : la
  // timeline doit distinguer « le collaborateur a cliqué » de « l'agent a montré ».
  [/^(guide_user|training)$/, "training"],
  [/^(update_todos|update_plan_step|use_skill|read_skill_file|load_toolset|need_tools)$/, "planning"],
  [/^send_email$/, "email"],
  [/^(query_table|crm|support_desk|policy_audit|lead_sense|list_connectors|list_assets)$/, "data"],
  [/^(security_scan|pentest_scope|sentinel)$/, "security"],
  [/^(testing|simulation)$/, "testing"],
  [/^(render_ui|vibe_code|create_workflow)$/, "generation"],
];

/** Category for one tool call: a connector slug when there is one, else the
 *  capability family. Falls back to "general" rather than to the tool name,
 *  so unknown tools group instead of each claiming their own icon. */
export function toolCategory(toolName: string): string {
  if (toolName.startsWith("mcp_")) {
    // mcp_<server>_<tool> — the server is the integration worth showing.
    return toolName.slice(4).split("_")[0] || "integration";
  }
  const t = baseTool(toolName);
  if (t.startsWith("use_")) {
    // Tool names normalise every separator to "_", but connector slugs are
    // kebab-case ("google-calendar", "linkedin-talent"), which is what the
    // logo lookup keys on — so try the hyphenated form first.
    const raw = t.slice(4);
    return raw.replace(/_/g, "-");
  }
  for (const [re, family] of FAMILY_BY_TOOL) if (re.test(t)) return family;
  return "general";
}

// ── Tool → thinking-orb state ───────────────────────────────────────────────
// The live orb (thinking-orbs) shows *what kind* of work the agent is doing,
// so it keys on the same families as the tool rows. Each family picks the
// animation whose metaphor matches: a scanning globe for search, a wiring
// constellation for integrations, plaited strands for multi-agent work…
export type AgentOrbState =
  | "working" | "searching" | "solving" | "listening" | "connecting"
  | "weaving" | "composing" | "breathing" | "shaping";

const ORB_BY_FAMILY: Record<string, AgentOrbState> = {
  search: "searching",
  web: "searching",
  execution: "solving",
  security: "solving",
  testing: "solving",
  files: "working",
  artifacts: "composing",
  generation: "composing",
  email: "composing",
  planning: "shaping",
  missions: "shaping",
  handoff: "weaving",
  memory: "weaving",
  messaging: "listening",
  training: "listening",
  data: "connecting",
  general: "working",
};

/** Orb animation for one tool call. Connector / MCP calls (anything that isn't
 *  a known capability family) are the agent reaching out to another system. */
export function orbStateForTool(toolName: string): AgentOrbState {
  const cat = toolCategory(toolName);
  return ORB_BY_FAMILY[cat] ?? "connecting";
}

/** Orb animation for a run, from its status and the latest meaningful event. */
export function orbStateForRun(
  status: string | null | undefined,
  last: { kind: string; payload: any } | null | undefined,
): AgentOrbState {
  if (status === "awaiting_input" || status === "paused") return "listening";
  if (status === "queued" || !last) return "breathing";
  if (last.kind === "question") return "listening";
  // A controller iteration that isn't business-as-usual = the agent is
  // re-checking its work or replanning.
  if (last.kind === "loop") return last.payload?.action && last.payload.action !== "continue" ? "solving" : "shaping";
  if (last.kind === "todos") return "shaping";
  if (last.kind === "tool_call") return orbStateForTool(String(last.payload?.tool ?? last.payload?.name ?? ""));
  return "working";
}

/** Short French verb for the state, for the one-word "collaborateur is …" labels. */
export const ORB_STATE_LABEL: Record<AgentOrbState, string> = {
  working: "travaille…",
  searching: "recherche…",
  solving: "résout…",
  listening: "attend votre réponse…",
  connecting: "se connecte…",
  weaving: "coordonne…",
  composing: "rédige…",
  breathing: "réfléchit…",
  shaping: "planifie…",
};

/** Execution-world tools carry no brand; label them by the world they ran in
 *  so the row still says something true. */
export function toolIntegrationName(toolName: string): string | undefined {
  const env = toolEnv(toolName);
  if (env) return env === "runner" ? "Runner" : "Bac à sable";
  if (toolName.startsWith("mcp_")) return `MCP · ${toolName.slice(4).split("_")[0]}`;
  return undefined;
}
