# 叁仟雧 v0.8

句子、图片与文章的公开内容展示原型。

## 运行

在项目目录执行：

```bat
python -m http.server 8000
```

浏览器打开 `http://localhost:8000`。

## v0.8

- `topbar` 改为 `shell.js` 单一来源，首页与阅读页使用完全相同的 DOM 和样式。
- `topbar` 固定在顶部；不再为阅读页单独调整 `brand-name` 基线。
- `siteTitle` 使用低速动态渐变。
- 句子筛选简化为：全部 / 名言 / 来自网络。
- 默认句子保留 32 条；旧 `category` 字段改为 `kind: quote | network`。
- 网络来源句子的作者统一显示为“来自网络”。
- 移除默认示例图片；图片默认数量为 0。
- 图片不再使用标签：无图片标签筛选、无图片标签输入。
- 卡片加载改为“轨道级”一次性入场，不再每张卡片重复扫光。
- 阅读页删除打字完成后的二次入场/刷新式动画；打字结束只关闭光标。
- 新增统一的新增 / 编辑 / 删除：句子、图片、文章均支持。
- 默认 `content.js` 内容编辑时以 IndexedDB 覆盖记录保存；删除时保存删除标记，不直接破坏源文件。
- 本地新增内容直接保存到 IndexedDB。
- 阅读页提供当前句子/文章的编辑与删除入口。
- `styles.css` 已重新整理为一份干净样式，不再叠加 v0.6 / v0.7 的历史覆盖规则。

## 数据结构

默认内容在 `content.js`。

句子主要字段：

```js
{
  id,
  content,
  source,
  author,
  likes,
  kind, // quote | network
  tags  // 最多 2 个
}
```

图片由上传产生，主要字段：

```js
{
  id,
  imageBlob,
  width,
  height,
  caption,
  source,
  createdAt
}
```

文章主要字段：

```js
{
  id,
  title,
  summary,
  body,
  author,
  source,
  tags,
  createdAt
}
```

## 文件

```text
sanqianji-v0.8/
├─ index.html
├─ reader.html
├─ styles.css
├─ content.js
├─ shell.js
├─ settings.js
├─ data-store.js
├─ app.js
├─ reader.js
├─ gallery.js
└─ README.md
```

`PhotoSwipe 5.4.4` 用于图片预览，`Lucide` 用于界面图标，两者通过 CDN 加载。
