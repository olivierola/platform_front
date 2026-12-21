import { useMemo, useState, type ReactNode } from "react";
import {
  CaretDownIcon, CheckIcon, ClockIcon, CopyIcon, LightningIcon, SealCheckIcon, SparkleIcon,
} from "@phosphor-icons/react";
import { AgentIdentity } from "@/components/AgentIdentity";
import { cn } from "@/lib/utils";
import { TeamConstellation } from "./TeamConstellation";
import { PlugChip, QualityRing } from "./ui";
import {
  composeMemberPrompt, describeCron, lintBlueprint, useAppLogos,
  type BlueprintLint, type TeamBlueprint, type TeamzMember,
} from "./api";
import "./teamz.css";

const TOOL_LABEL: Record<string, string> = {
  web_search: "Recherche web", web_fetch: "Lecture de pages", rag_search: "Base de connaissances", tracker: "Suivi",
  edge_function: "Fonction", vibe_code: "Code", testing: "Tests", security_scan: "Analyse de sécurité",
  simulation: "Simulation", support: "Support", leads: "Prospects", soc: "SOC", governance: "Gouvernance",
};

const SECTION = "mb-2.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground";

/** Un plan d'équipe, lisible et vérifiable : le flux entre les agents se
 *  raconte, et ce que chaque agent recevra comme prompt système est affiché
 *  tel quel, avec son score. */
