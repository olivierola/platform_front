import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { CircleNotchIcon as Loader2, HandPalmIcon, PauseIcon, PlayIcon, WalletIcon, CaretDownIcon } from "@phosphor-icons/react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ToastProvider";
import { useCurrentContext } from "@/hooks/useCurrentContext";
import { cn } from "@/lib/utils";
import { pauseFor, useBrakeActions, useBrakeNames, useBrakeRights, usePauses, useProjectBudget, type AgentPause, type BrakeScope } from "./api";

/** L'adresse de la page « Pause et budget ». */
export function useBrakesHref() {
  const { workspaceSlug, projectSlug } = useParams();
  return `/app/${workspaceSlug}/${projectSlug}/admin/gov-brakes`;
}

export interface PauseTarget { scope: BrakeScope; id: string; name: string }

const COPY: Record<BrakeScope, { title: (n: string) => string; text: string; confirm: string; done: (n: string) => string }> = {
  agent: {
    title: (n) => `Mettre ${n} en pause ?`,
    text: "Son travail est gardé et reprendra où il en était.",
    confirm: "Mettre en pause", done: (n) => `${n} est en pause`,
  },
  team: {
    title: (n) => `Mettre l'équipe ${n} en pause ?`,
    text: "Le travail en cours est gardé et reprendra où il en était.",
    confirm: "Mettre l'équipe en pause", done: (n) => `L'équipe ${n} est en pause`,
  },
  project: {
    title: () => "Arrêter tous les agents du projet ?",
    text: "Arrêt immédiat. Le travail en cours est gardé.",
    confirm: "Tout arrêter", done: () => "Tous les agents s'arrêtent",
  },
};

/** La question, avec un motif facultatif : il s'affiche partout où l'agent attend. */
export function PauseDialog({ target, onClose }: { target: PauseTarget | null; onClose: () => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      {target && <PauseForm key={`${target.scope}:${target.id}`} target={target} onClose={onClose} />}
    </Dialog>
  );
}

function PauseForm({ target, onClose }: { target: PauseTarget; onClose: () => void }) {
  const { pause } = useBrakeActions();
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const c = COPY[target.scope];
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await pause(target.scope, target.id, reason);
      toast.success(c.done(target.name));
      onClose();
    } catch (e) {
      toast.error("La pause n'a pas été posée", e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-6 leading-snug">{c.title(target.name)}</DialogTitle>
        <DialogDescription className="leading-relaxed">{c.text}</DialogDescription>
      </DialogHeader>
      <label className="space-y-1.5">
        <span className="text-xs text-muted-foreground">Motif (facultatif)</span>
        <Input
          autoFocus value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
          placeholder="Pourquoi ?"
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Annuler</Button>
        <Button variant={target.scope === "project" ? "destructive" : "default"} disabled={busy} onClick={() => void submit()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {c.confirm}
        </Button>
      </div>
    </DialogContent>
  );
}

/** « Reprendre », ou rien si la personne ne peut pas lever cette pause. */
export function ResumeButton({ pause: p, className, children, size = "sm", variant = "outline" }: {
  pause: AgentPause; className?: string; children?: ReactNode; size?: "sm" | "default"; variant?: "outline" | "default" | "ghost";
}) {
  const { resume } = useBrakeActions();
  const { canResume } = useBrakeRights();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!canResume(p)) return null;
  return (
    <Button
      size={size} variant={variant} className={className} disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await resume(p);
          toast.success("Reprise");
        } catch (e) {
          toast.error("La reprise n'a pas abouti", e instanceof Error ? e.message : String(e));
        } finally { setBusy(false); }
      }}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayIcon weight="fill" className="h-3.5 w-3.5" />}
      {children ?? "Reprendre"}
    </Button>
  );
}

