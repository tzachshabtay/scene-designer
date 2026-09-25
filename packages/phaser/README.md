# @scene-designer/phaser

Phaser runtime, renderer, canvas editor, and minimap integration for [Scene Designer](https://github.com/tzachshabtay/scene-designer).

```bash
npm install @scene-designer/phaser @ai-game-assets/core @ai-game-assets/phaser phaser
```

## Links

- [Live demos](https://tzachshabtay.github.io/scene-designer/)
- [`@scene-designer/phaser` on npm](https://www.npmjs.com/package/@scene-designer/phaser)
- [Documentation and source](https://github.com/tzachshabtay/scene-designer#readme)

### Editor visibility and locking

The eye and lock controls affect editing only. Hidden items still participate in gameplay, including navigation and collisions, and appear normally when the designer closes. Runtime creation helpers ignore these flags; use game object visibility or the explicit object/tilemap filters to control gameplay.

When the game owns its sprites (`renderSceneObjects: false`), supply `getSceneObject(objectId, sceneId)` to return the live Phaser game object for a resolved scene object ID. The editor temporarily filters its rendering while hidden, preserving its visibility, activity, physics and input state.
