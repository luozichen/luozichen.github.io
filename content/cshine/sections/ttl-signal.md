---
id: ttl-signal
card_id: ttl-signal-card
kind: sect
title_en: TTL Signal
title_zh: TTL 信号
hub_desc_en: "Positive voltage-mode logic: 0 V (low) to +4/+5 V (high)."
hub_desc_zh: "正向电压型逻辑：0 V（低）至 +4/+5 V（高）。"
overview_diagram: signal-ttl
---

<!-- en -->
TTL (Transistor-Transistor Logic) is a standard ==voltage-mode==, ==positive-polarity== digital logic signal. In the quiescent (false / LOW) state, the output sits below `+0.4 V` (accepted as LOW up to `+0.8 V`); an active (true / HIGH) pulse drives the line up to roughly `+4 V` to `+5 V` (accepted as HIGH above `+2.0 V`).

### TTL vs. NIM

Both carry boolean logic, but they work very differently:

- **Voltage-mode vs. current-mode**: TTL defines logic directly by **voltage** into a high-impedance input, whereas fast NIM is ==current-mode== (`−16 mA` into a required $50\,\Omega$ load, giving `−0.8 V`).
- **Polarity and swing**: TTL pulses go **positive** (`0 V` to `+4/+5 V`, large swing), while fast NIM goes **negative** (`0 V` to `−0.8 V`, small swing).
- **Speed**: Because TTL has a larger voltage swing and saturating transistor stages, its edges (~5–15 ns) are noticeably slower than fast NIM (~1–2 ns).

### When to use which

- Use **NIM** for fast timing, triggers, and coincidence logic (e.g. CF8000, N405, TDC start/stop) where nanosecond edges and $50\,\Omega$ coaxial cables matter.
- Use **TTL** for slower control, status, and general-purpose digital lines such as DAQ busy/veto, scalers, microcontrollers/FPGAs, or lab instruments (for example, the auxiliary TTL output on the GG8020).

Do not feed a TTL output directly into a $50\,\Omega$ fast-NIM input: a positive pulse will not trigger a negative NIM threshold, and driving `+5 V` into $50\,\Omega$ draws 100 mA.

<!-- zh -->
TTL（Transistor-Transistor Logic，晶体管-晶体管逻辑）是一种常见的==电压型==、==正极性==数字逻辑信号。静态（false / 低电平）时输出低于 `+0.4 V`（接收端通常将 `+0.8 V` 以下判为低电平）；有效脉冲（true / 高电平）时电压跳升至约 `+4 V` 到 `+5 V`（`+2.0 V` 以上判为高电平）。

### TTL 与 NIM 的区别

两者都表示布尔逻辑，但工作方式截然不同：

- **电压型 vs. 电流型**：TTL 直接靠**电压**传递逻辑，接收端通常为高阻输入；而快 NIM 是==电流型==信号（在必须端接的 $50\,\Omega$ 负载上驱动 `−16 mA`，换算成 `−0.8 V`）。
- **极性与摆幅**：TTL 是**正向**大摆幅脉冲（`0 V` 到 `+4/+5 V`），而快 NIM 是**负向**小摆幅脉冲（`0 V` 到 `−0.8 V`）。
- **速度**：由于摆幅更大且晶体管工作在饱和区，TTL 的边沿速度（约 5–15 ns）明显慢于快 NIM（约 1–2 ns）。

### 各自适用场景

- **NIM**：用于高速定时、触发与符合逻辑（如 CF8000、N405、TDC 起止信号），需要纳秒级边沿和严格的 $50\,\Omega$ 同轴传输。
- **TTL**：用于速度要求不高的控制、状态与通用数字接口，如 DAQ 忙/反符合（busy/veto）信号、定标器、单片机/FPGA 以及普通实验室仪器（例如 GG8020 附带的 TTL 输出口）。

不要把 TTL 输出直接插进 $50\,\Omega$ 的快 NIM 输入端：正向脉冲无法触发负向 NIM 阈值，而且 `+5 V` 直接灌入 $50\,\Omega$ 会产生高达 100 mA 的电流。
