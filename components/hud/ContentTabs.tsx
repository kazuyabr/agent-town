import { useMemo, useState } from "react";
import { useStudio } from "@/lib/store";
import { isVisibleChatMessage } from "@/lib/constants";
import DocumentPanel from "./DocumentPanel";
import ConversationPanel from "./ConversationPanel";
import ChatPanel from "./ChatPanel";
import { useTts } from "@/lib/useTts";

type ContentTabId = "documents" | "conversations" | "chat";

const TABS: { id: ContentTabId; label: string }[] = [
  { id: "documents", label: "Documents" },
  { id: "conversations", label: "Conversations" },
  { id: "chat", label: "Chat" },
];

interface ContentTabsProps {
  defaultTab?: ContentTabId;
}

export function ContentTabs({ defaultTab = "documents" }: ContentTabsProps) {
  const [activeTab, setActiveTab] = useState<ContentTabId>(defaultTab);
  const tts = useTts();
  const { state } = useStudio();

  const visibleMessages = useMemo(
    () => state.chatMessages.filter((m) => isVisibleChatMessage(m)),
    [state.chatMessages],
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className="content-tabs">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`content-tab ${activeTab === tab.id ? "content-tab--active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, overflow: "visible", display: "flex", flexDirection: "column" }}>
        {activeTab === "documents" && <DocumentPanel inModal />}
        {activeTab === "conversations" && <ConversationPanel inModal />}
        {activeTab === "chat" && (
          <ChatPanel
            inModal
            tts={tts}
            messages={visibleMessages}
            tasks={state.tasks}
            isConnected={state.connection === "connected"}
            sessions={state.sessions}
            activeSessionKey={state.activeSessionKey}
          />
        )}
      </div>
    </div>
  );
}
