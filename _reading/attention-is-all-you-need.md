---
title: "Attention Is All You Need"
paper_url: "https://arxiv.org/abs/1706.03762"
thumbnail: "/assets/attention-is-all-you-need/first-page.png"
description: ""
date: "2026-11-05"
shelf_order: 4
published: true
math: true
---

The Transformer replaces recurrence and convolution with attention. It uses self-attention to let each word draw context directly from other words while processing multiple positions in parallel during training.

**Prior Work**

RNN, LSTM, and GRU cells were considered state of the art for sequence modeling and transduction when the paper was published.

RNNs generate each hidden state $$h_t$$ as a function of the previous hidden state $$h_{t-1}$$ and the input at position $$t$$. Even though there has been work to improve computational efficiency through factorization and conditional computation, the computation is still sequential.

Previous models such as the Extended Neural GPU, ByteNet, and ConvS2S reduce sequential computation by using convolutions, but the number of operations needed to relate two positions grows with the distance between them. To the authors' knowledge, the Transformer is the first transduction model to rely entirely on self-attention to compute representations of its input and output, without sequence-aligned RNNs or convolution.

**Model Architecture**

Most competitive neural sequence transduction models at the time had an encoder-decoder structure. The encoder maps an input sequence of symbol representations $$(x_{1},\dots ,x_{n})$$ to a sequence of continuous representations $$z = (z_{1},\dots,z_{n})$$. Given $$z$$, the decoder generates an output sequence $$(y_{1},\dots, y_{m})$$ one symbol at a time.

<figure class="article-figure" id="transformer-architecture">
    <a class="figure-image" href="/assets/attention-is-all-you-need/figure-1-transformer.png">
      <img loading="lazy" decoding="async" src="/assets/attention-is-all-you-need/figure-1-transformer.png" alt="Transformer encoder on the left and decoder on the right. The encoder output feeds the decoder’s cross-attention sublayer." width="392" height="542" />
    </a>
  <figcaption><strong>Figure 1.</strong> The Transformer architecture. <a href="https://arxiv.org/html/1706.03762v7#S3.F1">Vaswani et al. (2017)</a></figcaption>
</figure>

Both the encoder and decoder add positional encodings to the token embeddings before passing them through their respective stacks of 6 layers. Each encoder layer applies multi-head self-attention across the input sequence, followed by a position-wise feed-forward network. Each decoder layer first applies masked multi-head self-attention to the target sequence and then uses multi-head cross-attention to draw information from the encoder's output, followed by its own position-wise feed-forward network. Each sublayer has a residual connection followed by layer norm.

**Scaled Dot-Product Attention** is defined as:

$$
\operatorname{Attention}(Q, K, V)
= \operatorname{softmax}\left(\frac{QK^{\top}}{\sqrt{d_k}}\right)V.
$$
{: .math-display}

The two most commonly used attention functions at the time were additive attention and dot-product attention. While both have similar theoretical complexity, dot-product attention is much faster and more space-efficient in practice as it can be implemented using matmul. For larger values of $$d_k$$, additive attention outperformed unscaled dot-product attention. The authors suspect that the dot products grow large enough to push the softmax function into regions where its gradients are very small. To counteract this, they scale the dot products by $$\frac{1}{\sqrt{d_k}}$$.

**Multi-Head Attention**

An alternative to performing a single attention function is to linearly project the queries, keys, and values $$h$$ times with different, learned linear projections to $$d_{k}, d_{k}, \text{ and } d_{v}$$ dimensions, respectively. We can then perform attention in parallel on each projected set of queries, keys, and values. The outputs are concatenated and projected again.

Multi-head attention (MHA) allows the model to jointly attend to information from different representation subspaces at different positions.

$$
\operatorname{MultiHead}(Q, K, V) = \operatorname{Concat}(\text{head}_{1},\dots,\text{head}_{h})W^O
$$
{: .math-display}

The Transformer uses MHA in 3 ways:

1. In encoder-decoder attention, the queries come from the preceding masked self-attention sublayer and the memory keys and values come from the output of the encoder. This allows every position in the decoder to attend over all positions in the input sequence.
2. The encoder contains self-attention layers. Each position in the encoder can attend to all positions in the previous layer of the encoder.
3. The decoder's self-attention uses a causal mask so that each position can only attend to itself and earlier positions. This preserves the autoregressive property, since the model shouldn't see future tokens when predicting the next one. The mask sets the entries strictly above the diagonal of the score matrix to $$-\infty$$ before the softmax, so those positions get zero attention weight.

The two embedding layers and the pre-softmax linear layer share one weight matrix $$E$$, mapping tokens to vectors on the way in and decoder outputs to next-token scores on the way out.

**Why Self-Attention**

Full self-attention connects all positions directly, so the number of sequential operations per layer and the maximum path length are both $$O(1)$$, compared to $$O(n)$$ for RNNs. In the paper's comparison, the attention computation costs $$O(n^2 d)$$ per layer, which is cheaper than an RNN's $$O(n d^2)$$ when the sequence length $$n$$ is less than the representation dimension $$d$$, but grows expensive for long sequences.

**Results**

The big Transformer achieved a new SOTA of 28.4 BLEU on WMT 2014 English–German and a new single-model SOTA of 41.8 BLEU on English–French (Table 2), at a fraction of the training cost of previous leading models.
