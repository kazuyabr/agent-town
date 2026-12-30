"use client";

import dynamic from "next/dynamic";
import { StudioProvider } from "@/lib/store";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { GameErrorBoundary } from "@/components/game/GameErrorBoundary";
import TerminalModal from "@/components/panel/TerminalModal";
import WorkerSessionHistoryModal from "@/components/panel/WorkerSessionHistoryModal";
import GameHud from "@/components/hud/GameHud";
import { CityProvider, useCity } from "@/lib/CityProvider";
import AuthGate, { type SessionUser } from "@/components/auth/AuthGate";
import { useCallback, useState } from "react";

const PhaserGame = dynamic(() => import("@/components/game/PhaserGame"), {
  ssr: false,
});

export default function Page() {
  const [user, setUser] = useState<SessionUser | null>();
  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <ErrorBoundary>
      <AuthGate user={user} onUserChange={setUser}>
        {user ? (
          <CityProvider accountId={user.id}>
            <CityWrapper user={user} onLogout={logout} />
          </CityProvider>
        ) : null}
      </AuthGate>
    </ErrorBoundary>
  );
}

function CityWrapper({
  user,
  onLogout,
}: {
  user: SessionUser;
  onLogout: () => Promise<void>;
}) {
  const { slug } = useCity();
  return (
    <StudioProvider slug={slug}>
      <main
        className="relative w-screen h-screen overflow-hidden"
        style={{ background: "var(--pixel-bg)" }}
      >
        {/* Game canvas — full screen background */}
        <div className="absolute inset-0">
          <GameErrorBoundary>
            <PhaserGame />
          </GameErrorBoundary>
        </div>
        {/* HUD overlay — floating UI on top */}
        <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 20 }}>
          <GameHud user={user} onLogout={onLogout} />
        </div>
        <TerminalModal />
        <WorkerSessionHistoryModal />
      </main>
    </StudioProvider>
  );
}
