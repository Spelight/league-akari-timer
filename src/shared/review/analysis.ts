import {
  type FocusRecommendation,
  type HistoryComparison,
  type HistoryFilter,
  type MatchReview,
  REVIEW_ANALYSIS_VERSION,
  type ReviewDataset,
  type ReviewDimension,
  type ReviewEvent,
  type ReviewFinding,
  type ReviewMetric,
  type ReviewPlayer,
  type ReviewSegment
} from './types'
import { writeReviewNarrative } from './narrative'
import type { PlayerReview, ReviewScope } from './types'

export const metricDefinitions: Record<
  ReviewMetric,
  {
    zh: string
    en: string
    dimension: ReviewDimension
    direction: 'increase' | 'decrease'
    minimum: number
  }
> = {
  csPerMinute: {
    zh: '分均补刀',
    en: 'CS/min',
    dimension: 'economy',
    direction: 'increase',
    minimum: 0.7
  },
  goldPerMinute: {
    zh: '分均经济',
    en: 'Gold/min',
    dimension: 'economy',
    direction: 'increase',
    minimum: 30
  },
  damagePerMinute: {
    zh: '分均对英雄伤害',
    en: 'Champion damage/min',
    dimension: 'combat',
    direction: 'increase',
    minimum: 70
  },
  damageShare: {
    zh: '队伍伤害占比',
    en: 'Team damage share',
    dimension: 'combat',
    direction: 'increase',
    minimum: 0.05
  },
  killParticipation: {
    zh: '击杀参与率',
    en: 'Kill participation',
    dimension: 'map',
    direction: 'increase',
    minimum: 0.1
  },
  deaths: {
    zh: '阵亡次数',
    en: 'Deaths',
    dimension: 'survival',
    direction: 'decrease',
    minimum: 2
  },
  visionPerMinute: {
    zh: '分均视野得分',
    en: 'Vision score/min',
    dimension: 'utility',
    direction: 'increase',
    minimum: 0.2
  },
  towerDamage: {
    zh: '防御塔伤害',
    en: 'Tower damage',
    dimension: 'objectives',
    direction: 'increase',
    minimum: 1000
  },
  controlSeconds: {
    zh: '控制时间',
    en: 'Crowd control time',
    dimension: 'utility',
    direction: 'increase',
    minimum: 5
  },
  allyHealing: {
    zh: '队友治疗量',
    en: 'Healing allies',
    dimension: 'utility',
    direction: 'increase',
    minimum: 1000
  },
  allyShielding: {
    zh: '队友护盾量',
    en: 'Shielding allies',
    dimension: 'utility',
    direction: 'increase',
    minimum: 1000
  }
}
const dimensions: ReviewDimension[] = [
  'lane',
  'economy',
  'combat',
  'survival',
  'map',
  'objectives',
  'utility'
]
const round = (n: number) => Math.round(n * 100) / 100
const patch = (v: string) => v.split('.').slice(0, 2).join('.')
export function quantile(values: number[], ratio: number): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b),
    index = (sorted.length - 1) * ratio,
    lower = Math.floor(index)
  return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower)
}
export function frameAt(dataset: ReviewDataset, time: number) {
  const frame = dataset.frames.findLast((f) => f.timestamp <= time)
  return frame && time - frame.timestamp <= 90000 ? frame : null
}
export function clusterReviewEvents(events: ReviewEvent[]): ReviewSegment[] {
  const kills = events
    .filter((e) => e.type === 'CHAMPION_KILL')
    .sort((a, b) => a.timestamp - b.timestamp)
  const groups: ReviewEvent[][] = []
  for (const event of kills) {
    const group = groups.at(-1),
      last = group?.at(-1)
    const spatial = !!(last?.position && event.position)
    const close =
      spatial &&
      Math.hypot(last!.position!.x - event.position!.x, last!.position!.y - event.position!.y) <=
        2000
    if (
      group &&
      last &&
      event.timestamp - last.timestamp <= 15000 &&
      event.timestamp - group[0].timestamp <= 60000 &&
      (!spatial || close)
    )
      group.push(event)
    else groups.push([event])
  }
  return groups.map((events, index) => ({
    id: `segment-${index}`,
    start: events[0].timestamp,
    end: events.at(-1)!.timestamp,
    eventIds: events.map((e) => e.id),
    recordedParticipants: [
      ...new Set(
        events
          .flatMap((e) => [e.killerId, e.victimId, ...e.assistingIds])
          .filter((v): v is number => v !== null && v > 0)
      )
    ],
    spatial: events.every((e) => e.position !== null)
  }))
}

