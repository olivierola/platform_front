import { cn } from "@/lib/utils";
import { TRACKER_ACTION_LABEL } from "@/features/tracker/IssueMissions";
import { actionPhrase } from "@/shared/action-rules";

/**
 * Une demande de validation, lisible (lot 2, 16/12/2026).
 *
 * La carte disait « Gmail : send email » et montrait le JSON de l'appel. Elle
 * dit maintenant en une phrase ce que l'agent veut faire (« Envoyer un e-mail
 * à paul@… avec Gmail »), montre l'aperçu de ce qui partira (l'e-mail, le
 * message, ou les champs modifiés), et se tranche en trois gestes :
 * Approuver, Modifier, Refuser. Laisser un agent agir seul se gagne ailleurs,
 * sur des réussites vérifiées (features/agent-solo).
 *
 * Ces fonctions lisent la ligne telle que `sd_collaborator_inbox` la donne :
 * `meta.action_kind` et `meta.payload`, celui-là même que l'exécution rejoue.
 */

/** Le minimum d'une demande : ce que la boîte et la page d'un agent ont en commun. */
export interface ApprovalLike {
  title: string | null;
  meta: Record<string, unknown> | null;
}

type Dict = Record<string, unknown>;

const kindOf = (a: ApprovalLike) => String(a.meta?.action_kind ?? "");
const payloadOf = (a: ApprovalLike) => ((a.meta?.payload ?? {}) as Dict);

/** Où vivent les arguments de l'action dans le payload : `args` pour une
 *  fonction, `params` pour tout le reste (approval-exec.ts). */
export function paramsKey(a: ApprovalLike): "args" | "params" {
  return kindOf(a) === "edge_function" ? "args" : "params";
}

export function approvalParams(a: ApprovalLike): Dict {
  const v = payloadOf(a)[paramsKey(a)];
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Dict) : {};
}

const words = (s: unknown) => String(s ?? "").replace(/[_.-]+/g, " ").trim().toLowerCase();
const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const brand = (s: unknown) => words(s).replace(/\b\w/g, (c) => c.toUpperCase());
const clip = (s: unknown, n: number) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

// Pas « email » seul : un contact CRM en porte un sans que rien ne parte.
const RECIPIENT_KEYS = ["to", "recipient_email", "recipient", "recipients", "email_to", "to_email"];
const SUBJECT_KEYS = ["subject", "title"];
const BODY_KEYS = ["body", "message_body", "html", "text", "content", "message", "markdown_text", "description"];
const WHERE_KEYS = ["channel", "channel_id", "channel_name", "conversation", "chat_id", "room", "thread_ts"];

function pick(p: Dict, keys: string[]): string | null {
  for (const k of keys) {
    const v = p[k];
    if (typeof v === "string" && v.trim()) return v;
    if (Array.isArray(v) && v.length && v.every((x) => typeof x === "string")) return (v as string[]).join(", ");
  }
  return null;
}

/** Ce que l'agent veut faire, en une phrase à l'infinitif. */
export function approvalSentence(a: ApprovalLike): string {
  const kind = kindOf(a);
  const p = payloadOf(a);
  const params = approvalParams(a);
  const to = pick(params, RECIPIENT_KEYS);
  const where = pick(params, WHERE_KEYS);
  const target = to ? ` à ${clip(to, 40)}` : where ? ` dans ${clip(where, 30)}` : "";

  if (kind === "tracker_write") {
    const label = TRACKER_ACTION_LABEL[String(p.action ?? "")];
    return capitalize(label ?? words(p.action)) || "Modifier le suivi";
  }
  if (kind === "crm_write") {
    const phrase = actionPhrase(String(p.action ?? ""));
    return phrase ? `${phrase} dans le CRM` : `CRM : ${words(p.action)}`;
  }
  if (kind === "composio_action" || kind === "connector_action") {
    const app = String(kind === "composio_action" ? p.toolkit ?? "" : p.provider ?? "");
    let action = String(kind === "composio_action" ? p.tool_slug ?? "" : p.action ?? "");
    // Les slugs Composio répètent leur application (GMAIL_SEND_EMAIL).
    if (app && action.toUpperCase().startsWith(`${app.toUpperCase()}_`)) action = action.slice(app.length + 1);
    const phrase = actionPhrase(action);
    return phrase ? `${phrase}${target} avec ${brand(app)}` : `${brand(app)} : ${words(action)}`;
  }
  if (kind === "custom_connector") {
    const phrase = actionPhrase(String(p.operation ?? ""));
    const base = phrase ? `${phrase} avec ${brand(p.connector_name)}` : `${brand(p.connector_name)} : ${words(p.operation)}`;
    return p.risk === "destructive" ? `${base} (irréversible)` : base;
  }
  if (kind === "edge_function") return `Lancer la fonction ${words(p.slug)}`;
  if (kind === "mcp_tool") return `Utiliser ${words(p.tool)} en production`;
  return capitalize(words(a.title)) || "Une action";
}

