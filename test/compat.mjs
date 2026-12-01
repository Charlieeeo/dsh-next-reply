/**
 * Compatibility test for the host requirement, run with `node test/compat.mjs`.
 *
 * `package.json` → `engines.dsh` is a HARD gate: DSH's installer refuses to load
 * the plugin on any runtime the range does not satisfy. A wrong range is worse
 * than none — too low and the plugin installs onto a host where it is broken;
 * too high and every user on a slightly older build is locked out. So the range
 * is asserted against the facts that justify it, not just for being present.
 *
 * Two layers:
 *
 *  1. Manifest shape — always runs. The field exists, is a string, and nothing
 *     in `peerDependencies` could silently take over the decision (the gate
 *     ignores peers once `engines.dsh` is present, so a stray peer range would
 *     be dead weight that still scares readers off).
 *
 *  2. The real gate — runs only when this machine has a DSH installation to
 *     borrow `evaluatePluginCompatibility` from. It is DSH's own function, fed
 *     our real manifest and a list of historical runtime versions, so the test
 *     cannot drift from what the installer actually does. When no installation
 *     is found the layer prints SKIP with the reason; it never reports a pass it
 *     did not earn. Re-implementing semver here instead would be that fake pass.
 *
 * Why the baseline is 0.2.2-rc.2: every surface this plugin mounts exists from
 * 0.1.7-rc.2 EXCEPT `conversation.chat.markdown.fence`, the slot that hides the
 * raw ```suggest block. Published dsh-client-ui-chat packages were scanned:
 * absent through 0.2.2-rc.1, present from 0.2.2-rc.2. On an older host the rows
 * render but the raw block leaks into the transcript, so "installs" would not
 * mean "works". Hence a range that refuses those hosts by name.
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(pkgRoot, 'package.json'), 'utf8'))

let passed = 0
let skipped = 0
function ok(label) {
  passed += 1
  console.log(`  ok  ${label}`)
}

/** Runtime versions the REAL gate is fed, with the verdict each must produce. */
const BASELINE = '0.2.2-rc.2'
const MUST_REJECT = [
  '0.1.7-rc.2', // everything but the fence slot exists
  '0.2.1-rc.2', // the range dsh-next-input uses; still has no fence slot
  '0.2.1-rc.5',
  '0.2.2-rc.1', // the last build without the fence slot
]
const MUST_ALLOW = [
  BASELINE, // first build with the fence slot
  '0.2.2-rc.5',
  '0.2.3-alpha.1', // a later prerelease must not be locked out
  '0.2.3-rc.1',
  '0.2.3',
  '0.3.0', // so must a later minor
  '1.0.0',
]

// ------------------------------------------------------- 1. manifest shape

console.log('Host requirement (package.json engines.dsh)')

assert.equal(typeof manifest.engines, 'object', 'engines must be an object')
assert.equal(manifest.engines.node, '>=20', 'the Node engine stays as it was')
const range = manifest.engines.dsh
assert.equal(typeof range, 'string', 'engines.dsh must be a string')
assert.ok(range.trim() !== '', 'engines.dsh must not be empty (the gate treats that as unmet)')
ok(`declares engines.dsh = ${JSON.stringify(range)}`)

// `workspace:` is resolved to the current runtime for peers, but is ALWAYS unmet
// in engines.dsh. Publishing one would lock out every host.
assert.ok(!/workspace:/i.test(range), 'engines.dsh must not use a workspace: protocol')
ok('the range is a plain semver range (no workspace: protocol)')

// An upper bound would refuse every future DSH release for no stated reason.
assert.ok(!/\s<\s?0\.|\|\|/.test(range), 'the range carries no upper bound')
assert.ok(range.startsWith('>=') || range.startsWith('^') || range.startsWith('~'), 'the range is a lower bound')
ok('the range is a lower bound only (future releases stay installable)')

assert.equal(manifest.peerDependencies, undefined, 'no peerDependencies: they block installation')
assert.equal(manifest.dependencies, undefined, 'no runtime dependencies')
ok('still zero peer and zero runtime dependencies')

// --------------------------------------------------------- 2. the real gate

/**
 * Locate a DSH installation to borrow the gate from. Checked in the order the
 * dsh-doc reference documents: the env anchor first, then the Desktop asar.
 * @returns the package directory of `@deepseek-ai/dsh-app-boot`, or undefined.
 */
function findAppBoot() {
  const candidates = []
  const installDir = process.env.DSH_INSTALL_DIR
  if (typeof installDir === 'string' && installDir !== '') candidates.push(installDir)
  candidates.push(
    join(homedir(), 'AppData', 'Local', 'Programs', 'DeepSeek Harness', 'resources', 'app.asar', 'dsh'),
    'D:\\deepseek_HARNESS\\resources\\app.asar\\dsh',
  )
  for (const root of candidates) {
    const dir = join(root, 'node_modules', '@deepseek-ai', 'dsh-app-boot')
    if (existsSync(join(dir, 'package.json'))) return dir
  }
  return undefined
}

const appBoot = findAppBoot()
if (appBoot === undefined) {
  skipped += 1
  console.log('  SKIP  the real compatibility gate: no DSH installation found on this machine.')
  console.log('        Set DSH_INSTALL_DIR to a DSH install root to run it. The manifest checks above still ran.')
} else {
  // The package is ESM; a file URL import needs native separators on Windows.
  const entry = pathToFileURL(join(appBoot, 'lib', 'index.js')).href
  let gate
  let dshVersion
  try {
    const mod = await import(entry)
    gate = mod.evaluatePluginCompatibility
    dshVersion = mod.getDshRuntimeVersion()
  } catch (error) {
    skipped += 1
    console.log(`  SKIP  the real compatibility gate could not be loaded: ${String(error).slice(0, 120)}`)
  }
  if (typeof gate === 'function') {
    ok(`loaded DSH's own evaluatePluginCompatibility (from dsh ${dshVersion})`)

    for (const runtime of MUST_REJECT) {
      const issue = gate(manifest, {}, runtime)
      assert.notEqual(issue, undefined, `dsh ${runtime} must be refused: it has no fence slot`)
      assert.deepEqual(issue.requirements, { 'engines.dsh': range })
      assert.equal(issue.name, manifest.name)
      assert.equal(issue.runtimeVersion, runtime)
      assert.equal(issue.exempted, false)
    }
    ok(`refuses ${MUST_REJECT.length} older runtimes (${MUST_REJECT[0]} … ${MUST_REJECT.at(-1)})`)

    for (const runtime of MUST_ALLOW) {
      assert.equal(gate(manifest, {}, runtime), undefined, `dsh ${runtime} must be accepted`)
    }
    ok(`accepts ${MUST_ALLOW.length} supported runtimes (${MUST_ALLOW[0]} … ${MUST_ALLOW.at(-1)})`)

    // The running host itself must accept the manifest, or this plugin could
    // not be installed here at all.
    assert.equal(gate(manifest), undefined, 'the running DSH must accept this manifest')
    ok(`this machine's runtime (${dshVersion}) accepts the manifest`)
  }
}

console.log(`\n${passed} passed${skipped > 0 ? `, ${skipped} skipped` : ''}`)
process.exit(passed > 0 ? 0 : 1)
