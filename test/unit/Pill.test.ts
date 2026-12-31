import * as assert from "node:assert/strict";
import { keepInside, mustStayOpen } from "../../webview/reader/pill";
import type { ToolbarUse } from "../../webview/reader/pill";

const UNUSED: ToolbarUse = { enabled: true, status: "idle", message: "", hovered: false, keyboardFocus: false, dragging: false };

describe("The toolbar pill", function () {
  it("may collapse when nothing is playing and nobody uses the toolbar", function () {
    assert.equal(mustStayOpen(UNUSED), false);
  });

  const reasons: Array<[string, Partial<ToolbarUse>]> = [
    ["the setting is off", { enabled: false }],
    ["audio is loading", { status: "loading" }],
    ["audio is playing", { status: "playing" }],
    ["audio is paused", { status: "paused" }],
    ["a message is showing", { message: "Playback failed: Network error loading audio." }],
    ["the mouse is on it", { hovered: true }],
    ["it has the keyboard focus", { keyboardFocus: true }],
    ["it is being dragged", { dragging: true }]
  ];
  for (const [reason, change] of reasons) {
    it("stays open while " + reason, function () {
      assert.equal(mustStayOpen({ ...UNUSED, ...change }), true);
    });
  }

  it("stays inside the panel", function () {
    assert.equal(keepInside(120, 300, 800), 120);
    assert.equal(keepInside(-40, 300, 800), 0);
    assert.equal(keepInside(700, 300, 800), 500);
  });

  it("keeps its start visible in a panel that is too small", function () {
    assert.equal(keepInside(50, 300, 200), 0);
  });
});
