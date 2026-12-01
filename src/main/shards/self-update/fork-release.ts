import type { SelfUpdateReleaseInfo } from '@shared/shards/self-update'
import { rcompare, valid } from 'semver'

import { resolveSelfUpdateReleaseInfo } from './release-info'

export const FORK_RELEASES_API = 'https://api.github.com/repos/Spelight/league-akari-timer/releases'
export const FORK_RELEASES_PAGE = 'https://github.com/Spelight/league-akari-timer/releases'
const ASSET_PREFIX = `${FORK_RELEASES_PAGE}/download/`

export interface GithubRelease {
  tag_name: string
  draft: boolean
  published_at: string
  body: string | null
  assets: {
    name: string
    size: number
    content_type: string
    browser_download_url: string
    digest: string | null
  }[]
}

export function isTrustedForkArtifact(url: string, filename: string, hash: string | null) {
  try {
    const parsed = new URL(url)
    return (
      parsed.href.startsWith(ASSET_PREFIX) &&
      !parsed.username &&
      !parsed.password &&
      !/[\\/]/.test(filename) &&
      filename.endsWith('.7z') &&
      /^[a-f\d]{64}$/i.test(hash ?? '')
    )
  } catch {
    return false
  }
}

export function resolveForkRelease(
  releases: GithubRelease[],
  currentVersion: string
): SelfUpdateReleaseInfo | null {
  const release = releases
    .filter(
      (r) => !r.draft && valid(r.tag_name.replace(/^v/, '')) && !r.tag_name.includes('.review.')
    )
    .sort((a, b) => rcompare(a.tag_name.replace(/^v/, ''), b.tag_name.replace(/^v/, '')))[0]
  if (!release || !valid(currentVersion)) return null
  return resolveSelfUpdateReleaseInfo(
    {
      version: release.tag_name.replace(/^v/, ''),
      publishedAt: release.published_at,
      description: `${release.body ?? ''}\n\n[GitHub 下载与使用说明](${FORK_RELEASES_PAGE})`,
      artifacts: release.assets.flatMap((asset) => {
        const hash = asset.digest?.replace(/^sha256:/, '') ?? null
        if (!isTrustedForkArtifact(asset.browser_download_url, asset.name, hash)) return []
        return [
          {
            platform: 'win32',
            arch: 'x64',
            fileName: asset.name,
            size: asset.size,
            contentType: asset.content_type,
            sha256: hash,
            downloadUrl: asset.browser_download_url
          }
        ]
      })
    },
    currentVersion,
    { platform: process.platform, arch: process.arch }
  )
}
