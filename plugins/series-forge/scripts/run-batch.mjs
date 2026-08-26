#!/usr/bin/env node
/**
 * series-forge · מנוע גנרציה
 *
 * מריץ מניפסט של פרומפטים דרך מנוע התמונות שהוגדר, עם מאגר workers,
 * מדלג על מה שכבר קיים (resume בטוח), וכותב ליבת חשבונאות עם עלות ונתיב לכל נכס.
 *
 * שימוש:
 *   node tools/generate-assets/run-batch.mjs <manifest.json> [--workers 6] [--timeout 600] [--dry]
 *
 * מבנה מניפסט:
 *   { "batch": "01-characters-passport",
 *     "items": [ { "id":"CH_MERIT", "name":"CH_MERIT_passport", "out":"assets/01-characters/passport",
 *                  "aspect":"16:9", "prompt":"..." } ] }
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

/**
 * המנוע אגנוסטי לספק. שני משתני סביבה קובעים במה משתמשים:
 *   SERIES_IMAGE_CMD   — פקודה שמקבלת prompt ומייצרת תמונה (חובה)
 *   SERIES_IMAGE_MODEL — מזהה מודל, מועבר כ-env לפקודה (רשות)
 * ברירת מחדל: פלאגין grok אם הוא מותקן.
 */
const DEFAULT_COMPANION = path.join(
  os.homedir(),
  ".claude/plugins/marketplaces/grok-plugin-cc/plugins/grok/scripts/grok-companion.mjs"
);
const COMPANION = process.env.SERIES_IMAGE_CMD || DEFAULT_COMPANION;
const MODEL_OVERRIDE = process.env.SERIES_IMAGE_MODEL || "grok-imagine-image-2.0";
const MODEL_ENV_KEY = process.env.SERIES_IMAGE_MODEL_ENV || "GROK_IMAGE_GEN_MODEL_OVERRIDE";

if (!fs.existsSync(COMPANION)) {
  console.error(
    `מנוע התמונות לא נמצא: ${COMPANION}\n` +
    `הגדר SERIES_IMAGE_CMD לנתיב של סקריפט שמייצר תמונה, או התקן את פלאגין grok.\n` +
    `ראה את הסקיל series-16-image.`
  );
  process.exit(1);
}

const argv = process.argv.slice(2);
const manifestPath = argv.find((a) => !a.startsWith("--"));
if (!manifestPath) {
  console.error("usage: run-batch.mjs <manifest.json> [--workers N] [--timeout S] [--dry] [--force]\n\nמנוע: SERIES_IMAGE_CMD (ברירת מחדל: פלאגין grok)");
  process.exit(1);
}
const flag = (name, fallback) => {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  if (hit.includes("=")) return hit.split("=")[1];
  const i = argv.indexOf(hit);
  const next = argv[i + 1];
  return next && !next.startsWith("--") ? next : true;
};
const WORKERS = Number(flag("workers", 6));
const TIMEOUT = Number(flag("timeout", 600));
const DRY = Boolean(flag("dry", false));
const FORCE = Boolean(flag("force", false));

const root = process.cwd();
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const items = manifest.items ?? [];
const ledgerPath = path.join(root, "assets", "_ledger", `${manifest.batch}.json`);
fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });

const ledger = fs.existsSync(ledgerPath) ? JSON.parse(fs.readFileSync(ledgerPath, "utf8")) : { batch: manifest.batch, entries: {} };

/** נכס נחשב קיים אם יש קובץ תמונה שמתחיל ב-name בתיקיית היעד. */
function existingFile(item) {
  const dir = path.resolve(root, item.out);
  if (!fs.existsSync(dir)) return null;
  const stem = item.name.toLowerCase();
  const hit = fs
    .readdirSync(dir)
    .filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f))
    .find((f) => f.toLowerCase().startsWith(stem));
  return hit ? path.join(dir, hit) : null;
}

function runOne(item) {
  return new Promise((resolve) => {
    const outDir = path.resolve(root, item.out);
    fs.mkdirSync(outDir, { recursive: true });
    const args = [
      COMPANION, "image", item.prompt,
      "--out", outDir,
      "--name", item.name,
      "--aspect", item.aspect || "16:9",
      "--count", String(item.count || 1),
      "--timeout", String(TIMEOUT),
      "--json"
    ];
    const started = Date.now();
    const child = spawn(process.execPath, args, {
      cwd: root,
      env: { ...process.env, [MODEL_ENV_KEY]: MODEL_OVERRIDE },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", () => {
      const elapsed = Math.round((Date.now() - started) / 1000);
      let payload = null;
      try {
        payload = JSON.parse(out.slice(out.indexOf("{")));
      } catch { /* keep null */ }
      if (payload?.ok && payload.assets?.length) {
        resolve({ id: item.id, ok: true, file: payload.assets[0].file, files: payload.assets.map((a) => a.file), costUsd: payload.costUsd ?? null, elapsed });
      } else {
        resolve({ id: item.id, ok: false, reason: payload?.reason || err.slice(-400) || "unknown failure", elapsed });
      }
    });
  });
}

(async () => {
  const todo = [];
  for (const item of items) {
    const hit = FORCE ? null : existingFile(item);
    if (hit) {
      ledger.entries[item.id] = { ...(ledger.entries[item.id] || {}), id: item.id, ok: true, file: hit, skipped: true };
      continue;
    }
    todo.push(item);
  }

  console.log(`[batch ${manifest.batch}] ${items.length} items · ${todo.length} to generate · ${items.length - todo.length} already on disk · ${WORKERS} workers`);
  if (DRY) {
    todo.forEach((t) => console.log(`  would generate ${t.id} -> ${t.out}/${t.name}`));
    process.exit(0);
  }

  let index = 0, done = 0, failed = 0, cost = 0;
  const startedAll = Date.now();

  async function worker(n) {
    while (index < todo.length) {
      const item = todo[index++];
      const res = await runOne(item);
      ledger.entries[item.id] = { ...res, name: item.name, out: item.out, at: new Date().toISOString() };
      fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2));
      done++;
      if (res.ok) {
        cost += res.costUsd || 0;
        console.log(`  ✓ [${done}/${todo.length}] ${item.id} (${res.elapsed}s) -> ${path.relative(root, res.file)}`);
      } else {
        failed++;
        console.log(`  ✗ [${done}/${todo.length}] ${item.id} (${res.elapsed}s) — ${res.reason}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(WORKERS, Math.max(todo.length, 1)) }, (_, i) => worker(i)));

  const mins = ((Date.now() - startedAll) / 60000).toFixed(1);
  ledger.summary = { total: items.length, generated: done - failed, failed, costUsd: Number(cost.toFixed(3)), minutes: Number(mins), finishedAt: new Date().toISOString() };
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2));
  console.log(`\n[batch ${manifest.batch}] done — ${done - failed} generated, ${failed} failed, ~$${cost.toFixed(2)}, ${mins} min`);
  console.log(`ledger: ${path.relative(root, ledgerPath)}`);
})();
