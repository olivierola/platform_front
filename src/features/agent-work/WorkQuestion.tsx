import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowUUpLeftIcon, BooksIcon, CaretRightIcon, CheckIcon, ListChecksIcon, PaperPlaneTiltIcon,
  PlusIcon, ScalesIcon, SealCheckIcon, WrenchIcon, XIcon, type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/ToastProvider";
import { cn } from "@/lib/utils";
import type { InternalAgent } from "@/features/internal-agents/shared";
import {
  ENGINE_IDS, ENGINES, MAX_CONDITIONS, PRESET_TEXT, PRESETS, SUMMARIZE_CHOICES, presetSettings, saveWork, useAgentRefresh,
  workSettings, type EngineSetting, type WorkPreset, type WorkSettings, type WorkTier,
} from "./api";
import { ComparePanel } from "./ComparePanel";

// « Comment il travaille » : un mode tout fait suffit. La boucle, dessous,
// montre ce que le mode décide à chaque étape ; toucher à une étape passe en
// « Sur mesure », en partant du mode choisi.

type Step = "context" | "plan" | "act" | "verify" | "deliver";

const STEPS: { key: Step; label: string; icon: PhosphorIcon }[] = [
  { key: "context", label: "Contexte", icon: BooksIcon },
  { key: "plan", label: "Plan", icon: ListChecksIcon },
  { key: "act", label: "Agir", icon: WrenchIcon },
  { key: "verify", label: "Vérifier", icon: SealCheckIcon },
  { key: "deliver", label: "Livrer", icon: PaperPlaneTiltIcon },
];

const TIER: Record<WorkTier, string> = { auto: "Automatique", light: "Léger", standard: "Standard", heavy: "Puissant" };

/** Ce que l'étape fait, en une ligne. */
function summary(step: Step, w: WorkSettings, embedded: boolean): string {
  switch (step) {
    case "context": {
      const read = [w.context.memory && "sa mémoire", w.context.teamMemory && "celle de l'équipe", w.context.recentWork && "ses derniers travaux"].filter(Boolean);
      return read.length ? `Relit ${read.join(", ")}` : "Part de zéro";
    }
    case "plan": return { auto: "Si la demande le mérite", none: "Aucun", list: "Toujours", approve: embedded ? "Toujours" : "Vous le validez" }[w.plan];
    case "act": return [w.models.act === "auto" ? "Modèle adapté" : `Modèle ${TIER[w.models.act].toLowerCase()}`, w.askBeforeWriting && "demande avant d'écrire"].filter(Boolean).join(", ");
    case "verify": {
      const n = w.verify.conditions.length;
      if (w.verify.mode === "none" && !n) return "Aucune";
      return [w.verify.mode === "strict" ? "Toujours" : w.verify.mode === "auto" ? "Si la demande le mérite" : "Vos conditions",
        n && w.verify.mode !== "none" ? `${n} condition${n > 1 ? "s" : ""}` : "", w.verify.reviewer && "un relecteur"].filter(Boolean).join(", ");
    }
    case "deliver": return "Le résultat, et ce qui reste à vérifier";
  }
}