// ── L'aperçu ────────────────────────────────────────────────────────────────

export type ApprovalPreviewData =
  | { kind: "email"; to: string; subject: string | null; body: string | null; cc: string | null }
  | { kind: "message"; where: string | null; text: string }
  | { kind: "fields"; rows: Array<[string, string]> }
  | null;

const LABELS: Record<string, string> = {
  to: "Destinataire", recipient_email: "Destinataire", recipient: "Destinataire", recipients: "Destinataires",
  to_email: "Destinataire", email_to: "Destinataire", cc: "Copie", bcc: "Copie cachée", body: "Message",
  message_body: "Message", markdown_text: "Texte", channel_name: "Canal", channel_id: "Canal",
  name: "Nom", title: "Titre", subject: "Objet", description: "Description", text: "Texte",
  content: "Contenu", message: "Message", email: "E-mail", phone: "Téléphone", status: "Statut", state: "État",
  amount: "Montant", stage: "Étape", priority: "Priorité", due_date: "Échéance", start: "Début", end: "Fin",
  assignee: "Responsable", owner: "Responsable", company: "Entreprise", url: "Adresse", date: "Date",
  first_name: "Prénom", last_name: "Nom de famille", channel: "Canal", labels: "Étiquettes", query: "Requête",
};
export const fieldLabel = (k: string) => LABELS[k] ?? capitalize(words(k));

function show(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (Array.isArray(v) && v.every((x) => typeof x !== "object")) return v.join(", ");
  return null;
}

export function approvalPreview(a: ApprovalLike): ApprovalPreviewData {
  const params = approvalParams(a);
  const to = pick(params, RECIPIENT_KEYS);
  const subject = pick(params, ["subject"]);
  const body = pick(params, BODY_KEYS);
  if (to && (subject || body)) {
    return { kind: "email", to, subject, body, cc: pick(params, ["cc", "cc_emails"]) };
  }
  const where = pick(params, WHERE_KEYS);
  const text = pick(params, ["text", "message", "markdown_text", "content", "body"]);
  if (where && text) return { kind: "message", where, text };
  // Le reste : les champs simples, un niveau sous un objet imbriqué, sans les
  // identifiants techniques qui ne disent rien à une personne.
  const rows: Array<[string, string]> = [];
  const visit = (obj: Dict, prefix: string) => {
    for (const [k, v] of Object.entries(obj)) {
      if (/(^|_)(id|ids|uuid|hash|nonce|token)$/.test(k)) continue;
      const shown = show(v);
      if (shown != null) rows.push([prefix ? `${fieldLabel(prefix)} › ${fieldLabel(k)}` : fieldLabel(k), shown]);
      else if (!prefix && v && typeof v === "object" && !Array.isArray(v)) visit(v as Dict, k);
    }
  };
  visit(params, "");
  return rows.length ? { kind: "fields", rows: rows.slice(0, 12) } : null;
}

