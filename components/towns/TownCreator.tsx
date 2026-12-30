"use client";

import { useState } from "react";
import type { Town } from "@/types/game";

interface TownCreatorProps {
  onCreated: (town: Town) => void;
}

export default function TownCreator({ onCreated }: TownCreatorProps) {
  const [company, setCompany] = useState("");
  const [segment, setSegment] = useState("general");
  const [isPublic, setIsPublic] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/towns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company, segment, isPublic }),
      });

      const data = (await res.json()) as { town?: Town; error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to create town");
      }

      if (!data.town) throw new Error("The server did not return the created town");
      onCreated(data.town);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create town");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="hud-panel__stack">
      <h2 className="hud-panel__title">Create Company</h2>
      {error && <p style={{ color: "var(--pixel-red)", fontSize: "8px" }}>{error}</p>}
      <label className="hud-panel__label">Company Name</label>
      <input
        className="pixel-input hud-panel__input"
        value={company}
        onChange={(e) => setCompany(e.target.value)}
        required
        placeholder="e.g. Acme Corp"
      />
      <label className="hud-panel__label">
        <input
          type="checkbox"
          checked={isPublic}
          onChange={(event) => setIsPublic(event.target.checked)}
        />{" "}
        Public town
      </label>
      <label className="hud-panel__label">Segment</label>
      <input
        className="pixel-input hud-panel__input"
        value={segment}
        onChange={(e) => setSegment(e.target.value)}
        required
        placeholder="e.g. general"
      />
      <button type="submit" className="pixel-button pixel-button--primary" disabled={loading}>
        {loading ? "Creating..." : "Create Town"}
      </button>
    </form>
  );
}
