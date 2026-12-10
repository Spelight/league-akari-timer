import { expect, it } from 'vitest'

import { type GithubRelease, resolveForkRelease } from './fork-release'

const release = (version: string): GithubRelease => ({
  tag_name: `v${version}`,
  draft: false,
  published_at: '2026-12-01T00:00:00Z',
  body: '',
  assets: []
})

it('keeps the review special edition out of ordinary timer update checks', () => {
  const result = resolveForkRelease(
    [release('1.9.0-beta.review.20270101.1'), release('1.5.3-beta.timer.20261201.1')],
    '1.5.2-beta.timer.20261129.1'
  )
  expect(result?.version).toBe('1.5.3-beta.timer.20261201.1')
  expect(result?.isNew).toBe(true)
  expect(resolveForkRelease([release('1.9.0-beta.review.20270101.1')], '1.5.3')).toBeNull()
})

it('never offers the standalone analyzer as a timer update', () => {
  expect(
    resolveForkRelease(
      [release('9.0.0-beta.analyzer.20261211.1'), release('1.5.3-beta.timer.20261211.1')],
      '1.5.3-beta.timer.20261210.2'
    )?.version
  ).toBe('1.5.3-beta.timer.20261211.1')
  expect(
    resolveForkRelease([release('9.0.0-beta.analyzer.20261211.1')], '1.5.3-beta.timer.20261211.1')
  ).toBeNull()
})
