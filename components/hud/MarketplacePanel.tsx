"use client";

import { useCallback, useEffect, useState } from "react";
import HudFlyout from "./HudFlyout";

interface MarketItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  tier: string;
  skills: string[];
  priceNiqueis: number;
  rentalDays: number | null;
}

interface PurchaseRow {
  id: string;
  itemId: string;
  pricePaid: number;
  kind: string;
  expiresAt: string | null;
  acquiredAt: string;
  name: string;
  slug: string;
}

export default function MarketplacePanel() {
  const [items, setItems] = useState<MarketItem[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [balance, setBalance] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadBalance = useCallback(async () => {
    try {
      const res = await fetch("/api/wallet");
      if (!res.ok) return;
      const data = await res.json();
      setBalance(data.wallet?.balanceNiqueis ?? 0);
    } catch {
      /* ignore */
    }
  }, []);

  const loadMarketplace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/marketplace");
      if (!res.ok) throw new Error("Falha ao carregar o marketplace");
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
      setPurchases(Array.isArray(data.purchases) ? data.purchases : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar o marketplace");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMarketplace();
    void loadBalance();
  }, [loadMarketplace, loadBalance]);

  const handleBuy = useCallback(
    async (item: MarketItem) => {
      setBuyingId(item.id);
      setMessage(null);
      setError(null);
      try {
        const kind = item.rentalDays ? "rental" : "purchase";
        const res = await fetch("/api/marketplace/purchase", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: item.id, kind }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error ?? "Falha na compra");
        }
        setBalance(data.balanceNiqueis ?? balance);
        setMessage(`${item.name} adquirido com sucesso!`);
        await loadMarketplace();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao comprar item");
      } finally {
        setBuyingId(null);
      }
    },
    [balance, loadMarketplace],
  );

  return (
    <HudFlyout title="Marketplace" subtitle="Compre perfis com Niqueis">
      <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 9 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "6px 8px",
            border: "1px solid var(--pixel-line)",
            borderRadius: 3,
            background: "rgba(255,255,255,0.03)",
          }}
        >
          <span style={{ color: "var(--pixel-muted)" }}>Sua carteira</span>
          <span style={{ color: "var(--pixel-accent)", fontWeight: 700 }}>
            {balance} Niqueis
          </span>
        </div>

        {error && <div style={{ color: "var(--pixel-red)", fontSize: 9 }}>{error}</div>}
        {message && <div style={{ color: "var(--pixel-green, #4ade80)", fontSize: 9 }}>{message}</div>}

        {loading ? (
          <div style={{ color: "var(--pixel-muted)", fontSize: 9 }}>Carregando marketplace…</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {items.map((item) => (
              <div
                key={item.id}
                style={{
                  border: "1px solid var(--pixel-line)",
                  borderRadius: 3,
                  padding: 8,
                  background: "rgba(255,255,255,0.03)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ color: "var(--pixel-text)", fontWeight: 700 }}>{item.name}</span>
                  <span style={{ color: "var(--pixel-accent)", fontWeight: 700 }}>
                    {item.priceNiqueis} N
                  </span>
                </div>
                <div style={{ color: "var(--pixel-muted)", fontSize: 8 }}>{item.description}</div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  <span
                    style={{
                      fontSize: 7,
                      padding: "1px 5px",
                      border: "1px solid var(--pixel-line)",
                      color: "var(--pixel-muted)",
                    }}
                  >
                    {item.tier}
                  </span>
                  {item.skills.map((skill) => (
                    <span
                      key={skill}
                      style={{
                        fontSize: 7,
                        padding: "1px 5px",
                        border: "1px solid var(--pixel-line)",
                        color: "var(--pixel-muted)",
                      }}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 2 }}>
                  <span style={{ fontSize: 8, color: "var(--pixel-muted)" }}>
                    {item.rentalDays ? `Aluguel ${item.rentalDays}d` : "Compra definitiva"}
                  </span>
                  <button
                    type="button"
                    className="pixel-button pixel-button--primary"
                    style={{ fontSize: 8, padding: "4px 8px" }}
                    disabled={buyingId === item.id || balance < item.priceNiqueis}
                    onClick={() => void handleBuy(item)}
                    title={
                      balance < item.priceNiqueis
                        ? "Saldo insuficiente de Niqueis"
                        : "Comprar"
                    }
                  >
                    {buyingId === item.id ? "Comprando…" : "Comprar"}
                  </button>
                </div>
              </div>
            ))}
            {items.length === 0 && (
              <div style={{ color: "var(--pixel-muted)", fontSize: 9 }}>
                Nenhum item disponível no marketplace.
              </div>
            )}
          </div>
        )}

        {purchases.length > 0 && (
          <div style={{ marginTop: 4 }}>
            <div style={{ color: "var(--pixel-text)", fontWeight: 700, marginBottom: 4 }}>
              Minhas aquisições ({purchases.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {purchases.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 8,
                    color: "var(--pixel-muted)",
                    padding: "3px 6px",
                    border: "1px solid var(--pixel-line)",
                    borderRadius: 3,
                  }}
                >
                  <span>{p.name}</span>
                  <span>{p.kind === "rental" ? "aluguel" : "compra"}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </HudFlyout>
  );
}
