const path = require('node:path')
module.exports = {
  appId: 'spelight.akari-analyzer',
  productName: 'Akari Analyzer',
  directories: {
    output: path.join(__dirname, 'dist/analyzer'),
    buildResources: path.join(__dirname, 'build')
  },
  extraMetadata: {
    name: 'league-akari-analyzer',
    version: '1.0.0-beta.analyzer.20261211.1',
    main: './out/main/main.js',
    description: 'Akari standalone player analysis'
  },
  files: [
    'out/**',
    'resources/**',
    'package.json',
    '!node_modules/**/*.map',
    '!node_modules/league-akari-native-win32/{build,lib,scripts,node_modules,src}{,/**}'
  ],
  electronLanguages: ['zh-CN', 'zh-TW', 'en-US'],
  asar: true,
  asarUnpack: ['resources/**'],
  electronFuses: { enableEmbeddedAsarIntegrityValidation: true },
  npmRebuild: false,
  afterPack: path.join(__dirname, 'scripts/trim-packaged-app.cjs'),
  win: {
    target: 'zip',
    executableName: 'AkariAnalyzer',
    requestedExecutionLevel: 'requireAdministrator',
    icon: path.join(__dirname, 'resources/LA_ICON.ico')
  },
  publish: null
}
