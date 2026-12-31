// Build the readable browser bundle from the ported Muse source.
//
//   src/main.tsx (+ App.tsx, levelMath.ts, theme.css)
//     -> assets/app.js   (unminified bundle; minify_github.py minifies it
//                         into the dist copy published to `main`)
//     -> assets/style.css (Tailwind v4 output for theme.css)
//
// Run with Bun, with react / react-dom / lucide-react / tailwindcss /
// tailwindcss-safe-area / bun-plugin-tailwind resolvable (NODE_PATH
// pointing at a node_modules that has them — in Dixon's workspace that is
// ~/workspace/ts-spaces/orientation-lock-camera/node_modules, the Muse
// space's own dependencies, so the GitHub bundle uses the exact same
// library versions as the Muse version).
// minify_github.py runs this automatically for this app.

import { renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, "..");
// Bun embeds cwd-relative module paths in the bundle; pin the cwd so the
// readable bundle is byte-identical however this script is invoked.
process.chdir(appRoot);

let tailwind;
try {
  tailwind = (await import("bun-plugin-tailwind")).default;
} catch {
  const fallback = new URL(
    "../../../ts-spaces/orientation-lock-camera/node_modules/bun-plugin-tailwind/index.js",
    import.meta.url,
  );
  tailwind = (await import(fallback.href)).default;
}

const result = await Bun.build({
  entrypoints: [join(here, "main.tsx")],
  outdir: join(appRoot, "assets"),
  naming: "app.[ext]",
  target: "browser",
  format: "iife",
  minify: false,
  define: { "process.env.NODE_ENV": '"production"' },
  banner:
    "/* Orientation Lock Camera — readable bundle built from src/ " +
    "(App.tsx, levelMath.ts, main.tsx, theme.css), the Muse " +
    "v2026.12.31-4 code ported for GitHub Pages. Do not edit by hand; " +
    "edit src/ and rerun src/build.mjs via minify_github.py. */",
  plugins: [tailwind],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

// Bun emits the compiled stylesheet next to the bundle as app.css; the
// established GitHub layout names it assets/style.css.
renameSync(join(appRoot, "assets", "app.css"), join(appRoot, "assets", "style.css"));
for (const out of result.outputs) console.log("built", out.path, out.size, "bytes");
