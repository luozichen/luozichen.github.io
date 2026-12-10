---
id: cabling
card_id: cabling-card
kind: sect
num: 03
title_en: Cabling and connectors
title_zh: 线缆与接头
hub_title_en: Wire
hub_title_zh: 线缆
hub_desc_en: "HV and signal cabling: SHV, LEMO, first-break-last-make."
hub_desc_zh: "高压与信号线缆：SHV、LEMO、先断后通。"
overview_diagram: cabling
---

<!-- en -->
The cables supplying high voltage to the PMT are thick and terminate in SHV plugs. The signal cables use LEMO. Oscilloscopes and many detectors use BNC, so a BNC-to-LEMO adapter is needed between them.

SHV and LEMO are both coaxial: a central conductor, an insulating layer, a metal shield and an outer jacket. The high voltage (or the signal) travels on the central conductor while the shield carries ground. This is the Faraday-cage principle: the signal inside is not degraded by, and does not radiate into, the outside world.

Both connectors also feature first-break-last-make protection with staggered pin lengths. On mating, ground connects before the central conductor; on unmating, the signal or high-voltage contact breaks before ground. This matters because coaxial cables and power supplies behave like capacitors and hold residual energy even after the supply is switched off. With ground still connected while the live pin separates, any residual voltage drains safely to ground; and on mating the ground return is established first, giving the high voltage a controlled return path instead of letting it back-feed into sensitive circuits.

Finally, SHV and BNC have opposite genders, so a high-voltage cable physically cannot be plugged into low-voltage BNC equipment.

<!-- zh -->
给 PMT 供高压的是粗线缆，接头为 SHV。信号线缆使用 LEMO。示波器和不少探测器用 BNC，因此两者之间需要 BNC 转 LEMO 转接头。

SHV 与 LEMO 都是同轴电缆：中心导体、绝缘层、金属屏蔽层与外护套。高压（或信号）沿中心导体传输，屏蔽层接地。这正是法拉第笼原理——内部的信号不受外界干扰衰变，也不会向外辐射。

两种接头还都具有 staggered 针长带来的“先断后通”（first-break-last-make）保护。插合时接地先于中心导体接通，拔出时信号或高压触点先于接地断开。这一点很重要：同轴电缆与电源本身像电容，断电后仍储存残余能量。拔出时接地仍连着、带电针脚先分离，残余电压便被安全泄放到地；插合时接地回路先建立，高压便有受控的回流路径，而不会反灌进敏感电路。

最后，SHV 与 BNC 的极性（公母）相反，高压线缆在物理上无法插进使用 BNC 的低压设备。
