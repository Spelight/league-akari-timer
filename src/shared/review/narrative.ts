import type {
  PlayerReview,
  ReviewDataset,
  ReviewEvent,
  ReviewNarrative,
  ReviewParagraph,
  ReviewScope,
  ReviewSegment
} from './types'

export const reviewScopeBounds: Record<ReviewScope, [number, number]> = {
  full: [0, Infinity],
  early: [0, 840000],
  middle: [840000, 1500000],
  late: [1500000, Infinity]
}
const clock = (time: number) =>
  `${Math.floor(time / 60000)}:${String(Math.floor(time / 1000) % 60).padStart(2, '0')}`

/** Building teamId can identify the destroyed side. Only an identified killer proves ownership. */
export function objectiveTeam(dataset: ReviewDataset, event: ReviewEvent): number | null {
  const killer = dataset.players.find((p) => p.participantId === event.killerId)
  if (killer) return killer.teamId
  return event.type === 'ELITE_MONSTER_KILL' && [100, 200].includes(event.teamId ?? 0)
    ? event.teamId
    : null
}

/** Pure, versioned report writing, executed by the analysis worker. No generated or inferred play-by-play. */
export function writeReviewNarrative(
  dataset: ReviewDataset,
  review: Omit<PlayerReview, 'narratives'>,
  segments: ReviewSegment[],
  scope: ReviewScope,
  locale: string
): ReviewNarrative {
  const zh = locale.startsWith('zh')
  const text = (cn: string, en: string) => (zh ? cn : en)
  const num = (value: number) =>
    new Intl.NumberFormat(zh ? 'zh-CN' : 'en', { maximumFractionDigits: 1 }).format(value)
  const percent = (value: number) => `${num(value * 100)}%`
  const [start, end] = reviewScopeBounds[scope]
  const inScope = (time: number) => time >= start && time < end
  const { player, opponent } = review
  const support = player.role === 'UTILITY'
  const playerById = new Map(dataset.players.map((p) => [p.participantId, p]))
  const events = dataset.events.filter((e) => inScope(e.timestamp))
  const kills = events.filter((e) => e.type === 'CHAMPION_KILL')
  const ownKills = kills.filter((e) => e.killerId === player.participantId)
  const assists = kills.filter((e) => e.assistingIds.includes(player.participantId))
  const deaths = kills.filter((e) => e.victimId === player.participantId)
  const teamKills = kills.filter((e) => playerById.get(e.killerId ?? 0)?.teamId === player.teamId)
  const frames = dataset.frames
    .filter((f) => inScope(f.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp)
  const period = text(
    scope === 'full' ? '本局' : '这一阶段',
    scope === 'full' ? 'This match' : 'This phase'
  )
  const block = (id: string, title: string, paragraphs: string[]): ReviewParagraph => ({
    id,
    title,
    paragraphs,
    suggestion: null,
    evidence: [],
    eventIds: [],
    start: null,
    end: null,
    limitation: null
  })
  const gap = (value: number, unit = text('金币', 'gold')) =>
    value === 0
      ? text(`${unit}持平`, `level in ${unit}`)
      : text(
          `${value > 0 ? '领先' : '落后'} ${num(Math.abs(value))} ${unit}`,
          `${num(Math.abs(value))} ${unit} ${value > 0 ? 'ahead' : 'behind'}`
        )

  // Compare actual shared samples, never turn a missing boundary frame into a 14:00 observation.
  let matchup: ReviewParagraph | null = null
  if (opponent) {
    const laneFrames = (
      scope === 'full' ? frames.filter((f) => f.timestamp <= 840000) : frames
    ).filter(
      (f) =>
        f.players[player.participantId]?.gold != null &&
        f.players[opponent.participantId]?.gold != null
    )
    const first = laneFrames[0],
      last = laneFrames.at(-1)
    if (last) {
      const self = last.players[player.participantId],
        enemy = last.players[opponent.participantId]
      const difference = self.gold! - enemy.gold!
      const firstSelf = first!.players[player.participantId]
      const firstEnemy = first!.players[opponent.participantId]
      const goldChange = difference - (firstSelf.gold! - firstEnemy.gold!)
      const selfCsGain = self.cs !== null && firstSelf.cs !== null ? self.cs - firstSelf.cs : null
      const enemyCsGain =
        enemy.cs !== null && firstEnemy.cs !== null ? enemy.cs - firstEnemy.cs : null
      const csChange = selfCsGain !== null && enemyCsGain !== null ? selfCsGain - enemyCsGain : null
      const farmingConcern =
        !support &&
        last.timestamp - first!.timestamp >= 120000 &&
        csChange !== null &&
        csChange <= -10 &&
        goldChange <= -300
      matchup = block(
        'matchup',
        text(
          `${clock(last.timestamp)}，对位经济${gap(difference, '')}`.trim(),
          `${clock(last.timestamp)}: ${gap(difference)} against the same-role opponent`
        ),
        [
          text(
            `在 ${clock(last.timestamp)} 的实际采样中，所选玩家累计获得 ${num(self.gold!)} 金币，对位为 ${num(enemy.gold!)}，相差 ${num(Math.abs(difference))}。`,
            `At the recorded ${clock(last.timestamp)} sample, the selected player had earned ${num(self.gold!)} gold versus ${num(enemy.gold!)} for the same-role opponent, a gap of ${num(Math.abs(difference))}.`
          )
        ]
      )
      matchup.start = first!.timestamp
      matchup.end = last.timestamp
      matchup.evidence.push({
        label: text('采样范围', 'Recorded samples'),
        value: `${clock(first!.timestamp)} – ${clock(last.timestamp)}`
      })
      if (first && last.timestamp !== first.timestamp) {
        const before =
          first.players[player.participantId].gold! - first.players[opponent.participantId].gold!
        const change = difference - before
        matchup.paragraphs.push(
          text(
            `从 ${clock(first.timestamp)} 到 ${clock(last.timestamp)}，相对经济${change === 0 ? '没有变化' : `${change > 0 ? '增加' : '减少'}了 ${num(Math.abs(change))} 金币`}。${support ? '辅助的经济差不单独用于评价表现，还要结合参战、视野与英雄功能。' : '这是该区间内双方资源收入的净差，包含补刀、击杀和团队收益，不能只归因于补刀。'}`,
            `From ${clock(first.timestamp)} to ${clock(last.timestamp)}, the relative gold gap ${change === 0 ? 'was unchanged' : `${change > 0 ? 'improved' : 'declined'} by ${num(Math.abs(change))} gold`}. ${support ? 'Support gold differences are not a performance judgment; participation, vision and utility also matter.' : 'This compares resource income over the recorded interval; gold can come from farming, kills and team rewards.'}`
          )
        )
      }
      if (self.cs !== null && enemy.cs !== null) {
        matchup.paragraphs.push(
          text(
            `同一时刻累计补刀为 ${self.cs} 对 ${enemy.cs}（含野怪）。${support ? '这里保留事实，不把低补刀列为辅助的改进项。' : '累计值包含此前阶段，下面的增量才对应当前采样区间。'}`,
            `Cumulative CS including jungle monsters was ${self.cs} versus ${enemy.cs} at the same sample. ${support ? 'Low support CS is not treated as an improvement target.' : 'Cumulative values include earlier phases; the gains below describe only the selected sample interval.'}`
          )
        )
        if (csChange !== null && last.timestamp !== first!.timestamp) {
          matchup.paragraphs.push(
            text(
              `在 ${clock(first!.timestamp)}—${clock(last.timestamp)} 内，补刀增量为 ${selfCsGain} 对 ${enemyCsGain}。${csChange > 0 && goldChange < -300 ? '这一阶段补刀更多，相对经济却在下降，补刀数量本身无法解释经济差距。' : csChange < 0 && goldChange > 300 ? '这一阶段补刀更少，但相对经济在增加，说明不能只用补刀评价资源收入。' : farmingConcern ? '该区间补刀增量和资源收入都低于对位，可以优先关注资源衔接。' : '结合该区间经济变化理解这组数值，不把微小差异单独当作改进目标。'}`,
              `From ${clock(first!.timestamp)} to ${clock(last.timestamp)}, CS gains were ${selfCsGain} versus ${enemyCsGain}. ${csChange > 0 && goldChange < -300 ? 'More CS in this phase coincided with a relative gold decline; CS counts alone cannot explain the gold gap.' : csChange < 0 && goldChange > 300 ? 'Fewer CS coincided with a relative gold gain; CS alone does not describe resource income.' : farmingConcern ? 'Both CS gains and resource income were lower across this interval, making resource continuity a useful focus.' : 'Read these gains alongside the interval’s gold change; small differences alone are not improvement targets.'}`
            )
          )
        }
        if (farmingConcern) {
          matchup.suggestion = text(
            `${clock(first!.timestamp)}—${clock(last.timestamp)}，比对位少获得 ${-csChange!} 刀、${num(-goldChange)} 金币。下一局先关注回城或支援后的资源衔接：出发前确认将失去的兵线／野区资源，回到地图后优先收取安全可得的资源。`,
            `${clock(first!.timestamp)}–${clock(last.timestamp)}: ${-csChange!} fewer CS and ${num(-goldChange)} less gold gained than the opponent. Next match, focus on resource continuity after recalls or rotations: check the waves or camps being given up, then collect safely available resources on returning.`
          )
        }
      }
      matchup.limitation = text(
        '同位置对手不一定全程直接对线；采样不能还原兵线、回城或具体决策。',
        'Same-role opponents may not have laned directly throughout. Samples cannot reconstruct waves, recalls or decisions.'
      )
    } else {
      matchup = block(
        'matchup',
        text('对位过程缺少经济采样', 'No shared gold samples for the matchup'),
        [
          text(
            '可以比较下方已记录的指标，但这份数据不足以说明在哪一分钟建立或失去对位优势。',
            'The recorded metrics below can be compared, but these data cannot show when a matchup lead was gained or lost.'
          )
        ]
      )
    }
    if (scope === 'full') {
      const metrics = player.metrics,
        other = opponent.metrics
      const comparisons: string[] = []
      if (metrics.killParticipation !== null && other.killParticipation !== null)
        comparisons.push(
          text(
            `全局击杀参与率为 ${percent(metrics.killParticipation)}，对位为 ${percent(other.killParticipation)}`,
            `Full-match kill participation was ${percent(metrics.killParticipation)} versus ${percent(other.killParticipation)}`
          )
        )
      if (!support && metrics.damagePerMinute !== null && other.damagePerMinute !== null)
        comparisons.push(
          text(
            `分均对英雄伤害为 ${num(metrics.damagePerMinute)} 对 ${num(other.damagePerMinute)}`,
            `champion damage/min was ${num(metrics.damagePerMinute)} versus ${num(other.damagePerMinute)}`
          )
        )
      if (support && metrics.visionPerMinute !== null && other.visionPerMinute !== null)
        comparisons.push(
          text(
            `分均视野得分为 ${num(metrics.visionPerMinute)} 对 ${num(other.visionPerMinute)}`,
            `vision score/min was ${num(metrics.visionPerMinute)} versus ${num(other.visionPerMinute)}`
          )
        )
      if (comparisons.length)
        matchup.paragraphs.push(
          comparisons.join(text('；', '; ')) +
            text(
              '。这些是整局指标，与上面的对线期采样分开理解。',
              '. These full-match metrics have a different scope from the lane samples above.'
            )
        )
    }
  }

  // A complete team total requires all ten players at each sample.
  const gold = frames.flatMap((f) => {
    if (
      dataset.players.length !== 10 ||
      dataset.players.some((p) => f.players[p.participantId]?.gold == null)
    )
      return []
    return [
      {
        time: f.timestamp,
        value: dataset.players.reduce(
          (sum, p) =>
            sum + (p.teamId === player.teamId ? 1 : -1) * f.players[p.participantId].gold!,
          0
        )
      }
    ]
  })
  let economy: ReviewParagraph | null = null
  if (gold.length >= 2) {
    const first = gold[0],
      last = gold.at(-1)!
    const change = last.value - first.value
    economy = block(
      'economy',
      text(
        `${clock(last.time)}，己方团队经济${gap(last.value, '')}`.trim(),
        `${clock(last.time)}: team ${gap(last.value)}`
      ),
      [
        text(
          `在 ${clock(first.time)}—${clock(last.time)} 的有效采样范围内，己方从${gap(first.value)}变为${gap(last.value)}，相对经济${change === 0 ? '没有净变化' : `${change > 0 ? '净增加' : '净减少'} ${num(Math.abs(change))} 金币`}。`,
          `Across the recorded ${clock(first.time)}–${clock(last.time)} interval, the team moved from ${gap(first.value)} to ${gap(last.value)}, ${change === 0 ? 'with no net change' : `a net ${change > 0 ? 'gain' : 'decline'} of ${num(Math.abs(change))} gold`}.`
        )
      ]
    )
    economy.start = first.time
    economy.end = last.time
    economy.evidence = [
      { label: text('起始经济差', 'Starting difference'), value: num(first.value) },
      { label: text('末次经济差', 'Last difference'), value: num(last.value) }
    ]
    // Use windows of 1–3 minutes with uninterrupted <=90 s samples. Never label a sparse gap a sudden swing.
    let swing: { from: typeof first; to: typeof first; change: number } | null = null
    for (let i = 0; i < gold.length; i++) {
      for (let j = i + 1; j < gold.length && gold[j].time - gold[i].time <= 180000; j++) {
        if (gold[j].time - gold[j - 1].time > 90000) break
        const delta = gold[j].value - gold[i].value
        if (
          gold[j].time - gold[i].time >= 60000 &&
          (!swing || Math.abs(delta) > Math.abs(swing.change))
        )
          swing = { from: gold[i], to: gold[j], change: delta }
      }
    }
    if (swing && Math.abs(swing.change) >= 1000) {
      const window = swing
      const nearby = events.filter(
        (e) => e.timestamp > window.from.time && e.timestamp <= window.to.time
      )
      const gains = nearby.filter(
        (e) =>
          e.type === 'CHAMPION_KILL' && playerById.get(e.killerId ?? 0)?.teamId === player.teamId
      ).length
      const losses = nearby.filter(
        (e) =>
          e.type === 'CHAMPION_KILL' && playerById.get(e.victimId ?? 0)?.teamId === player.teamId
      ).length
      economy.paragraphs.push(
        text(
          `最明显的一段短时变化出现在 ${clock(window.from.time)}—${clock(window.to.time)}：己方相对经济${window.change > 0 ? '增加' : '减少'} ${num(Math.abs(window.change))} 金币。${dataset.capabilities.events ? `同一时段记录到己方 ${gains} 次击杀、${losses} 次阵亡。` : ''}这段时间值得优先回看，但经济变化不能全部归因于这些击杀。`,
          `The largest recorded short-window change was ${clock(window.from.time)}–${clock(window.to.time)}: a relative ${window.change > 0 ? 'gain' : 'decline'} of ${num(Math.abs(window.change))} gold. ${dataset.capabilities.events ? `The same interval records ${gains} team kills and ${losses} team deaths. ` : ''}This is a useful replay window, but the gold change cannot all be attributed to these kills.`
        )
      )
      economy.eventIds = nearby
        .filter((e) => ['CHAMPION_KILL', 'BUILDING_KILL', 'ELITE_MONSTER_KILL'].includes(e.type))
        .map((e) => e.id)
    }
    economy.limitation = text(
      '曲线以所选玩家所在队伍为己方；最后一帧不一定是比赛结束时刻。',
      'The selected player’s team is the reference side. The last frame may precede the end of the match.'
    )
  }

  const objectiveName = (e: ReviewEvent) => {
    const names: Record<string, [string, string]> = {
      DRAGON: ['小龙', 'a dragon'],
      BARON_NASHOR: ['纳什男爵', 'Baron Nashor'],
      RIFTHERALD: ['峡谷先锋', 'Rift Herald'],
      HORDE: ['虚空巢虫', 'Void Grubs'],
      ATAKHAN: ['厄塔汗', 'Atakhan'],
      TOWER_BUILDING: ['防御塔', 'a turret'],
      INHIBITOR_BUILDING: ['召唤水晶', 'an inhibitor']
    }
    const name = names[e.name]
    return name
      ? text(...name)
      : text(
          e.type === 'BUILDING_KILL' ? '建筑' : '大型野怪',
          e.type === 'BUILDING_KILL' ? 'a structure' : 'an epic monster'
        )
  }
  const moments = segments
    .flatMap((segment) => {
      const recorded = kills.filter((e) => segment.eventIds.includes(e.id))
      if (
        !recorded.length ||
        !recorded.some(
          (e) =>
            e.killerId === player.participantId ||
            e.victimId === player.participantId ||
            e.assistingIds.includes(player.participantId)
        )
      )
        return []
      const began = recorded[0].timestamp,
        ended = recorded.at(-1)!.timestamp
      const own = recorded.filter((e) => e.killerId === player.participantId).length
      const assisted = recorded.filter((e) => e.assistingIds.includes(player.participantId)).length
      const died = recorded.filter((e) => e.victimId === player.participantId).length
      const gained = recorded.filter(
        (e) => playerById.get(e.killerId ?? 0)?.teamId === player.teamId
      ).length
      const lost = recorded.filter(
        (e) => playerById.get(e.victimId ?? 0)?.teamId === player.teamId
      ).length
      const nearbyObjectives = events.filter(
        (e) =>
          e.timestamp >= ended &&
          e.timestamp <= ended + 60000 &&
          ['BUILDING_KILL', 'ELITE_MONSTER_KILL'].includes(e.type)
      )
      const spatial = recorded.length > 1 && recorded.every((e) => e.position !== null)
      const title =
        !spatial && recorded.length > 1
          ? text(
              `时间相邻的事件中，参与 ${own + assisted} 次击杀${died ? '并阵亡' : ''}`,
              `Adjacent events: involved in ${own + assisted} kills${died ? ' and died' : ''}`
            )
          : gained > lost
            ? text(
                `己方记录 ${gained} 杀 ${lost} 死，${died ? '所选玩家也在其中阵亡' : `参与了 ${own + assisted} 次击杀`}`,
                `Team records ${gained} kills, ${lost} deaths; ${died ? 'selected player also died' : `involved in ${own + assisted} kills`}`
              )
            : gained < lost
              ? text(
                  `己方记录 ${gained} 杀 ${lost} 死，${died ? '值得回看这次阵亡前的局面' : '这一组记录中己方阵亡更多'}`,
                  `Team records ${gained} kills, ${lost} deaths; ${died ? 'review the situation before this death' : 'team deaths outnumbered kills in these records'}`
                )
              : text(
                  `己方记录 ${gained} 杀 ${lost} 死，关注交换之后的局面`,
                  `Team records ${gained} kills, ${lost} deaths; examine what followed`
                )
      const moment = block(segment.id, title, [
        text(
          `${clock(began)}${ended !== began ? `—${clock(ended)}` : ''}，所选玩家取得 ${own} 次击杀、${assisted} 次助攻，阵亡 ${died} 次。${spatial ? '时间和位置接近的记录中' : '这组已记录事件中'}，己方有 ${gained} 次击杀、${lost} 次阵亡。`,
          `${clock(began)}${ended !== began ? `–${clock(ended)}` : ''}: the selected player recorded ${own} kills, ${assisted} assists and ${died} deaths. ${spatial ? 'In the nearby time-and-position records' : 'Across these recorded events'}, the team had ${gained} kills and ${lost} deaths.`
        )
      ])
      moment.start = began
      moment.end = ended
      moment.eventIds = recorded.map((e) => e.id)
      if (nearbyObjectives.length) {
        const details = nearbyObjectives.slice(0, 2).map((e) => {
          const team = objectiveTeam(dataset, e)
          return text(
            `${clock(e.timestamp)} ${team === null ? '归属未确认的一方' : team === player.teamId ? '己方' : '敌方'}取得${objectiveName(e)}`,
            `${clock(e.timestamp)}: ${team === null ? 'an unconfirmed side' : team === player.teamId ? 'the selected team' : 'the opposing team'} secured ${objectiveName(e)}`
          )
        })
        moment.paragraphs.push(
          details.join(text('；', '; ')) +
            text(
              '。这些是随后 60 秒内的资源记录，只说明时间相邻，不能证明由这次交战造成。',
              '. These objectives were recorded in the following 60 seconds; proximity alone does not establish causation.'
            )
        )
        moment.eventIds.push(...nearbyObjectives.map((e) => e.id))
      }
      moment.suggestion = died
        ? text(
            `建议从 ${clock(Math.max(0, began - 15000))} 回看，重点核对入场前可见的敌方信息、队友距离和撤退空间；事件记录本身不能判断这次阵亡是否可避免。`,
            `Review from ${clock(Math.max(0, began - 15000))}, checking visible enemies, teammate distance and escape options before committing. The event record cannot determine whether this death was avoidable.`
          )
        : text(
            '下一局遇到类似交换后，先确认存活队员、兵线和附近资源，再决定推进、回城或继续交战。',
            'After a similar exchange next match, check surviving players, waves and nearby objectives before pushing, recalling or fighting again.'
          )
      moment.limitation = spatial
        ? text(
            '仅汇总满足时间、位置条件的已记录击杀，不代表完整团战或全部参战者。',
            'Only recorded kills meeting time and position conditions; not a complete teamfight or participant list.'
          )
        : text(
            '不据此认定为同一场交战；单条或缺少位置的记录只提供时间线索。',
            'These records do not establish a single fight; individual or position-missing records provide time context only.'
          )
      moment.evidence = [
        {
          label: text('建议回看', 'Suggested replay start'),
          value: clock(Math.max(0, began - 15000))
        }
      ]
      return [
        {
          moment,
          weight: died * 3 + own + assisted + recorded.length + nearbyObjectives.length * 2
        }
      ]
    })
    .sort((a, b) => b.weight - a.weight || a.moment.start! - b.moment.start!)
    .slice(0, 3)
    .map((m) => m.moment)
    .sort((a, b) => a.start! - b.start!)

  const historical = review.findings
    .filter(
      (f) =>
        f.sampleCount >= 10 &&
        ['strength', 'attention'].includes(f.kind) &&
        !(support && ['economy', 'lane', 'combat'].includes(f.dimension))
    )
    .slice(0, 3)
  const hasHistory = review.history.some(
    (h) => h.count >= 10 && h.current !== null && h.median !== null
  )
  const history = block(
    'history',
    hasHistory
      ? text('放回自己的历史中，哪些表现值得关注', 'What stands out against personal history')
      : text('历史样本还不足以评价进步或退步', 'More history is needed to assess a change'),
    historical.length
      ? historical.map(
          (f) =>
            `${f.title}${text('。', '. ')}${f.description}${f.suggestion ? ` ${f.suggestion}` : ''}`
        )
      : [
          hasHistory
            ? text(
                '已有指标达到可比样本要求，暂未发现达到本报告规则阈值的明显差异。可以结合下图的中位数与分布观察本局位置；这不代表所有决策都没有改进空间。',
                'Comparable metrics have enough samples, with no differences reaching this report’s thresholds. The chart shows where this match sits within the distribution; this does not establish that every decision was optimal.'
              )
            : text(
                '每项指标至少需要 10 场有效可比记录，才能形成相对历史评价。下图保留已有样本和本局值；没有足够样本的指标不下结论。',
                'Each metric needs at least 10 valid comparable matches for a historical judgment. The chart retains available samples and current values without drawing conclusions from insufficient data.'
              )
        ]
  )
  history.evidence = historical.flatMap((f) => [
    { label: f.title, value: text(`${f.sampleCount} 场有效样本`, `${f.sampleCount} valid matches`) }
  ])
  history.limitation = text(
    `历史部分始终比较整局表现，排除本局与未来比赛，按同服务器、同队列及当前英雄／位置筛选。${review.crossPatch ? '本次含跨版本样本。' : ''}`,
    `History always compares whole matches, excluding this and future matches, with the same server, queue and selected champion/role filter.${review.crossPatch ? ' This comparison includes other patches.' : ''}`
  )

  const summary =
    scope === 'full'
      ? text(
          `本局${player.win ? '获胜' : '落败'}，所选玩家交出 ${player.kills} / ${player.deaths} / ${player.assists}。`,
          `The selected player ${player.win ? 'won' : 'lost'} with ${player.kills} / ${player.deaths} / ${player.assists}.`
        )
      : dataset.capabilities.events
        ? text(
            `${period}记录到 ${ownKills.length} 次击杀、${assists.length} 次助攻和 ${deaths.length} 次阵亡。`,
            `${period} records ${ownKills.length} kills, ${assists.length} assists and ${deaths.length} deaths.`
          )
        : text(
            '这一阶段缺少事件数据，无法还原参战与阵亡过程。',
            'No event data is available to reconstruct participation and deaths in this phase.'
          )
  const overview = block(
    'overview',
    text(
      scope === 'full' ? '这局表现，先看这几件事' : '这一阶段发生了什么',
      scope === 'full' ? 'What shaped this match' : 'What happened in this phase'
    ),
    [summary]
  )
  if (start >= dataset.duration * 1000)
    overview.paragraphs[0] = text(
      '本局在这一阶段开始前已经结束，因此没有该阶段的表现可供分析。',
      'This match ended before the selected phase began, so there is no phase performance to assess.'
    )
  const metrics = player.metrics
  const contributions: string[] = []
  if (scope === 'full') {
    if (metrics.killParticipation !== null)
      contributions.push(
        text(
          `击杀参与率 ${percent(metrics.killParticipation)}`,
          `${percent(metrics.killParticipation)} kill participation`
        )
      )
    if (!support && metrics.damageShare !== null)
      contributions.push(
        text(
          `承担队伍 ${percent(metrics.damageShare)} 的对英雄伤害`,
          `${percent(metrics.damageShare)} of team champion damage`
        )
      )
    if (support && metrics.visionPerMinute !== null)
      contributions.push(
        text(
          `分均视野得分 ${num(metrics.visionPerMinute)}`,
          `${num(metrics.visionPerMinute)} vision score/min`
        )
      )
    if (support && metrics.controlSeconds !== null)
      contributions.push(
        text(
          `记录到 ${num(metrics.controlSeconds)} 秒控制时间`,
          `${num(metrics.controlSeconds)} seconds of recorded crowd control`
        )
      )
    if (contributions.length)
      overview.paragraphs[0] += contributions.join(text('，', ', ')) + text('。', '.')
  } else if (teamKills.length) {
    overview.paragraphs[0] += text(
      `参与了该阶段已记录的 ${teamKills.length} 次团队击杀中的 ${ownKills.length + assists.length} 次。`,
      ` Involved in ${ownKills.length + assists.length} of ${teamKills.length} recorded team kills in this phase.`
    )
  }
  if (matchup?.end !== null && matchup?.end !== undefined)
    overview.paragraphs.push(matchup.title + text('。', '.'))
  let participationSuggestion: string | null = null
  if (scope === 'full' && opponent) {
    const ownParticipation = metrics.killParticipation
    const otherParticipation = opponent.metrics.killParticipation
    const ownDamage = metrics.damagePerMinute
    const otherDamage = opponent.metrics.damagePerMinute
    if (
      ownParticipation !== null &&
      otherParticipation !== null &&
      ownParticipation < otherParticipation - 0.1
    ) {
      const similarDamage =
        !support &&
        ownDamage !== null &&
        otherDamage !== null &&
        otherDamage > 0 &&
        ownDamage / otherDamage >= 0.9 &&
        ownDamage / otherDamage <= 1.1
      overview.title = similarDamage
        ? text(
            '分均伤害接近对位，参战占比有差距',
            'Similar damage per minute, lower kill participation'
          )
        : text('参与团队击杀的比例低于对位', 'A smaller share of team kills involved this player')
      overview.paragraphs.push(
        text(
          `${similarDamage ? `双方分均对英雄伤害为 ${num(ownDamage!)} 对 ${num(otherDamage!)}，差距在一成以内；` : ''}击杀参与率却是 ${percent(ownParticipation)} 对 ${percent(otherParticipation)}，相差 ${num((otherParticipation - ownParticipation) * 100)} 个百分点。这说明所选玩家覆盖了更少比例的己方击杀，值得关注参战机会与个人资源之间的取舍，但不能据此判断是否应该赶到每一场交战。`,
          `${similarDamage ? `Champion damage/min was ${num(ownDamage!)} versus ${num(otherDamage!)}, within 10%; ` : ''}kill participation was ${percent(ownParticipation)} versus ${percent(otherParticipation)}, a ${num((otherParticipation - ownParticipation) * 100)} percentage-point gap. A smaller share of the selected team’s kills involved this player. Consider participation alongside personal resources; this does not mean every fight should have been joined.`
        )
      )
      participationSuggestion = text(
        '下一局在可预见的资源争夺前，提前确认队友位置和可走的路线，再衡量参战收益与放弃兵线／野怪的代价。',
        'Before a foreseeable objective contest next match, check teammate positions and available routes, then weigh participation against the waves or camps being given up.'
      )
    }
  }
  if (economy) overview.paragraphs.push(economy.paragraphs.at(-1)!)
  // A scope-specific report never borrows a whole-match training conclusion as a phase judgment.
  const attention = review.findings.find(
    (f) =>
      f.kind === 'attention' && (scope === 'full' || (f.timestamp !== null && inScope(f.timestamp)))
  )
  const nextStep =
    scope === 'full' && review.focus
      ? review.focus.suggestion
      : (attention?.suggestion ??
        matchup?.suggestion ??
        participationSuggestion ??
        moments.find((m) => m.suggestion)?.suggestion ??
        null)
  if (attention)
    overview.paragraphs.push(
      `${attention.description}${attention.limitation ? ` ${attention.limitation}` : ''}`
    )
  return { overview, matchup, economy, moments, history, nextStep }
}
