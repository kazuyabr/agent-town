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

export function lsGet<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function lsSet(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    log.warn(`failed to write "${key}":`, err);
  }
}

// ── Domain-specific loaders ────────────────────────────

export function loadGatewayConfig(): GatewayConfig | null {
  return lsGet<GatewayConfig | null>(LS_CONFIG, null);
}

export function saveGatewayConfig(config: GatewayConfig) {
  lsSet(LS_CONFIG, config);
}

export function loadActiveSessionKey(): string | null {
  return lsGet<string | null>(LS_ACTIVE_KEY, null);
}

export function saveActiveSessionKey(key: string | undefined) {
  lsSet(LS_ACTIVE_KEY, key ?? null);
}

export function loadTasks(fallbackSessionKey: string): TaskItem[] {
  return lsGet<TaskItem[]>(LS_TASKS, []).map((task) => ({
    ...task,
    sessionKey: task.sessionKey ?? fallbackSessionKey,
  }));
}

export function saveTasks(tasks: TaskItem[]) {
  lsSet(LS_TASKS, tasks.slice(0, 200));
}

export function loadChat(fallbackSessionKey: string): ChatMessage[] {
  return lsGet<ChatMessage[]>(LS_CHAT, []).map((msg) => ({
    ...msg,
    sessionKey: msg.sessionKey ?? fallbackSessionKey,
  }));
}

export function saveChat(messages: ChatMessage[]) {
  lsSet(LS_CHAT, messages.slice(-400));
}

export function loadSessions(): SessionRecord[] {
  return lsGet<SessionRecord[]>(LS_SESSIONS, []);
}

export function saveSessions(sessions: SessionRecord[]) {
  lsSet(LS_SESSIONS, sessions.slice(0, MAX_SESSIONS));
}

export function loadSeatConfigs(): PersistedSeatConfig[] {
  return lsGet<PersistedSeatConfig[]>(LS_SEAT_CONFIG, []);
}

export function saveSeatConfigs(configs: PersistedSeatConfig[]) {
  lsSet(LS_SEAT_CONFIG, configs);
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

export function loadLogoName(): string {
  const stored = lsGet<string>(LS_LOGO_NAME, DEFAULT_LOGO_NAME);
  const trimmed = stored?.trim();
  return trimmed ? stored : DEFAULT_LOGO_NAME;
}

export function saveLogoName(name: string) {
  const trimmed = name.trim();
  lsSet(LS_LOGO_NAME, trimmed || DEFAULT_LOGO_NAME);
}

export function loadDocuments(fallbackSessionKey?: string): AgentDocument[] {
  const raw = lsGet<AgentDocument[]>(LS_DOCUMENTS, []);
  return raw.map((doc) => ({
    ...doc,
    readByCEO: doc.readByCEO ?? false,
    productService: doc.productService ?? DEFAULT_PRODUCT_SERVICE,
    sessionKey: doc.sessionKey ?? fallbackSessionKey ?? "",
  }));
}

export function saveDocuments(docs: AgentDocument[]) {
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
  lsSet(LS_DOCUMENTS, capped.slice(0, MAX_DOCUMENTS_PER_PRODUCT * 10));
}

export function loadCeoLanguage(): CeoLanguage {
  const raw = lsGet<string>(LS_CEO_LANGUAGE, DEFAULT_CEO_LANGUAGE);
  if (raw === "pt-BR" || raw === "en-US" || raw === "es-ES") return raw;
  return DEFAULT_CEO_LANGUAGE;
}

export function saveCeoLanguage(lang: CeoLanguage) {
  lsSet(LS_CEO_LANGUAGE, lang);
}

export function loadProductService(): string {
  return lsGet<string>(LS_PRODUCT_SERVICE, DEFAULT_PRODUCT_SERVICE);
}

export function saveProductService(value: string) {
  lsSet(LS_PRODUCT_SERVICE, value.trim());
}

// ── Voice Config (per-agent, localStorage key = agent-town:voice-{seatId}) ──

export function loadVoiceConfig(seatId: string): VoiceConfig | undefined {
  return lsGet<VoiceConfig | undefined>(`agent-town:voice-${seatId}`, undefined);
}

export function saveVoiceConfig(seatId: string, config: VoiceConfig) {
  // API key is stored in memory only, never persisted
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- destructured to exclude
  const { apiKey: _apiKey, ...safeConfig } = config;
  lsSet(`agent-town:voice-${seatId}`, safeConfig);
}

export function removeVoiceConfig(seatId: string) {
  try {
    localStorage.removeItem(`agent-town:voice-${seatId}`);
  } catch {
    // ignore
  }
}
