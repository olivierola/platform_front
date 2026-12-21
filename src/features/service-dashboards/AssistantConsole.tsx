import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AgentMarkdown } from "@/components/AgentMarkdown";
import { InlineUiProvider } from "@/features/internal-agents/UiBlocks";
import { ChatComposer } from "@/components/ui/chat-composer";
import { supabase } from "@/lib/supabase";
import { callEdge } from "@/lib/edge";
import { cn } from "@/lib/utils";
import { SwarmField, useDocumentTone } from "@/components/swarm/SwarmField";
import { MessageArtifacts, type AiArtifact } from "@/features/ai-agent/Artifacts";
import { DocumentCanvas } from "@/features/ai-agent/DocumentCanvas";

/**
 * LA CONSOLE.
 *
 * L'assistant existait déjà, mais en PANNEAU : une colonne à côté d'une page,
 * qui commentait ce qu'on avait sous les yeux. La console est l'inverse. Elle
 * occupe l'écran entier et ne commente rien : on lui demande, elle fait, et
 * elle rend le résultat en composants (indicateurs, graphiques, cartes d'objets,
 * renvois vers la page concernée) plutôt qu'en marche à suivre.
 *
 * Le moteur est le même (ai-agent-chat, et sa quarantaine d'outils). Ce qui
 * change tient en un drapeau : `surface: "console"`, qui ajoute au prompt la
 * doctrine de console — tu fais, tu montres, et tu ne renvoies jamais quelqu'un
 * vers un onglet pour une chose que tes outils savent faire.
 *
 * La conversation ouverte vit dans l'adresse (`/assistant/<id>`), donc un lien
 * se partage et un rechargement retombe sur le même fil.
 *
 * Lot 2 (16/12/2026) : on ne commence plus ici. La console est le haut de
 * l'accueil (HomeConsoleHero) ; ce qu'on y écrit arrive par
 * `/assistant/new?q=…`, part aussitôt, et s'affiche avant même la réponse.
 */

interface AiMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  metadata: { provider?: string; model?: string } | null;
  created_at: string;
}

