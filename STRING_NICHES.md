# Optional strings and excluded values

Keep the ordinary presence bit by default. Request a niche only when the
representation can use a code that cannot denote a valid present value.

```blood
type Key = str where self.len == 2 && std.enc.is_lower_hex(self) && self != "00"

@derive(refine.BitPacked)
struct Tagged { value: Option<Key> }

@derive(refine.BitPacked)
struct Compact {
    @refine.BitPacked(niche)
    value: Option<Key>,
}
```

| Input | Tagged (9 bits) | Compact (8 bits) |
| --- | ---: | ---: |
| No key | 256 | 0 |
| `"01"` | 1 | 1 |
| `"ff"` | 255 | 255 |
| `"00"` | Forbidden by Key | Forbidden by Key |

The optional field inside a decoded record may be absent. That still gives
a successful outer result. A rejected word gives an outer None. In Tagged,
zero is invalid and 257 through 511 are noncanonical. In Compact every
byte has a meaning. With a separate packed word per row this drops storage
from two bytes to one. Dense storage saves one bit per row.

## Rules

* Use a named string refinement inside Option. Inferred fixed text,
  finite literal alternatives, inferred alphabets and explicit pattern
  storage are supported. Explicit prefix/bytes attributes remain for
  required fields. An explicit pattern can narrow the input, so use try_pack.
* For a literal exclusion, put one unconditional `self != "literal"`
  last in a conjunction, or use it alone with explicit pattern storage.
  The recognizer requires a printable, unescaped ASCII literal. It ignores exclusions in disjunctions. A complete literal choice rule
  may still have unused ordinal codes.
* The annotation first tries an encodable excluded spelling. It can also
  use a proven pattern gap. For fixed UTF-8 with at least one variable
  byte, it can reserve F5 followed by zero bytes.
  F5 is invalid because the first variable run begins on a character boundary.
  Only this exact word denotes absence. Other malformed strings are rejected.
* If no code is proven available, an explicit niche request fails during
  derivation. A full 64-bit payload cannot have a separate presence bit
  within one field. Never reuse a consumed field code as a record marker.
* The original rule is checked on restored values. Rebuild persistent data
  or pin and test its layout when changing refinements or storage attributes.
  Text domain metadata describes storage. Optional domains subtract a
  recognised, representable excluded spelling before adding absence.
  Arbitrary extra validation rules can reject further spellings.
