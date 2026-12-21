import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CircleNotchIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { useConfirm } from "@/components/ConfirmProvider";
import { useToast } from "@/components/ToastProvider";
import { formatRelative } from "@/features/tracker/pickers";
import { cn } from "@/lib/utils";
import { GrantDialog, type GrantTarget } from "./GrantDialog";
import {
  actionName, actionState, boundsLine, canReview, canUndo, refreshSolo, reviewAction, revokeRight, undoAction, useRights, type DoneAction, type Right,
} from "./api";

const TONE = { ok: "bg-emerald-500", wait: "bg-amber-500", bad: "bg-rose-500", off: "bg-muted-foreground/40" } as const;

/** Les actions qu'un agent fait seul, celles qu'il peut gagner, et ce qu'il a fait. */
export function SoloActions({ agent, autonomy }: { agent: { id: string; name: string; deployment?: string | null }; autonomy: string }) {
  const { rights, actions, loading, error } = useRights(agent.id);
  const [target, setTarget] = useState<GrantTarget | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const yours = agent.deployment === "embedded";

  const run = async (key: string, op: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try { await op(); if (done) toast.success(done); }
    catch (e) { toast.error("Rien n'a changé", e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); refreshSolo(qc); }
  };
  const revoke = async (r: Right) => {
    if (await confirm({ title: `${agent.name} redemandera`, description: `${actionName(r.tool, r.action)} : il attendra votre accord à chaque fois. Ce qui est programmé ne partira pas.`, confirmText: "Retirer" })) {
      await run(r.scope, () => revokeRight(r.right_id!));
    }
  };

  return (
    <>
      <section>
        <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
          Ce qu'il fait seul
          <InfoHint>Cyber vérifie le résultat de chaque action dans l'outil. Après 20 réussites d'affilée (60 si un client la voit), vous pouvez le laisser faire. Une erreur, et il redemande. Payer ou supprimer : toujours vous.</InfoHint>
        </h3>
        {loading ? <Spinner /> : error ? <Empty>Liste indisponible : {error.message}</Empty>
          : yours ? <Empty>Installé chez vous, il demande avant chaque écriture : Cyber ne peut pas en vérifier le résultat.</Empty>
          : !rights.length ? <Empty>Ses premières actions apparaîtront ici.</Empty> : (
            <ul className="divide-y divide-border/60 rounded-xl border border-border/60">
              {rights.map((r) => (
                <RightRow key={r.scope} r={r} assisted={autonomy === "assisted"} alone={autonomy === "autonomous"} busy={busy === r.scope}
                  onGrant={() => setTarget({ agentId: agent.id, agentName: agent.name, right: r })} onRevoke={() => void revoke(r)} />
              ))}
            </ul>
          )}
      </section>

      {actions.length > 0 && (
        <section>
          <h3 className="mb-3 text-sm font-semibold">Ses dernières actions</h3>
          <ul className="divide-y divide-border/60 rounded-xl border border-border/60">
            {(all ? actions : actions.slice(0, 6)).map((a) => (
              <ActionRow key={a.id} a={a} busy={busy === a.id}
                onReview={(ok) => void run(a.id, () => reviewAction(a.id, ok), ok ? undefined : `${agent.name} redemandera pour cette action`)}
                onUndo={(fault) => void run(a.id, () => undoAction(a.id, fault), a.status === "scheduled" ? "Elle ne partira pas" : "Annulation en cours")} />
            ))}
          </ul>
          {!all && actions.length > 6 && <Button size="sm" variant="ghost" className="mt-2 h-8 text-muted-foreground" onClick={() => setAll(true)}>Voir les {actions.length} dernières</Button>}
        </section>
      )}
      <GrantDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}

function RightRow({ r, assisted, alone, busy, onGrant, onRevoke }: { r: Right; assisted: boolean; alone: boolean; busy: boolean; onGrant: () => void; onRevoke: () => void }) {
  const active = r.state === "active";
  const left = r.needed == null ? null : Math.max(0, r.needed - r.verified);
  const why = r.state === "suspended" ? r.state_reason : r.state === "changed" ? "Ses réglages ont changé." : r.state === "expired" ? "La durée est passée."
    : r.state === "revoked" ? "Vous l'avez retiré." : null;
  const line = r.level >= 3 ? "Demande toujours : on ne peut pas revenir dessus."
    : active ? boundsLine(r)
      : [why, r.ready ? `${r.verified} réussites vérifiées.` : `Encore ${left} réussite${left! > 1 ? "s" : ""} vérifiée${left! > 1 ? "s" : ""}.`].filter(Boolean).join(" ");
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", active || (alone && r.level < 3 && r.state !== "suspended") ? TONE.ok : r.state === "suspended" ? TONE.bad : TONE.off)} />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{actionName(r.tool, r.action)}{active && assisted && <span className="ml-2 font-normal text-muted-foreground">{r.used_today} aujourd'hui</span>}</div>
        <div className="text-[12px] leading-snug text-muted-foreground">{alone && r.level < 3 && r.state !== "suspended" ? "Seul, par son réglage Autonome." : line}</div>
        {!active && !r.ready && r.needed != null && r.needed > 0 && !alone && (
          <div className="mt-1.5 h-1 w-40 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={r.verified} aria-valuemax={r.needed} aria-label="Réussites vérifiées">
            <div className="h-full rounded-full bg-foreground/50" style={{ width: `${Math.min(100, (r.verified / r.needed) * 100)}%` }} />
          </div>
        )}
      </div>
      {busy ? <CircleNotchIcon className="h-4 w-4 animate-spin text-muted-foreground" /> : active ? (
        <div className="flex shrink-0 gap-1">
          <Button size="sm" variant="ghost" className="h-8" onClick={onGrant}>Limites</Button>
          <Button size="sm" variant="ghost" className="h-8 text-muted-foreground" onClick={onRevoke}>Retirer</Button>
        </div>
      ) : r.ready && !alone && (
        <Button size="sm" className="h-8 shrink-0" disabled={!assisted} title={assisted ? undefined : "Choisissez d'abord le niveau Assisté"} onClick={onGrant}>Le laisser faire</Button>
      )}
    </li>
  );
}

