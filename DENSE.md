# Dense storage

Use `refine.Dense` when every element has the same bit width. It stores
unsigned codes in a vector of 64-bit words. The first code starts at the
low bit of word zero. Codes can span two words. The last word's unused
high bits remain zero, including after removal.

## How many shelves fit in one word?

Each shelf needs ten bits for the box count and one bit for the sales switch. [Add a fifth shelf](https://dava96.github.io/refine/#dense) to compare the layouts.

| Format | Complete records in 64 bits | Bytes for 4 shelves | Bytes for 5 shelves | Bytes for 6 shelves |
| --- | ---: | ---: | ---: | ---: |
| Standard Blood | 2 | 16 | 20 | 24 |
| Packed | 4 | 8 | 10 | 12 |
| Dense | 5 | 8 | 8 | 16 |

The first five records use 55 bits. The low nine bits of shelf six fill the first word. Its high two bits start the next word. Dense reserves a whole word for those two bits.

```blood
type Units = u16 where self <= 1000

@derive(Copy, refine.BitPacked)
struct Stock {
    units: Units,
    paused: bool,
}

test "split shelf six across two words" {
    let rows = refine.Dense.new(Stock.packed_bits(), 6)
    for i in 1u64..6 {
        let item = Stock { units: Units(i.to_u16()), paused: false }
        assert rows.push(item.pack().raw())
    }
    let last = Stock { units: 347, paused: true }
    assert rows.push(last.pack().raw())
    assert rows.words().len() == 2
    assert rows.words()[0] >> 55 == 347
    assert rows.words()[1] == 2
    assert rows.get(5) is .Some(code) && code == 1371
}
```

The table counts payload bytes. It excludes spare capacity and the collection itself.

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
