# HURRY HARD / 冰壶乱斗

一个 **三个人挤在同一块键盘上** 的 QWOP 式冰壶小游戏初稿。

![开场](screenshots/intro.png)

> 石头是简单的，腿不是。  
> The stone is the easy part. The legs are not.

玩家 1 控制一个关节不太听使唤的冰壶选手：从 hack 蹬**一步**出去，然后单脚滑行、保持平衡、在 hog line 前出手；玩家 2 和玩家 3 变成两名刷冰队友，一个负责把石头刷得更远，一个负责把线路刷回来。

- **P1 / THE SLIDER**：一次蹬冰 + 滑行 + 瞄准 + 出手
- **P2 / THE WEIGHT**：按 `F` 刷力度
- **P3 / THE LINE**：按 `J` / `L` 刷路线
- 一局 3 颗石头，按离 skip 的扫帚标记的距离得分，满分 15。

![出手](screenshots/delivery.png)

## 运行

不用安装依赖，也不用构建。

```bash
# 最简单：直接用浏览器打开
open index.html

# 或者起一个本地静态服务器
cd curling-qwop
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000
```

建议用桌面浏览器，窗口比例 16:10；画面会按窗口大小自动缩放。  
`file://` 直接打开也可以运行（已用 Chromium 验证）。

## 操作

| 玩家 | 按键 | 作用 |
| --- | --- | --- |
| P1 | 按住 `O` | 把前腿/滑行腿伸出去，进入滑行姿态 |
| P1 | 按 `Q` | 后腿在 hack 上蹬一次；**只有一次**，之后再按不会加速 |
| P1 | 按住 `W` | 收后腿，别让后脚拖冰 |
| P1 | 按住 `P` | 屈前膝刹车，降低石头重量 |
| P1 | `A` / `D` | 把瞄准线往左 / 右修剪 |
| P1 | `Space` | 出手；也在各个界面里继续 / 跳过 |
| P2 | 按住 `F` | 刷力度：降低摩擦，让石头走得更远 |
| P3 | 按住 `J` / `L` | 往左 / 往右刷线路，同时压一点 curl |
| 任意 | `M` | 静音 / 取消静音 |
| 任意 | `R` | 最终结算页重新开始（空格也可以） |

### 一球流程

1. **BRIEF**：看这一球的 target、目标深度和 curl 方向。
2. **DELIVERY**：先按住 `O` 把滑行腿伸出去，再按 `Q` 蹬一次；随后按住 `W` 收后腿，靠滑行进入出手区，按 `Space` 出手。  
   `Q` 只生效一次，之后不能再加速。石头在出手前越过 hog line 就犯规。
3. **SWEEP**：石头滑行时，P2 和 P3 按住各自的键刷冰。  
   两个人都刷会有 `SYNC +` 加成，但体力会掉得更快。
4. **RESULT**：按离扫帚标记的距离给分。

### 计分

| 离 target | 分数 | 评价 |
| --- | --- | --- |
| ≤ 0.15 m | 5 | BUTTON |
| ≤ 0.60 m | 3 | DRAW |
| ≤ 1.20 m | 2 | IN THE HOUSE |
| ≤ 1.83 m | 1 | EDGE OF THE HOUSE |
| 更远 | 0 | — |
| 没到 hog line / 出界 | 0 | HOG / OUT |

3 球累计，满分 15。成绩会存到 `localStorage` 里。

![刷冰](screenshots/sweep.png)

## 关于物理

