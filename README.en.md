<div align="center">
  <img src="icon-180.png" alt="dsh-next-reply" width="112">

# dsh-next-reply

English | [**简体中文**](README.md)

<img alt="License" src="https://img.shields.io/badge/license-MIT-1f2430?style=flat-square">
<img alt="Dependencies" src="https://img.shields.io/badge/dependencies-zero-4b6fff?style=flat-square">
<img alt="Build step" src="https://img.shields.io/badge/build%20step-none-7da1de?style=flat-square">
<img alt="DSH" src="https://img.shields.io/badge/dsh-0.3.0--rc.2-2f6f4f?style=flat-square">
<img alt="Extra model calls" src="https://img.shields.io/badge/extra%20model%20calls-0-f0a441?style=flat-square">
<img alt="npm" src="https://img.shields.io/badge/npm-dsh--next--reply-cb3837?style=flat-square">

`v0.10.0` · DSH `>=0.3.0-rc.2` · Desktop / Web

**Three vertical next steps under every answer. Click the text to fill the composer; click a button to send it.**

The suggestions come from the reply itself — **no extra model call** — and the vertical layout lets each one be a full sentence instead of a four-word fragment.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="preview-dark.png">
  <img src="preview-light.png" width="820" alt="Schematic: three vertical suggestions under an answer, each with send and fill buttons on the right">
</picture>

</div>

---

## 💡 What you get

The model writes the suggestions from that turn's answer. Because each one owns a full row and may wrap, it is usually a sentence you could send as-is:

| When the answer… | You will likely see |
| --- | --- |
| offers two options | "Go with plan A, leave step two alone" · "Switch to plan B and recompute step one" |
| dumps a pile of data | "Export the table as CSV so I can check it" · "Recompute at 1550 nm, everything else unchanged" |
| stops for your decision | "Lock this in and carry on" · "Hold on, I want to review it myself" |
| finishes without a next step | "Run the tests, then commit if they pass" · "Do not commit yet, show me the diff first" |

## ✨ Features

- After each completed turn, up to three **vertical** suggestions appear **above** that turn's action row.
- **Three click behaviours** (Settings → 下一步建议):

  | Mode | Clicking the text | Trailing buttons |
  |---|---|---|
  | **Smart** (default) | Fills the composer at the caret | Paper plane = send now; bubble = fill the composer |
  | Send | Sends immediately | none |
  | Fill | Fills the composer | none |

- **Never eats what you typed**: filling goes through `captureInsertion()` + `insertText()` — one undoable edit — and every *send* affordance greys out while a draft exists, instead of silently clearing it.
- **Full-width rows that wrap**: no more ellipsis, up to 160 characters kept.
- **Double-click guard**: the same action on the same sentence is accepted once per 900 ms.
- **The list freezes after a send**: it becomes "已发送：…" and nothing is clickable again.
- **Explains a missing list** on the settings page instead of leaving you guessing.
- Suggestions ship inside the reply you already paid for: **no added latency, no added cost per turn**.
- Delegated (sub-)agent sessions show nothing and receive no format instruction.
- Colours follow the DSH light/dark theme; everything greys out while a session runs or a submit is in flight.
- No dependencies, no build step; install and remove are one `dsh plugin` command each.

## 📦 Install

> **Since 0.7.0 this plugin is named `dsh-next-reply`, not `dsh-next-reply-chips`.** The old name receives no further updates; remove the old package before upgrading.

From GitHub (recommended):

```powershell
dsh plugin --profile desktop remove dsh-next-reply-chips
dsh plugin --profile desktop add "github:Charlieeeo/dsh-next-reply"
```

Or use **Settings → Plugins → Add plugin** and paste `github:Charlieeeo/dsh-next-reply`.

From npm:

```powershell
dsh plugin --profile desktop add dsh-next-reply
```

From a local checkout:

