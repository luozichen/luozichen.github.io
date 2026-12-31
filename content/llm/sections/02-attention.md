---
id: attention
title_en: Attention
title_zh: 注意力机制
toc_desc_en: Mixing tokens via Q, K, V
toc_desc_zh: 通过 Q/K/V 交换上下文信息
overview_diagram: attention
---

<!-- en -->
Embeddings and feed-forward layers treat every token in isolation. ==Self-attention is the only mechanism in a vanilla Transformer where tokens actually talk to each other.==

### Queries, Keys, and Values

Given a sequence of token vectors $X \in \mathbb{R}^{T \times d}$, attention projects each token into three roles via learned matrices $W_Q, W_K, W_V$:

- **Query ($Q = X W_Q$):** *"what information am I looking for right now?"*
- **Key ($K = X W_K$):** *"what kind of information do I advertise to others?"*
- **Value ($V = X W_V$):** *"if someone attends to me, what payload should I send them?"*

Think of it as a differentiable dictionary lookup. Token $i$ compares its query $q_i$ against every key $k_j$ via dot product, turns those scores into normalized weights via softmax, and takes a weighted sum of the values $v_j$:

$$\text{Attention}(Q, K, V) = \text{softmax}\!\left(\frac{Q K^\top}{\sqrt{d_k}} + M\right) V$$

### Why divide by $\sqrt{d_k}$?

If the entries of $q_i$ and $k_j$ have zero mean and unit variance, then their dot product $q_i \cdot k_j = \sum_{m=1}^{d_k} q_{im} k_{jm}$ has variance $d_k$ (standard deviation $\sqrt{d_k}$). Without dividing by $\sqrt{d_k}$, large $d_k$ produces huge raw scores, pushing `softmax` into near-one-hot saturation where gradients almost vanish. Scaling by $1/\sqrt{d_k}$ keeps the pre-softmax variance at $\sim 1$ regardless of head dimension.

### Causal masking ($M$)

For autoregressive language modeling, token $t$ must predict token $t+1$ without peeking at future tokens. The ==causal mask== $M \in \mathbb{R}^{T \times T}$ sets the upper triangle ($j > i$) to $-\infty$ (and $0$ elsewhere) before `softmax`, forcing future attention weights to exact zero.

The beauty of this mask is that during training, ==all $T$ next-token predictions are computed in a single parallel matrix multiply==, while strictly respecting causality at every position.

### Multi-Head Attention (MHA)

A single attention map only computes one weighted average per token. ==Multi-Head Attention== splits the model width $d$ into $h$ parallel heads of size $d_k = d / h$, runs scaled dot-product attention independently in each subspace, concatenates the results, and mixes them back with an output projection $W_O \in \mathbb{R}^{d \times d}$:

$$\text{MHA}(X) = \text{Concat}(\text{head}_1, \dots, \text{head}_h)\, W_O$$

Different heads naturally specialize: some look at the previous token, some track long-range subject-verb agreement or coreference, and others implement "induction" patterns (copying what followed an earlier occurrence of the current token).

### Compute and the KV cache

Computing $Q K^\top$ costs $O(T^2 d)$ FLOPs and $O(T^2)$ attention-score memory (though fused kernels like FlashAttention avoid materializing the full $T \times T$ matrix in HBM).

At inference time, we generate one token at a time. Since causal masking means past tokens' $K$ and $V$ never change when a new token is appended, we store them in a ==KV cache==. Each new step only projects one query $q_t$ and attends against the cached $K_{\le t}, V_{\le t}$ ($O(T d)$ per token), which makes decoding memory-bandwidth bound rather than compute bound. That bottleneck is the exact reason **GQA** and **MLA** exist in later chapters.

#### Quick numbers

- Projections per layer: $W_Q, W_K, W_V, W_O \in \mathbb{R}^{d \times d}$ → ==$4 d^2$ parameters==
- Typical head dimension $d_k$: 64 or 128
- Training prefill complexity: $O(T^2 d)$; cached decoding per step: $O(T d)$

<!-- zh -->
词嵌入和前馈网络都只对单个 Token 各自独立做变换。==在原始 Transformer 里，自注意力（Self-Attention）是不同位置的 Token 之间唯一能够互相交流信息的通道。==

