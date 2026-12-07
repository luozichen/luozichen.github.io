---
id: pmt
card_id: pmt-card
kind: sect
num: 02
title_en: The photomultiplier tube
title_zh: 光电倍增管
overview_diagram: pmt
---

<!-- en -->
The PMT is biased through a voltage divider with multiple stages; this tube (N4021) uses 12. A high negative voltage is applied and the divider sets a different potential on every dynode. Successive dynodes are separated by a resistor *R*, except the first stage, which uses 2*R*. The later stages also have a capacitor in parallel with each resistor.

The initial photoelectron enters the first stage, where the potential difference accelerates it into the dynode and knocks out further electrons. The multiplied electrons proceed to the next stage, are accelerated again and strike the next dynode, and so on: an avalanche.

Each time an electron strikes a dynode, charge conservation requires that the emitted electrons be drawn from the dynode material itself. The dynode is transiently depleted, which lowers its voltage (*Q* = *CV*, and the dynode structure has its own capacitance). At the early stages this is negligible.

In a sense each dynode voltage serves two purposes. The potential difference between successive dynodes accelerates the electrons (1 eV is the energy an electron gains across 1 V). The voltage on a dynode also supplies the charge lost when the avalanche is drawn out of the material.

{{figure:pmt-dynode}}

The second role becomes a concern at the later stages. The number of electrons grows exponentially, and by the final stages the large charge drawn from the dynode produces a noticeable dip in its voltage, which perturbs the acceleration of the electrons at exactly that stage.

Capacitors are therefore added to the final stages to hold the voltage steady. Instead of relying purely on the current through the divider chain, the capacitor can also supply charge to the avalanche, keeping the dynode voltage stable.

> A PMT is, to a good approximation, a current source.

<!-- zh -->
PMT 通过多级分压器加偏压；该管（N4021）共 12 级。施加高的负电压后，分压器在每一级打拿极上给出不同的电位。相邻打拿极之间由一个电阻 *R* 分隔，第一级例外，使用 2*R*。后级还在每个电阻上并联一只电容。

初始光电子进入第一级，在电位差的加速下轰击打拿极，打出更多电子；倍增后的电子进入下一级，再次被加速并轰击下一块打拿极，如此形成雪崩倍增。

每当电子轰击打拿极，由电荷守恒，被击出的电子电荷必须取自打拿极材料本身。打拿极的电荷被瞬时抽走，其电压随之下降（*Q* = *CV*，打拿极结构自身有电容）。在早期级这一效应可以忽略。

可以说每一级打拿极的电压有两个作用。相邻打拿极之间的电位差加速电子（电子跨过 1 V 电位差获得 1 eV 能量）；打拿极上的电压同时还提供雪崩从材料中被抽走的那部分电荷。

{{figure:pmt-dynode}}

第二个作用在后级开始成为问题。电子数目按指数增长，到末几级时，从打拿极抽走的大量电荷会使其电压出现明显下陷，而这恰恰会干扰该级对电子的加速。

因此末几级要加电容来稳住电压。电容不再单纯依赖分压链上的电流，它也能向雪崩提供电荷，使打拿极电压保持稳定。

> 在很好的近似下，PMT 是一个电流源。
