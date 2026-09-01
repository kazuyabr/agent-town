import { NextResponse } from "next/server";

interface TtsRequest {
  text: string;
  voice?: string;
  provider?: string;
  apiKey?: string;
  apiEndpoint?: string;
}

async function handleEdgeTts(text: string, voice?: string) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const edgeTts = require("edge-tts-universal");
    const audio = await edgeTts.synthesize(text, { voice: voice ?? "pt-BR-FranciscaNeural" });
    return new NextResponse(audio, {
      headers: { "Content-Type": "audio/mpeg" },
    });
  } catch {
    return NextResponse.json(
      { error: "Edge TTS not available. Install edge-tts-universal." },
      { status: 503 },
    );
  }
}

async function handleOpenAiTts(text: string, voice?: string, apiKey?: string) {
  if (!apiKey) {
    return NextResponse.json({ error: "OpenAI requires an API key" }, { status: 400 });
  }
  try {
    const res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "tts-1",
        input: text,
        voice: voice ?? "alloy",
      }),
    });
    if (!res.ok) {
      return NextResponse.json({ error: "OpenAI TTS failed" }, { status: res.status });
    }
    const audio = await res.arrayBuffer();
    return new NextResponse(audio, {
      headers: { "Content-Type": "audio/mpeg" },
    });
  } catch {
    return NextResponse.json({ error: "OpenAI TTS request failed" }, { status: 502 });
  }
}

async function handleElevenLabsTts(text: string, voice?: string, apiKey?: string) {
  if (!apiKey) {
    return NextResponse.json({ error: "ElevenLabs requires an API key" }, { status: 400 });
  }
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voice ?? "21m00Tcm4TlvDq8ikWAM"}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "xi-api-key": apiKey,
        },
        body: JSON.stringify({ text }),
      },
    );
    if (!res.ok) {
      return NextResponse.json({ error: "ElevenLabs TTS failed" }, { status: res.status });
    }
    const audio = await res.arrayBuffer();
    return new NextResponse(audio, {
      headers: { "Content-Type": "audio/mpeg" },
    });
  } catch {
    return NextResponse.json({ error: "ElevenLabs TTS request failed" }, { status: 502 });
  }
}

async function handleSelfHostedTts(text: string, voice?: string, apiEndpoint?: string) {
  if (!apiEndpoint) {
    return NextResponse.json({ error: "Self-hosted TTS requires an endpoint" }, { status: 400 });
  }
  try {
    const url = new URL("/api/tts", apiEndpoint);
    const res = await fetch(url.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice }),
    });
    if (!res.ok) {
      return NextResponse.json({ error: "Self-hosted TTS failed" }, { status: res.status });
    }
    const audio = await res.arrayBuffer();
    return new NextResponse(audio, {
      headers: { "Content-Type": res.headers.get("Content-Type") ?? "audio/mpeg" },
    });
  } catch {
    return NextResponse.json({ error: "Self-hosted TTS request failed" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  const body: TtsRequest = await req.json();
  const { text, voice, provider, apiKey, apiEndpoint } = body;

  if (!text || typeof text !== "string") {
    return NextResponse.json({ error: "Missing text" }, { status: 400 });
  }

  switch (provider) {
    case "browser":
      return new NextResponse(null, { status: 204 });
    case "edge":
      return handleEdgeTts(text, voice);
    case "openai":
      return handleOpenAiTts(text, voice, apiKey);
    case "elevenlabs":
      return handleElevenLabsTts(text, voice, apiKey);
    case "azure":
      return handleOpenAiTts(text, voice, apiKey); // Azure uses same format
    case "piper":
    case "xtts":
      return handleSelfHostedTts(text, voice, apiEndpoint);
    case "minimax":
    case "kokoro":
      return NextResponse.json(
        { error: `Provider "${provider}" not yet implemented. Use BYOK endpoint.` },
        { status: 501 },
      );
    default:
      return NextResponse.json({ error: `Unknown provider "${provider}"` }, { status: 400 });
  }
}