### Query、Key 与 Value

给定长度为 $T$ 的 Token 序列 $X \in \mathbb{R}^{T \times d}$，注意力层通过三组可学习投影矩阵 $W_Q, W_K, W_V$，把每个 Token 拆成三种角色：

- **Query（$Q = X W_Q$）：**“我现在在找什么信息？”
- **Key（$K = X W_K$）：**“我对外展示什么标签特征？”
- **Value（$V = X W_V$）：**“如果别人注意到我，我要传给它什么内容？”

可以把它看成一次可微分的“软字典查询”。第 $i$ 个 Token 用自己的查询 $q_i$ 和每个位置的键 $k_j$ 做点积打分，经 `softmax` 归一化成权重，再按权重对 $v_j$ 求加权平均：

$$\text{Attention}(Q, K, V) = \text{softmax}\!\left(\frac{Q K^\top}{\sqrt{d_k}} + M\right) V$$

### 为什么要除以 $\sqrt{d_k}$？

如果 $q_i$ 和 $k_j$ 的每个分量均值为 0、方差为 1，那么 $d_k$ 维点积 $q_i \cdot k_j = \sum_{m=1}^{d_k} q_{im} k_{jm}$ 的方差就是 $d_k$（标准差为 $\sqrt{d_k}$）。不除以 $\sqrt{d_k}$ 时，较大的 $d_k$ 会让点积绝对值变得很大，把 `softmax` 推向接近 one-hot 的饱和区，导致梯度几乎消失。乘上 $1/\sqrt{d_k}$ 能把 `softmax` 之前的分数方差稳住到约 1。

### 因果掩码（Causal Mask，$M$）

在自回归语言建模中，位置 $t$ 预测下一个词 $t+1$ 时绝对不能偷看未来。==因果掩码== $M \in \mathbb{R}^{T \times T}$ 在 `softmax` 之前把上三角区域（$j > i$）设为 $-\infty$、其余设为 $0$，从而把所有未来位置的注意力权重精确压成 0。

这一设计妙在：训练时只需==一次并行矩阵乘法就能同时算出全部 $T$ 个位置的预测==，同时严格保证每个位置都不泄露未来信息。

### 多头注意力（MHA）

单个注意力头只能对每个位置算出一组加权平均。==多头注意力==把总宽度 $d$ 切成 $h$ 个维度为 $d_k = d / h$ 的并行子空间，在每个头里独立跑缩放点积注意力，最后把各头输出拼接起来，再经过输出矩阵 $W_O \in \mathbb{R}^{d \times d}$ 融合回残差流：

$$\text{MHA}(X) = \text{Concat}(\text{head}_1, \dots, \text{head}_h)\, W_O$$

不同注意力头在训练中会自然分工：有的紧盯前一个词，有的负责长距离主谓一致或指代消解，还有的会学出“归纳头（induction head）”模式，把历史上某词后面出现过的内容直接搬过来。

### 计算量与 KV Cache

计算 $Q K^\top$ 需要 $O(T^2 d)$ 次浮点运算和 $O(T^2)$ 的注意力分数显存（FlashAttention 等融合算子通过分块计算避免了在 HBM 里落盘整张 $T \times T$ 矩阵）。

推理阶段模型是逐个 Token 生成的。由于因果掩码保证了历史 Token 的 $K$ 和 $V$ 不会随新词到来而改变，可以把它们存进 ==KV Cache==。每生成一个新词，只需要算当前这一个 $q_t$ 并与缓存中的 $K_{\le t}, V_{\le t}$ 做注意力（单步 $O(T d)$）。这也让解码阶段受限于显存带宽而非算力，正是后续 **GQA** 与 **MLA** 要重点优化的瓶颈。

#### 关键量级

- 每层投影权重：$W_Q, W_K, W_V, W_O \in \mathbb{R}^{d \times d}$，共 ==$4 d^2$ 参数==
- 常见单头维度 $d_k$：64 或 128
- 训练并行计算复杂度：$O(T^2 d)$；带 KV Cache 的单步解码：$O(T d)$
