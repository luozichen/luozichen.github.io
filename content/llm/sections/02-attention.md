---
id: attention
title_en: Attention
title_zh: 注意力机制
toc_desc_en: Mixing tokens via Q, K, V
toc_desc_zh: 通过 Q/K/V 交换上下文信息
overview_diagram: attention
---

<!-- en -->
After embedding and positional encoding, every word in our sentence has its own vector. Still, each token is living in its own bubble: the vector for `"apple"` starts out identical in `"An apple fell from a tree"` and `"Apple released a new laptop"`. ==Self-attention is the step where tokens look around the sentence and pull in context from each other.==

### Queries, Keys, and Values

To let tokens talk to each other, attention projects every token vector into three different roles (`Q`, `K`, and `V`) using three learned linear layers:

- **Query (`Q`):** *"what am I looking for right now?"* For example, `"it"` in `"The apple was sweet because it ..."` is looking for an earlier noun it refers to.
- **Key (`K`):** *"what kind of label do I advertise to others?"* `"apple"` advertises that it is a singular fruit noun.
- **Value (`V`):** *"if you decide to pay attention to me, what information should I hand over?"*

Think of it as a soft, flexible search across the sentence. Every token compares its **Query** against every token's **Key** (by taking their dot product, scaled down slightly by $\sqrt{d_k}$ so the numbers stay well-behaved when vectors are long). Those match scores are turned into percentages that add up to 100% (`softmax`), and the token computes a weighted blend of the **Values**:

$$\text{Attention}(Q, K, V) = \text{softmax}\!\left(\frac{Q K^\top}{\sqrt{d_k}} + M\right) V$$

If `"it"` matches `"apple"` strongly (say 70% weight) and `"sweet"` a little (20%), its new vector blends mostly `"apple"`'s value with a bit of `"sweet"`.

### Don't peek at the future (Causal Masking)

When a language model predicts the next word, a token is only allowed to look at itself and earlier words, never words that come later. So before `softmax`, we apply a ==causal mask== ($M$) that forces all future weights (the upper-right triangle of the grid) to exact zero.

This is what makes Transformers fast to train: every word in the sentence can be predicted in parallel in a single pass, while strictly preventing any token from peeking ahead.

### Multi-Head Attention

A single attention map can only focus on one kind of relationship at a time. ==Multi-Head Attention== splits each token's vector into several smaller parallel **heads** (say 8 or 32 of them), runs attention independently in each head, and stitches their outputs back together.

In practice, different heads naturally specialize: one might look right at the previous word, another tracks who did what to whom, and another resolves pronouns like `"it"` → `"apple"`.

### Residual connection (yes, like ResNet)

Just like a **ResNet**, a vanilla Transformer wraps attention in a ==residual connection== (skip connection): instead of throwing away a token's original vector, it **adds** the attention output back onto it (`x + Attention(x)`).

That means attention does not have to rewrite `"apple"` from scratch. It simply nudges the vector along the right context direction, while the original word identity flows straight down the highway (often called the **residual stream**).

### One quick note on generation: the KV cache

When generating text one token at a time, earlier words never change because of the causal mask. Rather than recomputing their `K` and `V` vectors at every step, inference engines store them in a ==KV cache== and only project the newest token's `Q`. Keeping that cache small is the main reason later tricks like **GQA** and **MLA** were invented.

<!-- zh -->
经过词嵌入和位置编码之后，句子里的每个词都有了自己的向量。但此时每个 Token 依然各自待在自己的小气泡里：`"An apple fell from a tree"` 和 `"Apple released a new laptop"` 里的 `"apple"` 一开始拿到的向量完全一样。==自注意力（Self-Attention）就是让不同位置的 Token 互相张望、根据上下文更新各自含义的步骤。==

### Query、Key 与 Value

为了让 Token 之间能互相交流，注意力层会用三组可学习的线性变换，把每个 Token 的向量分别投影成三种角色（`Q`、`K`、`V`）：

- **Query（`Q`，查询）：** “我现在在找什么信息？”比如 `"The apple was sweet because it ..."` 里的 `"it"`，就在找前面它指代的那个名词。
- **Key（`K`，键）：** “我对外展示什么标签？”`"apple"` 会亮出自己是个单数水果名词的标签。
- **Value（`V`，值）：** “如果别人决定关注我，我要传给它什么实际内容？”

可以把它看成在句子里做一次“软检索”。每个 Token 用自己的 **Query** 去和所有 Token 的 **Key** 做点积比对（再除以 $\sqrt{d_k}$ 防止向量太长时分数炸掉），把得分经 `softmax` 转成加起来等于 100% 的权重，最后按权重把对应的 **Value** 混合起来：

$$\text{Attention}(Q, K, V) = \text{softmax}\!\left(\frac{Q K^\top}{\sqrt{d_k}} + M\right) V$$

如果 `"it"` 和 `"apple"` 匹配度最高（比如占 70% 权重），和 `"sweet"` 占 20%，那算出来的新向量就会主要融进 `"apple"` 的信息，再带上一点 `"sweet"` 的语义。

### 不能偷看未来（因果掩码）

预测下一个词时，每个位置只能看自己和前面的词，绝不能偷看后面的词。因此在 `softmax` 之前，我们会套上一层==因果掩码（Causal Mask，$M$）==，把所有未来位置（权重矩阵的右上三角）强制压成精确的 0。

这一设计让 Transformer 训练时非常高效：整句话里所有位置的下一个词可以一次并行算完，同时严格保证谁也偷看不到未来。

### 多头注意力（Multi-Head Attention）

单个注意力头一次只能聚焦一种关联。==多头注意力==把每个 Token 的向量切成好几个更小的并行**头（head）**（比如 8 个或 32 个），让每个头独立算一遍注意力，最后再拼回一起。

训练中不同头会自然分工：有的紧盯前一个词，有的负责主谓宾语法结构，有的专门做 `"it"` → `"apple"` 这类指代消解。

### 残差连接（没错，就是 ResNet 的思路）

和 **ResNet** 一样，原始 Transformer 也给注意力层套了一层==残差连接（skip connection）==：它不会把原来的 Token 向量直接扔掉，而是把注意力的输出**加**回到原向量上（`x + Attention(x)`）。

这样一来，注意力层不需要从零重写 `"apple"`，只需要在原向量上叠加一个“上下文修正量”，而词本身的身份信息则顺着主干道（常称为**残差流 / residual stream**）一路畅通往下传。

### 顺带一提推理时的 KV Cache

逐词生成文本时，由于因果掩码的存在，历史词的 `K` 和 `V` 永远不会随新词到来而改变。与其每生成一个词都把前面全重算一遍，推理引擎会把历史 `K` 和 `V` 存进 ==KV Cache==，每步只算最新那个词的 `Q`。如何把这份缓存压小，正是后面 **GQA** 和 **MLA** 诞生的直接原因。
