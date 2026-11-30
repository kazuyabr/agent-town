"use client";

import { FRAME_WIDTH, FRAME_HEIGHT, SHEET_COLUMNS } from "@/components/game/config/animations";

const PORTRAIT_FRAME_INDEX = SHEET_COLUMNS + 18; // 56 + 18 = 74 (idle down)

export default function CharacterPortrait({
  spritePath,
  name,
  large = false,
}: {
  spritePath?: string;
  name: string;
  large?: boolean;
}) {
  // Tamanho do container onde o retrato será exibido
  const containerSize = large ? 64 : 32;
  // Escala para ajustar o personagem de 48x96 para caber perfeitamente no container
  const scale = containerSize / 48; 
  const width = FRAME_WIDTH * scale;
  const height = FRAME_HEIGHT * scale;
  const frameX = (PORTRAIT_FRAME_INDEX % SHEET_COLUMNS) * FRAME_WIDTH;
  const frameY = Math.floor(PORTRAIT_FRAME_INDEX / SHEET_COLUMNS) * FRAME_HEIGHT;

  if (!spritePath) {
    return <span style={{ fontSize: 8, color: "var(--pixel-muted)" }}>EMPTY</span>;
  }

  return (
    <div
      aria-label={name}
      style={{
        width: containerSize,
        height: containerSize,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        position: "relative",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width,
          height,
          backgroundImage: `url(${spritePath})`,
          backgroundRepeat: "no-repeat",
          backgroundPosition: `-${frameX * scale}px -${frameY * scale}px`,
          backgroundSize: `${SHEET_COLUMNS * FRAME_WIDTH * scale}px auto`,
          imageRendering: "pixelated",
          position: "absolute",
        }}
      />
    </div>
  );
}
