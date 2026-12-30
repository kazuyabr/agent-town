"use client";

import { useEffect, useState } from "react";

/**
 * Mostra o saldo de Niqueis e o nível do CEO na barra do HUD.
 * Busca /api/wallet e /api/ceo-progress; degrada em silêncio se falhar.
 */
export default function WalletBadge() {
  const [balance, setBalance] = useState<number | null>(null);
  const [level, setLevel] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const walletRes = await fetch("/api/wallet");
        if (walletRes.ok) {
          const data = await walletRes.json();
          if (active) setBalance(data.wallet?.balanceNiqueis ?? 0);
        }
      } catch {
        /* ignore */
      }
      try {
        const townRes = await fetch("/api/towns");
        if (townRes.ok) {
          const townData = await townRes.json();
          const town = Array.isArray(townData.towns) ? townData.towns[0] : null;
          if (town?.id) {
            const progressRes = await fetch(
              `/api/ceo-progress?townId=${encodeURIComponent(town.id)}`,
            );
            if (progressRes.ok) {
              const progressData = await progressRes.json();
              if (active) setLevel(progressData.progress?.level ?? 1);
            }
          }
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (balance === null && level === null) return null;

  return (
    <div
      className="hud-wallet-badge"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        fontSize: 9,
        padding: "2px 8px",
      }}
      title="Saldo de Niqueis e nível do CEO"
    >
      {balance !== null && (
        <span style={{ color: "var(--pixel-accent)", fontWeight: 700 }}>💰 {balance}</span>
      )}
      {level !== null && (
        <span style={{ color: "var(--pixel-muted)", fontWeight: 700 }}>Lv {level}</span>
      )}
    </div>
  );
}
