import { describe, expect, it } from "vitest";
import { isValidAgentId, normalizeAgentEntries } from "../agents/discovery";

describe("OpenClaw discovery", () => {
  it("normalizes agent entries from both array (list) and object (entries) config", () => {
    const arrayResult = normalizeAgentEntries([
      { id: "agent-a", identity: { name: "Agent A" }, model: { primary: "model-a" } },
      { id: "main", identity: { name: "Main" } },
    ]);
    expect(arrayResult.get("agent-a")?.identity?.name).toBe("Agent A");
    expect(arrayResult.get("agent-a")?.model).toBe("model-a");
    expect(arrayResult.has("main")).toBe(false);

    const mapResult = normalizeAgentEntries({
      "agent-b": { identity: { name: "Agent B" }, model: { primary: "model-b" } },
      main: { identity: { name: "Main" } },
    });
    expect(mapResult.get("agent-b")?.identity?.name).toBe("Agent B");
    expect(mapResult.get("agent-b")?.model).toBe("model-b");
    expect(mapResult.has("main")).toBe(false);
  });

  it("rejects invalid agent ids with traversal characters", () => {
    expect(isValidAgentId("agent-a")).toBe(true);
    expect(isValidAgentId("../etc")).toBe(false);
    expect(isValidAgentId("a/b")).toBe(false);
  });
});
