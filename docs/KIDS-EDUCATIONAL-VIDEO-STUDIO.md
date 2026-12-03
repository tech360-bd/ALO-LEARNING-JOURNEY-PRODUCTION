# Kids Early-Learning Video Studio (`src/lib/production/kid-episodes.ts`)

Bangla early-childhood rhyme lessons in the style of
[Ms Mun – Early Learning for Children](https://www.youtube.com/@msmunvideos),
built on the existing local, $0 video pipeline and planned for every supported
platform.

**Status: SCRIPT + PLAN VERIFIED, RENDER NOT VERIFIED HERE, PUBLISH BLOCKED.**

| Stage | State | Evidence |
| --- | --- | --- |
| Curriculum + script generation | **WORKING** | 18 tests in `tests/kid-episodes.test.mjs` |
| Curriculum validation gate | **WORKING** | rejects dropped items, over-long lines, mismatched bilingual lines |
| AI rewrite (local-first chain) | **WORKING** | `enhanceKidScriptWithAi`; model may reword, never re-syllabus |
| Per-platform plan | **WORKING** | 4 platforms, made-for-kids flag, explicit blockers |
| HTTP route | **WORKING** | `/api/production/kid-episode`, `action:"kid_episode"` on the factory route |
| MP4 render | **NOT VERIFIED HERE** | this runtime has no FFmpeg/FFprobe; the route returns `503` rather than faking it |
| Upload / publish to any platform | **BLOCKED** | 0 providers connected and verified — see `SOCIAL-PROVIDER-CAPABILITY-MATRIX.md` |

## Why these episodes look the way they do

The reference channel's numbers drove the format decisions:

| Reference video | Length | Design decision taken |
| --- | --- | --- |
| রঙের নাম শেখো | 2:07 | one concrete teaching set per video, never a mixed bag |
| সংখ্যা ১-১০ | 3:42 | numbered sets cap at 10 items and stay under the attention budget |
| ব্যঞ্জনবর্ণ ক খ গ ঘ ঙ | 1:45 | 5 letters is enough for a full episode — slow pace, not more content |
| মা বাবার গান / First Words | 1:43 | the first set an infant gets is family words and food |
| স্বরবর্ণ অ-ঔ | 2:18 | the full 11 vowels is the longest alphabet episode |

Every episode therefore has: a bilingual title (`বাংলা | English`), one fixed
teaching set, a sung refrain that opens the video, returns at the halfway point,
and closes the recap, and a parent-facing learning objective in the description.

## The teaching sets (9)

| Set | Bangla title | Items | Age | Est. runtime |
| --- | --- | --- | --- | --- |
| `colors` | বাংলা রঙের নাম শিখি | 6 colours | 2-3 | 69s |
| `numbers_1_10` | বাংলা সংখ্যা এক থেকে দশ | 10 numbers | 2-4 | 91s |
| `vowels` | বাংলা স্বরবর্ণ অ থেকে ঔ | 11 vowels | 3-5 | 96s |
| `consonants` | বাংলা ব্যঞ্জনবর্ণ ক খ গ ঘ ঙ | 5 consonants | 3-5 | 62s |
| `vegetables` | সবজির নাম শিখি | 8 vegetables | 2-4 | 73s |
| `opposites` | উল্টো শব্দ শিখি | 6 pairs | 3-5 | 84s |
| `first_words` | বাবুর প্রথম শব্দ | 8 family/food words | 1-2 | 76s |
| `body_parts` | শরীরের অঙ্গ চিনি | 8 body parts | 1-3 | 76s |
| `animals` | প্রাণীর নাম আর ডাক | 7 animals + sounds | 1-3 | 72s |

Runtime is **estimated** from the pacing model below, not measured from a file.

## Two guarantees worth knowing

**1. A model cannot edit the curriculum.** `validateKidScript` rejects any
candidate script that omits a single fixed teaching item, exceeds 120 characters
per caption line, or drops a bilingual companion line. A rejected candidate is
never rendered — the route falls back to the deterministic script and reports the
errors. This matters because the failure mode is silent: a model that quietly
deletes `ঙ` from the consonants lesson still produces a plausible-looking video
that teaches the wrong alphabet.

**2. The duration estimate is a segment model, not a word count.** A plain
words-per-second estimate put the colours episode at 26 seconds. These rhymes
are paced as: announce the item → **hold 4s** for the child to answer → sing it
back at 2.4x slower than speech, plus a 9s instrumental intro/outro. That model
lands all nine sets in the 62–96s range, consistent with the reference channel.

## How to run it

```bash
# List the sets and whether this runtime can actually render.
curl -s localhost:3000/api/production/kid-episode | jq

# Script + per-platform plan only. Safe everywhere, needs no FFmpeg.
curl -s -X POST localhost:3000/api/production/kid-episode \
  -H 'content-type: application/json' \
  -d '{"set":"colors","dryRun":true}' | jq '.script.titleBn, .plan[].platform'

# Same thing through the existing video factory entry point.
curl -s -X POST localhost:3000/api/production/video-factory \
  -H 'content-type: application/json' \
  -d '{"action":"kid_episode","set":"animals"}'
```

On a host **with** FFmpeg, drop `"dryRun":true` to get an MP4 via
`renderLocalEducationalVideo` (16:9 by default; pass `"aspect":"9:16"` for the
vertical cut). On this sandbox the route answers `503` with the reason and still
returns the script and plan.

## Per-platform distribution

`buildKidPlatformPlan` emits one entry per platform. Nothing is uploaded here:
each entry carries the blockers the operator has to clear first.

| Platform | Aspect | Role | Blockers |
| --- | --- | --- | --- |
| YouTube | 16:9 | long_form | made-for-kids audience **must** be set (COPPA); unaudited GCP projects upload private |
| Facebook | 9:16 | vertical_cut | Page token needs `CREATE_CONTENT` |
| Instagram | 9:16 | vertical_cut | container API needs a public HTTPS media URL |
| TikTok | 9:16 | vertical_cut | explicit `privacy_level`; `SELF_ONLY` while unaudited; TikTok is **not** a made-for-kids surface |

The plan deliberately has no `published` field — a plan is not a publish.

## Child-safety coupling

Rendering these episodes is **not** approval to publish them. Publishing still
goes through `evaluatePublishSafetyGate` in
`src/lib/production/child-safety.ts`, which requires an approved
`childSafetyReview` record plus guardian consent, and through
`/api/v1/social/publish`, which requires a verified provider connection. Both
conditions are currently unmet, so every platform remains BLOCKED.

## Honest limitations

- **No live-action footage.** These are text-and-voice motion graphics rendered
  locally (`rendered_motion_graphic`), matching how the rest of this pipeline is
  labelled. They are not filmed children.
- **Bangla pronunciation comes from Piper `bn_BD-google-medium`**, with an
  eSpeak/builtin fallback. It must be listened to by a native speaker before
  publishing; the pipeline cannot tell you it sounds right.
- **The AI rewrites wording, not curriculum.** Pass `"useAi": true` to route the
  reviewed script through `chainChat` (local Ollama first, per
  `ALO_PROVIDER_ORDER`). The model's JSON reply is parsed and then put through
  `validateKidScript`; if it dropped a teaching item, the episode falls back to
  the reviewed script and the rejection reason is reported in `scriptWarnings`.
  A model that is down, returns prose, or throws also falls back cleanly.

## AI rewrite path

```bash
curl -s -X POST localhost:3000/api/production/kid-episode \
  -H 'content-type: application/json' \
  -d '{"set":"colors","dryRun":true,"useAi":true}' | jq '.scriptWarnings'
```

Three outcomes, all honest:

| Model behaviour | Result |
| --- | --- |
| Returns valid JSON that keeps the curriculum | `source: "ai_enhanced"`, empty warnings |
| Drops/replaces a teaching item | falls back to reviewed script, warning names the missing item |
| Unreachable / prose / throws | falls back to reviewed script, warning says AI was unavailable |
