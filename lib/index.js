/**
 * dsh-next-reply — Host half.
 *
 * Three jobs, all deliberately small:
 *
 *  1. Register one system-prompt section: the instruction that makes the model
 *     close every reply with a `suggest` code block carrying up to three likely
 *     next user replies. The browser half parses that block and hides it.
 *  2. Own the one preference — which of the three click behaviours applies — and
 *     persist it under the DSH home so it survives restarts and Web-GUI port
 *     changes. The browser half reads and writes it through two tiny routes
 *     under `/plugins/dsh-next-reply/`, both registered with DSH's explicit
 *     authenticated route policy (`auth: 'required'`).
 *  3. Keep a bounded in-memory ring of "why no chips appeared" reports so the
 *     settings page can answer the one support question this plugin class always
 *     gets, without asking the user to open a console.
 *
 * Why a JSON file instead of a plugin Config schema: a Config needs
 * `@deepseek-ai/schemastery`, and a `link:`-installed package resolves its bare
 * imports from its own directory, not the profile's node_modules. Builtins only
 * here, so the package stays installable from any path.
 *
 * The preference is owned by the Host (not `localStorage`) because the Web GUI
 * origin carries a port that can change between launches, which would silently
 * reset a browser-scoped value.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const inject = ['systemPrompt']

/**
 * `order: 118` sits just before the shipped Timeline planning guidance (120)
 * and ahead of the tool guidance blocks (1000+). The registry has no central
 * slot for this plugin's output-format rule, so the number is local to this
 * package and deliberately leaves the shipped orders untouched.
 */
const SECTION_ORDER = 118

const SECTION_NAME = 'next-reply:format'

const ROUTE_PREFIX = '/plugins/dsh-next-reply'

/**
 * The three click behaviours. `send` and `draft` are the 0.6 pair; `smart`
 * (0.8) keeps the row's text as a fill action and adds an explicit send button
 * beside it, so one row can do both without a settings trip.
 */
const MODES = new Set(['send', 'draft', 'smart'])

/**
 * Where the preferences live. Deliberately the DSH home and never the installed
 * package: `dsh plugin add github:...` puts the package under `node_modules`,
 * where a write may be refused and an upgrade discards the file.
 * `DSH_NR_CONFIG_FILE` lets the test suite run against a scratch path instead
 * of the user's real preference.
 */
const CONFIG_DIR = join(homedir(), '.dsh')
const CONFIG_FILE = process.env.DSH_NR_CONFIG_FILE ?? join(CONFIG_DIR, 'next-reply.json')

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Older builds stored the preference somewhere else. Read them in order so an
 * upgrade never resets a choice the user already made:
 *
 *  - `~/.dsh/next-reply-chips.json` — 0.6.x, before the rename.
 *  - `<package>/config.json` — 0.5 and older wrote beside the package, which an
 *    upgrade over `node_modules` may discard.
 *
 * Both hold the pre-0.8 `{ directSend: boolean }`, which `readOne` folds into a
 * mode. `DSH_NR_LEGACY_CONFIG_FILES` pins the list for the test suite.
 */
const LEGACY_CONFIG_FILES = (() => {
  const pinned = process.env.DSH_NR_LEGACY_CONFIG_FILES
  if (pinned !== undefined && pinned !== '') return pinned.split(delimiter).filter(Boolean)
  return [
    join(CONFIG_DIR, 'next-reply-chips.json'),
    join(PACKAGE_ROOT, 'config.json'),
  ]
})()

/** Cap on a config request body; the payload is one short string. */
const MAX_BODY_BYTES = 8 * 1024

/**
 * The default is `smart`: the row text fills the composer (never destructive),
 * and the explicit send button is one click away for anyone who wants it. That
 * is the only default that cannot lose a half-typed draft on first contact.
 */
const DEFAULT_CONFIG = { mode: 'smart' }

/** How many "no chips" reports the settings page can see at once. */
const DIAG_LIMIT = 8

/**
 * Bounded, newest-last, in memory only. Nothing here is written to disk: the
 * reports are diagnostic and disposable, and a plugin that advertises "one file
 * on disk" should not grow a second one behind the user's back.
 */
const diagRing = []

