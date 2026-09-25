import assert from "node:assert/strict";
import test from "node:test";
import { EventEmitter } from "eventemitter3";
import { SceneEditorVisibility } from "../dist/editor-visibility.js";

function fixture() {
  const scene = { events: new EventEmitter(), cameras: { cameras: [{ id: 1 }, { id: 2 }] } };
  const sprites = new Map();
  const editor = new SceneEditorVisibility(scene, (id, room) => sprites.get(`${room}.${id}`));
  const sprite = (cameraFilter = 0) => ({ scene, cameraFilter, visible: true, active: true, alpha: 1, body: { enable: true }, input: { enabled: true } });
  return { scene, sprites, editor, sprite };
}

test("eye hides rendering only and closing, unhiding, switching scenes and disposal restore it", () => {
  const { scene, sprites, editor, sprite } = fixture();
  const guard = sprite(2);
  sprites.set("camp.guard", guard);
  const gameState = { ...guard };
  editor.sync("camp", true, [{ id: "guard", visible: false }]);
  assert.equal(guard.cameraFilter, 3);
  assert.deepEqual({ ...guard, cameraFilter: 2 }, gameState);
  editor.sync("camp", false, [{ id: "guard", visible: false }]);
  assert.equal(guard.cameraFilter, 2, "closing preserves the game's own camera filters");
  editor.sync("camp", true, [{ id: "guard", visible: false }]);
  editor.sync("camp", true, [{ id: "guard", visible: true }]);
  assert.equal(guard.cameraFilter, 2);
  editor.sync("camp", true, [{ id: "guard", visible: false }]);
  editor.sync("forest", true, []);
  assert.equal(guard.cameraFilter, 2);
  editor.sync("camp", true, [{ id: "guard", visible: false }]);
  editor.destroy();
  assert.equal(guard.cameraFilter, 2);
  assert.equal(scene.events.listenerCount("prerender"), 0);
});

test("late and replaced game objects inherit editor hiding without changing gameplay visibility", () => {
  const { scene, sprites, editor, sprite } = fixture();
  editor.sync("camp", true, [{ id: "king", visible: false }]);
  const first = sprite();
  sprites.set("camp.king", first);
  scene.events.emit("prerender");
  assert.equal(first.cameraFilter, 3);
  const replacement = sprite();
  replacement.visible = false;
  sprites.set("camp.king", replacement);
  scene.events.emit("prerender");
  assert.equal(first.cameraFilter, 0);
  assert.equal(replacement.cameraFilter, 3);
  editor.sync("camp", false, []);
  assert.equal(replacement.cameraFilter, 0);
  assert.equal(replacement.visible, false, "editor never reveals a game-hidden sprite");
  editor.destroy();
});
