// --- Studio domain types ---

export type ConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error"
  | "auth_failed"
  | "identity_required"
  | "unreachable"
  | "rate_limited";

export type SeatFacing = "right" | "up" | "left" | "down";

export type SeatStatus = "empty" | "returning" | "running" | "done" | "failed";

export enum AgentProvenance {
  Frontend = "frontend",
  OpenClaw = "openclaw",
  Other = "other",
}

export type AgentProvenanceLiteral = "frontend" | "openclaw" | "other";

export type SeatType = "worker" | "agent";

/** Identity info read from an OpenClaw agent's IDENTITY.md / config. */
export interface AgentIdentity {
  name?: string;
  emoji?: string;
  avatar?: string;
}

export type TtsProvider =
  | "edge"
  | "openai"
  | "elevenlabs"
  | "azure"
  | "piper"
  | "xtts"
  | "minimax"
  | "kokoro"
  | "browser";

export interface VoiceConfig {
  enabled: boolean;
  provider: TtsProvider;
  voiceId: string;
  rate: number;
  pitch: number;
  apiKey?: string;
  apiEndpoint?: string;
}

/** Configuration snapshot for an OpenClaw independent agent. */
export interface AgentConfig {
  agentId: string;
  workspace?: string;
  model?: string;
  identity?: AgentIdentity;
  soul?: string;
  voice?: VoiceConfig;
}

/** Session info for an OpenClaw agent. */
export interface AgentSessionInfo {
  key: string;
  label?: string;
  model?: string;
  tokens?: number;
  contextTokens?: number;
  updatedAt?: string;
}

/** File in an agent's workspace. */
export interface WorkspaceFileInfo {
  name: string;
  path: string;
  size: number;
  modifiedAt: string;
}

/** Extended agent info for the Inspector panel. */
export interface AgentInspectorInfo extends AgentConfig {
  sessions?: AgentSessionInfo[];
  workspaceFiles?: WorkspaceFileInfo[];
  soulFull?: string;
  identityFull?: string;
  connected?: boolean;
  lastActivity?: string;
}

export interface SeatState {
  seatId: string;
  label: string;
  /** "worker" = tool-slot for main agent; "agent" = independent OpenClaw agent. */
  seatType: SeatType;
  /** Provenance of the agent: "frontend" = created via Agent Town, "openclaw" = created directly in OpenClaw, "other" = other */
  provenance?: AgentProvenance;
  roleTitle?: string;
  assigned?: boolean;
  spriteKey?: string;
  spritePath?: string;
  spawnX?: number;
  spawnY?: number;
  spawnFacing?: SeatFacing;
  status: SeatStatus;
  taskSnippet?: string;
  runId?: string;
  startedAt?: string;
  /** Present only when seatType === "agent". */
  agentConfig?: AgentConfig;
}

export type TaskStatus =
  | "submitted"
  | "queued"
  | "returning"
  | "running"
  | "stopped"
  | "completed"
  | "failed"
  | "interrupted";

export interface TaskItem {
  taskId: string;
  message: string;
  status: TaskStatus;
  runId?: string;
  seatId?: string;
  sessionKey: string;
  actorName?: string;
  result?: string;
  createdAt: string;
  completedAt?: string;
}

export interface ChatMessageBase {
  id: string;
  runId: string;
  timestamp: string;
  sessionKey: string;
  actorName?: string;
}

/** File sent with `chat.send`; `content` is a base64 data URL. */
export interface ChatAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  content: string;
}

export type ChatAttachmentMeta = Omit<ChatAttachment, "content">;

interface TextChatMessage extends ChatMessageBase {
  role: "user" | "assistant" | "system";
  content: string;
  attachments?: ChatAttachmentMeta[];
  /** true while assistant message is still receiving streaming deltas */
  streaming?: boolean;
}

export interface ToolChatMessage extends ChatMessageBase {
  role: "tool";
  content: string;
  toolName: string;
  toolInput?: string;
  toolOutput?: string;
}

export type ChatMessage = TextChatMessage | ToolChatMessage;

export type AgentProvider = "openclaw" | "auggie";

export interface GatewayConfig {
  url: string;
  token: string;
  provider?: AgentProvider;
}

export interface SessionMetrics {
  usedTokens?: number;
  maxContextTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  fresh: boolean;
  model?: string;
  provider?: string;
  updatedAt?: string;
}

export interface SessionRecord {
  key: string;
  label?: string;
  createdAt: string;
}

export type DocumentType = "task-result" | "analysis" | "report" | "conversation";
export type CeoLanguage = "pt-BR" | "en-US" | "es-ES";

export interface AgentDocument {
  id: string;
  taskId: string;
  sessionKey: string;
  agentName: string;
  agentRole?: string;
  title: string;
  content: string;
  type: DocumentType;
  createdAt: string;
  readByCEO: boolean;
  reviewedAt?: string;
  productService: string;
}

export interface BrowserPanelState {
  id: string; // unique ID for each open panel
  open: boolean;
  url: string;
  seatId?: string; // optional: which worker triggered this panel
}

export interface StudioSnapshot {
  connection: ConnectionStatus;
  seats: SeatState[];
  tasks: TaskItem[];
  chatMessages: ChatMessage[];
  activeSessionKey?: string;
  sessionMetrics: SessionMetrics;
  sessions: SessionRecord[];
  documents: AgentDocument[];
  ceoLanguage: CeoLanguage;
  productService: string;
  browserPanels: BrowserPanelState[]; // Array for multi-panel support
}

/** OpenClaw Core Types - Integrated into Agent Town */

export type Capability = 
  | 'browser'      // Web browsing capability
  | 'terminal'     // CLI access, E-key terminal  
  | 'desk'         // Work station, task execution
  | 'meeting'      // Meeting room, collaboration
  | 'ceo'          // CEO office, executive functions
  | 'funcionario'  // Employee workstation
  | 'subagent'     // Independent OpenClaw agent
  | 'worker'       // Generic worker agent;

export type RoomType = "meeting" | "conference" | "consultation" | "workspace" | "office";

/** Room within a Company - represents a department, niche or objective */
export interface Room {
  id: string;
  name: string;
  companyId: string;
  type: RoomType;
  capacity: number;
  x: number;          // Posição no mapa Phaser (pixels)
  y: number;
  width: number;      // Largura em tiles
  height: number;     // Altura em tiles
  capabilities: Capability[];  // Capabilities habilitadas nesta room
  videoCallEnabled: boolean;
  orchestratorAgentId?: string; // Quem controla esta room
}

/** Company / Company structure with OpenClaw integration */
export interface Company {
  id: string;
  name: string;
  slug: string;
  description: string;
  adminId?: string;
  rooms: Room[];           // Todas rooms da company
  defaultRoom: string;     // Sala inicial slug
  segment?: string;
  maxCapacity?: number;
  isPublic?: boolean;
}

/** Alias for Company to maintain compatibility with legacy Town references */
export interface Town extends Company {}

/** Assignment of a capability to an agent within a specific room. */
export interface AgentCapability {
  agentId: string;
  capability: Capability;
  roomId?: string;     // Opcional: quale room o agent estáassigned
  assignedAt: string;  // Timestamp do assignment
}
