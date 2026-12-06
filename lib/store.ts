"use client";

import {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useRef,
  useEffect,
  type Dispatch,
  type ReactNode,
} from "react";
import React from "react";
import type {
  SeatState,
  TaskItem,
  GatewayConfig,
  ChatMessage,
  ChatAttachment,
  CeoLanguage,
  VoiceConfig,
} from "@/types/game";
import type { StudioSnapshot } from "@/types/game";
import { gameEvents } from "./events";
import {
  type PersistedSeatConfig,
  loadGatewayConfig,
  loadActiveSessionKey,
  loadTasks,
  loadChat,
  loadSessions,
  loadSeatConfigs,
  loadDocuments,
  loadCeoLanguage,
  loadProductService,
  saveTasks,
  saveChat,
  saveSessions,
  saveSeatConfigs,
  saveDocuments,
  saveCeoLanguage,
  saveProductService,
  saveActiveSessionKey,
} from "./persistence";
import {
  type Action,
  reducer,
  initialState,
  findTask,
  mergeDiscoveredSeats,
  MAIN_SESSION_KEY,
} from "./reducer";
import { useGateway } from "./hooks/useGateway";
import { useSession } from "./hooks/useSession";
import { useTaskRouter } from "./hooks/useTaskRouter";
import { getAgentProvider, getDefaultGatewayUrl, normalizeLocalGatewayUrl } from "./utils";

// ── Context ────────────────────────────────────────────

interface StudioContextValue {
  state: StudioSnapshot;
  connect: (config?: GatewayConfig) => void;
  disconnect: () => void;
  assignTask: (message: string, seatId?: string, attachments?: ChatAttachment[]) => void;
  updateSeatConfig: (seatId: string, patch: Partial<SeatState>) => void;
  newSession: () => void;
  switchSession: (sessionKey: string) => void;
  prepareSessionForSeat: (seatId: string) => Promise<void>;
  newSessionForSeat: (seatId: string) => void;
  getBoundSessionForSeat: (seatId: string) => string | undefined;
  loadSessionChat: (sessionKey: string) => Promise<ChatMessage[]>;
  markDocumentRead: (documentId: string) => void;
  markDocumentReviewed: (documentId: string) => void;
  markAllDocumentsRead: () => void;
  markAllConversationsRead: () => void;
  setCeoLanguage: (lang: CeoLanguage) => void;
  setProductService: (value: string) => void;
  setAgentVoice: (seatId: string, voice: VoiceConfig | undefined) => void;
  openBrowserPanel: (url: string, seatId?: string) => void;
  closeBrowserPanel: (panelId: string) => void;
  getExternalGatewayConfig: () => Promise<{ url: string; hasToken: boolean } | null>;
  setExternalGatewayConfig: (url: string, token?: string) => Promise<boolean>;
  removeExternalGatewayConfig: () => Promise<boolean>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error("useStudio must be used within StudioProvider");
  return ctx;
}

// ── Provider ───────────────────────────────────────────

