import type Phaser from "phaser";

/** Render-only hiding: never change game visibility, activity, physics, or input state. */
export class SceneEditorVisibility {
  private hidden = new Map<Phaser.GameObjects.GameObject, number>();
  private sceneId = "";
  private open = false;
  private objects: Array<{ id: string; visible: boolean }> = [];

  constructor(private scene: Phaser.Scene, private resolve: (objectId: string, sceneId: string) => Phaser.GameObjects.GameObject | undefined) {
    scene.events.on("prerender", this.refresh, this);
  }

  sync(sceneId: string, open: boolean, objects: Array<{ id: string; visible: boolean }>): void {
    this.sceneId = sceneId;
    this.open = open;
    this.objects = objects;
    this.refresh();
  }

  private refresh(): void {
    const mask = this.scene.cameras.cameras.reduce((bits, camera) => bits | camera.id, 0);
    const next = new Set<Phaser.GameObjects.GameObject>();
    if (this.open) for (const object of this.objects) {
      if (object.visible) continue;
      const sprite = this.resolve(object.id, this.sceneId);
      if (!sprite?.scene) continue;
      next.add(sprite);
      // Record only the camera bits owned by this editor, retaining game filters.
      this.hidden.set(sprite, (this.hidden.get(sprite) ?? 0) | (mask & ~sprite.cameraFilter));
      sprite.cameraFilter |= mask;
    }
    for (const [sprite, bits] of this.hidden) if (!next.has(sprite)) {
      sprite.cameraFilter &= ~bits;
      this.hidden.delete(sprite);
    }
  }

  destroy(): void {
    this.scene.events.off("prerender", this.refresh, this);
    for (const [sprite, bits] of this.hidden) sprite.cameraFilter &= ~bits;
    this.hidden.clear();
  }
}
