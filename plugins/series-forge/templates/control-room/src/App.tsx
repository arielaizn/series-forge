import { useEffect, useState } from "react";
import type { Data, Shot, Episode } from "./types";

/* ---------- סטטוסים ---------- */
const STATUS = [
  { id: "not_started", he: "לא התחיל", cls: "p-idle" },
  { id: "base_image", he: "תמונת בסיס", cls: "p-lapis" },
  { id: "video_draft", he: "וידאו בטיוטה", cls: "p-warn" },
  { id: "needs_fix", he: "דורש תיקון", cls: "p-bad" },
  { id: "approved", he: "מאושר", cls: "p-ok" },
  { id: "edited", he: "נערך", cls: "p-ok" },
  { id: "final", he: "סופי", cls: "p-ok" }
] as const;
type StatusId = typeof STATUS[number]["id"];
const LS = "series-forge:status";

const loadStatus = (): Record<string, StatusId> => {
  try { return JSON.parse(localStorage.getItem(LS) || "{}"); } catch { return {}; }
};
const saveStatus = (s: Record<string, StatusId>) => {
  try { localStorage.setItem(LS, JSON.stringify(s)); } catch { /* private mode */ }
};

const assetUrl = (epId: string, shotId: string) =>
  `/assets/05-shots/${epId}/${shotId.toLowerCase().replace(/_/g, "-")}-1.jpg`;

function Copy({ text, label = "העתק" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className={"btn" + (done ? " copied" : "")} onClick={(e) => {
      e.stopPropagation();
      navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1400); });
    }}>{done ? "הועתק ✓" : label}</button>
  );
}

