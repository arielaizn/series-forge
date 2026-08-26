import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.env.SERIES_ROOT || path.resolve(__dirname, "../..");

/** מגיש את כל שכבת הנתונים ואת ליבות החשבונאות כ-API מקומי, ישירות מן הקבצים. */
function seriesData() {
  return {
    name: "series-data",
    configureServer(server: any) {
      server.middlewares.use("/api/data", (_req: any, res: any) => {
        const read = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
        const shotsDir = path.join(ROOT, "data/shots");
        const shots = fs.existsSync(shotsDir)
          ? fs.readdirSync(shotsDir).filter((f) => f.endsWith(".json")).map((f) => read(`data/shots/${f}`))
          : [];
        const ledgerDir = path.join(ROOT, "assets/_ledger");
        const ledgers = fs.existsSync(ledgerDir)
          ? fs.readdirSync(ledgerDir).filter((f) => f.endsWith(".json")).map((f) => read(`assets/_ledger/${f}`))
          : [];
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        const opt = (rel: string) =>
          fs.existsSync(path.join(ROOT, rel)) ? read(rel) : null;
        res.end(JSON.stringify({
          canon: read("data/canon.json"),
          characters: opt("data/characters.json"),
          locations: opt("data/locations.json"),
          props: opt("data/props.json"),
          wardrobe: opt("data/wardrobe.json"),
          relationships: opt("data/relationships.json"),
          episodes: opt("data/episodes.json"),
          timeline: opt("data/timeline.json"),
          pipeline: opt("data/generation-pipeline.json"),
          shots, ledgers
        }));
      });
      // מגיש את קובצי הנכסים עצמם לתצוגה Side-by-Side
      server.middlewares.use("/assets", (req: any, res: any, next: any) => {
        const rel = decodeURIComponent((req.url || "").split("?")[0]);
        const file = path.join(ROOT, "assets", rel);
        if (!file.startsWith(path.join(ROOT, "assets")) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return next();
        res.setHeader("Content-Type", file.endsWith(".png") ? "image/png" : "image/jpeg");
        fs.createReadStream(file).pipe(res);
      });
    }
  };
}

export default defineConfig({ plugins: [react(), seriesData()], server: { port: 5180, open: true } });
