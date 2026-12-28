# Opt-in checked decoding

Use a table for small packed records that are frequently decoded into owned
values. A `const` declaration evaluates the full checked decoder at build time.
Ordinary `pack`, `unpack` and `from_raw` calls are unchanged. You must request the table explicitly.

```blood
type Status = str where self == "OPEN" || self == "PAID" || self == "VOID"

@derive(refine.PackedWord)
struct Label { status: Status }

const LABELS: refine.DecodeTable<Label> = refine.precompute_word<Label>()

test "look up a packed status" {
    assert LABELS.get(1) is .Some(x) && x.status == "PAID"
    assert LABELS.get(3) is .None
}
```

Prefer `precompute_word<T>()` for `PackedWord` records. It gets both the width
and the checked decoder from the same `Word` codec. The type needs
`Clone` because `get` returns an owned copy. Invalid values, including
forbidden business values, optional encoding holes, unused codes and words
above the original width, return `.None`. A valid record containing a missing
field still returns `.Some(record)`.

For an existing `BitPacked` record in word mode, use the generic form.

```blood
const LABELS: refine.DecodeTable<Label> =
    refine.precompute<Label>(Label.packed_bits()) { raw => Label.from_raw(raw) }
```

The generic form requires a deterministic checked decoder for the same layout.
Always pass the entire record width, even for multi-field, sparse or tagged
layouts. Passing a smaller width excludes valid words. Passing a larger width
evaluates additional candidates. Never use a trusted projection in this callback.
The table stores only the results returned by the supplied function. Rebuild it
when the layout, grammar or business rules change.

## Bounds and costs

The hard cap of 12 bits permits up to 4,096 checked calls, including spare
codes. Wider inputs trigger an assertion during constant evaluation or at
runtime for a nonconstant call. A zero-bit record has one candidate. The cap
limits calls, and expensive decoders can still exceed compiler evaluation
budgets. Exact byte layouts have no automatic mapping to the word API.

Each slot is an `Option<T>`. Refine trims trailing invalid slots. The other slots retain their indices. `len()` counts retained slots, including holes. Dynamic
construction can retain the original vector capacity. Owned strings may
require additional memory and copying. For pure filtering of known-valid
codes, a raw comparison can be cheaper than creating any record.

## Indexing a small string pattern

When the same few spellings recur, build one reverse index at startup.
The lookup checks the complete spelling and returns its original pattern
code. Gaps and leading zeros are preserved. Nothing is built by default.

~~~blood
const ROUTES: Option<refine.Pattern> = refine.pattern("(EU|US)-(R[0-9]{1,2}|(X|XR)[0-9])")

test "index once and validate at ingestion" {
    let .Some(index) = refine.precompute_pattern(ROUTES) else { assert false; return }
    let rows = refine.Dense.new(9,100)
    for text in ["EU-R01","EU-R1","US-XR9"] {
        let .Some(code) = index.encode(text) else { assert false; return }
        assert rows.push(code)
    }
    assert rows.get(0) is .Some(code) && refine.decode(code,ROUTES) is .Some(s) && s == "EU-R01"
    assert index.encode("EU-R100") is .None
}
~~~

The builder rejects missing patterns and widths greater than 12 bits.
It examines up to 4,096 physical codes and records each valid spelling
after verifying its round trip. It owns the map keys. Reuse the result
across rows and batches. The time to create it and the RAM for its map
are separate from stored row bytes. For larger patterns or short batches,
use `refine.encode(text, ROUTES)` to validate and rank in one pass.

Both APIs check only the specified pattern. A raw pattern code directly
represents a record only when that pattern is the entire layout, with no
other predicates, offsets, tags or fields. Otherwise retain the record's
own checked construction and packer.
