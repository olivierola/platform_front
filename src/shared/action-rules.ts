// Les règles fixes d'une action : son niveau de risque, à qui elle s'adresse,
// combien elle engage, et si elle tient dans les limites qu'une personne a
// posées (0340). Aucun modèle ici : la même action donne toujours la même
// réponse, et un droit accordé tient même quand le jugement de Jev est coupé.
//
// Pur, sans dépendance : l'application affiche avec le même code ce que le
// moteur applique.

export type ActionLevel = 0 | 1 | 2 | 3;

export interface Bounds {
  per_day: number;
  from_hour: number;
  to_hour: number;
  weekdays_only: boolean;
  tz: string;
  recipients: { mode: "known" | "list" | "any"; list: string[] };
  max_amount: number | null;
  delay_minutes: number;
  review_one_in: number;
}

/** Ce que rend agent_right_check (0340). */
export interface RightCheck {
  id: string;
  level: number;
  state: "active" | "suspended" | "revoked" | "changed" | "expired";
  reason: string | null;
  bounds: Partial<Bounds>;
  used_today: number;
  known: string[] | null;
}

/** Réussites vérifiées avant d'agir seul : miroir de agent_right_needed (0340). */
export const NEEDED: Record<1 | 2, number> = { 1: 20, 2: 60 };

// ── Le niveau ────────────────────────────────────────────────────────────────