export function AssistantConsole({
  workspaceId, projectId, conversationId, onConversation, initialPrompt, initialModel,
}: {
  workspaceId: string;
  projectId: string;
  /** La conversation ouverte, portée par l'adresse. `null` : un fil neuf. */
  conversationId: string | null;
  onConversation: (id: string | null) => void;
  /** La demande écrite sur l'accueil, envoyée dès l'ouverture d'un fil neuf. */
  initialPrompt?: string | null;
  initialModel?: string | null;
}) {
  const queryClient = useQueryClient();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [docMarkdown, setDocMarkdown] = useState<string | null>(null);
  const [docTitle, setDocTitle] = useState<string | undefined>(undefined);
  // Le message qui vient de partir : montré tout de suite, avant que le tour
  // finisse et que le fil le relise.
  const [pending, setPending] = useState<string | null>(null);
  const started = useRef(false);

  const { data: messages } = useQuery({
    queryKey: ["ai_messages", conversationId],
    enabled: !!conversationId,
    queryFn: async () => {
      const { data } = await supabase
        .from("ai_messages").select("*")
        .eq("conversation_id", conversationId!)
        .order("created_at", { ascending: true });
      return (data ?? []) as AiMessage[];
    },
  });

  const { data: artifacts } = useQuery({
    queryKey: ["ai_artifacts", conversationId],
    enabled: !!conversationId,
    queryFn: async () => {
      const { data } = await supabase
        .from("ai_artifacts")
        .select("id, message_id, kind, title, content, data, language, created_at")
        .eq("conversation_id", conversationId!)
        .order("created_at", { ascending: true });
      return (data ?? []) as AiArtifact[];
    },
  });

  const artifactsByMessage = useMemo(() => {
    const map: Record<string, AiArtifact[]> = {};
    for (const a of artifacts ?? []) (map[a.message_id] ??= []).push(a);
    return map;
  }, [artifacts]);

  // Le fil suit la dernière ligne écrite, y compris pendant que ça réfléchit.
  useEffect(() => {
    const el = scrollerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages?.length, sending]);

  // Changer de conversation vide le brouillon : il appartenait à l'autre fil.
  useEffect(() => { setError(null); }, [conversationId]);

  // La demande de l'accueil part une fois. Un rechargement pendant le tour ne
  // la renvoie pas : elle est notée le temps qu'il dure, et l'on retombe sur
  // l'accueil, où la conversation apparaîtra.
  useEffect(() => {
    if (!initialPrompt || conversationId || started.current) return;
    started.current = true;
    const key = `console-q:${initialPrompt}`;
    let inFlight = false;
    try { inFlight = Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 5 * 60_000; } catch { /* stockage bloqué */ }
    if (inFlight) { onConversation(null); return; }
    try { sessionStorage.setItem(key, String(Date.now())); } catch { /* stockage bloqué */ }
    void send(initialPrompt, initialModel ?? undefined).finally(() => {
      try { sessionStorage.removeItem(key); } catch { /* stockage bloqué */ }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function send(text?: string, model?: string) {
    const content = (text ?? input).trim();
    if (!content || sending) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setSending(true);
    setError(null);
    setInput("");
    setPending(content);
    try {
      const res = await callEdge<{ conversation_id: string }>("ai-agent-chat", {
        workspace_id: workspaceId,
        project_id: projectId,
        conversation_id: conversationId,
        message: content,
        // Le drapeau qui change la doctrine côté serveur : ici, la réponse EST
        // l'écran. Pas de snapshot de page : il n'y a pas de page derrière.
        surface: "console",
        ...(model && model !== "auto" ? { model } : {}),
      }, controller.signal);
      if (res.conversation_id !== conversationId) onConversation(res.conversation_id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["assistant_convos", projectId] }),
        queryClient.invalidateQueries({ queryKey: ["ai_messages", res.conversation_id] }),
        queryClient.invalidateQueries({ queryKey: ["ai_artifacts", res.conversation_id] }),
      ]);
      // La console écrit dans tout le produit : ce qu'elle vient de créer doit
      // apparaître dans les listes derrière elle, sans rechargement.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["internal_agents"] }),
        queryClient.invalidateQueries({ queryKey: ["workflows"] }),
        queryClient.invalidateQueries({ queryKey: ["resource_pools"] }),
        queryClient.invalidateQueries({ queryKey: ["rag_collections"] }),
        queryClient.invalidateQueries({ queryKey: ["pj_projects"] }),
      ]);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      abortRef.current = null;
      setSending(false);
      setPending(null);
    }
  }

  /** Arrêter le tour en cours. L'appel serveur peut encore aboutir : on cesse
   *  de l'attendre et on recharge le fil, pour voir ce qu'il a tout de même
   *  écrit. */
  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    if (conversationId) {
      queryClient.invalidateQueries({ queryKey: ["ai_messages", conversationId] });
      queryClient.invalidateQueries({ queryKey: ["ai_artifacts", conversationId] });
    }
  }

  const list = messages ?? [];
  const shownPending = pending && !list.some((m) => m.role === "user" && m.content === pending) ? pending : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl space-y-6 px-5 py-8">
          {list.map((m, i) => (
            <Turn
              key={m.id}
              message={m}
              artifacts={artifactsByMessage[m.id] ?? []}
              onOpenDoc={(md, title) => { setDocTitle(title); setDocMarkdown(md); }}
              onPick={(t) => void send(t)}
              optionsDisabled={sending || i !== list.length - 1}
            />
          ))}
          {shownPending && (
            <div className="flex justify-end">
              <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl bg-muted px-4 py-2.5 text-14 leading-relaxed text-foreground">
                {shownPending}
              </div>
            </div>
          )}
          {sending && <Thinking />}
        </div>
      </div>

      <div className="shrink-0 px-5 pb-5 pt-2">
        <ChatComposer
          value={input}
          onValueChange={setInput}
          onSubmit={({ message, model }) => void send(message, model)}
          loading={sending}
          running={sending}
          onStop={sending ? stop : undefined}
          placeholder="Demandez une action, un chiffre, un agent…"
        />
        {error && <p className="mt-2 text-center text-11 text-destructive">{error}</p>}
      </div>

      <DocumentCanvas
        open={docMarkdown !== null}
        onOpenChange={(o) => { if (!o) { setDocMarkdown(null); setDocTitle(undefined); } }}
        initialMarkdown={docMarkdown ?? ""}
        title={docTitle}
      />
    </div>
  );
}

/** Pendant un tour : une pastille de traits qui filent, plutôt qu'une roue. */
function Thinking() {
  const tone = useDocumentTone();
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-8 w-[120px] overflow-hidden rounded-full border border-border/60">
        <SwarmField tone={tone} density={0.03} maxCount={500} free={0.5} interactive={false} />
      </div>
      <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Je m'en occupe</span>
    </div>
  );
}

function Turn({
  message, artifacts, onOpenDoc, onPick, optionsDisabled,
}: {
  message: AiMessage;
  artifacts: AiArtifact[];
  onOpenDoc: (md: string, title?: string) => void;
  onPick: (text: string) => void;
  optionsDisabled: boolean;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl bg-muted px-4 py-2.5 text-14 leading-relaxed text-foreground">
          {message.content}
        </div>
      </div>
    );
  }
  return (
    <div className="min-w-0">
      {/* Le rendu partagé des agents : tableaux triables, code, et les blocs
          ```ui (indicateurs, graphiques, cartes d'objets, renvois). */}
      <InlineUiProvider onPick={onPick} optionsDisabled={optionsDisabled}>
        <div className="chat-prose break-words text-14">
          <AgentMarkdown content={message.content ?? ""} />
        </div>
      </InlineUiProvider>
      {artifacts.length > 0 && <MessageArtifacts artifacts={artifacts} onOpenDocument={onOpenDoc} />}
    </div>
  );
}
