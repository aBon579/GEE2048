# 大湾鸡2048 🐔

每局随机阵容的小鸡合成游戏：把两只相同的小鸡合在一起，一路合出 **街舞老师**（固定的最高级）就胜利！

电脑和手机是两套独立 UI：**按设备自动识别**（电脑浏览器打开是电脑版、手机/平板打开是手机版，与窗口大小无关），右上角可手动切换，玩法弹层里可恢复自动识别。

## 玩法

- 每局从 12 只小鸡里**随机抽 10 只**、随机担任 2～1024 级；**街舞**固定是最高级（2048）
- 棋盘格子以小鸡头像为主，右上角有斜放角标标注本局对应的等级数字；顶部「进化链」展示完整对应关系
- 操作：电脑用 **方向键 / WASD**，手机在棋盘上**滑动**
- 本局得分 = 合成过的最高级小鸡；结束后进入「往局回顾」画廊
- 「图鉴」记录保存在访客自己的浏览器里（localStorage，约 1KB），可一键清空；关闭网页后对局本身不保存

## 本地预览

直接双击 `index.html` 就能玩；或起一个本地服务：

```bash
python -m http.server 8123
# 打开 http://127.0.0.1:8123
```

## 发布到 GitHub Pages（免费上线）

1. 在 GitHub 新建一个 **public** 仓库（如 `GEE2048`），不要勾选任何初始化文件
2. 推送本项目：

   ```bash
   git remote add origin https://github.com/<你的用户名>/GEE2048.git
   git push -u origin main
   ```

3. 打开仓库 **Settings → Pages**，Build and deployment 里：
   - Source 选 **Deploy from a branch**
   - Branch 选 **main** / 目录 **/ (root)**，保存
4. 等 1~2 分钟，访问 `https://<你的用户名>.github.io/GEE2048/` 即可

以后更新了代码，`git push` 后 Pages 会自动重新发布。

## 目录结构

```
index.html   页面骨架（启动页 + 两套 UI 容器 + 弹层）
style.css    两套界面样式（电脑版 / 手机版，由设备自动识别切换）
game.js      游戏逻辑：2048 核心 + 每局随机阵容 + 图鉴 + 双 UI 渲染
assets/      13 张小鸡头像 + logo.png/favicon.png（由 pics/ 原图处理而来）
pics/        原始素材（本地保留，不发布）
tools/       图片处理脚本（本地保留，不发布）
```

## 更换头像 / 调整

- 换图：替换 `pics/` 里的图后运行 `python -I tools/resize_assets.py` 重新生成 `assets/`
- 改小鸡名字：编辑 `game.js` 顶部的 `CHICKENS` 数组
- 胜利目标固定是 `id: 'jiewu'`（街舞）；其余小鸡每局随机上场的等级
