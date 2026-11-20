// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/**
 * lib/bili.js — B 站公开接口的最小读取器（无登录）。
 *
 * 只做三件事：搜索、看视频信息、读评论。
 * 不写入任何账号状态、不点开浏览器、不发评论、不收藏 —— 纯读。
 */

import { createHash } from 'node:crypto'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/** wbi 混淆表（B 站前端硬编码，公开已知） */
const MIXIN_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28,
  14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21,
  56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
]

const md5 = (text) => createHash('md5').update(text).digest('hex')

let cookie = ''
let mixinKey = ''
let navAt = 0

async function ensureKeys() {
  if (mixinKey && Date.now() - navAt < 30 * 60 * 1000) return
  // 先拿一对匿名设备 cookie（buvid3/buvid4）—— 评论接口没有它会返回空列表
  try {
    const spi = await (await fetch('https://api.bilibili.com/x/frontend/finger/spi', {
      headers: { 'User-Agent': UA },
    })).json()
    if (spi?.data?.b_3) cookie = `buvid3=${spi.data.b_3}; buvid4=${spi.data.b_4}`
  } catch {
    /* 拿不到就退回无 cookie，搜索仍然可用 */
  }
  const res = await fetch('https://api.bilibili.com/x/web-interface/nav', {
    headers: { 'User-Agent': UA, ...(cookie ? { Cookie: cookie } : {}) },
  })
  const body = await res.json()
  const img = body?.data?.wbi_img
  if (!img?.img_url || !img?.sub_url) throw new Error('拿不到 wbi 密钥（nav 返回异常）')
  const base = (url) => String(url).split('/').pop().split('.')[0]
  const raw = base(img.img_url) + base(img.sub_url)
  mixinKey = MIXIN_TAB.map((i) => raw[i]).slice(0, 32).join('')
  navAt = Date.now()
}

function sign(params) {
  const wts = Math.floor(Date.now() / 1000)
  const all = { ...params, wts }
  const query = Object.keys(all)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(all[k]).replace(/[!'()*]/g, ''))}`)
    .join('&')
  return `${query}&w_rid=${md5(query + mixinKey)}`
}

async function getJson(url, referer = 'https://www.bilibili.com/') {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Referer: referer, ...(cookie ? { Cookie: cookie } : {}) },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const body = await res.json()
  if (body.code !== 0) throw new Error(`B 站返回 code=${body.code} ${body.message ?? ''}`.trim())
  return body.data
}

const stripTags = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')

/** 搜索视频。order: 综合 totalrank / 最新 pubdate / 最多播放 click / 最多弹幕 dm */
export async function search({ keyword, limit = 10, page = 1, order = 'totalrank' }) {
  await ensureKeys()
  const data = await getJson(
    'https://api.bilibili.com/x/web-interface/wbi/search/type?' +
      sign({ search_type: 'video', keyword, page, page_size: Math.min(Math.max(limit, 1), 30), order }),
  )
  const list = Array.isArray(data?.result) ? data.result : []
  return list.slice(0, limit).map((v) => ({
    bvid: v.bvid,
    title: stripTags(v.title),
    up: v.author,
    play: v.play,
    danmaku: v.video_review,
    pubdate: v.pubdate ? new Date(v.pubdate * 1000).toISOString().slice(0, 10) : '',
    duration: v.duration,
    url: `https://www.bilibili.com/video/${v.bvid}`,
  }))
}

/** 视频信息（标题/UP/简介/分P/统计）。 */
export async function video({ bvid }) {
  const data = await getJson(
    'https://api.bilibili.com/x/web-interface/view?' + new URLSearchParams({ bvid }).toString(),
  )
  return {
    bvid: data.bvid,
    aid: data.aid,
    title: data.title,
    up: data.owner?.name,
    upMid: data.owner?.mid,
    desc: data.desc,
    tname: data.tname,
    duration: data.duration,
    pubdate: data.pubdate ? new Date(data.pubdate * 1000).toISOString().slice(0, 10) : '',
    stat: data.stat,
    pages: (data.pages ?? []).map((p) => ({ page: p.page, part: p.part, duration: p.duration })),
    url: `https://www.bilibili.com/video/${data.bvid}`,
  }
}

/** 热门评论（按热度）。 */
export async function comments({ bvid, limit = 8 }) {
  await ensureKeys()
  const info = await video({ bvid })
  const data = await getJson(
    'https://api.bilibili.com/x/v2/reply/wbi/main?' +
      sign({
        oid: info.aid,
        type: 1,
        mode: 2,
        ps: Math.min(Math.max(limit, 1), 20),
        pn: 1,
        plat: 1,
        web_location: 1315875,
      }),
    `https://www.bilibili.com/video/${bvid}/`,
  )
  const list = [...(data?.top_replies ?? []), ...(data?.replies ?? [])]
  return list.slice(0, limit).map((r) => ({
    user: r.member?.uname,
    like: r.like,
    text: String(r.content?.message ?? '').replace(/\n+/g, ' '),
  }))
}