```powershell
dsh plugin --profile desktop add "E:\\path\\to\\dsh-next-reply"
```

Confirm it is enabled under **Settings → Plugins**. A **Host half** change needs a DSH restart; a **browser half** change needs only a page refresh.

> **The CLI only installs the package.** It must also appear in `dsh.profile.bundles` inside `~/.dsh/profiles/<profile>/package.json`, or the plugin route returns 404 and nothing loads. The in-app "Add plugin" flow does that step for you.

Uninstall:

```powershell
dsh plugin --profile desktop remove dsh-next-reply
```

## 🖱️ Usage

Nothing to configure: three suggestions appear under the next completed answer.

| Action | Effect |
| --- | --- |
| Click the suggestion text | Per the current mode: fill at the caret (smart/fill), or send (send) |
| Click the paper plane (smart only) | Goes out as your next message at once; greyed out while a draft exists |
| Click the bubble (smart only) | Inserts at the caret (undoable) without sending |
| Composer already has text | Every send control greys out with a `title` saying why; filling still works |

Switch the click behaviour under **Settings → 下一步建议**; it applies immediately, no restart.

To turn it off entirely: **Settings → Plugins → dsh-next-reply** and switch it off. That removes the suggestions, the settings page, the fence hider **and** the system-prompt section together, leaving no stale state.

## ⚙️ Configuration

The only state is one string, at `~/.dsh/next-reply.json`:

```json
{ "mode": "smart" }
```

`mode` is `smart`, `send` or `draft`; the default is `smart`.

**Upgrading never resets your choice**: a 0.7.x file holding the old `{ "directSend": true|false }` folds into `send` / `draft`, and `~/.dsh/next-reply-chips.json` (the 0.6.x name) plus the package-local `config.json` (0.5 and older) are still read in order. An older build reading the new shape folds it back the same way.

## 🩺 Why no suggestions appeared

The bottom of the settings page shows **recent turns with no suggestions**. It reads at most eight entries held **in Host memory** — cleared on restart, **never written to disk** — each with a time and a reason:

| Reason | Meaning | What to do |
| --- | --- | --- |
| The reply had no `suggest` marker | The model did not close with the format | Most common; just run another turn |
| A marker with no usable option | Everything inside was cleaned away | Run another turn |
| No assistant answer node | The turn is still running, or was interrupted | Wait for it to finish |
| No chat snapshot | The kernel snapshot shape differs from what this build expects | Open an issue with the reason |

Only the **newest turn** reports: a page reload replays every historical row, and an eight-slot ring filled with old turns would answer nothing.

## 🧠 Design decisions

Everything below was learned by hitting it, not by reasoning about it up front.

### Why the row went from horizontal pills to a vertical list

Three pills on one line leave each about 260 px, so anything longer is eaten by an ellipsis — and the eaten part is exactly the part that decides whether you want to send it. Hover-to-expand was a patch, not a fix. A vertical list gives each suggestion a full row that wraps, so the model can write a sentence you would actually send instead of a fragment you have to complete yourself.

The cost is vertical space, so the list is tightened: 6 px gaps, 13 px text, 10/4 px outer margins.

### Why "smart" mode exists, and why it is the default

With only two modes, every change of intent meant a trip to settings: fill when batching, send when committing. Those two intents alternate within a single turn.

Smart mode puts both actions beside each suggestion and makes the row text itself the **non-destructive** one. The default has to be that: any "a click sends" default costs a first-time user the sentence they were halfway through writing.

### Why `turn` is folded to a number first

`turnTail`'s owner prop is declared `turn: TurnLocation` — **an object, not a number**. The first version compared it directly against `node.location.turn`, so a number could never equal an object, every match failed, and the UI showed **nothing at all**, silently, with no error.

`turnOf()` now folds `3` / `{turn:3}` / `{kind:'turn',turn:3}` / `{turn:{turn:3}}` to a number before comparing, with a fallback that only accepts the closing answer when nothing can be folded.

