# Using a packed record from generic code

`@derive(refine.PackedWord)` gives a record the same packed companion and
methods as `@derive(refine.BitPacked)`, plus support for `refine.Word`.
Use one derive or the other. Use PackedWord only when a generic consumer
needs the trait. For exact byte arrays keep BitPacked.

```blood
@derive(Copy)
enum Link { Offline, Weak, Good }

@derive(Copy, refine.PackedWord)
struct Reading {
    @refine.BitPacked(niche)
    signal: Option<Link>,
}

fn checked_code<T: refine.Word>(x: T) -> Option<u64> {
    if !refine.Word.accepts<T>(x) { return .None }
    .Some(refine.Word.encode<T>(x))
}

test "encode a missing report through Word" {
    let missing = Reading { signal: .None }
    assert checked_code<Reading>(missing) is .Some(raw) && raw == 3
}
```

**Always use `@refine.BitPacked(...)` for options**, including `pattern`,
`prefix`, `bytes` and `niche`. PackedWord delegates these attributes to
BitPacked. Blood 0.0.23 can silently ignore a field annotation using a
different owner such as `@refine.PackedWord(...)`. Pin important wire codes
in tests when changing a schema.

| Generic operation | Contract |
| --- | --- |
| `refine.Word.width<T>()` | Payload width from 0 to 64 bits |
| `refine.Word.accepts<T>(x)` | True when the value is representable |
| `refine.Word.encode<T>(x)` | Encode an accepted value to a u64 |
| `refine.Word.from_raw<T>(bits)` | Check external input and return `Option<T>` |
| `refine.Word.decode_trusted<T>(bits)` | Read known-good codes from this codec, asserting validity |

Generated implementations skip preflight for inherently representable
values such as numeric ranges and inferred literal alternatives. Any explicit
pattern or fixed-byte format retains the full try_pack preflight because
the type can allow values outside that layout. A successful write can do
extra work in that case. Keep the preflight before changing any column.
For manually implemented Word, every accepted value must encode in the
declared width and round-trip. Consumers rely on that guarantee.

A column provider can use [Dense](DENSE.md) for storage.
Check acceptance and width before modifying the collection. Keep the
provider in the consuming package so Refine can stay independent of
the collection library.