export default function App() {
  const [d, setD] = useState<Data | null>(null);
  const [view, setView] = useState<string>("overview");
  const [status, setStatus] = useState<Record<string, StatusId>>(loadStatus);
  const [q, setQ] = useState("");
  const [fChar, setFChar] = useState(""); const [fLoc, setFLoc] = useState("");
  const [fStatus, setFStatus] = useState(""); const [fProp, setFProp] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => { fetch("/api/data").then((r) => r.json()).then(setD); }, []);
  useEffect(() => { saveStatus(status); }, [status]);

  if (!d) return <div style={{ padding: 40 }} className="muted">טוען את שכבת הנתונים…</div>;

  const charById = Object.fromEntries((d.characters?.characters ?? []).map((c) => [c.id, c]));
  const locById = Object.fromEntries((d.locations?.locations ?? []).map((l) => [l.id, l]));
  const propById = Object.fromEntries((d.props?.props ?? []).map((p) => [p.id, p]));
  const wardById = Object.fromEntries((d.wardrobe?.states ?? []).map((w) => [w.id, w]));
  const shotDocByEp = Object.fromEntries(d.shots.map((s) => [s.episode_id, s]));
  const allShots = d.shots.flatMap((doc) => doc.shots.map((s) => ({ ...s, episode_id: doc.episode_id })));

  const generated = new Set<string>();
  d.ledgers.forEach((l) => Object.values(l.entries || {}).forEach((e) => { if (e.ok) generated.add(e.id); }));
  const totalCost = d.ledgers.reduce((a, l) => a + (l.summary?.costUsd || 0), 0);
  const assetCount = d.ledgers.reduce((a, l) => a + Object.values(l.entries || {}).filter((e) => e.ok).length, 0);

  const effective = (s: Shot & { episode_id: string }): StatusId =>
    status[s.shot_id] ?? (generated.has(s.shot_id) ? "base_image" : "not_started");

  const totalSeconds = allShots.reduce((a, s) => a + s.duration_seconds, 0);
  const LIM = d.canon.limits;
  const doneShots = allShots.filter((s) => ["approved", "edited", "final"].includes(effective(s))).length;

  /* ---------- ניווט ---------- */
  const Nav = ({ id, label, n }: { id: string; label: string; n?: number | string }) => (
    <button className={"nav" + (view === id ? " on" : "")} onClick={() => { setView(id); setOpen(null); }}>
      {label}{n !== undefined && <span className="n">{n}</span>}
    </button>
  );

  /* ---------- שוט ---------- */
  const ShotRow = ({ s }: { s: Shot & { episode_id: string } }) => {
    const st = effective(s);
    const meta = STATUS.find((x) => x.id === st)!;
    const isOpen = open === s.shot_id;
    const doc = shotDocByEp[s.episode_id];
    const idents = s.character_ids.map((c) => charById[c]?.identity_short).filter(Boolean);
    const wards = s.wardrobe_ids.map((w) => wardById[w]).filter(Boolean);
    const negative = [
      ...s.character_ids.map((c) => charById[c]?.negative_prompt).filter(Boolean),
      (d.characters?.global_negative ?? "")
    ].join(", ");
    const fullPrompt = [
      doc?.style_lock,
      idents.length ? `IDENTITY LOCK — ${idents.join(" | ")}` : "",
      wards.length ? `WARDROBE — ${wards.map((w) => `${charById[w.character_id]?.name_alt}: ${w.garment}. ${w.jewelry}.`).join(" ")}` : "",
      `SHOT — ${s.start_frame_prompt}`,
      `FRAMING — ${s.shot_size}, ${s.lens} lens. 16:9 cinematic frame.`,
      `NEGATIVE: ${negative}.`
    ].filter(Boolean).join("\n");
    const videoPrompt = [
      `START FRAME: ${s.start_frame_prompt}`, "",
      `MOTION: ${s.video_prompt}`, "",
      "DO NOT CHANGE: identity, wardrobe colours, jewellery, props, lighting direction, time of day, background layout.",
      `CAMERA: ${s.camera_movement} only.`, `DURATION: ${s.duration_seconds}s`,
      `NEGATIVE: ${negative}`
    ].join("\n");
    const segments = s.duration_seconds > LIM.max_shot_seconds ? Math.ceil(s.duration_seconds / LIM.segment_max_seconds) : 0;

    return (
      <div className="shot">
        <div className="shot-h" onClick={() => setOpen(isOpen ? null : s.shot_id)}>
          <span className="id">{s.shot_id}</span>
          <span className="d">{s.start_time.slice(3)} · {s.duration_seconds}s</span>
          <span className="a">{s.subject_action}</span>
          {segments > 0 && <span className="pill p-idle">{segments} מקטעים</span>}
          {s.reveal_stage && s.reveal_stage !== "ABSENT" && <span className="pill p-bad">{s.reveal_stage}</span>}
          <span className={"pill " + meta.cls}>{meta.he}</span>
        </div>
        {isOpen && (
          <div className="shot-b">
            <div className="kv">
              <b>לוקיישן</b><span>{locById[s.location_id]?.name} · {s.time_of_day}</span>
              <b>דמויות</b><span>{s.character_ids.map((c) => charById[c]?.name).join(", ") || "—"}</span>
              <b>תלבושת</b><span className="mono">{s.wardrobe_ids.join(", ") || "—"}</span>
              <b>אביזרים</b><span>{s.prop_ids.map((p) => propById[p]?.name).join(", ") || "—"}</span>
              <b>מצלמה</b><span>{s.shot_size} · {s.lens} · {s.camera_angle} · {s.camera_movement}</span>
              <b>רגש</b><span>{s.emotion}</span>
              {s.dialogue && <><b>דיאלוג</b><span>{s.dialogue}</span></>}
              <b>סאונד</b><span>{s.sfx}{s.music ? ` · מוזיקה: ${s.music}` : ""}</span>
              <b>המשכיות</b><span>{s.continuity_notes}</span>
            </div>

            <div className="filters" style={{ marginTop: 14 }}>
              {STATUS.map((x) => (
                <button key={x.id} className={"btn" + (st === x.id ? " copied" : "")}
                  onClick={() => setStatus({ ...status, [s.shot_id]: x.id })}>{x.he}</button>
              ))}
            </div>

            <div className="grid2">
              <div>
                <div className="lbl"><span>פרומפט תמונה</span><Copy text={fullPrompt} /></div>
                <pre>{fullPrompt}</pre>
              </div>
              <div>
                <div className="lbl"><span>פרומפט וידאו</span><Copy text={videoPrompt} /></div>
                <pre>{videoPrompt}</pre>
              </div>
            </div>

            {generated.has(s.shot_id) && (
              <div style={{ marginTop: 14 }}>
                <div className="lbl"><span>פריים בסיס שנוצר</span></div>
                <img className="thumb" src={assetUrl(s.episode_id, s.shot_id)} alt={s.shot_id} loading="lazy" />
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  /* ---------- מסננים ---------- */
  const filtered = allShots.filter((s) => {
    if (fChar && !s.character_ids.includes(fChar)) return false;
    if (fLoc && s.location_id !== fLoc) return false;
    if (fProp && !s.prop_ids.includes(fProp)) return false;
    if (fStatus && effective(s) !== fStatus) return false;
    if (q) {
      const hay = `${s.shot_id} ${s.subject_action} ${s.dialogue} ${s.continuity_notes} ${s.emotion}`.toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  });

  const exportCsv = () => {
    const cols = ["shot_id","episode_id","start_time","duration_seconds","location_id","character_ids","shot_size","lens","camera_movement","subject_action","dialogue","status"];
    const rows = [cols.join(",")].concat(filtered.map((s) => cols.map((c) => {
      const v = c === "status" ? effective(s) : (s as any)[c];
      const t = Array.isArray(v) ? v.join("|") : String(v ?? "");
      return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    }).join(",")));
    const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "shots.csv"; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">{d.canon.title}<small>{d.canon.season_title ?? ""}</small></div>
        <div className="tagline">{d.canon.tagline ?? ""}</div>

        <div className="navgroup">הפקה</div>
        <Nav id="overview" label="סקירה" />
        <Nav id="shots" label="כל השוטים" n={allShots.length} />
        <Nav id="continuity" label="המשכיות" />
        <Nav id="assets" label="נכסים" n={assetCount} />

        <div className="navgroup">{d.canon.season_title ?? "עונה"}</div>
        {(d.episodes?.episodes ?? []).map((e) => {
          const doc = shotDocByEp[e.id];
          return <Nav key={e.id} id={"ep:" + e.id} label={`${e.number}. ${e.title}`} n={doc ? doc.shots.length : "—"} />;
        })}

        <div className="navgroup">תנ״ך</div>
        <Nav id="characters" label="דמויות" n={(d.characters?.characters ?? []).length} />
        <Nav id="locations" label="לוקיישנים" n={(d.locations?.locations ?? []).length} />
        <Nav id="props" label="אביזרים" n={(d.props?.props ?? []).length} />
        <Nav id="timeline" label="ציר זמן" n={(d.timeline?.days ?? []).length} />
      </aside>

      <main className="main">
        {/* ---------- סקירה ---------- */}
        {view === "overview" && (() => {
          const byStage: Record<string, number> = {};
          allShots.forEach((s) => { const k = effective(s); byStage[k] = (byStage[k] || 0) + 1; });
          return (<>
            <h1>חדר בקרה</h1>
            <div className="sub">
              {[d.pipeline?.image?.engine, d.pipeline?.video?.engine,
                d.pipeline?.audio?.music_and_sfx?.engine, d.pipeline?.edit?.engine]
                .filter(Boolean).join(" → ") || "הגדר את data/generation-pipeline.json"}
            </div>
            <div className="cards">
              <div className="card"><div className="k">פרקים</div><div className="v">{(d.episodes?.episodes ?? []).length}</div><div className="m">{d.canon.season_title ?? ""}</div></div>
              <div className="card"><div className="k">שוטים</div><div className="v">{allShots.length}</div><div className="m">{Math.floor(totalSeconds/60)}:{String(totalSeconds%60).padStart(2,"0")} סה״כ</div></div>
              <div className="card"><div className="k">פריימי בסיס</div><div className="v">{allShots.filter((s)=>generated.has(s.shot_id)).length}</div>
                <div className="m">מתוך {allShots.length}</div>
                <div className="bar"><i style={{width:`${Math.round(allShots.filter((s)=>generated.has(s.shot_id)).length/allShots.length*100)}%`}}/></div></div>
              <div className="card"><div className="k">מאושר ומעלה</div><div className="v">{doneShots}</div>
                <div className="bar"><i style={{width:`${Math.round(doneShots/allShots.length*100)}%`}}/></div></div>
              <div className="card"><div className="k">נכסים שנוצרו</div><div className="v">{assetCount}</div><div className="m">כולל דמויות, לוקיישנים, אביזרים</div></div>
              <div className="card"><div className="k">עלות גנרציה</div><div className="v">${totalCost.toFixed(2)}</div><div className="m">{d.pipeline?.image?.engine ?? ""}</div></div>
            </div>

            <h2>התקדמות לפי פרק</h2>
            <table><thead><tr><th>#</th><th>פרק</th><th>יום</th><th>שוטים</th><th>משך</th><th>פריימים</th><th>חשיפה</th><th>קליף־האנגר</th></tr></thead><tbody>
              {(d.episodes?.episodes ?? []).map((e) => {
                const doc = shotDocByEp[e.id]; const sh = doc?.shots ?? [];
                const sec = sh.reduce((a, x) => a + x.duration_seconds, 0);
                const gen = sh.filter((x) => generated.has(x.shot_id)).length;
                return (<tr key={e.id}>
                  <td className="mono">{e.number}</td>
                  <td><b>{e.title}</b><div className="muted" style={{fontSize:11}}>{e.title_alt}</div></td>
                  <td className="mono">{(e.days ?? []).join(", ")}</td>
                  <td className="mono">{sh.length}</td>
                  <td className="mono">{Math.floor(sec/60)}:{String(sec%60).padStart(2,"0")}</td>
                  <td><span className={"pill " + (gen===sh.length&&sh.length?"p-ok":gen?"p-warn":"p-idle")}>{gen}/{sh.length}</span></td>
                  <td><span className={"pill " + (e.reveal_stage==="FULL"?"p-bad":e.reveal_stage&&e.reveal_stage!=="ABSENT"?"p-warn":"p-idle")}>{e.reveal_stage ?? "—"}</span></td>
                  <td style={{fontSize:12}} className="muted">{e.cliffhanger}</td>
                </tr>);
              })}
            </tbody></table>

            <h2>סטטוס שוטים</h2>
            <div className="cards">
              {STATUS.map((x) => (
                <div className="card" key={x.id}>
                  <div className="k">{x.he}</div><div className="v">{byStage[x.id] || 0}</div>
                </div>
              ))}
            </div>
          </>);
        })()}

        {/* ---------- כל השוטים ---------- */}
        {view === "shots" && (<>
          <h1>כל השוטים</h1>
          <div className="sub">{filtered.length} מתוך {allShots.length}</div>
          <div className="filters">
            <input type="search" placeholder="חיפוש בפעולה, דיאלוג, המשכיות…" value={q} onChange={(e)=>setQ(e.target.value)} />
            <select value={fChar} onChange={(e)=>setFChar(e.target.value)}><option value="">כל הדמויות</option>
              {(d.characters?.characters ?? []).map((c)=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select value={fLoc} onChange={(e)=>setFLoc(e.target.value)}><option value="">כל הלוקיישנים</option>
              {(d.locations?.locations ?? []).map((l)=><option key={l.id} value={l.id}>{l.name}</option>)}</select>
            <select value={fProp} onChange={(e)=>setFProp(e.target.value)}><option value="">כל האביזרים</option>
              {(d.props?.props ?? []).map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <select value={fStatus} onChange={(e)=>setFStatus(e.target.value)}><option value="">כל הסטטוסים</option>
              {STATUS.map((x)=><option key={x.id} value={x.id}>{x.he}</option>)}</select>
            <button className="btn" onClick={exportCsv}>Export CSV</button>
          </div>
          {filtered.map((s)=><ShotRow key={s.shot_id} s={s} />)}
        </>)}

        {/* ---------- פרק ---------- */}
        {view.startsWith("ep:") && (() => {
          const ep = (d.episodes?.episodes ?? []).find((e) => e.id === view.slice(3))!;
          const doc = shotDocByEp[ep.id]; const sh = doc?.shots ?? [];
          const sec = sh.reduce((a,x)=>a+x.duration_seconds,0);
          const gen = sh.filter((x)=>generated.has(x.shot_id)).length;
          return (<>
            <h1>{ep.number}. {ep.title}</h1>
            <div className="sub">{ep.title_alt} · {(ep.days ?? []).map((x)=>(d.canon.day_label_template ?? "יום {n}").replace("{n}", String(x))).join(" + ")} · POV: {charById[ep.pov]?.name}</div>
            <div className="alert ok"><b>Logline:</b> {ep.logline}</div>
            <div className="cards">
              <div className="card"><div className="k">שוטים</div><div className="v">{sh.length}</div></div>
              <div className="card"><div className="k">משך</div><div className="v">{Math.floor(sec/60)}:{String(sec%60).padStart(2,"0")}</div><div className="m">יעד {Math.floor(ep.target_seconds/60)}:{String(ep.target_seconds%60).padStart(2,"0")}</div></div>
              <div className="card"><div className="k">פריימי בסיס</div><div className="v">{gen}</div>
                <div className="bar"><i style={{width:`${sh.length?Math.round(gen/sh.length*100):0}%`}}/></div></div>
              <div className="card"><div className="k">דמויות מדברות</div><div className="v">{ep.speaking_characters.length}</div><div className="m">מקסימום {LIM.max_speaking_per_episode}</div></div>
              <div className="card"><div className="k">לוקיישנים</div><div className="v">{ep.locations.length}</div><div className="m">מקסימום {LIM.max_locations_per_episode}</div></div>
            </div>
            <h2>Beat Sheet</h2>
            <table><tbody>
              {[["Hook",ep.hook],["Inciting Incident",ep.inciting_incident],["Turn 1",ep.turn_1],
                ["Midpoint",ep.midpoint],["Turn 2",ep.turn_2],["החלטה רגשית",ep.emotional_decision],
                ["Cliffhanger",ep.cliffhanger]].map(([k,v])=>(
                <tr key={k as string}><td style={{width:150}}><b>{k}</b></td><td>{v}</td></tr>))}
            </tbody></table>
            <h2>שוטים</h2>
            {sh.length ? sh.map((s)=><ShotRow key={s.shot_id} s={{...s, episode_id: ep.id}} />)
              : <div className="alert">טרם נבנה שוט־ליסט לפרק זה.</div>}
          </>);
        })()}

        {/* ---------- המשכיות ---------- */}
        {view === "continuity" && (() => {
          const issues: string[] = [];
          const ALLOWED: Record<string,string> = d.canon.reveal?.per_episode ?? {};
          const ORDER: Record<string,number> = Object.fromEntries(
            (d.canon.reveal?.stages ?? []).map((s, i) => [s, i]));
          allShots.forEach((s) => {
            if (ALLOWED[s.episode_id] && ORDER[s.reveal_stage] > ORDER[ALLOWED[s.episode_id]])
              issues.push(`${s.shot_id} חושף פרעה בשלב ${s.reveal_stage} ב-${s.episode_id}`);
            s.wardrobe_ids.forEach((w) => {
              const st = wardById[w];
              if (!st) issues.push(`${s.shot_id} תלבושת לא רשומה ${w}`);
              else if (!st.episodes.includes(s.episode_id)) issues.push(`${s.shot_id} תלבושת ${w} אינה מותרת ב-${s.episode_id}`);
              else if (!s.character_ids.includes(st.character_id)) issues.push(`${s.shot_id} תלבושת ${w} של דמות שאינה בשוט`);
            });
          });
          return (<>
            <h1>המשכיות</h1>
            <div className="sub">בדיקה חיה מול הקאנון</div>
            {issues.length
              ? issues.map((i,k)=><div className="alert" key={k}>🔴 {i}</div>)
              : <div className="alert ok">✅ אין סתירות המשכיות. חשיפת פרעה, תלבושות ושיוך דמויות תקינים בכל {allShots.length} השוטים.</div>}
            <h2>סולם החשיפה לפי פרק</h2>
            <table><thead><tr><th>פרק</th><th>מותר</th><th>שוטים חורגים מ-ABSENT</th></tr></thead><tbody>
              {(d.episodes?.episodes ?? []).map((e)=>{
                const sh = (shotDocByEp[e.id]?.shots ?? []).filter((s)=>s.reveal_stage!=="ABSENT");
                return <tr key={e.id}><td>{e.number}. {e.title}</td>
                  <td><span className={"pill "+(ALLOWED[e.id]==="FULL"?"p-bad":ALLOWED[e.id]==="ABSENT"?"p-idle":"p-warn")}>{ALLOWED[e.id]}</span></td>
                  <td className="mono">{sh.map((s)=>s.shot_id).join(", ")||"—"}</td></tr>;
              })}
            </tbody></table>
            <h2>מצבי לבוש</h2>
            <table><thead><tr><th>מזהה</th><th>דמות</th><th>פרקים</th><th>מצב</th></tr></thead><tbody>
              {(d.wardrobe?.states ?? []).map((w)=>(<tr key={w.id}>
                <td className="mono">{w.id}</td><td>{charById[w.character_id]?.name}</td>
                <td className="mono">{w.episodes.join(", ")}</td><td>{w.condition}</td></tr>))}
            </tbody></table>
          </>);
        })()}

        {/* ---------- נכסים ---------- */}
        {view === "assets" && (<>
          <h1>נכסים</h1>
          <div className="sub">{assetCount} נכסים · ${totalCost.toFixed(2)} · {d.pipeline?.image?.engine ?? ""}</div>
          {d.ledgers.map((l)=>{
            const ok = Object.values(l.entries||{}).filter((e)=>e.ok);
            return (<div key={l.batch}>
              <h2>{l.batch} <span className="muted" style={{fontSize:12,fontWeight:400}}>
                {ok.length} נכסים{l.summary?` · $${l.summary.costUsd} · ${l.summary.minutes} דק׳`:""}</span></h2>
              <div className="cards">
                {ok.slice(0,60).map((e)=>(
                  <div className="card" key={e.id} style={{padding:8}}>
                    <img className="thumb" loading="lazy"
                      src={"/assets/"+(e.file||"").split("/assets/")[1]} alt={e.id}/>
                    <div className="mono" style={{marginTop:6,fontSize:9.5}}>{e.id}</div>
                  </div>))}
              </div>
            </div>);
          })}
        </>)}

        {/* ---------- דמויות ---------- */}
        {view === "characters" && (<>
          <h1>דמויות</h1><div className="sub">{(d.characters?.characters ?? []).length} דמויות קאנוניות</div>
          {(d.characters?.characters ?? []).map((c)=>(
            <div className="shot" key={c.id}>
              <div className="shot-h" onClick={()=>setOpen(open===c.id?null:c.id)}>
                <span className="id">{c.id}</span>
                <span className="a"><b>{c.name}</b> · {c.role} · גיל {c.age}</span>
                <span className="pill p-idle">{allShots.filter((s)=>s.character_ids.includes(c.id)).length} שוטים</span>
              </div>
              {open===c.id && (<div className="shot-b">
                <div className="kv">
                  <b>צללית</b><span>{c.silhouette_lock}</span>
                  <b>רצון</b><span>{c.want}</span><b>צורך</b><span>{c.need}</span>
                  <b>פחד</b><span>{c.fear}</span><b>סוד</b><span>{c.secret}</span>
                  <b>שקר עצמי</b><span>{c.self_lie}</span>
                  <b>קשת</b><span>{c.arc_season}</span>
                  <b>קול</b><span>{c.voice.register} · {c.voice.pace} · {c.voice.texture}</span>
                  <b>הנחיית משחק</b><span>{c.voice.direction}</span>
                </div>
                <div className="grid2">
                  <div><div className="lbl"><span>IDENTITY LOCK</span><Copy text={c.identity_short}/></div><pre>{c.identity_short}</pre></div>
                  <div><div className="lbl"><span>MASTER IDENTITY PROMPT</span><Copy text={c.master_identity_prompt}/></div><pre>{c.master_identity_prompt}</pre></div>
                </div>
                <div style={{marginTop:14}}>
                  <div className="lbl"><span>פספורט</span></div>
                  <img className="thumb" style={{maxWidth:460}} loading="lazy"
                    src={`/assets/01-characters/passport/${c.id.toLowerCase().replace(/_/g,"-")}-passport-1.jpg`} alt={c.name}/>
                </div>
              </div>)}
            </div>))}
        </>)}

        {/* ---------- לוקיישנים ---------- */}
        {view === "locations" && (<>
          <h1>לוקיישנים</h1><div className="sub">{(d.locations?.locations ?? []).length} לוקיישנים</div>
          {(d.locations?.locations ?? []).map((l)=>(
            <div className="shot" key={l.id}>
              <div className="shot-h" onClick={()=>setOpen(open===l.id?null:l.id)}>
                <span className="id">{l.id}</span>
                <span className="a"><b>{l.name}</b> · {l.story_function}</span>
                <span className="pill p-idle">{allShots.filter((s)=>s.location_id===l.id).length} שוטים</span>
              </div>
              {open===l.id && (<div className="shot-b">
                <div className="kv">
                  <b>פלטה</b><span>{l.palette}</span><b>חומרים</b><span>{l.materials}</span>
                  <b>יום</b><span>{l.light_day}</span><b>לילה</b><span>{l.light_night}</span>
                  <b>צליל</b><span>{l.sound}</span><b>גישה</b><span>{l.access}</span>
                </div>
                <h2 style={{fontSize:13}}>מצבי המשכיות</h2>
                <table><tbody>{Object.entries(l.continuity_states).map(([k,v])=>(
                  <tr key={k}><td className="mono" style={{width:150}}>{k}</td><td>{v}</td></tr>))}</tbody></table>
                <div className="split" style={{marginTop:14}}>
                  {["establishing","interior","night"].map((v)=>(
                    <div key={v}><div className="lbl"><span>{v}</span></div>
                      <img className="thumb" loading="lazy"
                        src={`/assets/02-locations/${l.id.toLowerCase().replace(/_/g,"-")}-${v}-1.jpg`} alt={v}/></div>))}
                </div>
              </div>)}
            </div>))}
        </>)}

        {/* ---------- אביזרים ---------- */}
        {view === "props" && (<>
          <h1>אביזרים</h1><div className="sub">{(d.props?.props ?? []).length} אביזרים · {(d.props?.props ?? []).filter((p)=>p.class==="story").length} עלילתיים</div>
          {(d.props?.props ?? []).map((p)=>(
            <div className="shot" key={p.id}>
              <div className="shot-h" onClick={()=>setOpen(open===p.id?null:p.id)}>
                <span className="id">{p.id}</span>
                <span className="a"><b>{p.name}</b> · {p.function}</span>
                <span className={"pill "+(p.class==="story"?"p-lapis":"p-idle")}>{p.class}</span>
                <span className="pill p-idle">{allShots.filter((s)=>s.prop_ids.includes(p.id)).length} שוטים</span>
              </div>
              {open===p.id && (<div className="shot-b">
                <div className="kv"><b>תיאור</b><span>{p.description}</span></div>
                <h2 style={{fontSize:13}}>מצבי המשכיות</h2>
                <ul className="mono" style={{fontSize:11}}>{p.continuity_states.map((s)=><li key={s}>{s}</li>)}</ul>
                <img className="thumb" style={{maxWidth:460}} loading="lazy"
                  src={`/assets/03-props/${p.id.toLowerCase().replace(/_/g,"-")}-lock-1.jpg`} alt={p.name}/>
              </div>)}
            </div>))}
        </>)}

        {/* ---------- ציר זמן ---------- */}
        {view === "timeline" && (<>
          <h1>ציר זמן</h1><div className="sub">{d.timeline?.days?.length ?? 0} ימים · אין טלפורטציה</div>
          <div className="tl">
            {(d.timeline?.days ?? []).map((day: any)=>(
              <div className="tl-day" key={day.day+day.episode}>
                <h3>{day.label_he} <span className="muted" style={{fontSize:11,fontWeight:400}}>{day.episode}</span></h3>
                <table><tbody>{day.beats.map((b: any,i: number)=>(
                  <tr key={i}><td className="mono" style={{width:80}}>{b.time}</td>
                    <td style={{width:150}}>{locById[b.location]?.name ?? b.location}</td>
                    <td>{b.event}</td></tr>))}</tbody></table>
                <div className="muted" style={{fontSize:11,marginTop:6}}>
                  מנעול הידע: {(day.state?.knows ?? []).length
                    ? (day.state.knows as string[]).map((c)=>charById[c]?.name ?? c).join(", ")
                    : "אף אחד"}
                </div>
              </div>))}
          </div>
        </>)}
      </main>
    </div>
  );
}
