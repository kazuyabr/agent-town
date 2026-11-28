"use client";

import { Paperclip, Square, Volume1, Volume2 } from "lucide-react";
import type { ChatMessage, VoiceConfig } from "@/types/game";
import MarkdownContent from "./MarkdownContent";
import ToolBubble from "./ToolBubble";

export default function MessageBubble({
  msg,
  actorName,
  canStop,
  onStop,
  voiceConfig,
  onSpeak,
  onStopSpeak,
  speaking,
}: {
  msg: ChatMessage;
  actorName?: string;
  canStop?: boolean;
  onStop?: () => void;
  voiceConfig?: VoiceConfig;
  onSpeak?: (text: string, config: VoiceConfig) => void;
  onStopSpeak?: () => void;
  speaking?: boolean;
}) {
  if (msg.role === "system") {
    return <div className="hud-chat__system">{msg.content}</div>;
  }

  if (msg.role === "tool") {
    return <ToolBubble msg={msg} />;
  }

  const handleStop = () => {
    if (onStop) onStop();
  };

  const handleSpeak = () => {
    if (speaking && onStopSpeak) {
      onStopSpeak();
    } else if (onSpeak && voiceConfig) {
      onSpeak(msg.content, voiceConfig);
    }
  };

  return (
    <div
      className={`hud-chat__bubble ${
        msg.role === "user" ? "hud-chat__bubble--user" : "hud-chat__bubble--assistant"
      }`}
    >
      <div className="hud-chat__header">
        <div className="hud-chat__role">
          {msg.role === "user" ? "You" : (msg.actorName ?? actorName ?? "Assistant")}
        </div>
        <div style={{ display: "flex", gap: 4, marginLeft: "auto" }}>
          {msg.role === "assistant" && voiceConfig?.enabled && (
            <button
              type="button"
              className="hud-chat__stop"
              onClick={handleSpeak}
              title={speaking ? "Stop speaking" : "Listen"}
              aria-label={speaking ? "Stop speaking" : "Listen"}
            >
              {speaking ? <Volume2 size={10} /> : <Volume1 size={10} />}
            </button>
          )}
          {canStop && msg.role === "user" && (
            <button
              type="button"
              className="hud-chat__stop"
              onClick={handleStop}
              title="Stop task"
              aria-label="Stop task"
            >
              <Square size={10} fill="currentColor" />
            </button>
          )}
        </div>
      </div>
      <div className="hud-chat__content">
        {msg.role === "assistant" ? (
          <>
            <MarkdownContent content={msg.content} streaming={msg.streaming} />
            {msg.streaming ? <span className="pixel-cursor">▌</span> : null}
          </>
        ) : (
          <>
            {msg.content}
            {msg.streaming ? <span className="pixel-cursor">▌</span> : null}
          </>
        )}
        {msg.attachments?.length ? (
          <div className="hud-chat__attachments">
            {msg.attachments.map((att, i) => (
              <span key={i} className="hud-chat__attachment" title={att.mimeType}>
                <Paperclip size={10} />
                <span className="hud-chat__attachment-name">{att.fileName}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
