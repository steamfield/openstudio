"""Writes data/us-states-albers.json (the 50 states and DC) or data/us-counties-albers.json as SVG path data, for the map boards.

Usage: python3 plans/design/extract_us_states.py <us-atlas>/states-albers-10m.json
       python3 plans/design/extract_us_states.py <us-atlas>/counties-albers-10m.json
The input is us-atlas 3.0.1 (ISC, US Census Bureau cartographic boundaries), already projected
with Albers USA into a 975 by 610 box. Each arc is simplified once (Douglas-Peucker, 0.7 px)
so shared borders stay shared (counties at 1.2 px), then rounded to 0.1 px.
Output: {"State name": [fips, "path"]}, or for counties {"fips": ["County name", "path"]}.
"""
import json, os, sys

TOL = 0.7

def decode(topo):
    sx, sy = topo['transform']['scale']
    tx, ty = topo['transform']['translate']
    arcs = []
    for arc in topo['arcs']:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(simplify(pts))
    return arcs

def simplify(pts):
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1
        n = (dx * dx + dy * dy) ** 0.5
        best, at = 0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * px - dx * py + x2 * y1 - y2 * x1) / n if n else ((px - x1) ** 2 + (py - y1) ** 2) ** 0.5
            if d > best:
                best, at = d, i
        if best > TOL:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(pts, keep) if k]

def ring(arcs, idx):
    out = []
    for i in idx:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]
        out += a if not out else a[1:]
    return out

def path(arcs, geom):
    polys = geom['arcs'] if geom['type'] == 'MultiPolygon' else [geom['arcs']]
    d = []
    for poly in polys:
        for r in poly:
            pts = ring(arcs, r)
            if len(pts) < 4:
                continue
            d.append('M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in pts) + 'Z')
    return ''.join(d)

topo = json.load(open(sys.argv[1]))
kind = 'counties' if 'counties' in topo['objects'] else 'states'
if kind == 'counties':
    TOL = 1.2
arcs = decode(topo)
if kind == 'counties':
    out = {g['id']: [g['properties']['name'], path(arcs, g)] for g in topo['objects']['counties']['geometries']}
else:
    out = {g['properties']['name']: [g['id'], path(arcs, g)] for g in topo['objects']['states']['geometries']}
dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', f'us-{kind}-albers.json')
os.makedirs(os.path.dirname(dest), exist_ok=True)
json.dump(out, open(dest, 'w'), separators=(',', ':'), sort_keys=True)
print(f'{len(out)} shapes, {os.path.getsize(dest) // 1024} KB')
