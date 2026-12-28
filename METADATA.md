# Using Refine metadata in another package

A column, index or serializer can ask for facts about an encoding without
parsing a refinement or maintaining a second table of offsets. Every field in
a derived record appears in `T.domains()`. A standalone pattern is available
through `refine.pattern_domain(source)`.

```blood
type Units = u16 where self <= 1000

@derive(Copy, refine.BitPacked)
struct Stock { units: Units, paused: bool }

test "inspect an integer field" {
    let units = Stock.domains().units
    assert Stock.domains().paused.offset == 10
    assert units.offset == 0 && units.width == 10
    assert units.storage_cardinality() is .Some(n) && n == 1001
    assert units.unused_codes() == 23 && units.order_preserving()
}
```

The facts apply to an **isolated field**. A flag in a higher bit can change the
ordering of a whole record. Compare only codes extracted from the same schema
and encoding. Validate unknown records with `from_raw` or `unpack` first.

## Choosing an optimisation

| Question | API | Interpretation |
| --- | --- | --- |
| Where is the field? | `offset`, `width` | Bit position from the low end and actual field width. Exact byte layouts can cross bit 64. |
| Can I compare unsigned field codes for order? | `order_preserving()` | A true result certifies numeric order, false before true, or bytewise lexicographic string order. If the result is false, the order can differ. |
| Can a field code directly index a table sized by the storage cardinality? | `dense_codes()` | A true result certifies consecutive codes beginning at zero. |
| How many codes are occupied? | `storage_cardinality()` | Includes the absence code of an optional field. `.None` means exactly 2⁶⁴ values. |
| How many codes does the format exclude? | `unused_codes()` | Number of unused bit patterns within `width`. The holes can be scattered. |
| How many values are in the underlying payload? | `cardinality()` | Excludes optional absence. `.None` again denotes 2⁶⁴. |
| How small could a dense payload be? | `bits`, `niches` | Minimum bit width and spare codes at that minimum width before optional policy. |

For text, counts describe the storage grammar. A separate business rule such
as `self != "00"` can reject additional strings. Even a dense format can then
contain codes that the type rejects. The `low`, `high` and `last`
coordinates for text describe abstract ordinals. Use `width` for storage,
especially when multiple groups each occupy their own bit range.

## Examples

| Format | Stored values | Width | Unused | Dense | Ordered |
| --- | ---: | ---: | ---: | --- | --- |
| `[0-9]{2}` | 100 | 7 | 28 | Yes | Yes |
| `[0-9][0-9]` | 100 | 8 | 156 | No | No |
| `[0-9]{2,5}` | 111,100 | 17 | 19,972 | Yes | No |
| `(A\|AA)(A\|AA)` | 3 | 2 | 1 | Yes | Yes |
| Fixed two-byte UTF-8 suffix | 18,304 | 16 | 47,232 | No | No |
| Integer choices (3) | 3 | 2 | 1 | Yes | Yes |
| Same choices with default optional storage | 4 | 3 | 4 | No | No |
| Same choices with an opt-in absence niche | 4 | 2 | 0 | Yes | No |

A pair of digits in one counted group preserves order. With two separate digit groups the first
one occupies the low bits, so `"10"` has code 1 and `"01"` has code 16.
The bounded decimal format ranks by length first, treating `"99"` as earlier
than `"000"`. Simple literal alternatives use declaration order. An automaton instead
ranks distinct strings lexicographically, even when the same word has
multiple matching paths. The pattern `(A|AA)(A|AA)` assigns consecutive codes
to `AA`, `AAA` and `AAAA`. Optional and enum
fields can differ in order. Numeric refinements, including strides,
sorted choices and exclusions, preserve order on valid values.

`refine.pattern_domain` returns `.None` for an unsupported pattern. A successful
result can have `.None` cardinality when all 64 bits are occupied. A constant
has width zero and a cardinality of one. In both cases `unused_codes()` is zero.

Field-local holes do not allocate record markers. Keep using `T.niche_at(i)`
for the record-level selection and `@refine.BitPacked(niche)` to opt into
absence within an optional payload. The library never assigns application
meaning to a spare code.
