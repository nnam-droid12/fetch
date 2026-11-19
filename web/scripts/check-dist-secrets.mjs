// Fails the build if any value from the git-ignored .env.local (e.g. the App Check debug token)
// ended up in the production bundle. Runs after `vite build`; a no-op when .env.local is absent (CI).
import fs from "node:fs";
import path from "node:path";

const envFile = ".env.local";
if (!fs.existsSync(envFile)) process.exit(0);
const secrets = fs
  .readFileSync(envFile, "utf8")
  .split(/\r?\n/)
  .map((l) => /^\s*[A-Z0-9_]+\s*=\s*(.+?)\s*$/.exec(l)?.[1])
  .filter((v) => v && v.length >= 8);

const leaks = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.(js|html|css|json|map|txt)$/.test(f.name)) {
      const text = fs.readFileSync(p, "utf8");
      if (secrets.some((s) => text.includes(s))) leaks.push(p);
    }
  }
};
walk("dist");
if (leaks.length) {
  console.error(`✗ .env.local values found in the build: ${leaks.join(", ")}. Do not deploy.`);
  process.exit(1);
}
console.log("✓ no .env.local values in dist");