/** La pause d'une équipe et l'arrêt du projet, dans l'en-tête de la liste des agents. */
export function BrakesMenu({ teamId, teamName }: { teamId: string; teamName: string }) {
  const { projectId, project } = useCurrentContext();
  const { pauses, available } = usePauses();
  const { canPause } = useBrakeRights();
  const { resume } = useBrakeActions();
  const { canResume } = useBrakeRights();
  const toast = useToast();
  const href = useBrakesHref();
  const [target, setTarget] = useState<PauseTarget | null>(null);
  if (!available || !projectId) return null;
  const team = pauses.find((p) => p.scope === "team" && p.team_id === teamId) ?? null;
  const all = pauses.find((p) => p.scope === "project") ?? null;
  const lift = async (p: AgentPause) => {
    try { await resume(p); toast.success("Reprise"); }
    catch (e) { toast.error("La reprise n'a pas abouti", e instanceof Error ? e.message : String(e)); }
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="rounded-full">
            <PauseIcon className="mr-1.5 h-3.5 w-3.5" /> Pause
            <CaretDownIcon className="ml-1 h-3 w-3 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72 rounded-xl">
          {canPause && (team ? (
            <DropdownMenuItem onSelect={() => void lift(team)}>
              <PlayIcon className="mr-2 h-4 w-4" /> Reprendre l'équipe
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => setTarget({ scope: "team", id: teamId, name: teamName })}>
              <PauseIcon className="mr-2 h-4 w-4" /> Mettre cette équipe en pause
            </DropdownMenuItem>
          ))}
          {canPause && (all ? (canResume(all) && (
            <DropdownMenuItem onSelect={() => void lift(all)}>
              <PlayIcon className="mr-2 h-4 w-4" /> Lever l'arrêt général
            </DropdownMenuItem>
          )) : (
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setTarget({ scope: "project", id: projectId, name: project?.name ?? "le projet" })}
            >
              <HandPalmIcon className="mr-2 h-4 w-4" /> Tout arrêter dans le projet
            </DropdownMenuItem>
          ))}
          {canPause && <DropdownMenuSeparator />}
          <DropdownMenuItem asChild><Link to={href}>Pause et budget</Link></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PauseDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}

const since = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Qui, quand, pourquoi : la phrase d'une pause, partout la même. */
export function pauseLine(p: AgentPause): string {
  return [`Depuis le ${since(p.paused_at)}${p.paused_by_name ? `, par ${p.paused_by_name}` : ""}.`, p.reason ?? ""].filter(Boolean).join(" ");
}

/**
 * Ce qui retient les agents, au-dessus du contenu : l'arrêt général, la pause de
 * l'équipe ouverte, le budget du mois atteint ou proche. Rien sinon.
 */
export function BrakeBanner({ teamId, className }: { teamId?: string | null; className?: string }) {
  const { pauses } = usePauses();
  const { state, level } = useProjectBudget();
  const names = useBrakeNames();
  const href = useBrakesHref();
  const p = pauseFor(pauses, { teamId });
  const budget = level === "reached" || level === "alert" ? state!.budget! : null;
  if (!p && !budget) return null;

  const fmt = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
  return (
    <div className={cn("shrink-0 space-y-1.5", className)} role="status">
      {p && (
        <Band tone={p.scope === "project" ? "red" : "amber"} icon={<HandPalmIcon className="h-4 w-4" />}>
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">
              {p.scope === "project" ? "Tous les agents sont arrêtés." : `L'équipe ${names.teams.get(p.team_id ?? "") ?? ""} est en pause.`}
            </span>{" "}
            <span className="text-muted-foreground">{pauseLine(p)}</span>
          </span>
          <ResumeButton pause={p} className="h-7 shrink-0" />
        </Band>
      )}
      {budget && (
        <Band tone={level === "reached" ? "red" : "amber"} icon={<WalletIcon className="h-4 w-4" />}>
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">
              {level === "reached" ? "Budget du mois atteint, les agents attendent." : "Le budget du mois est bientôt atteint."}
            </span>{" "}
            <span className="tabular-nums text-muted-foreground">{fmt(state!.spend.total)} sur {fmt(budget.monthlyUsd)}</span>
          </span>
          <Link to={href} className="shrink-0 text-[13px] font-medium underline-offset-2 hover:underline">Voir le budget</Link>
        </Band>
      )}
    </div>
  );
}

function Band({ tone, icon, children }: { tone: "red" | "amber"; icon: ReactNode; children: ReactNode }) {
  return (
    <div className={cn(
      "flex min-h-10 items-center gap-2.5 rounded-xl border px-3.5 py-1.5 text-[13px]",
      tone === "red" ? "border-red-500/30 bg-red-500/10" : "border-amber-500/30 bg-amber-500/10",
    )}>
      <span className={tone === "red" ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}>{icon}</span>
      {children}
    </div>
  );
}
