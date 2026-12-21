import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { RobotIcon, FlowArrowIcon, KanbanIcon, ChartBarIcon } from "@phosphor-icons/react";
import { ChatComposer } from "@/components/ui/chat-composer";
import { SwarmField, useDocumentTone } from "@/components/swarm/SwarmField";

/**
 * L'accueil commence par la console (lot 2, 16/12/2026).
 *
 * Il y avait deux accueils : la Console (« Que faisons-nous ? », plein écran)
 * et, juste en dessous dans le menu, l'Accueil, fait de tuiles à zéro. On ne
 * savait pas lequel ouvrir. La console est maintenant le haut de l'accueil :
 * on écrit, et la conversation s'ouvre en plein écran (`/assistant/new?q=…`),
 * où elle continue. En dessous de ce bandeau, ce qui attend une décision.
 */

/** Ce que la console sait faire, dit par l'exemple : un clic envoie la
 *  demande telle quelle, la première fois on ne sait pas encore quoi écrire. */
const SUGGESTIONS = [
  {
    icon: RobotIcon, label: "Construire un agent",
    prompt: "Crée un agent qui trie les tickets de support entrants, répond aux questions courantes en citant notre documentation, et escalade le reste. Donne-lui ce dont il a besoin.",
  },
  {
    icon: FlowArrowIcon, label: "Automatiser un travail",
    prompt: "Automatise ceci : chaque lundi matin, relever les missions en retard, en faire un résumé, et le poster là où l'équipe le lira.",
  },
  {
    icon: KanbanIcon, label: "Lancer une mission",
    prompt: "Ouvre une mission pour préparer le lancement de notre prochaine version, découpe-la en tâches et confie-les aux bons agents.",
  },
  {
    icon: ChartBarIcon, label: "Voir les chiffres",
    prompt: "Fais-moi le point sur ce service : activité des agents, coûts des modèles, ce qui a échoué cette semaine. En indicateurs et en graphiques.",
  },
] as const;

export function consoleHref(base: string, prompt: string, model?: string | null): string {
  const m = model && model !== "auto" ? `&model=${encodeURIComponent(model)}` : "";
  return `${base}/assistant/new?q=${encodeURIComponent(prompt)}${m}`;
}

export function HomeConsoleHero({ base, name }: { base: string; name: string | null }) {
  const navigate = useNavigate();
  const tone = useDocumentTone();
  const [input, setInput] = useState("");
  const now = new Date();
  const hour = now.getHours();
  const hello = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
  const day = now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short" });

  const send = (prompt: string, model?: string | null) => {
    if (!prompt.trim()) return;
    navigate(consoleHref(base, prompt.trim(), model));
  };

  return (
    <section className="relative mb-6 mt-3 overflow-hidden rounded-[22px] border border-border bg-card px-7 pb-6 pt-8">
      <SwarmField
        tone={tone}
        density={0.0042}
        maxCount={3500}
        style={{ maskImage: "linear-gradient(to left, black 20%, transparent 60%)", WebkitMaskImage: "linear-gradient(to left, black 20%, transparent 60%)" }}
      />
      <div className="relative max-w-[680px]">
        <p className="font-mono text-12 text-muted-foreground">
          <span className="capitalize">{day}</span> · {hello}{name ? ` ${name}` : ""}
        </p>
        <h1 className="mt-3 text-[40px] font-medium leading-[1.02] tracking-[-0.035em]">
          Que faisons-<span className="sd-swarm-text">nous ?</span>
        </h1>
        <ChatComposer
          className="mx-0 mt-5 max-w-none items-stretch"
          value={input}
          onValueChange={setInput}
          onSubmit={({ message, model }) => send(message, model)}
          placeholder="Demandez une action, un chiffre, un agent…"
        />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => send(s.prompt)}
              title={s.prompt}
              className="flex items-center gap-1.5 rounded-full border border-border/70 bg-background/70 px-3 py-1.5 text-12 text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
            >
              <s.icon className="h-3.5 w-3.5" /> {s.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
