---
layout: post
title: "Extending Kernel Fusion of Dynamic Shapes in PyTorch"
date: 2026-12-24 20:51:47 -0500
description: "Changing TorchInductor so that dynamic shapes stop costing extra GPU kernels, from symbolic size checks to runtime guards and Metal rewrites."
tags: [ml-systems, compilers, pytorch]
published: true
math: true
---

This past fall, I took Advanced Compilers (CSE 583) at UMich. For our research project, my group looked at why `torch.compile` often generates more GPU kernels for programs with dynamic shapes than for the same programs with static shapes. We addressed this issue by changing TorchInductor, PyTorch's default compiler backend, in an effort to recover missed fusion opportunities. You can find the details of our approach and implementation in [our paper](https://arxiv.org/abs/2612.35687) and [PyTorch fork](https://github.com/Joshveer/pytorch/tree/cse583/shape-relation-fusion), respectively.

## Why dynamic shapes block fusion

Suppose one kernel computes a row sum and a second kernel applies an activation function. The first one writes the sum to device memory and the second one reads it back. A fused kernel applies the activation while the sum is still in a register, which saves an invocation and a round trip to memory.

To fuse two operations, Inductor has to show that they can share a common loop, so their loops need to cover the same number of elements. With static shapes, that means comparing two integers. With dynamic shapes, the sizes are symbols and the compiler has to compare two expressions. However, this example of splitting a softmax into attention heads shows one instance of how this can go wrong:

```python
y = x.softmax(-1) # x has shape (B, T, C)
z = y.view(B, T, H, C // H) * 2
```

For each row, the softmax loops over C elements and the multiplication loops over H⌊C/H⌋. These are the same whenever H divides C:

$$
C \bmod H = 0 \quad\Rightarrow\quad H\left\lfloor \frac{C}{H} \right\rfloor = C
$$
{: .math-display}

`tensor.view()` is only valid if H divides C. ShapeEnv tracks symbolic sizes and records that fact during tracing. Yet the scheduler only checked whether the two expressions were structurally identical. Since they weren't, it generated two kernels instead of one.

To find other similar cases, we compiled each workload with static and dynamic shapes to compare their generated kernels. Whenever the dynamic version had more kernels, we traced the extra ones back to the check that rejected the fusion. Our patches fell into four categories:

| Category | What blocks fusion                              | Patch                   |
| -------- | ----------------------------------------------- | ----------------------- |
| A        | Equal sizes are written differently             | Use known shape facts   |
| B        | Sizes are equal only for some inputs            | Guard likely equalities |
| C        | A redundant operation is in the way             | Remove operations       |
| D        | Cached facts or generated indices are incorrect | Fix the infrastructure  |

## A: Using known shape facts

