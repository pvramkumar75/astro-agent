"""Pack a 1900-2100 excerpt of NASA JPL's DE440s kernel into the app.

Usage: python tools/build_ephemeris.py path/to/de440s.bsp astroagent/data/de440_1900_2100.bin

Only developers need this; the packed file ships with the repository.
The first three Chebyshev coefficients of each component are stored as
float64 and the rest as float32, which keeps errors far below 1 mas.
"""
import json
import struct
import sys

# (target, center) pairs the app needs
WANTED = {(1, 0), (2, 0), (3, 0), (4, 0), (5, 0), (6, 0), (7, 0), (8, 0), (9, 0),
          (10, 0), (301, 3), (399, 3)}
HEAD = 3
SECONDS_PER_YEAR = 365.25 * 86400
START_ET = (1899.9 - 2000.0) * SECONDS_PER_YEAR
END_ET = (2101.1 - 2000.0) * SECONDS_PER_YEAR


def read_segments(buf):
    if buf[:7] != b"DAF/SPK" or buf[88:96] != b"LTL-IEEE":
        raise SystemExit("Not a little-endian SPK kernel")
    nd, ni = struct.unpack_from("<ii", buf, 8)
    record = struct.unpack_from("<i", buf, 76)[0]
    size = nd + (ni + 1) // 2
    while record:
        base = (record - 1) * 1024
        nxt, _, count = struct.unpack_from("<ddd", buf, base)
        for i in range(int(count)):
            off = base + 24 + i * size * 8
            ints = struct.unpack_from("<6i", buf, off + 16)
            target, center, _frame, dtype, start, end = ints
            yield target, center, dtype, start, end
        record = int(nxt)


def main(source, destination):
    buf = open(source, "rb").read()
    header, blobs, offset = [], [], 0
    for target, center, dtype, start, end in read_segments(buf):
        if (target, center) not in WANTED:
            continue
        if dtype != 2:
            raise SystemExit("Unexpected SPK data type %d" % dtype)
        init, intlen, rsize, n = struct.unpack_from("<4d", buf, (end - 4) * 8)
        rsize, n = int(rsize), int(n)
        ncoef = (rsize - 2) // 3
        first = max(0, int((START_ET - init) // intlen))
        last = min(n, int((END_ET - init) // intlen) + 1)
        chunk = bytearray()
        for rec in range(first, last):
            values = struct.unpack_from("<%dd" % rsize, buf, (start - 1 + rec * rsize) * 8)
            for axis in range(3):
                coeffs = values[2 + axis * ncoef: 2 + (axis + 1) * ncoef]
                chunk += struct.pack("<%dd" % HEAD, *coeffs[:HEAD])
                chunk += struct.pack("<%df" % (ncoef - HEAD), *coeffs[HEAD:])
        header.append({"target": target, "center": center,
                       "init": init + first * intlen, "intlen": intlen,
                       "ncoef": ncoef, "n": last - first, "offset": offset})
        offset += len(chunk)
        blobs.append(bytes(chunk))
    if len(header) != len(WANTED):
        raise SystemExit("Kernel is missing some bodies")
    head = json.dumps({"head": HEAD, "source": "NASA JPL DE440s", "segments": header}).encode()
    with open(destination, "wb") as out:
        out.write(b"AEPH1\n")
        out.write(struct.pack("<I", len(head)))
        out.write(head)
        for blob in blobs:
            out.write(blob)
    print("Wrote %s (%.1f MB)" % (destination, (10 + len(head) + offset) / 1e6))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
