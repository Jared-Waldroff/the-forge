import React, { useRef, useEffect, useCallback, useImperativeHandle, forwardRef } from 'react';
import { OfficeState } from '../engine/officeState';
import { startGameLoop } from '../engine/gameLoop';
import { renderFrame } from '../engine/renderer';
import {
  TILE_SIZE,
  ZOOM_MIN,
  ZOOM_MAX,
  ZOOM_DEFAULT_DPR_FACTOR,
  ZOOM_SCROLL_THRESHOLD,
} from '../constants';

export interface OfficeCanvasHandle {
  /** The long-lived OfficeState instance (created on mount, never replaced). */
  officeState: OfficeState | null;
  /** Select a character by agent ID (numeric). */
  selectCharacter(agentId: number | null): void;
}

interface OfficeCanvasProps {
  /** Called when the user clicks a character in the canvas. */
  onSelectCharacter?: (agentId: number | null) => void;
  /** Called on right-click with world tile coordinates for context menus. */
  onContextMenu?: (screenX: number, screenY: number, tileCol: number, tileRow: number) => void;
}

export const OfficeCanvas = forwardRef<OfficeCanvasHandle, OfficeCanvasProps>(
  function OfficeCanvas({ onSelectCharacter, onContextMenu }, ref) {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const officeStateRef = useRef<OfficeState | null>(null);
    const stopLoopRef = useRef<(() => void) | null>(null);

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
            undefined, // no editor state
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
    }, []); // only run on mount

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

    // --- Click: select character ---
    const handleClick = useCallback(
      (e: React.MouseEvent<HTMLCanvasElement>) => {
        // Don't select on drag-release
        if (dragRef.current.isDragging) return;

        const os = officeStateRef.current;
        if (!os) return;

        const rect = canvasRef.current!.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const { worldX, worldY } = screenToWorld(cx, cy);

        const agentId = os.getCharacterAt(worldX, worldY);

        // If clicking a character with an active bubble, dismiss it
        if (agentId !== null) {
          os.dismissBubble(agentId);
        }

        os.selectedAgentId = agentId;
        onSelectRef.current?.(agentId);
      },
      [screenToWorld],
    );

    // --- MouseDown: begin pan ---
    const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
      if (e.button !== 0) return; // left button only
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
    }, []);

    // --- MouseMove: update hovered character and tile ---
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
      },
      [screenToWorld, screenToTile],
    );

    // --- MouseLeave: clear hover ---
    const handleMouseLeave = useCallback(() => {
      const os = officeStateRef.current;
      if (!os) return;
      os.hoveredAgentId = null;
      os.hoveredTile = null;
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
        // offsetX = floor((canvasW - mapW) / 2) + panX
        // We need: mouseX = offsetX_new + worldX * newZoom
        // offsetX_new = floor((canvasW - cols * TILE * newZoom) / 2) + panX_new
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
      },
      [screenToTile],
    );

    return (
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          position: 'relative',
        }}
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
      </div>
    );
  },
);
