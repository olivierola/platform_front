// « Comment il travaille » : les réglages de travail d'un agent
// (internal_agents.work_settings, 0338).
//
// Sans dépendance : le moteur (harness/) et l'écran (src/features/agent-work)
// lisent le même fichier, pour que ce qui est affiché soit ce qui s'applique.
//
// Une ligne vide ou illisible vaut « automatique » : le comportement d'avant.

export type EngineId = "claude" | "deepagents" | "openai-agents";
export type WorkPreset = "auto" | "fast" | "thorough" | "careful" | "custom";
export type WorkTier = "auto" | "light" | "standard" | "heavy";
export type PlanMode = "auto" | "none" | "list" | "approve";
export type VerifyMode = "auto" | "none" | "strict";

export interface WorkSettings {
  preset: WorkPreset;
  engine: EngineId;
  /** Ce qu'il relit avant de commencer, et quand il résume son historique. */
  context: { memory: boolean; teamMemory: boolean; recentWork: boolean; summarizeAt: number };
  plan: PlanMode;
  models: { plan: WorkTier; act: WorkTier };
  /** Peut-il confier une partie du travail à des spécialistes ? */
  helpers: boolean;
  /** Demander avant chaque écriture, même si ses autorisations le laisseraient faire. */
  askBeforeWriting: boolean;
  verify: {
    mode: VerifyMode;
    /** Ce qui doit être vrai à la fin, en clair. */
    conditions: string[];
    /** Un second modèle relit le travail. */
    reviewer: boolean;
    /** Combien de fois il reprend un travail qui ne passe pas. */
    retries: number;
  };
  limits: {
    /** Échecs d'outils d'affilée avant l'arrêt ; 0 : il s'adapte seul. */
    failures: number;
    /** Minutes sans activité avant l'arrêt. */
    idleMinutes: number;
  };
}

export const ENGINE_IDS: EngineId[] = ["claude", "deepagents", "openai-agents"];
export const PRESETS: WorkPreset[] = ["auto", "fast", "thorough", "careful", "custom"];
const PLANS: PlanMode[] = ["auto", "none", "list", "approve"];
const TIERS: WorkTier[] = ["auto", "light", "standard", "heavy"];
const VERIFY: VerifyMode[] = ["auto", "none", "strict"];
export const SUMMARIZE_CHOICES = [50, 70, 85];
export const MAX_CONDITIONS = 6;

const AUTO: WorkSettings = {
  preset: "auto",
  engine: "claude",
  context: { memory: true, teamMemory: true, recentWork: true, summarizeAt: 70 },
  plan: "auto",
  models: { plan: "auto", act: "auto" },
  helpers: true,
  askBeforeWriting: false,
  verify: { mode: "auto", conditions: [], reviewer: false, retries: 2 },
  limits: { failures: 0, idleMinutes: 10 },
};

const clone = (w: WorkSettings): WorkSettings => ({
  ...w, context: { ...w.context }, models: { ...w.models }, verify: { ...w.verify, conditions: [...w.verify.conditions] }, limits: { ...w.limits },
});

