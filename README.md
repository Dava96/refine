# Refine 0.1.0

[![BloodPkg](https://bloodpkg.org/badge/dava96/refine.svg)](https://bloodpkg.org/pkg/dava96/refine/)

Refine uses refinement types in Blood to pack values into fewer bits. Developers can keep their existing structs and use ranges, fixed text and string patterns to reduce storage and memory use. Smaller records can also speed up scans.

Tested with Blood 0.0.26. Refine uses only the standard library. Its host capability list is empty.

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

## Pack a shelf record

A shelf holds up to 1,000 boxes. The shop can pause sales for a stock check. A `u16` gives the count 16 bits. The range 0 to 1,000 needs only 10 bits. Refine uses the next bit for the sales switch.

Save this example as `app/src/inventory.blood`.

```blood
namespace inventory

type Units = u16 where self <= 1000

@derive(Copy, refine.BitPacked)
struct Stock {
    units: Units,
    paused: bool,
}

test "store a shelf with sales paused" {
    let item = Stock { units: 347, paused: true }
    let packed = item.pack()
    assert Stock.packed_bits() == 11
    assert std.mem.size_of<Stock>() == 4
    assert std.mem.size_of<Stock.Packed>() == 2
    assert packed.raw() == 1371
    assert packed.unpack() is .Some(x) && x.units == 347 && x.paused
    assert Stock.from_raw(1023) is .None
}
```

Run these commands from `app/`.

```sh
blood pkg lock
blood test --engine vm
blood show --expanded inventory.Stock
```

| Bits | 15 to 11 | 10 | 9 to 0 |
| --- | ---: | ---: | ---: |
| Field | Padding | Pause sales | Boxes |
| Binary | `00000` | `1` | `0101011011` |
| Value | 0 | 1 | 347 |

The switch adds 1,024 to the stored number. The box count remains 347. Code 1,023 fits in ten bits but exceeds the shelf limit.

[Change the count](https://dava96.github.io/refine/#stock) or [add another shelf](https://dava96.github.io/refine/#dense) to see the layout. The benchmark counts shelves with fewer than ten boxes and sales open.

| 8 million shelves | Time | Storage | Peak RAM |
| --- | ---: | ---: | ---: |
| Standard Blood | 21.318 ms | 30.52 MiB | 32.26 MiB |
| Packed | 16.893 ms | 15.26 MiB | 16.95 MiB |
| Dense | 22.814 ms | 10.49 MiB | 12.15 MiB |

Packed took the least time in this test. Dense used the least memory. The [benchmark guide](BENCHMARKS.md) explains how we measured each value.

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

## Use a spare code for a missing report

A sensor can report an offline, weak or good connection. A missed check means the server has not received a report.

Append this example to `inventory.blood`.

```blood
@derive(Copy)
enum Link { Offline, Weak, Good }

@derive(Copy, refine.PackedWord)
struct Reading {
    @refine.BitPacked(niche)
    signal: Option<Link>,
}

test "distinguish an outage from a missing report" {
    let outage = Reading { signal: .Some(.Offline) }
    let missing = Reading { signal: .None }
    assert Reading.packed_bits() == 2
    assert outage.pack().raw() == 0
    assert missing.pack().raw() == 3
    assert Reading.from_raw(3) is .Some(x) && x.signal is .None
}
```

| `00` | `01` | `10` | `11` |
| --- | --- | --- | --- |
| Offline | Weak | Good | No report |

Without `niche`, Refine adds a third bit for absence. Both layouts fit in a byte. [Compare their Dense storage](https://dava96.github.io/refine/#options) to see the difference across many reports.

## Explore the other examples

- [Product codes](https://dava96.github.io/refine/#skuDemo) use a [pattern](PATTERNS.md) to store `SKU-003417` as 3,417.
- [Order states](https://dava96.github.io/refine/#orders) show how a [decode table](PRECOMPUTE.md) handles invalid codes.
- [Time per build](https://dava96.github.io/refine/#payback) compares direct decoding with a table for orders and regional routes.
- [File paths](https://dava96.github.io/refine/#pathsDemo) show when a [shared suffix](AFFIX.md) saves space.

## Validation and compatibility

- Use `try_pack()` if an explicit storage format can exclude a valid application value. `pack()` asserts that the value fits.
- Use `Stock.from_raw(bits)` for external words and `packed.unpack()` for a packed value. Both return an option. A width check alone cannot establish that a code meets its refinement.
- [Encoding metadata](METADATA.md) describes layout and ordering. Additional business rules can reject codes within the storage grammar.
- [Precomputed decoding](PRECOMPUTE.md) is opt-in for records up to 12 bits. It trades build time and table space for fewer repeated decoding steps.
- Field order, rules and package changes can alter the encoding. Version persistent formats separately and rebuild consumers together.
