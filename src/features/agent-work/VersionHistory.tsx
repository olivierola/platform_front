import { useState } from "react";
import { ArrowCounterClockwiseIcon, CaretDownIcon, CircleNotchIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ConfirmProvider";
import { useToast } from "@/components/ToastProvider";
import { formatRelative } from "@/features/tracker/pickers";
import type { InternalAgent } from "@/features/internal-agents/shared";
import { cn } from "@/lib/utils";
import { changeLabels, restoreVersion, sheetDiff, useAgentRefresh, useAgentVersions, type AgentVersion } from "./api";

/** L'historique des réglages : ce qui a changé, et le retour en arrière. */
export function VersionHistory({ agent, dashboardId }: { agent: InternalAgent; dashboardId: string }) {
  const { versions, loading, error } = useAgentVersions(agent.id);
  if (loading) return <div className="flex justify-center py-10"><CircleNotchIcon className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (error) return <p className="mx-auto max-w-3xl text-[13px] text-muted-foreground">Historique indisponible : {error.message}</p>;
  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-4 text-[13px] text-muted-foreground">Chaque modification est gardée. Vous pouvez revenir à n'importe quelle version.</p>
      <ul className="divide-y divide-border/60 rounded-xl border border-border/60">
        {versions.map((v, i) => (
          <VersionRow key={v.id} v={v} before={versions[i + 1]} current={i === 0} agent={agent} dashboardId={dashboardId} />
        ))}
      </ul>
    </div>
  );
}

function VersionRow({ v, before, current, agent, dashboardId }: {
  v: AgentVersion; before?: AgentVersion; current: boolean; agent: InternalAgent; dashboardId: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const refresh = useAgentRefresh(agent, dashboardId);
  const labels = changeLabels(v.changes);
  const title = v.note || (labels.length ? labels.join(", ") : v.number === 1 ? "Première version" : "Réglages");

  async function restore() {
    if (!(await confirm({
      title: `Revenir à la version ${v.number} ?`,
      description: "Ses instructions, son modèle, ses outils et ses accès reprennent leurs valeurs d'alors. La version actuelle reste dans l'historique.",
      confirmText: "Revenir à cette version", destructive: false,
    }))) return;
    setBusy(true);
    try {
      const missing = await restoreVersion(v.id);
      await refresh();
      toast.show(missing.length
        ? { kind: "info", title: `Version ${v.number} remise, sauf : ${missing.join(", ")}`, description: "Supprimé depuis, ou à reconnecter.", duration: 12_000 }
        : { kind: "success", title: `Version ${v.number} remise` });
    } catch (e) {
      toast.show({ kind: "error", title: "Retour impossible", description: e instanceof Error ? e.message : undefined });
    } finally { setBusy(false); }
  }

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="w-8 shrink-0 text-[12.5px] tabular-nums text-muted-foreground">v{v.number}</span>
        <button type="button" disabled={!before || !v.changes.length} onClick={() => setOpen((o) => !o)} aria-expanded={open} className="group min-w-0 flex-1 text-left">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13.5px] font-medium">{title}</span>
            {!!before && !!v.changes.length && <CaretDownIcon className={cn("h-3 w-3 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />}
          </span>
          <span className="block truncate text-[12.5px] text-muted-foreground">
            {formatRelative(v.updated_at)}{v.author_name ? `, par ${v.author_name}` : ""}
          </span>
        </button>
        {current ? <span className="shrink-0 text-[12.5px] text-muted-foreground">Actuelle</span> : (
          <Button size="sm" variant="ghost" className="h-8 shrink-0" disabled={busy} onClick={restore}>
            {busy ? <CircleNotchIcon className="h-3.5 w-3.5 animate-spin" /> : <ArrowCounterClockwiseIcon className="h-3.5 w-3.5" />} Revenir
          </Button>
        )}
      </div>
      {open && before && (
        <dl className="mt-3 space-y-3 pl-11">
          {sheetDiff(before.sheet, v.sheet, v.changes).map((d, i) => (
            <div key={i}>
              <dt className="mb-1 text-[12.5px] font-medium">{d.label}</dt>
              <dd className="grid gap-2 sm:grid-cols-2">
                <Side name="Avant" text={d.before} />
                <Side name="Après" text={d.after} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

const Side = ({ name, text }: { name: string; text: string }) => (
  <div className="min-w-0 rounded-lg bg-muted/40 px-3 py-2">
    <div className="text-[11.5px] text-muted-foreground">{name}</div>
    <div className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-[12.5px] scrollbar-slim">{text}</div>
  </div>
);
