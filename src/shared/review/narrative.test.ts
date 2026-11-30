import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeReview } from './analysis'
import { normalizeReview } from './normalize'
import { objectiveTeam } from './narrative'
import {
  matchKey,
  type ReviewDataset,
  type ReviewEvent,
  type ReviewFrame,
  type ReviewRole
} from './types'

// Recorded, anonymized response supplies the data contract; scenario edits below are synthetic.
const fixture = JSON.parse(
  readFileSync(
    resolve(
      'src/shared/test-fixtures/api/snapshots/2026-05-16-tencent-hn10/lcu/match-history/games/q_420.json'
    ),
    'utf8'
  )
)
const roles: ReviewRole[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
function match(): ReviewDataset {
  const data = normalizeReview(
    {
      serverId: 'TEST',
      gameId: fixture.gameId,
      summary: { source: 'lcu', gameId: fixture.gameId, data: fixture }
    },
    1800000000000
  )
  data.duration = 1800
  data.baselineEligible = true
  data.players.forEach((p, i) => {
    p.role = roles[i % 5]
    p.teamId = i < 5 ? 100 : 200
    p.participantId = i + 1
  })
  data.frames = []
  data.events = []
  data.capabilities = { summary: true, events: true, frames: true }
  return data
}
function frame(time: number, gap: number): ReviewFrame {
  return {
    timestamp: time,
    players: Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        i + 1,
        {
          gold: 2000 + time / 1000 + (i === 0 ? gap : 0),
          cs: 50 + (i === 0 ? 5 : 0),
          xp: null,
          damage: null
        }
      ])
    )
  }
}
function kill(time: number, victim = 6): ReviewEvent {
  return {
    id: `kill-${time}`,
    timestamp: time,
    type: 'CHAMPION_KILL',
    killerId: victim === 1 ? 6 : 1,
    victimId: victim,
    assistingIds: [],
    position: { x: 1000, y: 1000 },
    teamId: null,
    name: 'CHAMPION_KILL'
  }
}
const report = (data: ReviewDataset, history: ReviewDataset[] = []) =>
  analyzeReview(data, history).players[0].narratives