export function selectHistory(
  current: ReviewDataset,
  player: ReviewPlayer,
  archive: ReviewDataset[],
  filter: HistoryFilter
) {
  const end = filter.to ?? current.createdAt,
    start = filter.from ?? end - filter.days * 86400000
  const candidates = archive
    .filter(
      (d) =>
        d.key !== current.key &&
        d.serverId === current.serverId &&
        d.baselineEligible &&
        d.createdAt < current.createdAt &&
        d.createdAt >= start &&
        d.createdAt <= end &&
        d.queueId === current.queueId &&
        player.role !== null &&
        d.players.some(
          (p) =>
            p.puuid === player.puuid &&
            p.role === player.role &&
            (!filter.sameChampion || p.championId === player.championId)
        )
    )
    .sort((a, b) => b.createdAt - a.createdAt || a.key.localeCompare(b.key))
  const samePatch = candidates.filter((d) => patch(d.gameVersion) === patch(current.gameVersion))
  return (samePatch.length >= 10 ? samePatch : candidates).slice(0, filter.count)
}

export function analyzeReview(
  dataset: ReviewDataset,
  archive: ReviewDataset[],
  filter: HistoryFilter = { count: 20, days: 90, sameChampion: true },
  locale = 'zh-CN'
): MatchReview {
  const zh = locale.startsWith('zh'),
    text = (cn: string, en: string) => (zh ? cn : en)
  const segments = clusterReviewEvents(dataset.events)
  const players = dataset.players.map((player) => {
    const peers = player.role
      ? dataset.players.filter((p) => p.role === player.role && p.teamId !== player.teamId)
      : []
    const opponent = peers.length === 1 ? peers[0] : null
    const historyDatasets = dataset.baselineEligible
      ? selectHistory(dataset, player, archive, filter)
      : []
    const historyPlayers = historyDatasets.map((d) =>
      d.players.find((p) => p.puuid === player.puuid)!
    )
    const findings: ReviewFinding[] = []
    const add = (finding: Omit<ReviewFinding, 'id'>) =>
      findings.push({ id: `${player.participantId}:${findings.length}`, ...finding })
    const context = (
      dimension: ReviewDimension,
      title: string,
      description: string,
      evidence: ReviewFinding['evidence'],
      timestamp: number | null = null
    ) =>
      add({
        dimension,
        title,
        description,
        evidence,
        timestamp,
        kind: 'context',
        suggestion: null,
        eventIds: [],
        sampleCount: 0,
        basis: 'fact',
        limitation: null,
        priority: 10
      })
    const history: HistoryComparison[] = (Object.keys(metricDefinitions) as ReviewMetric[]).map(
      (metric) => {
        const values = historyPlayers
          .map((p) => p.metrics[metric])
          .filter((n): n is number => n !== null)
        const recent = historyPlayers
          .slice(0, 10)
          .map((p) => p.metrics[metric])
          .filter((n): n is number => n !== null)
        const prior = historyPlayers
          .slice(10, 20)
          .map((p) => p.metrics[metric])
          .filter((n): n is number => n !== null)
        return {
          metric,
          current: player.metrics[metric],
          count: values.length,
          median: quantile(values, 0.5),
          lowerQuartile: quantile(values, 0.25),
          upperQuartile: quantile(values, 0.75),
          recentMedian: recent.length >= 10 ? quantile(recent, 0.5) : null,
          priorMedian: prior.length >= 10 ? quantile(prior, 0.5) : null
        }
      }
    )
    for (const comparison of history) {
      const def = metricDefinitions[comparison.metric],
        name = zh ? def.zh : def.en,
        value = comparison.current
      if (value === null) continue
      context(
        def.dimension,
        name,
        text(
          '本局记录；展开历史比较可查看可比样本。',
          'Recorded this match; comparable samples appear in history.'
        ),
        [{ label: name, value: round(value) }]
      )
      // Supports are not scored against farming/output volume. Healing/shielding needs the same champion.
      if (
        player.role === 'UTILITY' &&
        ['csPerMinute', 'goldPerMinute', 'damagePerMinute', 'damageShare'].includes(
          comparison.metric
        )
      )
        continue
      if (
        !filter.sameChampion &&
        ['allyHealing', 'allyShielding', 'controlSeconds'].includes(comparison.metric)
      )
        continue
      if (comparison.count < 10 || comparison.median === null) continue
      const spread = (comparison.upperQuartile ?? 0) - (comparison.lowerQuartile ?? 0)
      const delta = value - comparison.median,
        threshold = Math.max(def.minimum, spread / 2)
      if (Math.abs(delta) < threshold) continue
      const favorable = def.direction === 'increase' ? delta > 0 : delta < 0
      const formatted = (number: number) =>
        ['killParticipation', 'damageShare'].includes(comparison.metric)
          ? `${round(number * 100)}%`
          : String(round(number))
      add({
        dimension: def.dimension,
        kind: favorable ? 'strength' : 'attention',
        title: text(
          `${name}${favorable ? '优于近期基线' : '值得关注'}`,
          `${name}: ${favorable ? 'positive comparison' : 'review opportunity'}`
        ),
        description: text(
          `${name}本局为 ${formatted(value)}，可比历史中位数 ${formatted(comparison.median)}，有效样本 ${comparison.count} 场。`,
          `${name} this match: ${formatted(value)}; comparable median: ${formatted(comparison.median)} (${comparison.count} matches).`
        ),
        suggestion: favorable ? null : advice(comparison.metric, player, zh),
        evidence: [
          { label: text('本局', 'This match'), value: round(value) },
          { label: text('历史中位数', 'Historical median'), value: round(comparison.median) },
          {
            label: text('中间一半样本范围', 'Middle 50% range'),
            value: `${round(comparison.lowerQuartile!)}–${round(comparison.upperQuartile!)}`
          }
        ],
        eventIds: [],
        timestamp: null,
        sampleCount: comparison.count,
        basis: 'fact',
        limitation: text(
          '比赛时长、阵容与局势仍可能影响指标；差异不等于错误或因果。',
          'Duration, team composition and game state can affect this metric; a difference is not proof of error or causation.'
        ),
        priority: favorable ? 50 : 60
      })
    }
    if (opponent && dataset.baselineEligible) {
      for (const minute of [5, 10, 15]) {
        if (minute * 60 > dataset.duration) continue
        const frame = frameAt(dataset, minute * 60000),
          self = frame?.players[player.participantId],
          enemy = frame?.players[opponent.participantId]
        if (!frame || !self || !enemy) continue
        const evidence: ReviewFinding['evidence'] = []
        if (self.gold !== null && enemy.gold !== null)
          evidence.push({
            label: text('对位经济差', 'Lane gold difference'),
            value: self.gold - enemy.gold,
            unit: 'gold'
          })
        if (self.cs !== null && enemy.cs !== null)
          evidence.push({
            label: text('对位补刀差', 'Lane CS difference'),
            value: self.cs - enemy.cs
          })
        if (evidence.length)
          context(
            'lane',
            text(`${minute} 分钟对位比较`, `${minute}-minute lane comparison`),
            text(
              '使用此前最近的有效采样；点击查看实际时间。',
              'Uses the latest valid preceding sample; inspect its actual timestamp.'
            ),
            evidence,
            frame.timestamp
          )
      }
    }
    if (dataset.baselineEligible && dataset.capabilities.events) {
      const involved = (event: ReviewEvent) =>
        event.killerId === player.participantId || event.assistingIds.includes(player.participantId)
      const objectives = dataset.events.filter(
        (e) => ['ELITE_MONSTER_KILL', 'BUILDING_KILL'].includes(e.type) && involved(e)
      )
      if (objectives.length)
        add({
          dimension: 'objectives',
          kind: 'context',
          title: text('已记录的资源与建筑参与', 'Recorded objective involvement'),
          description: text(
            `击杀或助攻字段确认参与 ${objectives.length} 次资源或建筑事件。`,
            `Kill or assist fields confirm involvement in ${objectives.length} objective or building events.`
          ),
          suggestion:
            player.role === 'JUNGLE'
              ? text(
                  '结合这些时间检查资源前的路线衔接；记录不能证明惩戒时机或决策是否正确。',
                  'Review route transitions before these objectives; records do not establish Smite timing or decision quality.'
                )
              : null,
          evidence: [{ label: text('确认事件数', 'Confirmed events'), value: objectives.length }],
          eventIds: objectives.map((e) => e.id),
          timestamp: objectives[0].timestamp,
          sampleCount: 0,
          basis: 'fact',
          limitation: text(
            '未记录助攻不等于未参与；不推断资源附近的完整人员分布。',
            'Missing assists do not prove absence; complete nearby attendance is unknown.'
          ),
          priority: 30
        })
      const wards = dataset.events.filter(
        (e) => e.type === 'WARD_KILL' && e.killerId === player.participantId
      )
      if (wards.length)
        context(
          'utility',
          text('已记录的排眼事件', 'Recorded ward clearing'),
          text(
            '仅统计事件明确记录的行动，不推断视野覆盖或是否看到敌人。',
            'Counts explicitly recorded actions, not vision coverage or awareness.'
          ),
          [{ label: text('事件数', 'Events'), value: wards.length }]
        )
      const phaseKills = dataset.events.filter((e) => e.type === 'CHAMPION_KILL' && involved(e))
      if (phaseKills.length)
        context(
          'map',
          text('分阶段击杀参与', 'Kill involvement by phase'),
          text(
            '以击杀和助攻字段为依据；不等于完整参团率。',
            'Based on kill and assist fields, not complete fight attendance.'
          ),
          [
            {
              label: text('14 分钟前', 'Before 14 min'),
              value: phaseKills.filter((e) => e.timestamp < 840000).length
            },
            {
              label: text('14–25 分钟', '14–25 min'),
              value: phaseKills.filter((e) => e.timestamp >= 840000 && e.timestamp < 1500000).length
            },
            {
              label: text('25 分钟后', 'After 25 min'),
              value: phaseKills.filter((e) => e.timestamp >= 1500000).length
            }
          ]
        )
    }
    const deaths = dataset.events.filter(
      (e) => e.type === 'CHAMPION_KILL' && e.victimId === player.participantId
    )
    if (deaths.length) {
      context(
        'survival',
        text('阵亡事件', 'Death events'),
        text(
          '按时间查看阵亡前后的局势，记录中的击杀者与助攻者不代表所有在场玩家。',
          'Inspect context around deaths; recorded killers and assistants do not represent every nearby player.'
        ),
        [{ label: text('已记录阵亡', 'Recorded deaths'), value: deaths.length }],
        deaths[0].timestamp
      )
      for (const death of dataset.baselineEligible ? deaths.slice(-3) : []) {
        const nearby = dataset.events.filter(
          (e) =>
            e.timestamp >= death.timestamp &&
            e.timestamp <= death.timestamp + 60000 &&
            ['ELITE_MONSTER_KILL', 'BUILDING_KILL'].includes(e.type)
        )
        if (!nearby.length) continue
        add({
          dimension: 'objectives',
          kind: 'context',
          title: text('阵亡后附近时间出现资源事件', 'Objective event shortly after a death'),
          description: text(
            '阵亡后 60 秒内记录到地图资源或建筑事件；可结合录像检查当时局势。',
            'An objective or building event occurred within 60 seconds after this death; inspect the replay for context.'
          ),
          suggestion: text(
            '下一局在资源争夺前留意生存与撤退路线，避免为无法确认的收益增加风险。',
            'Before objectives, pay attention to survival and retreat routes when the payoff is uncertain.'
          ),
          evidence: [{ label: text('事件数', 'Events'), value: nearby.length }],
          eventIds: [death.id, ...nearby.map((e) => e.id)],
          timestamp: death.timestamp,
          sampleCount: 0,
          basis: 'association',
          limitation: text(
            '时间相邻不证明阵亡导致资源丢失，也不证明资源归属与责任。',
            'Temporal proximity does not establish causation, objective ownership or responsibility.'
          ),
          priority: 65
        })
      }
    }
    const junglers = dataset.players
      .filter((p) => p.teamId !== player.teamId && p.role === 'JUNGLE')
      .map((p) => p.participantId)
    const early = deaths.filter(
      (e) =>
        e.timestamp < 600000 &&
        (junglers.includes(e.killerId ?? -1) || e.assistingIds.some((id) => junglers.includes(id)))
    )
    if (dataset.baselineEligible && player.role && player.role !== 'JUNGLE' && early.length) {
      add({
        dimension: 'map',
        kind: 'attention',
        title: text('前期阵亡中有敌方打野参与', 'Enemy jungler recorded in early deaths'),
        description: text(
          `10 分钟前有 ${early.length} 次阵亡记录包含敌方打野。`,
          `${early.length} deaths before 10 minutes include the enemy jungler.`
        ),
        suggestion: text(
          '下一局推进兵线前多关注已知打野信息，并预留撤退路线。',
          'Before pushing next match, consider known jungler information and a retreat route.'
        ),
        evidence: [{ label: text('次数', 'Count'), value: early.length }],
        eventIds: early.map((e) => e.id),
        timestamp: early[0].timestamp,
        sampleCount: 0,
        basis: 'fact',
        limitation: text(
          '无法据此判断视野覆盖、是否看到敌人或具体走位。',
          'This does not establish vision coverage, awareness or positioning.'
        ),
        priority: 70
      })
    }
    const latest = historyDatasets.slice(0, 10)
    if (latest.length === 10 && player.role && player.role !== 'JUNGLE') {
      const affected = latest.filter((d) => {
        const self = d.players.find((p) => p.puuid === player.puuid)!,
          j = d.players
            .filter((p) => p.role === 'JUNGLE' && p.teamId !== self.teamId)
            .map((p) => p.participantId)
        return d.events.some(
          (e) =>
            e.type === 'CHAMPION_KILL' &&
            e.timestamp < 600000 &&
            e.victimId === self.participantId &&
            (j.includes(e.killerId ?? -1) || e.assistingIds.some((id) => j.includes(id)))
        )
      })
      const eligible = latest.filter(
        (d) =>
          d.capabilities.events &&
          d.players.some(
            (p) =>
              p.role === 'JUNGLE' &&
              p.teamId !== d.players.find((x) => x.puuid === player.puuid)!.teamId
          )
      )
      if (eligible.length === 10 && affected.length >= 3)
        add({
          dimension: 'map',
          kind: 'attention',
          title: text('重复出现的前期风险', 'Recurring early-game pattern'),
          description: text(
            `最近 10 场可比且有事件数据的比赛中，${affected.length} 场出现敌方打野参与的前 10 分钟阵亡。`,
            `${affected.length}/10 comparable matches include early deaths involving the enemy jungler.`
          ),
          suggestion: text(
            '下几局优先关注推进前的打野信息和撤退时机。',
            'Focus on jungler information and retreat timing before pushing.'
          ),
          evidence: [{ label: text('出现比赛', 'Matches'), value: `${affected.length}/10` }],
          eventIds: [],
          timestamp: null,
          sampleCount: 10,
          basis: 'fact',
          limitation: text(
            '这是重复事件，不是对个人意识的判断。',
            'A repeated event pattern, not a judgment of awareness.'
          ),
          priority: 80
        })
    }
    findings.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
    let focus: FocusRecommendation | null = null
    const focusMetric = history.find(
      (h) =>
        h.count >= 10 &&
        h.current !== null &&
        h.median !== null &&
        !(
          player.role === 'UTILITY' &&
          ['csPerMinute', 'goldPerMinute', 'damagePerMinute', 'damageShare'].includes(h.metric)
        ) &&
        (metricDefinitions[h.metric].direction === 'increase'
          ? h.current < h.median - metricDefinitions[h.metric].minimum
          : h.current > h.median + metricDefinitions[h.metric].minimum)
    )
    if (focusMetric) {
      const def = metricDefinitions[focusMetric.metric]
      focus = {
        id: `${dataset.key}:${player.puuid}:${focusMetric.metric}`,
        metric: focusMetric.metric,
        direction: def.direction,
        target: round(focusMetric.median!),
        baseline: focusMetric.median!,
        sampleCount: focusMetric.count,
        originMatchKey: dataset.key,
        createdAt: dataset.createdAt + dataset.duration * 1000,
        title: text(`下几局关注${def.zh}`, `Next focus: ${def.en}`),
        suggestion: advice(focusMetric.metric, player, zh),
        observations: []
      }
    }
    const strength =
      findings.find((f) => f.kind === 'strength') ?? findings.find((f) => f.kind === 'context')
    const attention = findings.find((f) => f.kind === 'attention')
    const selected = [strength, attention].filter((f): f is ReviewFinding => !!f)
    const next = findings.find(
      (f) => f.suggestion && !selected.some((item) => item.title === f.title)
    )
    if (next) selected.push(next)
    const report = {
      player,
      opponent,
      findings,
      highlights: selected,
      history,
      historyMatchKeys: historyDatasets.map((d) => d.key),
      crossPatch: historyDatasets.some((d) => patch(d.gameVersion) !== patch(dataset.gameVersion)),
      focus,
      dimensions: dimensions.map((id) => ({
        id,
        available: findings.some((f) => f.dimension === id),
        findings: findings.filter((f) => f.dimension === id)
      }))
    }
    return {
      ...report,
      narratives: Object.fromEntries(
        (['full', 'early', 'middle', 'late'] as ReviewScope[]).map((scope) => [
          scope,
          writeReviewNarrative(dataset, report, segments, scope, locale)
        ])
      ) as PlayerReview['narratives']
    }
  })
  return {
    dataset,
    players,
    segments,
    analysisVersion: REVIEW_ANALYSIS_VERSION,
    bookmarks: [],
    generatedAt: dataset.fetchedAt
  }
}

