"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_LOGO_NAME,
  CEO_LANGUAGES,
  TTS_PROVIDERS,
  DEFAULT_VOICE_EDGE,
} from "@/lib/constants";
import type { CeoLanguage, VoiceConfig, TtsProvider } from "@/types/game";
import type { SessionUser } from "@/components/auth/AuthGate";
import { useStudio } from "@/lib/store";
import { useCity } from "@/lib/CityProvider";
import HudFlyout from "./HudFlyout";
import TownSelector from "./TownSelector";
import TownCreator from "@/components/towns/TownCreator";
import type { Town } from "@/types/game";

interface SettingsPanelProps {
  user: SessionUser;
  onLogout: () => Promise<void>;
  logoName: string;
  onLogoNameChange: (name: string) => void;
  productService: string;
  onProductServiceChange: (value: string) => void;
  ceoLanguage: CeoLanguage;
  onCeoLanguageChange: (lang: CeoLanguage) => void;
}

const LANGUAGE_LABELS: Record<CeoLanguage, string> = {
  "pt-BR": "Português (BR)",
  "en-US": "English (US)",
  "es-ES": "Español (ES)",
};

export default function SettingsPanel({
  user,
  onLogout,
  logoName,
  onLogoNameChange,
  productService,
  onProductServiceChange,
  ceoLanguage,
  onCeoLanguageChange,
}: SettingsPanelProps) {
  const { state, setAgentVoice } = useStudio();
  const { selectedTownId, setSelectedTownId } = useCity();
  const [draft, setDraft] = useState(logoName);
  const [draftProduct, setDraftProduct] = useState(productService);
  const [voiceDrafts, setVoiceDrafts] = useState<Record<string, VoiceConfig>>({});
  const [creatingTown, setCreatingTown] = useState(false);
  const [townListVersion, setTownListVersion] = useState(0);

  useEffect(() => {
    setDraft(logoName);
  }, [logoName]);

  useEffect(() => {
    setDraftProduct(productService);
  }, [productService]);

  // Initialize voice drafts from seats
  useEffect(() => {
    const drafts: Record<string, VoiceConfig> = {};
    for (const seat of state.seats) {
      if (seat.agentConfig?.voice) {
        drafts[seat.seatId] = seat.agentConfig.voice;
      }
    }
    setVoiceDrafts(drafts);
  }, [state.seats]);

  const handleChange = (value: string) => {
    setDraft(value);
    onLogoNameChange(value);
  };

  const handleReset = () => {
    setDraft(DEFAULT_LOGO_NAME);
    onLogoNameChange(DEFAULT_LOGO_NAME);
  };

  const handleProductChange = (value: string) => {
    setDraftProduct(value);
    onProductServiceChange(value);
  };

  const handleVoiceChange = (seatId: string, field: keyof VoiceConfig, value: unknown) => {
    setVoiceDrafts((prev) => ({
      ...prev,
      [seatId]: {
        ...prev[seatId],
        enabled: prev[seatId]?.enabled ?? false,
        provider: prev[seatId]?.provider ?? "edge",
        voiceId:
          prev[seatId]?.voiceId ?? DEFAULT_VOICE_EDGE[ceoLanguage] ?? "pt-BR-FranciscaNeural",
        rate: prev[seatId]?.rate ?? 1,
        pitch: prev[seatId]?.pitch ?? 1,
        [field]: value,
      },
    }));
  };

  const handleSaveVoice = (seatId: string) => {
    const config = voiceDrafts[seatId];
    if (config) {
      setAgentVoice(seatId, config);
    }
  };

  const assignedSeats = state.seats.filter((s) => s.assigned);
  const handleTownSelect = (town: Town | null) => setSelectedTownId(town?.id ?? null);
  const handleTownCreated = (town: Town) => {
    setSelectedTownId(town.id);
    setCreatingTown(false);
    setTownListVersion((version) => version + 1);
  };

  return (
    <HudFlyout title="Settings" subtitle="Customize your town">
      <div className="hud-panel__stack" style={{ gap: 12 }}>
        <div
          className="hud-panel__stack"
          style={{ gap: 8, paddingBottom: 10, borderBottom: "1px solid var(--pixel-border)" }}
        >
          <label className="hud-panel__label">Signed in</label>
          <span style={{ color: "var(--pixel-text)", fontSize: 9 }}>{user.name || user.email}</span>
          <span style={{ color: "var(--pixel-muted)", fontSize: 8 }}>
            {user.email} · {user.role === "admin" ? "Administrator" : "CEO"}
          </span>
          <button
            type="button"
            className="pixel-button"
            onClick={() => void onLogout()}
            style={{ alignSelf: "flex-start" }}
          >
            Log out
          </button>
        </div>

        <div className="hud-panel__stack" style={{ gap: 8 }}>
          <label className="hud-panel__label">Company spaces</label>
          <p style={{ color: "var(--pixel-muted)", fontSize: "8px", margin: 0 }}>
            Choose the company world to open, or create another space.
          </p>
          <TownSelector
            key={townListVersion}
            currentTownId={selectedTownId}
            onSelect={handleTownSelect}
            onCreate={() => setCreatingTown(true)}
          />
          {creatingTown && <TownCreator onCreated={handleTownCreated} />}
        </div>

        <div className="hud-panel__stack" style={{ gap: 8 }}>
          <label className="hud-panel__label" htmlFor="settings-logo-name">
            Town name — empresa
          </label>
          <input
            id="settings-logo-name"
            className="pixel-input hud-panel__input"
            value={draft}
            onChange={(e) => handleChange(e.target.value)}
            placeholder={DEFAULT_LOGO_NAME}
            maxLength={32}
          />
          <p style={{ color: "var(--pixel-muted)", fontSize: "8px", margin: 0 }}>
            Nome da empresa exibido no canto superior esquerdo.
          </p>
          {draft !== DEFAULT_LOGO_NAME && (
            <button type="button" className="pixel-button" onClick={handleReset}>
              Reset to default
            </button>
          )}
        </div>

        <div className="hud-panel__stack" style={{ gap: 8 }}>
          <label className="hud-panel__label" htmlFor="settings-product-service">
            Product / Service
          </label>
          <input
            id="settings-product-service"
            className="pixel-input hud-panel__input"
            value={draftProduct}
            onChange={(e) => handleProductChange(e.target.value)}
            placeholder="e.g. SaaS Platform, Consulting"
            maxLength={48}
          />
          <p style={{ color: "var(--pixel-muted)", fontSize: "8px", margin: 0 }}>
            Produto ou serviço atual da town. Documentos são organizados por este campo (500 por
            produto).
          </p>
        </div>

        <div className="hud-panel__stack" style={{ gap: 8 }}>
          <label className="hud-panel__label" htmlFor="settings-ceo-language">
            CEO Language
          </label>
          <select
            id="settings-ceo-language"
            className="pixel-input hud-panel__input"
            value={ceoLanguage}
            onChange={(e) => onCeoLanguageChange(e.target.value as CeoLanguage)}
          >
            {CEO_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABELS[lang as CeoLanguage]}
              </option>
            ))}
          </select>
          <p style={{ color: "var(--pixel-muted)", fontSize: "8px", margin: 0 }}>
            Idioma do CEO. Agentes sempre respondem ao CEO neste idioma.
          </p>
        </div>

        {assignedSeats.length > 0 && (
          <div className="hud-panel__stack" style={{ gap: 8 }}>
            <label className="hud-panel__label">Agent Voice Settings</label>
            <p style={{ color: "var(--pixel-muted)", fontSize: "8px", margin: 0 }}>
              Configure TTS voice for each agent. API keys are stored in memory only.
            </p>
            {assignedSeats.map((seat) => {
              const config = voiceDrafts[seat.seatId] ?? {
                enabled: false,
                provider: "edge" as TtsProvider,
                voiceId: DEFAULT_VOICE_EDGE[ceoLanguage] ?? "pt-BR-FranciscaNeural",
                rate: 1,
                pitch: 1,
              };
              return (
                <div
                  key={seat.seatId}
                  style={{
                    border: "1px solid var(--pixel-border)",
                    borderRadius: "var(--pixel-radius-sm)",
                    padding: 8,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{ color: "var(--pixel-text)", fontSize: 9, fontWeight: 600, flex: 1 }}
                    >
                      {seat.label}
                    </span>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 8,
                        color: "var(--pixel-muted)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={config.enabled}
                        onChange={(e) =>
                          handleVoiceChange(seat.seatId, "enabled", e.target.checked)
                        }
                      />
                      TTS
                    </label>
                  </div>
                  {config.enabled && (
                    <>
                      <div style={{ display: "flex", gap: 6 }}>
                        <label
                          style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}
                        >
                          <span style={{ fontSize: 7, color: "var(--pixel-muted)" }}>Provider</span>
                          <select
                            className="pixel-input"
                            style={{ fontSize: 8, padding: "3px 4px", height: 22 }}
                            value={config.provider}
                            onChange={(e) =>
                              handleVoiceChange(seat.seatId, "provider", e.target.value)
                            }
                          >
                            {Object.entries(TTS_PROVIDERS).map(([key, p]) => (
                              <option key={key} value={key}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label
                          style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}
                        >
                          <span style={{ fontSize: 7, color: "var(--pixel-muted)" }}>Voice</span>
                          <input
                            className="pixel-input"
                            style={{ fontSize: 8, padding: "3px 4px", height: 22 }}
                            value={config.voiceId}
                            onChange={(e) =>
                              handleVoiceChange(seat.seatId, "voiceId", e.target.value)
                            }
                            placeholder="Voice ID"
                          />
                        </label>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <label
                          style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}
                        >
                          <span style={{ fontSize: 7, color: "var(--pixel-muted)" }}>
                            Rate: {config.rate}
                          </span>
                          <input
                            type="range"
                            min="0.5"
                            max="2"
                            step="0.1"
                            value={config.rate}
                            onChange={(e) =>
                              handleVoiceChange(seat.seatId, "rate", parseFloat(e.target.value))
                            }
                          />
                        </label>
                        <label
                          style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}
                        >
                          <span style={{ fontSize: 7, color: "var(--pixel-muted)" }}>
                            Pitch: {config.pitch}
                          </span>
                          <input
                            type="range"
                            min="0.5"
                            max="2"
                            step="0.1"
                            value={config.pitch}
                            onChange={(e) =>
                              handleVoiceChange(seat.seatId, "pitch", parseFloat(e.target.value))
                            }
                          />
                        </label>
                      </div>
                      {TTS_PROVIDERS[config.provider]?.requiresKey && (
                        <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <span style={{ fontSize: 7, color: "var(--pixel-muted)" }}>API Key</span>
                          <input
                            type="password"
                            className="pixel-input"
                            style={{ fontSize: 8, padding: "3px 4px", height: 22 }}
                            value={config.apiKey ?? ""}
                            onChange={(e) =>
                              handleVoiceChange(seat.seatId, "apiKey", e.target.value)
                            }
                            placeholder="Enter API key"
                          />
                        </label>
                      )}
                      {TTS_PROVIDERS[config.provider]?.requiresEndpoint && (
                        <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <span style={{ fontSize: 7, color: "var(--pixel-muted)" }}>Endpoint</span>
                          <input
                            className="pixel-input"
                            style={{ fontSize: 8, padding: "3px 4px", height: 22 }}
                            value={config.apiEndpoint ?? ""}
                            onChange={(e) =>
                              handleVoiceChange(seat.seatId, "apiEndpoint", e.target.value)
                            }
                            placeholder="http://localhost:5002"
                          />
                        </label>
                      )}
                      <button
                        type="button"
                        className="pixel-button"
                        style={{
                          fontSize: 8,
                          padding: "3px 8px",
                          height: 20,
                          alignSelf: "flex-end",
                        }}
                        onClick={() => handleSaveVoice(seat.seatId)}
                      >
                        Save
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </HudFlyout>
  );
}
