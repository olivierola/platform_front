import { useMemo, useState } from "react";
import {
  ArrowLeftIcon, CheckCircleIcon, CircleNotchIcon, PlusIcon, QuestionIcon, StopIcon, XCircleIcon, XIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/ToastProvider";
import { formatRelative } from "@/features/tracker/pickers";
import type { InternalAgent } from "@/features/internal-agents/shared";
import { cn } from "@/lib/utils";
import {
  conclusion, saveWork, scoreOf, seconds, startComparison, stopComparison, usd, useAgentRefresh, useAgentVersions, useComparisonRuns,
  useComparisons, usePastRequests, workChoices, workLines, workSettings, type Comparison, type ComparisonRun, type Side, type SideScore,
} from "./api";

/** Les mêmes missions, faites avec deux réglages : réussite, régularité, coût, durée. */
export function ComparePanel({ agent, dashboardId, onBack }: { agent: InternalAgent; dashboardId: string; onBack: () => void }) {
  const { comparisons, loading } = useComparisons(agent.id);
  const [picked, setPicked] = useState<string | "new" | null>(null);
  const running = comparisons.find((c) => c.status === "running");
  const shown = picked === "new" ? null : comparisons.find((c) => c.id === picked) ?? running ?? comparisons[0] ?? null;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}><ArrowLeftIcon className="h-4 w-4" /> Réglages</Button>
        <h2 className="text-[15px] font-medium">Comparer deux réglages</h2>
        <div className="ml-auto flex items-center gap-2">
          {comparisons.length > 0 && (
            <Select value={shown?.id ?? ""} onValueChange={setPicked}>
              <SelectTrigger className="h-8 w-64 text-[12.5px]"><SelectValue placeholder="Comparaisons passées" /></SelectTrigger>
              <SelectContent align="end">
                {comparisons.map((c) => (
                  <SelectItem key={c.id} value={c.id} className="text-[12.5px]">{c.side_a.label} / {c.side_b.label}, {formatRelative(c.created_at)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {shown && !running && <Button size="sm" variant="outline" onClick={() => setPicked("new")}><PlusIcon className="h-3.5 w-3.5" /> Nouvelle</Button>}
        </div>
      </div>
      {loading ? <div className="flex justify-center py-10"><CircleNotchIcon className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        : shown ? <Results key={shown.id} c={shown} agent={agent} dashboardId={dashboardId} />
          : <NewComparison agent={agent} onStarted={setPicked} />}
    </div>
  );
}

// ── Préparer ────────────────────────────────────────────────────────────────

const MAX_TASKS = 10;

function NewComparison({ agent, onStarted }: { agent: InternalAgent; onStarted: (id: string) => void }) {
  const { versions } = useAgentVersions(agent.id);
  const choices = useMemo(() => workChoices(agent, versions), [agent, versions]);
  const [a, setA] = useState("now");
  const [b, setB] = useState("");
  const sideB = choices.find((c) => c.key === b) ?? choices.find((c) => c.key !== a)!;
  const sideA = choices.find((c) => c.key === a) ?? choices[0]!;
  const [tasks, setTasks] = useState<Array<{ text: string; expected: string }>>([{ text: "", expected: "" }]);
  const [attempts, setAttempts] = useState(1);
  const [cap, setCap] = useState("2");
  const [past, setPast] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const filled = tasks.filter((t) => t.text.trim());
  const maxUsd = Number(cap.replace(",", "."));
  const set = (i: number, patch: Partial<{ text: string; expected: string }>) => setTasks((l) => l.map((t, j) => (j === i ? { ...t, ...patch } : t)));

  async function start() {
    setBusy(true);
    try {
      onStarted(await startComparison({ agentId: agent.id, a: sideA, b: sideB, tasks: filled, attempts, maxUsd }));
    } catch (e) {
      toast.show({ kind: "error", title: "Comparaison non lancée", description: e instanceof Error ? e.message : undefined });
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <SidePicker name="A" value={sideA.key} choices={choices} other={sideB.key} onChange={setA} />
        <SidePicker name="B" value={sideB.key} choices={choices} other={sideA.key} onChange={setB} />
      </div>

      <section>
        <div className="mb-2 flex items-center gap-2">
          <h3 className="text-[13.5px] font-medium">Missions</h3>
          <span className="text-[12.5px] text-muted-foreground">{filled.length} sur {MAX_TASKS}</span>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setPast((p) => !p)}>{past ? "Fermer" : "Reprendre d'anciennes demandes"}</Button>
        </div>
        {past && (
          <PastRequests
            agentId={agent.id} chosen={new Set(tasks.map((t) => t.text.trim()))} full={filled.length >= MAX_TASKS}
            onPick={(text) => setTasks((l) => [...l.filter((t) => t.text.trim()), { text, expected: "" }])}
          />
        )}
        <ol className="space-y-2">
          {tasks.map((t, i) => (
            <li key={i} className="flex gap-2 rounded-xl border border-border/60 p-3">
              <span className="mt-1.5 w-5 shrink-0 text-[12.5px] tabular-nums text-muted-foreground">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <textarea
                  value={t.text} rows={2} maxLength={4000} placeholder="Ce que vous lui demandez" onChange={(e) => set(i, { text: e.target.value })}
                  className="w-full resize-y rounded-lg border border-border/60 bg-transparent px-3 py-1.5 text-[13px] outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
                />
                <input
                  value={t.expected} maxLength={1000} placeholder="Ce qui doit être vrai à la fin (facultatif)" onChange={(e) => set(i, { expected: e.target.value })}
                  className="h-8 w-full rounded-lg border border-border/60 bg-transparent px-3 text-[12.5px] outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
                />
              </div>
              {tasks.length > 1 && (
                <button type="button" aria-label={`Retirer la mission ${i + 1}`} onClick={() => setTasks((l) => l.filter((_, j) => j !== i))} className="mt-1.5 self-start text-muted-foreground hover:text-foreground">
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ol>
        {tasks.length < MAX_TASKS && (
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => setTasks((l) => [...l, { text: "", expected: "" }])}><PlusIcon className="h-3.5 w-3.5" /> Ajouter une mission</Button>
        )}
      </section>

      <div className="flex flex-wrap items-end gap-4 border-t border-border/60 pt-5">
        <label className="block text-[12.5px] text-muted-foreground">
          Essais par mission
          <Select value={String(attempts)} onValueChange={(v) => setAttempts(Number(v))}>
            <SelectTrigger className="mt-1 h-9 w-44 text-[13px] text-foreground"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1" className="text-[13px]">1 essai</SelectItem>
              <SelectItem value="2" className="text-[13px]">2 essais</SelectItem>
              <SelectItem value="3" className="text-[13px]">3 essais, plus sûr</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="block text-[12.5px] text-muted-foreground">
          Dépense maximale ($)
          <input value={cap} inputMode="decimal" onChange={(e) => setCap(e.target.value)} className="mt-1 block h-9 w-28 rounded-lg border border-border/60 bg-transparent px-3 text-[13px] text-foreground outline-none focus:border-primary/50" />
        </label>
        <div className="ml-auto text-right">
          <p className="mb-1.5 text-[12.5px] text-muted-foreground">
            {filled.length ? `${filled.length * attempts * 2} travaux au total. Aucun envoi, aucune modification.` : "Écrivez au moins une mission."}
          </p>
          <Button onClick={start} disabled={busy || !filled.length || !(maxUsd > 0 && maxUsd <= 100)}>
            {busy && <CircleNotchIcon className="h-4 w-4 animate-spin" />} Lancer la comparaison
          </Button>
        </div>
      </div>
    </div>
  );
}

function SidePicker({ name, value, choices, other, onChange }: {
  name: string; value: string; other: string; choices: ReturnType<typeof workChoices>; onChange: (k: string) => void;
}) {
  const chosen = choices.find((c) => c.key === value)!;
  return (
    <div className="rounded-xl border border-border/60 p-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="grid h-6 w-6 place-items-center rounded-md bg-muted text-[12.5px] font-medium">{name}</span>
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger className="h-9 flex-1 text-[13px]"><SelectValue /></SelectTrigger>
          <SelectContent>{choices.map((c) => <SelectItem key={c.key} value={c.key} disabled={c.key === other} className="text-[13px]">{c.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <ul className="space-y-0.5 text-[12.5px] text-muted-foreground">{workLines(chosen.work).slice(1, 6).map((l) => <li key={l}>{l}</li>)}</ul>
    </div>
  );
}

function PastRequests({ agentId, chosen, full, onPick }: { agentId: string; chosen: Set<string>; full: boolean; onPick: (text: string) => void }) {
  const { data, isLoading } = usePastRequests(agentId, true);
  return (
    <div className="mb-3 max-h-64 overflow-y-auto rounded-xl border border-border/60 scrollbar-slim">
      {isLoading ? <p className="p-4 text-[13px] text-muted-foreground">Chargement.</p>
        : !data?.length ? <p className="p-4 text-[13px] text-muted-foreground">Aucune demande passée pour cet agent.</p>
          : data.map((r) => {
            const on = chosen.has(r.text);
            return (
              <button
                key={r.text} type="button" disabled={on || full} onClick={() => onPick(r.text)}
                className="flex w-full items-center gap-3 border-b border-border/60 px-4 py-2 text-left last:border-0 hover:bg-muted/40 disabled:opacity-50"
              >
                <span className="min-w-0 flex-1 truncate text-[13px]">{r.text}</span>
                <span className="shrink-0 text-[12px] text-muted-foreground">{on ? "Ajoutée" : formatRelative(r.at)}</span>
              </button>
            );
          })}
    </div>
  );
}

// ── Lire ────────────────────────────────────────────────────────────────────

function Results({ c, agent, dashboardId }: { c: Comparison; agent: InternalAgent; dashboardId: string }) {
  const { runs, loading } = useComparisonRuns(c);
  const toast = useToast();
  const refresh = useAgentRefresh(agent, dashboardId);
  const [busy, setBusy] = useState(false);
  const a = scoreOf(runs, "a", c.attempts), b = scoreOf(runs, "b", c.attempts);
  const { winner, text } = conclusion(c, a, b);
  const total = c.tasks.length * c.attempts * 2;
  const now = JSON.stringify(workSettings(agent.work_settings));

  async function act(what: () => Promise<void>, done: string) {
    setBusy(true);
    try { await what(); await refresh(); toast.show({ kind: "success", title: done }); }
    catch (e) { toast.show({ kind: "error", title: "Action impossible", description: e instanceof Error ? e.message : undefined }); }
    finally { setBusy(false); }
  }

  if (loading) return <div className="flex justify-center py-10"><CircleNotchIcon className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium">{text}</p>
          <p className="text-[12.5px] text-muted-foreground">
            {a.done + b.done} travaux sur {total}, {usd(a.cost + b.cost)} sur {usd(Number(c.max_usd))}{c.stop_reason ? `. ${c.stop_reason}` : ""}
          </p>
        </div>
        {c.status === "running" && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => act(() => stopComparison(c.id), "Comparaison arrêtée")}><StopIcon className="h-3.5 w-3.5" /> Arrêter</Button>
        )}
      </div>
      {c.status === "running" && (
        <div className="h-1 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${((a.done + b.done) / total) * 100}%` }} /></div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {(["a", "b"] as Side[]).map((s) => {
          const side = s === "a" ? c.side_a : c.side_b;
          const inUse = JSON.stringify(workSettings(side.work)) === now;
          return (
            <div key={s} className={cn("rounded-xl border p-4", winner === s ? "border-primary/60 bg-primary/5" : "border-border/60")}>
              <div className="mb-3 flex items-center gap-2">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-muted text-[12.5px] font-medium uppercase">{s}</span>
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{side.label}</span>
                {inUse ? <span className="text-[12.5px] text-muted-foreground">En place</span> : c.status !== "running" && (
                  <Button size="sm" variant={winner === s ? "default" : "outline"} className="h-8" disabled={busy}
                    onClick={() => act(() => saveWork(agent.id, workSettings(side.work)), `${agent.name} travaille maintenant avec ce réglage`)}>
                    Utiliser ce réglage
                  </Button>
                )}
              </div>
              <Scores s={s === "a" ? a : b} attempts={c.attempts} />
            </div>
          );
        })}
      </div>

      <ol className="divide-y divide-border/60 rounded-xl border border-border/60">
        {c.tasks.map((t, i) => <TaskRow key={t.id} n={i + 1} text={t.text} expected={t.expected} runs={runs.filter((r) => r.task_id === t.id)} />)}
      </ol>
      <p className="text-[12.5px] text-muted-foreground">Les deux réglages passent les mêmes contrôles, décidés avant le départ. Le coût ne compte pas l'écriture du plan.</p>
    </div>
  );
}

function Scores({ s, attempts }: { s: SideScore; attempts: number }) {
  const cells: Array<[string, string]> = [
    ["Réussite", s.graded ? `${s.passed} sur ${s.graded}` : "…"],
    ...(attempts > 1 ? [["Réussies à chaque essai", s.steadyOf ? `${s.steady} sur ${s.steadyOf}` : "…"] as [string, string]] : []),
    ["Coût moyen", s.done ? usd(s.meanCost) : "…"],
    ["Durée moyenne", s.meanMs ? seconds(s.meanMs) : "…"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
      {cells.map(([k, v]) => (
        <div key={k}><dt className="text-[12px] text-muted-foreground">{k}</dt><dd className="text-[15px] font-medium tabular-nums">{v}</dd></div>
      ))}
    </dl>
  );
}

function TaskRow({ n, text, expected, runs }: { n: number; text: string; expected: string | null; runs: ComparisonRun[] }) {
  const [open, setOpen] = useState(false);
  const of = (s: Side) => runs.filter((r) => r.side === s).sort((x, y) => x.attempt - y.attempt);
  return (
    <li>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/40">
        <span className="w-5 shrink-0 text-[12.5px] tabular-nums text-muted-foreground">{n}</span>
        <span className={cn("min-w-0 flex-1 text-[13px]", !open && "truncate")}>{text}</span>
        {(["a", "b"] as Side[]).map((s) => (
          <span key={s} className="flex shrink-0 items-center gap-1">
            <span className="text-[12px] uppercase text-muted-foreground">{s}</span>
            {of(s).map((r) => <Mark key={r.id} r={r} />)}
          </span>
        ))}
      </button>
      {open && (
        <div className="px-4 pb-4">
          {expected && <p className="mb-2 pl-8 text-[12.5px] text-muted-foreground">Attendu : {expected}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {(["a", "b"] as Side[]).map((s) => (
              <div key={s} className="space-y-2">
                {of(s).filter((r) => r.status === "done").map((r) => (
                  <div key={r.id} className="rounded-lg bg-muted/40 px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[12.5px]">
                      <Mark r={r} /> <span className="font-medium uppercase">{s}</span>
                      <span className="ml-auto tabular-nums text-muted-foreground">{usd(r.cost_usd ?? 0)}{r.duration_ms !== null ? `, ${seconds(r.duration_ms)}` : ""}</span>
                    </div>
                    {r.verdict && <p className="mt-1 text-[12.5px]">{r.verdict}</p>}
                    {r.answer && <div className="mt-1.5 max-h-48 overflow-y-auto whitespace-pre-wrap break-words text-[12.5px] text-muted-foreground scrollbar-slim">{r.answer}</div>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </li>
  );
}

function Mark({ r }: { r: ComparisonRun }) {
  if (r.status === "running") return <CircleNotchIcon className="h-4 w-4 animate-spin text-muted-foreground" aria-label="En cours" />;
  if (r.status === "queued") return <span className="h-2 w-2 rounded-full bg-muted-foreground/30" aria-label="En attente" />;
  if (r.ok === null) return <QuestionIcon className="h-4 w-4 text-muted-foreground" aria-label="Non vérifié" />;
  return r.ok
    ? <CheckCircleIcon weight="fill" className="h-4 w-4 text-emerald-500" aria-label="Réussi" />
    : <XCircleIcon weight="fill" className="h-4 w-4 text-rose-500" aria-label="Manqué" />;
}
