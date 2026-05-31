/**
 * Build script — combines the Vite frontend output with the Pages Function.
 * Run: node build.mjs   (from inside the cloudflare/ directory)
 *
 * Prerequisites: run `pnpm --filter @workspace/kenia run build` first
 * (or the monorepo build) so that ../artifacts/kenia/dist/public exists.
 */
import { cpSync, mkdirSync, rmSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dir = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dir, "..");

const src = resolve(root, "artifacts/kenia/dist/public");
const dest = resolve(__dir, "dist");

if (!existsSync(src)) {
  console.error(`ERROR: ${src} does not exist.`);
  console.error("Run:  pnpm --filter @workspace/kenia run build  first.");
  process.exit(1);
}

// Clean and recreate dist
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });

// Copy frontend build
cpSync(src, dest, { recursive: true });

// Copy Pages Functions
cpSync(resolve(__dir, "functions"), resolve(dest, "functions"), { recursive: true });

console.log("✓ dist/ assembled:");
console.log(`  Frontend: ${src}`);
console.log(`  Functions: ${resolve(__dir, "functions")}`);
console.log(`  Output:  ${dest}`);
console.log("\nNext: run  npm run deploy  to push to Cloudflare Pages.");
