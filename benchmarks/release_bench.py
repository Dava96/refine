"""Native end-to-end benchmarks. Requires Linux, Blood 0.0.23, Python 3.10+ and GNU time."""
import argparse
import csv
import random
import shutil
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

DEFAULT = Path(__file__).resolve().parents[2] / "refine"
if (Path(__file__).resolve().parents[1] / "src/dense.blood").is_file():
    DEFAULT = Path(__file__).resolve().parents[1]

INVENTORY = """namespace inventory

type Units = u16 where self <= 1000
@derive(Copy, refine.BitPacked)
struct Stock { units: Units, paused: bool }

fn sample(i: u64) -> Stock {
    let code = (i * 7919) % 2000
    Stock { units: Units((code % 1000).to_u16()), paused: code >= 1000 }
}
"""

TELEMETRY = """namespace sensors

type Celsius = i16 where self >= -40 && self <= 85
type Battery = u8 where self <= 100 && self % 5 == 0
@derive(Copy)
enum Link { Offline, Weak, Good }

@derive(Copy, refine.BitPacked)
struct Reading {
    temperature: Celsius,
    battery: Battery,
    @refine.BitPacked(niche)
    signal: Option<Link>,
    charging: bool,
}


fn sample(i: u64) -> Reading {
    let key = (i*7919)%21168
    let signal: Option<Link> = match (key/2646)%4 {
        0 => .None, 1 => .Some(.Offline), 2 => .Some(.Weak), _ => .Some(.Good)
    }
    Reading { temperature: Celsius((key%126).to_i16()-40),
        battery: Battery(((key/126)%21*5).to_u8()), signal, charging: key >= 10584 }
}
"""

FLAGS = """namespace flags
@derive(Copy,refine.BitPacked)
struct Flags { opted_in: bool, staff: bool, banned: bool, pilot: bool, active: bool }

fn sample(i: u64) -> Flags {
    let key = (i*19)%32
    Flags { opted_in: key&1 != 0, staff: key&2 != 0, banned: key&4 != 0,
            pilot: key&8 != 0, active: key&16 != 0 }
}
"""

TERRAIN = """namespace terrain

@derive(Copy)
enum Ground { Grass, Water, Rock, Sand, Snow, Road }

@derive(Copy, refine.BitPacked)
struct Tile { ground: Ground }


const CELLS: u64 = 16777216
const EDITS: u64 = 262144
fn change(i: u64) -> Tile {
    let ground: Ground = match i%5 {
        0 => .Water, 1 => .Rock, 2 => .Sand, 3 => .Snow, _ => .Road,
    }
    Tile { ground }
}
"""

CATALOGUE = """namespace bench
const FORMAT: Option<refine.Pattern> = refine.pattern("SKU-[0-9]{6}")
type Sku = str where refine.matches(self,FORMAT)
@derive(refine.BitPacked)
struct Product {
    @refine.BitPacked(pattern: "SKU-[0-9]{6}")
    sku: Sku,
}
const N: u64 = 1000000

@inline(never)
fn source(i: u64) -> str {
    let digits: [u8; 10] = [83,75,85,45,48,48,48,48,48,48]
    let x = (i * 7919) % N
    for j in 0u64..6 {
        digits[9-j] = (48+x%10).to_u8()
        x /= 10
    }
    if (try std.text.from_utf8_slice(digits[0..10])).ok() is .Some(s) { return s }
    assert false
    ""
}
"""

LOGS = """namespace bench
type Status = u16 where self >= 100 && self <= 599
type Latency = u16 where self <= 1000
type Shard = u8 where self <= 15
@derive(Copy,refine.BitPacked)
struct Event { status: Status, latency: Latency, shard: Shard, retry: bool }
fn sample(i: u64) -> Event {
    let x = (i*7919)%10000
    Event { status: Status((100+x%500).to_u16()), latency: Latency(((x*19)%1001).to_u16()),
            shard: Shard((x%16).to_u8()), retry: x%7 == 0 }
}
"""

