import {
  registerInGameDesignerPanel,
  type AiAssetManifest
} from "@ai-game-assets/core";
import {
  assertSceneManifest,
  cloneSceneManifest,
  createArea,
  createAreaVertex,
  createPrefabInstance,
  createLayer,
  createObject,
  createScene,
  duplicateObject,
  ensurePrefabOverride,
  prefabAttributeId,
  prefabInstanceIdFromAttributeId,
  getScene,
  resolveSceneArea,
  resolveSceneObject,
  sceneLayerAreas,
  sceneLayerObjects,
  type ResolvedSceneArea,
  type ResolvedSceneObject,
  type SceneArea,
  type SceneAreaDefaults,
  type ScenePrefabAreaLikeAttribute,
  type ScenePrefabDefinition,
  type ScenePrefabInstance,
  type ScenePrefabNumberDefaults,
  type SceneObjectDefaults,
  type SceneDefinition,
  type SceneDesignerManifest,
  type SceneLayer,
  type SceneObject,
  type ScenePlatform,
  type ScenePlatformDefaults,
  type ScenePlatformTileMapPaint,
  type SceneTileDefinition,
  type SceneTileSetDefinition,
  type SceneSelection
} from "@scene-designer/core";
import {
  assertSceneTileSetAssets,
  assetFolderPath,
  graphicAssetIds,
  graphicAssetForTarget,
  graphicAssetPreviewUrl,
  readableName
} from "./assets.js";
import { SceneDesignerDebugClient } from "./debug-client.js";
import { ensureSceneDesignerStyles } from "./styles.js";

export type SceneDesignerOptions = {
  manifest: SceneDesignerManifest;
  aiAssets: AiAssetManifest;
  assetBaseUrl?: string;
  assetTargetId?: string;
  client?: SceneDesignerDebugClient;
  title?: string;
  mount?: HTMLElement;
  defaultSceneId?: string;
  onOpenChange?(isOpen: boolean): void;
  onSceneChange?(sceneId: string, scene: SceneDefinition): void;
  onManifestChange?(manifest: SceneDesignerManifest): void;
  onSelectionChange?(selection: SceneSelection | undefined): void;
  onModeChange?(mode: SceneDesignerMode): void;
};

export type SceneDesignerMode =
  | "select"
  | "area-draw"
  | "tile-brush"
  | "tile-erase"
  | "tile-pick"
  | "tile-select";
export type SceneDesignerOpenView = "scenes" | "prefabs" | false;

export type SceneDesigner = {
  root: HTMLDivElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
  getManifest(): SceneDesignerManifest;
  getSceneId(): string;
  getSelectedPrefabId(): string;
  getOpenView(): SceneDesignerOpenView;
  getSelection(): SceneSelection | undefined;
  getMode(): SceneDesignerMode;
  getActiveTileSetId(): string | undefined;
  getActiveTileId(): string | undefined;
  setManifest(manifest: SceneDesignerManifest): void;
  select(selection: SceneSelection | undefined): void;
  setActiveTile(tileSetId: string, tileId: string): void;
  setActiveTileId(tileId: string): void;
  setMode(mode: SceneDesignerMode): void;
  updateObject(objectId: string, patch: Partial<SceneObject>, options?: SceneDesignerEditOptions): void;
  updateObjects(updates: SceneDesignerObjectUpdate[], options?: SceneDesignerEditOptions): void;
  updateArea(areaId: string, patch: SceneDesignerAreaUpdate, options?: SceneDesignerEditOptions): void;
  updateAreaVertex(areaId: string, vertexId: string, patch: Partial<SceneArea["vertices"][number]>, options?: SceneDesignerEditOptions): void;
  addAreaVertex(areaId: string, x: number, y: number, options?: SceneDesignerEditOptions): void;
  insertAreaVertex(areaId: string, index: number, x: number, y: number, options?: SceneDesignerEditOptions): void;
  removeAreaVertex(areaId: string, vertexId: string, options?: SceneDesignerEditOptions): void;
  closeArea(areaId: string, options?: SceneDesignerEditOptions): void;
  duplicateSelectedObject(): void;
  deleteSelected(): void;
  undo(): void;
  redo(): void;
  promote(label?: string): Promise<void>;
};

type StatusTone = "info" | "success" | "error";
const MAX_HISTORY_ENTRIES = 100;

export type SceneDesignerEditOptions = {
  history?: boolean;
};

export type SceneDesignerObjectUpdate = {
  objectId: string;
  patch: Partial<SceneObject>;
};

export type SceneDesignerAreaUpdate = Partial<SceneArea | ScenePlatform>;

type Elements = {
  root: HTMLDivElement;
  toggle: HTMLButtonElement;
  prefabToggle: HTMLButtonElement;
  panel: HTMLDivElement;
  prefabPanel: HTMLDivElement;
  sceneTitle: HTMLDivElement;
  prefabTitle: HTMLDivElement;
  sceneSelect: HTMLSelectElement;
  prefabSelect: HTMLSelectElement;
  layerList: HTMLDivElement;
  editor: HTMLDivElement;
  prefabEditor: HTMLDivElement;
  status: HTMLDivElement;
};

