/**
 * localStorage persistence helpers.
 *
 * Centralizes all read/write operations so the store
 * doesn't need to know about serialization details.
 */

import type {
  TaskItem,
  ChatMessage,
  GatewayConfig,
  SessionRecord,
  SeatType,
  AgentConfig,
  AgentDocument,
  CeoLanguage,
  VoiceConfig,
} from "@/types/game";
import { createLogger } from "./logger";
import {
  LS_CONFIG,
  LS_TASKS,
  LS_CHAT,
  LS_SESSIONS,
  LS_ACTIVE_KEY,
  LS_SEAT_CONFIG,
  LS_BGM_VOLUME,
  LS_ONBOARDING_DONE,
  LS_LOGO_NAME,
  LS_DOCUMENTS,
  LS_CEO_LANGUAGE,
  LS_PRODUCT_SERVICE,
  DEFAULT_BGM_VOLUME,
  DEFAULT_LOGO_NAME,
  DEFAULT_CEO_LANGUAGE,
  DEFAULT_PRODUCT_SERVICE,
  MAX_SESSIONS,
  MAX_DOCUMENTS_PER_PRODUCT,
} from "./constants";

const log = createLogger("Persistence");

export interface PersistedSeatConfig {
  seatId: string;
  label?: string;
  seatType?: SeatType;
  roleTitle?: string;
  assigned?: boolean;
  spriteKey?: string;
  spritePath?: string;
  agentConfig?: AgentConfig;
}

// ── Generic helpers ────────────────────────────────────

export function getScopedKey(slug: string, key: string): string {
  // If slug is empty or "default", we can use a base key, but better to always scope.
  const cleanSlug = slug.trim().toLowerCase() || "main";
  return `agent-town:${cleanSlug}:${key.replace("agent-town:", "")}`;
}

