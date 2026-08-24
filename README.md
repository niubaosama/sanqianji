# 三千集 v0.6

句子、图片与文章的公开内容展示项目。

## 运行

在项目目录执行：

```bat
python -m http.server 8000
```

浏览器打开：

```text
http://localhost:8000
```

## v0.6

- 重写首页首屏，缩小 hero 的占用空间。
- 重做句子卡片的排版、颜色、边框与交互。
- 车流轨道只在内容真实超出可视宽度时滚动；内容不足时保持静态。
- 重写 `reader.js`，修复 `$$ is not defined`，统一句子与文章阅读链路。
- 调整沉浸阅读的字号层级、状态栏和长内容滚动逻辑。
- 图片预览改用 PhotoSwipe 5，支持缩放、滑动、键盘与触摸操作。
- 图片上传时记录宽高，供 PhotoSwipe 正确计算预览尺寸。
- 保留浅色/深色模式与 Lucide 图标。
- 保留原有 71 条句子数据和 v0.2 起的 IndexedDB 数据库名，旧的本地收录仍可继续读取。

## 目录

```text
sanqianji-v0.6/
├─ index.html
├─ reader.html
├─ styles.css
├─ content.js
├─ app.js
├─ reader.js
├─ gallery.js
├─ assets/
└─ README.md
```

## 外部依赖

- Lucide：界面图标。
- PhotoSwipe 5.4.4：图片预览、缩放、手势与键盘浏览。


## v0.6
- 重做首页色彩、卡片与动效层次。
- traffic-lane 仍只在真实溢出时滚动。
- 首页句子卡片移除序号、角落装饰和打开按钮。
- 统一 index / reader 的品牌位置。
- 修复打字机文字持续重排与结束跳行。
- 阅读页点赞支持 +1、取消与本地记忆。
