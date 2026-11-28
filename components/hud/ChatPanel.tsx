"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { SendHorizontal, Mic, MicOff, Paperclip, X } from "lucide-react";
import { useStudio } from "@/lib/store";
import { gameEvents } from "@/lib/events";
import type {
  ChatAttachment,
  ChatMessage,
  SessionRecord,
  TaskItem,
  VoiceConfig,
} from "@/types/game";
import { findTask } from "@/lib/reducer";
import { useStt } from "@/lib/useStt";
import { getAgentProvider } from "@/lib/utils";
import HudFlyout from "./HudFlyout";
import MessageBubble from "./MessageBubble";
import SessionSwitcher from "./SessionSwitcher";

// OpenClaw caps a WebSocket frame at 25 MB; base64 inflates files by 4/3.
const MAX_ATTACHMENT_TOTAL_BYTES = 18 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export default function ChatPanel({
  messages,
  tasks,
  isConnected,
  sessions,
  activeSessionKey,
  inModal,
  tts: _tts,
  onExpand,
}: {
  messages: ChatMessage[];
  tasks: TaskItem[];
  isConnected: boolean;
  sessions: SessionRecord[];
  activeSessionKey?: string;
  inModal?: boolean;
  tts?: {
    speak: (text: string, config?: VoiceConfig) => Promise<void>;
    stop: () => void;
    playing: boolean;
  };
  onExpand?: () => void;
}) {
  const { assignTask } = useStudio();
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const canAttach = getAgentProvider() === "openclaw";
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stt = useStt();

  // Update input when STT transcript changes
  useEffect(() => {
    if (stt.transcript) {
      setInput(stt.transcript);
    }
  }, [stt.transcript]);

  const actorByRunId = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of tasks) {
      if (!task.actorName) continue;
      if (task.runId) map.set(task.runId, task.actorName);
      map.set(task.taskId, task.actorName);
    }
    return map;
  }, [tasks]);

  const stopHandler = useCallback((runId: string, seatId: string) => {
    gameEvents.emit("stop-task", runId, seatId);
  }, []);

  // eslint-disable-next-line react-hooks/incompatible-library -- tanstack virtual returns non-memoizable functions, React Compiler skips this component by design
  const virtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 80,
    overscan: 5,
  });

  useEffect(() => {
    if (messages.length > 0) {
      virtualizer.scrollToIndex(messages.length - 1, { align: "end" });
    }
  }, [messages.length, virtualizer]);

  const handleFilesSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    const currentBytes = attachments.reduce((sum, a) => sum + a.sizeBytes, 0);
    const addedBytes = files.reduce((sum, f) => sum + f.size, 0);
    if (currentBytes + addedBytes > MAX_ATTACHMENT_TOTAL_BYTES) {
      setAttachError(
        `Attachments exceed ${MAX_ATTACHMENT_TOTAL_BYTES / (1024 * 1024)} MB per message`,
      );
      return;
    }
    try {
      const read = await Promise.all(
        files.map(async (file) => ({
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          content: await readFileAsDataUrl(file),
        })),
      );
      setAttachments((prev) => [...prev, ...read]);
      setAttachError(null);
    } catch (err) {
      setAttachError((err as Error).message);
    }
  };

  const removeAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
    setAttachError(null);
  };

  const handleSend = () => {
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || !isConnected) return;
    assignTask(trimmed, undefined, attachments.length ? attachments : undefined);
    setInput("");
    setAttachments([]);
    setAttachError(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  const chatContent = (
    <div className="hud-chat-layout">
      <div ref={scrollRef} className="hud-chat">
        {messages.length === 0 ? (
          <div className="hud-empty">No conversation yet. Type a message to begin.</div>
        ) : (
          <div style={{ height: virtualizer.getTotalSize(), width: "100%", position: "relative" }}>
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const message = messages[virtualRow.index];
              const task = findTask(tasks, message.runId);
              const canStop = task?.status === "running" && (task.runId ?? task.taskId);
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  <div style={{ paddingBottom: 8 }}>
                    <MessageBubble
                      msg={message}
                      actorName={actorByRunId.get(message.runId)}
                      canStop={!!canStop}
                      onStop={
                        canStop
                          ? () => stopHandler(task.runId ?? task.taskId, task.seatId ?? "")
                          : undefined
                      }
                      onSpeak={_tts?.speak}
                      onStopSpeak={_tts?.stop}
                      speaking={_tts?.playing}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="hud-chat-composer">
        {attachments.length > 0 && (
          <div className="hud-chat__attachments">
            {attachments.map((att, i) => (
              <span key={i} className="hud-chat__attachment" title={att.mimeType}>
                <Paperclip size={10} />
                <span className="hud-chat__attachment-name">{att.fileName}</span>
                <button
                  type="button"
                  className="hud-chat__attachment-remove"
                  onClick={() => removeAttachment(i)}
                  title="Remove attachment"
                  aria-label={`Remove ${att.fileName}`}
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        )}
        {attachError && <div className="hud-chat-composer__error">{attachError}</div>}
        <div className="hud-chat-input-row">
          <textarea
            ref={inputRef}
            className="pixel-input"
            style={{ flex: 1, minHeight: 40, height: 40, resize: "none", padding: "8px 10px" }}
            placeholder={isConnected ? "Type a message..." : "Connect first..."}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={!isConnected}
          />
          <button
            type="button"
            className={`pixel-icon-btn ${stt.listening ? "pixel-icon-btn--recording" : ""}`}
            style={{ width: 40, height: 40, minWidth: 40, minHeight: 40 }}
            onClick={stt.listening ? stt.stop : stt.start}
            disabled={!isConnected}
            title={stt.listening ? "Stop recording" : "Voice input"}
          >
            {stt.listening ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
          {canAttach && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={handleFilesSelected}
              />
              <button
                type="button"
                className="pixel-icon-btn"
                style={{ width: 40, height: 40, minWidth: 40, minHeight: 40 }}
                onClick={() => fileInputRef.current?.click()}
                disabled={!isConnected}
                title="Attach files"
              >
                <Paperclip size={16} />
              </button>
            </>
          )}
          <button
            type="button"
            className="pixel-icon-btn pixel-icon-btn--primary"
            style={{ width: 40, height: 40, minWidth: 40, minHeight: 40 }}
            onClick={handleSend}
            disabled={!isConnected || (!input.trim() && attachments.length === 0)}
            title="Send"
          >
            <SendHorizontal size={16} />
          </button>
        </div>
      </div>
    </div>
  );

  if (inModal) return chatContent;

  return (
    <HudFlyout
      title="Chat"
      subtitle={isConnected ? "Send messages and view execution" : "Connect to start"}
      onExpand={onExpand}
      headerAction={<SessionSwitcher sessions={sessions} activeKey={activeSessionKey} />}
      bodyClass="hud-flyout__body--chat"
    >
      {chatContent}
    </HudFlyout>
  );
}
