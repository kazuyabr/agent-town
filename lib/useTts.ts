"use client";

import { useCallback, useRef, useState } from "react";
import type { VoiceConfig } from "../types/game";

export function useTts() {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const speak = useCallback(async (text: string, config?: VoiceConfig) => {
    if (!config?.enabled || !text) return;

    // Browser TTS uses Web Speech API directly
    if (config.provider === "browser") {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = config.rate ?? 1;
      utterance.pitch = config.pitch ?? 1;
      speechSynthesis.speak(utterance);
      setPlaying(true);
      utterance.onend = () => setPlaying(false);
      return;
    }

    try {
      setPlaying(true);
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voice: config.voiceId,
          provider: config.provider,
          apiKey: config.apiKey,
          apiEndpoint: config.apiEndpoint,
        }),
      });

      if (!res.ok) {
        setPlaying(false);
        return;
      }

      // Browser returns 204 for browser provider
      if (res.status === 204) return;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onended = () => {
        setPlaying(false);
        URL.revokeObjectURL(url);
      };

      audio.onerror = () => {
        setPlaying(false);
        URL.revokeObjectURL(url);
      };

      await audio.play();
    } catch {
      setPlaying(false);
    }
  }, []);

  const stop = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    speechSynthesis.cancel();
    setPlaying(false);
  }, []);

  return { speak, stop, playing };
}