We began with the size simplifier, teaching it to use recorded divisibility so that 16T⌊C/8⌋ simplified to 2TC when 8 divides C. This was later [extended to symbolic head counts](https://github.com/Joshveer/pytorch/commit/8cab40f2).

But the same problem kept appearing in other places: matching reads across reshapes, splitting loops, matching graph patterns, and reordering loops. So instead of patching every `==` separately, we [routed the fusion checks through one helper](https://github.com/Joshveer/pytorch/commit/2e346870), simplified below:

```python
def statically_known_equals(self, left, right):
    if left == right: # the previous behavior
        return True
    left = self.simplify(left)
    right = self.simplify(right)
    if self.statically_known_true(Eq(left, right)):
        return True
    # try s as k*(s//k) wherever k divides s
    diff = left - right
    forms = self._divisible_symbol_forms(diff)
    return bool(forms) and expand(diff.xreplace(forms)) == 0
```

This introduced extra reasoning where the fusion would have been rejected. Since these facts hold for every input the graph accepts, Category A didn't need additional guards (runtime checks that decide whether a compiled graph can be reused).

## B: Guarding likely equalities

Sometimes the sizes really differ:

```python
# x: [s0, s1], y: [s0, s2]
out = x.amax(-1, keepdim=True) * y
```

Broadcasting makes this valid for any two widths, but the reduction and multiplication can only share a loop when s1 = s2. We guess that they match, add a guard, and run the fused graph. The first mismatch triggers a recompile and PyTorch keeps both versions.

Our [first version](https://github.com/Joshveer/pytorch/commit/6345ea65) only recognized a reduction followed by elementwise operations. We later replaced it with a [scheduler step](https://github.com/Joshveer/pytorch/commit/1d207dc2) that handles any pair of operations blocked only by unproven equalities. It temporarily assumes the sizes match and runs the full check.

We used the same idea for matrix multiplications. Inductor has an optional pass that batches independent linear layers into one `bmm`, but it rejected symbolic dimensions. [Our extension](https://github.com/Joshveer/pytorch/commit/01d544c8) groups shapes that are provably equal. When it can't prove equality, it adds one guard covering all of the shapes and a memory limit.

## C: Removing operations

For Category C, I implemented 26 rewrites for Apple's Metal backend. Each uses a shape fact to prove that an operation blocking fusion can be removed or simplified. They follow five patterns:

| Pattern            | Kernel launches | Speedup on M5 |
| ------------------ | --------------- | ------------- |
| Repeated values    | 2 → 1           | 1.69–2.63×    |
| Complete ranges    | 2 → 1           | 2.07–2.73×    |
| Round trips        | 3 → 1           | 1.14–9.17×    |
| Selecting first    | 2 → 1           | 1.04–1.78×    |
| Simpler arithmetic | 2 → 1           | 0.95–1.02×    |

Some operations seem trivial until you check the edge cases. Unfolding an image into non-overlapping tiles and folding it back should do nothing:

```python
tiles = F.unfold(a, kernel_size=2, stride=2)
out = F.fold(tiles, (H, W), kernel_size=2, stride=2)

# the rewrite
out = torch.where(a == 0, a - a.detach(), a)
```

However, simply returning `a` would be wrong. Fold adds each value to +0, so an input of −0 comes out as +0. Subtracting the detached copy at zero gives the correct sign while keeping the gradient at 1. The [full rewrite](https://github.com/Joshveer/pytorch/commit/83eeae34) also checks that the tiles cover the image exactly.

## D: Fixing the infrastructure

The last category contains what the other three needed to work correctly. The compiler could reuse a simplification from before it learned a new shape fact, so now the caches are cleared whenever the facts change.

Removing operations can also change more than the values. For example, if a concatenation is followed by a split, skipping both gives the same numbers but can change which tensors share memory. To address this, we [added checks](https://github.com/Joshveer/pytorch/commit/7d193ca6) that keep the original operations in those cases.

## Results

We ran 23 workloads with the original and modified compilers on an Apple M2, an NVIDIA A40, and an NVIDIA RTX PRO 6000 Blackwell. These are the main dynamic-shape speedups in FP32 after warmup, where medium is 2 × 512 × 512 and large is 2 × 2048 × 2048:

| Workload                       | M2     | A40   | Blackwell |
| ------------------------------ | ------ | ----- | --------- |
| Softmax + head split, medium   | 6.33×  | 1.23× | 1.30×     |
| LayerNorm + head split, medium | 5.92×  | 1.24× | 1.26×     |
| RMSNorm + head split, medium   | 5.57×  | 1.17× | 1.21×     |
| Softmax + head split, large    | 10.55× | 1.04× | 2.23×     |
| LayerNorm + head split, large  | 10.60× | 1.07× | 2.09×     |
| RMSNorm + head split, large    | 7.57×  | 0.98× | 2.32×     |
| Row maximum, guarded           | 2.97×  | 1.16× | 1.20×     |

Comparing against static shapes shows how much of the penalty we recovered:

<style>#blackwell .series-1 { background: var(--ink); } #blackwell .series-2 { background: repeating-linear-gradient(135deg, var(--stripe) 0 1px, transparent 1px 4px), var(--neutral); } #blackwell .series-3 { background: var(--primary); }</style>

{% include figure.html id="blackwell" benchmark="dynamic-shape-fusion" caption="Median time per call in µs for the large head-split workloads on Blackwell, FP32." %}

For softmax, making the shapes dynamic raised the time from 14.9 to 52.2 µs. Our changes brought it down to 23.4 µs, recovering 77% of the extra time.

Which dimension is dynamic also matters. On the M2, we fixed the input at 2 × 512 × 512 and changed only which sizes were symbolic. With a dynamic sequence length, both compilers already generated one kernel. With a dynamic hidden width, ours went from two kernels to one and ran 5.82–7.56× faster.

## Conclusion

In most of the cases we observed, the compiler already had the information it needed to fuse and wasn't using it consistently. Fixing that gave large speedups when the hidden width was dynamic and very little when it wasn't.

Overall, I am very happy with our approach and the results. I was able to learn a lot about compiler optimizations and PyTorch/TorchInductor in the process.