export function installSceneDesigner(options: SceneDesignerOptions): SceneDesigner {
  ensureSceneDesignerStyles();
  assertSceneManifest(options.manifest);
  assertSceneTileSetAssets(options.manifest, options.aiAssets, {
    targetId: options.assetTargetId
  });

  const client = options.client ?? new SceneDesignerDebugClient();
  let manifest = cloneSceneManifest(options.manifest);
  let selectedSceneId = options.defaultSceneId && manifest.scenes[options.defaultSceneId]
    ? options.defaultSceneId
    : Object.keys(manifest.scenes)[0];
  let selectedPrefabId = Object.keys(manifest.prefabs ?? {})[0] ?? "";
  let selection: SceneSelection | undefined = selectedSceneId
    ? { type: "scene", sceneId: selectedSceneId }
    : undefined;
  let mode: SceneDesignerMode = "select";
  let activeTileSetId: string | undefined = firstManifestTileSet(manifest)?.id;
  let activeTileId: string | undefined = activeTileSetId
    ? firstTileId(manifest.tileSets?.[activeTileSetId])
    : undefined;
  const past: SceneDesignerManifest[] = [];
  const future: SceneDesignerManifest[] = [];
  const assetPathByObject = new Map<string, string[]>();
  const expandedLayerIds = new Set<string>();

  if (!selectedSceneId) {
    const scene = createScene();
    manifest.scenes[scene.id] = scene;
    selectedSceneId = scene.id;
    selection = { type: "scene", sceneId: selectedSceneId };
  }

  const elements = createElements(options.title ?? "Scenes");
  const hasPrefabs = Object.keys(manifest.prefabs ?? {}).length > 0;
  elements.prefabToggle.hidden = !hasPrefabs;
  elements.prefabPanel.hidden = !hasPrefabs;
  const mount = options.mount ?? document.body;
  mount.append(elements.root);
  const sceneDockPanel = registerInGameDesignerPanel({
    id: "scene-designer.scenes",
    label: "Scenes",
    panel: elements.panel,
    dragHandle: elements.sceneTitle,
    button: elements.toggle,
    order: 20,
    ariaLabel: "Toggle scene designer",
    onOpenChange: syncDockOpenState
  });
  const prefabDockPanel = hasPrefabs ? registerInGameDesignerPanel({
    id: "scene-designer.prefabs",
    label: "Prefabs",
    panel: elements.prefabPanel,
    dragHandle: elements.prefabTitle,
    button: elements.prefabToggle,
    order: 30,
    ariaLabel: "Toggle prefab designer",
    onOpenChange(isOpen) {
      syncDockOpenState();
      if (isOpen) selectPrefabDefinition(selectedPrefabId);
    }
  }) : undefined;

  const api: SceneDesigner = {
    root: elements.root,
    open() {
      setOpen("scenes");
    },
    close() {
      setOpen(false);
    },
    isOpen() {
      return elements.root.dataset.open !== "false";
    },
    destroy() {
      window.removeEventListener("keydown", onKeyDown, true);
      sceneDockPanel.destroy();
      prefabDockPanel?.destroy();
      elements.root.remove();
    },
    getManifest() {
      return cloneSceneManifest(manifest);
    },
    getSceneId() {
      return selectedSceneId;
    },
    getSelectedPrefabId() {
      return selectedPrefabId;
    },
    getOpenView() {
      return openView();
    },
    getSelection() {
      return selection ? { ...selection } as SceneSelection : undefined;
    },
    getMode() {
      return mode;
    },
    getActiveTileSetId() {
      return activeTileSetId;
    },
    getActiveTileId() {
      return activeTileId;
    },
    setManifest(nextManifest) {
      assertSceneManifest(nextManifest);
      assertSceneTileSetAssets(nextManifest, options.aiAssets, {
        targetId: options.assetTargetId
      });
      manifest = cloneSceneManifest(nextManifest);
      if (!manifest.scenes[selectedSceneId]) {
        selectedSceneId = Object.keys(manifest.scenes)[0] ?? "";
      }
      selectedPrefabId = Object.keys(manifest.prefabs ?? {})[0] ?? "";
      selection = selectedSceneId ? { type: "scene", sceneId: selectedSceneId } : undefined;
      normalizeActiveTile();
      render();
      renderPrefabs();
      emitChange();
      emitSelection();
    },
    select(nextSelection) {
      selection = nextSelection;
      const sceneId = sceneIdFromSelection(nextSelection);
      if (sceneId) selectedSceneId = sceneId;
      const prefabId = prefabIdFromSelection(nextSelection);
      if (prefabId) selectedPrefabId = prefabId;
      mode = nextSelection?.type === "area"
        || nextSelection?.type === "tiles"
        || nextSelection?.type === "prefab-area"
        ? mode
        : "select";
      normalizeActiveTile();
      render();
      emitSelection();
      options.onModeChange?.(mode);
    },
    setActiveTile(tileSetId, tileId) {
      const tileSet = manifest.tileSets?.[tileSetId];
      if (!tileSet?.tiles[tileId]) return;
      if (activeTileSetId === tileSetId && activeTileId === tileId) return;
      activeTileSetId = tileSetId;
      activeTileId = tileId;
      renderEditor();
      renderPrefabs();
    },
    setActiveTileId(tileId) {
      const currentTileSet = activeTileSetId ? manifest.tileSets?.[activeTileSetId] : undefined;
      const tileSet = currentTileSet?.tiles[tileId]
        ? currentTileSet
        : tileSetDefinitions().find((candidate) => Boolean(candidate.tiles[tileId]));
      if (!tileSet) return;
      api.setActiveTile(tileSet.id, tileId);
    },
    setMode(nextMode) {
      if (mode === nextMode) return;
      mode = nextMode;
      renderEditor();
      renderPrefabs();
      options.onModeChange?.(mode);
    },
    updateObject(objectId, patch, editOptions) {
      commit(() => {
        applyObjectPatch(objectId, patch);
      }, editOptions?.history);
    },
    updateObjects(updates, editOptions) {
      if (!updates.length) return;
      commit(() => {
        for (const update of updates) {
          applyObjectPatch(update.objectId, update.patch);
        }
      }, editOptions?.history);
    },
    updateArea(areaId, patch, editOptions) {
      commit(() => {
        const prefabArea = findPrefabAreaDefault(areaId);
        if (prefabArea) {
          Object.assign(areaDefaultsForAttribute(prefabArea.attribute), withoutId(patch));
          return;
        }

        const resolved = findArea(areaId);
        if (resolved.prefabInstance && resolved.prefabAttribute) {
          Object.assign(
            ensurePrefabOverride(resolved.prefabInstance, resolved.prefabAttribute.id),
            withoutId(patch)
          );
        } else {
          Object.assign(resolved.area, patch);
        }
      }, editOptions?.history);
    },
    updateAreaVertex(areaId, vertexId, patch, editOptions) {
      commit(() => {
        const area = mutableAreaForEdit(areaId);
        const vertex = area?.vertices.find((candidate) => candidate.id === vertexId);
        if (!vertex) return;
        Object.assign(vertex, patch);
      }, editOptions?.history);
    },
    addAreaVertex(areaId, x, y, editOptions) {
      commit(() => {
        const area = mutableAreaForEdit(areaId);
        if (!area) return;
        area.vertices.push(createAreaVertex(x, y));
      }, editOptions?.history);
    },
    insertAreaVertex(areaId, index, x, y, editOptions) {
      commit(() => {
        const area = mutableAreaForEdit(areaId);
        if (!area) return;
        area.vertices.splice(Math.max(0, index), 0, createAreaVertex(x, y));
      }, editOptions?.history);
    },
    removeAreaVertex(areaId, vertexId, editOptions) {
      commit(() => {
        const area = mutableAreaForEdit(areaId);
        if (!area) return;
        if (area.vertices.length <= 3 && area.closed) return;
        area.vertices = area.vertices.filter((vertex) => vertex.id !== vertexId);
      }, editOptions?.history);
    },
    closeArea(areaId, editOptions) {
      commit(() => {
        const area = mutableAreaForEdit(areaId);
        if (area && area.vertices.length >= 3) {
          area.closed = true;
        }
      }, editOptions?.history);
      mode = "select";
      options.onModeChange?.(mode);
    },
    duplicateSelectedObject() {
      if (selection?.type !== "object") return;
      const objectId = selection.objectId;
      commit(() => {
        const resolved = findObject(objectId);
        const duplicated = duplicateObject(resolved.object);
        if (resolved.prefabInstance && resolved.prefabAttribute) {
          const duplicatedInstance = structuredClone(resolved.prefabInstance);
          duplicatedInstance.id = uniquePrefabInstanceId(resolved.layer, resolved.prefabInstance.id);
          duplicatedInstance.name = uniquePrefabInstanceName(resolved.scene, resolved.prefab?.name ?? "Prefab");
          const override = ensurePrefabOverride(duplicatedInstance, resolved.prefabAttribute.id) as Partial<SceneObjectDefaults>;
          Object.assign(override, {
            x: duplicated.x,
            y: duplicated.y
          });
          resolved.layer.prefabs ??= [];
          resolved.layer.prefabs.push(duplicatedInstance);
          selection = {
            type: "object",
            sceneId: selectedSceneId,
            layerId: resolved.layer.id,
            objectId: prefabAttributeId(duplicatedInstance.id, resolved.prefabAttribute.id)
          };
          return;
        }
        resolved.layer.objects.push(duplicated);
        selection = {
          type: "object",
          sceneId: selectedSceneId,
          layerId: resolved.layer.id,
          objectId: duplicated.id
        };
      });
      emitSelection();
    },
    deleteSelected() {
      const currentSelection = selection;
      if (!currentSelection || !selectedSceneId) return;

      if (currentSelection.type === "tiles") {
        const selectedCellIds = new Set(currentSelection.cellIds);
        commit(() => {
          const area = mutableAreaForEdit(currentSelection.areaId);
          if (!area || !isScenePlatform(area) || area.paint.mode !== "tilemap") return;
          area.paint = {
            ...area.paint,
            cells: area.paint.cells.filter((cell) => !selectedCellIds.has(cell.id))
          };
          selection = {
            type: "area",
            sceneId: currentSelection.sceneId,
            layerId: currentSelection.layerId,
            areaId: currentSelection.areaId
          };
        });
        emitSelection();
        return;
      }

      if (
        currentSelection.type !== "object"
        && currentSelection.type !== "objects"
        && currentSelection.type !== "area"
      ) return;

      const objectIds = currentSelection.type === "object"
        ? [currentSelection.objectId]
        : currentSelection.type === "objects"
          ? currentSelection.objectIds
          : [];
      const areaIds = currentSelection.type === "area" ? [currentSelection.areaId] : [];

      commit(() => {
        const prefabInstanceIds = new Set<string>();
        const directObjectIds = new Set<string>();
        const directAreaIds = new Set<string>();

        for (const objectId of objectIds) {
          const resolved = findObject(objectId);
          if (resolved.prefabInstance) prefabInstanceIds.add(resolved.prefabInstance.id);
          else directObjectIds.add(resolved.object.id);
        }
        for (const areaId of areaIds) {
          const resolved = findArea(areaId);
          if (resolved.prefabInstance) prefabInstanceIds.add(resolved.prefabInstance.id);
          else directAreaIds.add(resolved.area.id);
        }

        const scene = getScene(manifest, selectedSceneId);
        for (const layer of scene.layers) {
          layer.prefabs = (layer.prefabs ?? []).filter((instance) => !prefabInstanceIds.has(instance.id));
          layer.objects = layer.objects.filter((object) => !directObjectIds.has(object.id));
          layer.areas = layer.areas.filter((area) => !directAreaIds.has(area.id));
        }
        selection = { type: "scene", sceneId: scene.id };
        mode = "select";
      });
      emitSelection();
      options.onModeChange?.(mode);
    },
    undo() {
      const previous = past.pop();
      if (!previous) return;
      future.push(cloneSceneManifest(manifest));
      if (future.length > MAX_HISTORY_ENTRIES) future.shift();
      manifest = previous;
      normalizeSelection();
      render();
      emitChange();
      emitSelection();
      setStatus("Undid scene edit.", "info");
    },
    redo() {
      const next = future.pop();
      if (!next) return;
      past.push(cloneSceneManifest(manifest));
      if (past.length > MAX_HISTORY_ENTRIES) past.shift();
      manifest = next;
      normalizeSelection();
      render();
      emitChange();
      emitSelection();
      setStatus("Redid scene edit.", "info");
    },
    async promote(label = "Promoted scene changes.") {
      try {
        setStatus("Promoting scene manifest...", "info");
        manifest = await client.promote({
          manifest,
          sceneId: selectedSceneId,
          label
        });
        render();
        emitChange();
        setStatus(label, "success");
      } catch (error) {
        setStatus(errorMessage(error), "error");
      }
    }
  };

  elements.sceneSelect.addEventListener("change", () => {
    selectedSceneId = elements.sceneSelect.value;
    selection = { type: "scene", sceneId: selectedSceneId };
    mode = "select";
    render();
    emitSelection();
    emitSceneChange();
    options.onModeChange?.(mode);
  });
  window.addEventListener("keydown", onKeyDown, true);

  render();
  emitChange();
  emitSelection();

  return api;

  function createElements(title: string): Elements {
    const root = document.createElement("div");
    root.className = "scene-designer";
    root.dataset.open = "false";

    const toggle = button("Scenes", "scene-designer__toggle");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");

    const prefabToggle = button("Prefabs", "scene-designer__toggle");
    prefabToggle.type = "button";
    prefabToggle.setAttribute("aria-expanded", "false");

    const panel = document.createElement("div");
    panel.className = "scene-designer__panel";
    panel.dataset.panel = "scenes";

    const header = document.createElement("div");
    header.className = "scene-designer__header";
    const titleElement = document.createElement("div");
    titleElement.className = "scene-designer__title";
    titleElement.textContent = title;
    const newSceneButton = button("+ Scene");
    const promoteAllButton = button("Promote all");
    header.append(titleElement, newSceneButton, promoteAllButton);

    const sceneSection = document.createElement("div");
    sceneSection.className = "scene-designer__section scene-designer__stack";
    const sceneRow = document.createElement("div");
    sceneRow.className = "scene-designer__row";
    const sceneSelect = document.createElement("select");
    sceneSelect.className = "scene-designer__select";
    sceneRow.append(sceneSelect);
    sceneSection.append(sceneRow);

    const layerList = document.createElement("div");
    layerList.className = "scene-designer__section";

    const editor = document.createElement("div");
    editor.className = "scene-designer__editor";

    const status = document.createElement("div");
    status.className = "scene-designer__status";
    status.textContent = "Scene edits stay local until promoted.";

    panel.append(header, sceneSection, layerList, editor, status);

    const prefabPanel = document.createElement("div");
    prefabPanel.className = "scene-designer__panel";
    prefabPanel.dataset.panel = "prefabs";

    const prefabHeader = document.createElement("div");
    prefabHeader.className = "scene-designer__header";
    const prefabTitle = document.createElement("div");
    prefabTitle.className = "scene-designer__title";
    prefabTitle.textContent = "Prefabs";
    const promotePrefabsButton = button("Promote all");
    prefabHeader.append(prefabTitle, promotePrefabsButton);

    const prefabSection = document.createElement("div");
    prefabSection.className = "scene-designer__section scene-designer__stack";
    const prefabSelect = document.createElement("select");
    prefabSelect.className = "scene-designer__select";
    prefabSection.append(prefabSelect);

    const prefabEditor = document.createElement("div");
    prefabEditor.className = "scene-designer__editor";

    prefabPanel.append(prefabHeader, prefabSection, prefabEditor);
    root.append(toggle, prefabToggle, panel, prefabPanel);

    newSceneButton.addEventListener("click", () => {
      commit(() => {
        const scene = createScene({
          name: uniqueSceneName("New Scene")
        });
        manifest.scenes[scene.id] = scene;
        selectedSceneId = scene.id;
        selection = { type: "scene", sceneId: scene.id };
      });
      emitSelection();
      emitSceneChange();
    });
    promoteAllButton.addEventListener("click", () => void api.promote("Promoted all scene changes."));
    promotePrefabsButton.addEventListener("click", () => void api.promote("Promoted prefab changes."));
    prefabSelect.addEventListener("change", () => {
      selectPrefabDefinition(prefabSelect.value);
    });

    return {
      root,
      toggle,
      prefabToggle,
      panel,
      prefabPanel,
      sceneTitle: titleElement,
      prefabTitle,
      sceneSelect,
      prefabSelect,
      layerList,
      editor,
      prefabEditor,
      status
    };
  }

  function render(): void {
    renderSceneSelect();
    renderLayers();
    renderEditor();
    renderPrefabs();
  }

  function renderSceneSelect(): void {
    elements.sceneSelect.innerHTML = "";

    for (const scene of Object.values(manifest.scenes).sort((a, b) => a.name.localeCompare(b.name))) {
      const option = document.createElement("option");
      option.value = scene.id;
      option.textContent = scene.name;
      elements.sceneSelect.append(option);
    }

    elements.sceneSelect.value = selectedSceneId;
  }

  function renderPrefabs(): void {
    elements.prefabSelect.innerHTML = "";
    elements.prefabEditor.innerHTML = "";

    const prefabs = prefabDefinitions();
    if (!prefabs.length) {
      const empty = document.createElement("div");
      empty.className = "scene-designer__empty";
      empty.textContent = "No prefabs defined in this game manifest.";
      elements.prefabEditor.append(empty);
      return;
    }

    if (!selectedPrefabId || !manifest.prefabs?.[selectedPrefabId]) {
      selectedPrefabId = prefabs[0].id;
    }

    for (const prefab of prefabs) {
      const option = document.createElement("option");
      option.value = prefab.id;
      option.textContent = prefab.name;
      elements.prefabSelect.append(option);
    }
    elements.prefabSelect.value = selectedPrefabId;

    const prefab = manifest.prefabs?.[selectedPrefabId];
    if (!prefab) return;

    const stack = document.createElement("div");
    stack.className = "scene-designer__stack";
    stack.append(labelWithInput("Name", prefab.name, (value) => {
      commit(() => {
        prefab.name = value.trim() || prefab.name;
      });
    }));
    const prefabActions = document.createElement("div");
    prefabActions.className = "scene-designer__row";
    const promotePrefab = button("Promote");
    prefabActions.append(promotePrefab);
    promotePrefab.addEventListener("click", () => void api.promote(`Promoted prefab "${prefab.name}".`));
    stack.append(prefabActions);

    for (const attribute of prefab.attributes) {
      const section = document.createElement("div");
      section.className = "scene-designer__attribute";
      const heading = document.createElement("div");
      heading.className = "scene-designer__subhead";
      const title = document.createElement("span");
      title.textContent = `${attribute.name} ${attributeKindLabel(attribute.kind)}`;
      heading.append(title);
      if (isAreaLikeAttribute(attribute)) {
        const editArea = button("Edit on canvas");
        editArea.addEventListener("click", () => {
          selectPrefabArea(prefab.id, attribute.id);
        });
        heading.append(editArea);
      }
      section.append(heading);

      if (attribute.kind === "object") {
        const object = { id: prefabAttributeId(prefab.id, attribute.id), ...attribute.object };
        appendObjectPreview(section, object);
        appendObjectControls(section, object, (patch) => {
          commit(() => {
            Object.assign(attribute.object, withoutId(sanitizeObjectPatch(patch)));
          });
        });
        const browser = document.createElement("div");
        browser.className = "scene-designer__asset-browser";
        renderAssetBrowser(browser, object, (assetId) => {
          commit(() => {
            attribute.object.assetId = assetId;
          });
        });
        section.append(browser);
      } else if (attribute.kind === "area") {
        const area = { id: prefabAttributeId(prefab.id, attribute.id), ...attribute.area };
        appendAreaControls(section, area, (patch) => {
          commit(() => {
            Object.assign(attribute.area, withoutId(patch));
          });
        });
      } else if (attribute.kind === "platform") {
        const platform = { id: prefabAttributeId(prefab.id, attribute.id), ...attribute.platform };
        appendPlatformControls(section, platform, (patch) => {
          commit(() => {
            Object.assign(attribute.platform, withoutId(patch));
          });
        }, false);
      } else {
        section.append(numberControl(attribute.name, attribute.number, attribute.number.value, (value) => {
          commit(() => {
            attribute.number.value = value;
          });
        }));
      }

      stack.append(section);
    }

    elements.prefabEditor.append(stack);
  }

  function renderLayers(): void {
    const scene = getScene(manifest, selectedSceneId);
    elements.layerList.innerHTML = "";

    const subhead = document.createElement("div");
    subhead.className = "scene-designer__subhead";
    const label = document.createElement("span");
    label.textContent = "Layers";
    const addLayerButton = button("+ Layer");
    subhead.append(label, addLayerButton);
    elements.layerList.append(subhead);
    addLayerButton.addEventListener("click", () => {
      commit(() => {
        const layer = createLayer({ name: uniqueLayerName(scene, "Layer") });
        scene.layers.push(layer);
        selection = { type: "layer", sceneId: scene.id, layerId: layer.id };
      });
      emitSelection();
    });

    for (const layer of scene.layers) {
      elements.layerList.append(renderLayer(scene, layer));
    }
  }

  function renderLayer(scene: SceneDefinition, layer: SceneLayer): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "scene-designer__layer";

    const header = document.createElement("div");
    header.className = "scene-designer__layer-header";
    const expanded = expandedLayerIds.has(layer.id);
    wrapper.dataset.expanded = String(expanded);
    const collapse = iconButton(expanded ? "▾" : "▸", expanded ? "Collapse layer" : "Expand layer");
    const nameInput = input(layer.name);
    const visibility = iconButton(layer.visible ? "👁" : "○", layer.visible ? "Hide layer" : "Show layer");
    const lock = iconButton(layer.locked ? "🔒" : "🔓", layer.locked ? "Unlock layer" : "Lock layer");
    const addPrefab = prefabDefinitions().length > 0 ? iconButton("+", "Add prefab") : undefined;
    const remove = iconButton("×", "Remove layer", true);
    header.append(collapse, nameInput, visibility, lock);
    if (addPrefab) header.append(addPrefab);
    header.append(remove);
    wrapper.append(header);

    collapse.addEventListener("click", () => {
      if (expandedLayerIds.has(layer.id)) {
        expandedLayerIds.delete(layer.id);
      } else {
        expandedLayerIds.add(layer.id);
      }
      render();
    });
    nameInput.addEventListener("change", () => {
      commit(() => {
        layer.name = nameInput.value.trim() || "Layer";
      });
    });
    visibility.addEventListener("click", () => commit(() => {
      layer.visible = !layer.visible;
    }));
    lock.addEventListener("click", () => {
      let selectionChanged = false;
      commit(() => {
        layer.locked = !layer.locked;
        if (layer.locked && selectionTouchesLayer(selection, layer.id)) {
          selection = { type: "layer", sceneId: scene.id, layerId: layer.id };
          selectionChanged = true;
        }
      });
      if (selectionChanged) emitSelection();
    });
    addPrefab?.addEventListener("click", () => {
      openAddPrefabDialog(scene, layer);
    });
    remove.addEventListener("click", () => {
      commit(() => {
        scene.layers = scene.layers.filter((candidate) => candidate.id !== layer.id);
        if (selectionTouchesLayer(selection, layer.id)) {
          selection = { type: "scene", sceneId: scene.id };
        }
      });
      emitSelection();
    });

    const body = document.createElement("div");
    body.className = "scene-designer__layer-body";
    body.hidden = !expanded;
    if (prefabDefinitions().length > 0) {
      body.append(renderPrefabInstanceLists(scene, layer));
    } else {
      body.append(renderObjectList(scene, layer), renderAreaList(scene, layer));
    }
    wrapper.append(body);
    return wrapper;
  }

  function renderPrefabInstanceLists(scene: SceneDefinition, layer: SceneLayer): HTMLElement {
    const wrapper = document.createElement("div");
    const prefabs = prefabDefinitions();
    let renderedSections = 0;

    for (const prefab of prefabs) {
      const instances = (layer.prefabs ?? []).filter((instance) => instance.prefabId === prefab.id);
      if (!instances.length) continue;

      const section = document.createElement("div");
      const head = document.createElement("div");
      head.className = "scene-designer__subhead";
      const label = document.createElement("span");
      label.textContent = prefab.name;
      head.append(label);
      section.append(head);

      for (const instance of instances) {
        section.append(renderPrefabInstanceItem(scene, layer, prefab, instance));
      }

      wrapper.append(section);
      renderedSections += 1;
    }

    if (renderedSections === 0) {
      const empty = document.createElement("div");
      empty.className = "scene-designer__empty";
      empty.textContent = "No prefab instances on this layer.";
      wrapper.append(empty);
    }

    return wrapper;
  }

  function openAddPrefabDialog(scene: SceneDefinition, layer: SceneLayer): void {
    const prefabs = prefabDefinitions();
    if (!prefabs.length) return;

    const dialog = document.createElement("dialog");
    dialog.className = "scene-designer__dialog";
    const form = document.createElement("form");
    form.method = "dialog";
    form.className = "scene-designer__stack";

    const title = document.createElement("div");
    title.className = "scene-designer__title";
    title.textContent = "Add Prefab";

    const label = document.createElement("label");
    label.className = "scene-designer__label";
    const labelText = document.createElement("span");
    labelText.textContent = "Prefab";
    const select = document.createElement("select");
    select.className = "scene-designer__select";
    for (const prefab of prefabs) {
      const option = document.createElement("option");
      option.value = prefab.id;
      option.textContent = prefab.name;
      select.append(option);
    }
    label.append(labelText, select);

    const actions = document.createElement("div");
    actions.className = "scene-designer__dialog-actions";
    const cancel = button("Cancel");
    cancel.value = "cancel";
    const add = button("Add");
    add.value = "add";
    actions.append(cancel, add);
    form.append(title, label, actions);
    dialog.append(form);
    elements.root.append(dialog);

    dialog.addEventListener("close", () => {
      const prefab = dialog.returnValue === "add" ? manifest.prefabs?.[select.value] : undefined;
      dialog.remove();
      if (!prefab) return;
      addPrefabInstance(scene, layer, prefab);
    });
    cancel.addEventListener("click", () => {
      dialog.close("cancel");
    });
    add.addEventListener("click", () => {
      dialog.close("add");
    });

    dialog.showModal();
    select.focus();
  }

  function addPrefabInstance(scene: SceneDefinition, layer: SceneLayer, prefab: ScenePrefabDefinition): void {
    commit(() => {
      const instance = createPrefabInstance({
        prefabId: prefab.id,
        name: uniquePrefabInstanceName(scene, prefab.name)
      });
      layer.prefabs ??= [];
      layer.prefabs.push(instance);
      const emptyAreaAttributes = prefab.attributes.filter((attribute) => (
        isAreaLikeAttribute(attribute) && areaDefaultsForAttribute(attribute).vertices.length === 0
      ));
      instance.overrides ??= {};
      for (const attribute of emptyAreaAttributes) {
        instance.overrides[attribute.id] = {
          closed: false,
          vertices: []
        };
      }
      const emptyAreaAttribute = emptyAreaAttributes[0];
      if (emptyAreaAttribute) {
        selection = {
          type: "area",
          sceneId: scene.id,
          layerId: layer.id,
          areaId: prefabAttributeId(instance.id, emptyAreaAttribute.id)
        };
        mode = "area-draw";
      } else {
        selection = {
          type: "prefab",
          sceneId: scene.id,
          layerId: layer.id,
          instanceId: instance.id
        };
        mode = "select";
      }
    });
    emitSelection();
    options.onModeChange?.(mode);
  }

  function renderPrefabInstanceItem(
    scene: SceneDefinition,
    layer: SceneLayer,
    prefab: ScenePrefabDefinition,
    instance: ScenePrefabInstance
  ): HTMLElement {
    const item = document.createElement("div");
    item.className = "scene-designer__item";
    item.setAttribute("role", "button");
    item.setAttribute("aria-selected", String(isPrefabInstanceSelected(instance.id)));
    const title = document.createElement("div");
    title.className = "scene-designer__item-title";
    title.textContent = instance.name || prefab.name;
    const visibility = iconButton(instance.visible ? "👁" : "○", instance.visible ? "Hide instance" : "Show instance");
    const lock = iconButton(instance.locked ? "🔒" : "🔓", instance.locked ? "Unlock instance" : "Lock instance");
    const remove = iconButton("×", "Remove instance", true);
    item.append(title, visibility, lock, remove);
    item.addEventListener("click", () => {
      selection = { type: "prefab", sceneId: scene.id, layerId: layer.id, instanceId: instance.id };
      mode = "select";
      render();
      emitSelection();
      options.onModeChange?.(mode);
    });
    visibility.addEventListener("click", (event) => {
      event.stopPropagation();
      commit(() => {
        instance.visible = !instance.visible;
      });
    });
    lock.addEventListener("click", (event) => {
      event.stopPropagation();
      commit(() => {
        instance.locked = !instance.locked;
      });
    });
    remove.addEventListener("click", (event) => {
      event.stopPropagation();
      commit(() => {
        layer.prefabs = (layer.prefabs ?? []).filter((candidate) => candidate.id !== instance.id);
        if (selectionBelongsToPrefabInstance(instance.id)) {
          selection = { type: "layer", sceneId: scene.id, layerId: layer.id };
        }
      });
      emitSelection();
    });
    return item;
  }

  function renderObjectList(scene: SceneDefinition, layer: SceneLayer): HTMLElement {
    const section = document.createElement("div");
    const head = document.createElement("div");
    head.className = "scene-designer__subhead";
    const label = document.createElement("span");
    label.textContent = "Objects";
    const add = button("+ Object");
    head.append(label, add);
    section.append(head);

    add.addEventListener("click", () => {
      const assetId = graphicAssetIds(options.aiAssets)[0] ?? "missing.asset";
      commit(() => {
        const object = createObject({
          assetId,
          x: scene.width * 0.5,
          y: scene.height * 0.5
        });
        layer.objects.push(object);
        selection = {
          type: "object",
          sceneId: scene.id,
          layerId: layer.id,
          objectId: object.id
        };
      });
      emitSelection();
    });

    if (!layer.objects.length) {
      const empty = document.createElement("div");
      empty.className = "scene-designer__empty";
      empty.textContent = "No objects";
      section.append(empty);
    }

    for (const object of layer.objects) {
      section.append(renderObjectItem(scene, layer, object));
    }

    return section;
  }

  function renderObjectItem(scene: SceneDefinition, layer: SceneLayer, object: SceneObject): HTMLElement {
    const item = document.createElement("div");
    item.className = "scene-designer__item";
    item.setAttribute("role", "button");
    item.setAttribute("aria-selected", String(isObjectSelected(object.id)));
    const title = document.createElement("div");
    title.className = "scene-designer__item-title";
    title.textContent = object.tag || readableName(object.assetId);
    const visibility = iconButton(object.visible ? "👁" : "○", object.visible ? "Hide object" : "Show object");
    const lock = iconButton(object.locked ? "🔒" : "🔓", object.locked ? "Unlock object" : "Lock object");
    const remove = iconButton("×", "Remove object", true);
    item.append(title, visibility, lock, remove);
    item.addEventListener("click", () => {
      selection = { type: "object", sceneId: scene.id, layerId: layer.id, objectId: object.id };
      mode = "select";
      render();
      emitSelection();
      options.onModeChange?.(mode);
    });
    visibility.addEventListener("click", (event) => {
      event.stopPropagation();
      commit(() => {
        object.visible = !object.visible;
      });
    });
    lock.addEventListener("click", (event) => {
      event.stopPropagation();
      commit(() => {
        object.locked = !object.locked;
      });
    });
    remove.addEventListener("click", (event) => {
      event.stopPropagation();
      commit(() => {
        layer.objects = layer.objects.filter((candidate) => candidate.id !== object.id);
        if (isObjectSelected(object.id)) {
          selection = { type: "layer", sceneId: scene.id, layerId: layer.id };
        }
      });
      emitSelection();
    });
    return item;
  }

  function renderAreaList(scene: SceneDefinition, layer: SceneLayer): HTMLElement {
    const section = document.createElement("div");
    const head = document.createElement("div");
    head.className = "scene-designer__subhead";
    const label = document.createElement("span");
    label.textContent = "Areas";
    const add = button("+ Area");
    head.append(label, add);
    section.append(head);

    add.addEventListener("click", () => {
      commit(() => {
        const area = createArea({
          tag: "spawn"
        });
        layer.areas.push(area);
        selection = {
          type: "area",
          sceneId: scene.id,
          layerId: layer.id,
          areaId: area.id
        };
        mode = "area-draw";
      });
      emitSelection();
      options.onModeChange?.(mode);
      setStatus("Click the canvas to place area vertices.", "info");
    });

    if (!layer.areas.length) {
      const empty = document.createElement("div");
      empty.className = "scene-designer__empty";
      empty.textContent = "No areas";
      section.append(empty);
    }

    for (const area of layer.areas) {
      section.append(renderAreaItem(scene, layer, area));
    }

    return section;
  }

  function renderAreaItem(scene: SceneDefinition, layer: SceneLayer, area: SceneArea): HTMLElement {
    const item = document.createElement("div");
    item.className = "scene-designer__item";
    item.setAttribute("role", "button");
    item.setAttribute("aria-selected", String(selection?.type === "area" && selection.areaId === area.id));
    const title = document.createElement("div");
    title.className = "scene-designer__item-title";
    title.textContent = area.tag || "Area";
    const visibility = iconButton(area.visible ? "👁" : "○", area.visible ? "Hide area" : "Show area");
    const lock = iconButton(area.locked ? "🔒" : "🔓", area.locked ? "Unlock area" : "Lock area");
    const remove = iconButton("×", "Remove area", true);
    item.append(title, visibility, lock, remove);
    item.addEventListener("click", () => {
      selection = { type: "area", sceneId: scene.id, layerId: layer.id, areaId: area.id };
      mode = modeForAreaSelection(area);
      render();
      emitSelection();
      options.onModeChange?.(mode);
    });
    visibility.addEventListener("click", (event) => {
      event.stopPropagation();
      commit(() => {
        area.visible = !area.visible;
      });
    });
    lock.addEventListener("click", (event) => {
      event.stopPropagation();
      commit(() => {
        area.locked = !area.locked;
      });
    });
    remove.addEventListener("click", (event) => {
      event.stopPropagation();
      commit(() => {
        layer.areas = layer.areas.filter((candidate) => candidate.id !== area.id);
        if (selection?.type === "area" && selection.areaId === area.id) {
          selection = { type: "layer", sceneId: scene.id, layerId: layer.id };
        }
      });
      emitSelection();
    });
    return item;
  }

  function renderEditor(): void {
    elements.editor.innerHTML = "";

    if (!selection) {
      elements.editor.textContent = "Select an object or area to edit.";
      return;
    }

    if (selection.type === "object") {
      renderObjectEditor(findObject(selection.objectId));
      return;
    }

    if (selection.type === "objects") {
      const stack = document.createElement("div");
      stack.className = "scene-designer__stack";
      const count = document.createElement("div");
      count.className = "scene-designer__empty";
      count.textContent = `${selection.objectIds.length} objects selected`;
      stack.append(count);
      elements.editor.append(stack);
      return;
    }

    if (selection.type === "area") {
      renderAreaEditor(findArea(selection.areaId));
      return;
    }

    if (selection.type === "tiles") {
      renderAreaEditor(findArea(selection.areaId), selection.cellIds.length);
      return;
    }

    if (selection.type === "prefab") {
      renderPrefabInstanceEditor(findPrefabInstance(selection.instanceId));
      return;
    }

    const scene = getScene(manifest, selectedSceneId);
    const stack = document.createElement("div");
    stack.className = "scene-designer__stack";
    const name = labelWithInput("Scene name", scene.name, (value) => {
      commit(() => {
        scene.name = value.trim() || scene.name;
      });
    });
    stack.append(name);
    elements.editor.append(stack);
  }

  function renderPrefabInstanceEditor(resolved: {
    scene: SceneDefinition;
    layer: SceneLayer;
    prefab: ScenePrefabDefinition;
    instance: ScenePrefabInstance;
  }): void {
    const { scene, layer, prefab, instance } = resolved;
    const stack = document.createElement("div");
    stack.className = "scene-designer__stack";
    stack.append(labelWithInput("Instance name", instance.name ?? "", (value) => {
      commit(() => {
        instance.name = value.trim() || undefined;
      });
    }));

    for (const attribute of prefab.attributes) {
      const section = document.createElement("div");
      section.className = "scene-designer__attribute";
      const heading = document.createElement("div");
      heading.className = "scene-designer__subhead";
      const title = document.createElement("span");
      title.textContent = `${attribute.name} ${attributeKindLabel(attribute.kind)}`;
      heading.append(title);

      if (attribute.kind === "number") {
        const override = instance.overrides?.[attribute.id] as { value?: number } | undefined;
        section.append(heading, numberControl(
          `${attribute.name}${override?.value === undefined ? " (inherited)" : ""}`,
          attribute.number,
          override?.value ?? attribute.number.value,
          (value) => commit(() => {
            (ensurePrefabOverride(instance, attribute.id) as { value?: number }).value = value;
          })
        ));
        section.append(clearAttributeOverrideButton(instance, attribute.id, override?.value !== undefined));
        stack.append(section);
        continue;
      }

      const attributeId = prefabAttributeId(instance.id, attribute.id);
      const hasOverride = instance.overrides?.[attribute.id] !== undefined;
      if (attribute.kind === "object") {
        const object = findObject(attributeId).object;
        section.append(heading);
        appendObjectPreview(section, object);
        appendObjectControls(section, object, (patch) => api.updateObject(object.id, patch));
        const browser = document.createElement("div");
        browser.className = "scene-designer__asset-browser";
        renderAssetBrowser(browser, object, (assetId) => api.updateObject(object.id, { assetId }));
        section.append(browser);
      } else {
        const area = findArea(attributeId).area;
        const editShape = button("Edit shape");
        editShape.addEventListener("click", () => {
          selection = {
            type: "area",
            sceneId: scene.id,
            layerId: layer.id,
            areaId: attributeId
          };
          mode = modeForAreaSelection(area);
          render();
          emitSelection();
          options.onModeChange?.(mode);
        });
        heading.append(editShape);
        section.append(heading);
        if (attribute.kind === "platform" && isScenePlatform(area)) {
          appendPlatformControls(section, area, (patch) => api.updateArea(area.id, patch));
        } else {
          appendAreaControls(section, area, (patch) => api.updateArea(area.id, patch));
        }
      }
      section.append(clearAttributeOverrideButton(instance, attribute.id, hasOverride));
      stack.append(section);
    }

    const actions = document.createElement("div");
    actions.className = "scene-designer__row";
    const promote = button("Promote");
    actions.append(promote);
    promote.addEventListener("click", () => void api.promote(`Promoted "${instance.name || prefab.name}".`));
    stack.append(actions);
    elements.editor.append(stack);
  }

  function renderObjectEditor(resolved: ResolvedSceneObject): void {
    const object = resolved.object;
    const stack = document.createElement("div");
    stack.className = "scene-designer__stack";

    if (resolved.prefab && resolved.prefabInstance && resolved.prefabAttribute) {
      const inherited = document.createElement("div");
      inherited.className = "scene-designer__empty";
      inherited.textContent = `Inherited from ${resolved.prefab.name} / ${resolved.prefabAttribute.name}`;
      stack.append(inherited);
    }

    stack.append(labelWithInput("Tag", object.tag, (value) => {
      api.updateObject(object.id, { tag: value });
    }));

    appendObjectNumericControls(stack, object, (patch) => api.updateObject(object.id, patch));

    const browser = document.createElement("div");
    browser.className = "scene-designer__asset-browser";
    renderAssetBrowser(browser, object, (assetId) => api.updateObject(object.id, { assetId }));
    stack.append(browser);

    const actions = document.createElement("div");
    actions.className = "scene-designer__row";
    const promote = button("Promote");
    const duplicate = button("Duplicate");
    actions.append(promote, duplicate);
    promote.addEventListener("click", () => void api.promote(`Promoted object "${object.tag || object.id}".`));
    duplicate.addEventListener("click", () => api.duplicateSelectedObject());
    if (resolved.prefabInstance && resolved.prefabAttribute) {
      actions.append(clearAttributeOverrideButton(
        resolved.prefabInstance,
        resolved.prefabAttribute.id,
        resolved.prefabInstance.overrides?.[resolved.prefabAttribute.id] !== undefined
      ));
    }
    stack.append(actions);
    elements.editor.append(stack);
  }

  function renderAreaEditor(resolved: ResolvedSceneArea, selectedTileCount?: number): void {
    const area = resolved.area;
    const stack = document.createElement("div");
    stack.className = "scene-designer__stack";
    if (resolved.prefab && resolved.prefabAttribute) {
      const inherited = document.createElement("div");
      inherited.className = "scene-designer__empty";
      inherited.textContent = `Inherited from ${resolved.prefab.name} / ${resolved.prefabAttribute.name}`;
      stack.append(inherited);
    }
    stack.append(labelWithInput("Tag", area.tag, (value) => {
      api.updateArea(area.id, { tag: value });
    }));

    if (selectedTileCount !== undefined) {
      const tileSelection = document.createElement("div");
      tileSelection.className = "scene-designer__empty";
      tileSelection.textContent = `${selectedTileCount} tile${selectedTileCount === 1 ? "" : "s"} selected`;
      stack.append(tileSelection);
    }

    const info = document.createElement("div");
    info.className = "scene-designer__empty";
    info.textContent = area.closed
      ? `${area.vertices.length} vertices`
      : "Click the canvas to finish this area.";
    stack.append(info);

    if (isScenePlatform(area)) {
      appendPlatformPaintControls(stack, area, (patch) => api.updateArea(area.id, patch));
    }

    const actions = document.createElement("div");
    actions.className = "scene-designer__row";
    const draw = button(area.closed ? "Edit shape" : "Drawing");
    const promote = button("Promote");
    actions.append(draw, promote);
    draw.disabled = !area.closed;
    draw.addEventListener("click", () => {
      mode = "area-draw";
      options.onModeChange?.(mode);
      setStatus("Area draw mode is active.", "info");
    });
    promote.addEventListener("click", () => void api.promote(`Promoted area "${area.tag || area.id}".`));
    if (resolved.prefabInstance && resolved.prefabAttribute) {
      actions.append(clearAttributeOverrideButton(
        resolved.prefabInstance,
        resolved.prefabAttribute.id,
        resolved.prefabInstance.overrides?.[resolved.prefabAttribute.id] !== undefined
      ));
    }
    stack.append(actions);
    elements.editor.append(stack);
  }

  function appendObjectControls(
    container: HTMLElement,
    object: SceneObject,
    onPatch: (patch: Partial<SceneObject>) => void
  ): void {
    container.append(labelWithInput("Tag", object.tag, (value) => {
      onPatch({ tag: value });
    }));
    appendObjectNumericControls(container, object, onPatch);
  }

  function appendObjectPreview(container: HTMLElement, object: SceneObject): void {
    appendAssetPreview(container, object);
  }

  function appendAssetPreview(container: HTMLElement, target: { assetId: string }): void {
    const preview = document.createElement("div");
    preview.className = "scene-designer__asset-preview";
    const url = graphicAssetPreviewUrl(options.aiAssets, target.assetId, {
      baseUrl: options.assetBaseUrl,
      targetId: options.assetTargetId
    });

    if (url) {
      const image = document.createElement("img");
      image.src = url;
      image.alt = readableName(target.assetId);
      preview.append(image);
    } else {
      const empty = document.createElement("div");
      empty.className = "scene-designer__empty";
      empty.textContent = "No image preview available.";
      preview.append(empty);
    }

    container.append(preview);
  }

  function appendObjectNumericControls(
    container: HTMLElement,
    object: SceneObject,
    onPatch: (patch: Partial<SceneObject>) => void
  ): void {
    const grid = document.createElement("div");
    grid.className = "scene-designer__field-grid";
    const numericFields: Array<[string, keyof SceneObject, number, number?]> = [
      ["X", "x", object.x],
      ["Y", "y", object.y],
      ["Scale X", "scaleX", object.scaleX],
      ["Scale Y", "scaleY", object.scaleY],
      ["Rotate", "rotation", object.rotation],
      ["Anchor X", "anchorX", object.anchorX, 1],
      ["Anchor Y", "anchorY", object.anchorY, 1]
    ];

    for (const [label, key, value, max] of numericFields) {
      grid.append(labelWithInput(label, String(value), (nextValue) => {
        const numericValue = Number(nextValue);
        if (!Number.isFinite(numericValue)) return;
        onPatch({
          [key]: max === undefined
            ? numericValue
            : Math.max(0, Math.min(max, numericValue))
        } as Partial<SceneObject>);
      }, "number", max === 1 ? "0.01" : "1", max));
    }

    container.append(grid);
  }

  function appendAreaControls(
    container: HTMLElement,
    area: SceneArea,
    onPatch: (patch: Partial<SceneArea>) => void
  ): void {
    container.append(labelWithInput("Tag", area.tag, (value) => {
      onPatch({ tag: value });
    }));
    const info = document.createElement("div");
    info.className = "scene-designer__empty";
    info.textContent = area.closed
      ? `${area.vertices.length} vertices`
      : "Area starts open until vertices are drawn.";
    container.append(info);
  }

  function appendPlatformControls(
    container: HTMLElement,
    platform: ScenePlatform,
    onPatch: (patch: Partial<ScenePlatform>) => void,
    tileEditingEnabled = true
  ): void {
    appendAreaControls(container, platform, onPatch);
    appendPlatformPaintControls(container, platform, onPatch, tileEditingEnabled);
  }

  function appendPlatformPaintControls(
    container: HTMLElement,
    platform: ScenePlatform,
    onPatch: (patch: Partial<ScenePlatform>) => void,
    tileEditingEnabled = true
  ): void {
    appendAssetPreview(container, platform);

    const paintMode = document.createElement("label");
    paintMode.className = "scene-designer__label";
    const paintModeText = document.createElement("span");
    paintModeText.textContent = "Paint";
    const paintModeSelect = document.createElement("select");
    paintModeSelect.className = "scene-designer__select";
    const tileSets = tileSetDefinitions();
    for (const [value, label] of [["tile", "Tile"], ["fit", "Fit"], ["tilemap", "Tile map"]] as const) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.disabled = value === "tilemap" && tileSets.length === 0;
      paintModeSelect.append(option);
    }
    paintModeSelect.value = platform.paint.mode;
    paintModeSelect.addEventListener("change", () => {
      if (paintModeSelect.value === "fit") {
        onPatch({ paint: { mode: "fit" } });
        return;
      }

      if (paintModeSelect.value === "tile") {
        onPatch({
          paint: {
            mode: "tile",
            mirrorX: platform.paint.mode === "tile" ? Boolean(platform.paint.mirrorX) : false,
            mirrorY: platform.paint.mode === "tile" ? Boolean(platform.paint.mirrorY) : false,
            rotation: platform.paint.mode === "tile" ? Number(platform.paint.rotation ?? 0) : 0
          }
        });
        return;
      }

      const tileSet = tileSetForAsset(platform.assetId) ?? tileSets[0];
      if (!tileSet) {
        paintModeSelect.value = platform.paint.mode;
        return;
      }

      const origin = areaMinimumPoint(platform);
      activeTileSetId = tileSet.id;
      activeTileId = tileIdForSet(tileSet, activeTileId);
      if (!isTileEditorMode(mode)) {
        mode = "tile-brush";
        options.onModeChange?.(mode);
      }
      onPatch({
        assetId: tileSet.assetId,
        paint: {
          mode: "tilemap",
          tileSetId: tileSet.id,
          originX: origin.x,
          originY: origin.y,
          cells: []
        }
      });
    });
    paintMode.append(paintModeText, paintModeSelect);
    container.append(paintMode);

    if (platform.paint.mode === "tilemap") {
      appendTileMapControls(
        container,
        platform,
        platform.paint,
        tileSets,
        tileEditingEnabled
      );
      return;
    }

    const browser = document.createElement("div");
    browser.className = "scene-designer__asset-browser";
    renderAssetBrowser(browser, platform, (assetId) => {
      onPatch({ assetId });
    });
    container.append(browser);

    if (platform.paint.mode !== "tile") return;

    container.append(labelWithInput(
      "Tile rotation (deg)",
      String(platform.paint.rotation ?? 0),
      (value) => {
        const rotation = Number(value);
        if (Number.isFinite(rotation)) {
          onPatch({ paint: { ...platform.paint, mode: "tile", rotation } });
        }
      },
      "number",
      "1"
    ));

    const mirrorRow = document.createElement("div");
    mirrorRow.className = "scene-designer__row";
    mirrorRow.append(
      labelWithCheckbox("Mirror horizontally", Boolean(platform.paint.mirrorX), (mirrorX) => {
        onPatch({ paint: { ...platform.paint, mode: "tile", mirrorX } });
      }),
      labelWithCheckbox("Mirror vertically", Boolean(platform.paint.mirrorY), (mirrorY) => {
        onPatch({ paint: { ...platform.paint, mode: "tile", mirrorY } });
      })
    );
    container.append(mirrorRow);
  }

  function appendTileMapControls(
    container: HTMLElement,
    platform: ScenePlatform,
    paint: ScenePlatformTileMapPaint,
    tileSets: SceneTileSetDefinition[],
    tileEditingEnabled: boolean
  ): void {
    const defaultTileSet = manifest.tileSets?.[paint.tileSetId];
    if (!defaultTileSet) {
      const empty = document.createElement("div");
      empty.className = "scene-designer__empty";
      empty.textContent = "This tile map references a missing tile set.";
      container.append(empty);
      return;
    }

    if (tileEditingEnabled) {
      const compatibleTileSets = tileSets.filter((tileSet) => (
        tileSet.tileWidth === defaultTileSet.tileWidth
        && tileSet.tileHeight === defaultTileSet.tileHeight
      ));
      const activeBrushTileSet = activeTileSetId ? manifest.tileSets?.[activeTileSetId] : undefined;
      const brushTileSet = activeBrushTileSet
        && compatibleTileSets.some((tileSet) => tileSet.id === activeBrushTileSet.id)
        ? activeBrushTileSet
        : defaultTileSet;
      activeTileSetId = brushTileSet.id;
      activeTileId = tileIdForSet(brushTileSet, activeTileId);

      const tileSetLabel = document.createElement("label");
      tileSetLabel.className = "scene-designer__label";
      const tileSetText = document.createElement("span");
      tileSetText.textContent = "Brush tile set";
      const tileSetSelect = document.createElement("select");
      tileSetSelect.className = "scene-designer__select";
      for (const tileSet of compatibleTileSets) {
        const option = document.createElement("option");
        option.value = tileSet.id;
        option.textContent = `${tileSet.name} (${tileSet.tileWidth}×${tileSet.tileHeight})`;
        tileSetSelect.append(option);
      }
      tileSetSelect.value = brushTileSet.id;
      tileSetSelect.addEventListener("change", () => {
        const tileSet = manifest.tileSets?.[tileSetSelect.value];
        if (!tileSet) return;
        const tileId = tileIdForSet(tileSet, activeTileId);
        if (!tileId) return;
        api.setActiveTile(tileSet.id, tileId);
      });
      tileSetLabel.append(tileSetText, tileSetSelect);
      container.append(tileSetLabel);

      appendTileToolbar(container);
      appendTilePalette(container, brushTileSet);
    } else {
      const notice = document.createElement("div");
      notice.className = "scene-designer__empty";
      notice.textContent = "Tile painting is available on prefab instances in a scene.";
      container.append(notice);
    }

    const summary = document.createElement("div");
    summary.className = "scene-designer__tile-summary";
    summary.textContent = `${paint.cells.length} painted tile${paint.cells.length === 1 ? "" : "s"} · origin ${paint.originX}, ${paint.originY}`;
    container.append(summary);

    if (platform.assetId !== defaultTileSet.assetId) {
      const warning = document.createElement("div");
      warning.className = "scene-designer__empty";
      warning.textContent = "The tile map asset is out of sync with its default tile set.";
      container.append(warning);
    }
  }

  function appendTileToolbar(container: HTMLElement): void {
    const toolbar = document.createElement("div");
    toolbar.className = "scene-designer__tile-toolbar";
    toolbar.setAttribute("role", "toolbar");
    toolbar.setAttribute("aria-label", "Tile map tools");

    const tools: Array<[SceneDesignerMode, string]> = [
      ["select", "Area"],
      ["tile-select", "Select"],
      ["tile-brush", "Brush"],
      ["tile-erase", "Eraser"],
      ["tile-pick", "Picker"]
    ];
    for (const [toolMode, label] of tools) {
      const tool = button(label, "scene-designer__button scene-designer__tile-tool");
      tool.setAttribute("aria-pressed", String(mode === toolMode));
      tool.addEventListener("click", () => api.setMode(toolMode));
      toolbar.append(tool);
    }

    container.append(toolbar);
  }

  function appendTilePalette(container: HTMLElement, tileSet: SceneTileSetDefinition): void {
    const section = document.createElement("div");
    section.className = "scene-designer__tile-palette-section";
    const heading = document.createElement("div");
    heading.className = "scene-designer__subhead";
    heading.textContent = "Tiles";
    const palette = document.createElement("div");
    palette.className = "scene-designer__tile-palette";
    palette.setAttribute("role", "listbox");
    palette.setAttribute("aria-label", `${tileSet.name} tiles`);

    const previewUrl = graphicAssetPreviewUrl(options.aiAssets, tileSet.assetId, {
      baseUrl: options.assetBaseUrl,
      targetId: options.assetTargetId
    });
    const tiles = sortedTiles(tileSet);
    for (const tile of tiles) {
      const tileButton = button("", "scene-designer__tile-option");
      tileButton.setAttribute("role", "option");
      tileButton.setAttribute("aria-label", tile.name);
      tileButton.setAttribute("aria-selected", String(tile.id === activeTileId));
      tileButton.title = tile.animation ? `${tile.name} · animated` : tile.name;

      const swatch = document.createElement("span");
      swatch.className = "scene-designer__tile-swatch";
      swatch.style.aspectRatio = `${tileSet.tileWidth} / ${tileSet.tileHeight}`;
      if (previewUrl) applyTileSwatch(swatch, previewUrl, tileSet, tile);

      const label = document.createElement("span");
      label.className = "scene-designer__tile-name";
      label.textContent = tile.animation ? `${tile.name} ▶` : tile.name;
      tileButton.append(swatch, label);
      tileButton.addEventListener("click", () => api.setActiveTile(tileSet.id, tile.id));
      palette.append(tileButton);
    }

    if (!tiles.length) {
      const empty = document.createElement("div");
      empty.className = "scene-designer__empty";
      empty.textContent = "No tiles are defined in this tile set.";
      palette.append(empty);
    }

    section.append(heading, palette);
    container.append(section);
  }

  function applyTileSwatch(
    swatch: HTMLElement,
    previewUrl: string,
    tileSet: SceneTileSetDefinition,
    tile: SceneTileDefinition
  ): void {
    const column = tile.frame % tileSet.columns;
    const row = Math.floor(tile.frame / tileSet.columns);
    const asset = graphicAssetForTarget(
      options.aiAssets,
      tileSet.assetId,
      options.assetTargetId
    );
    const tileset = asset?.kind === "tileset" ? asset.tileset : undefined;
    const margin = tileset?.margin ?? 0;
    const spacing = tileset?.spacing ?? 0;
    const sheetWidth = asset?.dimensions?.width
      ?? margin * 2 + tileSet.columns * tileSet.tileWidth
        + Math.max(0, tileSet.columns - 1) * spacing;
    const sheetHeight = asset?.dimensions?.height
      ?? margin * 2 + tileSet.rows * tileSet.tileHeight
        + Math.max(0, tileSet.rows - 1) * spacing;
    const sourceX = margin + column * (tileSet.tileWidth + spacing);
    const sourceY = margin + row * (tileSet.tileHeight + spacing);
    swatch.style.backgroundImage = `url(${JSON.stringify(previewUrl)})`;
    swatch.style.backgroundSize = `${sheetWidth / tileSet.tileWidth * 100}% ${sheetHeight / tileSet.tileHeight * 100}%`;
    swatch.style.backgroundPosition = `${cropBackgroundPosition(sourceX, sheetWidth, tileSet.tileWidth)}% ${cropBackgroundPosition(sourceY, sheetHeight, tileSet.tileHeight)}%`;
  }

  function renderAssetBrowser(
    container: HTMLElement,
    object: { id: string; assetId: string },
    onAssetSelect: (assetId: string) => void
  ): void {
    const assetIds = graphicAssetIds(options.aiAssets);
    const currentPath = assetPathByObject.get(object.id) ?? assetFolderPath(options.aiAssets, object.assetId);
    const folders = new Map<string, string[]>();
    const assetsInPath: string[] = [];

    for (const assetId of assetIds) {
      const path = assetFolderPath(options.aiAssets, assetId);

      if (samePath(path.slice(0, currentPath.length), currentPath)) {
        const next = path[currentPath.length];
        if (next) {
          folders.set(next, [...currentPath, next]);
        } else {
          assetsInPath.push(assetId);
        }
      }
    }

    container.innerHTML = "";
    const breadcrumbs = document.createElement("div");
    breadcrumbs.className = "scene-designer__asset-breadcrumbs";
    breadcrumbs.append(assetChip("Assets", [], object));
    currentPath.forEach((part, index) => {
      breadcrumbs.append(assetChip(part, currentPath.slice(0, index + 1), object));
    });

    const list = document.createElement("div");
    list.className = "scene-designer__asset-list";
    for (const [folder, path] of [...folders].sort(([a], [b]) => a.localeCompare(b))) {
      const chip = assetChip(`${folder}/`, path, object);
      list.append(chip);
    }
    for (const assetId of assetsInPath.sort((a, b) => a.localeCompare(b))) {
      const chip = button(readableName(assetId), "scene-designer__asset-chip");
      chip.setAttribute("aria-selected", String(assetId === object.assetId));
      chip.addEventListener("click", () => {
        onAssetSelect(assetId);
      });
      list.append(chip);
    }

    if (!folders.size && !assetsInPath.length) {
      const empty = document.createElement("div");
      empty.className = "scene-designer__empty";
      empty.textContent = "No graphic assets in this folder.";
      list.append(empty);
    }

    container.append(breadcrumbs, list);
  }

  function assetChip(label: string, path: string[], object: { id: string }): HTMLButtonElement {
    const chip = button(label, "scene-designer__asset-chip");
    chip.addEventListener("click", () => {
      assetPathByObject.set(object.id, path);
      render();
    });
    return chip;
  }

  function labelWithInput(
    label: string,
    value: string,
    onChange: (value: string) => void,
    type = "text",
    step?: string,
    max?: number
  ): HTMLLabelElement {
    const wrapper = document.createElement("label");
    wrapper.className = "scene-designer__label";
    const text = document.createElement("span");
    text.textContent = label;
    const field = input(value);
    field.type = type;
    if (step) field.step = step;
    if (max !== undefined) field.max = String(max);
    field.addEventListener("change", () => onChange(field.value));
    wrapper.append(text, field);
    return wrapper;
  }

  function labelWithCheckbox(
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void
  ): HTMLLabelElement {
    const wrapper = document.createElement("label");
    wrapper.className = "scene-designer__label";
    const field = document.createElement("input");
    field.type = "checkbox";
    field.checked = checked;
    field.addEventListener("change", () => onChange(field.checked));
    const text = document.createElement("span");
    text.textContent = label;
    wrapper.append(field, text);
    return wrapper;
  }

  function commit(mutator: () => void, history = true): void {
    const before = history ? cloneSceneManifest(manifest) : undefined;
    mutator();
    assertSceneManifest(manifest);
    if (before) {
      past.push(before);
      if (past.length > MAX_HISTORY_ENTRIES) {
        past.splice(0, past.length - MAX_HISTORY_ENTRIES);
      }
      future.length = 0;
    }
    normalizeSelection();
    render();
    emitChange();
  }

  function normalizeSelection(): void {
    if (!manifest.scenes[selectedSceneId]) {
      selectedSceneId = Object.keys(manifest.scenes)[0] ?? "";
    }

    if (selectedPrefabId && !manifest.prefabs?.[selectedPrefabId]) {
      selectedPrefabId = Object.keys(manifest.prefabs ?? {})[0] ?? "";
    }

    if (!selection || !selectedSceneId) return;
    const prefabId = prefabIdFromSelection(selection);
    if (prefabId && !manifest.prefabs?.[prefabId]) {
      selection = selectedPrefabId
        ? { type: "prefab-definition", prefabId: selectedPrefabId }
        : { type: "scene", sceneId: selectedSceneId };
      return;
    }

    if (selection.type === "prefab-area") {
      if (!findPrefabAreaDefault(prefabAttributeId(selection.prefabId, selection.attributeId))) {
        selection = { type: "prefab-definition", prefabId: selection.prefabId };
      }
      return;
    }

    const prefabVertexSelection = selection;
    if (prefabVertexSelection.type === "prefab-vertex") {
      const area = findPrefabAreaDefault(
        prefabAttributeId(prefabVertexSelection.prefabId, prefabVertexSelection.attributeId)
      );
      const defaults = area ? areaDefaultsForAttribute(area.attribute) : undefined;
      if (!defaults || !defaults.vertices.some((vertex) => vertex.id === prefabVertexSelection.vertexId)) {
        selection = {
          type: "prefab-area",
          prefabId: prefabVertexSelection.prefabId,
          attributeId: prefabVertexSelection.attributeId
        };
      }
      return;
    }

    if (selection.type === "prefab-definition") return;

    const sceneId = sceneIdFromSelection(selection);
    if (!sceneId) return;
    const scene = manifest.scenes[sceneId];
    if (!scene) {
      selection = { type: "scene", sceneId: selectedSceneId };
      return;
    }

    const currentSelection = selection;

    switch (currentSelection.type) {
      case "scene":
        break;
      case "layer":
        if (!scene.layers.some((layer) => layer.id === currentSelection.layerId)) {
          selection = { type: "scene", sceneId: scene.id };
        }
        break;
      case "prefab":
        if (!scene.layers.some((layer) => (layer.prefabs ?? []).some((instance) => instance.id === currentSelection.instanceId))) {
          selection = { type: "scene", sceneId: scene.id };
        }
        break;
      case "object":
        if (!canResolveObject(currentSelection.objectId)) {
          selection = { type: "scene", sceneId: scene.id };
        }
        break;
      case "objects": {
        const objectIds = currentSelection.objectIds.filter((objectId, index, ids) => (
          ids.indexOf(objectId) === index && canResolveObject(objectId)
        ));
        if (objectIds.length === 0) {
          selection = { type: "scene", sceneId: scene.id };
        } else if (objectIds.length === 1) {
          const resolved = findObject(objectIds[0]);
          selection = {
            type: "object",
            sceneId: scene.id,
            layerId: resolved.layer.id,
            objectId: objectIds[0]
          };
        } else {
          selection = { ...currentSelection, objectIds };
        }
        break;
      }
      case "area":
      case "vertex":
        if (!canResolveArea(currentSelection.areaId)) {
          selection = { type: "scene", sceneId: scene.id };
        }
        break;
      case "tiles": {
        if (!canResolveArea(currentSelection.areaId)) {
          selection = { type: "scene", sceneId: scene.id };
          break;
        }
        const area = findArea(currentSelection.areaId).area;
        if (!isScenePlatform(area) || area.paint.mode !== "tilemap") {
          selection = {
            type: "area",
            sceneId: scene.id,
            layerId: currentSelection.layerId,
            areaId: currentSelection.areaId
          };
          break;
        }
        const availableCellIds = new Set(area.paint.cells.map((cell) => cell.id));
        const cellIds = currentSelection.cellIds.filter((cellId, index, ids) => (
          ids.indexOf(cellId) === index && availableCellIds.has(cellId)
        ));
        selection = cellIds.length > 0
          ? { ...currentSelection, cellIds }
          : {
              type: "area",
              sceneId: scene.id,
              layerId: currentSelection.layerId,
              areaId: currentSelection.areaId
            };
        break;
      }
    }
  }

  function findObject(objectId: string): ResolvedSceneObject {
    return resolveSceneObject(manifest, selectedSceneId, objectId);
  }

  function applyObjectPatch(objectId: string, patch: Partial<SceneObject>): void {
    const resolved = findObject(objectId);
    if (resolved.prefabInstance && resolved.prefabAttribute) {
      Object.assign(
        ensurePrefabOverride(resolved.prefabInstance, resolved.prefabAttribute.id),
        withoutId(sanitizeObjectPatch(patch))
      );
    } else {
      Object.assign(resolved.object, sanitizeObjectPatch(patch));
    }
  }

  function findArea(areaId: string): ResolvedSceneArea {
    return resolveSceneArea(manifest, selectedSceneId, areaId);
  }

  function findPrefabInstance(instanceId: string): {
    scene: SceneDefinition;
    layer: SceneLayer;
    prefab: ScenePrefabDefinition;
    instance: ScenePrefabInstance;
  } {
    const scene = getScene(manifest, selectedSceneId);
    for (const layer of scene.layers) {
      const instance = (layer.prefabs ?? []).find((candidate) => candidate.id === instanceId);
      const prefab = instance ? manifest.prefabs?.[instance.prefabId] : undefined;
      if (instance && prefab) return { scene, layer, prefab, instance };
    }
    throw new Error(`Unknown prefab instance "${instanceId}".`);
  }

  function mutableAreaForEdit(areaId: string): SceneArea | SceneAreaDefaults | ScenePlatformDefaults | undefined {
    const prefabArea = findPrefabAreaDefault(areaId);
    if (prefabArea) {
      return areaDefaultsForAttribute(prefabArea.attribute);
    }

    const resolved = findArea(areaId);
    if (!resolved.prefabInstance || !resolved.prefabAttribute) {
      return resolved.area;
    }

    const override = ensurePrefabOverride(
      resolved.prefabInstance,
      resolved.prefabAttribute.id
    ) as Partial<SceneAreaDefaults | ScenePlatformDefaults>;
    override.tag ??= resolved.area.tag;
    override.visible ??= resolved.area.visible;
    override.locked ??= resolved.area.locked;
    override.closed ??= resolved.area.closed;
    override.vertices ??= structuredClone(resolved.area.vertices);
    if (isScenePlatform(resolved.area)) {
      const platformOverride = override as Partial<ScenePlatformDefaults>;
      platformOverride.assetId ??= resolved.area.assetId;
      platformOverride.paint ??= structuredClone(resolved.area.paint);
    }
    const mutable = override as SceneArea;
    mutable.id = resolved.area.id;
    return mutable;
  }

  function canResolveObject(objectId: string): boolean {
    try {
      findObject(objectId);
      return true;
    } catch {
      return false;
    }
  }

  function canResolveArea(areaId: string): boolean {
    try {
      findArea(areaId);
      return true;
    } catch {
      return Boolean(findPrefabAreaDefault(areaId));
    }
  }

  function findPrefabAreaDefault(areaId: string): {
    prefab: ScenePrefabDefinition;
    attribute: ScenePrefabAreaLikeAttribute;
  } | undefined {
    for (const prefab of Object.values(manifest.prefabs ?? {})) {
      for (const attribute of prefab.attributes) {
        if (!isAreaLikeAttribute(attribute)) continue;
        if (prefabAttributeId(prefab.id, attribute.id) === areaId) {
          return { prefab, attribute };
        }
      }
    }

    return undefined;
  }

  function emitChange(): void {
    options.onManifestChange?.(cloneSceneManifest(manifest));
  }

  function emitSelection(): void {
    options.onSelectionChange?.(selection ? { ...selection } as SceneSelection : undefined);
  }

  function emitSceneChange(): void {
    if (!selectedSceneId || !manifest.scenes[selectedSceneId]) return;
    options.onSceneChange?.(selectedSceneId, manifest.scenes[selectedSceneId]);
  }

  function setOpen(view: SceneDesignerOpenView): void {
    if (view === "scenes") {
      sceneDockPanel.open();
    } else if (view === "prefabs") {
      prefabDockPanel?.open();
    } else if (sceneDockPanel.isOpen()) {
      sceneDockPanel.close();
    } else if (prefabDockPanel?.isOpen()) {
      prefabDockPanel.close();
    }
  }

  function openView(): SceneDesignerOpenView {
    if (sceneDockPanel.isOpen()) return "scenes";
    if (prefabDockPanel?.isOpen()) return "prefabs";
    return false;
  }

  function syncDockOpenState(): void {
    const previousOpen = elements.root.dataset.open !== "false";
    const view = openView();
    elements.root.dataset.open = view === false ? "false" : view;
    elements.toggle.setAttribute("aria-expanded", String(view === "scenes"));
    elements.prefabToggle.setAttribute("aria-expanded", String(view === "prefabs"));
    if (previousOpen !== (view !== false)) {
      options.onOpenChange?.(view !== false);
    }
  }

  function setStatus(message: string, tone: StatusTone): void {
    elements.status.textContent = message;
    elements.status.dataset.tone = tone;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!api.isOpen() || isEditableElement(event.target)) return;

    const isModifier = event.metaKey || event.ctrlKey;
    if (!isModifier) return;
    const key = event.key.toLowerCase();

    if (key === "z" && !event.shiftKey) {
      event.preventDefault();
      api.undo();
    } else if (key === "y" || (key === "z" && event.shiftKey)) {
      event.preventDefault();
      api.redo();
    } else if (key === "d") {
      event.preventDefault();
      api.duplicateSelectedObject();
    }
  }

  function uniqueSceneName(base: string): string {
    const names = new Set(Object.values(manifest.scenes).map((scene) => scene.name));
    let candidate = base;
    let index = 2;
    while (names.has(candidate)) {
      candidate = `${base} ${index}`;
      index += 1;
    }
    return candidate;
  }

  function uniqueLayerName(scene: SceneDefinition, base: string): string {
    const names = new Set(scene.layers.map((layer) => layer.name));
    let candidate = base;
    let index = 2;
    while (names.has(candidate)) {
      candidate = `${base} ${index}`;
      index += 1;
    }
    return candidate;
  }

  function prefabDefinitions(): ScenePrefabDefinition[] {
    return Object.values(manifest.prefabs ?? {}).sort((a, b) => a.name.localeCompare(b.name));
  }

  function tileSetDefinitions(): SceneTileSetDefinition[] {
    return Object.values(manifest.tileSets ?? {}).sort((a, b) => (
      a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
    ));
  }

  function tileSetForAsset(assetId: string): SceneTileSetDefinition | undefined {
    return tileSetDefinitions().find((tileSet) => tileSet.assetId === assetId);
  }

  function normalizeActiveTile(): void {
    const activeTileSet = activeTileSetId ? manifest.tileSets?.[activeTileSetId] : undefined;
    if (activeTileSet && activeTileId && activeTileSet.tiles[activeTileId]) return;

    const firstTileSet = firstManifestTileSet(manifest);
    activeTileSetId = firstTileSet?.id;
    activeTileId = firstTileId(firstTileSet);
  }

  function isAreaLikeAttribute(
    attribute: ScenePrefabDefinition["attributes"][number]
  ): attribute is ScenePrefabAreaLikeAttribute {
    return attribute.kind === "area" || attribute.kind === "platform";
  }

  function areaDefaultsForAttribute(attribute: ScenePrefabAreaLikeAttribute): SceneAreaDefaults | ScenePlatformDefaults {
    return attribute.kind === "platform" ? attribute.platform : attribute.area;
  }

  function attributeKindLabel(kind: ScenePrefabDefinition["attributes"][number]["kind"]): string {
    switch (kind) {
      case "object":
        return "object";
      case "area":
        return "area";
      case "platform":
        return "platform";
      case "number":
        return "number";
    }
  }

  function numberControl(
    label: string,
    defaults: ScenePrefabNumberDefaults,
    value: number,
    onChange: (value: number) => void
  ): HTMLLabelElement {
    const suffixes: Partial<Record<NonNullable<ScenePrefabNumberDefaults["unit"]>, string>> = {
      seconds: "s",
      percent: "%",
      "pixels-per-second": "px/s",
      multiplier: "x"
    };
    const suffix = defaults.unit ? suffixes[defaults.unit] : undefined;
    const wrapper = document.createElement("label");
    wrapper.className = "scene-designer__label";
    const text = document.createElement("span");
    text.textContent = suffix ? `${label} (${suffix})` : label;
    const field = input(String(value));
    field.type = "number";
    if (defaults.min !== undefined) field.min = String(defaults.min);
    if (defaults.max !== undefined) field.max = String(defaults.max);
    field.step = String(defaults.step ?? 1);
    field.addEventListener("change", () => {
      const parsed = Number(field.value);
      if (!Number.isFinite(parsed)) {
        field.value = String(value);
        return;
      }
      onChange(Math.min(defaults.max ?? Infinity, Math.max(defaults.min ?? -Infinity, parsed)));
    });
    wrapper.append(text, field);
    return wrapper;
  }

  function clearAttributeOverrideButton(
    instance: ScenePrefabInstance,
    attributeId: string,
    hasOverride: boolean
  ): HTMLButtonElement {
    const clear = button("Clear override");
    clear.disabled = !hasOverride;
    clear.addEventListener("mousedown", (event) => event.preventDefault());
    clear.addEventListener("click", () => commit(() => {
      if (instance.overrides) delete instance.overrides[attributeId];
    }));
    return clear;
  }

  function isScenePlatform(area: SceneArea): area is ScenePlatform;
  function isScenePlatform(area: SceneAreaDefaults | ScenePlatformDefaults): area is ScenePlatformDefaults;
  function isScenePlatform(
    area: SceneArea | SceneAreaDefaults | ScenePlatformDefaults
  ): area is ScenePlatform | ScenePlatformDefaults;
  function isScenePlatform(area: SceneArea | SceneAreaDefaults | ScenePlatformDefaults): boolean {
    return "assetId" in area && "paint" in area;
  }

  function modeForAreaSelection(
    area: SceneArea | SceneAreaDefaults | ScenePlatformDefaults
  ): SceneDesignerMode {
    if (area.vertices.length === 0 || !area.closed) return "area-draw";
    if (!isScenePlatform(area) || area.paint.mode !== "tilemap") return "select";
    return isTileEditorMode(mode) ? mode : "tile-select";
  }

  function selectPrefabDefinition(prefabId: string): void {
    const prefab = manifest.prefabs?.[prefabId] ?? prefabDefinitions()[0];
    if (!prefab) return;

    selectedPrefabId = prefab.id;
    const firstArea = prefab.attributes.find(isAreaLikeAttribute);
    if (firstArea) {
      const defaults = areaDefaultsForAttribute(firstArea);
      selection = {
        type: "prefab-area",
        prefabId: prefab.id,
        attributeId: firstArea.id
      };
      mode = modeForAreaSelection(defaults);
    } else {
      selection = {
        type: "prefab-definition",
        prefabId: prefab.id
      };
      mode = "select";
    }

    render();
    emitSelection();
    options.onModeChange?.(mode);
  }

  function selectPrefabArea(prefabId: string, attributeId: string): void {
    const prefab = manifest.prefabs?.[prefabId];
    const attribute = prefab?.attributes.find((candidate): candidate is ScenePrefabAreaLikeAttribute => (
      candidate.id === attributeId && isAreaLikeAttribute(candidate)
    ));
    if (!prefab || !attribute) return;

    selectedPrefabId = prefabId;
    const defaults = areaDefaultsForAttribute(attribute);
    selection = {
      type: "prefab-area",
      prefabId,
      attributeId
    };
    mode = modeForAreaSelection(defaults);
    render();
    emitSelection();
    options.onModeChange?.(mode);
  }

  function sceneIdFromSelection(nextSelection: SceneSelection | undefined): string | undefined {
    if (!nextSelection) return undefined;
    switch (nextSelection.type) {
      case "scene":
      case "layer":
      case "prefab":
      case "object":
      case "objects":
      case "area":
      case "vertex":
      case "tiles":
        return nextSelection.sceneId;
      case "prefab-definition":
      case "prefab-area":
      case "prefab-vertex":
        return undefined;
    }
  }

  function selectionLayerId(nextSelection: SceneSelection | undefined): string | undefined {
    if (!nextSelection) return undefined;
    switch (nextSelection.type) {
      case "layer":
      case "prefab":
      case "object":
      case "area":
      case "vertex":
      case "tiles":
        return nextSelection.layerId;
      case "objects": {
        const layerIds = new Set<string>();
        for (const objectId of nextSelection.objectIds) {
          try {
            layerIds.add(findObject(objectId).layer.id);
          } catch {
            return undefined;
          }
        }
        return layerIds.size === 1 ? [...layerIds][0] : undefined;
      }
      case "scene":
      case "prefab-definition":
      case "prefab-area":
      case "prefab-vertex":
        return undefined;
    }
  }

  function prefabIdFromSelection(nextSelection: SceneSelection | undefined): string | undefined {
    if (!nextSelection) return undefined;
    switch (nextSelection.type) {
      case "prefab-definition":
      case "prefab-area":
      case "prefab-vertex":
        return nextSelection.prefabId;
      case "scene":
      case "layer":
      case "prefab":
      case "object":
      case "objects":
      case "area":
      case "vertex":
      case "tiles":
        return undefined;
    }
  }

  function uniquePrefabInstanceName(scene: SceneDefinition, base: string): string {
    const names = new Set(scene.layers.flatMap((layer) => (layer.prefabs ?? []).map((instance) => instance.name)).filter(Boolean));
    let candidate = base;
    let index = 2;
    while (names.has(candidate)) {
      candidate = `${base} ${index}`;
      index += 1;
    }
    return candidate;
  }

  function uniquePrefabInstanceId(layer: SceneLayer, base: string): string {
    const ids = new Set((layer.prefabs ?? []).map((instance) => instance.id));
    let candidate = `${base}-copy`;
    let index = 2;
    while (ids.has(candidate)) {
      candidate = `${base}-copy-${index}`;
      index += 1;
    }
    return candidate;
  }

  function isPrefabInstanceSelected(instanceId: string): boolean {
    return selectionBelongsToPrefabInstance(instanceId);
  }

  function isObjectSelected(objectId: string): boolean {
    if (!selection) return false;
    if (selection.type === "object") return selection.objectId === objectId;
    if (selection.type === "objects") return selection.objectIds.includes(objectId);
    return false;
  }

  function selectionTouchesLayer(nextSelection: SceneSelection | undefined, layerId: string): boolean {
    if (!nextSelection) return false;
    if (selectionLayerId(nextSelection) === layerId) return true;
    if (nextSelection.type !== "objects") return false;
    return nextSelection.objectIds.some((objectId) => {
      try {
        return findObject(objectId).layer.id === layerId;
      } catch {
        return false;
      }
    });
  }

  function selectionBelongsToPrefabInstance(instanceId: string): boolean {
    if (!selection) return false;
    if (selection.type === "prefab") return selection.instanceId === instanceId;
    if (selection.type === "object") return prefabInstanceIdFromAttributeId(selection.objectId) === instanceId;
    if (selection.type === "objects") {
      return selection.objectIds.some((objectId) => prefabInstanceIdFromAttributeId(objectId) === instanceId);
    }
    if (selection.type === "area" || selection.type === "vertex" || selection.type === "tiles") {
      return prefabInstanceIdFromAttributeId(selection.areaId) === instanceId;
    }
    return false;
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement
    || (target instanceof HTMLElement && target.isContentEditable);
}

