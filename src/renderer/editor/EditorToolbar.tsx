/**
 * Editor toolbar UI component -- tool buttons, floor/wall/furniture pickers,
 * color sliders, and category tabs.
 *
 * Ported from Pixel Agents. Changes:
 * - No .js import extensions
 * - Import paths updated to The Forge structure
 * - Uses '../sprites/colorize' instead of '../colorize'
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { getColorizedSprite } from '../sprites/colorize';
import { getColorizedFloorSprite, getFloorPatternCount, hasFloorSprites } from '../layout/floorTiles';
import type { FurnitureCategory, LoadedAssetData } from '../layout/furnitureCatalog';
import { getWallSetCount, getWallSetPreviewSprite } from '../layout/wallTiles';
import {
  buildDynamicCatalog,
  getActiveCategories,
  getCatalogByCategory,
} from '../layout/furnitureCatalog';
import { getCachedSprite } from '../sprites/spriteCache';
import type { FloorColor, TileType as TileTypeVal } from '../types';
import { EditTool } from '../types';

const btnStyle: React.CSSProperties = {
  padding: '3px 8px',
  fontSize: '22px',
  background: 'rgba(255, 255, 255, 0.08)',
  color: 'rgba(255, 255, 255, 0.7)',
  border: '2px solid transparent',
  borderRadius: 0,
  cursor: 'pointer',
};

const activeBtnStyle: React.CSSProperties = {
  ...btnStyle,
  background: 'rgba(90, 140, 255, 0.25)',
  color: 'rgba(255, 255, 255, 0.9)',
  border: '2px solid #5a8cff',
};

const tabStyle: React.CSSProperties = {
  padding: '2px 6px',
  fontSize: '20px',
  background: 'transparent',
  color: 'rgba(255, 255, 255, 0.5)',
  border: '2px solid transparent',
  borderRadius: 0,
  cursor: 'pointer',
};

const activeTabStyle: React.CSSProperties = {
  ...tabStyle,
  background: 'rgba(255, 255, 255, 0.08)',
  color: 'rgba(255, 255, 255, 0.8)',
  border: '2px solid #5a8cff',
};

interface EditorToolbarProps {
  activeTool: EditTool;
  selectedTileType: TileTypeVal;
  selectedFurnitureType: string;
  selectedFurnitureUid: string | null;
  selectedFurnitureColor: FloorColor | null;
  floorColor: FloorColor;
  wallColor: FloorColor;
  selectedWallSet: number;
  onToolChange: (tool: EditTool) => void;
  onTileTypeChange: (type: TileTypeVal) => void;
  onFloorColorChange: (color: FloorColor) => void;
  onWallColorChange: (color: FloorColor) => void;
  onWallSetChange: (setIndex: number) => void;
  onSelectedFurnitureColorChange: (color: FloorColor | null) => void;
  onFurnitureTypeChange: (type: string) => void;
  onDeleteSelected?: () => void;
  onRotateSelected?: () => void;
  onToggleSelectedState?: () => void;
  onPickColor?: () => void;
  loadedAssets?: LoadedAssetData;
}

/** Render a floor pattern preview at 2x (32x32 canvas showing the 16x16 tile) */
function FloorPatternPreview({
  patternIndex,
  color,
  selected,
  onClick,
}: {
  patternIndex: number;
  color: FloorColor;
  selected: boolean;
  onClick: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const displaySize = 32;
  const tileZoom = 2;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = displaySize;
    canvas.height = displaySize;
    ctx.imageSmoothingEnabled = false;

    if (!hasFloorSprites()) {
      ctx.fillStyle = '#444';
      ctx.fillRect(0, 0, displaySize, displaySize);
      return;
    }

    const sprite = getColorizedFloorSprite(patternIndex, color);
    const cached = getCachedSprite(sprite, tileZoom);
    ctx.drawImage(cached, 0, 0);
  }, [patternIndex, color]);

  return (
    <button
      onClick={onClick}
      title={`Floor ${patternIndex}`}
      style={{
        width: displaySize,
        height: displaySize,
        padding: 0,
        border: selected ? '2px solid #5a8cff' : '2px solid #4a4a6a',
        borderRadius: 0,
        cursor: 'pointer',
        overflow: 'hidden',
        flexShrink: 0,
        background: '#2A2A3A',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: displaySize, height: displaySize, display: 'block' }}
      />
    </button>
  );
}

