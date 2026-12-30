"use client";

import { useState, useEffect, useCallback } from "react";
import type { Town } from "@/types/game";

interface TownSelectorProps {
  onSelect: (town: Town | null) => void;
  onCreate: () => void;
  currentTownId: string | null;
}

export default function TownSelector({ onSelect, onCreate, currentTownId }: TownSelectorProps) {
  const [towns, setTowns] = useState<Town[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchTowns = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/towns");
      const data = (await res.json()) as { towns?: Town[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to load towns");
      setTowns(data.towns ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTowns();
  }, [fetchTowns]);

  return (
    <div className="hud-panel__stack">
      {error && (
        <p className="hud-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="hud-muted">Loading towns...</p>}
      {!loading && towns.length === 0 && (
        <p className="hud-muted">
          Create your first company space to give its agents and settings a home.
        </p>
      )}
      <ul className="town-list">
        {towns.map((town) => (
          <li key={town.id} className="town-item">
            <button
              type="button"
              className={`town-button ${town.id === currentTownId ? "town-button--selected" : ""}`}
              onClick={() => onSelect(town)}
            >
              <span className="town-info">
                <span className="town-name">{town.name}</span>
                <span className="town-meta">
                  {town.segment ?? "—"} · {(town.maxCapacity ?? 0) > 0 ? `${town.maxCapacity} slots` : "open"}
                </span>
              </span>
              {town.isPublic && <span className="town-badge">PUBLIC</span>}
            </button>
            <button
              type="button"
              className="pixel-button"
              aria-label={`Delete ${town.name}`}
              onClick={async () => {
                if (!window.confirm(`Delete ${town.name}? This cannot be undone.`)) return;
                try {
                  const res = await fetch(`/api/towns/${encodeURIComponent(town.id)}`, {
                    method: "DELETE",
                  });
                  const data = (await res.json()) as { error?: string };
                  if (!res.ok) throw new Error(data.error || "Failed to delete town");
                  setTowns((previous) => previous.filter((item) => item.id !== town.id));
                  if (currentTownId === town.id) onSelect(null);
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      <div className="town-actions">
        <button type="button" className="pixel-button pixel-button--primary" onClick={onCreate}>
          + Create New Town
        </button>
      </div>
    </div>
  );
}
