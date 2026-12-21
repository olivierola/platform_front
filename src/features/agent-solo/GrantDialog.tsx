import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CircleNotchIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/ToastProvider";
import { cn } from "@/lib/utils";
import { actionName, grantRight, refreshSolo, type Right } from "./api";

export interface GrantTarget {
  agentId: string;
  agentName: string;
  right: Pick<Right, "scope" | "tool" | "action" | "level" | "bounds" | "state">;
}

const HOURS = Array.from({ length: 25 }, (_, h) => h);

/** Laisser un agent faire une action seul : à qui, combien, quand. Le reste, il le demande. */
export function GrantDialog({ target, onClose, onDone }: { target: GrantTarget | null; onClose: () => void; onDone?: () => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        {target && <Form key={target.right.scope} target={target} onClose={onClose} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

function Form({ target, onClose, onDone }: { target: GrantTarget; onClose: () => void; onDone?: () => void }) {
  const { right: r, agentName } = target;
  const qc = useQueryClient();
  const toast = useToast();
  const b = r.state === "active" ? r.bounds : {};
  const seen = r.level >= 2;
  const [mode, setMode] = useState<"known" | "list">(b.recipients?.mode === "list" ? "list" : "known");
  const [list, setList] = useState((b.recipients?.list ?? []).join("\n"));
  const [perDay, setPerDay] = useState(String(b.per_day ?? 20));
  const [from, setFrom] = useState(String(b.from_hour ?? (seen ? 9 : 0)));
  const [to, setTo] = useState(String(b.to_hour ?? (seen ? 18 : 24)));
  const [weekdays, setWeekdays] = useState(b.weekdays_only ?? seen);
  const [amount, setAmount] = useState(b.max_amount != null ? String(b.max_amount) : "");
  const [delay, setDelay] = useState(String(b.delay_minutes || 10));
  const [review, setReview] = useState(String(b.review_one_in ?? 20));
  const [days, setDays] = useState("90");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (Number(to) <= Number(from)) setTo(String(Math.min(24, Number(from) + 1))); }, [from, to]);

  const people = list.split(/[\n,;]/).map((x) => x.trim()).filter(Boolean);
  const day = Math.round(Number(perDay));
  const max = amount.trim() ? Number(amount.replace(/\s/g, "").replace(",", ".")) : null;
  const valid = day >= 1 && day <= 1000 && (max === null || (Number.isFinite(max) && max >= 0)) && (!seen || mode === "known" || people.length > 0);

  const save = async () => {
    setSaving(true);
    try {
      await grantRight(target.agentId, r.scope, {
        per_day: day, from_hour: Number(from), to_hour: Number(to), weekdays_only: weekdays, tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        recipients: seen ? { mode, list: mode === "list" ? people : [] } : { mode: "any", list: [] },
        max_amount: max, delay_minutes: seen ? Number(delay) : 0, review_one_in: Number(review),
      }, Number(days));
      refreshSolo(qc);
      toast.success(r.state === "active" ? "Limites enregistrées" : `${agentName} le fera seul`);
      onDone?.();
      onClose();
    } catch (e) {
      toast.error("Rien n'a changé", e instanceof Error ? e.message : String(e));
    } finally { setSaving(false); }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-[15px]">{actionName(r.tool, r.action)}, sans demander</DialogTitle>
        <p className="text-[13px] text-muted-foreground">En dehors de ces limites, {agentName} vous demandera.</p>
      </DialogHeader>

      <div className="space-y-3.5 text-[13px]">
        {seen && (
          <Row label="À qui">
            <div className="space-y-2">
              <div className="flex gap-1.5">
                <Choice on={mode === "known"} onClick={() => setMode("known")}>Ceux déjà acceptés</Choice>
                <Choice on={mode === "list"} onClick={() => setMode("list")}>Une liste</Choice>
              </div>
              {mode === "list" && (
                <textarea value={list} onChange={(e) => setList(e.target.value)} rows={3} placeholder={"client@exemple.fr\nexemple.fr"} aria-label="Adresses ou domaines, un par ligne"
                  className="w-full resize-none rounded-md border border-border bg-background px-2.5 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-ring/20" />
              )}
            </div>
          </Row>
        )}
        <Row label="Par jour"><Input type="number" min={1} max={1000} value={perDay} onChange={(e) => setPerDay(e.target.value)} className="h-8 w-24" aria-label="Nombre par jour" /></Row>
        <Row label="Entre">
          <div className="flex flex-wrap items-center gap-2">
            <Pick value={from} onChange={setFrom} label="Heure de début" options={HOURS.slice(0, 24).map((h) => [String(h), `${h} h`])} />
            <span className="text-muted-foreground">et</span>
            <Pick value={to} onChange={setTo} label="Heure de fin" options={HOURS.slice(Number(from) + 1).map((h) => [String(h), `${h} h`])} />
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={weekdays} onChange={(e) => setWeekdays(e.target.checked)} /> en semaine</label>
          </div>
        </Row>
        {seen && <Row label="Montant maximum"><Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="Sans limite" className="h-8 w-32" aria-label="Montant maximum" /></Row>}
        {seen && <Row label="Départ après"><Pick value={delay} onChange={setDelay} label="Délai avant le départ" options={[["2", "2 minutes"], ["10", "10 minutes"], ["30", "30 minutes"], ["60", "1 heure"]]} /></Row>}
        <Row label="Vous en relisez"><Pick value={review} onChange={setReview} label="Part relue" options={[["5", "1 sur 5"], ["10", "1 sur 10"], ["20", "1 sur 20"], ["50", "1 sur 50"]]} /></Row>
        <Row label="Pendant"><Pick value={days} onChange={setDays} label="Durée" options={[["30", "30 jours"], ["90", "90 jours"], ["180", "180 jours"]]} /></Row>
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose}>Fermer</Button>
        <Button size="sm" disabled={!valid || saving} onClick={() => void save()}>
          {saving && <CircleNotchIcon className="h-3.5 w-3.5 animate-spin" />} {r.state === "active" ? "Enregistrer" : "Le laisser faire"}
        </Button>
      </div>
    </>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-[8.5rem_1fr] items-start gap-3"><span className="pt-1.5 text-muted-foreground">{label}</span><div className="min-w-0">{children}</div></div>
);
const Choice = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cn("h-8 rounded-lg border px-2.5 text-[12.5px] transition-colors", on ? "border-primary/60 bg-primary/5" : "border-border/60 hover:bg-muted/40")}>{children}</button>
);
function Pick({ value, onChange, label, options }: { value: string; onChange: (v: string) => void; label: string; options: string[][] }) {
  const all = options.some(([v]) => v === value) ? options : [[value, value], ...options];
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-auto min-w-[5.5rem] gap-2 text-[13px]" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>{all.map(([v, l]) => <SelectItem key={v} value={v!} className="text-[13px]">{l}</SelectItem>)}</SelectContent>
    </Select>
  );
}
