# Derive storage from a file extension

Blood can validate the extension of a string. In Blood 0.0.23 the refined
value still has the size of a string and returns the complete path. Use
`@derive(refine.Affixed)` to create an append-only collection that stores
the known extension once.

```blood
type BloodFile = str where str.ends_with(self,".blood")
@derive(refine.Affixed)
struct Source { path: BloodFile }

test "share an extension" {
    let files = Source.pool()
    assert files.append("main.blood")
    assert !files.append("notes.md")
    assert files.append("src/orders.blood")
    assert files.append("tests/cart.blood")
    assert files.len() == 3 && files.middle_bytes() == 24
    assert files.payload_bytes() == 36
    let .Some(path) = files.get(1) else { assert false; return }
    assert Source.from_text(move path) is .Some(x) && x.path == "src/orders.blood"
}
```

[Edit the paths and suffix](https://dava96.github.io/refine/#pathsDemo). The default list contains `main.blood`, `src/orders.blood` and `tests/cart.blood`. The names occupy 42 UTF-8 bytes. The pool stores 24 variable bytes and 12 bytes of offsets. A four-byte suffix such as `.png` saves exactly what the offsets cost.

The pool keeps `main`, `src/orders` and `tests/cart` in a shared byte buffer.
Their end offsets are 4, 14 and 24. The pool stores the six-byte suffix once. A failed append
leaves the pool unchanged. Reading a string restores the extension.
Use `from_text` to check an owned string and obtain the typed record.

```blood
type ModulePath = str where str.starts_with(self,"src/") && str.ends_with(self,".blood")
@derive(refine.Affixed)
struct Module { path: ModulePath }
```

Use one refined string field and either or both predicates, joined by
`&&` in either order. Matching is case-sensitive. The variable part can
contain arbitrary UTF-8, including the empty string. The inferred affix
must be a nonempty printable ASCII literal without interpolation. Literal backslashes
are supported in both raw and escaped Blood strings. Other escape syntax
in the printed rule is rejected.
Blood 0.0.23 exposes the static call syntax above to derives. The equivalent
method spelling `self.ends_with(".blood")` leaves the rule unavailable.
The derive refuses overlap across opposite ends, named constants, extra conditions
and unknown rules. Use a manual pool for other affixes and check additional
business rules separately.

## Prefix and suffix alternatives

```blood
type ModulePath = str where
    (str.starts_with(self,"src/") || str.starts_with(self,"doc/")) &&
    (str.ends_with(self,".blood") || str.ends_with(self,".md"))
@derive(refine.Affixed)
struct Module { path: ModulePath }

test "select both ends" {
    let modules = Module.pool()
    assert modules.append("src/main.blood")
    assert modules.append("doc/猫.md")
    assert !modules.append("src/main.tmp")
    assert modules.middle_bytes() == 7
    assert modules.selector_bits() == 2
    assert modules.get(1) is .Some(s) && s == "doc/猫.md"
}
```

Each side can contain up to 32 literal calls joined by `||`. When using
both ends, parenthesize each disjunction and join the groups with `&&`.
The derive rejects a disjunction that mixes starts_with and ends_with.
It deduplicates equal choices and picks the longest match on each side.
With `.gz` and `.tar.gz`, the string `logs.tar.gz` stores
`logs` regardless of declaration order. Across opposite ends, a prefix
and a suffix must never need the same input bytes. The derive checks
every possible pair before building a pool.

For P distinct prefixes and S distinct suffixes, the selector needs
ceil(log₂(P × S)) bits per row. A missing side counts as one choice.
The pool uses `refine.Dense` to store selector codes across u64 word
boundaries. The first nonzero-width selector allocates one live word,
so short lists can lose space. `selector_bytes()` gives the live word
bytes and `payload_bytes()` includes these, the offsets and middle text.
There are no selector words for one prefix and suffix.

See the [benchmarks](BENCHMARKS.md) for the cost of restoring text. To count rows already accepted into the pool, use `files.len()` directly.

## Manual pool configuration

Use `refine.AffixPool` for a collection of strings with a common prefix, suffix or both. The pool stores the affixes once, appends the middle UTF-8 bytes to one buffer and records one 32-bit end offset per row. It works independently of `@derive(refine.BitPacked)`.

```blood
test "configure a pool directly" {
    let paths = refine.AffixPool.new("src/",".blood")
    assert paths.append("src/00042.blood")
    assert paths.append("src/.blood")
    assert paths.append("src/é/猫.blood")
    assert paths.len() == 3
    assert paths.get(0) is .Some(path) && path == "src/00042.blood"
    assert paths.middle_bytes() == 11
    assert paths.payload_bytes() == 23
    paths.clear()
}
```

### Storage

The example contains 41 UTF-8 bytes across three original strings. The middle lengths are 5, 0 and 6 bytes, so the end offsets are 5, 5 and 11. The measured row payload is 11 bytes of text plus 12 bytes of offsets. Including the two shared affixes adds 10 bytes once. These counts exclude container headers, unused capacity and allocator overhead. Short affixes may save less space than the offsets cost.

### Behavior

- `append(value)` returns `false` and leaves the pool unchanged if either affix is missing, their matched regions overlap or the combined middle buffer would exceed 4,294,967,295 bytes.
- An empty middle is valid. For prefix `ab` and suffix `bc`, the pool accepts `abbc` and rejects `abc` because its single `b` would have to belong to both affixes. Either affix may be empty.
- `get(index)` reads the boundaries in constant time, reconstructs an owned string and returns `.None` for an out-of-range index. UTF-8 bytes, leading zeros and embedded NULs remain intact.
- `clear()` removes all rows and keeps the affixes. The next successful append uses index zero.

The pool checks only its configured affixes and storage limit. If a refined source path has additional rules, apply those rules before constructing a refined value from the returned string.

## Variable paths and URL prefixes

Declare only the part that is guaranteed. For one drive prefix, Refine omits the selector.
For two schemes, Refine uses one selector bit per row, rounded
to whole words across the pool. Both layouts store the remaining UTF-8
bytes unchanged and one four-byte end offset per row.

~~~blood
type Absolute = str where str.starts_with(self,r#"C:\"#)
@derive(refine.Affixed)
struct Local { path: Absolute }

type WebText = str where str.starts_with(self,"http://") || str.starts_with(self,"https://")
@derive(refine.Affixed)
struct Link { value: WebText }

test "one bit selects a scheme and the rest is unrestricted" {
    let links = Link.pool()
    assert links.selector_bits() == 1 && links.packed_bits() is .None
    let tail = "example.org/α?q=x%20y#anchor"
    for scheme in ["http://","https://"] {
        let text = scheme.concat(tail)
        assert links.append(text)
        assert links.get(links.len()-1) is .Some(s) && s == text
    }
    assert links.middle_bytes() == 2*tail.len()
    assert !links.append("ftp://example.org/") && !links.append("httpsx://example.org/")
    assert links.append("https://")
}

~~~

This is a case-sensitive prefix check. It accepts an empty remainder.
It neither validates a URL nor resolves filesystem paths. A drive prefix
excludes UNC paths, relative names, other drives and alternate separators.
Choose the invariant that fits the collection. When a directory is known
only at runtime, pass it to AffixPool.new with an empty suffix. A shared
root can cover an entire tree, regardless of the remaining depth or
extensions. Avoid splitting into many tiny pools solely to save bytes.

## Automatic composition with bit packing

Add an exact or maximum byte length to the same native string rule.
The derive uses the Dense representation shared with packed records.
Keep using the same pool API. Do not add a second derive.

~~~blood
type Code = str where
    (str.starts_with(self,"lib/") || str.starts_with(self,"src/")) &&
    (str.ends_with(self,".abc") || str.ends_with(self,".xyz")) &&
    str.len(self) == 12
@derive(refine.Affixed)
struct Record { path: Code }

test "one dense row combines the selected ends and UTF-8 middle" {
    let records = Record.pool()
    assert records.packed_bits() is .Some(n) && n == 34
    assert records.append("lib/main.abc")
    assert records.append("src/猫!.xyz")
    assert !records.append("lib/x.abc")
    assert records.get(1) is .Some(path) && path == "src/猫!.xyz"
}
~~~

Supported forms include self.len and str.len(self) with == or <= and a
positive integer literal. Put alternatives for each end in parentheses.
Every pair of ends must fit the declared length. Exact length prevents
overlapping positions when the two literal lengths sum to at most that
length. Without exact length, opposite ends that could overlap are refused.
Additional predicates and arbitrary regex middle extraction are outside
this rule. Use a separately checked pattern for a closed vocabulary.

For the example, two bits select a prefix and suffix. Four UTF-8 bytes
supply 32 bits. Both share one stream of 34-bit rows, including
rows spanning a word boundary. A maximum length may add a length tag to
preserve short middles and embedded zeros. Refine omits empty constant middles. A pool with one possible spelling can have zero bits.

* The combined stream is used when the widest row fits 64 bits and padding
  plus the length tag costs at most the four-byte offset it replaces for
  the shortest valid middle. For <= this currently admits up to three
  variable bytes. Allocation rounds to whole words, so small lists can
  cost up to seven extra payload bytes.
* Longer uniform middles use a shared byte stride and a separate Dense
  selector when necessary. All other layouts retain offsets. Both paths
  still enforce the declared length. Separate byte buffers retain the
  existing u32 byte-count limit.
* packed_bits() returns Some(width) for the combined stream and None for
  separate byte storage. middle_bytes() reports the logical UTF-8 count.
  selector_bytes() reports the equivalent separate selector size. Use
  payload_bytes() for the actual combined live footprint.
* The byte count is UTF-8 length. Exact length is a domain restriction.
  Keep the ordinary Affixed rule when long or arbitrary names are valid.
  Dynamic roots can still use AffixPool.new. The sized helper is intended
  for generated metadata only.
