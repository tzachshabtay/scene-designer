export type SceneDesignerManifest = {
  schemaVersion: 2;
  designer?: SceneDesignerConfig;
  scenes: Record<string, SceneDefinition>;
  prefabs?: Record<string, ScenePrefabDefinition>;
  tileSets?: Record<string, SceneTileSetDefinition>;
  scenePaths?: Record<string, string[]>;
};

export type SceneDesignerConfig = {
  canvas?: SceneDesignerCanvasConfig;
};

export type SceneDesignerCanvasConfig = {
  grid?: SceneDesignerGridConfig;
  keyboard?: SceneDesignerKeyboardConfig;
  mouse?: SceneDesignerMouseConfig;
};

export type SceneDesignerGridConfig = {
  width?: number;
  height?: number;
};

export type SceneDesignerKeyboardConfig = {
  nudge?: SceneDesignerNudgeConfig;
};

export type SceneDesignerNudgeConfig = {
  normalStep?: number;
  fineStep?: number;
  keys?: SceneDesignerNudgeKeysConfig;
  fineModifiers?: SceneDesignerShortcutModifier[];
};

export type SceneDesignerNudgeKeysConfig = {
  left?: string;
  right?: string;
  up?: string;
  down?: string;
};

export type SceneDesignerMouseConfig = {
  snapToGridModifiers?: SceneDesignerShortcutModifier[];
};

export type SceneDesignerShortcutModifier = "shift" | "ctrl" | "meta" | "alt";

export type ScenePrefabDefinition = {
  id: string;
  name: string;
  attributes: ScenePrefabAttribute[];
};

export type ScenePrefabAttribute =
  | ScenePrefabObjectAttribute
  | ScenePrefabAreaAttribute
  | ScenePrefabPlatformAttribute
  | ScenePrefabNumberAttribute;

export type ScenePrefabAreaLikeAttribute =
  | ScenePrefabAreaAttribute
  | ScenePrefabPlatformAttribute;

export type ScenePrefabObjectAttribute = {
  id: string;
  name: string;
  kind: "object";
  object: SceneObjectDefaults;
};

export type ScenePrefabAreaAttribute = {
  id: string;
  name: string;
  kind: "area";
  area: SceneAreaDefaults;
};

export type ScenePrefabPlatformAttribute = {
  id: string;
  name: string;
  kind: "platform";
  platform: ScenePlatformDefaults;
};

export type ScenePrefabNumberAttribute = {
  id: string;
  name: string;
  kind: "number";
  number: ScenePrefabNumberDefaults;
};

export type ScenePrefabNumberDefaults = {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: "number" | "seconds" | "percent" | "pixels-per-second" | "multiplier";
};

export type SceneDefinition = {
  id: string;
  name: string;
  width: number;
  height: number;
  layers: SceneLayer[];
  tags?: string[];
};

export type SceneLayer = {
  id: string;
  name: string;
  /** Editor visibility only; does not enable or disable this item in the game. */
  visible: boolean;
  /** Prevents editing only; does not change gameplay. */
  locked: boolean;
  prefabs?: ScenePrefabInstance[];
  objects: SceneObject[];
  areas: SceneArea[];
};

export type ScenePrefabInstance = {
  id: string;
  prefabId: string;
  name?: string;
  /** Editor visibility only; does not enable or disable this item in the game. */
  visible: boolean;
  /** Prevents editing only; does not change gameplay. */
  locked: boolean;
  overrides?: Record<string, ScenePrefabAttributeOverride>;
};

export type ScenePrefabAttributeOverride = (
  | Partial<SceneObjectDefaults>
  | Partial<SceneAreaDefaults>
  | Partial<ScenePlatformDefaults>
  | { value?: number }
) & {
  /** @deprecated Persisted legacy value; derived prefab-instance ids win. */
  id?: string;
};

export type SceneObject = {
  id: string;
  tag: string;
  assetId: string;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  anchorX: number;
  anchorY: number;
  /** Editor visibility only; does not enable or disable this item in the game. */
  visible: boolean;
  /** Prevents editing only; does not change gameplay. */
  locked: boolean;
};

export type SceneObjectDefaults = Omit<SceneObject, "id">;