### Why assistant messages are read by walking the value

A user message carries `data.content` blocks, but **an assistant step does not guarantee that shape** — it may be a flat `text` or pre-rendered markdown. Reading the assistant node with the user-message shape returned an empty string, so the marker was never found.

`textOf()` now tries the known shapes (`content[].text`, `data.text`, `data.markdown`) first, and only then walks the value while skipping structural keys — otherwise `type: "text"` itself leaks into the options.

### Why a click no longer uses `setDraft`

`setDraft(text)` **replaces the whole draft**. A user who had typed half a sentence and then clicked a suggestion lost that sentence, irreversibly.

Clicks now take a `captureInsertion()` span carrying `draftRev` and call `insertText(text, span)`: one undoable plain-text insert that returns `false` when the revision moved. On `false` it **does not fall back to `setDraft`** — better to do nothing than to trade a draft for a suggestion. `setDraft` survives only for an empty composer on a build without `insertText`.

### Why sending refuses while a draft exists

Sending calls `submit()`. With text already in the composer, any "clear then send" implementation is an **irreversible delete**. So a non-empty draft (or any attachment) greys out every send control, with a `title` saying "clear it first, or switch to fill". Filling stays enabled — that path inserts, it does not overwrite.

The trade-off is explicit: **any "clear it first, then send" implementation is an irreversible delete**, so a non-empty composer greys the send controls out instead of clearing them for you. Better that a click does nothing than that you lose the sentence you were writing.

### Why assistant text is read from `data.blocks`, and only `kind: 'text'`

This one was found by **replaying a real session log**; the unit suite was fully green and still missed it.

The kernel's client projection (`projectAssistant`) builds `data.blocks[]` for an assistant step:

```js
{ status, turn, step, blocks: [{ kind: 'text' | 'reasoning' | 'tool-call', text }], time }
```

Only a user message uses `data.content[]`. **The reader originally accepted `data.content` / `data.text` / `data.markdown` — none of which is the assistant shape.** It worked anyway because the fallback walk happened to pick up `blocks[].text`.

That accident had two real consequences:

1. The walk also joined `reasoning`, so a reasoning block that mentioned `suggest` could **invent buttons**;
2. Reasoning spliced between two prose blocks could **cut a fence in half**, making real buttons disappear.

The kernel's own `hasAssistantReplyContent` counts only `kind === 'text'` as the reply, excluding `reasoning` and `tool-call`. The reader now follows the same rule: read `data.blocks` and keep only `kind: 'text'`, then fall back to `content[]` / `text` / `markdown`, and only then walk the value.

