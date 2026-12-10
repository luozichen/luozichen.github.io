---
id: pmt
card_id: pmt-card
kind: sect
num: 02
title_en: The photomultiplier tube
title_zh: 光电倍增管
hub_title_en: PMT
hub_title_zh: 光电倍增管
hub_desc_en: "How the light becomes electrons, and why the divider chain matters."
hub_desc_zh: "光如何变成电子，以及分压链为何重要。"
overview_diagram: pmt
---

<!-- en -->

The PMT is what converts the incoming photons into a measurable electric signal.

A PMT is biased using a voltage divider with multiple stages; ==this tube (N4021) uses 12==. A high negative voltage is applied and the divider sets a different potential on every dynode. Successive dynodes are separated by a resistor *R*, ==except the first stage, which uses 2*R*==. The later stages also have a capacitor in parallel with each resistor.

Photons are converted to photoelectrons at the photocathode, the dark glass-like side of the PMT. Due to the relatively large area, the photoelectrons here have the highest variations in angles. To reduce this variation in flight time (and ultimately reduce transit-time spread, *more below*), doubling the potential difference in this stage results in a stronger electric field. The accelerated electrons collide with the first dynode where they knock out further electrons. The multiplied electrons proceed to the next stage, are accelerated again and strike the next dynode, and so on, creating an avalanche.

Each time an electron strikes a dynode, charge conservation requires that the emitted electrons be drawn from the dynode material itself. The dynode is transiently depleted, which lowers its voltage (*Q* = *CV*, and the dynode structure has its own capacitance). At the early stages this is negligible.

In a sense, each dynode voltage serves two purposes. The potential difference between successive dynodes accelerates the electrons (1 eV is the energy an electron gains across 1 V). The voltage on a dynode also supplies the charge lost when the avalanche is drawn out of the material.

{{figure:pmt-dynode}}

The second role becomes a concern at the later stages. The number of electrons grows exponentially, and by the final stages the large charge drawn from the dynode produces a noticeable dip in its voltage, which perturbs the acceleration of the electrons at exactly that stage.

Capacitors are therefore added to the final stages to hold the voltage steady. Instead of relying purely on the current through the divider chain, the capacitor can also supply charge to the avalanche, keeping the dynode voltage stable.

> A PMT is, to a good approximation, a current source.

A single photoelectron causes millions of electrons to be produced. At each dynode, the secondary electrons are ejected at slightly different angles and speeds, so they arrive at the anode in a distribution rather than hitting it all at once. This is what defines the PMT pulse shape.

{{figure:pmt-pulse-shape}}

The initial photoelectron's path also matters. Photons can strike the photocathode at the exact same time, yet because the initial photoelectrons leave from different positions and angles, they cause event-to-event variations in the timing of the final output pulse. This is known as the transit-time spread (TTS), and it contributes to the total jitter of the experiment.

So does this mean that jitter > TTS? Commonly in experiments, it's actually the reverse. TTS is the timing spread of a PMT from just one initial photoelectron. Usually when a particle hits the scintillator, it produces a whole shower of photons, which averages out those path differences and reduces the PMT's jitter to roughly $\text{TTS}/\sqrt{N}$.

{{figure:pmt-tts}}

<!-- zh -->

PMT 的作用是将入射光子转换为可测量的电信号。

PMT 通过多级分压器加偏压；==该管（N4021）共 12 级==。施加高的负电压后，分压器在每一级打拿极上给出不同的电位。相邻打拿极之间由一个电阻 *R* 分隔，==第一级例外，使用 2*R*==。后级还在每个电阻上并联一只电容。

光子在光阴极（PMT 偏暗、类似玻璃的那一端）处转换为光电子。由于光阴极面积相对较大，这里逸出的光电子发射角度差异也最大。为了缩小飞行时间的差异（并最终减小渡越时间涨落，*见下文*），第一级将电位差加倍以产生更强的电场。被加速的电子轰击第一块打拿极并打出更多电子；倍增后的电子进入下一级，再次被加速并轰击下一块打拿极，如此级联形成雪崩倍增。

每当电子轰击打拿极，由电荷守恒，被击出的电子电荷必须取自打拿极材料本身。打拿极的电荷被瞬时抽走，其电压随之下降（*Q* = *CV*，打拿极结构自身有电容）。在早期级这一效应可以忽略。

可以说每一级打拿极的电压有两个作用。相邻打拿极之间的电位差加速电子（电子跨过 1 V 电位差获得 1 eV 能量）；打拿极上的电压同时还提供雪崩从材料中被抽走的那部分电荷。

{{figure:pmt-dynode}}

第二个作用在后级开始成为问题。电子数目按指数增长，到末几级时，从打拿极抽走的大量电荷会使其电压出现明显下陷，而这恰恰会干扰该级对电子的加速。

因此末几级要加电容来稳住电压。电容不再单纯依赖分压链上的电流，它也能向雪崩提供电荷，使打拿极电压保持稳定。

> 在很好的近似下，PMT 是一个电流源。

单个光电子就能倍增出数以百万计的电子。在每一级打拿极上，二次电子的逸出角度和速度都略有差异，因此它们不是同时撞上阳极，而是按一定时间分布陆续到达。这正是决定 PMT 输出脉冲形状的原因。

{{figure:pmt-pulse-shape}}

初始光电子的飞行路径同样重要。光子可以在完全相同的时刻击中光阴极，但由于初始光电子从不同位置、以不同角度逸出，最终输出脉冲的到达时刻在事例之间仍会有起伏。这就是渡越时间涨落（TTS），它也是实验总时间抖动的来源之一。

那这是否意味着时间抖动一定大于 TTS？在实际实验中往往恰恰相反。TTS 描述的是仅由单个初始光电子引起的 PMT 定时涨落；而当粒子击中闪烁体时，通常会同时产生一大簇光子，这些不同路径相互平均，从而把 PMT 的时间抖动压低到大约 $\text{TTS}/\sqrt{N}$。

{{figure:pmt-tts}}
