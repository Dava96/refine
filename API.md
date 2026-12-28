# Refine 0.1.0 API

This reference covers the supported application and package interfaces for Blood 0.0.23. Refine uses the standard library with an empty host capability list.

## Where validation happens

The [sensor example](https://dava96.github.io/refine/#options) distinguishes an offline connection from a missing report. With a niche, each of the four codes is valid. Without a niche, an extra bit marks absence and the code 3 is invalid.

```blood
namespace app

@derive(Copy)
enum Link { Offline, Weak, Good }

@derive(Copy, refine.PackedWord)
struct Reading {
    @refine.BitPacked(niche)
    signal: Option<Link>,
}

@derive(Copy, refine.BitPacked)
struct Tagged { signal: Option<Link> }

test "no report differs from a reported outage" {
    let missing = Reading { signal: .None }
    let offline = Reading { signal: .Some(.Offline) }
    assert missing.pack().raw() == 3 && offline.pack().raw() == 0
    assert Reading.from_raw(3) is .Some(x) && x.signal is .None
    assert Reading.from_raw(0) is .Some(y) && y.signal is .Some(.Offline)
    assert Reading.packed_bits() == 2 && Tagged.packed_bits() == 3
    let tagged = Tagged { signal: .None }
    assert tagged.pack().raw() == 4
}

test "checked decoding accepts only the four signal codes" {
    for i in 0u64..256 {
        if refine.Word.from_raw<Reading>(i) is .Some(x) {
            assert i < 4 && x.pack().raw() == i
            let t = Tagged { signal: x.signal }
            assert t.pack().raw() == (if i == 3 { 4u64 } else { i })
        } else { assert i >= 4 }
    }
}
```

Check external words with `Reading.from_raw` before you narrow them. If you convert 256 to a byte first, it becomes 0 and looks like an offline report. Dense checks the width of each code. The record decoder checks the field rules.

## Record storage

Choose one derive on a nonempty ordinary struct with concrete field types. Fields start at the low bit in declaration order.

| Declaration | Representation | Type of `raw()` and input to `from_raw` |
| --- | --- | --- |
| `@derive(refine.BitPacked)` | Smallest unsigned word that fits, 8 to 64 bits | `u64` |
| `@refine.BitPacked(exact)` above `@derive(refine.BitPacked)` | Whole bytes, low byte first, at least one byte | `[u8; N]` |
| `@derive(refine.PackedWord)` | Same as word packing with support for the `refine.Word` interface | `u64` |

Exact mode permits records over 64 bits. Each field still needs to fit in 64 bits including any presence bit. The derive supports named integer refinements, booleans, public unit enums and supported refined strings. Use `Option` for supported integer, enum and string payloads. A boolean field must be required.

Use `@refine.BitPacked(...)` for field options with either derive. Optional fields have a separate absence bit by default. Request `niche` to encode absence in an unused payload code. The derive refuses the request if it cannot reserve one. For strings, use inferred storage, `pattern: "..."`, or for required fields `bytes: N` with an optional `prefix: "..."`. The byte count covers only the variable suffix, from zero to eight UTF-8 bytes.

| Generated API on record `T` | Contract |
| --- | --- |
| `value.try_pack()` | Returns `Option<T.Packed>`. A storage constraint can reject an otherwise valid string. |
| `value.pack()` | Returns `T.Packed`. Requires a representable value and can assert on a mismatch. |
| `packed.raw()` | Returns the stored code. Direct access to `packed.bits` uses its physical type. Use `unpack()` to validate the code. |
| `packed.unpack()`, `T.from_raw(raw)` | Return `Option<T>`. Reject invalid codes, nonzero padding and failed refinements. |
| `T.packed_bits()`, `T.spare_bits()` | Report used bits and remaining high bits in the physical representation. |
| `T.niche()`, `T.niche_at(i)` | Return an optional invalid **record** marker. The first is index zero. Markers may use spare high bits and need not fit a Dense row. |
| `T.domains()` | Returns `T.Domains` with a `refine.Domain` for each field. |
| `packed.project_trusted()`, `T.project_trusted(raw)` | Return `T.Projection` with scalar fields, underlying integers and preserved optionality. Text is omitted. |
| `T.count_trusted(rows, predicate)` | Counts matching projections in a slice of `T.Packed`. |

Use trusted operations only for valid codes produced or checked under the same schema. A fabricated `T.Packed`, a record marker or an unchecked Dense entry may give incorrect results or trap. Handle application markers by comparing the full raw code before decoding. A failed decode alone cannot identify which marker you received.

### Integrating another package

Use `refine.Word.width<T>()` for the logical width (0 to 64). Check `refine.Word.accepts<T>(x)` before `refine.Word.encode<T>(x)`. A custom codec must round-trip every accepted value through that width. Use `refine.Word.from_raw<T>(bits)` for checked input. `refine.Word.decode_trusted<T>(bits)` returns a value directly and requires valid input. Generated implementations can still perform checks.

Inspect `Domain.offset` and `width` for the physical field. `bits` and `niches` describe the minimal dense payload. `cardinality()` counts payload values and `storage_cardinality()` includes absence. Both use `.None` for 2⁶⁴. `unused_codes()` counts field-local holes. Use `signed_bounds()` for signed endpoints. Treat `order_preserving()` and `dense_codes()` as guarantees about the isolated storage grammar. Additional text predicates can reject more codes. Ordering one field cannot establish ordering of the entire word.

## Collections

* `refine.Dense.try_new(width, capacity)` checks width and allocation arithmetic. `Dense.new` asserts those conditions. Capacity is an initial row hint. Width zero stores only zeros without payload words. `Dense.generate(width, n, callback)` and `Dense.repeat(width, n, code)` return optional collections.
* `fits`, `push` and `set` check code width. `get` returns an optional code. `swap_remove` fills a gap from the end. `clear` empties the collection. Inspect `len()`, `bits()` and the borrowed `words()` slice. Live payload bytes equal `words().len() * 8`.
* `Dense.count` passes raw codes to a predicate. `count_equal` compares full codes. `refine.count(slice, predicate)` works on ordinary slices.
* `@derive(refine.Affixed)` on one supported refined string field generates `T.pool()` and `T.from_text(move text)`. For a manual pair, use `refine.AffixPool.new(prefix, suffix)`. A failed `append` leaves the pool unchanged. `get(index)` returns optional reconstructed text. Use `from_text` for the typed record. Pools also provide `len` and `clear`.
* Inspect `middle_bytes()`, `selector_bits()` and `packed_bits()` for an affix pool's layout. `.Some(0)` means constant packed rows. `.None` means separate byte storage. `payload_bytes()` already includes live selector storage. `selector_bytes()` estimates selectors in isolation. Measure process RAM separately.

## String patterns and opt-in tables

`refine.pattern(source)` compiles a bounded ASCII grammar into `Option<refine.Pattern>`. Use `refine.matches(text, compiled)` for whole-string recognition, `refine.encode(text, compiled)` for an optional code and `refine.decode(code, compiled)` for optional text. If the pattern is missing, the match fails and both conversions return `.None`. Inspect the source with `refine.pattern_width` or `refine.pattern_domain`.

`refine.is_ascii` and `refine.is_trimmed` accept empty strings. Trimming checks ASCII whitespace at both ends. Literal search is case-sensitive. `refine.contains` accepts an empty needle and `refine.count_occurrences` counts zero for it. Other matches are counted left to right without overlap.

`refine.precompute<T>(width, decode)` and `refine.precompute_word<T>()` require cloneable values and assert a maximum width of 12 bits. `DecodeTable.get(raw)` clones a checked result. `len()` includes interior holes and omits trailing invalid codes. `refine.precompute_pattern(compiled)` returns an optional `PatternIndex` and rejects widths above 12. Its `encode(text)` checks the pattern only. Use a Blood constant to do the work at compile time.

## Compatibility boundary

Rebuild consumers after changes to field order, predicates, enum order, patterns, attributes or compiler and package versions. Version persistent data separately and retain a decoder for each stored layout.

Blood makes additional names visible across files, including derive entry points, conversion helpers, generated pattern constants, raw plan functions and bit readers. These support generated code. Their preconditions can rely on compiler-checked layouts. Keep them out of application code and persisted formats.