export function lsGet<T>(key: string, fallback: T, slug?: string): T {
  if (typeof window === "undefined") return fallback;
  try {
    const effectiveKey = slug ? getScopedKey(slug, key) : key;
    const raw = localStorage.getItem(effectiveKey);

    // Fallback to global key if scoped key is missing (migration support)
    if (!raw && slug) {
      const globalRaw = localStorage.getItem(key);
      if (globalRaw) {
        log.info(`migrating "${key}" to scoped key "${effectiveKey}"`);
        localStorage.setItem(effectiveKey, globalRaw);
        return JSON.parse(globalRaw) as T;
      }
    }

    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function lsSet(key: string, value: unknown, slug?: string) {
  try {
    const effectiveKey = slug ? getScopedKey(slug, key) : key;
    localStorage.setItem(effectiveKey, JSON.stringify(value));
  } catch (err) {
    const effectiveKey = slug ? getScopedKey(slug, key) : key;
    log.warn(`failed to write "${effectiveKey}":`, err);
  }
}

// ── Domain-specific loaders ────────────────────────────

export function loadGatewayConfig(slug: string): GatewayConfig | null {
  return lsGet<GatewayConfig | null>(LS_CONFIG, null, slug);
}

export function saveGatewayConfig(slug: string, config: GatewayConfig) {
  lsSet(LS_CONFIG, config, slug);
}

export function loadActiveSessionKey(slug: string): string | null {
  return lsGet<string | null>(LS_ACTIVE_KEY, null, slug);
}

export function saveActiveSessionKey(slug: string, key: string | undefined) {
  lsSet(LS_ACTIVE_KEY, key ?? null, slug);
}

export function loadTasks(slug: string, fallbackSessionKey: string): TaskItem[] {
  return lsGet<TaskItem[]>(LS_TASKS, [], slug).map((task) => ({
    ...task,
    sessionKey: task.sessionKey ?? fallbackSessionKey,
  }));
}

export function saveTasks(slug: string, tasks: TaskItem[]) {
  lsSet(LS_TASKS, tasks.slice(0, 200), slug);
}

export function loadChat(slug: string, fallbackSessionKey: string): ChatMessage[] {
  return lsGet<ChatMessage[]>(LS_CHAT, [], slug).map((msg) => ({
    ...msg,
    sessionKey: msg.sessionKey ?? fallbackSessionKey,
  }));
}

export function saveChat(slug: string, messages: ChatMessage[]) {
  lsSet(LS_CHAT, messages.slice(-400), slug);
}

export function loadSessions(slug: string): SessionRecord[] {
  return lsGet<SessionRecord[]>(LS_SESSIONS, [], slug);
}

export function saveSessions(slug: string, sessions: SessionRecord[]) {
  lsSet(LS_SESSIONS, sessions.slice(0, MAX_SESSIONS), slug);
}

export function loadSeatConfigs(slug: string): PersistedSeatConfig[] {
  return lsGet<PersistedSeatConfig[]>(LS_SEAT_CONFIG, [], slug);
}

export function saveSeatConfigs(slug: string, configs: PersistedSeatConfig[]) {
  lsSet(LS_SEAT_CONFIG, configs, slug);
}

export function loadBgmVolume(): number {
  return lsGet<number>(LS_BGM_VOLUME, DEFAULT_BGM_VOLUME);
}

export function saveBgmVolume(volume: number) {
  lsSet(LS_BGM_VOLUME, volume);
}

export function loadOnboardingDone(): boolean {
  return lsGet<boolean>(LS_ONBOARDING_DONE, false);
}

export function saveOnboardingDone() {
  lsSet(LS_ONBOARDING_DONE, true);
}

export function loadLogoName(slug: string): string {
  const stored = lsGet<string>(LS_LOGO_NAME, DEFAULT_LOGO_NAME, slug);
  const trimmed = stored?.trim();
  return trimmed ? stored : DEFAULT_LOGO_NAME;
}

export function saveLogoName(slug: string, name: string) {
  const trimmed = name.trim();
  lsSet(LS_LOGO_NAME, trimmed || DEFAULT_LOGO_NAME, slug);
}

export function loadDocuments(slug: string, fallbackSessionKey?: string): AgentDocument[] {
  const raw = lsGet<AgentDocument[]>(LS_DOCUMENTS, [], slug);
  return raw.map((doc) => ({
    ...doc,
    readByCEO: doc.readByCEO ?? false,
    productService: doc.productService ?? DEFAULT_PRODUCT_SERVICE,
    sessionKey: doc.sessionKey ?? fallbackSessionKey ?? "",
  }));
}

export function saveDocuments(slug: string, docs: AgentDocument[]) {
  // Cap per product/service to MAX_DOCUMENTS_PER_PRODUCT
  const byProduct = new Map<string, AgentDocument[]>();
  for (const doc of docs) {
    const key = doc.productService || "__default__";
    const arr = byProduct.get(key) ?? [];
    arr.push(doc);
    byProduct.set(key, arr);
  }
  const capped: AgentDocument[] = [];
  for (const arr of byProduct.values()) {
    // Keep most recent first (docs are already newest-first)
    capped.push(...arr.slice(0, MAX_DOCUMENTS_PER_PRODUCT));
  }
  // Global cap to avoid unbounded growth across many products
  lsSet(LS_DOCUMENTS, capped.slice(0, MAX_DOCUMENTS_PER_PRODUCT * 10), slug);
}

export function loadCeoLanguage(slug: string): CeoLanguage {
  const raw = lsGet<string>(LS_CEO_LANGUAGE, DEFAULT_CEO_LANGUAGE, slug);
  if (raw === "pt-BR" || raw === "en-US" || raw === "es-ES") return raw;
  return DEFAULT_CEO_LANGUAGE;
}

export function saveCeoLanguage(slug: string, lang: CeoLanguage) {
  lsSet(LS_CEO_LANGUAGE, lang, slug);
}

export function loadProductService(slug: string): string {
  return lsGet<string>(LS_PRODUCT_SERVICE, DEFAULT_PRODUCT_SERVICE, slug);
}

export function saveProductService(slug: string, value: string) {
  lsSet(LS_PRODUCT_SERVICE, value.trim(), slug);
}

// ── Voice Config (per-agent, localStorage key = agent-town:voice-{seatId}) ──

export function loadVoiceConfig(slug: string, seatId: string): VoiceConfig | undefined {
  return lsGet<VoiceConfig | undefined>(`agent-town:voice-${seatId}`, undefined, slug);
}

export function saveVoiceConfig(slug: string, seatId: string, config: VoiceConfig) {
  // API key is stored in memory only, never persisted
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- destructured to exclude
  const { apiKey: _apiKey, ...safeConfig } = config;
  lsSet(`agent-town:voice-${seatId}`, safeConfig, slug);
}

export function removeVoiceConfig(slug: string, seatId: string) {
  try {
    const key = getScopedKey(slug, `agent-town:voice-${seatId}`);
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}
