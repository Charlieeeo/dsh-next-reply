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
 *  2. The real gate — runs when a DSH installation can be resolved. It is DSH's
 *     own `evaluatePluginCompatibility`, fed our real manifest and a list of
 *     historical runtime versions, so the test cannot drift from what the
 *     installer actually does. When no installation is found the layer prints
 *     SKIP with the reason; it never reports a pass it did not earn.
 *     Re-implementing semver here instead would be that fake pass.
 *
 * Why the baseline is 0.3.0-rc.2: this release is verified against the 0.3.0
 * client and host surfaces it actually uses — the `TurnLocation` data store
 * that carries the closing answer, the React 19 / module-metadata client
 * baseline, and the plugin display metadata read from exported locale JSON.
 * Earlier 0.2.x builds lack those guarantees, so the range refuses them by
 * name rather than claiming support that was not verified.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(pkgRoot, 'package.json'), 'utf8'))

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

// Plain Node cannot see inside an Electron app.asar, so the Desktop install is
// invisible to existsSync there. When the harness leaked its own Electron
// executable (DSH_NODE_EXECUTABLE), re-run this file under that runtime with
// ELECTRON_RUN_AS_NODE=1 so the real gate executes instead of SKIPping.
const appBoot = findAppBoot()
if (
  appBoot === undefined
  && process.versions.electron === undefined
  && process.env.DSH_COMPAT_ASAR !== '1'
  && typeof process.env.DSH_NODE_EXECUTABLE === 'string'
  && process.env.DSH_NODE_EXECUTABLE !== ''
  && existsSync(process.env.DSH_NODE_EXECUTABLE)
) {
  const result = spawnSync(process.env.DSH_NODE_EXECUTABLE, [fileURLToPath(import.meta.url)], {
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', DSH_COMPAT_ASAR: '1' },
  })
  process.exit(result.status ?? 1)
}

let passed = 0
let skipped = 0
function ok(label) {
  passed += 1
  console.log(`  ok  ${label}`)
}

/** Runtime versions the REAL gate is fed, with the verdict each must produce. */
const BASELINE = '0.3.0-rc.2'
const MUST_REJECT = [
  '0.1.7-rc.2', // every surface except the fence slot exists
  '0.2.1-rc.2', // the range dsh-next-input uses; still has no fence slot
  '0.2.2-rc.2', // first build with the fence slot, but before the verified baseline
  '0.2.2-rc.5', // the build 0.9.1 was last verified against
  '0.2.3-alpha.1',
  '0.2.3',
  '0.3.0-rc.1', // last build before the verified 0.3.0-rc.2 baseline
]
const MUST_ALLOW = [
  BASELINE, // first build this release is verified against
  '0.3.0-rc.3',
  '0.3.0',
  '0.3.1', // later patches stay installable
  '0.3.9',
  '0.4.0', // so do later minors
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
      assert.notEqual(issue, undefined, `dsh ${runtime} must be refused`)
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
