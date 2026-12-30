"use client";

import Image from "next/image";
import type { SeatState } from "@/types/game";
import type { HudPanelId, HudDockItem } from "./HudDock";
import CharacterPortrait from "./CharacterPortrait";
import WalletBadge from "./WalletBadge";

interface TopBarProps {
  seats: SeatState[];
  toolItems: HudDockItem[];
  openPanel: HudPanelId | null;
  onToggle: (id: HudPanelId) => void;
  iconOverrides?: Partial<Record<HudPanelId, string>>;
  badges?: Partial<Record<HudPanelId, number>>;
  onSeatClick?: (seatId: string) => void;
  logoName?: string;
  productService?: string;
}

function seatDotColor(seat: SeatState): string {
  if (!seat.assigned) return "gray";
  if (seat.status === "running" || seat.status === "returning") return "yellow";
  if (seat.status === "failed") return "red";
  return "green";
}

export default function TopBar({
  seats,
  toolItems,
  openPanel,
  onToggle,
  iconOverrides,
  badges,
  onSeatClick,
  logoName = "AGENT TOWN",
  productService,
}: TopBarProps) {
  const assignedSeats = seats.filter((s) => s.assigned);

  return (
    <div className="layout-top">
      {/* Left: logo */}
      <div className="layout-topbar__title">
        <span className="layout-topbar__logo" suppressHydrationWarning>
          {logoName || "AGENT TOWN"}
        </span>
        {productService ? (
          <span className="layout-topbar__subtitle">{productService}</span>
        ) : null}
      </div>

      {/* Center: agent pills (each pill is its own floating element) */}
      <div className="layout-topbar__agents">
        {assignedSeats.map((seat) => (
          <button
            key={seat.seatId}
            type="button"
            className={`topbar-agent-pill ${
              seat.status === "running" || seat.status === "returning"
                ? "topbar-agent-pill--active"
                : ""
            }`}
            onClick={() => onSeatClick?.(seat.seatId)}
            title={`${seat.label} — ${seat.status}`}
          >
            <div className="topbar-agent-pill__avatar">
              <CharacterPortrait spritePath={seat.spritePath} name={seat.label} />
            </div>
            <span className="topbar-agent-pill__name">{seat.label}</span>
            <span className={`pixel-dot pixel-dot--${seatDotColor(seat)}`} />
          </button>
        ))}
        {assignedSeats.length === 0 && (
          <span className="topbar-agent-pill__empty">No agents assigned</span>
        )}
      </div>

      {/* Right: tool buttons group */}
      <div className="layout-topbar__tools">
        <WalletBadge />
        {toolItems.map((item) => {
          const active = openPanel === item.id;
          const override = iconOverrides?.[item.id];
          const src = override ?? (active ? item.iconActive : item.icon);
          const badgeCount = badges?.[item.id] ?? 0;
          const showBadge = badgeCount > 0 && openPanel !== item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-dock-id={item.id}
              onClick={() => onToggle(item.id)}
              title={item.label}
              className={`topbar-tool-btn ${active ? "topbar-tool-btn--active" : ""}`}
            >
              <Image
                src={src}
                alt={item.label}
                width={24}
                height={24}
                style={{ imageRendering: "pixelated", display: "block" }}
                unoptimized
                suppressHydrationWarning
              />
              {showBadge && (
                <span className="topbar-tool-badge" aria-label={`${badgeCount} unread`}>
                  {badgeCount > 99 ? "99+" : badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
