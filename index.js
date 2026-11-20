// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/**
 * dsh-bili-peek — 只在被调用时才动的 B 站读取器。
 *
 * 设计约束（用户明确要求）：
 *  - 不自动跑任何一轮（没有定时器、没有后台任务、没有 headless 会话）
 *  - 不写入账号状态（不评论、不投币、不收藏、不发私信）
 *  - 不碰浏览器（不弹窗、不抢前台、不改你的 B 站登录态）
 *  - 只有模型显式调用 bili_* 时才发一次 HTTP GET
 */

import { comments, search, video } from './lib/bili.js'

/** 极简 defineTool 等价物：parameters 用可读的属性表，转成 JSON Schema。 */
function tool(options) {
  const properties = {}
  const required = []
  for (const [key, spec] of Object.entries(options.parameters ?? {})) {
    const { required: isRequired, ...rest } = spec
    properties[key] = rest
    if (isRequired === true) required.push(key)
  }
  const parameters = { type: 'object', properties }
  if (required.length > 0) parameters.required = required
  return {
    name: options.name,
    description: options.description,
    parameters,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
    },
    execute: async (args) => {
      try {
        return { text: await options.execute(args ?? {}) }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { text: `✗ ${options.name} 失败：${message}` }
      }
    },
  }
}

const DEFS = [
  {
    name: 'bili_search',
    description:
      '在 B 站搜索视频，返回 BV 号 / 标题 / UP / 播放量 / 日期。只读公开接口，不需要登录，不产生任何账号行为。' +
      '想读某个视频的具体内容，拿返回的 bvid 再调 bili_video 或 bili_comments。',
    parameters: {
      keyword: { type: 'string', description: '搜索关键词', required: true },
      limit: { type: 'integer', description: '返回几条，默认 8，最多 30' },
      order: {
        type: 'string',
        enum: ['totalrank', 'pubdate', 'click', 'dm'],
        description: '排序：totalrank 综合（默认）/ pubdate 最新 / click 最多播放 / dm 最多弹幕',
      },
    },
    async execute({ keyword, limit, order }) {
      const rows = await search({ keyword, limit: Number(limit) || 8, order: order || 'totalrank' })
      if (rows.length === 0) return `没有搜到「${keyword}」的结果。`
      return rows
        .map(
          (v, i) =>
            `${i + 1}. ${v.bvid} | ${v.title}\n   UP ${v.up} · 播放 ${v.play} · 弹幕 ${v.danmaku} · ${v.pubdate}`,
        )
        .join('\n')
    },
  },
  {
    name: 'bili_video',
    description:
      '读一个 B 站视频的公开信息：标题、UP、简介全文、分区、时长、统计、分P 列表。' +
      '简介经常就是插件/工具的说明与下载地址，比看视频本身省得多。',
    parameters: {
      bvid: { type: 'string', description: 'BV 号，如 BV1JFhH6rE4M', required: true },
    },
    async execute({ bvid }) {
      const v = await video({ bvid: String(bvid).trim() })
      const lines = [
        `《${v.title}》`,
        `UP ${v.up} · ${v.tname} · ${v.pubdate} · 时长 ${Math.round(v.duration / 60)} 分钟`,
        `播放 ${v.stat?.view} · 弹幕 ${v.stat?.danmaku} · 评论 ${v.stat?.reply} · 收藏 ${v.stat?.favorite}`,
        `简介：${v.desc || '(空)'}`,
      ]
      if (v.pages.length > 1) lines.push(`分P：${v.pages.map((p) => `P${p.page} ${p.part}`).join(' / ')}`)
      return lines.join('\n')
    },
  },
  {
    name: 'bili_comments',
    description: '读一个视频的热门评论（按热度），用来判断这个工具/方案在真实用户那里好不好用。只读，不回复。',
    parameters: {
      bvid: { type: 'string', description: 'BV 号', required: true },
      limit: { type: 'integer', description: '返回几条，默认 8，最多 20' },
    },
    async execute({ bvid, limit }) {
      const rows = await comments({ bvid: String(bvid).trim(), limit: Number(limit) || 8 })
      if (rows.length === 0) return '这个视频没有可读的评论。'
      return rows.map((r) => `[${r.like} 赞] ${r.user}：${r.text.slice(0, 160)}`).join('\n')
    },
  },
]

export const inject = ['tools']

export function apply(ctx) {
  ctx.effect(() => {
    const disposers = DEFS.map((def) => ctx.tools.register(tool(def)))
    return () => {
      for (const dispose of disposers) {
        try {
          if (typeof dispose === 'function') dispose()
        } catch {
          /* 卸载失败不该影响别人 */
        }
      }
    }
  })
}
