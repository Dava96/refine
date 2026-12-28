# Refine 0.1.0 standalone benchmarks

Eight million five-flag records fit in 8 MB with Packed, down from 40 MB.
Building and scanning them took 8.30 ms instead of 21.07 ms on this machine.
For a terrain grid the Standard Blood tile already takes one byte. Packed tied it.
Dense saved 10 MiB on that grid and took 19.16 ms longer.

[Try the interactive benchmarks](https://dava96.github.io/refine/#bench). The size sliders select measured runs. Editing an individual shelf or label changes the diagram.

## Results

Each percentage compares the median with Standard Blood in the same workload.
Negative means less time or space. One MiB equals 1,048,576 bytes.

| Workload | Layout | Elapsed ms | Payload MiB | Peak RAM MiB |
|---|---|---:|---:|---:|
| Inventory | Standard Blood | 21.318 | 30.52 | 32.26 |
| Inventory | Packed | 16.893 (-20.8%) | 15.26 (-50.0%) | 16.95 (-47.5%) |
| Inventory | Dense | 22.814 (+7.0%) | 10.49 (-65.6%) | 12.15 (-62.3%) |
| Telemetry | Standard Blood | 44.428 | 46.51 | 48.00 |
| Telemetry | Packed | 41.220 (-7.2%) | 15.50 (-66.7%) | 17.20 (-64.2%) |
| Telemetry | Dense | 46.711 (+5.1%) | 14.53 (-68.8%) | 16.23 (-66.2%) |
| Flags | Standard Blood | 21.065 | 38.15 | 39.42 |
| Flags | Packed | 8.296 (-60.6%) | 7.63 (-80.0%) | 9.42 (-76.1%) |
| Flags | Dense | 15.792 (-25.0%) | 4.77 (-87.5%) | 6.46 (-83.6%) |
| Terrain | Standard Blood | 11.410 | 16.00 | 17.69 |
| Terrain | Packed | 11.418 (+0.1%) | 16.00 (+0.0%) | 17.69 (+0.0%) |
| Terrain | Dense | 30.566 (+167.9%) | 6.00 (-62.5%) | 7.69 (-56.5%) |
| Catalogue | Standard Blood | 42.613 | 9.54 | 24.60 |
| Catalogue | Packed | 47.407 (+11.3%) | 3.81 (-60.0%) | 5.52 (-77.5%) |
| Catalogue | Dense | 49.126 (+15.3%) | 2.38 (-75.0%) | 4.09 (-83.4%) |
| Logs | Standard Blood | 31.434 | 28.61 | 30.30 |
| Logs | Packed | 30.067 (-4.3%) | 19.07 (-33.3%) | 20.77 (-31.4%) |
| Logs | Dense | 41.205 (+31.1%) | 14.31 (-50.0%) | 15.96 (-47.3%) |

**Packed** puts each record in the smallest supported unsigned integer.
**Dense** stores the same codes back to back in 64-bit words. Test Dense if the unused bits add up. Telemetry packs 15 bits into
16, so Dense only saves one more bit per reading. Crossing word boundaries
also adds work to some reads and writes.

## Workloads

All three layouts generate the same deterministic inputs and check their
row counts, payload sizes and final query counts. Standard Blood keeps native Blood
records with the same numeric refinements. The catalogue uses validated
strings as its baseline. Each application fills a preallocated collection
one row at a time and scans it once.

| Workload | Rows | Bits per code | Task |
|---|---:|---:|---|
| Inventory | 8,000,000 | 11 | Count unpaused stock with fewer than ten units. |
| Telemetry | 8,128,512 | 15 | Count readings below 0 °C at ≤20% battery, off charge, with missing or offline links. The optional link explicitly opts into a niche. |
| Flags | 8,000,000 | 5 | Count active, opted-in, unbanned users who belong to staff or a pilot group. |
| Terrain | 16,777,216 | 3 | Start with grass, edit 262,144 distinct cells and count roads. This tests individual inserts and updates. Uniform grids can also use `Dense.repeat`. |
| Catalogue | 1,000,000 | 20 | Generate every `SKU-[0-9]{6}` once, validate it and count codes starting with `SKU-0`. |
| Logs | 5,000,000 | 24 | Count 5xx events with latency ≥500 ms, excluding retries. |

The numeric scans can use trusted projections because every code came
from packing valid records in that process. Terrain compares road codes.
For the catalogue, the benchmark explicitly uses the equivalent test
`raw < 100000` on the packed six-digit value. The timed path includes
`Sku(s.clone())` and packing. It never reconstructs strings. Workloads
that need the full text again should measure that cost separately.

## Optional features

[Compare the decoders](https://dava96.github.io/refine/#payback) at 104,000 reads per run. Both versions read the same input codes. Storage counts the input bytes. The executable includes the compiled constants.

| Workload | Decoder | Compile (ms) | Run (ms) | Compiler RAM (MiB) | Peak RAM (MiB) | Storage (KiB) | Executable (KiB) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Orders | Direct | 1096.131 | 4.431 | 281.22 | 1.80 | 101.56 | 128.04 |
| Orders | Table | 1196.862 | 1.431 | 284.21 | 1.85 | 101.56 | 121.36 |
| Routes | Direct | 1170.312 | 19.584 | 301.13 | 1.92 | 203.13 | 145.62 |
| Routes | Table | 1282.162 | 1.904 | 305.93 | 1.90 | 203.13 | 129.63 |

[Precomputation](PRECOMPUTE.md) took an estimated 34 runs per build to save time for order states and seven for routes. We used the median of seven clean builds and nine executions per decoder.

| Test | Format | Compile (ms) | Run (ms) | Peak RAM (MiB) | Storage (KiB) |
| --- | --- | ---: | ---: | ---: | ---: |
| 3,200,000 reports | Default | 1058.382 | 7.563 | 2.84 | 1171.88 |
| 3,200,000 reports | Niche | 1043.409 | 7.734 | 2.39 | 781.25 |
| 250,000 `.blood` files | Standard Blood | 768.616 | 7.069 | 7.43 | 2929.69 |
| 250,000 `.blood` files | Affixed | 891.421 | 17.501 | 5.96 | 2441.41 |
| 250,000 `.png` files | Standard Blood | 720.483 | 7.137 | 7.39 | 2441.41 |
| 250,000 `.png` files | Affixed | 848.467 | 17.581 | 5.97 | 2441.41 |

The [sensor test](https://dava96.github.io/refine/#options) counts missing reports in Dense storage. The Affixed version of the [path test](https://dava96.github.io/refine/#pathsDemo) restores each file name before it checks the first digit. The `.png` suffix takes four bytes, exactly the size of each offset. The pool reduced peak RAM but took longer to scan and build.

For sensors and paths, we used three clean builds and nine executions per version. We alternated the order of the two versions. The [raw measurements](https://dava96.github.io/refine/option_samples.csv) include all 408 observations.

## Reproduce the six baseline tests

- **Elapsed** covers process launch through exit, including the timing wrapper,
  data generation, validation, allocation, inserts, edits, scan and assertions.
  Compilation is excluded. Each trial runs a fresh executable.
- **Payload** counts the occupied array bytes, including record padding or
  rounding up to a final 64-bit word. The Standard Blood code for the catalogue counts the ten UTF-8
  bytes per value. This estimates fixed-width storage without file headers,
  serialization or compression. No disk I/O benchmark was performed.
- **Peak RAM** is GNU time's maximum resident set size for the executable,
  including string objects, runtime, allocator and resident spare capacity.
  The runner measures elapsed time and peak RAM together, then takes each
  median independently.
- **Environment** was AMD Ryzen 7 3700X, WSL2 Linux 5.15.146.1, Blood
  0.0.23 (`304e45c1`), `--opt 3`. Each binary ran once to warm up and
  nine times in shuffled rounds with seed 2301. All 162 timed results are
  included. Small timing differences can fall within run-to-run noise.

Run from the release repository with Python 3.10+, Blood on PATH and GNU
time at `/usr/bin/time` on Linux.

```sh
python3 benchmarks/release_bench.py --runs 9 --samples samples.csv > medians.csv
```

The runner creates an isolated temporary Blood workspace. Use
`--library /path/to/refine` to select another checkout.

[Runner and embedded Blood sources](benchmarks/release_bench.py) ·
[All trials](benchmarks/release_bench_samples.csv) ·
[Medians](benchmarks/release_bench.csv)