describe('readable reports keep conclusions tied to evidence', () => {
  it('does not prescribe farming for a cumulative deficit when phase CS is catching up', () => {
    const data = match()
    data.frames = [frame(1500000, -3053), frame(1748000, -4146)]
    data.frames[0].players[1].cs = 160
    data.frames[0].players[6].cs = 172
    data.frames[1].players[1].cs = 180
    data.frames[1].players[6].cs = 182
    const late = report(data).late
    expect(late.matchup?.paragraphs.join('')).toContain('补刀增量为 20 对 10')
    expect(late.matchup?.paragraphs.join('')).toContain('补刀数量本身无法解释经济差距')
    expect(late.matchup?.suggestion).toBeNull()
    expect(late.nextStep).toBeNull()
    data.frames[0].players[1].cs = 172
    data.frames[0].players[6].cs = 172
    expect(report(data).late.matchup?.suggestion).toBeNull()
    data.frames[1].players[1].cs = 170
    data.frames[0].players[1].cs = 160
    data.frames[0].players[6].cs = 150
    expect(report(data).late.matchup?.suggestion).toContain('少获得 22 刀')
    data.frames[0].players[1].cs = null
    expect(report(data).late.matchup?.suggestion).toBeNull()
  })
  it('explains comparable damage with different participation without claiming missed fights', () => {
    const data = match()
    data.players[0].metrics.damagePerMinute = 950
    data.players[5].metrics.damagePerMinute = 1000
    data.players[0].metrics.killParticipation = 0.25
    data.players[5].metrics.killParticipation = 0.45
    const narratives = report(data)
    expect(narratives.full.overview.title).toContain('分均伤害接近')
    expect(narratives.full.overview.paragraphs.join('')).toContain('20 个百分点')
    expect(narratives.full.overview.paragraphs.join('')).toContain('不能据此判断')
    expect(narratives.early.overview.title).not.toContain('分均伤害接近')
    data.players[0].metrics.damagePerMinute = null
    expect(report(data).full.overview.title).not.toContain('分均伤害接近')
  })
  it('writes observed lane gaps and team changes at real timestamps, without inventing a boundary sample', () => {
    const data = match()
    data.frames = [frame(525000, 500), frame(800000, -1200)]
    const narrative = report(data).full
    expect(narrative.matchup?.title).toContain('13:20')
    expect(narrative.matchup?.title).toContain('落后 1,200')
    expect(narrative.matchup?.paragraphs.join('')).toContain('减少了 1,700')
    expect(narrative.economy?.paragraphs.join('')).toContain('净减少 1,700')
    expect(narrative.economy?.paragraphs.join('')).not.toContain('短时变化')
    expect(narrative.matchup?.title).not.toContain('14:00')
  })
  it('requires all ten team gold values and does not turn missing matchup data into zero', () => {
    const data = match()
    data.frames = [frame(600000, 500), frame(660000, -1500)]
    data.frames[0].players[7].gold = null
    expect(report(data).full.economy).toBeNull()
    data.frames.forEach((f) => {
      f.players[6].gold = null
    })
    expect(report(data).full.matchup?.title).toContain('缺少')
  })
  it('separates temporal adjacency, personal contribution and known resource ownership', () => {
    const data = match()
    const tower: ReviewEvent = {
      ...kill(620000),
      id: 'tower',
      type: 'BUILDING_KILL',
      name: 'TOWER_BUILDING',
      killerId: 6,
      victimId: null,
      teamId: 100
    }
    data.events = [kill(600000), { ...kill(610000, 1), position: null }, tower]
    const moment = report(data).full.moments[0]
    expect(moment.title).toContain('时间相邻')
    expect(moment.paragraphs.join('')).toContain('敌方取得防御塔')
    expect(moment.limitation).toContain('不据此认定为同一场交战')
    expect(moment.eventIds).toEqual(['kill-600000', 'kill-610000', 'tower'])
    expect(objectiveTeam(data, { ...tower, killerId: 0 })).toBeNull()
    data.events[2] = { ...tower, killerId: 2, teamId: 200 }
    expect(report(data).full.moments[0].paragraphs.join('')).toContain('己方取得防御塔')
    expect(
      analyzeReview(data, [])
        .players[0].findings.filter((f) => f.kind === 'attention')
        .some((f) => f.dimension === 'objectives')
    ).toBe(false)
  })
  it('selects at most three relevant moments, preserves event evidence and keeps phase boundaries', () => {
    const data = match()
    data.events = [300000, 600000, 839000, 840000, 900000, 1200000, 1500000].map((time) =>
      kill(time)
    )
    const narratives = report(data)
    expect(narratives.full.moments).toHaveLength(3)
    expect(narratives.early.overview.paragraphs[0]).toContain('3 次击杀')
    expect(narratives.middle.overview.paragraphs[0]).toContain('3 次击杀')
    expect(
      narratives.early.moments.every((m) =>
        m.eventIds.every((id) => data.events.find((e) => e.id === id)!.timestamp < 840000)
      )
    ).toBe(true)
    expect(narratives.late.overview.paragraphs[0]).toContain('1 次击杀')
    data.duration = 1200
    data.events = []
    expect(report(data).late.overview.paragraphs[0]).toContain('已经结束')
  })
  it('distinguishes insufficient history from sufficient history without a flagged difference', () => {
    const data = match()
    const archive = Array.from({ length: 10 }, (_, i) => {
      const historical = structuredClone(data)
      historical.gameId += i + 1
      historical.key = matchKey(historical)
      historical.createdAt -= (i + 1) * 86400000
      return historical
    })
    expect(report(data, archive.slice(0, 9)).full.history.title).toContain('不足')
    expect(report(data, archive).full.history.paragraphs.join('')).toContain('暂未发现')
    data.players[0].metrics.killParticipation = 1
    archive.forEach((d) => {
      d.players[0].metrics.killParticipation = 0.2
    })
    expect(report(data, archive).full.history.paragraphs.join('')).toContain('击杀参与率')
    expect(report(data, archive).full.history.paragraphs.join('')).toContain('100%')
  })
  it('never criticizes support farming and keeps identical input deterministic and unchanged', () => {
    const data = match()
    data.frames = [frame(600000, -1000), frame(660000, -2000)]
    data.players[0].role = 'UTILITY'
    data.players[4].role = 'TOP'
    data.players[5].role = 'UTILITY'
    data.players[9].role = 'TOP'
    data.frames.forEach((f) => {
      f.players[1].cs = 1
    })
    const before = structuredClone(data)
    const a = report(data),
      b = report(data)
    expect(a).toEqual(b)
    expect(data).toEqual(before)
    expect(a.full.matchup?.paragraphs.join('')).toContain('不把低补刀列为辅助的改进项')
    expect(a.full.matchup?.paragraphs.join('')).not.toContain('优先关注回城')
    const en = analyzeReview(data, [], { count: 20, days: 90, sameChampion: true }, 'en').players[0]
      .narratives
    expect(JSON.stringify(en)).not.toMatch(/[\u3400-\u9fff]/)
  })
})
