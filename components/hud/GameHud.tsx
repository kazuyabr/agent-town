"use client";

import "./hud.css";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStudio } from "@/lib/store";
import { DEFAULT_LOGO_NAME, isVisibleChatMessage } from "@/lib/constants";
import { MAIN_SESSION_KEY } from "@/lib/reducer";
import { useBgm } from "@/lib/useBgm";
import {
  loadOnboardingDone,
  loadGatewayConfig,
  saveOnboardingDone,
  loadLogoName,
  saveLogoName,
} from "@/lib/persistence";
import { useCity } from "@/lib/CityProvider"; // Adicionado
import type { HudDockItem, HudPanelId } from "./HudDock";
import TopBar from "./TopBar";
import BottomBar from "./BottomBar";
import ConnectionPanel from "./ConnectionPanel";
import ChatPanel from "./ChatPanel";
import TaskPanel from "./TaskPanel";
import WorkerPanel from "./WorkerPanel";
import SeatManagerModal from "./SeatManagerModal";
import MusicControls from "./MusicControls";
import SettingsPanel from "./SettingsPanel";
import DocumentPanel from "./DocumentPanel";
import ConversationPanel from "./ConversationPanel";
import AgentInspectorPanel from "./AgentInspectorPanel";
import OnboardingOverlay from "./OnboardingOverlay";
import { ContentModal } from "./ContentModal";
import { ContentTabs } from "./ContentTabs";
import AdminRoom from "@/components/game/scenes/AdminRoom";
import RoomPanel from "./RoomPanel";
import MarketplacePanel from "./MarketplacePanel";
import MeetingPanel from "./MeetingPanel";
import { isAdmin } from "@/lib/auth-client";

import { gameEvents } from "@/lib/events";
import BrowserModal from "../panel/BrowserModal";
import type { SessionUser } from "@/components/auth/AuthGate";

