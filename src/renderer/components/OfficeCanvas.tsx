import React, { useRef, useEffect, useCallback, useImperativeHandle, forwardRef, useState } from 'react';
import { OfficeState } from '../engine/officeState';
import { startGameLoop } from '../engine/gameLoop';
import type { EditorRenderState } from '../engine/renderer';
import { renderFrame } from '../engine/renderer';
import {
  LAYOUT_SAVE_DEBOUNCE_MS,
  TILE_SIZE,
  ZOOM_MIN,
  ZOOM_MAX,
  ZOOM_DEFAULT_DPR_FACTOR,
  ZOOM_SCROLL_THRESHOLD,
} from '../constants';
import { EditorState } from '../editor/editorState';
import {
  canPlaceFurniture,
  expandLayout,
  getWallPlacementRow,
  moveFurniture,
  paintTile,
  placeFurniture,
  removeFurniture,
  rotateFurniture,
  toggleFurnitureState,
} from '../editor/editorActions';
import type { ExpandDirection } from '../editor/editorActions';
import { EditorToolbar } from '../editor/EditorToolbar';
import { getCatalogEntry, getOrientationInGroup, isRotatable } from '../layout/furnitureCatalog';
import type { LoadedAssetData } from '../layout/furnitureCatalog';
import { api } from '../bridge';
import type { EditTool, FloorColor, OfficeLayout, TileType as TileTypeVal } from '../types';
import { TileType } from '../types';

export interface OfficeCanvasHandle {
  /** The long-lived OfficeState instance (created on mount, never replaced). */
  officeState: OfficeState | null;
  /** Select a character by agent ID (numeric). */
  selectCharacter(agentId: number | null): void;
  /** Toggle the editor mode on/off. */
  toggleEditor(): void;
  /** Whether the editor is currently active. */
  isEditorActive(): boolean;
  /** Supply loaded assets for the editor catalog. */
  setLoadedAssets(assets: LoadedAssetData): void;
}

interface OfficeCanvasProps {
  /** Called when the user clicks a character in the canvas. */
  onSelectCharacter?: (agentId: number | null) => void;
  /** Called on right-click with world tile coordinates for context menus. */
  onContextMenu?: (screenX: number, screenY: number, tileCol: number, tileRow: number) => void;
}

