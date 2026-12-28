# String refinement storage on Blood 0.0.23

[Try a product code](https://dava96.github.io/refine/#skuDemo) or [enter file paths](https://dava96.github.io/refine/#pathsDemo). Choose the strongest rule your data satisfies.
A known extension alone can be shared across a pool. Adding an exact
byte length also lets Refine determine the space needed for each stem.
For structured identifiers, use [bounded ASCII patterns](PATTERNS.md).

| Feature | What Refine derives |
| --- | --- |
| [Fixed byte length](FIXED.md) | Up to eight variable bytes per field. |
| [Prefix and suffix with length](FIXED.md) | No offsets or per-row copies of known bytes. |
| [Hexadecimal and ASCII case](ALPHABETS.md) | Each hex digit uses four bits. Each ASCII letter needs one case bit. |
| [Alternative prefixes and suffixes](AFFIX.md) | The longest match per end and a bit-packed selector per row. |
| [Known byte positions](FIXED.md) | Omit internal constants, reconstruct before checking UTF-8. |
| [Bounded predicates](ALPHABETS.md) | ASCII, trimmed text, literal containment and non-overlapping counts. These validate strings and do not imply a finite layout by themselves. |
| [Optional strings](STRING_NICHES.md) | A presence bit unless the developer explicitly requests a proven niche. |

Blood exposes `self.len` and `str.len(self)` to derives. For affixes, use
`str.starts_with(self,...)` and `str.ends_with(self,...)`. Unsupported rule
shapes require explicit storage or fail derivation.

## Check the cost of reading

[Encoding metadata](METADATA.md) describes the storage grammar. The
original refinement may still reject a decoded spelling. Use the checked
decoder for external codes. When using an explicit format narrower than
your type, use `try_pack()` to handle values it cannot encode.

Omitting repeated text can reduce the record size. Reading
an owned string still requires reconstructing the omitted bytes and
validating the result. Compare [benchmarks](BENCHMARKS.md) for the
operation you use. A lookup table for a [small domain](PRECOMPUTE.md)
is an explicit choice and uses extra space.