const SECTION_TEXT = `【每轮结尾的下一步选项】
在每次回答的最后，追加且仅追加一个 suggest 代码块，列出用户接下来最可能发来的 3 句短话：

\`\`\`suggest
选项一 || 选项二 || 选项三
\`\`\`

要求：
1. 恰好 3 项，用 " || " 分隔。界面按整行竖排显示且可换行，长度不是约束——写清楚比写短重要，一条写到 60–80 字完全可以，只要每个字都在传信息。
2. 每条要具体到可以直接执行，而不是一个笼统方向。判断标准：把这条发给一个没见过这轮对话的人，他能不能照着做对。具体指三件事，能做几件做几件：
   - 对象：改哪个文件、哪个参数、哪张表、第几步（不要「优化一下」而要「把第三步的阈值从 0.5 降到 0.3」）
   - 条件：什么情况下这样做、什么情况下不这样（「如果差异超过 1% 就回退」「时间不够就先只做第一项」）
   - 下一步：做完之后接着干什么（「跑完把结果贴给我」）
3. 用用户第一人称口吻。例如「按方案 A 继续，先不动第二步，等我看完这张图再决定要不要改第三列」「把这张表导成 CSV 我再核对，顺便确认第三列的口径跟上一版一致」「换成英文标题，其余不动；时间够的话把摘要里两处占位符也补成真实数字」「先跑一遍 8 nm 的网格对照，差异在 1% 以内就直接定稿，超过就先给我看差在哪」。
4. 必须扣住本轮真正悬而未决的决策点；不要客套、不要复述已回答的内容、不要出现「还有什么可以帮您」这类空话。
5. 三条之间要有区分度：不要三条都在说同一件事的不同说法。
6. 每项内部不得出现 "||"、换行、反引号或 Markdown 标记。
7. 这个代码块会被界面直接渲染成按钮，用户看不到源码；不要在正文里解释、复述或提及它。
8. 若本轮确实没有合理的下一步，可以只给 1-2 项。
9. 最多 3 项：界面只显示前 3 条，第 4 条及以后会被直接丢弃，不会提示用户，也不会合并进前三条。`

/**
 * Fold any accepted stored/requested shape into one mode.
 *
 * The pre-0.8 preference was `{ directSend: boolean }`; that boolean still
 * maps onto the two modes it used to mean, so an upgrade (or a downgrade)
 * never leaves the switch in an undefined state.
 *
 * @param value - a parsed config file or a request body.
 * @returns the mode, or undefined when nothing usable is present.
 */
function normalizeMode(value) {
  if (value === null || typeof value !== 'object') return undefined
  if (typeof value.mode === 'string' && MODES.has(value.mode)) return value.mode
  if (typeof value.directSend === 'boolean') return value.directSend ? 'send' : 'draft'
  return undefined
}

/**
 * Read one preference file, or undefined when it holds nothing authoritative.
 * @param {string} path - the file to read.
 * @returns {Promise<{ mode: string } | undefined>} the parsed value.
 */
async function readOne(path) {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'))
    const mode = normalizeMode(parsed)
    if (mode !== undefined) return { mode }
  } catch {
    // Missing or unreadable: no opinion from this file.
  }
  return undefined
}

/**
 * Read the persisted preference, tolerating a missing or corrupt file and
 * migrating a value written by an older build under the old name.
 * @returns {Promise<{ mode: string }>} the current preference.
 */
async function readConfig() {
  const current = await readOne(CONFIG_FILE)
  if (current !== undefined) return current
  for (const path of LEGACY_CONFIG_FILES) {
    const legacy = await readOne(path)
    if (legacy !== undefined) return legacy
  }
  return { ...DEFAULT_CONFIG }
}

/**
 * Persist the preference.
 * @param {{ mode: string }} next - the complete preference to store.
 */
async function writeConfig(next) {
  await mkdir(dirname(CONFIG_FILE), { recursive: true })
  await writeFile(CONFIG_FILE, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
}

/**
 * Collect a small JSON request body.
 * @param req - the Node request.
 * @returns {Promise<unknown>} the parsed body.
 */
async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new Error('body too large')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return text === '' ? {} : JSON.parse(text)
}

