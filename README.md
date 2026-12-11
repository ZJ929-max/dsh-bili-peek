# dsh-bili-peek

> **English:** Read-only Bilibili search / video / comments for DeepSeek Harness.

只在被调用时才读 B 站的三个工具，给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 用。

判断「某个工具/插件值不值得装」时，视频简介往往就是完整的说明与下载地址，热门评论区则集中了踩坑记录——这两样都比看视频本身省时间。

## 三个工具

| 工具 | 作用 |
|---|---|
| `bili_search` | 按关键词搜视频：BV 号、标题、UP、播放量、日期 |
| `bili_video` | 读一个 BV 号的标题、UP、**简介全文**、分区、时长、统计、分P |
| `bili_comments` | 读热门评论，用来判断一个工具在真实用户那里好不好用 |

## 它不会做的事

- 不登录、不把 cookie 写到磁盘（只在内存里保留一次匿名设备 cookie）
- 不定时跑、不起后台会话、不写日报
- 不发评论、不投币、不收藏、不发私信
- 不打开浏览器、不抢前台、不改你平时的 B 站登录态

你不调它，它就只是一行已加载的插件配置。

## 安装

```bash
dsh plugin --profile <profile> add git+https://github.com/ZJ929-max/dsh-bili-peek.git
```

## 已知限制

- **读不到字幕**：B 站字幕接口需要登录态，本插件刻意不做登录。
- 搜索走公开的 wbi 接口，B 站更换签名算法时可能失效，届时需要更新 `lib/bili.js` 里的 `MIXIN_TAB`。
- 无登录态下热门评论可能读不全，返回空列表属于已知情况。
- 只覆盖视频；动态、专栏、直播不在范围内。

## 许可

MPL-2.0。见 [LICENSE](LICENSE)。
