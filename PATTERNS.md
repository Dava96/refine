# Bounded ASCII patterns in Blood refinements

See also [inferred string layouts](STRINGS.md) and [optional string niches](STRING_NICHES.md).

## Start with a native string refinement

```blood
type Status = str where self == "OPEN" || self == "PAID" || self == "VOID"

@derive(refine.PackedWord)
struct Label { status: Status }
```

The status uses two bits. Code 3 is invalid. [Select an order state](https://dava96.github.io/refine/#orders) to see the mapping. The status codes are 0, 1 and 2 in declaration order. Reordering alternatives changes the stored representation. Use an explicit pattern to pin a layout or override the inferred order.

Inference requires a complete chain of up to 32 `self == "literal"` terms joined by `||` in Blood's printed rule. Use 1 to 127 printable ASCII bytes per literal. Refine excludes quotes, backslashes and dollar signs. Regex punctuation is treated literally. Use distinct choices to keep declaration order. Duplicate branches can select the automaton's lexicographic order. The derive declines partial rules and unfamiliar spellings. Unsupported types may still use an explicit storage format.

## Product codes

The [product label](https://dava96.github.io/refine/#skuDemo) has a fixed prefix and six decimal digits. The digits allow 1,000,000 values. Refine needs 20 bits to distinguish them. Packed uses a 32-bit word. The exact layout uses three bytes.

```blood
const FORMAT: Option<refine.Pattern> = refine.pattern("SKU-[0-9]{6}")
type Sku = str where refine.matches(self,FORMAT)
@derive(refine.BitPacked)
struct Product {
    @refine.BitPacked(pattern: "SKU-[0-9]{6}")
    sku: Sku,
}

test "six decimal digits retain leading zeroes" {
    let p = Product { sku: Sku("SKU-003417") }
    assert Product.packed_bits() == 20
    assert p.pack().raw() == 3417
    let .Some(row) = Product.from_raw(3417) else { assert false; return }
    assert row.sku == "SKU-003417"
    assert Product.from_raw(1000000) is .None
}
```

## Structured identifiers

Compile the grammar once, then use an ordinary Blood rule.

```blood
const REFERENCE: Option<refine.Pattern> = refine.pattern("R-[0-9]{2,5}")
type Reference = str where refine.matches(self,REFERENCE) && self != "R-00"
```

The rule accepts `R-01` and `R-001` as distinct values. It excludes `R-00` even though the pattern accepts it. Use `refine.matches` for the pattern part of input validation. If compilation fails, Refine returns `.None` and rejects every input. Assert that your constant is `.Some(_)` in a test. Blood checks the complete rule when constructing the refined type.

## Packing the same values

```blood
@derive(refine.BitPacked)
struct Receipt {
    @refine.BitPacked(pattern: "R-[0-9]{2,5}")
    reference: Reference,
}
```

For named matcher constants, Blood 0.0.23 exposes the call but hides the constant initializer. The packing attribute needs the pattern literal. Use the same pattern in both places. The decoder checks the original rule too. Use `try_pack()` if the storage pattern is narrower than the type.

Recognition and packing share a compiler. Recognition uses only bounded reads that Blood accepts in a `where` rule. A constant or derive compiles the pattern once. Both use whole-string matching, with no regex dependency.

## Supported syntax

| Pattern | Meaning | Bits |
| --- | --- | ---: |
| `[A-Z]`, `[a-z]` | Single ASCII letter in the specified case | 5 |
| `[0-9]{8}` | Eight digits, preserving leading zeros | 27 |
| `#[A-F0-9]{6}` | Uppercase hex colour | 24 |
| `[A-Za-z0-9]{8}` | Mixed alphanumeric ID | 48 |
| `OPEN\|PAID\|VOID` | Literal alternatives (3) | 2 |
| `(EU-)?[0-9]{2}` | Optional literal prefix and two digits | 8 |
| `R-[0-9]{2,5}` | Two to five digits after a fixed prefix | 17 |
| `X[A-C]?` | Optional class after a fixed prefix | 2 |
| `(A\|AA)(A\|AA)` | Distinct strings (3) despite overlapping paths | 2 |
| `(EU\|US)-(R[0-9]{1,2}\|(X\|XR)[0-9])` | 260 route labels | 9 |
| Printable ASCII literals | Exact text, including spaces | 0 |

* Classes accept individual printable characters and increasing ranges. Duplicates collapse and ASCII order defines the alphabet. Escape a literal hyphen, bracket, backslash or leading caret inside a class. Negation is unsupported.
* Literals, classes and groups take `{n}`, `{m,n}` or `?`. Counts go up to 19 with no leading zeros. Zero is allowed as the lower bound of a nonempty range. Decimal runs are separate, so `[0-9][0-9]` uses 8 bits and `[0-9]{2}` uses 7.
* Alternatives may contain sequences, groups and other alternatives. Concatenation binds more tightly than `|`. Every branch must contain an expression. The complete pattern must never accept the empty string.
* Escape regex punctuation with a backslash. Blood raw strings preserve escapes, so `r"v\.[a-z][0-9]!"` matches `v.z9!`. Wildcards, anchors, shorthand classes and unbounded repetition remain unsupported.

## Choosing an encoding

The compiler tries the existing group codec first to preserve existing layouts. It supports up to 128 matched bytes, one variable-length group and at most 64 packed bits. Literal choices use declaration order, with up to 32 distinct alternatives of up to 127 bytes each. Optional literal groups store absence last.

If the group codec declines, Refine tries a deterministic finite automaton. It merges overlapping paths and numbers distinct strings in ASCII lexicographic order, with a prefix before its extensions. `(A|AA)(A|AA)` gives `AA` code 0, `AAA` code 1 and `AAAA` code 2. Both parses of `AAA` lead to the same code. The remaining code 3 is available as a niche. Counts of accepted suffixes let the encoder and decoder skip whole branches without enumerating strings.

The automaton accepts at most 512 source bytes, 12 nested groups, 63 expanded character positions across all branches, 127 states and a 16 KiB plan. It counts up to 2⁶⁴−1 strings. Blood's compile-time evaluation budget also applies. These bounds limit the fallback only. The group codec can handle a literal longer than 63 bytes. Both paths reject patterns outside their budgets.

Use [encoding metadata](METADATA.md) to check the selected strategy, field width, density and order guarantee. Equivalent regex spellings can have different physical layouts.

## Bit order and validation

In the group codec, counted classes use the alphabet size as the radix, with the first character in the high position. For variable lengths the shorter strings come first. For `[0-9]{2,5}`, the length blocks begin at 0, 100, 1,100 and 11,100. The 111,100 strings fit in 17 bits. Codes 111,100 through 131,071 are unused.

Existing encodings retain their layout. The first variable group occupies the low bits of the field. Letters start at zero for A or a. A decimal group stores its ordinary unsigned value, then decoding pads to the declared number of digits. Literals are reconstructed from the plan.

For `ABC-00000042`, the letter codes are 0, 1 and 2 at offsets 0, 5 and 10. The number 42 starts at offset 15 and occupies 27 bits. The complete field uses **42 bits**. Codes 26 through 31 in any letter position and decimal codes at or above 100,000,000 are invalid.

## Record niches

Each group offers its unused codes as potential record markers. The derive selects the group with the most unused codes, breaking ties from left to right. A literal contributes none. The eight-digit group above offers 34,217,728 codes starting at 100,000,000, each shifted by 15 bits plus the field offset. If the record selects this group, `niche_at(i)` sets that group's code to 100,000,000 + i and clears all other bits. Record padding takes precedence when present.

## Reuse a checked pattern

The same compiled pattern works in a Blood refinement and as a reversible string codec. Both conversions return an option, including when the pattern itself failed to compile.

```blood
const FORMAT: Option<refine.Pattern> = refine.pattern("(EU|US)-(R[0-9]{1,2}|(X|XR)[0-9])")
type Route = str where refine.matches(self,FORMAT)

test "route round trip" {
    let .Some(code) = refine.encode("EU-R01",FORMAT) else { assert false; return }
    assert refine.decode(code,FORMAT) is .Some(s) && s == "EU-R01"
    assert refine.encode("US-XR",FORMAT) is .None
    assert refine.decode(260,FORMAT) is .None
}
```

Use `refine.encode` to check membership and produce a code in one pass. Calling `matches` first repeats the work. Use `refine.decode` to recover a string, or `T.from_raw` for a packed record with additional business rules. A successful pattern match alone cannot establish a stricter refinement.

The derive emits a constant named `{T}_REFINE_PATTERNS` for its validated automata. Blood requires the declared output even for a type with no automata, which receives an empty array. Reserve this name in the type's namespace. Application code can continue to use `pack`, `try_pack` and `unpack` unchanged.

## Low-level plans

```blood
const WIDTH: Option<u64> = refine.pattern_width("[A-Z]{3}-[0-9]{8}")
const PLAN: Option<str> = refine.pattern_compile("[A-Z]{3}-[0-9]{8}")
```

Both functions return `.None` for unsupported patterns. Treat the compiled string as opaque and recompile it from source when updating the package. Pass that string to `plan_width(plan)`, `plan_fits(value,plan)`, `plan_encode(value,plan)` and `plan_decode(word,plan)`. Encoding asserts that the value fits. Decoding expects only the field bits and returns an empty string on any invalid code or extra high bit. All supported patterns reject the empty string.

For an external plan, use `refine.pattern_from_plan(plan)` to validate its structure and obtain a reusable `Option<refine.Pattern>`. Check the source and schema compatibility separately. For one conversion, `refine.plan_try_encode(value,plan)` returns `.None` on failure.
