# Dense storage

Use `refine.Dense` when every element has the same bit width. It stores
unsigned codes in a vector of 64-bit words. The first code starts at the
low bit of word zero. Codes can span two words. The last word's unused
high bits remain zero, including after removal.

For this period, 100 years need seven bits. Twelve months and an explicit niche for a
missing month need four more. At 64 entries, this uses 11 words (88 bytes)
of payload versus 128 bytes for 64 two-byte packed records. These figures
exclude vector metadata and spare capacity.

```blood
type Year = u16 where self >= 2000 && self <= 2099
type Month = u8 where self >= 1 && self <= 12

@derive(Copy, refine.BitPacked)
struct Period {
    year: Year,
    @refine.BitPacked(niche)
    month: Option<Month>,
}

test "store checked periods" {
    let codes = refine.Dense.new(Period.packed_bits(),64)
    let p = Period { year: 2026, month: .Some(12) }
    assert codes.push(p.pack().raw())
    assert codes.get(0) is .Some(bits) && Period.from_raw(bits) is .Some(q) && q.year == 2026
}
```

## Operations

- `Dense.new(width,capacity)` takes a hint in elements. Use
  `Dense.try_new(width,capacity)` to reject widths above 64 and reservations
  whose byte count overflows a u64. Both rely on normal vector allocation.
  Limit untrusted hints to a reasonable memory budget before construction.
- `bits()` returns the width. `len()` counts elements. Width zero stores only
  zeros with no payload words. Width 64 accepts every u64.
- `fits(code)` checks width alone. `push(code)` and `set(index,code)` reject
  codes that exceed the width without truncation. `get(index)` returns an `Option<u64>`.
- `swap_remove(index)` moves the last code into the removed slot. Indices
  are zero-based. Failed mutations return false and preserve the contents.
  `clear()` empties the vector for reuse.
- `words()` borrows the live words. Keep the length and width separately
  if saving them. Trailing zero codes are indistinguishable from padding.

Validate external codes with `T.from_raw(bits)` before insertion. A code
that fits may still violate a field refinement. A niche in the high padding
of a standalone word also falls outside `T.packed_bits()`. Reserve extra
width if your own codec needs to preserve such a code.

For generic collections, [PackedWord](WORD.md) provides the width and checked decoder through one interface.

## Constructing an entire collection

Use `push` for streaming input with an unknown count. If the length is known, a generator writes a word at a time and checks each code. Repeated initialization fills complete words directly, including the shifting pattern when the width does not divide 64.

~~~blood
test "a uniform map and a generated sequence" {
    let .Some(map) = refine.Dense.repeat(3,4096,0) else { assert false; return }
    assert map.set(21,5)
    assert map.count_equal(5) == 1

    let batch = refine.Dense.generate(5,129) { i => i % 32 }
    let .Some(rows) = batch else { assert false; return }
    assert rows.count_equal(0) == 5
    assert rows.count() { code => code < 2 } == 9
}
~~~

Use the schema's `T.packed_bits()` and `item.pack().raw()` for derived records. Both constructors return None on excessive width, unrepresentable backing size or a code that does not fit. The generator runs once per visited index in order and stops on the first bad code. It may already have performed work. At width zero, only zero fits. As with push, these operations check bit width only. Count equality compares the entire stored code. Use the normal predicate callback to inspect individual fields.
