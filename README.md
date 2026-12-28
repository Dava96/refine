# Refine 0.1.0

Refine uses refinement types in Blood to pack values into fewer bits. Developers can keep their existing structs and use ranges, fixed text and string patterns to reduce storage and memory use. Smaller records can also speed up scans.

Tested with Blood 0.0.23. Refine uses only the standard library. Its host capability list is empty.

[View the visualisation](https://dava96.github.io/refine/) · [API reference](API.md) · [Benchmarks and trade-offs](BENCHMARKS.md) · [String layouts](STRINGS.md)

## Install

Run these commands in your Blood application.

~~~sh
blood pkg add github:Dava96/refine@v0.1.0
blood check
~~~

Commit the updated `package.blood` and `package.lock`.

### Local installation without GitHub

Copy the package directory containing `package.blood` and `src/` to `vendor/refine`. Include both packages in the root `workspace.blood`.

~~~blood
Workspace { members: ["app", "vendor/refine"] }
~~~

For a new project, create `app/package.blood` as shown below. For an existing app, add the `Dep` entry to its `deps` array and adjust the relative path.

~~~blood
Package {
    name: "app",
    src: "src",
    caps: [],
    deps: [Dep { name: "refine", source: .Path { path: "../vendor/refine" } }]
}
~~~

## Pack a date into two bytes

Save this as `app/src/dates.blood`.

```blood
namespace dates

type Year = u16 where self >= 2000 && self <= 2099
type Month = u8 where self >= 1 && self <= 12
type Day = u8 where self >= 1 && self <= 31

@derive(Copy, refine.BitPacked)
struct Date { year: Year, month: Month, day: Day }

test "store a date" {
    let date = Date { year: 2026, month: 12, day: 26 }
    let packed = date.pack()
    assert Date.packed_bits() == 16
    assert std.mem.size_of<Date.Packed>() == 2
    assert packed.unpack() is .Some(d) && d.year == 2026 && d.month == 12 && d.day == 26
    assert Date.from_raw(100) is .None
    let month = Date.domains().month
    assert month.offset == 7 && month.bits == 4 && month.niches == 4
}
```

Run these commands from `app/`.

```sh
blood pkg lock
blood test --engine vm
blood show --expanded dates.Date
```

For each range, the generated encoder subtracts the lower bound and packs the result into the fewest bits needed. Fields start at the low end of the word in declaration order.

| Field | Allowed values | Stored code for 2026-12-26 | Bit positions |
| --- | --- | ---: | --- |
| Year | 2000 to 2099 | 26 | 0 to 6 |
| Month | 1 to 12 | 11 | 7 to 10 |
| Day | 1 to 31 | 25 | 11 to 15 |

The year has 128 possible codes and uses 100. Decoding rejects code 100. Refine checks each field independently. Your application must still check how many days a month has.

Supported fields include named integer refinements, public unit enums, booleans and [refined strings](STRINGS.md). A boolean takes one bit and must be a required field. For integers, the derive recognises ranges, strides, explicit choices and exclusions. Inspect the generated layout when changing a rule.

## Choose a representation

| Need | Use | Cost to consider |
| --- | --- | --- |
| A compact value with direct access | `@derive(refine.BitPacked)` | Rounds up to a `u8`, `u16`, `u32` or `u64`. Wider records fail to derive. |
| A wider record or less padding | `@refine.BitPacked(exact)` above the derive | Stores a low-byte-first array rounded up to whole bytes, at least one. Each field must fit in 64 bits. |
| Many equal-width codes | [`refine.Dense`](DENSE.md) | Adjacent codes share words. Reads that cross a word boundary need extra work. |
| Fixed text, enumerated values or structured IDs | [String layouts](STRINGS.md) and [bounded ASCII patterns](PATTERNS.md) | Decoding an owned string can dominate a scan. |
| Variable text with known prefixes or suffixes | [`@derive(refine.Affixed)`](AFFIX.md) | The pool stores variable bytes, offsets and any selectors. Short prefixes may save less than the overhead. |
| A generic consumer of packed values | [`@derive(refine.PackedWord)`](WORD.md) in place of `BitPacked` | Adds the `Word` interface for single-word layouts. Adapters stay in the consumer package. |

Compare [execution time, storage and peak RAM](BENCHMARKS.md) for the operation you plan to run. A smaller payload can still take longer to scan or reconstruct.

## Reuse spare codes explicitly

A subscription can have a start month and an open end date. Use `.None` for the end month until the customer cancels.

`Option<Month>` normally takes four payload bits plus a presence bit. With a niche, code 12 stands for `.None` and codes 13 to 15 remain invalid. Append this example to `dates.blood` to fit two optional months in one byte.

```blood
@derive(Copy, refine.BitPacked)
struct Window {
    @refine.BitPacked(niche)
    start: Option<Month>,
    @refine.BitPacked(niche)
    end: Option<Month>,
}

test "use spare month codes" {
    let window = Window { start: .Some(1), end: .None }
    assert std.mem.size_of<Window.Packed>() == 1
    assert window.pack().unpack() is .Some(w) && w.end is .None
}
```

[Optional strings](STRING_NICHES.md) support inferred layouts and explicit patterns. Explicit prefix/bytes attributes require a non-optional field.

If a rule change uses every code, the annotation fails to compile. For a whole record, `Date.niche()` returns an optional reserved word. Assign meaning only to a marker you explicitly chose. Other decode failures still indicate invalid input.

## Validation and compatibility

- Use `try_pack()` if an explicit storage format can exclude a valid application value. `pack()` asserts that the value fits.
- Use `Date.from_raw(bits)` for external words and `packed.unpack()` for a packed value. Both return an option. A width check alone cannot establish that a code meets its refinement.
- [Encoding metadata](METADATA.md) describes layout and ordering. Additional business rules can reject codes within the storage grammar.
- [Precomputed decoding](PRECOMPUTE.md) is opt-in for records up to 12 bits. It trades build time and table space for fewer repeated decoding steps.
- Field order, rules and package changes can alter the encoding. Version persistent formats separately and rebuild consumers together.