export function TeamBlueprintView({ blueprint, lint, connected, compact = false, refined = [] }: {
  blueprint: TeamBlueprint;
  lint?: BlueprintLint;
  connected?: Set<string>;
  compact?: boolean;
  refined?: string[];
}) {
  const quality = useMemo(() => lint ?? lintBlueprint(blueprint), [lint, blueprint]);
  const logos = useAppLogos();
  const [focus, setFocus] = useState<string | null>(null);
  const nameOf = (k: string) => blueprint.members.find((m) => m.key === k)?.name ?? k;
  const teamCtx = useMemo(() => ({
    name: blueprint.name, mission: blueprint.mission, playbook: blueprint.playbook,
    members: blueprint.members, links: blueprint.links,
  }), [blueprint]);
  const nodes = useMemo(() => blueprint.members.map((m) => ({ id: m.key, name: m.name, accent: m.accent, lead: m.lead, role: shortRole(m.role) })), [blueprint.members]);
  const edges = useMemo(() => blueprint.links.map((l) => ({ from: l.from, to: l.to, kind: l.kind, when: l.when })), [blueprint.links]);
  const routines = blueprint.routines.length;

  return (
    <div className="min-w-0 space-y-6" style={{ ["--tz-accent" as string]: blueprint.accent }}>
      {/* L'en-tête : qui, pour quoi, et la qualité du plan. */}
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-border bg-card text-[22px]">
          {blueprint.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[18px] font-semibold tracking-tight">{blueprint.name}</h3>
          <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">{blueprint.mission}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
            <Fact n={blueprint.members.length} one="agent" many="agents" />
            <Fact n={blueprint.links.length} one="lien" many="liens" />
            <Fact n={routines} one="routine" many="routines" />
            {blueprint.hours_saved_per_week > 0 && <span title="Estimation déclarée par le modèle d'équipe">≈ {blueprint.hours_saved_per_week} h gagnées / semaine</span>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center">
          <QualityRing score={quality.score} size={46} />
          <span className="mt-1 text-[10.5px] text-muted-foreground">qualité</span>
        </div>
      </div>

      {/* Le flux : raconté lien par lien, et relié aux lignes des agents. */}
      <div className="overflow-hidden rounded-2xl border border-border bg-secondary/25">
        <TeamConstellation
          nodes={nodes}
          edges={edges}
          accent={blueprint.accent}
          height={compact ? 260 : 330}
          story
          detailed
          focus={focus}
          onFocusChange={setFocus}
        />
      </div>

      {!compact && blueprint.outcomes.length > 0 && (
        <section>
          <div className={SECTION}>Ce qu'elle apporte</div>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {blueprint.outcomes.map((o) => (
              <li key={o} className="flex min-w-0 items-start gap-2 text-[13px] leading-snug">
                <SealCheckIcon className="mt-0.5 h-4 w-4 shrink-0" weight="fill" style={{ color: blueprint.accent }} />
                <span className="min-w-0">{o}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className={SECTION}>Les agents</div>
        <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border bg-card">
          {blueprint.members.map((m) => (
            <MemberRow
              key={m.key} member={m} prompt={composeMemberPrompt(teamCtx, m)}
              score={quality.members.find((x) => x.key === m.key)?.score ?? 0}
              issues={quality.members.find((x) => x.key === m.key)?.issues ?? []}
              refined={refined.includes(m.name)}
              accent={blueprint.accent}
              logos={logos}
              focused={focus === m.key}
              onHover={setFocus}
            />
          ))}
        </div>
        {quality.team.length > 0 && (
          <p className="mt-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-800 dark:text-amber-200">
            À surveiller : {quality.team.join(" · ")}
          </p>
        )}
      </section>

      <div className="grid gap-6 sm:grid-cols-2">
        <section>
          <div className={SECTION}>Apps à brancher</div>
          {blueprint.plugs.length === 0
            ? <span className="text-[12.5px] text-muted-foreground">Aucune</span>
            : (
              <div className="flex flex-wrap gap-1.5">
                {blueprint.plugs.map((p) => (
                  <PlugChip key={p.slug} name={logos.get(p.slug)?.name ?? p.name} logo={logos.get(p.slug)?.logo} required={p.required} connected={connected?.has(p.slug)} title={p.why} />
                ))}
              </div>
            )}
        </section>
        <section>
          <div className={SECTION}>Routines</div>
          {routines === 0 && <span className="text-[12.5px] text-muted-foreground">Aucune</span>}
          <ul className="space-y-2.5">
            {blueprint.routines.map((r) => (
              <li key={r.label} className="flex items-start gap-2.5">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground">
                  <ClockIcon className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium leading-snug">{r.label}</span>
                  <span className="block text-[12px] text-muted-foreground">{nameOf(r.owner).split(" · ")[0]} · {describeCron(r.cron)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {!compact && blueprint.playbook.length > 0 && (
        <section>
          <div className={SECTION}>Règles de l'équipe</div>
          <ol className="space-y-1.5">
            {blueprint.playbook.map((r, i) => (
              <li key={r} className="flex items-start gap-2.5 text-[13px] leading-snug">
                <span className="mt-px w-4 shrink-0 text-right text-[11.5px] tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="min-w-0">{r}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function Fact({ n, one, many }: { n: number; one: string; many: string }) {
  return <span><span className="font-medium tabular-nums text-foreground">{n}</span> {n > 1 ? many : one}</span>;
}

/** Le rôle tient sous un avatar : ce qui précède « & » ou la virgule. */
function shortRole(role: string): string {
  const head = role.split(/\s(?:&|et)\s|,/)[0].trim();
  return head.length > 4 ? head : role;
}

function MemberRow({ member: m, prompt, score, issues, refined, accent, logos, focused, onHover }: {
  member: TeamzMember; prompt: string; score: number; issues: string[]; refined: boolean; accent: string;
  logos: Map<string, { name: string; logo?: string | null }>;
  focused: boolean; onHover: (key: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [copied, setCopied] = useState(false);
  const toolCount = m.tools.length + (m.connectors?.length ?? 0);
  const tone = score >= 90 ? "bg-emerald-500" : score >= 70 ? "bg-amber-500" : "bg-red-500";
  return (
    <div onMouseEnter={() => onHover(m.key)} onMouseLeave={() => onHover(null)}>
      <button
        type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className={cn("flex w-full items-center gap-3 px-3.5 py-3 text-left outline-none transition-colors hover:bg-secondary/40 focus-visible:bg-secondary/40", focused && "bg-secondary/40")}
      >
        <AgentIdentity seed={m.name} size={34} interactive={false} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-medium">{m.name}</span>
            {m.lead && <span className="text-[11.5px]" style={{ color: accent }}>anime l'équipe</span>}
            {refined && <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground" title="Réécrit par le contrôle qualité"><SparkleIcon className="h-3 w-3" /> affiné</span>}
          </div>
          <div className="truncate text-[12.5px] text-muted-foreground">{m.role}</div>
        </div>
        <span className="hidden shrink-0 items-center gap-1 text-[11.5px] text-muted-foreground sm:inline-flex">
          <LightningIcon className="h-3 w-3" /> {toolCount} outil{toolCount > 1 ? "s" : ""}
        </span>
        <span className="inline-flex w-10 shrink-0 items-center justify-end gap-1.5 text-[11.5px] tabular-nums text-muted-foreground" title={issues.length ? `À compléter : ${issues.join(" · ")}` : "Rôle complet"}>
          <span className={cn("h-1.5 w-1.5 rounded-full", tone)} />{score}
        </span>
        <CaretDownIcon className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-3.5 px-3.5 pb-4 pl-[61px]">
          {m.responsibilities.length > 0 && (
            <Block title="Ce qu'il fait">
              <ul className="space-y-1">
                {m.responsibilities.slice(0, 5).map((r) => (
                  <li key={r} className="flex items-start gap-2 text-[12.5px] leading-snug">
                    <CheckIcon className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" weight="bold" /> <span className="min-w-0">{r}</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {toolCount > 0 && (
            <Block title="Outils">
              <div className="flex flex-wrap gap-1.5">
                {m.tools.map((t, i) => (
                  <span key={`${t.kind}-${i}`} className="rounded-full border border-border bg-secondary/40 px-2 py-0.5 text-[11.5px]">{t.name || TOOL_LABEL[t.kind] || t.kind}</span>
                ))}
                {(m.connectors ?? []).map((slug) => {
                  const app = logos.get(slug);
                  return (
                    <span key={slug} className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/40 px-2 py-0.5 text-[11.5px]">
                      {app?.logo && <img src={app.logo} alt="" className="h-3 w-3 rounded-sm object-contain" loading="lazy" />}
                      {app?.name ?? slug}
                    </span>
                  );
                })}
              </div>
            </Block>
          )}
          {issues.length > 0 && <p className="text-[12px] text-amber-700 dark:text-amber-300">À compléter : {issues.join(" · ")}</p>}
          <div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setShowPrompt((v) => !v)} className="inline-flex items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-foreground">
                <CaretDownIcon className={cn("h-3 w-3 transition-transform", !showPrompt && "-rotate-90")} />
                Prompt système
                <span className="font-normal tabular-nums">· {prompt.length.toLocaleString("fr-FR")} caractères</span>
              </button>
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(prompt).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); })}
                className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                {copied ? <CheckIcon className="h-3 w-3" /> : <CopyIcon className="h-3 w-3" />} {copied ? "Copié" : "Copier"}
              </button>
            </div>
            {showPrompt && (
              <pre className="mt-2 max-h-72 overflow-y-auto overflow-x-hidden scrollbar-hide whitespace-pre-wrap break-words rounded-lg bg-secondary/40 p-3 font-mono text-[11.5px] leading-relaxed">{prompt}</pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-medium text-muted-foreground">{title}</div>
      {children}
    </div>
  );
}
