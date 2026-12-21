import type { ReactNode } from "react";
import { PlusIcon, XIcon } from "@phosphor-icons/react";

/**
 * En-tête des sections de « Quand il travaille » : un titre, quelques mots,
 * un bouton. Même rendu dans la page et dans le panneau.
 */
export function SectionHead({ title, hint, count, onAdd, addLabel = "Ajouter", open }: {
  title: string;
  hint?: string;
  count?: number;
  onAdd?: () => void;
  addLabel?: string;
  /** Le formulaire ou le catalogue est ouvert : le bouton le referme. */
  open?: boolean;
}) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-13 font-semibold">
          {title}
          {count ? <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">{count}</span> : null}
        </h2>
        {hint && <p className="mt-0.5 text-12 text-muted-foreground">{hint}</p>}
      </div>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-12 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {open ? <XIcon className="h-3.5 w-3.5" /> : <PlusIcon className="h-3.5 w-3.5" />}
          {open ? "Fermer" : addLabel}
        </button>
      )}
    </div>
  );
}

export function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="text-12 text-muted-foreground">{children}</p>;
}