/** Les réglages d'un mode tout fait. « Sur mesure » part d'automatique. */
export function presetSettings(preset: WorkPreset, engine: EngineId = "claude"): WorkSettings {
  const w = clone(AUTO);
  w.preset = preset;
  w.engine = engine;
  if (preset === "fast") {
    w.context.recentWork = false;
    w.plan = "none";
    w.models.act = "light";
    w.helpers = false;
    w.verify.mode = "none";
    w.verify.retries = 0;
  } else if (preset === "thorough") {
    w.plan = "list";
    w.models = { plan: "heavy", act: "heavy" };
    w.verify = { ...w.verify, mode: "strict", reviewer: true, retries: 3 };
  } else if (preset === "careful") {
    w.plan = "approve";
    w.askBeforeWriting = true;
    w.verify = { ...w.verify, mode: "strict" };
    w.limits.failures = 3;
  }
  return w;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
const pick = <T extends string>(v: unknown, among: T[], or: T): T => (among.includes(v as T) ? v as T : or);
const bool = (v: unknown, or: boolean): boolean => (typeof v === "boolean" ? v : or);
const int = (v: unknown, min: number, max: number, or: number): number => {
  const n = Math.round(Number(v));
  return v === null || v === undefined || v === "" || !Number.isFinite(n) ? or : Math.min(max, Math.max(min, n));
};

/**
 * Les réglages qui s'appliquent vraiment. Un mode tout fait impose les siens ;
 * le moteur et les conditions de réussite, eux, restent ceux de l'agent.
 */
export function workSettings(raw: unknown): WorkSettings {
  const r = obj(raw);
  const preset = pick(r.preset, PRESETS, "auto");
  const base = presetSettings(preset, pick(r.engine, ENGINE_IDS, "claude"));
  const v = obj(r.verify);
  base.verify.conditions = (Array.isArray(v.conditions) ? v.conditions : [])
    .map((c) => String(c ?? "").trim().slice(0, 300)).filter(Boolean).slice(0, MAX_CONDITIONS);
  if (preset !== "custom") return base;
  const c = obj(r.context), m = obj(r.models), l = obj(r.limits);
  return {
    ...base,
    context: {
      memory: bool(c.memory, true), teamMemory: bool(c.teamMemory, true), recentWork: bool(c.recentWork, true),
      summarizeAt: SUMMARIZE_CHOICES.includes(Number(c.summarizeAt)) ? Number(c.summarizeAt) : 70,
    },
    plan: pick(r.plan, PLANS, "auto"),
    models: { plan: pick(m.plan, TIERS, "auto"), act: pick(m.act, TIERS, "auto") },
    helpers: bool(r.helpers, true),
    askBeforeWriting: bool(r.askBeforeWriting, false),
    verify: { ...base.verify, mode: pick(v.mode, VERIFY, "auto"), reviewer: bool(v.reviewer, false), retries: int(v.retries, 0, 4, 2) },
    limits: { failures: int(l.failures, 0, 12, 0), idleMinutes: int(l.idleMinutes, 2, 120, 10) },
  };
}

/** Ce qui s'enregistre : rien de plus que ce qui diffère d'« automatique ». */
export function packWorkSettings(w: WorkSettings): Record<string, unknown> {
  if (w.preset === "custom") return { ...clone(w) };
  return {
    ...(w.preset !== "auto" ? { preset: w.preset } : {}),
    ...(w.engine !== "claude" ? { engine: w.engine } : {}),
    ...(w.verify.conditions.length ? { verify: { conditions: w.verify.conditions } } : {}),
  };
}

// ── Les moteurs ─────────────────────────────────────────────────────────────

/** Un réglage que certains moteurs ne savent pas appliquer. */
export type EngineSetting = "summarizeAt" | "helpers" | "files";

export interface EngineInfo {
  id: EngineId;
  label: string;
  /** Quand le choisir, en une phrase. */
  when: string;
  /** Peut-on le choisir ? */
  ready: boolean;
  /** Ce qu'il ne sait pas faire, et pourquoi : le réglage reste visible, grisé. */
  cannot: Partial<Record<EngineSetting, string>>;
}

export const ENGINES: Record<EngineId, EngineInfo> = {
  claude: {
    id: "claude", label: "Claude Agent SDK",
    when: "Le plus complet.", ready: true,
    cannot: {},
  },
  deepagents: {
    id: "deepagents", label: "Deep Agents (LangChain)",
    when: "Pour les modèles autres que Claude : il leur parle directement.", ready: false,
    cannot: { files: "Ce moteur n'a pas de dossier de travail dans Cyber." },
  },
  "openai-agents": {
    id: "openai-agents", label: "OpenAI Agents SDK",
    when: "Pour les modèles OpenAI et compatibles.", ready: false,
    cannot: {
      files: "Ce moteur n'a pas de dossier de travail dans Cyber.",
      summarizeAt: "Ce moteur ne résume pas son historique : Cyber retire seulement les anciens résultats.",
    },
  },
};