const wordsOf = (s: string) => String(s ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

const IRREVERSIBLE = /\b(DELETE|PURGE|DESTROY|DROP|WIPE|EMPTY|ERASE|PAY|PAYMENT|PAYMENTS|PAYOUT|REFUND|REFUNDS|CHARGE|TRANSFER|PURCHASE|BUY|SIGN|GRANT|REVOKE|PERMISSION|PERMISSIONS|TERMINATE|SHUTDOWN|DEPLOY|ROLLBACK)\b/;
const VISIBLE = /\b(SEND|REPLY|FORWARD|POST|PUBLISH|INVITE|SHARE|TWEET|MESSAGE|EMAIL|MAIL|SMS|CALL|NOTIFY|CANCEL|MERGE|CLOSE|SCHEDULE|SUBMIT)\b/;
/** Ce qui ne sort pas de chez nous et se défait. */
const INTERNAL = new Set(["tracker", "crm"]);

/**
 * Le niveau d'une écriture d'après son nom. `floor` : en dessous, jamais, quoi
 * qu'en dise le jugement. `level` : celui qu'on retient sans jugement ; une
 * écriture qu'on ne sait pas lire est supposée visible par un tiers.
 */
export function fixedLevel(tool: string, action: string, write: boolean): { level: ActionLevel; floor: ActionLevel } {
  if (!write) return { level: 0, floor: 0 };
  const a = wordsOf(action);
  const internal = INTERNAL.has(String(tool).toLowerCase());
  if (IRREVERSIBLE.test(a)) return { level: 3, floor: 3 };
  if (internal) return { level: 1, floor: 1 };
  if (/\bDRAFT\b/.test(a) && !/\b(SEND|PUBLISH)\b/.test(a)) return { level: 1, floor: 1 };
  if (VISIBLE.test(a)) return { level: 2, floor: 2 };
  return { level: 2, floor: 1 };
}

// ── À qui, combien ───────────────────────────────────────────────────────────

const RECIPIENT_KEY = /^(to|cc|bcc|recipients?|recipient_?(e?mail|id|name)s?|extra_?recipients|e?mails?|e?mail_?address(es)?|attendees?|invitees?|phone(_?number)?|channel(_?(id|name))?|chat_?id|repo(sitory)?(_?name)?|page_?id|calendar_?id)$/i;
const ADDRESS = /[^\s<>"',;:()]+@[^\s<>"',;:()]+/;

function people(v: unknown, out: Set<string>): void {
  if (typeof v === "string") {
    for (const part of v.split(/[,;]/)) {
      const one = (part.match(ADDRESS)?.[0] ?? part).trim().toLowerCase();
      if (one) out.add(one);
    }
  } else if (typeof v === "number") out.add(String(v));
  else if (Array.isArray(v)) for (const x of v) people(x, out);
  else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    people(o.email ?? o.address ?? o.id ?? o.name, out);
  }
}

/** À qui l'action s'adresse : adresses, canaux, dépôts. En minuscules, sans doublon. */
export function recipientsOf(params: Record<string, unknown> | null | undefined): string[] {
  const out = new Set<string>();
  const walk = (o: Record<string, unknown>, deep: boolean) => {
    for (const [k, v] of Object.entries(o)) {
      if (RECIPIENT_KEY.test(k)) people(v, out);
      else if (deep && v && typeof v === "object" && !Array.isArray(v)) walk(v as Record<string, unknown>, false);
    }
  };
  walk(params ?? {}, true);
  return [...out].slice(0, 200);
}

const num = (raw: string): number | null => {
  let s = raw.replace(/[\s\u00a0\u202f']/g, "");
  const comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
  // Le dernier séparateur suivi d'un ou deux chiffres est la virgule décimale ; les autres séparent les milliers.
  const cut = Math.max(comma, dot);
  const decimals = cut >= 0 && s.length - cut - 1 <= 2;
  s = decimals ? `${s.slice(0, cut).replace(/[.,]/g, "")}.${s.slice(cut + 1)}` : s.replace(/[.,]/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const MONEY = /(?:([€$£])\s?(\d[\d\s\u00a0\u202f.,']*)|(\d[\d\s\u00a0\u202f.,']*)\s?(?:€|\$|£|eur\b|euros?\b|usd\b|dollars?\b|fcfa\b|xaf\b|cad\b|chf\b))/gi;

/** Les montants qu'une action porte : ses champs de montant, et les sommes écrites dans son texte. */
export function amountsOf(params: Record<string, unknown> | null | undefined): number[] {
  const out: number[] = [];
  const walk = (v: unknown, key: string) => {
    if (typeof v === "number" && /amount|montant|total|price|prix/i.test(key)) out.push(v);
    else if (typeof v === "string") {
      if (/amount|montant|total|price|prix/i.test(key)) { const n = num(v.replace(/[^\d.,\s]/g, "").trim() || "x"); if (n != null) out.push(n); return; }
      for (const m of v.slice(0, 100_000).matchAll(MONEY)) { const n = num((m[2] ?? m[3] ?? "").replace(/[.,\s]+$/, "")); if (n != null) out.push(n); }
    } else if (Array.isArray(v)) for (const x of v) walk(x, key);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(params ?? {}, "");
  return out;
}

// ── Les limites ──────────────────────────────────────────────────────────────

function clock(now: Date, tz: string): { hour: number; weekend: boolean } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { hour: Number(get("hour")), weekend: ["Sat", "Sun"].includes(get("weekday")) };
}

/** « client@x.com », « @x.com » ou « x.com » : l'adresse exacte, ou tout le domaine. */
export function matchesRecipient(entry: string, who: string): boolean {
  const e = entry.trim().toLowerCase();
  if (e === who) return true;
  const domain = e.startsWith("@") ? e.slice(1) : !e.includes("@") && e.includes(".") && !e.includes("/") ? e : null;
  return !!domain && who.endsWith(`@${domain}`);
}

export interface ActionFacts { level: number; recipients: string[]; amounts: number[]; now?: Date }

/** Ce qui sort des limites, en phrases courtes. Vide : l'agent peut finir seul. */
export function outOfBounds(right: RightCheck, f: ActionFacts): string[] {
  const b = right.bounds;
  const out: string[] = [];
  if (f.level >= 3) return ["elle est irréversible"];
  if (f.level > right.level) out.push("elle a plus d'effet que d'habitude");
  const day = b.per_day ?? 20;
  if (right.used_today >= day) out.push(`il en a déjà fait ${right.used_today} aujourd'hui`);
  const at = clock(f.now ?? new Date(), b.tz || "Europe/Paris");
  if (at.hour < (b.from_hour ?? 0) || at.hour >= (b.to_hour ?? 24)) out.push(`il est hors de ses horaires (${b.from_hour ?? 0} h à ${b.to_hour ?? 24} h)`);
  if (b.weekdays_only && at.weekend) out.push("c'est le week-end");
  const mode = b.recipients?.mode ?? (right.level >= 2 ? "known" : "any");
  if (mode !== "any") {
    const allowed = mode === "known" ? right.known ?? [] : b.recipients?.list ?? [];
    if (!f.recipients.length) { if (f.level >= 2) out.push("on ne sait pas à qui elle s'adresse"); }
    else {
      const strangers = f.recipients.filter((r) => !allowed.some((e) => matchesRecipient(e, r)));
      if (strangers.length) out.push(`destinataire nouveau : ${strangers.slice(0, 3).join(", ")}${strangers.length > 3 ? "…" : ""}`);
    }
  }
  if (b.max_amount != null) {
    const top = Math.max(0, ...f.amounts);
    if (top > b.max_amount) out.push(`montant de ${top.toLocaleString("fr-FR")}, au-dessus de ${b.max_amount.toLocaleString("fr-FR")}`);
  }
  return out;
}

const PLACEHOLDER = /\{\{[^}]*\}\}|\$\{[^}]*\}|\[(?:nom|pr[ée]nom|name|first ?name|date|montant|amount|soci[ée]t[ée]|company|lien|link|ins[ée]rer|insert|[àa] compl[ée]ter|votre|your)[^\]]*\]|<(?:nom|name|email|date)>|lorem ipsum|\bTODO\b|\bXXX+\b/i;

/** Ce qui ne doit pas partir : un texte à trous, une adresse fausse, un message vide. */
export function unfinished(params: Record<string, unknown> | null | undefined, recipients: string[]): string[] {
  const out: string[] = [];
  const texts: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") texts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(params ?? {});
  const hole = texts.map((t) => t.match(PLACEHOLDER)?.[0]).find(Boolean);
  if (hole) out.push(`le texte n'est pas fini (« ${hole.slice(0, 40)} »)`);
  const bad = recipients.filter((r) => r.includes("@") && !/^[^\s@]+@[^\s@]+\.[a-z0-9-]{2,}$/i.test(r));
  if (bad.length) out.push(`adresse invalide : ${bad[0]}`);
  const p = (params ?? {}) as Record<string, unknown>;
  if ("subject" in p && !String(p.subject ?? "").trim()) out.push("l'objet est vide");
  return out;
}

// ── Les mots ─────────────────────────────────────────────────────────────────

export type ActionKind =
  | "edge_function" | "webhook" | "connector_action" | "composio_action" | "crm_write" | "tracker_write" | "custom_connector" | "mcp_tool" | "plan" | "remote_tool";

const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});

