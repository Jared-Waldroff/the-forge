import esbuild from "esbuild";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const watch = process.argv.includes("--watch");

const buildOptions = {
  entryPoints: [
    resolve(__dirname, "src/main/index.ts"),
    resolve(__dirname, "src/main/preload.ts"),
  ],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  outdir: resolve(__dirname, "dist/main"),
  external: ["electron", "node-pty"],
  sourcemap: true,
  tsconfig: resolve(__dirname, "tsconfig.main.json"),
};

if (watch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log("[esbuild] watching for changes...");
} else {
  await esbuild.build(buildOptions);
  console.log("[esbuild] main process built successfully");
}
