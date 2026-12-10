import 'reflect-metadata'
import { app } from 'electron'
import path from 'node:path'
import { bootstrapAnalyzer } from './bootstrap'

// A separate profile also gives this product its own Electron instance lock.
app.setName('league-akari-analyzer')
app.setPath(
  'userData',
  app.commandLine.getSwitchValue('user-data-dir') ||
    path.join(app.getPath('appData'), 'league-akari-analyzer')
)
app.setAppUserModelId('spelight.akari-analyzer')
if (app.requestSingleInstanceLock()) bootstrapAnalyzer()
else app.quit()