/** Les arguments d'une action, où qu'ils soient dans sa demande. */
export const paramsOf = (kind: string, payload: Record<string, unknown>): Record<string, unknown> =>
  kind === "edge_function" || kind === "webhook" ? obj(payload.args) : kind === "custom_connector" ? { ...obj(payload.params), ...obj(payload.raw) } : obj(payload.params);

/** L'outil et l'action, tels que les droits les reconnaissent. Nul : cette action ne se confie ni ne se relit. */
export function identityOf(kind: string, toolName: string, payload: Record<string, unknown>): { tool: string; action: string } | null {
  switch (kind) {
    case "composio_action": return { tool: s(payload.toolkit), action: s(payload.tool_slug) };
    case "connector_action": return { tool: s(payload.provider), action: s(payload.action) };
    case "crm_write": return { tool: "crm", action: s(payload.action) };
    case "tracker_write": return { tool: "tracker", action: s(payload.action) };
    // Une automatisation enchaîne ce qu'elle veut, une génération de code aussi : la lancer ne prouve rien sur la suivante.
    case "edge_function": return ["run-workflow", "vibe-code"].includes(s(payload.slug)) ? null : { tool: toolName, action: s(payload.slug) };
    case "custom_connector": return { tool: toolName, action: s(payload.operation) };
    case "webhook": return { tool: toolName, action: s(payload.method) || "POST" };
    default: return null;
  }
}