function advice(metric: ReviewMetric, player: ReviewPlayer, zh: boolean): string {
  const en: Record<ReviewDimension, string> = {
    lane: 'Review lane resource changes at the marked times.',
    economy:
      'Look for safe farming opportunities during rotations; track your comparable personal baseline.',
    combat:
      'Look for safe opportunities to contribute damage; survival and team context still matter.',
    survival: 'Before committing, consider known enemy threats and a retreat route.',
    map: 'Look for chances to participate without abandoning more valuable resources.',
    objectives:
      'After a favorable exchange, check whether a nearby objective is realistically available.',
    utility: 'Before objectives, consider safe vision setup and using your champion’s utility.'
  }
  const cn: Record<ReviewDimension, string> = {
    lane: '查看标记时间附近的对线资源变化。',
    economy:
      player.role === 'JUNGLE'
        ? '下几局关注刷野与参战之间的资源衔接，向自己的可比历史表现靠近。'
        : '下几局关注转线过程中的安全补刀机会，向自己的可比历史表现靠近。',
    combat: '优先寻找能安全持续输出的机会，同时结合生存、阵容和局势判断。',
    survival: '投入交战前留意已知威胁，并给自己预留撤退路线。',
    map: '留意可参与的交战，同时衡量离开当前位置会失去的资源。',
    objectives: '取得有利交换后，观察附近是否有实际可争取的建筑或地图资源。',
    utility: '资源争夺前关注安全布置视野的机会，并发挥当前英雄的控制、治疗或护盾作用。'
  }
  return (zh ? cn : en)[metricDefinitions[metric].dimension]
}
