---
id: nim-signal
card_id: nim-signal-card
kind: sect
title_en: NIM Signal
title_zh: NIM 信号
hub_desc_en: "Fast NIM logic: −16 mA / −0.8 V across 50 Ω."
hub_desc_zh: "快 NIM 逻辑信号：50 Ω 端接下 −16 mA / −0.8 V。"
overview_diagram: signal-nim
---

<!-- en -->
NIM (Nuclear Instrumentation Module) pulses are fast ==current-mode==, ==negative-polarity== digital logic signals. They are commonly used for triggers, timing, and coincidence logic.

The quiescent (false / LOW) state is defined as ==0 mA==, and the active (true / HIGH) state is defined as ==−16 mA==.

Across the standard $50\,\Omega$ LEMO termination, that gives voltage levels of −800 mV (true) and 0 V (false).

In practice, NIM signals are almost always carried over $50\,\Omega$ coaxial cables with LEMO connectors.

<!-- zh -->
NIM（Nuclear Instrumentation Module，核仪器插件标准）脉冲是一种高速==电流型==、==负极性==数字逻辑信号，常用于触发、定时和符合逻辑。

静态（false / 低电平）定义为 ==0 mA==，有效（true / 高电平）定义为 ==−16 mA==。

在标准的 $50\,\Omega$ LEMO 端接负载下，对应的电压电平为 −800 mV（true）和 0 V（false）。

实际实验中，NIM 信号几乎都通过 $50\,\Omega$ 同轴线缆与 LEMO 接头传输。
