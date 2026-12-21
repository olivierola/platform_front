// Relier un compte Claude, Microsoft Foundry ou Google. La clé est essayée
// avant d'être gardée, chiffrée ; elle ne revient jamais à l'écran.
import { useState } from "react";
import { CircleNotchIcon as Loader2 } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SoftCardOption, SoftField, SoftInput } from "@/components/ui/soft-form";
import { PLATFORM_NAMES, platformsCall, useRefreshPlatforms, type PlatformAccount, type Provider } from "./api";

const WHERE_KEY: Record<Provider, string> = {
  claude: "Console Claude › Clés d'API",
  google: "Google AI Studio › Clés d'API",
  foundry: "Une application Entra qui a accès au projet Foundry",
};

export function ConnectAccountDialog({ open, onClose, workspaceId, projectId, initial, onConnected }: {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  projectId: string;
  initial?: Provider;
  onConnected?: (account: PlatformAccount) => void;
}) {
  const refresh = useRefreshPlatforms();
  const [provider, setProvider] = useState<Provider>(initial ?? "claude");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setFields((f) => ({ ...f, [k]: e.target.value }));
  const ready = provider === "foundry"
    ? !!(fields.endpoint && fields.tenant_id && fields.client_id && fields.client_secret)
    : !!fields.key;

  async function connect() {
    setBusy(true); setError(null);
    try {
      const out = await platformsCall<{ platform: PlatformAccount }>("connect", { workspace_id: workspaceId, project_id: projectId, provider, ...fields });
      await refresh();
      onConnected?.(out.platform);
      setFields({});
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Relier un compte</DialogTitle>
          <DialogDescription>Vos agents pourront être créés et lancés sur ce compte, depuis Cyber.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(PLATFORM_NAMES) as Provider[]).map((p) => (
            <SoftCardOption key={p} active={provider === p} title={PLATFORM_NAMES[p]} onClick={() => { setProvider(p); setError(null); }} />
          ))}
        </div>
        <div className="space-y-3">
          {provider === "foundry" ? (
            <>
              <SoftField label="Adresse du projet">
                <SoftInput placeholder="https://nom.services.ai.azure.com/api/projects/projet" value={fields.endpoint ?? ""} onChange={set("endpoint")} />
              </SoftField>
              <div className="grid grid-cols-2 gap-3">
                <SoftField label="Annuaire (tenant)"><SoftInput value={fields.tenant_id ?? ""} onChange={set("tenant_id")} /></SoftField>
                <SoftField label="Application (client)"><SoftInput value={fields.client_id ?? ""} onChange={set("client_id")} /></SoftField>
              </div>
              <SoftField label="Secret de l'application">
                <SoftInput type="password" autoComplete="off" value={fields.client_secret ?? ""} onChange={set("client_secret")} />
              </SoftField>
            </>
          ) : (
            <SoftField label="Clé d'API">
              <SoftInput type="password" autoComplete="off" value={fields.key ?? ""} onChange={set("key")} />
            </SoftField>
          )}
          <p className="text-[12px] text-muted-foreground">Où la trouver : {WHERE_KEY[provider]}.</p>
          {error && <p className="text-[12.5px] text-destructive">{error}</p>}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={connect} disabled={!ready || busy}>
            {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Relier
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
