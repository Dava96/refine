# Infer fixed text storage from byte length and known positions

A ten-byte filename with a six-byte extension has four unknown bytes.
Blood exposes this fact through the byte length and suffix checks.

```blood
type Source = str where str.ends_with(self,".blood") && self.len == 10

@derive(refine.BitPacked)
struct File { name: Source }

test "the extension costs no bits per record" {
    let f = File { name: Source("main.blood") }
    assert File.packed_bits() == 32
    assert f.pack().unpack() is .Some(x) && x.name == "main.blood"
}
```

A fixed width lets Refine omit the offset for each row. For variable lengths, use
[Affixed](AFFIX.md) to keep the shared prefix and suffix once per pool.

## Which rules qualify?

Use a named string refinement with an exact decimal byte count written
as `self.len == N` or `str.len(self) == N`. In Blood 0.0.23 the equivalent
method call `self.len()` hides the expression from the derive.

The rule may join these terms with `&&` in any order.

| Term | Meaning |
| --- | --- |
| `str.starts_with(self,"src/")` | The first four bytes are constant. |
| `str.ends_with(self,".blood")` | The final six bytes are constant. |
| `str.matches_at(self,2,"-")` | Byte two is a hyphen, counting from zero. |

The derive intersects the fixed positions. Consistent overlaps are allowed,
so a three-byte string starting with `"ab"` and ending in `"bc"` must be `"abc"`
and has a payload width of 0 bits. Contradictions, out-of-range offsets, hidden
expressions, disjunctions and partial matches decline inference. A supported
trailing inequality can exclude a literal. Optional fields still use a
presence bit unless an explicit niche is selected.

The template supports up to 256 total bytes with at most eight variable
bytes per field. Constant literals are printable ASCII without escapes or
interpolation. The variable bytes may contain any valid UTF-8, including
NUL. A four-byte stem could be `"main"`, `"éé"` or `"🦊"`. Character count
alone cannot determine the required byte width. An explicit pattern or
bytes annotation takes precedence over inference.

```blood
type Reference = str where str.matches_at(self,2,"-") && str.len(self) == 7
@derive(refine.PackedWord)
struct Item { id: Reference }
```

The rule fixes only the hyphen in `"AB-1234"`. Refine stores the other six bytes in 48 bits. For a narrower format
such as `[A-Z]{2}-[0-9]{4}`, use an explicit pattern and check `try_pack()`.

## Encoding and validation

The [derive](src/derive.blood) constructs a [template](src/fixed.blood)
at compile time. Variable bytes occupy the low bits in encounter order,
little endian. Decoding restores constants before validating UTF-8 and
the original Blood predicate. A malformed sequence returns `.None`.
For an internal separator, each variable run must itself be valid UTF-8.
A one-byte run on each side of a hyphen gives exactly
128 × 128 legal spellings. The domain metadata counts each run separately.
