#!/usr/bin/env node
/**
 * מייצר את מסמכי השוטים של פרק מתוך data/shots/<EP>.json:
 *   06-shot-list.csv · 07-shot-list.md · 08-image-prompts.md · 09-video-prompts.md
 * שימוש: node tools/export-shot-list/export.mjs [S01E01 ...]   (ללא ארגומנט = כל הפרקים הקיימים)
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT, p as P, loadData, episodeDir, segmentsFor } from "./lib/config.mjs";

const D = loadData();
const canon = D.canon, L = canon.limits;
const eps = D.episodes, chars = D.characters, locs = D.locations;
const wardrobe = D.wardrobe ?? { states: [] };
const props = D.props ?? { props: [] };

const charById = Object.fromEntries(chars.characters.map((c) => [c.id, c]));
const locById = Object.fromEntries(locs.locations.map((l) => [l.id, l]));
const wardrobeById = Object.fromEntries(wardrobe.states.map((w) => [w.id, w]));
const propById = Object.fromEntries(props.props.map((p) => [p.id, p]));

const segs = (shot) => segmentsFor(shot, L);

const EP_DIRS = Object.fromEntries(eps.episodes.map((e) => [e.id, episodeDir(canon, e)]));

const CSV_COLS = [
  "shot_id","episode_id","scene_id","shot_order","start_time","end_time","duration_seconds",
  "location_id","time_of_day","character_ids","wardrobe_ids","prop_ids","shot_size","lens",
  "camera_angle","camera_movement","subject_action","background_action","emotion","dialogue",
  "voiceover","sfx","music","continuity_notes","start_frame_prompt","video_prompt",
  "negative_prompt","transition","generation_status","edit_status","version"
];

const csvCell = (v) => {
  const s = Array.isArray(v) ? v.join("|") : v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function negativeFor(shot, doc) {
  const charNegs = (shot.character_ids || []).map((id) => charById[id]?.negative_prompt).filter(Boolean);
  const locNeg = locById[shot.location_id]?.negative_prompt;
  return [...charNegs, locNeg, chars.global_negative].filter(Boolean).join(", ");
}

function fullPromptBlock(shot, ep, doc) {
  const idents = (shot.character_ids || []).map((id) => charById[id]?.identity_short).filter(Boolean);
  const wards = (shot.wardrobe_ids || []).map((id) => {
    const w = wardrobeById[id];
    return w ? `${charById[w.character_id]?.name_en ?? w.character_id}: ${w.garment} | ${w.jewelry} | שיער: ${w.hair} | מצב: ${w.condition}` : null;
  }).filter(Boolean);
  const loc = locById[shot.location_id];
  const propList = (shot.prop_ids || []).map((id) => `${id} (${propById[id]?.name ?? "?"})`);
  return [
    `SHOT ID: ${shot.shot_id}`,
    `EPISODE: ${ep.id} — ${ep.title}`,
    `SCENE: ${shot.scene_id}`,
    `DURATION: ${shot.duration_seconds}s`,
    `ASPECT RATIO: 16:9`,
    ``,
    `IDENTITY LOCK: ${idents.length ? idents.join(" || ") : "—"}`,
    `SUBJECT: ${(shot.character_ids || []).join(", ") || "—"}`,
    `WARDROBE STATE: ${wards.length ? wards.join(" || ") : "—"}`,
    `LOCATION LOCK: ${shot.location_id} — ${loc?.name ?? "?"} · ${loc?.materials ?? ""}`,
    `TIME OF DAY: ${shot.time_of_day}`,
    `ACTION: ${shot.subject_action}`,
    `EMOTION: ${shot.emotion}`,
    `BACKGROUND ACTION: ${shot.background_action}`,
    `CAMERA POSITION: ${shot.camera_angle}`,
    `SHOT SIZE: ${shot.shot_size}`,
    `LENS: ${shot.lens}`,
    `CAMERA MOVEMENT: ${shot.camera_movement}`,
    `LIGHTING: ${loc ? (shot.time_of_day === "NIGHT" || shot.time_of_day === "DUSK" ? loc.light_night : loc.light_day) : "—"}`,
    `COLOR PALETTE: ${loc?.palette ?? "—"}`,
    `MATERIALS: ${loc?.materials ?? "—"}`,
    `ATMOSPHERE: ${doc.style_lock}`,
    `PROPS: ${propList.length ? propList.join(", ") : "—"}`,
    `CONTINUITY DETAILS: ${shot.continuity_notes}`,
    `START FRAME: ${shot.start_frame_prompt}`,
    `VIDEO / END FRAME: ${shot.video_prompt}`,
    `DIALOGUE OR LIP SYNC: ${shot.dialogue || "—"}`,
    `SOUND INTENTION: ${shot.sfx}${shot.music ? " | MUSIC: " + shot.music : ""}`,
    `TECHNICAL QUALITY: 4K, 24fps, cinema camera, high dynamic range, photoreal`,
    `REVEAL STAGE: ${shot.reveal_stage}`,
    `NEGATIVE PROMPT: ${negativeFor(shot, doc)}`
  ].join("\n");
}

function exportEpisode(epId) {
  const doc = JSON.parse(fs.readFileSync(P(`data/shots/${epId}.json`), "utf8"));
  const ep = eps.episodes.find((e) => e.id === epId);
  const dir = EP_DIRS[epId];
  fs.mkdirSync(P(dir), { recursive: true });
  const total = doc.shots.reduce((s, x) => s + x.duration_seconds, 0);

  // --- CSV ---
  const rows = [CSV_COLS.join(",")];
  for (const s of doc.shots) {
    rows.push(CSV_COLS.map((c) => csvCell(
      c === "episode_id" ? epId
      : c === "negative_prompt" ? negativeFor(s, doc)
      : c === "generation_status" ? (s.generation_status ?? "not_started")
      : c === "edit_status" ? (s.edit_status ?? "not_started")
      : c === "version" ? (s.version ?? "v01")
      : s[c]
    )).join(","));
  }
  fs.writeFileSync(path.join(P(dir), "06-shot-list.csv"), rows.join("\n") + "\n");

  // --- shot list md ---
  const md = [
    `# שוט־ליסט — ${ep.title} (${epId})`, "",
    `**משך כולל:** ${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")} (${total} שניות) · **שוטים:** ${doc.shots.length}`, "",
    `> נוצר אוטומטית מ-\`data/shots/${epId}.json\`. אין לערוך ידנית — ערוך את קובץ הנתונים והרץ \`npm run export-shots\`.`, "",
    "| # | Shot ID | זמן | משך | לוקיישן | גודל | עדשה | תנועה | פעולה |",
    "|---|---|---|---|---|---|---|---|---|",
    ...doc.shots.map((s) => `| ${s.shot_order} | \`${s.shot_id}\` | ${s.start_time.slice(3)} | ${s.duration_seconds}s | ${locById[s.location_id]?.name ?? s.location_id} | ${s.shot_size} | ${s.lens} | ${s.camera_movement} | ${s.subject_action} |`),
    "", "## פירוט מלא", ""
  ];
  for (const s of doc.shots) {
    md.push(
      `### ${s.shot_order}. \`${s.shot_id}\` — ${s.shot_size}`, "",
      `**זמן:** ${s.start_time} → ${s.end_time} (${s.duration_seconds}s) · **לוקיישן:** ${locById[s.location_id]?.name ?? s.location_id} · **שעה:** ${s.time_of_day}`, "",
      `**דמויות:** ${(s.character_ids || []).map((c) => charById[c]?.name ?? c).join(", ") || "—"} · **תלבושת:** ${(s.wardrobe_ids || []).join(", ") || "—"} · **אביזרים:** ${(s.prop_ids || []).join(", ") || "—"}`, "",
      `**עדשה:** ${s.lens} · **זווית:** ${s.camera_angle} · **תנועה:** ${s.camera_movement} · **מעבר:** ${s.transition}`, "",
      `**פעולה:** ${s.subject_action}`, "",
      `**רקע:** ${s.background_action} · **רגש:** ${s.emotion}`, "",
      s.dialogue ? `**דיאלוג:** ${s.dialogue}` : `**דיאלוג:** —`, "",
      `**סאונד:** ${s.sfx}${s.music ? ` · **מוזיקה:** ${s.music}` : ""}`, "",
      `**המשכיות:** ${s.continuity_notes}`, "",
      `**פרעה:** \`${s.reveal_stage}\``, "", "---", ""
    );
  }
  fs.writeFileSync(path.join(P(dir), "07-shot-list.md"), md.join("\n"));

  // --- image prompts ---
  const img = [
    `# פרומפטי תמונה — ${ep.title} (${epId})`, "",
    `**מנוע:** Grok Imagine 2.0 · \`GROK_IMAGE_GEN_MODEL_OVERRIDE=grok-imagine-image-2.0\``, "",
    "```bash",
    `node ${process.env.CLAUDE_PLUGIN_ROOT ?? "."}/scripts/build-shot-manifest.mjs ${epId}`,
    `node ${process.env.CLAUDE_PLUGIN_ROOT ?? "."}/scripts/run-batch.mjs tools/manifests/05-shots-${epId}.json --workers 6`,
    "```", "",
    `> ${doc.shots.length} שוטים. כל פרומפט מתאר **רגע סטטי אחד** — אין רצף פעולות.`, "",
    "---", ""
  ];
  for (const s of doc.shots) {
    img.push(`## \`${s.shot_id}\``, "", "```text", fullPromptBlock(s, ep, doc), "```", "", "---", "");
  }
  fs.writeFileSync(path.join(P(dir), "08-image-prompts.md"), img.join("\n"));

  // --- video prompts ---
  const vid = [
    `# פרומפטי וידאו — ${ep.title} (${epId})`, "",
    `**מנוע:** ${D.pipeline?.video?.engine || "image-to-video"} · **קלט:** פריים הבסיס שאושר`, "",
    `> **עיקרון הפעולה היחידה:** פעולה מרכזית אחת, תנועת מצלמה אחת, לכל שוט.`, "",
    "---", ""
  ];
  for (const s of doc.shots) {
    vid.push(
      `## \`${s.shot_id}\` — ${s.duration_seconds}s`, "",
      `**פריים בסיס:** \`assets/05-shots/${epId}/${s.shot_id.toLowerCase().replace(/_/g, "-")}-1.jpg\``, "",
      "```text",
      `START FRAME: ${s.start_frame_prompt}`,
      ``,
      `MOTION: ${s.video_prompt}`,
      ``,
      `DO NOT CHANGE: identity, wardrobe colours, jewellery, props, lighting direction, time of day, background layout.`,
      `CAMERA: ${s.camera_movement} only. No additional moves.`,
      `DURATION: ${s.duration_seconds}s`,
      `NEGATIVE: ${negativeFor(s, doc)}`,
      "```", "",
      s.dialogue ? `**⚠ שוט דיאלוג — Lip Sync:** ${s.dialogue}` : "",
      ...(segs(s) ? [
        "", `### ⚙ ייצור במקטעים — ${s.duration_seconds}s`, "",
        `> מעל 14 שניות מודלי וידאו מתחילים למרוף. השוט מיוצר ב-${segs(s).length} מקטעים ומחובר בעריכה בקאט בלתי נראה.`, "",
        "| # | משך | תפקיד |", "|---|---|---|",
        ...segs(s).map((g) => `| ${g.index}/${g.of} | ${g.seconds}s | ${g.role} |`), ""
      ] : []),
      "", "---", ""
    );
  }
  fs.writeFileSync(path.join(P(dir), "09-video-prompts.md"), vid.join("\n"));

  console.log(`${epId}: ${doc.shots.length} shots · ${total}s · exported 06/07/08/09 → ${dir}`);
  return { epId, shots: doc.shots.length, seconds: total };
}

const targets = process.argv.slice(2).length
  ? process.argv.slice(2)
  : fs.readdirSync(P("data/shots")).filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", ""));

const results = targets.map(exportEpisode);
console.log(`\ntotal: ${results.length} episodes · ${results.reduce((s, r) => s + r.shots, 0)} shots · ${results.reduce((s, r) => s + r.seconds, 0)}s`);