const WHO = { person: "avec votre accord", alone: "seul", autopilot: "seul" } as const;

function ActionRow({ a, busy, onReview, onUndo }: { a: DoneAction; busy: boolean; onReview: (ok: boolean) => void; onUndo: (fault: boolean) => void }) {
  const st = actionState(a);
  const detail = a.undo_error ?? (a.review === "wrong" ? a.review_note : a.check_status !== "ok" ? a.check_detail : null) ?? (a.status === "failed" ? a.result?.split("\n")[0]?.slice(0, 140) : null);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5">
      <div className="min-w-0 flex-1 basis-64">
        <div className="truncate text-[13px]" title={a.summary}>{a.summary}</div>
        <div className="text-[12px] text-muted-foreground">{formatRelative(a.finished_at ?? a.created_at)}, {WHO[a.origin]}{detail ? `. ${detail}` : ""}</div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {busy ? <CircleNotchIcon className="h-4 w-4 animate-spin text-muted-foreground" /> : (
          <>
            {canReview(a) && <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => onReview(true)}>C'est bon</Button>}
            {canReview(a) && <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px] text-muted-foreground" onClick={() => onReview(false)}>Ce n'était pas ça</Button>}
            {canUndo(a) && <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px] text-muted-foreground" onClick={() => onUndo(false)}>Annuler</Button>}
          </>
        )}
        <span className="ml-1 flex w-28 items-center justify-end gap-1.5 whitespace-nowrap text-[12px]"><span className={cn("h-1.5 w-1.5 rounded-full", TONE[st.tone])} />{st.label}</span>
      </div>
    </li>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl border border-border/60 px-4 py-6 text-center text-[13px] text-muted-foreground">{children}</p>;
const Spinner = () => <div className="flex justify-center py-6"><CircleNotchIcon className="h-4 w-4 animate-spin text-muted-foreground" /></div>;
