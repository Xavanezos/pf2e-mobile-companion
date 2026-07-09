import { afterEach, describe, expect, it, vi } from "vitest";
import { routeContentLink, type LinkHandlers } from "../src/foundry/journal/links";

function handlers(): LinkHandlers {
  return { openEntry: vi.fn(), openActor: vi.fn(), openContent: vi.fn() };
}

describe("routeContentLink", () => {
  afterEach(() => {
    delete (globalThis as any).fromUuid;
    delete (globalThis as any).ui;
  });

  it("routes a JournalEntry doc to openEntry", async () => {
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue({ documentName: "JournalEntry", id: "j1" });
    const h = handlers();
    await routeContentLink("uuid", h);
    expect(h.openEntry).toHaveBeenCalledWith("j1");
  });

  it("routes a JournalEntryPage doc to openEntry using the parent id", async () => {
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue({ documentName: "JournalEntryPage", parent: { id: "j1" } });
    const h = handlers();
    await routeContentLink("uuid", h);
    expect(h.openEntry).toHaveBeenCalledWith("j1");
  });

  it("does nothing for a JournalEntryPage without a parent", async () => {
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue({ documentName: "JournalEntryPage", parent: null });
    const h = handlers();
    await routeContentLink("uuid", h);
    expect(h.openEntry).not.toHaveBeenCalled();
  });

  it("routes an Actor doc to openActor", async () => {
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue({ documentName: "Actor", id: "a1" });
    const h = handlers();
    await routeContentLink("uuid", h);
    expect(h.openActor).toHaveBeenCalledWith("a1");
  });

  it("routes an unhandled doc type (e.g. Item) to openContent, not a notification", async () => {
    const info = vi.fn();
    (globalThis as any).ui = { notifications: { info } };
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue({ documentName: "Item", id: "i1", name: "Longsword" });
    const h = handlers();
    await routeContentLink("Compendium.pf2e.equipment-srd.Item.i1", h);
    expect(h.openContent).toHaveBeenCalledWith("Compendium.pf2e.equipment-srd.Item.i1");
    expect(info).not.toHaveBeenCalled();
  });

  it("does nothing when the doc cannot be resolved", async () => {
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue(null);
    const h = handlers();
    await routeContentLink("uuid", h);
    expect(h.openEntry).not.toHaveBeenCalled();
    expect(h.openActor).not.toHaveBeenCalled();
    expect(h.openContent).not.toHaveBeenCalled();
  });
});
