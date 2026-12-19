---
id: pmt-signal
card_id: pmt-signal-card
kind: sect
num: 01
title_en: PMT signal
title_zh: PMT 信号
hub_desc_en: "Analogue PMT pulses."
hub_desc_zh: "PMT 模拟脉冲。"
overview_diagram: signal-pmt
---

<!-- en -->
Detector pulses arrive in different shapes, and a general detector suffers from two kinds of timing jitter:

1. Pulses rise to different heights. A naive fixed voltage threshold therefore fires early for large pulses, which cross it sooner, and late for small ones.
2. Pulses can take different amounts of time to reach their peak.

Both problems can be solved. To define precisely when a signal arrives we use a Constant Fraction Discriminator (CFD): take the pulse height, multiply it by a fraction (0.4 is standard), and record the time at which the waveform crosses that fraction.

The second problem, fortunately, does not arise here. Like most scintillators, plastic scintillators have a *nearly* constant rise time: every pulse takes roughly the same time to reach its peak. This makes the CFD much easier to implement. There is no need to store the whole waveform, find the peak, scale it and analyse it, all of which costs time. If all pulses are assumed to share the same rise time, there is a mathematically equivalent and much faster way to perform CFD.

<!-- zh -->
探测器脉冲的形状各不相同，一般而言一个探测器存在两类时间抖动：

1. 脉冲上升的高度不同。若天真地设一个固定电压阈值，大脉冲会更早越过阈值而提早触发，小脉冲则偏晚。
2. 脉冲到达峰值所需的时间也可能不同。

两个问题都能解决。为了精确定义信号到达的时刻，我们使用恒比定时甄别器（CFD）：取脉冲峰值高度乘以一个比例（常用 0.4），记录波形越过该比例高度的准确时刻。

幸运的是第二个问题在这里并不存在。与多数闪烁体一样，塑料闪烁体的上升时间是*近乎*恒定的：每个脉冲到达峰值所需的时间大体相同。这使得 CFD 的实现容易得多，不必保存整条波形再去求峰、按比例缩放并分析，那些都会引入延迟。若假定所有脉冲上升时间相同，就存在数学上等价而快得多的 CFD 实现方式。
