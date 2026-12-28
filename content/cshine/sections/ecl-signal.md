---
id: ecl-signal
card_id: ecl-signal-card
kind: sect
title_en: ECL Signal
title_zh: ECL 信号
hub_desc_en: "Fast differential logic (−0.9 V / −1.7 V) over twisted-pair ribbon cables."
hub_desc_zh: "高速差分逻辑（−0.9 V / −1.7 V），常通过双绞排线高密度传输。"
overview_diagram: signal-ecl
---

<!-- en -->
ECL (Emitter-Coupled Logic) is an ultra-fast ==differential== logic standard widely used on high-density nuclear electronics such as multi-channel TDCs (like the V775), discriminators, and logic fan-outs.

Instead of a single wire referenced to ground, each channel uses a twisted pair carrying two complementary signals ($D^+$ and $D^-$) that swing in opposite directions between roughly ==`−0.9 V` (HIGH) and `−1.7 V` (LOW)==, giving a ~0.8 V swing across a $100\,\Omega$–$120\,\Omega$ termination resistor between the pair.

### Why ECL is used

- **Sub-nanosecond speed**: Transistors in ECL are steered between states without ever saturating, giving rise times under ~1 ns (even faster than NIM).
- **High channel density and noise immunity**: Because the receiver senses only the voltage difference $(D^+ - D^-)$, common-mode electromagnetic noise picked up along the cable cancels out. That allows a single 34-pin flat twisted-pair ribbon cable to carry 16 fast timing channels cleanly instead of 16 bulky LEMO coax cables.

Newer modules (such as the N914's `T_OUT#` header) often use **LVDS** (Low-Voltage Differential Signaling, ~±350 mV centered at `+1.2 V` across $100\,\Omega$) for the same high-density differential role at lower power. Although both ECL and LVDS are differential over twisted pairs, their voltage levels are not directly interchangeable without a level translator.

<!-- zh -->
ECL（Emitter-Coupled Logic，射极耦合逻辑）是一种超高速==差分==逻辑标准，广泛用于多路 TDC（如 V775）、甄别器与逻辑扇出等高密度核电子学模块。

与以地为参考的单端线不同，ECL 的每一路都由一对双绞线传输两个互补信号（$D^+$ 与 $D^-$），两者反相摆动于约 ==`−0.9 V`（高）与 `−1.7 V`（低）==之间（摆幅约 0.8 V），接收端在线对之间端接 $100\,\Omega$–$120\,\Omega$ 电阻。

### 为什么使用 ECL

- **亚纳秒级速度**：ECL 内部晶体管在状态切换时不会进入饱和区，上升时间可低于 1 ns（甚至比快 NIM 更快）。
- **高通道密度与强抗干扰**：接收端只关心两根线的压差 $(D^+ - D^-)$，沿线缆耦合进来的共模电磁噪声会自动抵消。因此一根 34 针双绞排线就能干净地传输 16 路快定时信号，无需插满 16 根粗壮的 LEMO 同轴线。

较新的模块（例如 N914 的 `T_OUT#` 排线接口）常改用 **LVDS**（低压差分信号，以 `+1.2 V` 为中心、在 $100\,\Omega$ 上摆幅约 ±350 mV）在更低功耗下实现同样的高密度差分传输。虽然 ECL 与 LVDS 都是双绞差分信号，但两者电平不同，不能不经电平转换直接互连。
