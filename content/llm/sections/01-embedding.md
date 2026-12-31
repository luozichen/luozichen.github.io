---
id: embedding
title_en: Embedding
title_zh: 词嵌入
toc_desc_en: Token IDs to vectors
toc_desc_zh: Token ID 到稠密向量
overview_diagram: embedding
---

<!-- en -->
A Transformer is essentially a huge neural network, and neural networks only know how to do calculations on numbers. So the very first thing a Transformer does is convert our text into numbers it can process. Likewise, at the very end of the Transformer, those numbers have to be converted back into text. That is the job of the ==embedding== (and ==unembedding==) layer.

Take a simple sentence like `"An apple fell from a"`. First, a tokenizer splits the text into pieces (tokens) and replaces each piece with its integer ID in a dictionary: `"An"` → `12`, `"apple"` → `42`, `"fell"` → `291`, `"from"` → `318`, `"a"` → `1`.

You cannot feed those raw IDs straight into a neural network, since token `42` (`"apple"`) is not "bigger" than token `12` (`"An"`). Instead, an ==embedding layer== uses a learned ==lookup table== where every token ID gets its own row of numbers (its **embedding vector**). When the model sees ID `42`, it simply pulls out row `42`:

{{figure:llm-embedding-table}}

There are two key numbers here:

- **Vocabulary size ($V$):** how many distinct tokens the model knows (the number of rows in the table). We used $V = 1024$ in the toy table above; modern OpenAI models use around `200,000`.
- **Embedding dimension ($d$):** the length of each token's vector ($d = 128$ above; real LLMs use $768$ up to $8192$ or more). Every single token in the vocabulary shares this exact same dimension.

So our 5-token sentence `"An apple fell from a"` turns from 5 single IDs into a stack of ==5 vectors, each of length $d$==.

### What do the numbers mean?

Each vector is simply a direction in $d$-dimensional space. ==Tokens with closer meanings end up pointing in closer directions.== Because $d$ has hundreds or thousands of dimensions, a single word can sit near different neighbors along different axes: `"apple"` points near `"pear"` along the fruit direction, near `"Google"` along the tech-company direction, and far away from `"chair"`.

{{figure:llm-embedding-3d}}

### Positional Encoding

Right now, we have a stack of vectors obtained by replacing each word with its row from the lookup table. However, those tokens are still ==position-blind==: `"man bites dog"` and `"dog bites man"` pull out the exact same three vectors, even though they mean opposite things.

We need to inject positional information into the tokens. There are many ways to do this: one intuitive way is to ==attach a positional vector to the end of each token's embedding== (in practice, the vanilla Transformer adds them together element-wise, which keeps the vector length $d$ unchanged):

{{figure:llm-pos-encoding}}

At the very end of the Transformer, an **unembedding** layer reverses this step: it turns the final $d$-dimensional vector back into one score per vocabulary word to pick the next token ID (which is then **detokenized** back into text). Smaller models often reuse the same lookup table for both ends, a trick called **weight tying**.

<!-- zh -->
Transformer 本质上是一个庞大的神经网络，而神经网络只擅长对数字做计算。因此，Transformer 做的第一件事，就是把我们输入的文本变成它可以处理的数字；同样地，在 Transformer 的最末端，这些数字也必须被变回文本。这就是==词嵌入（Embedding）==与==反嵌入（Unembedding）==层的工作。

以一句简单的话 `"An apple fell from a"` 为例。首先，分词器会把文本切成若干片段（Token），再把每个片段换成字典里的整数编号（Token ID）：`"An"` → `12`、`"apple"` → `42`、`"fell"` → `291`、`"from"` → `318`、`"a"` → `1`。

这些原始编号不能直接送进神经网络，因为编号 `42`（`"apple"`）并不比编号 `12`（`"An"`）“更大”。因此，==词嵌入层==维护一张可学习的==查找表==，词表里的每个 Token ID 都对应表里的一整行数字（即它的**嵌入向量**）。模型看到编号 `42` 时，直接把第 `42` 行抽出来就行：

{{figure:llm-embedding-table}}

这里引入了两个核心数字：

- **词表大小（$V$）：** 模型总共认识多少种不同的 Token（也就是查找表的总行数）。上面示意表里是 $V = 1024$，而 OpenAI 的现代模型大约有 `200,000` 个 Token。
- **嵌入维度（$d$）：** 每个 Token 向量的长度（上面是 $d = 128$，真实大模型常见 $768$ 到 $8192$ 甚至更高）。词表里的每一个 Token 都共享完全相同的维度。

于是，我们那句 5 个 Token 的 `"An apple fell from a"`，就从 5 个单独的整数，变成了一叠 ==5 个长度为 $d$ 的向量==。

### 这些数字代表什么？

每个向量本质上都是 $d$ 维空间里的一个方向。==含义越接近的词，向量指向的方向也越接近。== 正因为 $d$ 有成百上千个维度，同一个词在不同方向上可以同时靠近不同的邻居：`"apple"` 在水果方向上紧挨着 `"pear"`，在科技公司方向上又靠近 `"Google"`，而离 `"chair"` 很远。

{{figure:llm-embedding-3d}}

### 位置编码（Positional Encoding）

到这里，我们只是把每个词替换成了查找表里对应的向量。但此时每个 Token 依然对==位置毫无感知==：`"man bites dog"` 和 `"dog bites man"` 查出来的是完全相同的三个向量，可意思截然相反。

我们必须把位置信息注入进去。做法有很多种：最直观的思路是==在每个词嵌入向量的末尾拼上一段位置编码==（实际原始 Transformer 里会直接逐元素相加，保持向量长度 $d$ 不变）：

{{figure:llm-pos-encoding}}

到了 Transformer 的最末端，**反嵌入（unembedding）**层会做相反的事情：把最终的 $d$ 维向量映射回词表里每个词的得分，选出下一个 Token ID，再通过**反分词（detokenization）**变回可读文本（不少小模型会让开头和结尾共用同一张查找表，称为**权重共享 / weight tying**）。
