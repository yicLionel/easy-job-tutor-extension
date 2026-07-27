import { build } from "esbuild";

await build({
  entryPoints: ["src/content.js"],
  bundle: true,
  format: "iife",
  platform: "browser",
  minify: true,
  outfile: "dist/content.js",
});

await build({
  entryPoints: ["src/background.js"],
  bundle: true,
  format: "esm",
  platform: "browser",
  minify: true,
  outfile: "dist/background.js",
});
