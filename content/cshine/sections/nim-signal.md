---
id: nim-signal
card_id: nim-signal-card
kind: sect
num: 02
title_en: NIM signal
title_zh: NIM 信号
hub_desc_en: "Fast NIM logic: −16 mA / −0.8 V across 50 Ω."
hub_desc_zh: "快 NIM 逻辑信号：50 Ω 端接下 −16 mA / −0.8 V。"
overview_diagram: signal-nim
---

<!-- en -->
NIM (Nuclear Instrumentation Module) pulses are fast current-mode logic signals used for triggers, timing, and coincidence logic, representing a strict boolean state.

An active (true) state is defined as a current of −16 mA, while an inactive (false) state is 0 mA. Across the standard $50\,\Omega$ termination, that gives voltage levels of −800 mV (true) and 0 V (false).

In practice, NIM signals are almost always carried over $50\,\Omega$ coaxial cables with LEMO connectors.

<!-- zh -->
NIM（Nuclear Instrumentation Module，核仪器插件标准）脉冲是一种高速电流型逻辑信号，用于触发、定时和符合逻辑，表示严格的布尔状态。

有效（true）状态定义为 −16 mA 的电流，无效（false）状态为 0 mA。在标准的 $50\,\Omega$ 端接负载下，对应的电压电平为 −800 mV（true）和 0 V（false）。

实际实验中，NIM 信号几乎都通过 $50\,\Omega$ 同轴线缆与 LEMO 接头传输。