const VERB: Record<string, string> = {
  send: "Envoyer", create: "Créer", add: "Ajouter", insert: "Ajouter", update: "Modifier", edit: "Modifier",
  patch: "Modifier", upsert: "Enregistrer", delete: "Supprimer", remove: "Supprimer", post: "Publier",
  reply: "Répondre à", forward: "Transférer", move: "Déplacer", archive: "Archiver", upload: "Déposer",
  schedule: "Planifier", invite: "Inviter", assign: "Attribuer", close: "Fermer", merge: "Fusionner",
  publish: "Publier", share: "Partager", cancel: "Annuler", pay: "Payer", refund: "Rembourser", charge: "Débiter", void: "Annuler",
};
const NOUN: Record<string, string> = {
  email: "un e-mail", emails: "des e-mails", mail: "un e-mail", message: "un message", messages: "des messages",
  event: "un événement", meeting: "une réunion", issue: "un ticket", ticket: "un ticket", contact: "un contact",
  contacts: "des contacts", deal: "une affaire", lead: "un prospect", company: "une entreprise", file: "un fichier",
  page: "une page", task: "une tâche", row: "une ligne", rows: "des lignes", comment: "un commentaire",
  document: "un document", draft: "un brouillon", channel: "un canal", record: "une fiche", note: "une note",
  invoice: "une facture", payment: "un paiement", user: "un utilisateur", folder: "un dossier", post: "une publication",
  reaction: "une réaction", label: "une étiquette", pull: "une demande de fusion", branch: "une branche",
};

/** « send_email » → « Envoyer un e-mail », sinon null. */
export function actionPhrase(action: string): string | null {
  const w = String(action ?? "").toLowerCase().split(/[^a-z0-9]+/).join(" ").split(" ").filter(Boolean);
  const verb = VERB[w[0] ?? ""];
  if (!verb) return null;
  const noun = w.slice(1).map((x) => NOUN[x]).find(Boolean);
  return noun ? `${verb} ${noun}` : verb === "Répondre à" ? "Répondre" : `${verb} ${w.slice(1).join(" ")}`.trim();
}

const TRACKER: Record<string, string> = {
  create_work_item: "Créer une tâche", update_work_item: "Modifier une tâche", comment: "Commenter une tâche",
  plan_work_item: "Planifier une tâche", break_down: "Découper une tâche", create_cycle: "Créer un cycle", create_module: "Créer un module",
  create_asset: "Ajouter une ressource", attach_asset: "Joindre une ressource", assign_self: "Prendre une tâche", unassign_self: "Rendre une tâche",
};

/** Une action en clair : « Envoyer un e-mail », « Modifier une tâche », « Rembourser (Stripe) ». */
export function actionName(tool: string, action: string): string {
  const t = String(tool ?? "").toLowerCase();
  if (t === "send_email") return "Envoyer un e-mail";
  if (t === "tracker") return TRACKER[action] ?? `Suivi : ${action.replace(/_/g, " ")}`;
  const app = t.replace(/^(ext|call|tool|use)_/, "").replace(/[_-]+/g, " ").trim();
  const verb = wordsOf(action).toLowerCase().replace(new RegExp(`^${app.replace(/[^a-z0-9 ]/g, "")} `), "").trim();
  if (t === "gmail" && /^(send e?mail|send draft)$/.test(verb)) return "Envoyer un e-mail (Gmail)";
  if (t === "gmail" && /reply/.test(verb)) return "Répondre à un e-mail (Gmail)";
  const name = `${app.charAt(0).toUpperCase()}${app.slice(1)}`;
  const phrase = actionPhrase(verb);
  return phrase ? `${phrase} (${t === "crm" ? "CRM" : name})` : `${t === "crm" ? "CRM" : name} : ${verb || action}`;
}

/** Ce qu'une action a fait, en une ligne. */
export function describeAction(kind: string, toolName: string, payload: Record<string, unknown>): string {
  const id = identityOf(kind, toolName, payload);
  const p = paramsOf(kind, payload);
  const name = id ? actionName(id.tool, id.action) : toolName;
  const who = recipientsOf(p);
  const what = s(p.subject ?? p.name ?? p.title ?? p.summary ?? "").slice(0, 90);
  return `${name}${what ? ` « ${what} »` : ""}${who.length ? `, à ${who.slice(0, 3).join(", ")}${who.length > 3 ? "…" : ""}` : ""}`;
}
