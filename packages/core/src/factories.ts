import type {
  SceneArea,
  SceneAreaVertex,
  ScenePrefabAreaAttribute,
  ScenePrefabDefinition,
  ScenePrefabInstance,
  ScenePrefabNumberAttribute,
  ScenePrefabObjectAttribute,
  ScenePrefabPlatformAttribute,
  SceneDefinition,
  SceneLayer,
  SceneObject,
  ScenePlatform,
  ScenePlatformPaint,
  SceneTileMapCell,
  SceneTileProperty,
  SceneTileRotation
} from "./types.js";

export type CreateSceneInput = {
  id?: string;
  name?: string;
  width?: number;
  height?: number;
};

export type CreateLayerInput = {
  id?: string;
  name?: string;
};

export type CreateObjectInput = Partial<Omit<SceneObject, "id">> & {
  id?: string;
};

export type CreateAreaInput = Partial<Omit<SceneArea, "id" | "vertices">> & {
  id?: string;
  vertices?: SceneAreaVertex[];
};

export type CreatePlatformInput = Partial<Omit<ScenePlatform, "id" | "vertices" | "paint">> & {
  id?: string;
  vertices?: SceneAreaVertex[];
  paint?: ScenePlatformPaint;
};

export type CreateTileMapCellInput = {
  id?: string;
  tileSetId?: string;
  tileId: string;
  column: number;
  row: number;
  rotation?: SceneTileRotation;
  flipX?: boolean;
  flipY?: boolean;
  properties?: Record<string, SceneTileProperty>;
};

export type CreatePrefabInput = {
  id?: string;
  name?: string;
  attributes?: ScenePrefabDefinition["attributes"];
};

export type CreatePrefabInstanceInput = Partial<Omit<ScenePrefabInstance, "id" | "overrides">> & {
  id?: string;
  overrides?: ScenePrefabInstance["overrides"];
};

export function createScene(input: CreateSceneInput = {}): SceneDefinition {
  return {
    id: input.id ?? uniqueId("scene"),
    name: input.name ?? "New Scene",
    width: input.width ?? 800,
    height: input.height ?? 600,
    layers: [createLayer({ name: "Main" })]
  };
}

export function createLayer(input: CreateLayerInput = {}): SceneLayer {
  return {
    id: input.id ?? uniqueId("layer"),
    name: input.name ?? "Layer",
    visible: true,
    locked: false,
    prefabs: [],
    objects: [],
    areas: []
  };
}

export function createObject(input: CreateObjectInput = {}): SceneObject {
  return {
    id: input.id ?? uniqueId("object"),
    tag: input.tag ?? "",
    assetId: input.assetId ?? "",
    x: input.x ?? 0,
    y: input.y ?? 0,
    scaleX: input.scaleX ?? 1,
    scaleY: input.scaleY ?? 1,
    rotation: input.rotation ?? 0,
    anchorX: input.anchorX ?? 0.5,
    anchorY: input.anchorY ?? 0,
    visible: input.visible ?? true,
    locked: input.locked ?? false
  };
}

export function createArea(input: CreateAreaInput = {}): SceneArea {
  return {
    id: input.id ?? uniqueId("area"),
    tag: input.tag ?? "",
    visible: input.visible ?? true,
    locked: input.locked ?? false,
    closed: input.closed ?? false,
    vertices: input.vertices ? input.vertices.map((vertex) => ({ ...vertex })) : []
  };
}

export function createPlatform(input: CreatePlatformInput = {}): ScenePlatform {
  return {
    ...createArea(input),
    assetId: input.assetId ?? "",
    paint: input.paint ? structuredClone(input.paint) : {
      mode: "tile",
      mirrorX: false,
      mirrorY: false,
      rotation: 0
    }
  };
}

export function createAreaVertex(x: number, y: number): SceneAreaVertex {
  return {
    id: uniqueId("vertex"),
    x,
    y
  };
}

export function createTileMapCell(input: CreateTileMapCellInput): SceneTileMapCell {
  return {
    id: input.id ?? uniqueId("tile"),
    tileSetId: input.tileSetId,
    tileId: input.tileId,
    column: input.column,
    row: input.row,
    rotation: input.rotation ?? 0,
    flipX: input.flipX ?? false,
    flipY: input.flipY ?? false,
    properties: input.properties ? structuredClone(input.properties) : undefined
  };
}

export function createPrefab(input: CreatePrefabInput = {}): ScenePrefabDefinition {
  return {
    id: input.id ?? uniqueId("prefab"),
    name: input.name ?? "Prefab",
    attributes: input.attributes ? input.attributes.map((attribute) => structuredClone(attribute)) : []
  };
}

export function createPrefabInstance(input: CreatePrefabInstanceInput & { prefabId: string }): ScenePrefabInstance {
  return {
    id: input.id ?? uniqueId("prefab-instance"),
    prefabId: input.prefabId,
    name: input.name,
    visible: input.visible ?? true,
    locked: input.locked ?? false,
    overrides: input.overrides ? structuredClone(input.overrides) : {}
  };
}

export function createPrefabObjectAttribute(
  input: Omit<ScenePrefabObjectAttribute, "kind">
): ScenePrefabObjectAttribute {
  return {
    ...structuredClone(input),
    kind: "object"
  };
}

export function createPrefabAreaAttribute(
  input: Omit<ScenePrefabAreaAttribute, "kind">
): ScenePrefabAreaAttribute {
  return {
    ...structuredClone(input),
    kind: "area"
  };
}

export function createPrefabPlatformAttribute(
  input: Omit<ScenePrefabPlatformAttribute, "kind">
): ScenePrefabPlatformAttribute {
  return {
    ...structuredClone(input),
    kind: "platform"
  };
}

export function createPrefabNumberAttribute(
  input: Omit<ScenePrefabNumberAttribute, "kind">
): ScenePrefabNumberAttribute {
  return {
    ...structuredClone(input),
    kind: "number"
  };
}

export function duplicateObject(object: SceneObject, offset = 16): SceneObject {
  return {
    ...object,
    id: uniqueId(`${object.id}-copy`),
    x: object.x + offset,
    y: object.y + offset
  };
}

export function uniqueId(prefix: string): string {
  const entropy = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${entropy}`;
}
