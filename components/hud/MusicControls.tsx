"use client";

import { useRef } from "react";
import { DEFAULT_BGM_VOLUME } from "@/lib/constants";
import type { BgmState } from "@/lib/useBgm";

export default function MusicControls({ bgm }: { bgm: BgmState }) {
  const volumePercent = Math.round(bgm.volume * 100);
  const isMuted = bgm.volume <= 0;
  const prevVolumeRef = useRef<number>(DEFAULT_BGM_VOLUME);

  const handleToggleMute = () => {
    if (isMuted) {
      const restore = prevVolumeRef.current > 0 ? prevVolumeRef.current : DEFAULT_BGM_VOLUME;
      bgm.setVolume(Math.round(restore * 100));
    } else {
      prevVolumeRef.current = bgm.volume;
      bgm.setVolume(0);
    }
  };

  const handleSliderChange = (value: number) => {
    if (value > 0) prevVolumeRef.current = value / 100;
    bgm.setVolume(value);
  };

  return (
    <div className="hud-music-bar">
      <button
        type="button"
        className="hud-music-bar__mute"
        onClick={handleToggleMute}
        title={isMuted ? "Unmute" : "Mute"}
        aria-label={isMuted ? "Unmute" : "Mute"}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={isMuted ? "/ui/icons/icon-music-muted.png" : "/ui/icons/icon-music.png"}
          alt={isMuted ? "Unmute" : "Mute"}
          width={18}
          height={18}
          style={{ imageRendering: "pixelated", display: "block" }}
        />
      </button>
      <span className="hud-music-bar__label">♪</span>
      <input
        className="hud-music-bar__slider"
        type="range"
        min={0}
        max={100}
        step={1}
        value={volumePercent}
        onChange={(e) => handleSliderChange(Number(e.target.value))}
      />
      <span className="hud-music-bar__pct">{volumePercent}</span>
    </div>
  );
}