/** L'aperçu, en petit sur une carte ou en entier dans le panneau. */
export function ApprovalPreview({ data, compact = false }: { data: ApprovalPreviewData; compact?: boolean }) {
  if (!data) return null;
  const box = "rounded-md border border-border/70 bg-muted/30 text-12";
  if (data.kind === "email") {
    return (
      <div className={cn(box, "px-2.5 py-2")}>
        <p className="truncate text-muted-foreground">À <span className="text-foreground">{data.to}</span>{data.cc && !compact ? ` · Cc ${data.cc}` : ""}</p>
        {data.subject && <p className="mt-0.5 truncate font-medium text-foreground">{data.subject}</p>}
        {data.body && (
          <p className={cn("mt-1 whitespace-pre-line break-words text-muted-foreground", compact ? "line-clamp-2" : "max-h-72 overflow-y-auto")}>
            {stripHtml(data.body)}
          </p>
        )}
      </div>
    );
  }
  if (data.kind === "message") {
    return (
      <div className={cn(box, "px-2.5 py-2")}>
        <p className="truncate text-muted-foreground">Dans <span className="text-foreground">{data.where}</span></p>
        <p className={cn("mt-1 whitespace-pre-line break-words text-foreground", compact ? "line-clamp-2" : "max-h-72 overflow-y-auto")}>
          {data.text}
        </p>
      </div>
    );
  }
  const rows = compact ? data.rows.slice(0, 2) : data.rows;
  return (
    <dl className={cn(box, "grid grid-cols-[minmax(70px,auto)_1fr] gap-x-3 gap-y-1 px-2.5 py-2")}>
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="truncate text-muted-foreground">{k}</dt>
          <dd className={cn("min-w-0 break-words text-foreground", compact ? "truncate" : "whitespace-pre-line")}>{compact ? clip(v, 80) : v}</dd>
        </div>
      ))}
    </dl>
  );
}

function stripHtml(s: string): string {
  return /<[a-z][\s\S]*>/i.test(s) ? s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "").trim() : s;
}

// ── Modifier avant d'approuver ──────────────────────────────────────────────

/** Les champs qu'on peut corriger : ceux de premier niveau, texte, nombre ou
 *  oui/non. Le serveur (internal-agent-approve) refuse tout le reste. */
export function editableFields(a: ApprovalLike): string[] {
  const kind = kindOf(a);
  if (!kind || kind === "mcp_tool" || kind === "webhook") return [];
  const rank = (k: string) => {
    const i = FIELD_ORDER.indexOf(k);
    return i < 0 ? FIELD_ORDER.length : i;
  };
  return Object.entries(approvalParams(a))
    .filter(([k, v]) => !/(^|_)(id|ids|uuid|hash|nonce|token)$/.test(k) && !FORMAT_FLAGS.test(k)
      && ["string", "number", "boolean"].includes(typeof v))
    .map(([k]) => k)
    .sort((x, y) => rank(x) - rank(y));
}

/** Un e-mail se relit dans cet ordre : à qui, l'objet, puis le texte. */
const FIELD_ORDER = [...RECIPIENT_KEYS, "cc", "bcc", ...WHERE_KEYS, "subject", "title", "name", ...BODY_KEYS];
/** Les réglages de format ne se corrigent pas à la main. */
const FORMAT_FLAGS = /^(is_html|html|markdown|format|mime_type|content_type|parse_mode)$/;

export function ApprovalEditor({ fields, value, onChange }: {
  fields: string[];
  value: Dict;
  onChange: (next: Dict) => void;
}) {
  return (
    <div className="space-y-2.5">
      {fields.map((k) => {
        const v = value[k];
        const label = <span className="mb-1 block text-11 font-medium text-muted-foreground">{fieldLabel(k)}</span>;
        if (typeof v === "boolean") {
          return (
            <label key={k} className="flex items-center gap-2 text-13">
              <input type="checkbox" checked={v} onChange={(e) => onChange({ ...value, [k]: e.target.checked })} />
              {fieldLabel(k)}
            </label>
          );
        }
        const long = typeof v === "string" && (v.length > 80 || v.includes("\n"));
        const cls = "w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-13 focus:outline-none focus:ring-2 focus:ring-ring/20";
        return (
          <label key={k} className="block">
            {label}
            {long ? (
              <textarea rows={Math.min(10, Math.max(3, String(v).split("\n").length + 1))} value={String(v ?? "")}
                onChange={(e) => onChange({ ...value, [k]: e.target.value })} className={cn(cls, "resize-y")} />
            ) : (
              <input type={typeof v === "number" ? "number" : "text"} value={String(v ?? "")}
                onChange={(e) => onChange({ ...value, [k]: typeof v === "number" ? Number(e.target.value) : e.target.value })}
                className={cls} />
            )}
          </label>
        );
      })}
    </div>
  );
}

/** Ce qui a changé par rapport à la demande : seuls ces champs partent. */
export function changedParams(a: ApprovalLike, edited: Dict): Dict | null {
  const original = approvalParams(a);
  const diff: Dict = {};
  for (const [k, v] of Object.entries(edited)) if (original[k] !== v) diff[k] = v;
  return Object.keys(diff).length ? diff : null;
}