export function WorkQuestion({ agent, dashboardId, compact }: { agent: InternalAgent; dashboardId: string; compact?: boolean }) {
  const [comparing, setComparing] = useState(false);
  const [step, setStep] = useState<Step>("plan");
  const toast = useToast();
  const refresh = useAgentRefresh(agent, dashboardId);
  const navigate = useNavigate();
  const { workspaceSlug, projectSlug } = useParams();
  const embedded = agent.deployment === "embedded";

  // L'écran suit le clic ; la base confirme derrière.
  const [work, setWork] = useState(() => workSettings(agent.work_settings));
  const stored = JSON.stringify(agent.work_settings ?? {});
  useEffect(() => { setWork(workSettings(JSON.parse(stored))); }, [stored]);

  async function save(next: WorkSettings) {
    const before = work;
    setWork(next);
    try {
      await saveWork(agent.id, next);
      await refresh();
    } catch (e) {
      setWork(before);
      toast.show({ kind: "error", title: "Réglage non enregistré", description: e instanceof Error ? e.message : undefined });
    }
  }
  const choose = (preset: WorkPreset) => {
    if (preset === work.preset) return;
    const next = preset === "custom" ? { ...work, preset } : presetSettings(preset, work.engine);
    void save({ ...next, verify: { ...next.verify, conditions: work.verify.conditions } });
  };
  /** Un réglage d'étape : on quitte le mode tout fait, en gardant ce qu'il donnait. */
  const tune = (change: Partial<WorkSettings>) => void save({ ...work, ...change, preset: "custom" });

  if (comparing) return <ComparePanel agent={agent} dashboardId={dashboardId} onBack={() => setComparing(false)} />;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <section>
        <div className={cn("grid gap-2", compact ? "grid-cols-1" : "sm:grid-cols-2 lg:grid-cols-5")} role="radiogroup" aria-label="Mode de travail">
          {PRESETS.map((p) => {
            const on = work.preset === p;
            return (
              <button
                key={p} type="button" role="radio" aria-checked={on} onClick={() => choose(p)}
                className={cn(
                  "flex flex-col items-start justify-start rounded-xl border px-3.5 py-3 text-left transition-colors",
                  on ? "border-primary/60 bg-primary/5" : "border-border/60 hover:border-border hover:bg-muted/40",
                )}
              >
                <span className="flex items-center gap-1.5 text-[13.5px] font-medium">
                  {PRESET_TEXT[p].label}
                  {on && <CheckIcon className="h-3.5 w-3.5 text-primary" />}
                </span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">{embedded && p === "careful" ? "Il vous demande avant chaque écriture." : PRESET_TEXT[p].hint}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <Loop work={work} active={step} onSelect={setStep} compact={compact} embedded={embedded} />
        <div className="mt-3 rounded-xl border border-border/60 p-4">
          <StepSettings step={step} work={work} tune={tune} embedded={embedded}
            saveConditions={(conditions) => void save({ ...work, verify: { ...work.verify, conditions } })} />
        </div>
      </section>

      <section className="rounded-xl border border-border/60 p-4">
        <Row label="Moteur" hint={ENGINES[work.engine].when}>
          <Select value={work.engine} onValueChange={(v) => void save({ ...work, engine: v as WorkSettings["engine"] })} disabled={embedded}>
            <SelectTrigger className="h-9 w-60 text-[13px]"><SelectValue /></SelectTrigger>
            <SelectContent align="end">
              {ENGINE_IDS.map((id) => (
                <SelectItem key={id} value={id} disabled={!ENGINES[id].ready} className="text-[13px]">
                  {ENGINES[id].label}{ENGINES[id].ready ? "" : " (bientôt)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
      </section>

      {!embedded && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border border-border/60 p-4">
          <ScalesIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-medium">Comparer deux réglages</div>
            <p className="text-[12.5px] text-muted-foreground">Les mêmes missions, faites de deux façons. Rien n'est envoyé ni modifié.</p>
          </div>
          <Button
            variant="outline" size="sm"
            onClick={() => (compact ? navigate(`/app/${workspaceSlug}/${projectSlug}/service/${dashboardId}/agent-config/${agent.id}?t=work`) : setComparing(true))}
          >
            {compact ? "Ouvrir en pleine page" : "Comparer"}
          </Button>
        </section>
      )}
    </div>
  );
}

// ── La boucle ───────────────────────────────────────────────────────────────

function Loop({ work, active, onSelect, compact, embedded }: { work: WorkSettings; active: Step; onSelect: (s: Step) => void; compact?: boolean; embedded: boolean }) {
  const checks = work.verify.mode !== "none";
  return (
    <div>
      <ol className={cn("flex", compact ? "flex-col gap-1.5" : "flex-col gap-1.5 md:flex-row md:items-stretch md:gap-0")}>
        {STEPS.map((s, i) => {
          const on = s.key === active;
          const off = (s.key === "plan" && work.plan === "none") || (s.key === "verify" && !checks);
          return (
            <li key={s.key} className={cn("flex min-w-0 flex-1 items-center", compact && "w-full")}>
              <button
                type="button" onClick={() => onSelect(s.key)} aria-pressed={on}
                className={cn(
                  "flex h-full min-w-0 flex-1 gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors",
                  compact ? "items-center" : "items-center md:flex-col md:items-start md:gap-1.5",
                  on ? "border-primary/60 bg-primary/5" : "border-border/60 hover:border-border hover:bg-muted/40",
                  off && "border-dashed",
                )}
              >
                <s.icon className={cn("h-4 w-4 shrink-0", on ? "text-primary" : "text-muted-foreground")} />
                <span className="min-w-0">
                  <span className={cn("block text-[13.5px] font-medium", off && "text-muted-foreground")}>{s.label}</span>
                  <span className="block text-[12px] leading-snug text-muted-foreground">{summary(s.key, work, embedded)}</span>
                </span>
              </button>
              {i < STEPS.length - 1 && !compact && <CaretRightIcon className="mx-1 hidden h-3.5 w-3.5 shrink-0 text-muted-foreground/60 md:block" />}
            </li>
          );
        })}
      </ol>
      {checks && work.verify.retries > 0 && (
        <p className="mt-2 flex items-center justify-center gap-1.5 text-[12px] text-muted-foreground">
          <ArrowUUpLeftIcon className="h-3.5 w-3.5" />
          S'il manque quelque chose, il reprend jusqu'à {work.verify.retries} fois
        </p>
      )}
    </div>
  );
}

function StepSettings({ step, work: w, tune, saveConditions, embedded }: {
  step: Step; work: WorkSettings; embedded: boolean;
  tune: (change: Partial<WorkSettings>) => void; saveConditions: (c: string[]) => void;
}) {
  const cannot = (s: EngineSetting) => ENGINES[w.engine].cannot[s];
  switch (step) {
    case "context":
      return (
        <Rows>
          <Toggle label="Sa mémoire" hint="Ce qu'il a retenu de son travail." on={w.context.memory} set={(memory) => tune({ context: { ...w.context, memory } })} />
          <Toggle label="La mémoire de l'équipe" on={w.context.teamMemory} set={(teamMemory) => tune({ context: { ...w.context, teamMemory } })} />
          <Toggle label="Ses derniers travaux" on={w.context.recentWork} set={(recentWork) => tune({ context: { ...w.context, recentWork } })} />
          <Row label="Résumer l'historique" hint="Quand une longue tâche remplit la mémoire du modèle." why={cannot("summarizeAt")}>
            <Choice value={String(w.context.summarizeAt)} disabled={!!cannot("summarizeAt")}
              options={SUMMARIZE_CHOICES.map((n) => [String(n), `À ${n} %`])}
              set={(v) => tune({ context: { ...w.context, summarizeAt: Number(v) } })} />
          </Row>
        </Rows>
      );
    case "plan":
      return (
        <Rows>
          <Row label="Écrire un plan">
            <Choice value={w.plan} set={(plan) => tune({ plan: plan as WorkSettings["plan"] })}
              options={[["auto", "Si la demande le mérite"], ["none", "Jamais"], ["list", "Toujours"], ...(embedded ? [] : [["approve", "Toujours, et je le valide"] as [string, string]])]} />
          </Row>
          {embedded && <p className="text-[12.5px] text-muted-foreground">Valider le plan n'est pas possible ici : l'agent tourne chez vous.</p>}
          <Row label="Modèle pour planifier" why={w.plan === "none" ? "Aucun plan à écrire." : undefined}>
            <Tier value={w.models.plan} disabled={w.plan === "none"} set={(plan) => tune({ models: { ...w.models, plan } })} />
          </Row>
        </Rows>
      );
    case "act":
      return (
        <Rows>
          <Row label="Modèle pour travailler" hint="Automatique : le modèle choisi pour cet agent, plus puissant si la demande est difficile.">
            <Tier value={w.models.act} set={(act) => tune({ models: { ...w.models, act } })} />
          </Row>
          <Toggle label="Demander avant d'écrire" hint="Il vous demande avant chaque envoi ou modification." on={w.askBeforeWriting} set={(askBeforeWriting) => tune({ askBeforeWriting })} />
          <Toggle label="Se faire aider" hint="Il peut confier une partie du travail à des assistants." why={cannot("helpers")} on={w.helpers} set={(helpers) => tune({ helpers })} />
          <Row label="S'arrêter après des échecs" hint="Des outils qui échouent à la suite.">
            <Choice value={String(w.limits.failures)} set={(v) => tune({ limits: { ...w.limits, failures: Number(v) } })}
              options={[["0", "Automatique"], ["2", "2 échecs"], ["3", "3 échecs"], ["5", "5 échecs"], ["8", "8 échecs"]]} />
          </Row>
          <Row label="S'arrêter s'il ne fait plus rien">
            <Choice value={String(w.limits.idleMinutes)} set={(v) => tune({ limits: { ...w.limits, idleMinutes: Number(v) } })}
              options={[...new Set([5, 10, 20, 60, w.limits.idleMinutes])].sort((a, b) => a - b).map((n) => [String(n), `Après ${n} min`])} />
          </Row>
          <p className="text-[12.5px] text-muted-foreground">Le budget par travail et le nombre d'étapes se règlent dans « Avancé ».</p>
        </Rows>
      );
    case "verify":
      return (
        <Rows>
          <Row label="Vérifier le travail">
            <Choice value={w.verify.mode} set={(mode) => tune({ verify: { ...w.verify, mode: mode as WorkSettings["verify"]["mode"] } })}
              options={[["auto", "Si la demande le mérite"], ["none", "Jamais"], ["strict", "Toujours"]]} />
          </Row>
          <Conditions value={w.verify.conditions} save={saveConditions} off={w.verify.mode === "none"} />
          <Toggle label="Un second modèle relit" why={w.verify.mode === "none" ? "La vérification est coupée." : undefined}
            on={w.verify.reviewer} set={(reviewer) => tune({ verify: { ...w.verify, reviewer } })} />
          <Row label="Reprises si ça ne passe pas" why={w.verify.mode === "none" ? "La vérification est coupée." : undefined}>
            <Choice value={String(w.verify.retries)} disabled={w.verify.mode === "none"} set={(v) => tune({ verify: { ...w.verify, retries: Number(v) } })}
              options={[0, 1, 2, 3, 4].map((n) => [String(n), n ? `${n} fois` : "Aucune"])} />
          </Row>
        </Rows>
      );
    case "deliver":
      return (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Il rend son résultat dans la conversation ou la mission. Si une vérification ne passe toujours pas, il le dit sous « À vérifier ».
          Ce qui part au-dehors suit ses autorisations, dans « Ce qu'il peut faire ».
        </p>
      );
  }
}

/** Ce qui doit être vrai à la fin, écrit en clair. */
function Conditions({ value, save, off }: { value: string[]; save: (c: string[]) => void; off: boolean }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const c = draft.trim();
    if (!c || value.includes(c)) return;
    save([...value, c]);
    setDraft("");
  };
  return (
    <div className="space-y-2">
      <div>
        <div className="text-[13.5px]">Ce qui doit être vrai à la fin</div>
        <p className="text-[12.5px] text-muted-foreground">{off ? "Sans effet tant que la vérification est sur « Jamais »." : "Par exemple : chaque chiffre a sa source."}</p>
      </div>
      {value.map((c) => (
        <div key={c} className="flex items-start gap-2 rounded-lg bg-muted/40 px-3 py-2 text-[13px]">
          <span className="min-w-0 flex-1">{c}</span>
          <button type="button" onClick={() => save(value.filter((x) => x !== c))} aria-label={`Retirer « ${c} »`} className="mt-0.5 text-muted-foreground hover:text-foreground">
            <XIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      {value.length < MAX_CONDITIONS && (
        <div className="flex gap-2">
          <input
            value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={300} placeholder="Ajouter une condition"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            className="h-9 min-w-0 flex-1 rounded-lg border border-border/60 bg-transparent px-3 text-[13px] outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
          />
          <Button type="button" variant="outline" size="sm" className="h-9" disabled={!draft.trim()} onClick={add}><PlusIcon className="h-3.5 w-3.5" /> Ajouter</Button>
        </div>
      )}
    </div>
  );
}

// ── Les lignes de réglage ───────────────────────────────────────────────────

const Rows = ({ children }: { children: ReactNode }) => <div className="space-y-4">{children}</div>;

function Row({ label, hint, why, children }: { label: string; hint?: string; why?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-[12rem] flex-1">
        <div className={cn("text-[13.5px]", why && "text-muted-foreground")}>{label}</div>
        {(why || hint) && <p className="text-[12.5px] text-muted-foreground">{why ?? hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Choice({ value, options, set, disabled }: { value: string; options: Array<[string, string]>; set: (v: string) => void; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={(v) => v !== value && set(v)} disabled={disabled}>
      <SelectTrigger className="h-9 w-60 text-[13px]"><SelectValue /></SelectTrigger>
      <SelectContent align="end">{options.map(([v, l]) => <SelectItem key={v} value={v} className="text-[13px]">{l}</SelectItem>)}</SelectContent>
    </Select>
  );
}

const Tier = ({ value, set, disabled }: { value: WorkTier; set: (t: WorkTier) => void; disabled?: boolean }) => (
  <Choice value={value} disabled={disabled} set={(v) => set(v as WorkTier)} options={(Object.keys(TIER) as WorkTier[]).map((t) => [t, TIER[t]])} />
);

function Toggle({ label, hint, why, on, set }: { label: string; hint?: string; why?: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <Row label={label} hint={hint} why={why}>
      <button
        type="button" role="switch" aria-checked={on && !why} aria-label={label} disabled={!!why}
        onClick={() => set(!on)}
        className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50", on && !why ? "bg-primary" : "bg-muted-foreground/30")}
      >
        <span className={cn("absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-background transition-transform", on && !why && "translate-x-4")} />
      </button>
    </Row>
  );
}
