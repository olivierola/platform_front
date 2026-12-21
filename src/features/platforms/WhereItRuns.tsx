// « Où il tourne », dans les réglages d'un agent : ici, sur une plateforme, ou
// ailleurs ; ce que Cyber y contrôle ; et un changement fait hors de Cyber, à
// reprendre ou à défaire.
import { useState, type ReactNode } from "react";
import { ArrowClockwiseIcon, CircleNotchIcon as Loader2, CloudIcon, HouseIcon, KeyIcon, PowerIcon, WarningIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SoftToggle } from "@/components/ui/soft-form";
import { useQueryClient } from "@tanstack/react-query";
import { KeyShown } from "./ElsewhereAgent";
import { CHANGED_FIELDS, PLATFORM_NAMES, placeLine, platformsCall, usePlatforms, useRefreshPlatforms, type AgentPlace } from "./api";

export function WhereItRuns({ agent, children }: {
  agent: { id: string; workspace_id: string; project_id: string };
  /** Le cadre où la section s'affiche (un groupe de réglages). */
  children?: (body: ReactNode) => ReactNode;
}) {
  const { places, isLoading, error } = usePlatforms(agent.workspace_id, agent.project_id);
  // Sans 0341 ou sans droit de lecture : rien à montrer, l'agent tourne ici.
  if (isLoading || error) return null;
  const place = places.find((p) => p.agent_id === agent.id) ?? null;
  const body = <PlaceBody agentId={agent.id} place={place} />;
  return <>{children ? children(body) : body}</>;
}