/** Generate a unique ID for placed furniture */
function uid(): string {
  return `f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const OfficeCanvas = forwardRef<OfficeCanvasHandle, OfficeCanvasProps>(
  function OfficeCanvas({ onSelectCharacter, onContextMenu }, ref) {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const officeStateRef = useRef<OfficeState | null>(null);
    const stopLoopRef = useRef<(() => void) | null>(null);

    // Editor state (mutable, outside React render cycle for performance)
    const editorRef = useRef(new EditorState());
    // React state mirror for toolbar re-renders
    const [editorActive, setEditorActive] = useState(false);
    const [editorTool, setEditorTool] = useState<EditTool>('select');
    const [editorTileType, setEditorTileType] = useState<TileTypeVal>(TileType.FLOOR_1);
    const [editorFurnitureType, setEditorFurnitureType] = useState('');
    const [editorFloorColor, setEditorFloorColor] = useState<FloorColor>({ h: 35, s: 30, b: 15, c: 0 });
    const [editorWallColor, setEditorWallColor] = useState<FloorColor>({ h: 240, s: 25, b: 0, c: 0 });
    const [editorWallSet, setEditorWallSet] = useState(0);
    const [selectedFurnitureUid, setSelectedFurnitureUid] = useState<string | null>(null);
    const [selectedFurnitureColor, setSelectedFurnitureColor] = useState<FloorColor | null>(null);
    const [loadedAssets, setLoadedAssets] = useState<LoadedAssetData | undefined>(undefined);
    // Force re-render counter (incremented when undo/redo changes toolbar state)
    const [, forceRender] = useState(0);

    // Context menu state for "Call Meeting" option
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

    // EditorRenderState passed to the renderer each frame
    const editorRenderRef = useRef<EditorRenderState>({
      showGrid: false,
      ghostSprite: null,
      ghostMirrored: false,
      ghostCol: -1,
      ghostRow: -1,
      ghostValid: false,
      selectedCol: 0,
      selectedRow: 0,
      selectedW: 0,
      selectedH: 0,
      hasSelection: false,
      isRotatable: false,
      deleteButtonBounds: null,
      rotateButtonBounds: null,
      showGhostBorder: false,
      ghostBorderHoverCol: -2,
      ghostBorderHoverRow: -2,
    });

    // Save debounce timer
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Camera state (mutable, outside React render cycle)
    const cameraRef = useRef({
      zoom: Math.max(ZOOM_MIN, Math.round(window.devicePixelRatio * ZOOM_DEFAULT_DPR_FACTOR)),
      panX: 0,
      panY: 0,
      /** Last frame offsets returned by renderFrame (for hit-testing) */
      offsetX: 0,
      offsetY: 0,
    });

    // Drag state
    const dragRef = useRef({
      isDragging: false,
      startX: 0,
      startY: 0,
      startPanX: 0,
      startPanY: 0,
    });

    // Scroll accumulator for integer zoom stepping
    const scrollAccRef = useRef(0);

    // Stable callback refs
    const onSelectRef = useRef(onSelectCharacter);
    onSelectRef.current = onSelectCharacter;
    const onContextRef = useRef(onContextMenu);
    onContextRef.current = onContextMenu;

    // --- Layout persistence helpers ---
    const saveLayout = useCallback((layout: OfficeLayout) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        api().saveLayout(layout).catch((err: unknown) => {
          console.error('[OfficeCanvas] Failed to save layout:', err);
        });
      }, LAYOUT_SAVE_DEBOUNCE_MS);
    }, []);

    const applyLayout = useCallback((layout: OfficeLayout, shift?: { col: number; row: number }) => {
      const os = officeStateRef.current;
      if (!os) return;
      os.rebuildFromLayout(layout, shift);
      editorRef.current.isDirty = true;
      saveLayout(layout);
    }, [saveLayout]);

    // --- Update editor render state from EditorState each frame ---
    const updateEditorRender = useCallback(() => {
      const es = editorRef.current;
      const er = editorRenderRef.current;
      const os = officeStateRef.current;

      er.showGrid = es.isEditMode;
      er.showGhostBorder = es.isEditMode;

      if (!es.isEditMode || !os) {
        er.ghostSprite = null;
        er.hasSelection = false;
        return;
      }

      // Ghost preview for furniture placement
      if (
        (es.activeTool === 'furniture_place' || es.activeTool === 'furniture_pick') &&
        es.ghostCol >= 0 &&
        es.selectedFurnitureType
      ) {
        const entry = getCatalogEntry(es.selectedFurnitureType);
        if (entry) {
          er.ghostSprite = entry.sprite;
          er.ghostCol = es.ghostCol;
          er.ghostRow = es.ghostRow;
          er.ghostValid = es.ghostValid;
          const orientInGroup = getOrientationInGroup(es.selectedFurnitureType);
          er.ghostMirrored = !!entry.mirrorSide && orientInGroup === 'left';
        } else {
          er.ghostSprite = null;
        }
      } else {
        er.ghostSprite = null;
      }

      // Selection highlight
      if (es.selectedFurnitureUid) {
        const item = os.layout.furniture.find((f) => f.uid === es.selectedFurnitureUid);
        if (item) {
          const entry = getCatalogEntry(item.type);
          if (entry) {
            er.hasSelection = true;
            er.selectedCol = item.col;
            er.selectedRow = item.row;
            er.selectedW = entry.footprintW;
            er.selectedH = entry.footprintH;
            er.isRotatable = isRotatable(item.type);
          } else {
            er.hasSelection = false;
          }
        } else {
          er.hasSelection = false;
          es.selectedFurnitureUid = null;
        }
      } else {
        er.hasSelection = false;
      }

      // Ghost border hover tile
      er.ghostBorderHoverCol = es.ghostCol;
      er.ghostBorderHoverRow = es.ghostRow;
    }, []);

    // Expose handle to parent
    useImperativeHandle(
      ref,
      () => ({
        get officeState() {
          return officeStateRef.current;
        },
        selectCharacter(agentId: number | null) {
          const os = officeStateRef.current;
          if (os) {
            os.selectedAgentId = agentId;
          }
        },
        toggleEditor() {
          const es = editorRef.current;
          es.isEditMode = !es.isEditMode;
          if (!es.isEditMode) {
            es.reset();
          }
          setEditorActive(es.isEditMode);
        },
        isEditorActive() {
          return editorRef.current.isEditMode;
        },
        setLoadedAssets(assets: LoadedAssetData) {
          setLoadedAssets(assets);
        },
      }),
      [],
    );

    // --- Mount: create OfficeState, start game loop, attach ResizeObserver ---
    useEffect(() => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      // Create OfficeState once
      if (!officeStateRef.current) {
        officeStateRef.current = new OfficeState();
      }
      const os = officeStateRef.current;
      const cam = cameraRef.current;

      // Size canvas to container
      const resize = () => {
        const rect = container.getBoundingClientRect();
        const w = Math.floor(rect.width);
        const h = Math.floor(rect.height);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
      };
      resize();

      const ro = new ResizeObserver(resize);
      ro.observe(container);

      // Start the game loop
      const stopLoop = startGameLoop(canvas, {
        update(dt) {
          os.update(dt);
        },
        render(ctx) {
          updateEditorRender();
          const { offsetX, offsetY } = renderFrame(
            ctx,
            canvas.width,
            canvas.height,
            os.tileMap,
            os.furniture,
            os.getCharacters(),
            cam.zoom,
            cam.panX,
            cam.panY,
            {
              selectedAgentId: os.selectedAgentId,
              hoveredAgentId: os.hoveredAgentId,
              hoveredTile: os.hoveredTile,
              seats: os.seats,
              characters: os.characters,
            },
            editorRef.current.isEditMode ? editorRenderRef.current : undefined,
            os.layout.tileColors,
            os.layout.cols,
            os.layout.rows,
          );
          cam.offsetX = offsetX;
          cam.offsetY = offsetY;
        },
      });
      stopLoopRef.current = stopLoop;

      return () => {
        stopLoop();
        stopLoopRef.current = null;
        ro.disconnect();
      };
    }, [updateEditorRender]);

    // --- Mouse: screen coords to world coords ---
    const screenToWorld = useCallback(
      (screenX: number, screenY: number) => {
        const cam = cameraRef.current;
        const worldX = (screenX - cam.offsetX) / cam.zoom;
        const worldY = (screenY - cam.offsetY) / cam.zoom;
        return { worldX, worldY };
      },
      [],
    );

    const screenToTile = useCallback(
      (screenX: number, screenY: number) => {
        const { worldX, worldY } = screenToWorld(screenX, screenY);
        return {
          col: Math.floor(worldX / TILE_SIZE),
          row: Math.floor(worldY / TILE_SIZE),
        };
      },
      [screenToWorld],
    );

    // --- Editor: perform a tile paint action ---
    const editorPaintAt = useCallback((col: number, row: number) => {
      const es = editorRef.current;
      const os = officeStateRef.current;
      if (!os || !es.isEditMode) return;

      const layout = os.layout;

      if (es.activeTool === 'tile_paint') {
        // Paint floor tile
        if (col < 0 || row < 0 || col >= layout.cols || row >= layout.rows) return;
        const newLayout = paintTile(layout, col, row, es.selectedTileType, { ...es.floorColor });
        if (newLayout !== layout) {
          applyLayout(newLayout);
        }
      } else if (es.activeTool === 'wall_paint') {
        // Toggle wall / floor
        if (col < 0 || row < 0 || col >= layout.cols || row >= layout.rows) return;
        const idx = row * layout.cols + col;
        const currentTile = layout.tiles[idx];

        // Determine toggle direction on first click of drag
        if (es.wallDragAdding === null) {
          es.wallDragAdding = currentTile !== TileType.WALL;
        }

        const targetType = es.wallDragAdding ? TileType.WALL : TileType.FLOOR_1;
        const color = es.wallDragAdding ? { ...es.wallColor } : { ...es.floorColor };
        const newLayout = paintTile(layout, col, row, targetType, color);
        if (newLayout !== layout) {
          applyLayout(newLayout);
        }
      } else if (es.activeTool === 'erase') {
        // Erase to void
        if (col < 0 || row < 0 || col >= layout.cols || row >= layout.rows) return;
        const newLayout = paintTile(layout, col, row, TileType.VOID);
        if (newLayout !== layout) {
          applyLayout(newLayout);
        }
      } else if (es.activeTool === 'eyedropper') {
        if (col < 0 || row < 0 || col >= layout.cols || row >= layout.rows) return;

        // First check if there's furniture at this tile — pick its color
        const furnItem = layout.furniture.find((f) => {
          const entry = getCatalogEntry(f.type);
          if (!entry) return false;
          return col >= f.col && col < f.col + entry.footprintW &&
                 row >= f.row && row < f.row + entry.footprintH;
        });
        if (furnItem?.color) {
          // Pick furniture color → apply to selected furniture or floor color
          if (es.selectedFurnitureUid) {
            // Apply picked color to currently selected furniture
            es.pushUndo(layout);
            es.clearRedo();
            const newLayout: OfficeLayout = {
              ...layout,
              furniture: layout.furniture.map((f) =>
                f.uid === es.selectedFurnitureUid ? { ...f, color: { ...furnItem.color! } } : f,
              ),
            };
            applyLayout(newLayout);
            setSelectedFurnitureColor({ ...furnItem.color });
          } else {
            // Apply to floor color
            es.floorColor = { ...furnItem.color };
            setEditorFloorColor({ ...furnItem.color });
          }
          es.activeTool = 'select';
          setEditorTool('select');
          forceRender((n) => n + 1);
          return;
        }

        // Otherwise pick floor pattern + color
        const idx = row * layout.cols + col;
        const pickedType = layout.tiles[idx];
        if (pickedType !== TileType.WALL && pickedType !== TileType.VOID) {
          es.selectedTileType = pickedType;
          setEditorTileType(pickedType);
          const colors = layout.tileColors;
          if (colors && colors[idx]) {
            // Apply to selected furniture or floor color
            if (es.selectedFurnitureUid) {
              es.pushUndo(layout);
              es.clearRedo();
              const newLayout: OfficeLayout = {
                ...layout,
                furniture: layout.furniture.map((f) =>
                  f.uid === es.selectedFurnitureUid ? { ...f, color: { ...colors[idx]! } } : f,
                ),
              };
              applyLayout(newLayout);
              setSelectedFurnitureColor({ ...colors[idx]! });
            } else {
              es.floorColor = { ...colors[idx]! };
              setEditorFloorColor({ ...colors[idx]! });
            }
          }
          es.activeTool = es.selectedFurnitureUid ? 'select' : 'tile_paint';
          setEditorTool(es.selectedFurnitureUid ? 'select' : 'tile_paint');
        }
      }
    }, [applyLayout]);

    // --- Editor: handle ghost border expansion ---
    const editorExpandAt = useCallback((col: number, row: number) => {
      const es = editorRef.current;
      const os = officeStateRef.current;
      if (!os || !es.isEditMode) return;

      const layout = os.layout;
      let dir: ExpandDirection | null = null;
      if (col < 0) dir = 'left';
      else if (col >= layout.cols) dir = 'right';
      else if (row < 0) dir = 'up';
      else if (row >= layout.rows) dir = 'down';

      if (!dir) return;

      const result = expandLayout(layout, dir);
      if (!result) return;

      es.pushUndo(layout);
      es.clearRedo();
      applyLayout(result.layout, result.shift);

      // Shift camera to compensate for left/up expansion
      if (result.shift.col !== 0 || result.shift.row !== 0) {
        const cam = cameraRef.current;
        cam.panX += result.shift.col * TILE_SIZE * cam.zoom;
        cam.panY += result.shift.row * TILE_SIZE * cam.zoom;
      }

      forceRender((n) => n + 1);
    }, [applyLayout]);

    // --- Click: select character or editor action ---
    const handleClick = useCallback(
      (e: React.MouseEvent<HTMLCanvasElement>) => {
        // Dismiss context menu on any click
        setContextMenu(null);

        // Don't select on drag-release
        if (dragRef.current.isDragging) return;

        const os = officeStateRef.current;
        if (!os) return;

        const rect = canvasRef.current!.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;

        const es = editorRef.current;
        const er = editorRenderRef.current;

        // Editor: check delete/rotate button clicks
        if (es.isEditMode && es.selectedFurnitureUid) {
          if (er.deleteButtonBounds) {
            const dx = cx - er.deleteButtonBounds.cx;
            const dy = cy - er.deleteButtonBounds.cy;
            if (Math.sqrt(dx * dx + dy * dy) <= er.deleteButtonBounds.radius) {
              // Delete selected furniture
              es.pushUndo(os.layout);
              es.clearRedo();
              const newLayout = removeFurniture(os.layout, es.selectedFurnitureUid);
              es.selectedFurnitureUid = null;
              setSelectedFurnitureUid(null);
              setSelectedFurnitureColor(null);
              applyLayout(newLayout);
              forceRender((n) => n + 1);
              return;
            }
          }
          if (er.rotateButtonBounds) {
            const dx = cx - er.rotateButtonBounds.cx;
            const dy = cy - er.rotateButtonBounds.cy;
            if (Math.sqrt(dx * dx + dy * dy) <= er.rotateButtonBounds.radius) {
              // Rotate selected furniture
              es.pushUndo(os.layout);
              es.clearRedo();
              const newLayout = rotateFurniture(os.layout, es.selectedFurnitureUid, 'cw');
              if (newLayout !== os.layout) {
                applyLayout(newLayout);
              }
              forceRender((n) => n + 1);
              return;
            }
          }
        }

        // Editor: handle tool-specific clicks
        if (es.isEditMode) {
          const tile = screenToTile(cx, cy);

          // Check if clicking outside grid (ghost border)
          if (tile.col < 0 || tile.col >= os.layout.cols || tile.row < 0 || tile.row >= os.layout.rows) {
            editorExpandAt(tile.col, tile.row);
            return;
          }

          if (es.activeTool === 'furniture_place') {
            // Place furniture
            if (es.selectedFurnitureType) {
              const placementRow = getWallPlacementRow(es.selectedFurnitureType, tile.row);
              if (canPlaceFurniture(os.layout, es.selectedFurnitureType, tile.col, placementRow)) {
                es.pushUndo(os.layout);
                es.clearRedo();
                const newLayout = placeFurniture(os.layout, {
                  uid: uid(),
                  type: es.selectedFurnitureType,
                  col: tile.col,
                  row: placementRow,
                  ...(es.pickedFurnitureColor ? { color: { ...es.pickedFurnitureColor } } : {}),
                });
                applyLayout(newLayout);
                forceRender((n) => n + 1);
              }
            }
            return;
          }

          if (es.activeTool === 'furniture_pick') {
            // Pick furniture type from a placed item
            const item = os.layout.furniture.find((f) => {
              const entry = getCatalogEntry(f.type);
              if (!entry) return false;
              return (
                tile.col >= f.col &&
                tile.col < f.col + entry.footprintW &&
                tile.row >= f.row &&
                tile.row < f.row + entry.footprintH
              );
            });
            if (item) {
              es.selectedFurnitureType = item.type;
              setEditorFurnitureType(item.type);
              if (item.color) {
                es.pickedFurnitureColor = { ...item.color };
              }
              es.activeTool = 'furniture_place';
              setEditorTool('furniture_place');
            }
            return;
          }

          if (es.activeTool === 'select') {
            // Select / deselect furniture
            const item = os.layout.furniture.find((f) => {
              const entry = getCatalogEntry(f.type);
              if (!entry) return false;
              return (
                tile.col >= f.col &&
                tile.col < f.col + entry.footprintW &&
                tile.row >= f.row &&
                tile.row < f.row + entry.footprintH
              );
            });
            if (item) {
              es.selectedFurnitureUid = item.uid;
              setSelectedFurnitureUid(item.uid);
              setSelectedFurnitureColor(item.color ?? null);
            } else {
              es.selectedFurnitureUid = null;
              setSelectedFurnitureUid(null);
              setSelectedFurnitureColor(null);
            }
            return;
          }

          // For paint tools, the click is handled via mousedown drag flow
          return;
        }

        // Normal mode: select character
        const { worldX, worldY } = screenToWorld(cx, cy);
        const agentId = os.getCharacterAt(worldX, worldY);

        // If clicking a character with an active bubble, dismiss it
        if (agentId !== null) {
          os.dismissBubble(agentId);
        }

        os.selectedAgentId = agentId;
        onSelectRef.current?.(agentId);
      },
      [screenToWorld, screenToTile, applyLayout, editorExpandAt],
    );

    // --- MouseDown: begin pan or editor paint ---
    const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
      if (e.button !== 0) return; // left button only

      const es = editorRef.current;
      const os = officeStateRef.current;

      // Editor: start paint drag for tile/wall/erase tools
      if (es.isEditMode && os && (es.activeTool === 'tile_paint' || es.activeTool === 'wall_paint' || es.activeTool === 'erase' || es.activeTool === 'eyedropper')) {
        const rect = canvasRef.current!.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const tile = screenToTile(cx, cy);

        // Push undo before starting a paint drag
        es.pushUndo(os.layout);
        es.clearRedo();
        es.isDragging = true;
        es.wallDragAdding = null; // reset wall toggle direction

        editorPaintAt(tile.col, tile.row);
        forceRender((n) => n + 1);

        const onMouseMove = (moveEvent: MouseEvent) => {
          if (!es.isDragging) return;
          const rect2 = canvasRef.current!.getBoundingClientRect();
          const cx2 = moveEvent.clientX - rect2.left;
          const cy2 = moveEvent.clientY - rect2.top;
          const tile2 = screenToTile(cx2, cy2);
          editorPaintAt(tile2.col, tile2.row);
        };

        const onMouseUp = () => {
          es.isDragging = false;
          es.wallDragAdding = null;
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        return;
      }

      // Editor: furniture drag-to-move for select tool
      if (es.isEditMode && os && es.activeTool === 'select' && es.selectedFurnitureUid) {
        const rect = canvasRef.current!.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const tile = screenToTile(cx, cy);

        const item = os.layout.furniture.find((f) => f.uid === es.selectedFurnitureUid);
        if (item) {
          const entry = getCatalogEntry(item.type);
          if (entry &&
            tile.col >= item.col &&
            tile.col < item.col + entry.footprintW &&
            tile.row >= item.row &&
            tile.row < item.row + entry.footprintH
          ) {
            // Start drag-to-move
            es.startDrag(item.uid, item.col, item.row, tile.col - item.col, tile.row - item.row);
            es.pushUndo(os.layout);
            es.clearRedo();

            const onMouseMove = (moveEvent: MouseEvent) => {
              if (!es.dragUid) return;
              const rect2 = canvasRef.current!.getBoundingClientRect();
              const cx2 = moveEvent.clientX - rect2.left;
              const cy2 = moveEvent.clientY - rect2.top;
              const tile2 = screenToTile(cx2, cy2);
              const newCol = tile2.col - es.dragOffsetCol;
              const newRow = tile2.row - es.dragOffsetRow;

              if (newCol !== es.dragStartCol || newRow !== es.dragStartRow || es.isDragMoving) {
                es.isDragMoving = true;
                const movedLayout = moveFurniture(os.layout, es.dragUid, newCol, newRow);
                if (movedLayout !== os.layout) {
                  es.dragStartCol = newCol;
                  es.dragStartRow = newRow;
                  applyLayout(movedLayout);
                }
              }
            };

            const onMouseUp = () => {
              if (!es.isDragMoving) {
                // No move happened, pop the undo we pushed
                es.popUndo();
              }
              es.clearDrag();
              document.removeEventListener('mousemove', onMouseMove);
              document.removeEventListener('mouseup', onMouseUp);
              forceRender((n) => n + 1);
            };

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
            return;
          }
        }
      }

      // Normal pan
      const drag = dragRef.current;
      const cam = cameraRef.current;
      drag.isDragging = false; // will be set true on move
      drag.startX = e.clientX;
      drag.startY = e.clientY;
      drag.startPanX = cam.panX;
      drag.startPanY = cam.panY;

      const onMouseMove = (moveEvent: MouseEvent) => {
        const dx = moveEvent.clientX - drag.startX;
        const dy = moveEvent.clientY - drag.startY;
        // Only start dragging after a small threshold to avoid accidental pans
        if (!drag.isDragging && Math.abs(dx) + Math.abs(dy) > 3) {
          drag.isDragging = true;
        }
        if (drag.isDragging) {
          cam.panX = drag.startPanX + dx;
          cam.panY = drag.startPanY + dy;
        }
      };

      const onMouseUp = () => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        // Reset drag flag after a tick so click handler can check it
        requestAnimationFrame(() => {
          drag.isDragging = false;
        });
      };

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    }, [screenToTile, editorPaintAt, applyLayout]);

    // --- MouseMove: update hovered character and tile / editor ghost ---
    const handleMouseMove = useCallback(
      (e: React.MouseEvent<HTMLCanvasElement>) => {
        const os = officeStateRef.current;
        if (!os) return;

        const rect = canvasRef.current!.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const { worldX, worldY } = screenToWorld(cx, cy);

        os.hoveredAgentId = os.getCharacterAt(worldX, worldY);
        const tile = screenToTile(cx, cy);
        os.hoveredTile = tile;

        // Editor ghost preview
        const es = editorRef.current;
        if (es.isEditMode && es.activeTool === 'furniture_place' && es.selectedFurnitureType) {
          const placementRow = getWallPlacementRow(es.selectedFurnitureType, tile.row);
          es.ghostCol = tile.col;
          es.ghostRow = placementRow;
          es.ghostValid = canPlaceFurniture(os.layout, es.selectedFurnitureType, tile.col, placementRow);
        } else if (es.isEditMode) {
          es.ghostCol = tile.col;
          es.ghostRow = tile.row;
          es.ghostValid = false;
        }
      },
      [screenToWorld, screenToTile],
    );

    // --- MouseLeave: clear hover ---
    const handleMouseLeave = useCallback(() => {
      const os = officeStateRef.current;
      if (!os) return;
      os.hoveredAgentId = null;
      os.hoveredTile = null;

      const es = editorRef.current;
      es.clearGhost();
    }, []);

    // --- Wheel: zoom in/out (integer levels) ---
    const handleWheel = useCallback(
      (e: React.WheelEvent<HTMLCanvasElement>) => {
        e.preventDefault();
        const cam = cameraRef.current;

        // Accumulate scroll delta for integer zoom stepping
        scrollAccRef.current += e.deltaY;
        if (Math.abs(scrollAccRef.current) < ZOOM_SCROLL_THRESHOLD) return;

        const direction = scrollAccRef.current > 0 ? -1 : 1;
        scrollAccRef.current = 0;

        const newZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cam.zoom + direction));
        if (newZoom === cam.zoom) return;

        // Zoom toward mouse position
        const rect = canvasRef.current!.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        // World point under cursor before zoom
        const worldX = (mouseX - cam.offsetX) / cam.zoom;
        const worldY = (mouseY - cam.offsetY) / cam.zoom;

        cam.zoom = newZoom;

        // After zoom, adjust pan so the same world point stays under cursor
        const os = officeStateRef.current;
        if (os) {
          const canvasW = canvasRef.current!.width;
          const canvasH = canvasRef.current!.height;
          const mapW = os.layout.cols * TILE_SIZE * newZoom;
          const mapH = os.layout.rows * TILE_SIZE * newZoom;
          const baseOffsetX = Math.floor((canvasW - mapW) / 2);
          const baseOffsetY = Math.floor((canvasH - mapH) / 2);
          cam.panX = Math.round(mouseX - baseOffsetX - worldX * newZoom);
          cam.panY = Math.round(mouseY - baseOffsetY - worldY * newZoom);
        }
      },
      [],
    );

    // --- Right-click: context menu ---
    const handleContextMenu = useCallback(
      (e: React.MouseEvent<HTMLCanvasElement>) => {
        e.preventDefault();
        const rect = canvasRef.current!.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const tile = screenToTile(cx, cy);
        onContextRef.current?.(e.clientX, e.clientY, tile.col, tile.row);
        // Show our built-in context menu
        setContextMenu({ x: cx, y: cy });
      },
      [screenToTile],
    );

    // Dismiss context menu on click elsewhere
    const handleDismissContextMenu = useCallback(() => {
      setContextMenu(null);
    }, []);

    // Handle "Call Meeting" from context menu
    const handleCallMeeting = useCallback(() => {
      const os = officeStateRef.current;
      if (os) {
        os.triggerMeeting();
      }
      setContextMenu(null);
    }, []);

    // --- Keyboard shortcuts ---
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        const es = editorRef.current;
        const os = officeStateRef.current;
        if (!es.isEditMode || !os) return;

        // Ignore when typing in input fields
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;

        // Undo: Cmd/Ctrl+Z
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'z') {
          e.preventDefault();
          const prev = es.popUndo();
          if (prev) {
            es.pushRedo(os.layout);
            applyLayout(prev);
            forceRender((n) => n + 1);
          }
          return;
        }

        // Redo: Cmd/Ctrl+Shift+Z
        if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'z') {
          e.preventDefault();
          const next = es.popRedo();
          if (next) {
            es.pushUndo(os.layout);
            applyLayout(next);
            forceRender((n) => n + 1);
          }
          return;
        }

        // R: rotate selected furniture
        if (e.key === 'r' || e.key === 'R') {
          if (es.selectedFurnitureUid) {
            es.pushUndo(os.layout);
            es.clearRedo();
            const dir = e.shiftKey ? 'ccw' : 'cw';
            const newLayout = rotateFurniture(os.layout, es.selectedFurnitureUid, dir);
            if (newLayout !== os.layout) {
              applyLayout(newLayout);
            }
            forceRender((n) => n + 1);
          }
          return;
        }

        // T: toggle furniture state
        if (e.key === 't' || e.key === 'T') {
          if (es.selectedFurnitureUid) {
            es.pushUndo(os.layout);
            es.clearRedo();
            const newLayout = toggleFurnitureState(os.layout, es.selectedFurnitureUid);
            if (newLayout !== os.layout) {
              applyLayout(newLayout);
            }
            forceRender((n) => n + 1);
          }
          return;
        }

        // Delete/Backspace: delete selected furniture
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (es.selectedFurnitureUid) {
            es.pushUndo(os.layout);
            es.clearRedo();
            const newLayout = removeFurniture(os.layout, es.selectedFurnitureUid);
            es.selectedFurnitureUid = null;
            setSelectedFurnitureUid(null);
            setSelectedFurnitureColor(null);
            applyLayout(newLayout);
            forceRender((n) => n + 1);
          }
          return;
        }

        // Escape: deselect
        if (e.key === 'Escape') {
          es.clearSelection();
          es.clearGhost();
          setSelectedFurnitureUid(null);
          setSelectedFurnitureColor(null);
          return;
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [applyLayout]);

    // --- External zoom controls (via custom event from ZoomControls) ---
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const handleForgeZoom = (e: Event) => {
        const detail = (e as CustomEvent).detail as { direction?: number; reset?: boolean };
        const cam = cameraRef.current;

        if (detail.reset) {
          const defaultZoom = Math.max(ZOOM_MIN, Math.round(window.devicePixelRatio * ZOOM_DEFAULT_DPR_FACTOR));
          cam.zoom = defaultZoom;
          cam.panX = 0;
          cam.panY = 0;
          return;
        }

        if (detail.direction !== undefined) {
          const newZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cam.zoom + detail.direction));
          if (newZoom === cam.zoom) return;

          // Zoom toward canvas center
          const canvasW = canvas.width;
          const canvasH = canvas.height;
          const centerX = canvasW / 2;
          const centerY = canvasH / 2;

          const worldX = (centerX - cam.offsetX) / cam.zoom;
          const worldY = (centerY - cam.offsetY) / cam.zoom;

          cam.zoom = newZoom;

          const os = officeStateRef.current;
          if (os) {
            const mapW = os.layout.cols * TILE_SIZE * newZoom;
            const mapH = os.layout.rows * TILE_SIZE * newZoom;
            const baseOffsetX = Math.floor((canvasW - mapW) / 2);
            const baseOffsetY = Math.floor((canvasH - mapH) / 2);
            cam.panX = Math.round(centerX - baseOffsetX - worldX * newZoom);
            cam.panY = Math.round(centerY - baseOffsetY - worldY * newZoom);
          }
        }
      };

      canvas.addEventListener('forge:zoom', handleForgeZoom);
      return () => canvas.removeEventListener('forge:zoom', handleForgeZoom);
    }, []);

    // --- Editor toolbar callbacks ---
    const handleToolChange = useCallback((tool: EditTool) => {
      const es = editorRef.current;
      es.activeTool = tool;
      es.clearSelection();
      es.clearGhost();
      setEditorTool(tool);
      setSelectedFurnitureUid(null);
      setSelectedFurnitureColor(null);
    }, []);

    const handleTileTypeChange = useCallback((type: TileTypeVal) => {
      editorRef.current.selectedTileType = type;
      setEditorTileType(type);
    }, []);

    const handleFloorColorChange = useCallback((color: FloorColor) => {
      editorRef.current.floorColor = { ...color };
      setEditorFloorColor({ ...color });
    }, []);

    const handleWallColorChange = useCallback((color: FloorColor) => {
      editorRef.current.wallColor = { ...color };
      setEditorWallColor({ ...color });
    }, []);

    const handleWallSetChange = useCallback((setIndex: number) => {
      editorRef.current.selectedWallSet = setIndex;
      setEditorWallSet(setIndex);
    }, []);

    const handleFurnitureTypeChange = useCallback((type: string) => {
      editorRef.current.selectedFurnitureType = type;
      editorRef.current.activeTool = 'furniture_place';
      setEditorFurnitureType(type);
      setEditorTool('furniture_place');
    }, []);

    const handleSelectedFurnitureColorChange = useCallback((color: FloorColor | null) => {
      const es = editorRef.current;
      const os = officeStateRef.current;
      if (!os || !es.selectedFurnitureUid) return;

      es.pushUndo(os.layout);
      es.clearRedo();

      const newLayout: OfficeLayout = {
        ...os.layout,
        furniture: os.layout.furniture.map((f) =>
          f.uid === es.selectedFurnitureUid
            ? { ...f, color: color ?? undefined }
            : f,
        ),
      };
      applyLayout(newLayout);
      setSelectedFurnitureColor(color);
      forceRender((n) => n + 1);
    }, [applyLayout]);

    return (
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          position: 'relative',
        }}
        onClick={handleDismissContextMenu}
      >
        <canvas
          ref={canvasRef}
          onClick={handleClick}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onWheel={handleWheel}
          onContextMenu={handleContextMenu}
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
            imageRendering: 'pixelated',
            cursor: dragRef.current.isDragging ? 'grabbing' : 'default',
          }}
        />
        {contextMenu && (
          <div
            style={{
              position: 'absolute',
              left: contextMenu.x,
              top: contextMenu.y,
              backgroundColor: '#1e1e2e',
              border: '1px solid #444',
              borderRadius: 4,
              padding: '2px 0',
              zIndex: 1000,
              minWidth: 140,
              boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: '6px 12px',
                cursor: 'pointer',
                color: '#cdd6f4',
                fontSize: 12,
                fontFamily: 'system-ui, sans-serif',
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLDivElement).style.backgroundColor = '#313244';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLDivElement).style.backgroundColor = 'transparent';
              }}
              onClick={handleCallMeeting}
            >
              Call Meeting
            </div>
          </div>
        )}
        {editorActive && (
          <EditorToolbar
            activeTool={editorTool}
            selectedTileType={editorTileType}
            selectedFurnitureType={editorFurnitureType}
            selectedFurnitureUid={selectedFurnitureUid}
            selectedFurnitureColor={selectedFurnitureColor}
            floorColor={editorFloorColor}
            wallColor={editorWallColor}
            selectedWallSet={editorWallSet}
            onToolChange={handleToolChange}
            onTileTypeChange={handleTileTypeChange}
            onFloorColorChange={handleFloorColorChange}
            onWallColorChange={handleWallColorChange}
            onWallSetChange={handleWallSetChange}
            onSelectedFurnitureColorChange={handleSelectedFurnitureColorChange}
            onFurnitureTypeChange={handleFurnitureTypeChange}
            onPickColor={() => {
              // Switch to eyedropper WITHOUT clearing selected furniture
              const es = editorRef.current;
              es.activeTool = 'eyedropper';
              setEditorTool('eyedropper');
            }}
            onDeleteSelected={() => {
              const es = editorRef.current;
              const os = officeStateRef.current;
              if (!os || !es.selectedFurnitureUid) return;
              es.pushUndo(os.layout);
              es.clearRedo();
              const newLayout = removeFurniture(os.layout, es.selectedFurnitureUid);
              es.selectedFurnitureUid = null;
              setSelectedFurnitureUid(null);
              setSelectedFurnitureColor(null);
              applyLayout(newLayout);
              forceRender((n) => n + 1);
            }}
            onRotateSelected={() => {
              const es = editorRef.current;
              const os = officeStateRef.current;
              if (!os || !es.selectedFurnitureUid) return;
              es.pushUndo(os.layout);
              es.clearRedo();
              const newLayout = rotateFurniture(os.layout, es.selectedFurnitureUid, 'cw');
              if (newLayout !== os.layout) applyLayout(newLayout);
              forceRender((n) => n + 1);
            }}
            onToggleSelectedState={() => {
              const es = editorRef.current;
              const os = officeStateRef.current;
              if (!os || !es.selectedFurnitureUid) return;
              es.pushUndo(os.layout);
              es.clearRedo();
              const newLayout = toggleFurnitureState(os.layout, es.selectedFurnitureUid);
              if (newLayout !== os.layout) applyLayout(newLayout);
              forceRender((n) => n + 1);
            }}
            loadedAssets={loadedAssets}
          />
        )}
      </div>
    );
  },
);
