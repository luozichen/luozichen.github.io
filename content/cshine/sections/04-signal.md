---
id: signal
card_id: signal-card
kind: sect
num: 01
title_en: Signal types
title_zh: 信号类型
hub_desc_en: "Analogue PMT pulses, fast NIM logic (−16 mA / −0.8 V), TTL, and ECL."
hub_desc_zh: "模拟 PMT 脉冲、快 NIM 逻辑信号（−16 mA / −0.8 V）、TTL 与 ECL。"
overview_diagram: signal
---

<!-- en -->
### PMT signal

Detector pulses arrive in different shapes, and a general detector suffers from two kinds of timing jitter:

1. Pulses rise to different heights. A naive fixed voltage threshold therefore fires early for large pulses, which cross it sooner, and late for small ones.
2. Pulses can take different amounts of time to reach their peak.

Both problems can be solved. To define precisely when a signal arrives we use a Constant Fraction Discriminator (CFD): take the pulse height, multiply it by a fraction (0.4 is standard), and record the time at which the waveform crosses that fraction.

The second problem, fortunately, does not arise here. Like most scintillators, plastic scintillators have a *nearly* constant rise time: every pulse takes roughly the same time to reach its peak. This makes the CFD much easier to implement. There is no need to store the whole waveform, find the peak, scale it and analyse it, all of which costs time. If all pulses are assumed to share the same rise time, there is a mathematically equivalent and much faster way to perform CFD.

### NIM signal

NIM (Nuclear Instrumentation Module) pulses are fast current-mode logic signals used for triggers, timing, and coincidence logic, representing a strict boolean state.

An active (true) state is defined as a current of −16 mA, while an inactive (false) state is 0 mA. Across the standard $50\,\Omega$ termination, that gives voltage levels of −800 mV (true) and 0 V (false).

In practice, NIM signals are almost always carried over $50\,\Omega$ coaxial cables with LEMO connectors.

### TTL signal

Below +0.4 V in the quiescent state, and +4 V for an output pulse.

### ECL signal

*Not yet written.*

<!-- zh -->
### PMT 信号

探测器脉冲的形状各不相同，一般而言一个探测器存在两类时间抖动：

1. 脉冲上升的高度不同。若天真地设一个固定电压阈值，大脉冲会更早越过阈值而提早触发，小脉冲则偏晚。
2. 脉冲到达峰值所需的时间也可能不同。

两个问题都能解决。为了精确定义信号到达的时刻，我们使用恒比定时甄别器（CFD）：取脉冲峰值高度乘以一个比例（常用 0.4），记录波形越过该比例高度的准确时刻。

幸运的是第二个问题在这里并不存在。与多数闪烁体一样，塑料闪烁体的上升时间是*近乎*恒定的：每个脉冲到达峰值所需的时间大体相同。这使得 CFD 的实现容易得多，不必保存整条波形再去求峰、按比例缩放并分析，那些都会引入延迟。若假定所有脉冲上升时间相同，就存在数学上等价而快得多的 CFD 实现方式。

### NIM 信号

NIM（Nuclear Instrumentation Module，核仪器插件标准）脉冲是一种高速电流型逻辑信号，用于触发、定时和符合逻辑，表示严格的布尔状态。

有效（true）状态定义为 −16 mA 的电流，无效（false）状态为 0 mA。在标准的 $50\,\Omega$ 端接负载下，对应的电压电平为 −800 mV（true）和 0 V（false）。

实际实验中，NIM 信号几乎都通过 $50\,\Omega$ 同轴线缆与 LEMO 接头传输。

### TTL 信号

静态时低于 +0.4 V，输出脉冲时为 +4 V。

### ECL 信号

*待补充。*
