# Inferred string alphabets

Use the native refined string as the field type. Refine recognises two
complete rule shapes in the text Blood exposes at derive time.

```blood
type Colour = str where str.len(self) == 6 && std.enc.is_lower_hex(self)
type Verb = str where str.eq_ignore_ascii_case(self,"GET")

@derive(refine.BitPacked)
struct Entry { colour: Colour, method: Verb }
```

The first field uses 24 bits and the second uses three. The same inference
works with PackedWord and exact byte storage. Explicit storage attributes
still take priority. In Blood 0.0.23 use `self.len` or `str.len(self)`.
The method spelling `self.len()` does not expose the same rule to the derive.

## Lowercase hexadecimal

Require an exact length of 1 to 16 bytes and `std.enc.is_lower_hex(self)`
joined by `&&` in either order. The hex predicate alone allows the empty
string and has no length bound. Each digit requires four bits. The decoder restores the leading zeros in `00a1ff`.

For 1 to 15 digits the representation matches `[0-9a-f]{n}` with the first
digit in the high bits. At 16 digits the cardinality of one repeated
class would exceed u64. Refine splits the class into `[0-9a-f]{8}[0-9a-f]{8}`.
The first group occupies the low bits.
Here `0000000100000000` encodes as one. Consult field metadata before
using ordered comparisons. A 16-digit domain reports cardinality .None
to represent exactly 2^64 distinct spellings.

## ASCII case alternatives

Use `str.eq_ignore_ascii_case(self, "literal")` with a nonempty printable
ASCII literal of at most 128 bytes and at most 64 ASCII letters. Escape
sequences and interpolation are unsupported. Punctuation, digits and spaces
remain unchanged. Each letter uses one bit. Lowercase sets that bit. The first
letter occupies the lowest field bit, independent of the case of the
declared literal. `GET` encodes as zero and `gEt` as five.
Each spelling has a distinct code. Code order differs from
lexicographic ordering. This applies only to ASCII case equivalence.

Niche assignment requires an [explicit field annotation](STRING_NICHES.md).

## Bounded predicates for where rules

```blood
type Address = str where refine.is_ascii(self) && refine.is_trimmed(self) &&
    refine.count_occurrences(self,"@") == 1
```

This example checks three conditions and is insufficient to establish a
complete email syntax. Predicates are allocation-free validation helpers.
An unrestricted string length still requires a suitable storage policy.

| Predicate | Semantics |
| --- | --- |
| `refine.is_ascii(s)` | Every byte is below 128. Empty strings and embedded zeros pass. |
| `refine.is_trimmed(s)` | No leading or trailing ASCII whitespace. Empty strings pass. |
| `refine.contains(s, needle)` | Case-sensitive literal match. An empty needle always matches. |
| `refine.count_occurrences(s, needle)` | Count non-overlapping literal matches from left to right. An empty needle counts as zero. |

Searching a string of length n with a needle of length m may compare up to
n × m bytes. The loops have bounds that Blood 0.0.23 accepts in refinements.

## Specialized packing and reading

BitPacked and PackedWord now select checked hexadecimal and ASCII case
encoders and readers during derivation. This is automatic for the complete
inferred rules above. An explicit storage annotation takes priority. The
16-digit split, punctuation, optional tags, excluded spellings and field
offsets keep their original meaning. These paths work without a dictionary.

Mixed identifiers can keep their existing declarations.

~~~blood
const FORMAT: Option<refine.Pattern> = refine.pattern("WH-[A-Z]{2}-[0-9]{4}-[a-z]")
type Bin = str where refine.matches(self,FORMAT)

@derive(refine.BitPacked)
struct Location {
    @refine.BitPacked(pattern: "WH-[A-Z]{2}-[0-9]{4}-[a-z]")
    bin: Bin,
}

test "preserve a mixed identifier and its leading zeros" {
    let value = Location { bin: Bin("WH-QZ-0042-b") }
    assert Location.packed_bits() == 29
    assert value.pack().unpack() is .Some(row) && row.bin == "WH-QZ-0042-b"
}
~~~

For short fixed patterns the derive computes positions, widths, radices
and membership masks once. It can subtract the first byte of a contiguous
range or count matching lower alphabet entries using two constant masks.
For fixed outputs within the expansion limit, generated reconstruction writes each
group directly at its known position in a local array. Longer fixed outputs
reuse the validated pattern with one extra byte of width metadata per
nonliteral group. It rejects unused group ranks and
high padding. Refine stores masks and widths once as constants in the code.

For records with one or two fields the mixed encoder expands up to 32
groups including literal bytes, and the fixed decoder specialises up to
32 output bytes. Larger records retain the previous limits of 16 groups
and 16 bytes. These thresholds are independent. Longer plans
can still use the fixed reader. The earlier single-decimal optimization
remains available independently of that limit. One bounded class between
literal affixes also specialises automatically, including a minimum of
zero when the affixes guarantee nonempty output.
`R[0-9]{1,3}` keeps `R1`, `R01` and `R001` distinct. The group code
counts shorter spellings first and preserves the existing packed layout.
Other variable plans, choices and automata keep their general paths. The regex syntax is unchanged. Type construction and stricter business rules still run.
For a complete inferred fixed template, lower hex or case equivalence rule,
the decoder already guarantees that the reconstructed bytes satisfy the
rule. Refine omits the extra preliminary predicate evaluation and retains
the checked Blood constructor. Explicit patterns and additional exclusions
still run the original predicate before attempting construction.
Use the record's checked API for external data. Low-level generated-code
helpers assume the derive supplied matching program metadata.
