#!/usr/bin/env node
/**
 * בונה מניפסט פריימי־בסיס לפרק, מתוך data/shots/<EP>.json.
 * כל פרומפט מורכב מ: style lock + identity locks של הדמויות בשוט + wardrobe + הפרומפט של השוט + negative.
 * שימוש: node tools/generate-assets/build-shot-manifest.mjs S01E01
 */
import fs from "node:fs";
import { ROOT, p as P, loadData } from "./lib/config.mjs";

/** מונחי זווית מצלמה בעברית → אנגלית, כדי שהפרומפט יישאר אחיד באנגלית. */
const ANGLE_EN = [
  ["גובה עין הסוס", "at the horse's eye level"],
  ["גובה עין", "eye level"],
  ["גובה חזה", "chest height"],
  ["גובה כתף", "shoulder height"],
  ["גובה יד", "hand height"],
  ["גובה נמוך, כמעט מהקרקע", "very low, almost at ground level"],
  ["נמוך, מלמטה למעלה", "low angle looking up"],
  ["מוגבה מעט, מבמת השומרים", "slightly elevated, from the guard platform"],
  ["מוגבה, מן החומה הנמוכה", "elevated, from the low wall"],
  ["מלמעלה, ניצב לשולחן", "directly overhead, perpendicular to the table"],
  ["ניצב, מלמעלה", "directly overhead"],
  ["ניצב לדלתות", "perpendicular to the doors"],
  ["פרופיל שלושת רבעי", "three-quarter profile"],
  ["פרופיל", "profile"],
  ["מאחור ומעט מהצד", "from behind and slightly to the side"],
  ["מאחור", "from behind"],
  ["סימטרי אל קשת השער", "symmetrical to the gate arch"],
  ["סימטרי", "symmetrical"],
  ["מעט מלפנים", "slightly frontal"],
  ["מעט מלמטה", "slightly low"],
  ["טלה אל הדרך", "telephoto down the road"],
  ["מרכזי", "centred"],
  ["OVER THE SHOULDER מעל כתף השומר", "over the guard's shoulder"],
  ["REVERSE", "reverse angle"]
];
const angleEn = (he) => {
  if (!he) return "";
  let out = he;
  for (const [h, e] of ANGLE_EN) out = out.split(h).join(e);
  return /[\u0590-\u05FF]/.test(out) ? "" : out;
};

const ep = process.argv[2];
if (!ep) { console.error("usage: build-shot-manifest.mjs <EPISODE_ID>"); process.exit(1); }

/** כל פריים עם קהל מקבל אילוץ גיוון — docs/09 סעיף 4 דורש זאת, והמודל לא עושה זאת מעצמו. */
const CROWD_RE = /crowd|people|onlookers|congregation|labourers|workers|soldiers|figures|bystanders|mourners|families/i;
const CROWD_LOCK =
  "CROWD — the crowd must NOT look uniform. Mix ages: children, adolescents, adults, the elderly. " +
  "Mix genders: women and men in roughly equal number. Mix complexions and origins: Nile-valley Egyptians, " +
  "Nubians, Libyans, Canaanites, West-Semitic people. Mix dress: coarse patched undyed linen, dyed wraps, " +
  "headscarves, bare heads, shaved heads, long hair, braids, head cloths. Mix posture and attention: some " +
  "facing away, some crouching, some holding children, some carrying baskets or water jars. No two figures " +
  "identically dressed, no rows of identical shaved heads, no regimented spacing.";
const CROWD_NEG =
  "no uniform crowd, no identical clothing across figures, no rows of identical shaved heads, " +
  "no all-male crowd, no all-adult crowd, no regimented ranks, no cloned faces, no evenly spaced figures";

const D = loadData();
const shotsDoc = JSON.parse(fs.readFileSync(P(`data/shots/${ep}.json`), "utf8"));
const chars = D.characters;
const wardrobe = D.wardrobe ?? { states: [] };
const charById = Object.fromEntries(chars.characters.map((c) => [c.id, c]));
const wardrobeById = Object.fromEntries(wardrobe.states.map((w) => [w.id, w]));

const items = shotsDoc.shots.map((s) => {
  const idents = (s.character_ids || []).map((id) => charById[id]?.identity_short).filter(Boolean);
  const wards = (s.wardrobe_ids || []).map((id) => {
    const w = wardrobeById[id];
    if (!w) return null;
    return `${charById[w.character_id]?.name ?? w.character_id} wears: ${w.garment}. ${w.jewelry}. Hair: ${w.hair}. Condition: ${w.condition}.`;
  }).filter(Boolean);
  const charNegs = (s.character_ids || []).map((id) => charById[id]?.negative_prompt).filter(Boolean).join(", ");

  const text = `${s.start_frame_prompt} ${s.background_action} ${s.subject_action}`;
  // שוט שהוגדר במפורש כריק מאנשים לא מקבל מנעול קהל — הריק הוא הסובייקט שלו.
  const deliberatelyEmpty = /no people|nobody in frame|no one in frame|absolutely no people|no figures/i.test(s.start_frame_prompt);
  const hasCrowd = !deliberatelyEmpty && CROWD_RE.test(text);

  const prompt = [
    shotsDoc.style_lock,
    idents.length ? `IDENTITY LOCK — ${idents.join(" | ")}` : "",
    wards.length ? `WARDROBE — ${wards.join(" ")}` : "",
    `SHOT — ${s.start_frame_prompt}`,
    hasCrowd ? CROWD_LOCK : "",
    `FRAMING — ${s.shot_size}, ${s.lens} lens${angleEn(s.camera_angle) ? ", camera " + angleEn(s.camera_angle) : ""}. 16:9 cinematic frame.`,
    `NEGATIVE: ${charNegs ? charNegs + ", " : ""}${hasCrowd ? CROWD_NEG + ", " : ""}${chars.global_negative}.`
  ].filter(Boolean).join("\n");

  return {
    id: s.shot_id,
    name: s.shot_id,
    out: `assets/05-shots/${ep}`,
    aspect: "16:9",
    prompt
  };
});

fs.mkdirSync(P("tools/manifests"), { recursive: true });
const outPath = `tools/manifests/05-shots-${ep}.json`;
fs.writeFileSync(P(outPath), JSON.stringify({ batch: `05-shots-${ep}`, note: `פריימי בסיס לשוטים של ${ep}`, items }, null, 2));
console.log(`${outPath} — ${items.length} shots`);
console.log(`avg prompt length: ${Math.round(items.reduce((s, i) => s + i.prompt.length, 0) / items.length)} chars`);