石头运动部分参考了 [DigitalCurling](https://github.com/digitalcurling/DigitalCurling) 的 **FCV1（Friction-CurlVelocity v1）** 模型，把
[`simulator_fcv1.cpp`](https://github.com/digitalcurling/DigitalCurling/blob/main/src/simulator/src/fcv1/simulator_fcv1.cpp)
里的运动公式移植成了纯 JS（`js/physics.js`）：

```text
纵向减速度:
a(v) = -(0.00200985 / (v + 0.06385782) + 0.00626286) * 9.80665

横向曲率:
yawRate(v) = sign(ω) * 0.00820 * v^(-0.8)

角速度衰减:
dω/dt = -0.025 / max(v, 0.001)
```

每帧按固定小步长积分，并保留了这些真实尺寸：

- 冰壶半径：`0.145 m`
- hog line：`32.004 m`
- tee line：`38.405 m`
- house 半径：`1.829 m`
- 冰面宽度：`4.75 m`

在 `2.4 m/s` 出手、无刷冰时，这版代码会滑行约 `38.2 m`，横向 curl 约 `2.1 m`，和原模型一致。

### 与原引擎的差异

- **没有碰撞**：原版用 Box2D 做多壶碰撞；这个初稿一次只模拟一颗石头，所以省略了碰撞。
- **刷冰是游戏化近似**：原 FCV1 不包含刷冰。这里用“降低纵向摩擦 + 压制 curl + 横向微推”来近似，参数是为了让 P2 / P3 的操作有明确、可读的影响，不是严格的实验模型。
- **时间压缩**：真实一球约 25–30 秒；游戏里按 `3.4×` 时间推进，保持手感。刷冰强度也按这个倍率做了缩放，否则按住一秒就会把石头刷飞。
- **出手起点被抽象成 y=0**：QWOP 的蹬冰距离和真实 30 多米助跑不是一比一，重点在操作节奏，而不是复刻完整 delivery。

## 文件结构

```text
curling-qwop/
├── index.html
├── package.json
├── css/style.css
├── js/
│   ├── physics.js      # FCV1 物理移植、预测、计分
│   ├── delivery.js     # QWOP 关节/蹬冰/平衡/瞄准
│   ├── audio.js        # WebAudio 合成音效
│   ├── renderer.js     # 全部黑白 Canvas 绘制
│   └── game.js         # 状态机、输入、三球流程
├── bots/
│   ├── steady-hand.js
│   └── panic-button.js
├── lib/
│   └── headless-game.js
├── scripts/
│   ├── run-bot.js
│   └── duel.js
├── test/
│   ├── physics.test.js
│   ├── delivery.test.js
│   └── headless.test.js
├── screenshots/
└── THIRD_PARTY_NOTICES.md
```

## 测试

```bash
node --test test/*.test.js
```

测试覆盖：

- FCV1 参考轨迹（2.4 m/s 的 range / curl）
- 正旋与逆旋方向
- 刷冰对距离和线路的影响
- 计分与 foul
- 单次蹬冰、二次 Q 无效、O 预伸、W 收腿、hog line、瞄准
- 预测 range 的单调性
- 无头 bot 对局：同 seed 可复现、三球完整流程、零操作 bot 得 0 分

## 脚本对战 / Bot duel

游戏现在带一个 **headless match harness**：不启动浏览器，直接复用 `DeliveryRig`、FCV1 石头物理、刷冰体力和计分规则。bot 只能像玩家一样返回按键状态，不能直接改石头位置或分数。

```bash
# 跑一个 bot，查看三颗石头的逐球结果和总分
node scripts/run-bot.js bots/steady-hand.js --seed 2026

# 两个 bot 用同一个 seed / 同一组 target 对打
node scripts/duel.js bots/steady-hand.js bots/panic-button.js --seed 2026

# 也可以用 npm scripts
npm run bot -- bots/steady-hand.js --seed 2026
npm run duel -- bots/steady-hand.js bots/panic-button.js --seed 2026
```

当前 baseline（seed `2026`）：

| bot | 总分 | 三球累计距离（tie-break） |
| --- | --- | --- |
| `steady-hand` | **15 / 15** | **0.39 m** |
| `panic-button` | 0 / 15 | 297.00 m |

`steady-hand` 是完整示例：它会在 O 伸展后单次 Q 蹬冰，滑行时用 W 收后腿，按目标反解瞄准，再用 F/J/L 把预测落点修到 target。`panic-button` 是故意写得很笨的陪练。

### Bot 接口

在 `bots/` 里新建一个文件，例如 `bots/your-name.js`：

```js
module.exports = {
  name: "your-name",
  author: "your-name",
  createBot() {
    return {
      reset(shot) {
        // shot = { shotIndex, target: {x, y}, spinSign, seed }
      },
      act(state) {
        // 返回和键盘一样的按键状态
        return {
          o: false, q: false, w: false, p: false,
          a: false, d: false, space: false,
          f: false, j: false, l: false,
        };
      },
    };
  },
};
```

每个 tick 调用一次 `act(state)`，频率是 120 Hz：

- `state.phase`：`"delivery"` 或 `"sweep"`
- `state.target` / `state.spinSign` / `state.shotIndex`
- `state.delivery`：`x`, `stoneX`, `vx`, `v0`, `aim`, `hipR`, `frontSet`, `pushUsed`, `pushQuality`, `stability`, `releaseZoneX`, `hogX`, `canRelease`
- `state.stone`：`x`, `y`, `vx`, `vy`, `speed`
- `state.sweep`：`depth`, `line`, `depthStamina`, `lineStamina`, `lineDir`
- 可以直接 `require("../js/physics.js")` 做轨迹预测（`steady-hand` 就是这么做的）

规则：

- 同一 seed 下两个 bot 拿到完全相同的 target 和 spin。
- 石头在手里越过 hog line、出界、摔跤、没到 hog line，都是 0 分。
- 先比总分；同分时比三球累计离 target 的距离，越近越赢。
- 单次蹬冰和早出手规则由 harness 强制执行，bot 不能绕开。

这部分的文件：

```text
├── bots/steady-hand.js      # baseline
├── bots/panic-button.js     # 陪练
├── lib/headless-game.js     # 120 Hz 无头对局
├── scripts/run-bot.js       # 单 bot 跑分
└── scripts/duel.js          # 双 bot 对打
```

## 已知限制 / 下一步

这是初稿，优先把“三个人一台电脑互相甩锅”的感觉做出来。可以继续加：

1. **多壶碰撞**：把 Box2D 的圆-圆碰撞也移植进来，支持打甩、传击和真正的 end 计分。
2. **对手队 / AI**：目前只有一队 3 颗石头；可以加一个会打 draw 的 AI，或者本地双队。
3. **更清楚的力度反馈**：现在用“无后续刷冰的预测落点”做辅助；可以加一个更直观的“力度窗口”或 skip 的喊话。
4. **冰面随机性**：加入每球略微变化的摩擦 / pebble，让预测不是完全精确。
5. **角色动画**：现在的关节是弹簧 + 两段腿的简化模型，可以换成真正的刚体 / 约束求解；也可以把“hack 一次蹬冰 → 单脚滑行”的动作做得更细。
6. **美术与音效**：目前全部程序化黑白；之后可以加手绘线稿、观众声、扫帚摩擦声层次。
7. **移动端 / 手柄**：现在需要键盘；可以做触屏按钮或手柄映射。

## 截图

![结算](screenshots/result.png)
![最终结算](screenshots/final.png)

## Credits

- 冰壶物理模型：[DigitalCurling](https://github.com/digitalcurling/DigitalCurling) / [DigitalCurling4-Server](https://github.com/digitalcurling/DigitalCurling4-Server) · MIT License · Copyright (c) 2022–2026 UEC Takeshi Ito Laboratory
- 本原型由 HURRY HARD 小项目编写；代码可自由修改、拆解、继续做。
- 字体使用系统字体（Arial Black / Helvetica Neue / PingFang SC / Songti SC），没有额外字体依赖。

完整第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
