import type { QueryRunner } from 'typeorm'

export async function v16_ReviewArchiveUpgrade(runner: QueryRunner) {
  await runner.query(`CREATE TABLE IF NOT EXISTS ReviewMatches (
    key TEXT PRIMARY KEY, serverId TEXT NOT NULL, gameId INTEGER NOT NULL,
    dataset TEXT NOT NULL, raw BLOB, rawBytes INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL, accessedAt INTEGER NOT NULL, pinned INTEGER NOT NULL DEFAULT 0,
    UNIQUE(serverId,gameId))`)
  await runner.query(
    'CREATE INDEX IF NOT EXISTS ReviewMatches_createdAt ON ReviewMatches(createdAt DESC)'
  )
  await runner.query(`CREATE TABLE IF NOT EXISTS ReviewPlayers (
    key TEXT PRIMARY KEY, serverId TEXT NOT NULL, puuid TEXT NOT NULL, name TEXT NOT NULL,
    followed INTEGER NOT NULL DEFAULT 0, UNIQUE(serverId,puuid))`)
  await runner.query(`CREATE TABLE IF NOT EXISTS ReviewMatchPlayers (
    matchKey TEXT NOT NULL, playerKey TEXT NOT NULL, PRIMARY KEY(matchKey,playerKey))`)
  await runner.query(
    'CREATE INDEX IF NOT EXISTS ReviewMatchPlayers_player ON ReviewMatchPlayers(playerKey)'
  )
  await runner.query(
    'CREATE TABLE IF NOT EXISTS ReviewJobs (id TEXT PRIMARY KEY, value TEXT NOT NULL)'
  )
  await runner.query(
    'CREATE TABLE IF NOT EXISTS ReviewBookmarks (id TEXT PRIMARY KEY, matchKey TEXT NOT NULL, value TEXT NOT NULL)'
  )
  await runner.query(
    'CREATE TABLE IF NOT EXISTS ReviewFocus (key TEXT PRIMARY KEY, value TEXT NOT NULL)'
  )
  await runner.query("UPDATE Metadata SET value = json('16') WHERE key = 'version'")
}
