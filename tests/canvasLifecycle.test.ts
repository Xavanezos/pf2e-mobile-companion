import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { viewedScene, ensureSceneViewed, focusScale, focusOwnToken } from "../src/foundry/canvas/lifecycle";

type Dict = Record<string, unknown>;

function setGlobals(canvas: Dict | null, game: Dict | null): void {
  (globalThis as Dict).canvas = canvas;
  (globalThis as Dict).game = game;
}

beforeEach(() => {
  (globalThis as Dict).innerWidth = 412;
  (globalThis as Dict).innerHeight = 915;
});

afterEach(() => {
  setGlobals(null, null);
  delete (globalThis as Dict).innerWidth;
  delete (globalThis as Dict).innerHeight;
});

describe("viewedScene", () => {
  it("returns the canvas's viewed scene when the canvas is ready", () => {
    const viewed = { id: "pulled" };
    setGlobals({ ready: true, scene: viewed }, { scenes: { active: { id: "lobby" } } });
    expect(viewedScene()).toBe(viewed);
  });

  it("falls back to the active scene when the canvas is not ready", () => {
    const active = { id: "lobby" };
    setGlobals({ ready: false, scene: null }, { scenes: { active } });
    expect(viewedScene()).toBe(active);
  });

  it("returns null when there is no canvas scene and no active scene", () => {
    setGlobals({ ready: false }, { scenes: {} });
    expect(viewedScene()).toBeNull();
  });
});

describe("ensureSceneViewed", () => {
  interface FakeScene { id: string; viewed: number; view: () => Promise<void> }
  function fakeScene(id: string): FakeScene {
    const s: FakeScene = { id, viewed: 0, view: async () => { s.viewed++; } };
    return s;
  }

  let lobby: FakeScene;
  let pulled: FakeScene;

  beforeEach(() => {
    lobby = fakeScene("lobby");
    pulled = fakeScene("pulled");
  });

  it("prefers the user's viewed scene (a GM pull) over the active scene", async () => {
    setGlobals(
      { ready: true, scene: lobby },
      { user: { viewedScene: "pulled" }, scenes: { active: lobby, get: (id: string) => ({ lobby, pulled } as Dict)[id] } },
    );
    await ensureSceneViewed();
    expect(pulled.viewed).toBe(1);
    expect(lobby.viewed).toBe(0);
  });

  it("does not re-view a scene the canvas already shows — a pulled player stays put", async () => {
    setGlobals(
      { ready: true, scene: pulled },
      { user: { viewedScene: "pulled" }, scenes: { active: lobby, get: (id: string) => ({ lobby, pulled } as Dict)[id] } },
    );
    await ensureSceneViewed();
    expect(pulled.viewed).toBe(0);
    expect(lobby.viewed).toBe(0);
  });

  it("falls back to the active scene when the user has no viewed scene", async () => {
    setGlobals(
      { ready: true, scene: null },
      { user: {}, scenes: { active: lobby, get: () => undefined } },
    );
    await ensureSceneViewed();
    expect(lobby.viewed).toBe(1);
  });

  it("no-ops when the canvas is not ready", async () => {
    setGlobals(
      { ready: false },
      { user: { viewedScene: "pulled" }, scenes: { active: lobby, get: () => pulled } },
    );
    await ensureSceneViewed();
    expect(pulled.viewed).toBe(0);
  });
});

describe("focusScale", () => {
  it("shows ~9 grid squares across the viewport's short side", () => {
    expect(focusScale(900, 100)).toBeCloseTo(1);
  });

  it("clamps very small viewports to a readable minimum", () => {
    expect(focusScale(10, 500)).toBe(0.2);
  });

  it("clamps very large viewports so the view doesn't over-magnify", () => {
    expect(focusScale(10000, 50)).toBe(2);
  });
});

describe("focusOwnToken", () => {
  it("pans to the character's token at the focus scale", () => {
    const pans: Dict[] = [];
    setGlobals(
      {
        ready: true,
        scene: { grid: { size: 100 } },
        tokens: { placeables: [{ actor: { id: "a1" }, center: { x: 1500, y: 700 } }] },
        pan: (p: Dict) => { pans.push(p); },
        dimensions: { width: 4000, height: 2000 },
      },
      { scenes: {} },
    );
    focusOwnToken("a1");
    expect(pans).toHaveLength(1);
    expect(pans[0].x).toBe(1500);
    expect(pans[0].y).toBe(700);
    expect(pans[0].scale).toBeCloseTo(focusScale(412, 100));
  });

  it("falls back to fitting the whole scene when the character has no token there", () => {
    const pans: Dict[] = [];
    setGlobals(
      {
        ready: true,
        scene: { grid: { size: 100 } },
        tokens: { placeables: [] },
        pan: (p: Dict) => { pans.push(p); },
        dimensions: { width: 4000, height: 2000 },
      },
      { scenes: {} },
    );
    focusOwnToken("a1");
    expect(pans).toHaveLength(1);
    // the fit path centers on the scene, not a token
    expect(pans[0].x).toBe(2000);
    expect(pans[0].y).toBe(1000);
  });
});