/** Render a wall set preview showing the first piece (bitmask 0, 16x32) at 1x scale */
function WallSetPreview({
  setIndex,
  color,
  selected,
  onClick,
}: {
  setIndex: number;
  color: FloorColor;
  selected: boolean;
  onClick: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const displayW = 32;
  const displayH = 64;
  const previewZoom = 2;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = displayW;
    canvas.height = displayH;
    ctx.imageSmoothingEnabled = false;

    const sprite = getWallSetPreviewSprite(setIndex);
    if (!sprite) {
      ctx.fillStyle = '#444';
      ctx.fillRect(0, 0, displayW, displayH);
      return;
    }

    // Colorize the preview sprite using the same colorize path as rendering
    const cacheKey = `wall-preview-${setIndex}-${color.h}-${color.s}-${color.b}-${color.c}`;
    const colorized = getColorizedSprite(cacheKey, sprite, { ...color, colorize: true });
    const cached = getCachedSprite(colorized, previewZoom);
    ctx.drawImage(cached, 0, 0);
  }, [setIndex, color]);

  return (
    <button
      onClick={onClick}
      title={`Wall ${setIndex + 1}`}
      style={{
        width: displayW,
        height: displayH,
        padding: 0,
        border: selected ? '2px solid #5a8cff' : '2px solid #4a4a6a',
        borderRadius: 0,
        cursor: 'pointer',
        overflow: 'hidden',
        flexShrink: 0,
        background: '#2A2A3A',
      }}
    >
      <canvas ref={canvasRef} style={{ width: displayW, height: displayH, display: 'block' }} />
    </button>
  );
}

/** HSL to hex for swatch preview */
function hslToHex(h: number, s: number, l: number): string {
  const sf = s / 100;
  const lf = l / 100;
  const c = (1 - Math.abs(2 * lf - 1)) * sf;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = lf - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Preset color swatches — rows of hues at different saturations */
const COLOR_PRESETS: Array<{ h: number; s: number; label: string }> = [
  // Neutrals
  { h: 0, s: 0, label: 'Gray' },
  { h: 30, s: 10, label: 'Warm Gray' },
  { h: 210, s: 10, label: 'Cool Gray' },
  // Vivid row
  { h: 0, s: 65, label: 'Red' },
  { h: 15, s: 65, label: 'Rust' },
  { h: 30, s: 65, label: 'Orange' },
  { h: 45, s: 65, label: 'Gold' },
  { h: 55, s: 65, label: 'Yellow' },
  { h: 80, s: 65, label: 'Lime' },
  { h: 120, s: 65, label: 'Green' },
  { h: 160, s: 65, label: 'Emerald' },
  { h: 180, s: 65, label: 'Teal' },
  { h: 200, s: 65, label: 'Sky' },
  { h: 220, s: 65, label: 'Blue' },
  { h: 245, s: 65, label: 'Indigo' },
  { h: 270, s: 65, label: 'Purple' },
  { h: 295, s: 65, label: 'Violet' },
  { h: 325, s: 65, label: 'Magenta' },
  { h: 345, s: 65, label: 'Pink' },
  // Muted row
  { h: 0, s: 30, label: 'Muted Red' },
  { h: 25, s: 40, label: 'Brown' },
  { h: 35, s: 35, label: 'Tan' },
  { h: 50, s: 30, label: 'Khaki' },
  { h: 90, s: 25, label: 'Sage' },
  { h: 150, s: 25, label: 'Moss' },
  { h: 200, s: 30, label: 'Steel' },
  { h: 220, s: 25, label: 'Slate' },
  { h: 260, s: 25, label: 'Plum' },
  { h: 330, s: 30, label: 'Mauve' },
];

/** Color picker with swatch grid + fine-tune sliders */
function ColorPicker({
  color,
  onChange,
}: {
  color: FloorColor;
  onChange: (color: FloorColor) => void;
}) {
  const [showSliders, setShowSliders] = useState(false);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '6px',
        background: '#181828',
        border: '2px solid #4a4a6a',
        borderRadius: 0,
      }}
    >
      {/* Color swatches */}
      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', maxWidth: 240 }}>
        {COLOR_PRESETS.map((preset) => {
          const isSelected = Math.abs(color.h - preset.h) < 5 && Math.abs(color.s - preset.s) < 10;
          const previewHex = hslToHex(preset.h, preset.s, 45);
          return (
            <button
              key={preset.label}
              onClick={() => onChange({ ...color, h: preset.h, s: preset.s })}
              title={preset.label}
              style={{
                width: 20,
                height: 20,
                background: previewHex,
                border: isSelected ? '2px solid #fff' : '2px solid #333',
                borderRadius: 2,
                cursor: 'pointer',
                padding: 0,
              }}
            />
          );
        })}
      </div>
      {/* Brightness slider */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 10, color: '#888', width: 14 }}>{"☀"}</span>
        <input
          type="range"
          min={-100}
          max={100}
          value={color.b}
          onChange={(e) => onChange({ ...color, b: Number(e.target.value) })}
          style={{ flex: 1, height: 10, accentColor: 'rgba(90, 140, 255, 0.8)' }}
        />
      </div>
      {/* Fine-tune toggle */}
      <button
        style={{ ...btnStyle, fontSize: '10px', padding: '2px 6px', alignSelf: 'flex-start' }}
        onClick={() => setShowSliders((v) => !v)}
      >
        {showSliders ? 'Hide' : 'Fine Tune'}
      </button>
      {showSliders && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 9, color: '#888', width: 14 }}>H</span>
            <input type="range" min={0} max={360} value={color.h}
              onChange={(e) => onChange({ ...color, h: Number(e.target.value) })}
              style={{ flex: 1, height: 8, accentColor: 'rgba(90, 140, 255, 0.8)' }} />
            <span style={{ fontSize: 9, color: '#666', width: 26, textAlign: 'right' }}>{color.h}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 9, color: '#888', width: 14 }}>S</span>
            <input type="range" min={0} max={100} value={color.s}
              onChange={(e) => onChange({ ...color, s: Number(e.target.value) })}
              style={{ flex: 1, height: 8, accentColor: 'rgba(90, 140, 255, 0.8)' }} />
            <span style={{ fontSize: 9, color: '#666', width: 26, textAlign: 'right' }}>{color.s}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 9, color: '#888', width: 14 }}>B</span>
            <input type="range" min={-100} max={100} value={color.b}
              onChange={(e) => onChange({ ...color, b: Number(e.target.value) })}
              style={{ flex: 1, height: 8, accentColor: 'rgba(90, 140, 255, 0.8)' }} />
            <span style={{ fontSize: 9, color: '#666', width: 26, textAlign: 'right' }}>{color.b}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 9, color: '#888', width: 14 }}>C</span>
            <input type="range" min={-100} max={100} value={color.c}
              onChange={(e) => onChange({ ...color, c: Number(e.target.value) })}
              style={{ flex: 1, height: 8, accentColor: 'rgba(90, 140, 255, 0.8)' }} />
            <span style={{ fontSize: 9, color: '#666', width: 26, textAlign: 'right' }}>{color.c}</span>
          </div>
        </div>
      )}
    </div>
  );
}