function button(label: string, className = "scene-designer__button"): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  return element;
}

function iconButton(label: string, title: string, danger = false): HTMLButtonElement {
  const element = button(label, `scene-designer__button scene-designer__icon-button${danger ? " scene-designer__button--danger" : ""}`);
  element.title = title;
  element.setAttribute("aria-label", title);
  return element;
}

function input(value: string): HTMLInputElement {
  const element = document.createElement("input");
  element.className = "scene-designer__input";
  element.value = value;
  return element;
}

function samePath(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((part, index) => part === b[index]);
}

function withoutId<T extends { id?: string }>(value: T): Omit<T, "id"> {
  const { id: _id, ...rest } = value;
  return rest;
}

function sanitizeObjectPatch(patch: Partial<SceneObject>): Partial<SceneObject> {
  const sanitized = { ...patch };

  if (sanitized.anchorX !== undefined) {
    sanitized.anchorX = Math.max(0, Math.min(1, sanitized.anchorX));
  }
  if (sanitized.anchorY !== undefined) {
    sanitized.anchorY = Math.max(0, Math.min(1, sanitized.anchorY));
  }

  return sanitized;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sortedTiles(tileSet: SceneTileSetDefinition): SceneTileDefinition[] {
  return Object.values(tileSet.tiles).sort((a, b) => (
    a.frame - b.frame || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  ));
}

function tileIdForSet(tileSet: SceneTileSetDefinition, preferredId: string | undefined): string | undefined {
  const tiles = sortedTiles(tileSet);
  return preferredId && tiles.some((tile) => tile.id === preferredId)
    ? preferredId
    : tiles[0]?.id;
}

function firstManifestTileSet(manifest: SceneDesignerManifest): SceneTileSetDefinition | undefined {
  return Object.values(manifest.tileSets ?? {}).sort((a, b) => (
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  )).find((tileSet) => sortedTiles(tileSet).length > 0);
}

function firstTileId(tileSet: SceneTileSetDefinition | undefined): string | undefined {
  return tileSet ? sortedTiles(tileSet)[0]?.id : undefined;
}

function areaMinimumPoint(area: SceneArea): { x: number; y: number } {
  if (!area.vertices.length) return { x: 0, y: 0 };
  return area.vertices.reduce((minimum, vertex) => ({
    x: Math.min(minimum.x, vertex.x),
    y: Math.min(minimum.y, vertex.y)
  }), {
    x: area.vertices[0].x,
    y: area.vertices[0].y
  });
}

function cropBackgroundPosition(source: number, sheetSize: number, cropSize: number): number {
  if (sheetSize <= cropSize) return 0;
  return Math.max(0, Math.min(sheetSize - cropSize, source)) / (sheetSize - cropSize) * 100;
}

function isTileEditorMode(mode: SceneDesignerMode): boolean {
  return mode === "tile-brush"
    || mode === "tile-erase"
    || mode === "tile-pick"
    || mode === "tile-select";
}