/**
 * Answer with a JSON body, never cached.
 * @param res - the Node response.
 * @param status - HTTP status.
 * @param value - JSON-serializable payload.
 */
function sendJson(res, status, value) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(value))
}

/**
 * Append one "no chips" report, dropping the oldest past the bound.
 * @param {{ reason: unknown, turn: unknown }} body - the client's report.
 */
function recordDiag(body) {
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 32) : 'unknown'
  const turn = Number.isSafeInteger(body.turn) && body.turn >= 1 ? body.turn : undefined
  diagRing.push({ at: new Date().toISOString(), reason, turn })
  while (diagRing.length > DIAG_LIMIT) diagRing.shift()
}

/**
 * Mount the preference and diagnostic routes once a web server is available.
 * @param ctx - Host Cordis context.
 */
function mountRoutes(ctx) {
  const mount = (server) => {
    if (server === undefined || typeof server.register !== 'function') return
    /**
     * WebServer owns route admission since 0.2.2-rc.2 (`auth: 'required'` is the
     * default, and `connection.requestRejection` was removed). Declare the policy
     * on each route anyway: if that default ever widens, these endpoints read and
     * write user state and must not silently become anonymous.
     */
    const AUTH = 'required'

    ctx.effect(
      () =>
        server.register({
          kind: 'exact',
          path: `${ROUTE_PREFIX}/config`,
          auth: AUTH,
          handler: async (req, res) => {
            if (req.method === 'GET' || req.method === 'HEAD') {
              sendJson(res, 200, await readConfig())
              return
            }
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'GET, HEAD, POST', 'cache-control': 'no-store' })
              res.end()
              return
            }
            let body
            try {
              body = await readJsonBody(req)
            } catch {
              sendJson(res, 400, { error: 'invalid body' })
              return
            }
            const mode = normalizeMode(body)
            if (mode === undefined) {
              sendJson(res, 400, { error: `mode must be one of ${[...MODES].join(', ')}` })
              return
            }
            const next = { mode }
            try {
              await writeConfig(next)
            } catch (error) {
              ctx.logger?.warn?.('next-reply: could not persist preference: %s', String(error))
              sendJson(res, 500, { error: 'could not persist preference' })
              return
            }
            sendJson(res, 200, next)
          },
        }),
      'next-reply: config route',
    )

    ctx.effect(
      () =>
        server.register({
          kind: 'exact',
          path: `${ROUTE_PREFIX}/diag`,
          auth: AUTH,
          handler: async (req, res) => {
            if (req.method === 'GET' || req.method === 'HEAD') {
              sendJson(res, 200, { entries: diagRing.slice() })
              return
            }
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'GET, HEAD, POST', 'cache-control': 'no-store' })
              res.end()
              return
            }
            let body
            try {
              body = await readJsonBody(req)
            } catch {
              sendJson(res, 400, { error: 'invalid body' })
              return
            }
            if (body === null || typeof body !== 'object') {
              sendJson(res, 400, { error: 'invalid body' })
              return
            }
            recordDiag(body)
            sendJson(res, 200, { entries: diagRing.slice() })
          },
        }),
      'next-reply: diagnostic route',
    )
  }

  const immediate = ctx.get('webServer')
  if (immediate !== undefined) {
    mount(immediate)
    return
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (sub) => mount(sub.webServer))
  }
}

/**
 * Mount the marker instruction and the preference routes.
 * @param ctx - Host Cordis context.
 */
export function apply(ctx) {
  ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: SECTION_ORDER,
    // Delegated agents answer into a parent's tool result, where nobody renders a
    // chip row; giving them the marker would only add tokens and plant stray
    // blocks in output the parent consumes. The probe is read per call and fails
    // open, so a missing or changed service never suppresses a real turn.
    text: ({ agent }) => {
      if (agent === undefined) return SECTION_TEXT
      try {
        const subagents = ctx.get('subagents')
        if (subagents !== undefined && typeof subagents.rootOf === 'function') {
          if (subagents.rootOf(agent) !== agent) return ''
        }
      } catch {
        // Keep the instruction rather than risk silently disabling the feature.
      }
      return SECTION_TEXT
    },
  })
  mountRoutes(ctx)
}
