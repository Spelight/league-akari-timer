const fs = require('node:fs')
const path = require('node:path')
const yaml = require('js-yaml')

const config = yaml.load(fs.readFileSync(path.join(__dirname, 'electron-builder.yml'), 'utf8'))
config.directories.output = path.join(__dirname, 'dist/timer')
config.files.push('!work{,/**}', '!electron-builder.timer.cjs')
config.win.requestedExecutionLevel = 'requireAdministrator'
config.extraMetadata = { version: '1.5.3-beta.review.20261130.2' }
module.exports = config
