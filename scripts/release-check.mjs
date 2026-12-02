/** Preflight for the public Task Board package. Never publishes or touches a profile. */
import { readFileSync, existsSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const root = new URL('..', import.meta.url).pathname
const fail = (message) => { throw new Error(message) }
const pkg = JSON.parse(readFileSync(root + 'package.json', 'utf8'))
const required = [
  'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'LICENSE',
  'docs/DETAIL.md', 'docs/task-board.png', 'docs/task-context.png', 'docs/task-metrics.png',
  'marketplace/index.json', 'locale/en.json', 'locale/ru.json', 'locale/zh.json',
]
for (const file of required) {
  if (!existsSync(root + file)) fail(`missing ${file}`)
}
if (pkg.name !== '@inajaf/dsh-task-board') fail(`unexpected package name: ${pkg.name}`)
if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) fail(`invalid semver: ${pkg.version}`)
if (pkg.private === true) fail('package must be public (private is true)')
if (pkg.dsh?.bundle?.patch !== './cordis.patch.yml') fail('dsh.bundle.patch is missing')
if (pkg.engines?.dsh !== '>=0.2.2-rc.5') fail('engines.dsh is missing or stale')
const patch = readFileSync(root + 'cordis.patch.yml', 'utf8')
if (!patch.includes(pkg.name)) fail('cordis.patch.yml does not name the package')
const clientHead = readFileSync(root + 'client.js', 'utf8').slice(0, 240)
if (!clientHead.includes(pkg.name)) fail('client.js loader id does not match the package name')
const meta = JSON.parse(readFileSync(root + 'locale/en.json', 'utf8')).meta
if (!meta?.title || !meta?.description || !meta?.detail) fail('locale/en.json meta is incomplete')
const index = JSON.parse(readFileSync(root + 'marketplace/index.json', 'utf8'))
const plugin = index.plugins?.[0]
if (!plugin || index.format !== 1) fail('marketplace/index.json is malformed')
if (plugin.name !== pkg.name) fail('index name does not match package name')
if (!plugin.versions?.some(v => v.version === pkg.version && (v.source?.type === 'npm' || v.source?.type === 'git'))) {
  fail('index has no npm or git source for the package version')
}
const forbidden = [
  '/Users/eldar/',
  'Book program',
  'you-ads',
  'inajaf/dombook',
  'Eldar_Najafov',
]
let scan = ''
try {
  scan = execFileSync('rg', ['-l', ...forbidden.flatMap(pattern => ['-e', pattern]), '--glob', '!docs/*.png', '--glob', '!scripts/release-check.mjs', '.'], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 4 * 1024 * 1024,
  }).trim()
} catch (error) {
  if (error.status !== 1) throw error
}
if (scan !== '') fail(`personal/internal references found:\n${scan}`)
for (const file of ['docs/task-board.png', 'docs/task-context.png', 'docs/task-metrics.png']) {
  if (statSync(root + file).size > 5 * 1024 * 1024) fail(`${file} exceeds the detail image limit`)
}

const secretPatterns = [
  'sk-[A-Za-z0-9_-]{20,}',
  'gh[pousr]_[A-Za-z0-9]{20,}',
  'npm_[A-Za-z0-9]{20,}',
  'AIza[0-9A-Za-z_-]{20,}',
  'xox[baprs]-[0-9A-Za-z-]{10,}',
  '-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----',
  'DEEPSEEK_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
]
let secretScan = ''
try {
  secretScan = execFileSync('rg', ['-l', ...secretPatterns.flatMap(pattern => ['-e', pattern]), '--glob', '!docs/*.png', '--glob', '!scripts/release-check.mjs', '.'], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 4 * 1024 * 1024,
  }).trim()
} catch (error) {
  if (error.status !== 1) throw error
}
if (secretScan !== '') fail(`credential-like content found:\n${secretScan}`)

console.log(`release preflight ok: ${pkg.name}@${pkg.version}`)
console.log('next: node host/selftest.mjs && npm pack --dry-run')