export type SceneArea = {
  id: string;
  tag: string;
  /** Editor visibility only; does not enable or disable this item in the game. */
  visible: boolean;
  /** Prevents editing only; does not change gameplay. */
  locked: boolean;
  closed: boolean;
  vertices: SceneAreaVertex[];
};

export type SceneAreaDefaults = Omit<SceneArea, "id">;

export type ScenePlatform = SceneArea & {
  assetId: string;
  paint: ScenePlatformPaint;
};

export type ScenePlatformDefaults = Omit<ScenePlatform, "id">;

export type ScenePlatformPaint =
  | ScenePlatformFitPaint
  | ScenePlatformTilePaint
  | ScenePlatformTileMapPaint;

export type ScenePlatformFitPaint = {
  mode: "fit";
};

export type ScenePlatformTilePaint = {
  mode: "tile";
  mirrorX?: boolean;
  mirrorY?: boolean;
  rotation?: number;
};

export type ScenePlatformTileMapPaint = {
  mode: "tilemap";
  tileSetId: string;
  originX: number;
  originY: number;
  cells: SceneTileMapCell[];
};

export type SceneTileMapCell = {
  id: string;
  tileSetId?: string;
  tileId: string;
  column: number;
  row: number;
  rotation?: SceneTileRotation;
  flipX?: boolean;
  flipY?: boolean;
  properties?: Record<string, SceneTileProperty>;
};

export type SceneTileRotation = 0 | 90 | 180 | 270;

export type SceneTileProperty = string | number | boolean;

export type SceneTileSetDefinition = {
  id: string;
  name: string;
  assetId: string;
  tileWidth: number;
  tileHeight: number;
  columns: number;
  rows: number;
  tiles: Record<string, SceneTileDefinition>;
};

export type SceneTileDefinition = {
  id: string;
  name: string;
  frame: number;
  animation?: string;
  tags?: string[];
  properties?: Record<string, SceneTileProperty>;
};

export type SceneAreaVertex = {
  id: string;
  x: number;
  y: number;
  curve?: SceneAreaCurve;
};

export type SceneAreaCurve = {
  cx: number;
  cy: number;
};

export type SceneSelection =
  | { type: "scene"; sceneId: string }
  | { type: "layer"; sceneId: string; layerId: string }
  | { type: "prefab"; sceneId: string; layerId: string; instanceId: string }
  | { type: "prefab-definition"; prefabId: string }
  | { type: "prefab-area"; prefabId: string; attributeId: string }
  | { type: "prefab-vertex"; prefabId: string; attributeId: string; vertexId: string }
  | { type: "object"; sceneId: string; layerId: string; objectId: string }
  | { type: "objects"; sceneId: string; objectIds: string[] }
  | { type: "area"; sceneId: string; layerId: string; areaId: string }
  | { type: "vertex"; sceneId: string; layerId: string; areaId: string; vertexId: string }
  | { type: "tiles"; sceneId: string; layerId: string; areaId: string; cellIds: string[] };

export type ResolvedSceneObject = {
  scene: SceneDefinition;
  layer: SceneLayer;
  object: SceneObject;
  prefab?: ScenePrefabDefinition;
  prefabInstance?: ScenePrefabInstance;
  prefabAttribute?: ScenePrefabObjectAttribute;
};

export type ResolvedSceneArea = {
  scene: SceneDefinition;
  layer: SceneLayer;
  area: SceneArea;
  prefab?: ScenePrefabDefinition;
  prefabInstance?: ScenePrefabInstance;
  prefabAttribute?: ScenePrefabAreaLikeAttribute;
};

export type ResolvedScenePlatform = {
  scene: SceneDefinition;
  layer: SceneLayer;
  platform: ScenePlatform;
  prefab?: ScenePrefabDefinition;
  prefabInstance?: ScenePrefabInstance;
  prefabAttribute?: ScenePrefabPlatformAttribute;
};

export type ResolvedSceneTile = {
  scene: SceneDefinition;
  layer: SceneLayer;
  platform: ScenePlatform;
  tileSet: SceneTileSetDefinition;
  tile: SceneTileDefinition;
  cell: SceneTileMapCell;
  x: number;
  y: number;
  width: number;
  height: number;
  tags: string[];
  properties: Record<string, SceneTileProperty>;
};
