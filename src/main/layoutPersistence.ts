/**
 * Layout file persistence — saves and loads office layouts per theme.
 *
 * Layouts are stored at ~/.the-forge/layouts/<themeId>.json.
 * Creates the directory if it doesn't exist.
 */

import * as fs from "fs";
import * as path from "path";
import { app } from "electron";

const layoutsDir = path.join(app.getPath("home"), ".the-forge", "layouts");

/**
 * Save a layout to disk for the given theme.
 */
export async function saveLayout(
  themeId: string,
  layout: unknown,
): Promise<void> {
  try {
    await fs.promises.mkdir(layoutsDir, { recursive: true });
    const filePath = path.join(layoutsDir, `${themeId}.json`);
    await fs.promises.writeFile(
      filePath,
      JSON.stringify(layout, null, 2),
      "utf-8",
    );
  } catch (err) {
    console.error(
      `[layoutPersistence] Failed to save layout for theme "${themeId}":`,
      err,
    );
  }
}

/**
 * Load a layout from disk for the given theme.
 * Returns null if no saved layout exists.
 */
export async function loadLayout(themeId: string): Promise<unknown | null> {
  try {
    const filePath = path.join(layoutsDir, `${themeId}.json`);
    const data = await fs.promises.readFile(filePath, "utf-8");
    return JSON.parse(data);
  } catch {
    // File doesn't exist or is invalid
    return null;
  }
}
