# GravityDesk

GravityDesk 是一个 Windows 10/11 桌面组件。本轮重点是基于
[`s0xDk/ghostty-blackhole`](https://github.com/s0xDk/ghostty-blackhole)
的 Schwarzschild 光线积分，实现可拖动、置顶显示的黑洞回收站和实时桌面透镜。

## 当前行为

- 黑洞窗口约为 `252 × 168 DIP`，无边框、透明背景。
- 黑影中央是文件投放区；按住左右吸积盘或外圈可移动窗口。
- 黑洞置于普通程序窗口上方；锁屏、休眠、系统界面或全屏程序出现时隐藏。
- 透镜实时取样黑洞所在显示器，只在本机内存和显卡中使用，不保存、不上传。
- 关闭透镜后仍显示程序化事件视界和吸积盘。
- 文件和文件夹通过 Windows 系统回收站处理；磁盘根目录、系统目录、程序目录和应用数据目录受到保护。
- 书架代码和数据保持原状，本轮未重做。

## 构建来源

- GravityDesk：`0.2.3`
- ghostty-blackhole：`b49fa0ab2eaf0644a690f4cb386d70c21eb9f969`
- 第三方许可见 `THIRD_PARTY_NOTICES.md`

## 开发与验证

```powershell
npm install
npm run typecheck
npm test
npm run build
npm run dist:dir
```

原生前台探测组件会在 `predev` 和 `prebuild` 阶段使用 Windows 自带的
.NET Framework C# 编译器构建。