export function StudioProvider({ children, slug }: { children: ReactNode; slug: string }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const dispatchRef = useRef<Dispatch<Action>>(dispatch);
  dispatchRef.current = dispatch;
  const tasksRef = useRef<TaskItem[]>(state.tasks);
  tasksRef.current = state.tasks;
  const seatsRef = useRef<SeatState[]>(state.seats);
  seatsRef.current = state.seats;
  const seatConfigRef = useRef<PersistedSeatConfig[]>([]);
  const activeSessionKeyRef = useRef<string | undefined>(undefined);
  const taskCounterRef = useRef(0);
  const productServiceRef = useRef<string>(state.productService ?? "");
  productServiceRef.current = state.productService;

  const setActiveSessionKey = useCallback((sessionKey?: string) => {
    activeSessionKeyRef.current = sessionKey;
    saveActiveSessionKey(slug, sessionKey);
    dispatchRef.current({ type: "SET_ACTIVE_SESSION", sessionKey });
  }, [slug]);

  // ── Gateway hook ──
  const gateway = useGateway({
    dispatch: dispatchRef,
    tasks: tasksRef,
    seats: seatsRef,
    activeSessionKey: activeSessionKeyRef,
    setActiveSessionKey,
    taskCounter: taskCounterRef,
    productService: productServiceRef,
    slug,
  });

  const setActiveSessionKeyDirect = useCallback((key: string | undefined) => {
    activeSessionKeyRef.current = key;
  }, []);

  // ── Session hook ──
  const session = useSession({
    dispatch: dispatchRef,
    clientRef: gateway.clientRef,
    activeSessionKey: activeSessionKeyRef,
    setActiveSessionKey: setActiveSessionKeyDirect,
    seenStarts: gateway.seenStartsRef,
    bubbleAccum: gateway.bubbleAccumRef,
    stoppedRunIds: gateway.stoppedRunIdsRef,
    slug,
  });

  // ── Task router hook ──
  const taskRouter = useTaskRouter({
    dispatch: dispatchRef,
    clientRef: gateway.clientRef,
    tasks: tasksRef,
    seats: seatsRef,
    activeSessionKey: activeSessionKeyRef,
    seatIdToSessionKey: session.seatIdToSessionKeyRef,
    stoppedRunIds: gateway.stoppedRunIdsRef,
    runActors: gateway.runActorRef,
    nextTaskId: () => `aw_task_${++taskCounterRef.current}_${Date.now()}`,
  });

  // ── Bootstrap: restore persisted state + auto-connect ──
  const inflightTaskIdsRef = useRef<string[]>([]);

  useEffect(() => {
    const savedConfig = loadGatewayConfig(slug);
    const effectiveSavedConfig = savedConfig
      ? { ...savedConfig, url: normalizeLocalGatewayUrl(savedConfig.url) }
      : null;
    if (effectiveSavedConfig) gateway.configRef.current = effectiveSavedConfig;

    const savedActiveKey = loadActiveSessionKey(slug);
    const fallbackSessionKey = savedActiveKey ?? MAIN_SESSION_KEY;
    const tasks = loadTasks(slug, fallbackSessionKey);
    const chat = loadChat(slug, fallbackSessionKey);
    const sessions = loadSessions(slug);
    const seatConfigs = loadSeatConfigs(slug);
    const documents = loadDocuments(slug, fallbackSessionKey);
    const ceoLanguage = loadCeoLanguage(slug);
    const productService = loadProductService(slug);
    seatConfigRef.current = seatConfigs;
    const hasRestoredData =
      tasks.length > 0 ||
      chat.length > 0 ||
      sessions.length > 0 ||
      documents.length > 0 ||
      ceoLanguage !== "pt-BR" ||
      productService !== "";
    activeSessionKeyRef.current =
      savedActiveKey ?? (hasRestoredData ? MAIN_SESSION_KEY : undefined);

    if (hasRestoredData) {
      dispatch({
        type: "RESTORE",
        tasks,
        chatMessages: chat,
        sessions,
        activeSessionKey: fallbackSessionKey,
        documents,
        ceoLanguage,
        productService,
      });
    } else {
      // Ensure defaults are in state even without restored data
      dispatch({
        type: "RESTORE",
        tasks: [],
        chatMessages: [],
        sessions: [],
        activeSessionKey: activeSessionKeyRef.current,
        documents: [],
        ceoLanguage,
        productService,
      });
    }
    if (activeSessionKeyRef.current) {
      dispatch({ type: "SET_ACTIVE_SESSION", sessionKey: activeSessionKeyRef.current });
      saveActiveSessionKey(slug, activeSessionKeyRef.current);
    }

    // Track inflight tasks so other effects can reference them
    const inflight = tasks.filter(
      (t) => t.status === "running" || t.status === "submitted" || t.status === "returning",
    );
    inflightTaskIdsRef.current = inflight.map((t) => t.taskId);
    for (const t of inflight) {
      if (t.runId) gateway.seenStartsRef.current.add(t.runId);
      gateway.seenStartsRef.current.add(t.taskId);
      if (t.actorName && t.runId) gateway.runActorRef.current.set(t.runId, t.actorName);
    }

    // Auto-connect: immediately for Auggie (no config needed), or if config was saved for OpenClaw
    if (getAgentProvider() === "auggie") {
      const t = setTimeout(
        () => gateway.connectImpl({ url: getDefaultGatewayUrl(), token: "" }),
        80,
      );
      return () => clearTimeout(t);
    }
    if (effectiveSavedConfig?.url) {
      const t = setTimeout(() => gateway.connectImpl(effectiveSavedConfig), 80);
      return () => clearTimeout(t);
    }
    // Try to auto-detect and connect to local OpenClaw gateway on localhost
    if (typeof window !== "undefined") {
      const isLocalhost =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";
      if (isLocalhost && getAgentProvider() === "openclaw") {
        // Attempt connection to default OpenClaw gateway port (18789)
        const openclawDefaultUrl = "ws://localhost:18789/";
        const t = setTimeout(
          () => gateway.connectImpl({ url: openclawDefaultUrl, token: "" }),
          500, // Slightly delayed to let things settle
        );
        return () => clearTimeout(t);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  useEffect(() => {
    const unsub = gameEvents.on("seats-discovered", (discovered) => {
      const mergedSeats = mergeDiscoveredSeats(discovered, seatConfigRef.current, seatsRef.current);
      dispatchRef.current({ type: "SYNC_SEATS", seats: mergedSeats });

      for (const task of tasksRef.current) {
        if (
          task.seatId &&
          (task.status === "running" || task.status === "submitted" || task.status === "returning")
        ) {
          dispatchRef.current({
            type: "PATCH_SEAT_RUNTIME",
            seatId: task.seatId,
            patch: {
              status: task.status === "returning" ? "returning" : "running",
              runId: task.runId ?? task.taskId,
              taskSnippet: task.message.slice(0, 28),
              startedAt: task.createdAt,
            },
          });
        }
      }
    });
    return unsub;
  }, []);

  // ── Stale task cleanup: mark inflight tasks as interrupted after timeout ──
  useEffect(() => {
    const inflightIds = inflightTaskIdsRef.current;
    if (inflightIds.length === 0) return;

    const timer = setTimeout(() => {
      for (const taskId of inflightIds) {
        const current = findTask(tasksRef.current, taskId);
        if (
          current &&
          (current.status === "running" ||
            current.status === "submitted" ||
            current.status === "returning")
        ) {
          dispatchRef.current({
            type: "UPDATE_TASK",
            taskId: current.taskId,
            patch: { status: "interrupted", completedAt: new Date().toISOString() },
          });
          if (current.runId) {
            dispatchRef.current({
              type: "SET_SEAT_STATUS",
              runId: current.runId,
              status: "empty",
            });
          }
        }
      }
    }, 20_000);

    return () => clearTimeout(timer);
  }, []);

  // ── Persist tasks + chat + sessions ──
  useEffect(() => {
    saveTasks(slug, state.tasks);
    saveChat(slug, state.chatMessages);
    saveSessions(slug, state.sessions);
  }, [slug, state.tasks, state.chatMessages, state.sessions]);

  // ── Persist documents + ceoLanguage + productService ──
  useEffect(() => {
    saveDocuments(slug, state.documents);
  }, [slug, state.documents]);

  useEffect(() => {
    saveCeoLanguage(slug, state.ceoLanguage);
  }, [slug, state.ceoLanguage]);

  useEffect(() => {
    saveProductService(slug, state.productService);
  }, [slug, state.productService]);

  useEffect(() => {
    const configs: PersistedSeatConfig[] = state.seats.map((seat) => ({
      seatId: seat.seatId,
      label: seat.label,
      seatType: seat.seatType,
      roleTitle: seat.roleTitle,
      assigned: seat.assigned,
      spriteKey: seat.spriteKey,
      spritePath: seat.spritePath,
      agentConfig: seat.agentConfig,
    }));
    seatConfigRef.current = configs;
    saveSeatConfigs(slug, configs);
    gameEvents.emit("seat-configs-updated", state.seats);

    // Sync worker roster to server for auggie MCP dispatch (skip in non-auggie mode to avoid 404)
    if (typeof window !== "undefined" && getAgentProvider() === "auggie") {
      fetch("/api/internal/seat-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seats: configs }),
      }).catch(() => {
        /* ignore network errors */
      });
    }
  }, [slug, state.seats]);

  // ── Cleanup ──
  useEffect(() => {
    const sessionTimer = gateway.sessionRefreshTimerRef;
    const bubbleTimers = gateway.bubbleThrottleTimersRef;
    const client = gateway.clientRef;
    return () => {
      if (sessionTimer.current) {
        clearTimeout(sessionTimer.current);
      }
      for (const timer of bubbleTimers.current.values()) {
        clearTimeout(timer);
      }
      client.current?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateSeatConfig = useCallback((seatId: string, patch: Partial<SeatState>) => {
    dispatchRef.current({ type: "UPDATE_SEAT_CONFIG", seatId, patch });
  }, []);

  const markDocumentRead = useCallback((documentId: string) => {
    dispatchRef.current({ type: "MARK_DOCUMENT_READ", documentId });
  }, []);

  const markDocumentReviewed = useCallback((documentId: string) => {
    dispatchRef.current({ type: "MARK_DOCUMENT_REVIEWED", documentId });
  }, []);

  const markAllDocumentsRead = useCallback(() => {
    dispatchRef.current({ type: "MARK_ALL_DOCUMENTS_READ" });
  }, []);

  const markAllConversationsRead = useCallback(() => {
    dispatchRef.current({ type: "MARK_ALL_CONVERSATIONS_READ" });
  }, []);

  const setCeoLanguage = useCallback((language: CeoLanguage) => {
    dispatchRef.current({ type: "SET_CEO_LANGUAGE", language });
  }, []);

  const setProductService = useCallback((value: string) => {
    dispatchRef.current({ type: "SET_PRODUCT_SERVICE", productService: value.trim() });
  }, []);

  const setAgentVoice = useCallback((seatId: string, voice: VoiceConfig | undefined) => {
    dispatchRef.current({ type: "SET_AGENT_VOICE", seatId, voice });
  }, []);

  // Multi-panel support for browser
  const openBrowserPanel = useCallback((url: string, seatId?: string) => {
    const id = `browser-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    dispatchRef.current({
      type: "ADD_BROWSER_PANEL",
      panel: { id, open: true, url, seatId },
    });
  }, []);

  const closeBrowserPanel = useCallback((panelId: string) => {
    dispatchRef.current({ type: "CLOSE_BROWSER_PANEL", panelId });
  }, []);

  // External gateway config (Q10/Q11)
  const getExternalGatewayConfig = useCallback(async (): Promise<{ url: string; hasToken: boolean } | null> => {
    try {
      const res = await fetch("/api/gateway-config");
      if (!res.ok) return null;
      const data = await res.json();
      return data.config ?? null;
    } catch {
      return null;
    }
  }, []);

  const setExternalGatewayConfig = useCallback(async (url: string, token?: string): Promise<boolean> => {
    try {
      const res = await fetch("/api/gateway-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, token }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }, []);

  const removeExternalGatewayConfig = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch("/api/gateway-config", { method: "DELETE" });
      return res.ok;
    } catch {
      return false;
    }
  }, []);

  return React.createElement(
    StudioContext.Provider,
    {
      value: {
        state,
        connect: gateway.connect,
        disconnect: gateway.disconnect,
        assignTask: taskRouter.assignTask,
        updateSeatConfig,
        newSession: session.newSession,
        switchSession: session.switchSession,
        prepareSessionForSeat: session.prepareSessionForSeat,
        newSessionForSeat: session.newSessionForSeat,
        getBoundSessionForSeat: session.getBoundSessionForSeat,
        loadSessionChat: session.loadSessionChat,
        markDocumentRead,
        markDocumentReviewed,
        markAllDocumentsRead,
        markAllConversationsRead,
        setCeoLanguage,
        setProductService,
        setAgentVoice,
        openBrowserPanel,
        closeBrowserPanel,
        getExternalGatewayConfig,
        setExternalGatewayConfig,
        removeExternalGatewayConfig,
      },
    },
    children,
  );
}
