const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
const stage = path.resolve(repo, '../analyzer-pack-input')
fs.mkdirSync(stage, { recursive: true })
const metadata = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'))
delete metadata.devDependencies
delete metadata.workspaces
metadata.packageManager = 'traversal'
metadata.name = 'league-akari-analyzer'
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify(metadata, null, 2))
for (const directory of ['out', 'resources'])
  fs.cpSync(path.join(repo, directory), path.join(stage, directory), { recursive: true })
const modules = path.join(stage, 'node_modules')
if (!fs.existsSync(modules)) fs.symlinkSync(path.join(repo, 'node_modules'), modules, 'junction')
const result = spawnSync(
  process.execPath,
  [
    path.join(repo, 'node_modules/electron-builder/out/cli/cli.js'),
    '--win',
    '--x64',
    '--dir',
    '--config',
    path.join(repo, 'electron-builder.analyzer.cjs'),
    '-c.electronDist=' + path.join(repo, 'node_modules/electron/dist')
  ],
  { cwd: stage, stdio: 'inherit' }
)
process.exit(result.status ?? 1)
