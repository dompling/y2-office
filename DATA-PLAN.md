# Data Plan

No external data sources: the artifact is populated by user input and its own actions.

Build-time image: Gemini member avatar is Gemini's own four-point sparkle icon,
sourced via image search from https://www.xyao.top/assets/tool-icons/gemini.png
(source page https://www.xyao.top/), preflighted and copied into
`client/src/assets/gemini.png` (padded on white so the circular head crop
keeps the star points). Other member avatars are local files in the same folder.

Build-time image: GPT member （大宝， ChatGPT Dots) avatar is GPT's own
black knot icon, sourced via image search from
https://alex-design.ro/wp-content/uploads/2026/09/chatgpt-logo.png
(source page https://alex-design.ro/portofoliu/), preflighted and
copied into `client/src/assets/gpt.png` (padded on white so the
circular head crop keeps the mark's edges).

Renovation textures (2026-12-23): six material images designed by Gemini
(design member) at the user's request — herringbone walnut floor,
microcement floor, black-and-gold marble, charcoal wall, dark-green
fluted panel, walnut grain — downloaded from the Gemini session to
`~/workspace/browser_downloads/sess-2485688385/` (files `-1` to `-6`;
`-0` is the isometric design render the zoning follows), compressed to
WebP (640–768px, ~213KB total) and copied into `client/src/assets/`
as `tex-*.webp`. The office scene tiles/crops them per zone; no
external image URLs are rendered.

Redesign reference (2026-12-23): Gemini's new isometric office render,
downloaded to `~/workspace/browser_downloads/sess-547260692/browser-download-20261223T142747.178956573Z-0-Gemini_Generated_Image.jpeg`
(boss glass office at back, 4-desk cluster centre, review long table +
three-column whiteboard lower-left, coffee island lower-right, lounge +
bookcase portal arch at front). The Three.js 3D office scene follows this
layout; the render itself is not shipped in the artifact.
Widened redesign references (2026-12-23): Gemini widened isometric render
`~/workspace/browser_downloads/sess-547260692/browser-download-20261223T143252.273834263Z-2-Gemini_Generated_Image.jpeg`
(room stretched horizontally, desks spread wide, name labels) and 大宝's
chibi office image `~/workspace/browser_downloads/sess-4023714515/browser-download-20261223T143301.360453872Z-3-exec-06306a27-88d6-4042-8ef4-6f7a8afdbc8c.png`
with the technical plan: orthographic fixed isometric camera, Raycaster
clicks, low-poly characters, tiled textures, InstancedMesh fluting,
DPR capped at 1.5. Neither image is shipped in the artifact.

Code comparison (2026-12-23): Gemini code
`~/workspace/browser_downloads/sess-547260692/browser-download-20261223T143737.847580936Z-4-code.html`
vs 大宝 code
`~/workspace/browser_downloads/sess-4023714515/browser-download-20261223T144308.289578370Z-5-__-_____.html`.
Verdict: Gemini's layout/zones/exact projected-bounds camera fit wins
(大宝's room is narrow with wrong roster/zones); 大宝's engineering
wins (geometry cache, fake blob shadows instead of shadow maps,
DPR 1.5, click-target-only raycast, low-power renderer). Shipped
hybrid: Gemini layout + 大宝 engineering, existing task/meeting/
speech data, avatars and hotspot functions preserved. Neither file
is shipped; no CDN imports.

Adaptive redesign (2026-12-23, second round): owner rejected the
widened room (office filled only ~1/3 of a portrait phone). New
code from both designers — Gemini
`~/workspace/browser_downloads/sess-547260692/browser-download-20261223T145923.182042477Z-7-code.html`
(long 19×40.5 room, yaw/pitch search matching screen aspect, exact
bbox fit, right wall hides side-on) and 大宝
`~/workspace/browser_downloads/sess-4023714515/browser-download-20261223T150428.135519797Z-8-__-_____.html`
(long 7×13.3 room, 99.4% frame occupancy, spill ground + gradient
stage, landscape yaw search, boards/portal/display rigs turn to
face camera). Shipped hybrid on the existing scene/data: plan
rescaled long (SX 0.85 / SZ 1.28), adaptive yaw/pitch search +
exact projected-bounds fit, spill microcement floor, right wall
hides side-on, task whiteboard moved to the review-table head
facing the room, boards/portal/announcements turn with the camera
in landscape. Neither file is shipped; no CDN imports.

大宝版装修 (2026-12-23, third round): owner rejected the top-down
look (colours/zones overlapping, head/body rotation mismatch) and
had both designers fix it; 大宝 self-tested (phone + PC screenshots),
Gemini did not, owner picked 大宝's. Source files:
`~/workspace/browser_downloads/sess-4023714515/browser-download-20261223T153639.801674180Z-10-__-_____.html`
+ screenshots `-11-____-390x844.png` / `-12-____-1366x768.png`;
Gemini's untested fix
`~/workspace/browser_downloads/sess-547260692/browser-download-20261223T152612.018410934Z-9-code.html`
not used. Adopted from 大宝: ~37° inclination (landscape pitch
clamped 33–40°), light herringbone + coloured zone rugs + cream
furniture, low cutaway walls, one-heading collectable-figure rig
with elbows/knees and a few degrees of head motion, DOM nameplates
with collision avoidance. Kept: real avatar faces (disc on the 3D
head), roster/zones/hotspots, meeting/speech/task behaviour, data.
Also fixed inverted desk-seat facing. Neither file is shipped; no
CDN imports.

回到以前风格 (2026-12-24, fourth round): owner rejected the 3D
looks and asked Gemini + 大宝 to redo it referencing the original 2D
cartoon style, code that can actually run. Gemini render
`~/workspace/browser_downloads/sess-547260692/browser-download-20261223T155512.563353068Z-15-Gemini_Generated_Image.jpeg`
+ code `...155723...-16-code.html` (fixed 900x1600 portrait canvas,
letterboxes on PC, no self-test). 大宝 code
`~/workspace/browser_downloads/sess-4023714515/browser-download-20261223T160745.887129498Z-17-__-_____.html`
+ self-test screenshots `...160805...-19-____-390x844_1_.png` /
`...160815...-20-____-1366x768_1_.png` (SVG dollhouse rooms, fills
phone and PC). Shipped: 大宝's adaptive dollhouse layout in the old
2D cartoon style — warm cream walls, wood floors, teal/green frames,
avatar-head characters with coloured sweaters and nameplates, desk
nameplates — with all existing behaviour preserved (meeting gather,
busy typing, sofa slackers, boss patrol/developing lock, hotspots,
speech bubbles once). Three.js scene and renovation textures no
longer used. Neither designer file is shipped; no CDN imports.

Enterable panorama (2026-12-24, fifth round): owner asked for a
renovation-company-style room panorama you can enter and walk in,
with real runnable code/assets, not just an image; both designers
tried. Gemini panorama code
`~/workspace/browser_downloads/sess-3363123940/browser-download-20261223T162244.325541080Z-1-code.html`
(Three.js from unpkg CDN, viewpoint discs + nav bar) not used.
大宝 3D panorama code
`~/workspace/browser_downloads/sess-2085705610/browser-download-20261223T164318.702572445Z-3-_____-____.html`
(self-tested, screenshots `-4` phone / `-5` PC in the same folder:
low eye-level camera, drag to look, joystick/WASD walk with
collision, numbered tour discs + 导览 panel, A* actor wandering,
instanced low-poly furniture) adopted and adapted in
`client/src/OfficeScene.tsx` with the installed `three` package
(no CDN): roster/status/meeting/speech/music/portal behaviour,
real avatar face discs and nameplates preserved; announcement and
task boards split, record player added on the coffee counter,
fourth desk added. Neither designer file is shipped.

俯视图 + 工牌 + 自由拖动 (2026-12-24, sixth round): owner asked for a
top-down plan view, nameplates off the head onto a chest 工牌， then
free drag-to-move (no joystick) with limited zoom in both views.
Shipped in `client/src/OfficeScene.tsx`: 俯视图 toggle (camera rises
over the room, ceiling/beams/lamps/hanging sign instances hidden,
drag pans, pinch/wheel/buttons zoom height between close-up and
whole-room, guide points swoop back down); 工牌 = lanyard + card mesh
on the chest plus a readable DOM badge (name + status) projected onto
the chest and faded when the person faces away, floor name labels in
top view only; panorama drag grabs the floor to move (collision kept),
two-finger drag looks around, pinch/wheel/buttons zoom FOV 30–80°,
WASD/QE still work. Joystick removed.

上帝视角 + 卡通脸 + 胸口工牌 (2026-12-24, seventh round): owner
rejected the panorama controls and asked for a PUBG-style god view,
names as 工牌， and cartoon anime faces instead of photo avatars;
then clarified the 工牌 must be pinned fixed on the chest clothing,
not a following floating label. Shipped in
`client/src/OfficeScene.tsx`: camera floats high above the room
angled down at a floor target — one-finger drag pans
(grab-the-floor), two-finger drag orbits yaw/elevation, pinch /
wheel / buttons zoom distance 6.5–32, WASD pans, Q/E orbits,
right/Shift-drag orbits on PC; 俯视图 button tips to near-vertical
plan and back to 上帝视角； guide discs/panel glide the target over
a zone; camera-side walls hide dollhouse-style (side-tagged
instances), ceiling/lamps stay hidden, ground slab under the room.
Faces are procedurally drawn cartoon avatars per person (boss
glasses, 多啦A blue hood + bell, Hana pink twin-tails, Ziggy orange
spiky, 恒恒 teal bob, Gemini gradient hair + sparkle clip, 大宝
headset) on billboarded discs; photo avatars remain only in the
drawer/member UI. The 工牌 is a small textured card pinned flat on
the chest (name + 老板/员工 + status dot/label redrawn on status
change), no DOM name labels, no desk name plaques.

Cartoon character model references (2026-12-24, collected at the
owner's request while self-testing controls/clipping): chibi
proportions — head 33–50% of total height, oversized sparkling
eyes, stubby limbs, egg/bean torso, silhouette readability over
surface detail. Sources:
https://gaitkit.com/asset/chibi-hero
https://studio.tripo3d.ai/3d-model/chibi-toy-figure-super-deformed-proportions-a-huge-round-head-as-big-8fd4d796-fd6b-4854-930d-c2783b61bf0f
https://luxerelia.com/blog/3d-chibi-cartoon-character-prompts
https://threedium.io/create/3d-models/character/anime
https://sketchfab.com/3d-models/base-character-female-low-poly-8f29d8074ddc46aba0015de062495450
Applied: face disc enlarged (head ≈36% of height), disc offset
clear of the head shell (it was buried inside it — clipping), head
shell shrunk, chest 工牌 enlarged, god elevation lowered to ~49°
so faces/badges read, brass slab trim lowered below the floor (it
was covering the herringbone texture).

Boss rigged-model trial (2026-12-24): owner objected the flat
figures have no back of head / no turning and asked to first find
安静's own ready-made character and try integrating it. Chosen:
Kenney Mini Characters (CC0) "character-female-f" (brown hair) +
the pack's "aid-glasses", official page
https://kenney.nl/assets/mini-characters , pack archive fetched
from https://corevault.dev/packs/examples/kenney-mini-characters.zip
(the LICENSE inside the pack states Creative Commons Zero).
Each GLB's external colormap texture was embedded into the file
so it ships as one asset: `client/src/assets/boss-mini.glb` and
`client/src/assets/boss-glasses.glb`. The model's own clips
(idle/walk/sit/interact-right/holding-right) drive the boss;
工牌 card pinned to the torso bone, glasses on the head bone,
procedural figure kept as load fallback. Other members unchanged
pending the owner's verdict on the trial.

Mint boss model (2026-12-24, eighth round): owner picked the cuter
Mint chibi catgirl and had 大宝 rig it. Source model
https://mint.gg/free-3d-models/chibi-anime-catgirl (CC0-1.0, per
the GLB extras: original mesh/texture unchanged, Dots procedural
bone placement + topology-smoothed linear blend skinning).
大宝 delivered `Mint-Chibi-rigged-v2.glb` (26 bones, clips
Idle/Walk/SitDown/Typing/Coffee/Wave, coffee-mug prop scaled in
only during Coffee) via
`~/workspace/browser_downloads/node-session-cbe6478d-769d-457b-8c35-d5ed8e6bcaa4/browser-download-20261224T035600.021260175Z-1-Mint-Chibi-rigged-v2.glb`
plus a self-test HTML preview in the same folder. Integrated as
the boss （安静） in `client/src/OfficeScene.tsx`, replacing the
Kenney trial (assets removed): textures downscaled 2048→1024/512
(1.98MB→1.32MB) into `client/src/assets/boss-mint.glb`, scaled
0.7 and re-centred (raw origin is body centre, feet at -0.955),
工牌 pinned to the Chest bone, behaviour states mapped to clips
(walk/typing/coffee-on-stool/sit-down-once-then-clamp/wave while
presenting/idle), procedural figure kept as load fallback. Other
members unchanged.

Mint visibility + walls + floor rings (2026-12-24, ninth round): owner
opened the office and never saw the Mint model — it was loading after
an idle-callback delay and seated at the boss desk with only cat ears
above the monitor. Now it loads immediately, scales 0.8, and the idle
boss opens standing in the entry floor facing the camera, waving for
~4s on model arrival. Floor tour discs lost their 01–08 numbers
(plain rings, still clickable). All four walls render normally; the
dollhouse camera-side wall hiding was removed entirely.

人物点击联动 (2026-12-24, tenth round): owner asked for click
reactions on the character models — tap a person and they react,
e.g. speak. Shipped in `client/src/OfficeScene.tsx`: first tap
stops them, turns them to the camera, waves/hops (boss Mint model
plays its Wave clip standing, bounces seated; procedural members
wave the free arm), pulses a coloured ring under their feet,
bursts star sprites, and pops a greeting bubble with per-person,
per-status lines (boss reports the task she's developing; three
quick pokes get a protest; offline members talk in their sleep).
Second tap on the person or the bubble opens the detail drawer as
before. Digit keys 1–7 greet in roster order; mouse hover shows a
pointer cursor. Greeting lines are local scene play only and are
never written to the speech record.

全员 Mint 岗位角色 (2026-12-24, eleventh round): owner asked 大宝
to make per-role characters from the Mint template （母版）. 大宝
delivered six rigged GLBs (same 26-joint skin, clips
Idle/Walk/SitDown/Typing/Coffee/Wave/Talk, localized role diffuse
+ joint-bound accessories) via
`~/workspace/browser_downloads/node-session-cbe6478d-769d-457b-8c35-d5ed8e6bcaa4/`
（多啦A/Hana/Ziggy/恒恒） and
`~/workspace/browser_downloads/node-session-320177b0-d6e3-4c16-8122-a2b65a568688/`
(Gemini/大宝GPT), each ~3.4MB. Instead of shipping six near-
identical bodies (~20MB), the template approach the owner named
is literal: one shared `client/src/assets/mint-template.glb`
(boss Mint + the Talk clip merged in, 1.3MB) cloned per person
with SkeletonUtils; each member swaps in 大宝's role diffuse
(extracted, 2048→1024 JPEG, `role-<key>.jpg`) and accessory
meshes (extracted mini-GLBs `role-<key>-acc.glb` naming their
bone: 多啦A headset, Hana ribbon, Ziggy glasses, 恒恒 coffee-bean
pin, Gemini palette chips, 大宝 headset + messenger pouch).
Total added ~1.2MB. Tap greeting now plays Talk standing
(seated keeps the seated clip + bounce); all other behaviour,
工牌， bubbles and hotspots unchanged. Source model CC0 as above.

Mac WebGL fallback misjudgment (2026-12-24, twelfth round): owner
screenshot showed 「这台设备没能打开 3D 全景」 on his Mac while a
fresh capture rendered fine. Causes fixed in
`client/src/OfficeScene.tsx`: renderer-attribute retries reused
one canvas (a failed getContext locks that canvas, so weaker
retries always returned null) — now a fresh canvas per attempt,
plain attributes first; scene cleanup only called dispose(), so
GPU contexts leaked across visits/roster rebuilds until Safari/
WKWebView's context cap made creation fail — now forceContextLoss
on cleanup and on build-throw; a transient webglcontextlost
(GPU switch/sleep) instantly showed the fallback — now auto-
rebuilds up to 3 times a minute first. Badge roundRect guarded
for older Safari; fallback panel shows the concrete error.

South-wing expansion (2026-12-24, thirteenth round): owner asked to
consult Gemini and GPT （大宝） on optimizing/expanding the space.
Gemini proposed focus pods, a display wall and floor-to-ceiling
glass; 大宝 delivered an expansion spec + layout/core-logic package
via `~/workspace/browser_downloads/node-session-de954d57-a4c4-48a5-a870-c30e7cb12e4d/`
(20x22m plan, wide clear corridors, station reservations, no
through-wall path fallback, DPR/instancing performance rules).
Shipped in `client/src/OfficeScene.tsx`: room extended ~4m south
(17.2m -> 21.2m deep), two glass focus pods west (door gap, felt
acoustic panels, desk against the glass; pod seats join the wander
pool, clicking a pod opens tasks), display wall east with six
procedurally painted framed works + Gemini's design desk (Gemini's
home station moved there; clicking the wall opens announcements),
full south floor-to-ceiling glass curtain with mullions/transom and
shrubs/stepping slabs outside, clear central corridor with runner,
bench and planters kept out of the walkway, nav grid/camera/guide
zones extended to the wing. All existing functions, roster and
behaviour preserved; no designer file is shipped.

Web stale page + loading performance (2026-12-24, fourteenth round):
owner reported the web browser still showed old tasks and old
characters. Causes: SDK query defaults (30s staleTime, no focus
refetch) + background-tab poll pause left hours-old data on return;
a failed background refresh replaced the whole page; the Mint model
fetch failing (or a bad cached model response) silently kept the
procedural figures; a cached old page had no way to know. Fixes:
office query staleTime 0 + focus/reconnect/mount refetch,
visibility/pageshow/focus invalidation, drawer-open revalidation,
task-board freshness line + manual refresh, stale-data banner
instead of page replacement, buildTag stale-page detection
(server/client OFFICE_BUILD_TAG bumped together) with a refresh
banner, model loading/failed pill with cache-busting retries
(template x3, diffuse/accessory x1) and manual scene-rebuild retry.
Performance: OfficeScene dynamically imported after data with a
function-panel stand-in (Bun bundle has no splitting, so this defers
three.js evaluation, not download — verified: single ~983KB JS,
named three imports tree-shake no better), role diffuse textures
1024->512px (~899KB -> ~318KB total), speeches poll payload
80 -> 40 rows, drawer avatars lazy-loaded.

Model loading hang (2026-12-24, fifteenth round): owner screenshot
showed the office rendered with procedural stand-ins and the
"人物模型加载中…" pill stuck, asking how long it would take.
Evidence capture proved the model/code fine (Mint figures loaded,
no console errors, settle ~13s in audit), so the hang was the
download itself: GLTFLoader.load has no timeout or progress, and
the 1.32MB template GLB is not reliably gzip-compressed by the
gateway. Fixes in `client/src/OfficeScene.tsx`: template +
accessory GLBs ship pre-gzipped as `.glb.gz` (template
1.32MB -> 640KB, accessories 344KB -> 129KB total; original .glb
files kept in assets as source), fetched manually with streamed
progress shown in the pill (percent + bar, KB when no
content-length), 12s no-bytes stall abort into the existing
cache-busting retry (3 attempts, then the failed pill), gzip
magic check so a server that already decoded it still works,
role diffuse capped at 15s so a hung texture cannot block the
swap, and model status reset on scene rebuild so the pill
reappears instead of silently showing stand-ins. OFFICE_BUILD_TAG
bumped to 2026122402 both sides.

Obstacle clipping fix (2026-12-24, sixteenth round): owner reported
characters walking straight through obstacles. Causes: chairs,
plants, stools, the sofa front half, barback, portal and boards
were never registered as obstacles; body clearance was 0.19m for a
~0.6m-wide chibi model so paths grazed through furniture edges;
route endpoints picked the plain nearest grid node, so seated
people could step out through glass behind them; a failed forced
route teleported the actor to the station. Fixes in
`client/src/OfficeScene.tsx`: every furniture footprint registered
(seat obstacles — chairs/sofa — exempt only near the traveller's
own start/destination, tighter when both ends share the sofa),
round table as a circle obstacle, clearance 0.3m, grid STEP
0.32 -> 0.24 with heap A*, endpoints restricted to the grid's main
connected component (desk-row pocket and pod interiors are legal
but enclosed) and required to have a clear straight hop, forced
trips retry in place instead of teleporting, walkers sidestep
each other. Meet seats moved out to 1.42m radius and
DISPLAY_STAND pulled inside the glass bound so every station is
reachable at body radius. Offline replica of the nav code verified
all 552 station-to-station routes exist with no segment penetrating
an obstacle. OFFICE_BUILD_TAG bumped to 2026122403 both sides.

Stuck-together fix + workday ambience + button trim (2026-12-24,
seventeenth round): owner screenshot showed two characters frozen
together beside the desks. Cause reproduced offline: radial
separation pushback exactly cancelled walking speed head-on
(both froze at ±0.1m), and idle wanderers could sit in a
colleague's desk seat so the owner arrived on top of them.
Fixes in `client/src/OfficeScene.tsx`: separation is tangential
only, walkers keep right and the lower-priority one yields,
2.4s no-progress watchdog steps aside and replans, arrival at an
occupied seat waits and retries instead of snapping on top,
station reservation is desired-aware (seat swaps don't
deadlock), idle squatters vacate stations others are forced to,
wander seats are own-desk only (boss/Gemini/大宝 stations too),
all-slacking overflow gets unique seats. Workday restored: idle
people mostly stay at their own station typing/doing their job
with occasional wanders, ambient per-role chat bubbles every
8–14s with replies (local play, never recorded). UI: only the
全屋 button remains; 俯视图/导览/zoom buttons and the hint bar
removed, functions kept via T key, pinch/wheel/+/- zoom, drag,
orbit and floor rings. OFFICE_BUILD_TAG bumped to 2026122404.

Chat windows + position memory + boss styling (2026-12-24,
eighteenth round): owner asked the chat windows to drop their
hint line and be more transparent, the office to remember where
everyone was last time it was open, and pointed out the white
cat （安静， wearing the template as-is) had no styling at all.
Shipped in `client/src/OfficeScene.tsx`: bubbles show only the
words on a translucent frosted fill (no name/kind/再点看详情
line); each person's spot (x/z/yaw + seat id when seated) is
saved to this browser's localStorage every 2s and on
hide/close, and restored on entry (exact seat when they were
seated, otherwise standing where they were; real status then
walks forced people to their station); the boss gets
`client/src/assets/role-boss.jpg` — the template diffuse with
its pale-blue regions remapped to deep emerald (white tail/trim
and face kept, 512px like the other role diffuses) — plus a
small tilted gold crown with an emerald gem built in code on
the Head bone. OFFICE_BUILD_TAG bumped to 2026122405 both sides.
Follow-ups same round: the stale-page "new version" banner's
plain reload re-served the cached page in the webview (button
looked dead), so it now revalidates + navigates with a one-off
cache-busting query, shows 正在刷新到新版本… feedback, and a
stale page detected right after opening refreshes itself once
per build tag (sessionStorage guard, no loop; detected later it
only banners so typing is never lost). Chat bubbles then shrank
further at the owner's request: max 148px, 11px text, tighter
padding, more translucent, two lines max.

Y2 事务所双层场景 + 游戏式视角 + 地图插件模板 (2026-12-24, nineteenth
round): owner supplied a redesigned two-storey scene — GLB
`workspace/user/files/-.glb` (6.3MB, identical to the buildingGLB
embedded in `workspace/user/files/_____-_________0_fspx.html`, the
"松间事务所 · Material Edition" walkthrough; its spots/colliders/
stair data seeded the plugin stations/colliders/zones). Model credit
in the GLB: "Open-Plan Office Floor" by vinish.dev
(https://vinish.dev/free-3d-models/work-interior-scenes/open-plan-office-floor),
CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), rearranged
into two storeys with custom envelope/stair/prints; PBR materials +
panorama Poly Haven/ambientCG CC0. Textures downscaled (≤512px,
panorama ≤1024px) 6.3MB→4.5MB, shipped pre-gzipped as
`client/src/assets/y2-office.glb.gz` (2.2MB; uncompressed .glb kept
as source). Architecture: scene is now a replaceable map plugin —
`client/src/maps/types.ts` (template + how to add a map),
`y2Office.ts` (first plugin: model, stations, colliders, stair,
zones, hotspots, lighting), `index.ts` registry; OfficeScene.tsx is
the generic engine (third-person boss control WASD/joystick + idle
free-roam, god view with 1F/2F dollhouse focus, encounter dialogue,
two-floor A* nav with stair ramp; offline check: all 1406
station-to-station routes exist, no collider penetration outside
stair-entry segments). Encounter dialogue: new `encounterChat`
action — member answers in character via ctx.inference from
role/status/current tasks (scene dialogue, not recorded as real
speech); the four Muse Network members also get the owner's words
relayed to their own Muse via spawnTask (1/min/member cap), real
reply recorded back with recordSpeech as a bubble. Gemini/大宝 have
no connection, instant reply only. OFFICE_BUILD_TAG 2026122406.

晴屿度假岛地图插件 + 上帝视角全透修复 + 场景背景对话 (2026-12-24,
twentieth round): owner supplied a second map walkthrough
`workspace/user/files/___________-_________1_gewi.html`
（晴屿度假岛 · 细描版， embedded GLB 16.7MB, sha256
0256dad45feb24e5536a254f13e8dbf29206c3a186f8dc82c0235f415fb158c1).
Added as second plugin `client/src/maps/qingyuIsland.ts` with the
HTML meta transcribed exactly (stations p/target, colliderRects,
colliderCircles, walkArea beach radius 7 + dock, bounds ±12,
lighting/exposure); textures downscaled ≤512px, shipped
`client/src/assets/qingyu-island.glb.gz` (4.9MB). Credits in GLB:
Tropical Island and Beach Boardwalk by vinish.dev (CC BY 4.0,
https://vinish.dev/free-3d-models/adventure-game-worlds/tropical-island
; https://vinish.dev/free-3d-models/town-and-suburb-scenes/beach-boardwalk);
Tropical Island and Palm Trees by 3DAssets.dev (CC0,
https://3dassets.dev/packs/tropical-island-ecology); Mint CC0 models
(https://mint.gg/free-3d-models/); licence
https://creativecommons.org/licenses/by/4.0/. Template gained
walkArea + modelYOffset; engine free() honours the disc+dock rule.
God-view see-through fix per the Y2 HTML section mode: envelope
hidden except F02 floor material, z<=5.88 clipping plane, attached
meshes beyond z 6.04 hidden. Each plugin now carries a `background`
scene description written into the encounterChat prompt (and the
real-Muse relay), so dialogue fits the current map. Perf/AA: GLB
spot lights stripped, envmap only on people/metal, adaptive pixel
ratio, MSAA on; boss camera damped (yaw/elevation/distance) to fix
rotation flicker; position+action preserved across reopen.
OFFICE_BUILD_TAG 2026122407.

Island adaptation + avatar person-switch + clipping/position fixes
(2026-12-24, twenty-first round): owner reported the resort map was
not adapted, asked the expanded bottom avatar menu to switch camera
+ controlled person, then flagged the web screenshot look, clipping
（穿模） and last-position retention, and supplied character template
V4 `workspace/user/files/______-______V4-20MiB__0_e1tv.zip`.
Island: stations rebuilt as distinct walkable spots (HTML station
points are camera eyes; 灯塔 eye sits inside a collider), beach
discussion ring, separate landmark hotspots (was four identical
teahouse boxes), sky dome + ocean disc and the model's optional
backdrop shown third-person only, body/nav radius from the HTML
safe() 0.18, god framing fits portrait width, no floor-focus UI on
a one-floor map. Person switch: bottom avatar menu picks who the
third-person camera follows and WASD/joystick drives (remembered);
encounter dialogue works with anyone incl. boss 安静 (memberId 0)
and the prompt names the controlled character. Web look: Y2
lighting restored to the supplied HTML (hemisphere 0.87, sun 2.0,
envIntensity 0.57, exposure 1.02, no fog — hemisphere 1.35 + fog
washed it white) and god view is the HTML 双层剖面 camera
(15.2,10.4,18.8 → -0.2,3.48,0). Clipping: per-step walking
collision with stair-zone exemption, no arrival teleport snap,
camera segment collision, building occlusion on clicks, station
occupancy by distance. Offline nav replica: Y2 1406/1406 and
island 870/870 station routes exist, 0 penetrating segments.
Position retention: saved state v3 per map (spot+action+status+
walking dest, camera, view mode, controlled person), merge-on-save
(a partial-roster rebuild used to erase others), forgiving restore
(near-furniture spots honoured), 110s grace unless status changes,
save every 1s + hide/pagehide/beforeunload/cleanup. Character V4:
all 30 clips (15 furniture/old + Talk + 14 game actions) grafted
from the zip's role GLB onto the shared mint-template (same 26
bones; template 2.65MB, gz 812KB), role diffuse/accessories
unchanged; tap reactions cycle Wave/Cheer/Clap/Spin/HappyHop/
Point/Dance/Jump/PhotoPose/Talk standing, Space=Jump, F=fun
action, Shift-run uses Run, sofa rest uses LoungeIdle, idle
Stretch/LookAround/Crouch. OFFICE_BUILD_TAG 2026122408.
FPS view (2026-12-24, same round): owner asked 要FPS视角，不要安静正面.
Person view now defaults to first-person through the controlled
person's eyes (own model/root hidden, drag looks, heading follows,
WASD/joystick/encounter/jump unchanged); 第三人称 remains one tap
away in the view switcher, V cycles FPS→第三人称→上帝. Pre-FPS saves
migrate to FPS once (viewVersion 2), then the chosen view is
remembered per map like positions.

Web rendering + seated-leg clipping (2026-12-24, twenty-second round):
owner reported web and phone inconsistent (web not rendering) and
legs clipping through chairs when seated. Desktop-only paths were
2048px shadows, pixel-ratio cap 1.65 (island 2) and no frame cap;
mobile had shadows off and 30fps cap. Unified: shadow map 1024,
caps 1.4/1.5, frame-time auto quality (pixel ratio steps down,
then shadows drop) so weak web GPUs/software renderers degrade
instead of freezing. Seated clipping: chibi shins hang through the
seat pan when centred on the chair (seat top ~0.46m measured from
the GLB); seated model now sits 0.15m toward the front edge
(lounge 0.08, stool 0.12) with lift lowered (typing/sit 0.29,
sofa 0.24, gallery/boss lounge 0.27, stool 0.4) so knees clear the
pan and shins drop in front of the chair. OFFICE_BUILD_TAG
2026122409.

GitHub pull (2026-12-24): owner asked to pull latest code. Synced
dompling/y2-office main at 9b1c008 ("fix: preserve visible floor
clicks and report current framebuffer sampling", 2026-12-24 22:06
CST) into the Space without local code changes; space-only legacy
assets (private avatars, tex-*.webp, uncompressed .glb sources)
kept in place, runtime files (app.db, root icon.webp) untouched.
Local fix on pull: build typecheck failed at OfficeScene.tsx
changeQuality (`wrap` possibly null in closure); added the
one-line `if(!wrap)return;` guard, no other code changes.

GitHub pull (2026-12-25): scheduled 大宝 progress check found new
merges on dompling/y2-office main; synced HEAD
b9fa927357e1c8b56b191eabfbbcb90de1a9b617 ("feat: validate
declarative content packs with pinned decoded asset integrity",
with 501841c, 2cf90c6, 89a82e7) from ~/workspace/y2-pull into the
Space as-is; the repo's 25 client/src/assets files are all present,
space-only legacy assets and runtime files (app.db, root icon.webp)
kept, no .env introduced (repo carries only .env.example).
Local fix on pull: same upstream typecheck error as the previous
pull (OfficeScene.tsx changeQuality, `wrap` possibly null in
closure); re-added the one-line `if(!wrap)return;` guard, no other
code changes.

GitHub pull (2026-12-25): scheduled 大宝 progress check found new
merge on dompling/y2-office main; synced HEAD
163b9df03e83980a7350921ecc06de3c2ecb396d ("perf: spatially batch
identical island ecology meshes without changing assets") from
~/workspace/y2-pull into the Space as-is (9 files: OfficeScene,
staticMapBatches, map compatibility/qingyuIsland/types, docs,
3 test files); space-only legacy assets and runtime files
(app.db, root icon.webp) kept, no .env introduced (repo carries
only .env.example).
Local fix on pull: same upstream typecheck error as previous
pulls (OfficeScene.tsx changeQuality, `wrap` possibly null in
closure); re-added the one-line `if(!wrap)return;` guard, no
other code changes.

Phone scene-load failure still present after 163b9df (2026-12-25):
owner reopened Y2 on his phone and got the same 场景加载失败
(map/y2-office/building: Asset URL must remain on the current origin)
with procedural stand-in figures, while fresh audit loads render the
building fine. Two causes, both fixed locally (not in the GitHub repo
yet — 大宝 to merge): (1) sameOriginUrl rejected every compiled asset
pre-fetch when the Muse shell's document base origin differs from the
page origin (or the page document is non-HTTP), a case the audit's
same-origin page never exercises; relative compiled bundle assets may
now resolve against the shell asset base origin and fetch with plain
CORS, while absolute data-driven content-pack URLs remain page-origin
only. (2) OFFICE_BUILD_TAG stayed 2026122412 across the pre-fix and
post-fix builds, so a phone webview holding the cached old page never
saw a newer server tag and never auto-refreshed; bumped to 2026122501
on both client and server so the cached page refreshes itself once.

Phone scene-load failure still present after 2026122501 (2026-12-25):
owner reopened and reported 没区别 / 点不开 — same 场景加载失败 pill.
The base-origin allowance still depended on guessing the shell's
page/base/gateway arrangement, and the stale-page auto-refresh could
burn its once-per-tag attempt on a slow cold load (sessionStorage key
set before the 15s performance gate). Fixes: compiled bundle assets
("./assets/<hashed file>" only) now fetch exactly like the bundle
itself — relative to the document base first, then page-origin, then
beside the bundle script (import.meta.url) — plain CORS, same-origin
credentials, redirects followed, per-candidate stall timeout; byte
validation (magic/budgets/SHA) unchanged, content-pack and absolute
URLs keep the strict same-origin no-redirect policy. Auto-refresh
gate checked before burning the attempt and widened to 45s;
refresh navigation guards non-HTTP documents; failure pill shows the
full error (with candidate count) instead of truncating it.
OFFICE_BUILD_TAG bumped to 2026122502 both sides. Local fix not yet
in dompling/y2-office — 大宝 to merge so the next pull keeps it.

Pushed to dompling/y2-office main on 2026-12-25 at the owner's
request (this commit), so the next pull keeps the fix.