const DEFAULT_FURNITURE_COLOR: FloorColor = { h: 0, s: 0, b: 0, c: 0 };

export function EditorToolbar({
  activeTool,
  selectedTileType,
  selectedFurnitureType,
  selectedFurnitureUid,
  selectedFurnitureColor,
  floorColor,
  wallColor,
  selectedWallSet,
  onToolChange,
  onTileTypeChange,
  onFloorColorChange,
  onWallColorChange,
  onWallSetChange,
  onSelectedFurnitureColorChange,
  onFurnitureTypeChange,
  onDeleteSelected,
  onRotateSelected,
  onToggleSelectedState,
  onPickColor,
  loadedAssets,
}: EditorToolbarProps) {
  const [activeCategory, setActiveCategory] = useState<FurnitureCategory>('desks');
  const [showColor, setShowColor] = useState(false);
  const [showWallColor, setShowWallColor] = useState(false);
  const [showFurnitureColor, setShowFurnitureColor] = useState(false);

  // Build dynamic catalog from loaded assets
  useEffect(() => {
    if (loadedAssets) {
      try {
        console.log(
          `[EditorToolbar] Building dynamic catalog with ${loadedAssets.catalog.length} assets...`,
        );
        const success = buildDynamicCatalog(loadedAssets);
        console.log(`[EditorToolbar] Catalog build result: ${success}`);

        // Reset to first available category if current doesn't exist
        const activeCategories = getActiveCategories();
        if (activeCategories.length > 0) {
          const firstCat = activeCategories[0]?.id;
          if (firstCat) {
            console.log(`[EditorToolbar] Setting active category to: ${firstCat}`);
            setActiveCategory(firstCat);
          }
        }
      } catch (err) {
        console.error(`[EditorToolbar] Error building dynamic catalog:`, err);
      }
    }
  }, [loadedAssets]);

  const handleColorChange = useCallback(
    (key: keyof FloorColor, value: number) => {
      onFloorColorChange({ ...floorColor, [key]: value });
    },
    [floorColor, onFloorColorChange],
  );

  const handleWallColorChange = useCallback(
    (key: keyof FloorColor, value: number) => {
      onWallColorChange({ ...wallColor, [key]: value });
    },
    [wallColor, onWallColorChange],
  );

  // For selected furniture: use existing color or default
  const effectiveColor = selectedFurnitureColor ?? DEFAULT_FURNITURE_COLOR;
  const handleSelFurnColorChange = useCallback(
    (key: keyof FloorColor, value: number) => {
      onSelectedFurnitureColorChange({ ...effectiveColor, [key]: value });
    },
    [effectiveColor, onSelectedFurnitureColorChange],
  );

  const categoryItems = getCatalogByCategory(activeCategory);

  const patternCount = getFloorPatternCount();
  // Wall is TileType 0, floor patterns are 1..patternCount
  const floorPatterns = Array.from({ length: patternCount }, (_, i) => i + 1);

  const thumbSize = 36; // 2x for items

  const isFloorActive = activeTool === EditTool.TILE_PAINT || activeTool === EditTool.EYEDROPPER;
  const isWallActive = activeTool === EditTool.WALL_PAINT;
  const isEraseActive = activeTool === EditTool.ERASE;
  const isFurnitureActive =
    activeTool === EditTool.FURNITURE_PLACE || activeTool === EditTool.FURNITURE_PICK;

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 68,
        left: 10,
        zIndex: 50,
        background: '#1e1e2e',
        border: '2px solid #4a4a6a',
        borderRadius: 0,
        padding: '6px 8px',
        display: 'flex',
        flexDirection: 'column-reverse',
        gap: 6,
        boxShadow: '2px 2px 0px #0a0a14',
        maxWidth: 'calc(100vw - 20px)',
      }}
    >
      {/* Tool row -- at the bottom */}
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        <button
          style={activeTool === EditTool.SELECT ? activeBtnStyle : btnStyle}
          onClick={() => onToolChange(EditTool.SELECT)}
          title="Select furniture (click to select, drag to move, Del to remove)"
        >
          Select
        </button>
        <button
          style={isFloorActive ? activeBtnStyle : btnStyle}
          onClick={() => onToolChange(EditTool.TILE_PAINT)}
          title="Paint floor tiles"
        >
          Floor
        </button>
        <button
          style={isWallActive ? activeBtnStyle : btnStyle}
          onClick={() => onToolChange(EditTool.WALL_PAINT)}
          title="Paint walls (click to toggle)"
        >
          Wall
        </button>
        <button
          style={isEraseActive ? activeBtnStyle : btnStyle}
          onClick={() => onToolChange(EditTool.ERASE)}
          title="Erase tiles to void"
        >
          Erase
        </button>
        <button
          style={isFurnitureActive ? activeBtnStyle : btnStyle}
          onClick={() => onToolChange(EditTool.FURNITURE_PLACE)}
          title="Place furniture"
        >
          Furniture
        </button>
      </div>

      {/* Action buttons when furniture is selected */}
      {selectedFurnitureUid && (
        <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
          <button style={btnStyle} onClick={onRotateSelected} title="Rotate (R)">
            Rotate
          </button>
          <button style={btnStyle} onClick={onToggleSelectedState} title="Toggle state (T) — e.g. PC on/off">
            Toggle
          </button>
          <button
            style={activeTool === EditTool.EYEDROPPER ? activeBtnStyle : btnStyle}
            onClick={onPickColor}
            title="Pick color from any item on the map"
          >
            Pick
          </button>
          <button style={{ ...btnStyle, color: '#ff6666' }} onClick={onDeleteSelected} title="Delete (Del)">
            Delete
          </button>
        </div>
      )}

      {/* Sub-panel: Floor tiles -- stacked bottom-to-top via column-reverse */}
      {isFloorActive && (
        <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: 6 }}>
          {/* Color toggle + Pick -- just above tool row */}
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <button
              style={showColor ? activeBtnStyle : btnStyle}
              onClick={() => setShowColor((v) => !v)}
              title="Adjust floor color"
            >
              Color
            </button>
            <button
              style={activeTool === EditTool.EYEDROPPER ? activeBtnStyle : btnStyle}
              onClick={() => onToolChange(EditTool.EYEDROPPER)}
              title="Pick floor pattern + color from existing tile"
            >
              Pick
            </button>
          </div>

          {/* Color picker (collapsible) */}
          {showColor && (
            <ColorPicker color={floorColor} onChange={onFloorColorChange} />
          )}

          {/* Floor pattern horizontal carousel -- at the top */}
          <div
            style={{
              display: 'flex',
              gap: 4,
              overflowX: 'auto',
              flexWrap: 'nowrap',
              paddingBottom: 2,
            }}
          >
            {floorPatterns.map((patIdx) => (
              <FloorPatternPreview
                key={patIdx}
                patternIndex={patIdx}
                color={floorColor}
                selected={selectedTileType === patIdx}
                onClick={() => onTileTypeChange(patIdx as TileTypeVal)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Sub-panel: Wall -- stacked bottom-to-top via column-reverse */}
      {isWallActive && (
        <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: 6 }}>
          {/* Color toggle -- just above tool row */}
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <button
              style={showWallColor ? activeBtnStyle : btnStyle}
              onClick={() => setShowWallColor((v) => !v)}
              title="Adjust wall color"
            >
              Color
            </button>
          </div>

          {/* Color picker (collapsible) */}
          {showWallColor && (
            <ColorPicker color={wallColor} onChange={onWallColorChange} />
          )}

          {/* Wall set picker -- horizontal carousel at the top */}
          {getWallSetCount() > 0 && (
            <div
              style={{
                display: 'flex',
                gap: 4,
                overflowX: 'auto',
                flexWrap: 'nowrap',
                paddingBottom: 2,
              }}
            >
              {Array.from({ length: getWallSetCount() }, (_, i) => (
                <WallSetPreview
                  key={i}
                  setIndex={i}
                  color={wallColor}
                  selected={selectedWallSet === i}
                  onClick={() => onWallSetChange(i)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sub-panel: Furniture -- stacked bottom-to-top via column-reverse */}
      {isFurnitureActive && (
        <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: 4 }}>
          {/* Category tabs + Pick -- just above tool row */}
          <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center' }}>
            {getActiveCategories().map((cat) => (
              <button
                key={cat.id}
                style={activeCategory === cat.id ? activeTabStyle : tabStyle}
                onClick={() => setActiveCategory(cat.id)}
              >
                {cat.label}
              </button>
            ))}
            <div
              style={{
                width: 1,
                height: 14,
                background: 'rgba(255,255,255,0.15)',
                margin: '0 2px',
                flexShrink: 0,
              }}
            />
            <button
              style={activeTool === EditTool.FURNITURE_PICK ? activeBtnStyle : btnStyle}
              onClick={() => onToolChange(EditTool.FURNITURE_PICK)}
              title="Pick furniture type from placed item"
            >
              Pick
            </button>
          </div>
          {/* Furniture items -- single-row horizontal carousel at 2x */}
          <div
            style={{
              display: 'flex',
              gap: 4,
              overflowX: 'auto',
              flexWrap: 'nowrap',
              paddingBottom: 2,
            }}
          >
            {categoryItems.map((entry) => {
              const cached = getCachedSprite(entry.sprite, 2);
              const isSelected = selectedFurnitureType === entry.type;
              return (
                <button
                  key={entry.type}
                  onClick={() => onFurnitureTypeChange(entry.type)}
                  title={entry.label}
                  style={{
                    width: thumbSize,
                    height: thumbSize,
                    background: '#2A2A3A',
                    border: isSelected ? '2px solid #5a8cff' : '2px solid #4a4a6a',
                    borderRadius: 0,
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  <canvas
                    ref={(el) => {
                      if (!el) return;
                      const ctx = el.getContext('2d');
                      if (!ctx) return;
                      const scale =
                        Math.min(thumbSize / cached.width, thumbSize / cached.height) * 0.85;
                      el.width = thumbSize;
                      el.height = thumbSize;
                      ctx.imageSmoothingEnabled = false;
                      ctx.clearRect(0, 0, thumbSize, thumbSize);
                      const dw = cached.width * scale;
                      const dh = cached.height * scale;
                      ctx.drawImage(cached, (thumbSize - dw) / 2, (thumbSize - dh) / 2, dw, dh);
                    }}
                    style={{ width: thumbSize, height: thumbSize }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected furniture color panel -- shows when any placed furniture item is selected */}
      {selectedFurnitureUid && (
        <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: 3 }}>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <button
              style={showFurnitureColor ? activeBtnStyle : btnStyle}
              onClick={() => setShowFurnitureColor((v) => !v)}
              title="Adjust selected furniture color"
            >
              Color
            </button>
            {selectedFurnitureColor && (
              <button
                style={{ ...btnStyle, fontSize: '20px', padding: '2px 6px' }}
                onClick={() => onSelectedFurnitureColorChange(null)}
                title="Remove color (restore original)"
              >
                Clear
              </button>
            )}
          </div>
          {showFurnitureColor && (
            <ColorPicker
              color={effectiveColor}
              onChange={(c) => onSelectedFurnitureColorChange(c)}
            />
          )}
        </div>
      )}
    </div>
  );
}