def numeric(header,record,n,stride,bits,predicate,expected):
    """Each form performs the same query on freshly constructed rows."""
    for kind in ('plain','packed','dense'):
        entry=record if kind=='plain' else record+'.Packed'
        setup=f'Vec.with_capacity<{entry}>(N)'
        size=f'rows.len()*std.mem.size_of<{entry}>()'
        if kind=='plain':
            add='rows.push(sample(i))'
            scan=f'let total = 0u64\n    for x in rows {{ if {predicate} {{ total += 1 }} }}'
            payload=n*stride
        elif kind=='packed':
            add='rows.push(sample(i).pack())'
            scan=f'let total = {record}.count_trusted(rows.view_of()) {{ x => {predicate} }}'
            payload=n*next(size for size in (1,2,4,8) if bits<=8*size)
        else:
            setup=f'refine.Dense.new({record}.packed_bits(),N)'
            add='assert rows.push(sample(i).pack().raw())'
            size='rows.words().len()*8'
            scan=f'let total = rows.count() {{ raw => let x = {record}.project_trusted(raw); {predicate} }}'
            payload=((n*bits+63)//64)*8
        yield kind,n,payload,header+f"""
const N: u64 = {n}
pub fn main() {{
    assert {record}.packed_bits() == {bits}
    let rows = {setup}
    for i in 0u64..N {{ {add} }}
    assert rows.len() == N && {size} == {payload}
    {scan}
    assert total == {expected}
}}
"""


def tiles():
    for kind,entry in [('plain','Tile'),('packed','Tile.Packed'),('dense',None)]:
        payload=4096**2
        if entry:
            pack='.pack()' if kind=='packed' else ''
            setup=f'Vec.with_capacity<{entry}>(CELLS)'
            add=f'rows.push(grass{pack})'
            edit=f'rows[index] = change(i){pack}'
            check='row.raw() == road' if pack else 'row.ground is .Road'
            scan=f'let total = 0u64\n    for row in rows {{ if {check} {{ total += 1 }} }}'
            size=f'rows.len()*std.mem.size_of<{entry}>()'
        else:
            setup='refine.Dense.new(Tile.packed_bits(),CELLS)'
            add='assert rows.push(grass.pack().raw())'
            edit='assert rows.set(index,change(i).pack().raw())'
            scan='let total = rows.count() { raw => raw == road }'
            payload=payload*3//8
            size='rows.words().len()*8'
        yield kind,4096**2,payload,TERRAIN+f"""
pub fn main() {{
    let grass = Tile {{ ground: .Grass }}
    let road = Tile {{ ground: .Road }}.pack().raw()
    assert Tile.packed_bits() == 3 && road == 5
    let rows = {setup}
    for i in 0u64..CELLS {{ {add} }}
    assert rows.len() == CELLS && {size} == {payload}
    for i in 0u64..EDITS {{
        let index = (i*104729+21)%CELLS
        {edit}
    }}
    {scan}
    assert total == EDITS/5
}}
"""


def products():
    # The logical plain payload is fixed-length UTF-8. Actual string objects
    # and allocator state are included in the peak resident memory metric.
    for kind,setup,add,scan,size,payload in [
        ('plain','Vec.with_capacity<str>(N)','assert refine.matches(s,FORMAT); rows.push(move s)',
         'refine.count(rows.view_of()) { s => s.starts_with("SKU-0") }','rows.len()*10',10000000),
        ('packed','Vec.with_capacity<Product.Packed>(N)',
         'let p = Product { sku: Sku(s.clone()) }; rows.push(p.pack())',
         'refine.count(rows.view_of()) { p => p.raw() < 100000 }','rows.len()*std.mem.size_of<Product.Packed>()',4000000),
        ('dense','refine.Dense.new(Product.packed_bits(),N)',
         'let p = Product { sku: Sku(s.clone()) }; assert rows.push(p.pack().raw())',
         'rows.count() { raw => raw < 100000 }','rows.words().len()*8',2500000)]:
        yield kind,1000000,payload,CATALOGUE+f"""
pub fn main() {{
    assert Product.packed_bits() == 20
    let rows = {setup}
    for i in 0u64..N {{
        let s = source(i)
        {add}
    }}
    assert rows.len() == N && {size} == {payload}
    let total = {scan}
    assert total == 100000
}}
"""


def cases():
    requests=500*sum(100+x%500>=500 and x*19%1001>=500 and x%7!=0 for x in range(10000))
    suites={
        'inventory':numeric(INVENTORY,'Stock',8000000,4,11,'!x.paused && x.units < 10',40000),
        'telemetry':numeric(TELEMETRY,'Reading',21168*384,6,15,
            'x.temperature < 0 && x.battery <= 20 && !x.charging && (x.signal is .None || x.signal is .Some(.Offline))',40*5*2*384),
        'flags':numeric(FLAGS,'Flags',8000000,5,5,'x.active && x.opted_in && !x.banned && (x.staff || x.pilot)',750000),
        'terrain':tiles(),
        'catalogue':products(),
        'logs':numeric(LOGS,'Event',5000000,6,24,'x.status >= 500 && x.latency >= 500 && !x.retry',requests),
    }
    for scenario,items in suites.items():
        for layout,rows,payload,source in items:
            yield scenario,layout,rows,payload,source


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--library',type=Path,default=DEFAULT)
    cli.add_argument('--samples',type=Path)
    cli.add_argument('--runs',type=int,default=9)
    opts=cli.parse_args()
    if opts.runs<1 or opts.runs%2==0:
        cli.error('choose a positive odd number of runs')
    subprocess.run(['blood','version'],check=True,stdout=sys.stderr)
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        shutil.copytree(opts.library/'src',root/'refine/src')
        shutil.copy(opts.library/'package.blood',root/'refine')
        (root/'app/src').mkdir(parents=True)
        (root/'workspace.blood').write_text('Workspace { members: ["refine","app"] }')
        (root/'app/package.blood').write_text('Package {name:"app",src:"src",caps:[],deps:[Dep{name:"refine",source:.Path{path:"../refine"}}]}')
        binaries={}
        for name,kind,n,payload,src in cases():
            ns=src.split()[1]
            (root/'app/src/main.blood').write_text(src)
            exe=root/f'{name}-{kind}'
            subprocess.run(['blood','build',ns+'.main','--opt','3','-o',exe],cwd=root,stdout=sys.stderr,check=True)
            subprocess.run([exe],cwd=root,check=True)
            binaries[exe]=(name,kind,n,payload,[],[])
        shuffled=list(binaries)
        rng=random.Random(2301)
        raw=[]
        for run in range(opts.runs):
            rng.shuffle(shuffled)
            for exe in shuffled:
                name,kind,n,payload,rss,elapsed=binaries[exe]
                start=time.perf_counter_ns()
                p=subprocess.run(['/usr/bin/time','-f','%M',exe],cwd=root,capture_output=True,text=True,check=True)
                elapsed.append((time.perf_counter_ns()-start)/1e6)
                rss.append(int(p.stderr.strip()))
                raw.append([name,kind,run+1,n,payload,rss[-1],round(elapsed[-1],3)])
        out=csv.writer(sys.stdout,lineterminator='\n')
        out.writerow('scenario,layout,rows,payload_bytes,peak_kib,elapsed_ms,runs'.split(','))
        for name,kind,n,payload,rss,elapsed in binaries.values():
            out.writerow([name,kind,n,payload,statistics.median(rss),round(statistics.median(elapsed),3),opts.runs])
        if opts.samples:
            with opts.samples.open('w',newline='') as f:
                out=csv.writer(f,lineterminator='\n')
                out.writerow('scenario,layout,trial,rows,payload_bytes,peak_kib,elapsed_ms'.split(','))
                out.writerows(raw)


if __name__=='__main__':
    main()