function PlaceBody({ agentId, place }: { agentId: string; place: AgentPlace | null }) {
  const refresh = useRefreshPlatforms();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [key, setKey] = useState<{ key: string; url: string } | null>(null);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action); setError(null);
    try {
      const out = await platformsCall<Record<string, unknown>>(action, { agent_id: agentId, ...extra });
      await refresh();
      qc.invalidateQueries({ queryKey: ["sd_agent_full", agentId] });
      return out;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally { setBusy(null); }
  };
  const spin = (a: string) => busy === a && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />;

  if (!place) {
    return (
      <Row icon={<HouseIcon className="h-4 w-4 text-muted-foreground" />} title="Dans Cyber" line="Modèle, outils et règles d'ici." />
    );
  }

  const external = place.provider === "external";
  const name = place.provider === "external" ? null : PLATFORM_NAMES[place.provider];
  const changed = place.changed_at && place.changed;
  return (
    <div>
      <Row
        icon={<CloudIcon className="h-4 w-4 text-muted-foreground" />}
        title={placeLine(place)!}
        line={external
          ? "Encadré : ses outils passent par Cyber, avec validation et traces. Son modèle et sa boucle sont chez vous."
          : `Piloté : lancé, plafonné et arrêté depuis Cyber.${place.managed ? " Ses réglages viennent de Cyber." : " Ses réglages restent ceux de là-bas."}`}
      />
      {place.remote_off && <Note tone="warn">Coupé chez {name} : il ne répond plus, d'où que vienne la demande.</Note>}
      {place.status_detail && <Note tone="warn">Dernière vérification : {place.status_detail}</Note>}
      {changed && (
        <div className="border-t border-border/50 px-3 py-3">
          <div className="flex items-start gap-2">
            <WarningIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div className="min-w-0 text-[12.5px]">
              <div className="font-medium">Modifié hors de Cyber</div>
              <div className="text-muted-foreground">
                Chez {name}, {(place.changed!.fields ?? []).map((f) => CHANGED_FIELDS[f] ?? f).join(", ")}
                {place.changed!.fields.includes("supprimé") ? "." : " ont changé."} Ce qu'il avait le droit de faire seul attend votre choix.
              </div>
            </div>
          </div>
          {!place.changed!.fields.includes("supprimé") && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {place.managed ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => act("import_change")} disabled={!!busy}>{spin("import_change")}Reprendre ce changement dans Cyber</Button>
                  <Button size="sm" variant="ghost" onClick={() => act("restore_change")} disabled={!!busy}>{spin("restore_change")}Remettre la version de Cyber</Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="outline" onClick={() => act("use_version")} disabled={!!busy}>{spin("use_version")}Utiliser la nouvelle version</Button>
                  <Button size="sm" variant="ghost" onClick={() => act("keep_version")} disabled={!!busy}>{spin("keep_version")}Garder l'ancienne</Button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-1 border-t border-border/50 px-2 py-2">
        {!external && (
          <Button size="sm" variant="ghost" onClick={() => act("check_agent")} disabled={!!busy}>
            {spin("check_agent") || <ArrowClockwiseIcon className="mr-1.5 h-3.5 w-3.5" />}Vérifier maintenant
          </Button>
        )}
        {place.provider === "foundry" && (
          <Button size="sm" variant="ghost" onClick={() => act("set_remote", { on: place.remote_off })} disabled={!!busy}>
            {spin("set_remote") || <PowerIcon className="mr-1.5 h-3.5 w-3.5" />}{place.remote_off ? "Rétablir chez Microsoft" : "Couper chez Microsoft"}
          </Button>
        )}
        {external && (
          <Button size="sm" variant="ghost" disabled={!!busy} onClick={async () => {
            const out = await act("external_key");
            if (out) setKey({ key: String(out.key), url: String(out.tools_url) });
          }}>
            {spin("external_key") || <KeyIcon className="mr-1.5 h-3.5 w-3.5" />}Nouvelle clé
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setLeaving(true)} disabled={!!busy}>
          <HouseIcon className="mr-1.5 h-3.5 w-3.5" />Ramener dans Cyber
        </Button>
      </div>
      {error && <p className="px-3 pb-2 text-[12px] text-destructive">{error}</p>}
      {key && (
        <Dialog open onOpenChange={(v) => !v && setKey(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Nouvelle clé</DialogTitle>
              <DialogDescription>L'ancienne ne marche plus. Mettez celle-ci dans votre programme.</DialogDescription>
            </DialogHeader>
            <KeyShown url={key.url} secret={key.key} />
          </DialogContent>
        </Dialog>
      )}
      <LeaveDialog open={leaving} place={place} onClose={() => setLeaving(false)} onLeave={async (retire) => { setLeaving(false); await act("leave", { retire }); }} />
    </div>
  );
}

function LeaveDialog({ open, place, onClose, onLeave }: { open: boolean; place: AgentPlace; onClose: () => void; onLeave: (retire: boolean) => void }) {
  const [retire, setRetire] = useState(false);
  const there = place.provider === "external" ? null : PLATFORM_NAMES[place.provider];
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Ramener dans Cyber</DialogTitle>
          <DialogDescription>
            {there ? `Il tournera de nouveau ici, avec le modèle de Cyber. Son historique chez ${there} n'est pas repris.` : "Sa clé ne marchera plus. Il tournera ici, avec le modèle de Cyber."}
          </DialogDescription>
        </DialogHeader>
        {there && (
          <SoftToggle
            label={place.provider === "foundry" ? `Le couper aussi chez ${there}` : `Le retirer aussi de ${there} (sans retour)`}
            checked={retire} onChange={setRetire}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={() => onLeave(retire)}>Ramener</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Row({ icon, title, line }: { icon: ReactNode; title: string; line: string }) {
  return (
    <div className="flex items-start gap-3 px-3 py-2.5">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <div className="text-[13px] font-medium">{title}</div>
        <div className="text-[12px] text-muted-foreground">{line}</div>
      </div>
    </div>
  );
}

function Note({ tone, children }: { tone: "warn"; children: ReactNode }) {
  return <div className={tone === "warn" ? "border-t border-border/50 px-3 py-2 text-[12px] text-amber-600 dark:text-amber-400" : ""}>{children}</div>;
}
