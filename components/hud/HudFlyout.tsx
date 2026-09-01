"use client";

import type { ReactNode } from "react";
import { Maximize2 } from "lucide-react";

interface HudFlyoutProps {
  title: string;
  subtitle?: string;
  headerAction?: ReactNode;
  onExpand?: () => void;
  children: ReactNode;
  bodyClass?: string;
}

export default function HudFlyout({
  title,
  subtitle,
  headerAction,
  onExpand,
  children,
  bodyClass,
}: HudFlyoutProps) {
  return (
    <div className="hud-flyout">
      <div className="hud-flyout__header">
        <div className="hud-flyout__top-row">
          <div className="hud-flyout__title">{title}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginLeft: "auto" }}>
            {onExpand && (
              <button
                type="button"
                className="pixel-icon-btn"
                onClick={onExpand}
                title="Expand"
                style={{ width: 22, height: 22, minWidth: 22, minHeight: 22 }}
              >
                <Maximize2 size={12} />
              </button>
            )}
            {headerAction ?? null}
          </div>
        </div>
        {subtitle ? <div className="hud-flyout__subtitle">{subtitle}</div> : null}
      </div>
      <div className={`hud-flyout__body ${bodyClass ?? ""}`}>{children}</div>
    </div>
  );
}