export default function GameHud({
  user,
  onLogout,
}: {
  user: SessionUser;
  onLogout: () => Promise<void>;
}) {
  const { slug } = useCity(); // Adicionado
  const { state, setProductService, setCeoLanguage, openBrowserPanel, closeBrowserPanel } = useStudio();
  const bgm = useBgm(slug);
  const [openPanel, setOpenPanel] = useState<HudPanelId | null>(null);
  const [seatManagerOpen, setSeatManagerOpen] = useState(false);
  const [showAdminRoom, setShowAdminRoom] = useState(false); // Adicionado
  const [expandedModal, setExpandedModal] = useState<"documents" | "conversations" | "chat" | null>(
    null,
  );
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [logoName, setLogoName] = useState(DEFAULT_LOGO_NAME);

  useEffect(() => {
    const unsub = gameEvents.on("open-panel", (panelType) => {
      if (panelType === "browser") {
        // Open a new browser panel via multi-panel support
        openBrowserPanel("https://duckduckgo.com");
      }
    });
    return unsub;
  }, [openBrowserPanel]);

  const handleLogoNameChange = useCallback((name: string) => {
    const display = (name ?? "").trim() || "AGENT TOWN";
    setLogoName(display);
    saveLogoName(slug, name);
  }, [slug]);

  // Hydrate persisted UI state after mount to avoid hydration mismatch
  // (loadLogoName / loadOnboardingDone read localStorage which differs server vs client)
  useEffect(() => {
    const persistedLogo = loadLogoName(slug);
    if (persistedLogo !== DEFAULT_LOGO_NAME) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional post-hydration sync
      setLogoName(persistedLogo);
    }
    if (!loadOnboardingDone(slug) && !loadGatewayConfig(slug)) {
      setShowOnboarding(true);
    }
  }, [slug]);

  // Auto-dismiss onboarding when connection panel opens
  useEffect(() => {
    if (showOnboarding && openPanel === "connection") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to panel open
      setShowOnboarding(false);
      saveOnboardingDone(slug);
    }
  }, [showOnboarding, openPanel]);

  // Auto-open connection panel on auth/connection failures
  useEffect(() => {
    if (
      state.connection === "auth_failed" ||
      state.connection === "identity_required" ||
      state.connection === "unreachable" ||
      state.connection === "rate_limited"
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to connection state
      setOpenPanel("connection");
    } else if (state.connection === "connected") {
      setOpenPanel((prev) => (prev === "connection" ? null : prev));
    }
  }, [state.connection]);

  const activeSessionKey = state.activeSessionKey ?? MAIN_SESSION_KEY;
  const visibleTasks = useMemo(
    () => state.tasks.filter((task) => task.sessionKey === activeSessionKey),
    [activeSessionKey, state.tasks],
  );
  const visibleMessages = useMemo(
    () =>
      state.chatMessages.filter(
        (message) => message.sessionKey === activeSessionKey && isVisibleChatMessage(message),
      ),
    [activeSessionKey, state.chatMessages],
  );

  // Top-right toolbar items (everything except chat)
  const toolItems: HudDockItem[] = useMemo(
    () => [
      {
        id: "music",
        label: "Music",
        icon: "/ui/icons/icon-music.png",
        iconActive: "/ui/icons/icon-music-active.png",
      },
      {
        id: "connection",
        label: "Connection",
        icon: "/ui/icons/icon-connection.png",
        iconActive: "/ui/icons/icon-connection-active.png",
      },
      {
        id: "tasks",
        label: "Tasks",
        icon: "/ui/icons/icon-tasks.png",
        iconActive: "/ui/icons/icon-tasks-active.png",
      },
      {
        id: "documents",
        label: "Documents",
        icon: "/ui/icons/icon-documents.png",
        iconActive: "/ui/icons/icon-documents-active.png",
      },
      {
        id: "conversations",
        label: "Conversations",
        icon: "/ui/icons/icon-conversations.png",
        iconActive: "/ui/icons/icon-conversations-active.png",
      },
      {
        id: "workers",
        label: "Employees",
        icon: "/ui/icons/icon-workers.png",
        iconActive: "/ui/icons/icon-workers-active.png",
      },
      {
        id: "inspector",
        label: "Inspector",
        icon: "/ui/icons/icon-inspector.png",
        iconActive: "/ui/icons/icon-inspector-active.png",
      },
      {
        id: "settings",
        label: "Settings",
        icon: "/ui/icons/icon-settings.png",
        iconActive: "/ui/icons/icon-settings-active.png",
      },
      {
        id: "rooms",
        label: "Salas",
        icon: "/ui/icons/icon-workers.png",
        iconActive: "/ui/icons/icon-workers-active.png",
      },
      {
        id: "marketplace",
        label: "Marketplace",
        icon: "/ui/icons/icon-tasks.png",
        iconActive: "/ui/icons/icon-tasks-active.png",
      },
      {
        id: "meetings",
        label: "Reuniões",
        icon: "/ui/icons/icon-conversations.png",
        iconActive: "/ui/icons/icon-conversations-active.png",
      },
    ],
    [],
  );

  const togglePanel = useCallback((id: HudPanelId) => {
    if (id === "workers") {
      setSeatManagerOpen((prev) => !prev);
      return;
    }
    setOpenPanel((current) => (current === id ? null : id));
  }, []);

  const musicIconOverrides = useMemo(
    () => (bgm.volume <= 0 ? { music: "/ui/icons/icon-music-muted.png" as string } : undefined),
    [bgm.volume],
  );

  const badges = useMemo(() => {
    const usefulUnread = state.documents.filter(
      (d) => !d.readByCEO && (d.type === "analysis" || d.type === "report"),
    ).length;
    const convUnread = state.documents.filter(
      (d) => d.type === "conversation" && !d.readByCEO,
    ).length;
    const unreadMessages = state.chatMessages.filter(
      (m) =>
        (m.role === "assistant" || m.role === "tool") &&
        isVisibleChatMessage(m) &&
        !(m as { readByCEO?: boolean }).readByCEO,
    ).length;
    const conversationsBadge = convUnread > 0 ? convUnread : unreadMessages;
    const next: Partial<Record<HudPanelId, number>> = {};
    if (usefulUnread > 0) next.documents = usefulUnread;
    if (conversationsBadge > 0) next.conversations = conversationsBadge;
    return next;
  }, [state.documents, state.chatMessages]);

  const topRightPanelOpen = openPanel && openPanel !== "chat";

  return (
    <div className="hud-overlay">
      {/* Top area: logo | agent pills | tool buttons */}
      <TopBar
        seats={state.seats}
        toolItems={toolItems}
        openPanel={openPanel}
        onToggle={togglePanel}
        onSeatClick={(seatId) => {
          setOpenPanel("inspector");
          gameEvents.emit("inspect-seat", seatId);
        }}
        iconOverrides={musicIconOverrides}
        badges={badges}
        logoName={logoName}
        productService={state.productService}
      />

      {/* Top-right flyout panels */}
      {topRightPanelOpen && (
        <div className="hud-topright-flyout">
          {openPanel === "music" ? <MusicControls bgm={bgm} /> : null}
          {openPanel === "connection" ? <ConnectionPanel /> : null}
          {openPanel === "tasks" ? <TaskPanel tasks={visibleTasks} /> : null}
          {openPanel === "documents" ? (
            <DocumentPanel onExpand={() => setExpandedModal("documents")} />
          ) : null}
          {openPanel === "conversations" ? (
            <ConversationPanel onExpand={() => setExpandedModal("conversations")} />
          ) : null}
          {openPanel === "workers" ? (
            <WorkerPanel seats={state.seats} onOpenManager={() => setSeatManagerOpen(true)} />
          ) : null}
          {openPanel === "inspector" ? (
            <AgentInspectorPanel onExpand={() => {}} />
          ) : null}
          {openPanel === "settings" ? (
            <SettingsPanel
              user={user}
              onLogout={onLogout}
              logoName={logoName}
              onLogoNameChange={handleLogoNameChange}
              productService={state.productService}
              onProductServiceChange={setProductService}
              ceoLanguage={state.ceoLanguage}
              onCeoLanguageChange={setCeoLanguage}
            />
          ) : null}
          {openPanel === "rooms" ? (
            <RoomPanel user={user} />
          ) : null}
          {openPanel === "marketplace" ? <MarketplacePanel /> : null}
          {openPanel === "meetings" ? <MeetingPanel userId={user.id} /> : null}
        </div>
      )}

      {/* Bottom area: status pills (left) + chat dock (right) */}
      <div className="layout-bottom">
        <BottomBar
          connection={state.connection}
          sessionMetrics={state.sessionMetrics}
          seats={state.seats}
        />

        {/* Spacer pushes chat to right */}
        <div style={{ flex: "1 1 auto" }} />

        {/* Chat dock */}
        <div className="hud-chat-dock">
          {openPanel === "chat" && (
            <div className="hud-chat-dock__panel">
              <ChatPanel
                messages={visibleMessages}
                tasks={visibleTasks}
                isConnected={state.connection === "connected"}
                sessions={state.sessions}
                activeSessionKey={state.activeSessionKey}
                onExpand={() => setExpandedModal("chat")}
              />
            </div>
          )}
          <button
            type="button"
            className={`hud-chat-dock__btn ${openPanel === "chat" ? "hud-chat-dock__btn--active" : ""}`}
            onClick={() => togglePanel("chat")}
            title="Chat"
          >
            <Image
              src={
                openPanel === "chat" ? "/ui/icons/icon-chat-active.png" : "/ui/icons/icon-chat.png"
              }
              alt="Chat"
              width={28}
              height={28}
              style={{ imageRendering: "pixelated" }}
              unoptimized
            />
            <span className="hud-chat-dock__label">Chat</span>
          </button>
        </div>
      </div>

      {/* Modals */}
      <SeatManagerModal
        open={seatManagerOpen}
        onClose={() => setSeatManagerOpen(false)}
        seats={state.seats}
      />

      {showOnboarding && <OnboardingOverlay onDone={() => setShowOnboarding(false)} />}

      {/* Expanded content modal */}
      <ContentModal
        open={expandedModal !== null}
        onClose={() => setExpandedModal(null)}
        title={
          expandedModal === "documents"
            ? "Documents"
            : expandedModal === "conversations"
              ? "Conversations"
              : "Chat"
        }
      >
        <ContentTabs defaultTab={expandedModal ?? "documents"} />
      </ContentModal>

      <BrowserModal />

      {/* Sala do Administrador — overlay dedicado (só admin) */}
      {showAdminRoom && <AdminRoom user={user} onExit={() => setShowAdminRoom(false)} />}

      {/* Porta da Sala do Administrador — visível só para o admin, e apenas
          com o gateway do OpenClaw conectado (a sala só reflete orquestradores
          nesse estado). */}
      {isAdmin(user) && !showAdminRoom && state.connection === "connected" && (
        <button
          type="button"
          className="pixel-button pixel-button--primary admin-room-gate"
          onClick={() => setShowAdminRoom(true)}
          title="Entrar na Sala do Administrador"
        >
          🏛️ Sala do Admin
        </button>
      )}
    </div>
  );
}