`npm run test:real` runs that rule against a real log (165 assistant messages in this machine's session):

```
events whose reply text yields chips: 3
events with readable prose: 111/165
events where including reasoning WOULD change the result: 0
```

The 54 without readable prose were classified one by one: **every one is a pure tool-call step** (`tool-call` or `reasoning+tool-call`), which has no reply body at all.

### Why diagnostics stay off disk

Instrumentation is the easiest place to sneak in a log file, but this plugin's public promise is "one file on disk". So misses go into Host memory only, capped at eight, gone on restart, and the settings page reads them on demand. For finer work, `window.__NR_DIAG__ = true` in the console still prints the one-line shape report under the newest answer.

### Why the preference is not stored beside the package

`dsh plugin add github:...` installs into `node_modules`. Writing `config.json` there means an upgrade discards it, and some environments refuse the write.

It now lives at `~/.dsh/next-reply.json`. `localStorage` was rejected because the Web GUI origin carries a port that changes on every launch (observed `:52778` → `:21537` → `:32235`), which silently resets browser-scoped values.

### Why a plugin `Config` does not carry the preference

Beyond `Config` needing `@deepseek-ai/schemastery` (unresolvable for `link:` installs), there is a quieter trap: **writing `config` for the same `id` in the profile's `cordis.patch.yml` is silently ignored** — the profile patch is applied before the plugin's own insert row exists. Changing it means editing the patch inside the package and restarting.

Rather than ship a switch that has a coin-flip chance of doing nothing, the preference lives on its own route.

### Why there are zero dependencies

- A plugin `Config` form needs `@deepseek-ai/schemastery`, and a `link:`-installed package resolves bare imports from **its own** directory rather than the profile's `node_modules` — the form simply would not load for local installs.
- Declaring official `@deepseek-ai/*` `peerDependencies` brings a version trap: a range without a prerelease-tagged comparator on the target `major.minor.patch` tuple silently excludes prerelease builds, and an unmet peer **blocks installation**.

So the preference is a plain JSON file and the settings surface is a `settings.section` page. Slightly more code; installable from any path.

### Why the tests need a React stand-in that actually remembers state

The first stand-in's `useState` setter was a no-op, so the "freeze after send" test **could never reach that branch** — it asserted a path that never rendered. That is a green light for nothing. The stand-in now stores values in hook slots, resets between scenarios, and the frozen branch is genuinely rendered and asserted (no button survives it).

## ⭐ What sets this apart

Every claim below points at a place in the code. None of it is marketing.

### Zero extra model calls

The suggestions come from the **reply itself**, written as it closes. The plugin issues no model request at all — neither the client nor the host half contains an LLM call.

That means **no added latency and no added cost per turn**. A hundred turns a day is a hundred auxiliary calls not made, and no serial request to wait on.

The cost is stated plainly: a turn where the model ignores the format shows nothing. That is handled with a **visible diagnostic** (below) rather than with a call spent to erase it.

### It never overwrites what you typed

A click goes through `captureInsertion()` + `insertText(text, span)`: one **undoable** plain-text insert, guarded by a `draftRev` revision check that returns `false` when the draft moved under it.

On `false` it **does not fall back to `setDraft`** — better that nothing happens than that a draft is traded for a suggestion. `setDraft` survives only for an empty composer on a build without `insertText`.

Sending works the same way: while the composer holds text (or an attachment), every send control **greys out** with a `title` saying why. Any "clear it first, then send" implementation is an irreversible delete, and this plugin does not do that.

### One mode, both actions

Each suggestion carries two trailing buttons: **paper plane sends**, **bubble inserts at the caret**. Clicking the text itself is the non-destructive insert.

No trip to settings to change intent — batch-filling and committing both work on the same row. The default is insert because any "a click sends" default costs a first-time user the sentence they were halfway through writing.

### A vertical row lets a suggestion be a full sentence

Three suggestions stack vertically, each owning a full wrapping row. The prompt sets no character range; it asks each option to name the **object, the condition and the next step** — clarity over brevity. The 160-character data cap only stops a runaway paragraph.

Three pills on one line leave each about 260 px, so anything longer is eaten by an ellipsis — and the eaten part is exactly what decides whether you would send it. Vertically, the model can write "hold off, tighten the Raman floor from 100 dB to 95 dB and re-check the conclusion" instead of a fragment you have to complete yourself.

### "Why did nothing appear" has a real answer

The bottom of the settings page lists **recent turns with no suggestions**, read from at most eight entries held in host memory, each with a time and a reason:

| Reason | Meaning |
| --- | --- |
| The reply had no `suggest` marker | The model did not close with the format (most common) |
| A marker with no usable option | Everything inside was cleaned away |
| No assistant answer node | Still running, or interrupted |
| No chat snapshot | The kernel snapshot shape differs from what this build expects |

Only the **newest turn** reports: a page reload replays every historical row, and an eight-slot ring filled with old turns would answer nothing. The reports stay **in memory, never on disk** — the plugin's promise is one file.

### It reads the kernel's real payload shape

An assistant step publishes `data.blocks[]` (`{kind: 'text'|'reasoning'|'tool-call', text}`), not the `data.content[]` a user message carries.

The reader takes **only `kind: 'text'`**, matching the kernel's own `hasAssistantReplyContent`. That detail matters: including `reasoning` lets a fence mentioned in thought invent buttons, and reasoning spliced between two prose blocks cuts a real fence in half.

Since 0.3.0, the `turn` handed to `turnTail` is a `TurnLocation`, and its business data already carries this Turn's `turn-tail` value (including the closing answer `closing`). The plugin **reads that first**, so it no longer depends on which nodes the loaded Chat snapshot happens to contain; only when that value is absent does it fall back to scanning the snapshot, so older shapes and paginated sessions keep working.

This was found by **replaying a real session log**; 77 green unit tests had missed it. That is why the repo ships `npm run test:real`, which decompresses a real `session.v4.jsonl.zstd` and runs the reader over it.

### Zero dependencies, installable from any path

Both `dependencies` and `peerDependencies` are empty.

That is not fussiness. A plugin `Config` form needs `@deepseek-ai/schemastery`, and a `link:`-installed package resolves bare imports from **its own** directory, so the form simply would not load; and declaring official `@deepseek-ai/*` peers brings a version trap where prerelease builds are silently excluded and an unmet peer **blocks installation**.

So the preference is a plain JSON file and the settings surface is a `settings.section` page. Slightly more code; `dsh plugin add <any path>` works.

### A few engineering disciplines

- **92 component checks plus three probes**: the component suite, a preference-route probe (scratch files, never the real preference), a host-version-requirement test (run through DSH's own gate), and a real-log replay.
- **The test stand-in actually remembers state**: the first one's `useState` setter was a no-op, so the "freeze after send" test could never reach its branch — a green light for nothing. It now stores values in hook slots and resets between scenarios.
- **The previews are rendered from source**: `scripts/render-preview.mjs` reads the font size, both gaps, corner radius and icon box out of `lib/client.js` and refuses to render when any of them disagrees. Hand-drawn pictures drift — the previous preview still showed a pill row that no longer exists.
- **Every entry claim is checked against code**: `scripts/awesome-entry.mjs` validates the description line by line ("up to three" against `MAX_CHIPS`, "zero calls" against both halves, "inserts at the caret" against `captureInsertion`).

## 🔒 Data and privacy

- **No network access.** The plugin makes no external request.
- **No auxiliary model call.** Nothing is sent anywhere; no extra request per turn.
- The only round-trips are **same-origin** `GET/POST /plugins/dsh-next-reply/config` and `/plugins/dsh-next-reply/diag` — one string, and a reason string plus a turn number.
- The only file written is `~/.dsh/next-reply.json`; diagnostics stay in memory.
- No telemetry.

## 🧩 Compatibility

| Item | Value |
| --- | --- |
| Verified against | DSH `0.3.0-rc.2` (since 0.10.0; 0.9.1 was verified against `0.2.2-rc.5`) |
| Host version requirement | `engines.dsh` declares `>=0.3.0-rc.2`; below it DSH **refuses to load** the plugin and says to upgrade, so it never "installs but is missing a piece" |
| Slots used | `conversation.chat.turnTail`, `conversation.chat.markdown.fence`, `settings.section` |
| Standard props used | `useChat` / `useSession` / `useInput` / `inputActions`; without `useInput` it degrades to 0.6 behaviour |
| Host route auth | Both routes declare `auth: 'required'` explicitly; since 0.2.2-rc.2 WebServer owns admission and `connection.requestRejection` no longer exists |
| Closing answer source | Since 0.3.0 it reads the `turn-tail` business value (`closing`) from `TurnLocation.data` first, falling back to the Chat snapshot scan when absent |
| If a slot is missing | A missing `settings.section` only costs the settings page. **`markdown.fence` is different**: it hides the ```` ```suggest ```` block, so without it the buttons appear AND the raw block leaks into the transcript. Since 0.10.0 the floor is the verified `0.3.0-rc.2` baseline, because the `TurnLocation` business data and plugin display metadata rely on it |
| Dependencies / peers / private | `0` / `0` / `false` |

## ⚠️ Known limitations

- Relies on the model following the format; **a turn that does not follow it shows nothing** — no error, no gap. The settings page records why.
- The model occasionally offers more than three suggestions; the prompt now states that **only the first three are shown and the fourth onward are dropped**, and the parser keeps the first three too. That is the cap by design, not de-duplication — de-duplication merges two options into one, dropping makes them vanish.
- After you edit the prompt inside the plugin, **DSH must be restarted and a new session opened** for it to take effect: the prompt is a constant frozen at module load, so existing sessions keep the old wording too.
- In smart mode each suggestion takes a full row, so three of them use noticeably more vertical space in a narrow window.
- With text already in the composer, every send control is inert by design (it never overwrites).
- A ```` ```suggest ```` block pasted by hand into a user message is swallowed by the same layer.
- Subagent sessions receive no format instruction, so their answers carry nothing.

## 🔍 How to confirm the plugin really took effect

After editing the prompt or installing a new version, check which wording the host is actually injecting:

```bash
npm run verify:prompt
```

It unpacks the session log (`~/.dsh/sessions/.../session.v4.jsonl.zstd`), reads the system prompt the host really sent, and tells you which build you have:

```
共 1 处 system 注入，最后一处在 2026/12/3 09:18:41：
  版本 V4 — 无字数范围 + 三要素 + 明确只显示前 3 条（0.10.0 起）
```

| Version | Injected wording | Appears in |
|---|---|---|
| **V4** | no character range; asks for the **object, the condition and the next step**, and states only the first three are shown while the rest are dropped | 0.10.0 and later |
| V3 | no character range; asks for the **object, the condition and the next step** | 0.9.0–0.9.1 |
| V2 | 20–80 characters per option | during 0.9.0 development, never released |
| V1 | 8–40 characters per option | 0.8.0 and earlier |

**Why the log and not the file**: the prompt is a constant frozen at module load. A running host and older sessions both keep the old wording, so reading the file on disk only shows the version you wish were there.

Seeing V1–V3 means the new build never loaded: **quit DSH → restart → open a new session → run the script again**. Refreshing the page is not enough.

The script's usage and a ready-to-paste command that prints the raw injected text are in the [v0.10.0 release notes](https://github.com/Charlieeeo/dsh-next-reply/releases).

## 🛠️ Development

```powershell
npm test                    # 92 component checks + the config probe + the compatibility test
node test/smoke.mjs         # component checks only
node test/probe-config.mjs  # config route only (scratch file, never the real preference)
node test/compat.mjs         # host version requirement only (uses the real gate when a DSH install is found, and prints SKIP when not)
```

<details>
<summary><b>What the 92 component checks cover</b></summary>

| Group | Coverage |
| --- | --- |
| Host half | injects `systemPrompt`; registers exactly one section; template carries the fence marker; the instruction says rows wrap and asks each option to name the object, the condition and the next step (no character range); states that only the first three are shown and the fourth onward are dropped |
| Delegated agents | the root agent keeps the instruction, a child gets an empty string |
| Preference route | path and `kind`; GET default `smart`; each of the three modes persists and reads back; an unknown mode is 400 without touching the file; a legacy `{directSend}` body folds into a mode; unsupported method 405 |
| Diagnostic route | POST appends, GET reads back, timestamp shape; the ring caps at 8; a junk `turn` is dropped; DELETE 405 |
| Route auth | both routes declare `auth: 'required'`; the source no longer calls the removed `connection.requestRejection` |
| Legacy migration | `{directSend:false}` stored under the old name folds into `draft` |
| Registration | exports `inject=['slots']`; `turnTail` at order 60; `settings.section` at order 55 with its Chinese label; the `suggest` hoc layer exists and returns `null` |
| Layout | the list is `flexDirection: column`; one row element per suggestion; the label is `whiteSpace: normal` and has neither an ellipsis nor the old 260 px cap |
| Parsing | three options; marker split across blocks; no marker returns `null`; turn scoping; truncation past three; duplicates and blanks dropped; **two options that differ only in punctuation or spacing are merged**; **five pairs that differ by one meaningful character are all kept** (plan A/B, figure 3/5, CSV/XLSX, do not/do both, English/Chinese); reordered clauses kept; `{turn:{turn}}` shape; JSON-array salvage; quote and bullet peeling; whitespace collapse; case-insensitive de-duplication; a long sentence survives; 160-character cap; **the last `suggest` block wins**; **fence language matched case-insensitively** |
| Real payload shape | a marker inside `data.blocks`; a fence split across two text blocks; **a fence in a reasoning block renders nothing**; **reasoning does not cut a real fence**; a tool-call block is ignored; reasoning-only renders nothing; a pure tool step renders nothing; the old `content[]` shape does not regress; **direct read from the 0.3.0 `TurnLocation.data` closing answer (works with an empty Chat snapshot)**; **a Turn closing without an answer does not scan chat**; **fallback scan when `turn-tail` data is absent** |
| Send mode | `setDraft` + `submit`; guarded insert preferred when available; **a non-empty draft greys it out and it does nothing**; attachments count as a draft |
| Fill mode | inserts without submitting; stays enabled with a draft; a rejected insert **never degrades to `setDraft`**; falls back to `setDraft` on older builds |
| Smart mode | three controls per row; text only fills; the plane sends; the bubble only fills; with a draft the plane is disabled while text and bubble still work; the two icons have distinct accessible labels and distinct glyphs; it is the first, recommended settings option |
| Guards | one fire per action and sentence in 900 ms; text and bubble share the cooldown while send does not; a non-`plain` `phase` disables everything; a running session disables everything; **a send freezes the row and leaves no button**; a fill does not freeze |
| Robustness | a missing `inputActions` greys out without throwing; a malformed snapshot returns `null`; hover feedback covers all three controls; the settings page carries the diagnostic block; the client default matches the Host default; the suite owns scratch paths and leaves nothing behind |
| Plugin metadata | `exports["./locale/*.json"]` exists; `files` includes `locale/*.json`; the package-root `icon` stays declared; `locale/zh.json` and `locale/en.json` both carry non-empty `meta.title` / `meta.description` |
| Host version requirement | `engines.dsh` is a non-empty, lower-bound semver range with no `workspace:` protocol; still no peer or runtime dependencies. When a DSH installation is found the suite calls DSH's **own** `evaluatePluginCompatibility`: seven older runtimes from `0.1.7-rc.2` to `0.3.0-rc.1` are refused, seven from `0.3.0-rc.2` to `1.0.0` are accepted, and this machine accepts the manifest |

**The second layer of the host-version test needs the Electron runtime.** Plain `node` cannot read inside `app.asar`, so the test checks `DSH_NODE_EXECUTABLE`: running `npm test` from a DSH terminal re-runs the file under `ELECTRON_RUN_AS_NODE=1` and executes the real gate; elsewhere it prints SKIP when no installation is found. You can also point it manually:

```powershell
$env:ELECTRON_RUN_AS_NODE=1
$env:DSH_INSTALL_DIR="$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\app.asar\dsh"
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\DeepSeek Harness.exe" test/compat.mjs
```

</details>

Debugging a missing list: run `window.__NR_DIAG__ = true` in the browser console and reload. The newest answer then prints a one-line shape report (`turn`, `order` length, whether `nodes` is a map, trailing node kinds). Prefer the settings page block if you would rather not open a console.

## 📜 License

[MIT](LICENSE)
