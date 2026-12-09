"""Builds the boards for RFC 08 maps (technical/08-maps.md) on the editor canvas.

Run with the canvas's project folder:
    python3 plans/design/build_map_boards.py plans/design/mocks
It loads build_spec_boards.py's helpers (shell, tabs, sections, fields, tiles, gallery, screens_page)
without rewriting that script's boards, so the map boards share the exact chrome of ChartType and
ColumnsRoles. The state shapes come from data/us-states-albers.json (extract_us_states.py).
Chart data is real: BLS Local Area Unemployment Statistics, 2024 annual averages (ALL24).
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
_MARK = "exec(_src[:_src.index('# ---------------------------------------------------------------- Refine')])"
_spec = open(os.path.join(HERE, 'build_spec_boards.py')).read()
assert _MARK in _spec, 'build_spec_boards.py no longer loads build_boards.py the way this script expects'
exec(compile(_spec.replace(_MARK, _MARK + '\n_write, write = write, (lambda name, html: None)', 1), 'build_spec_boards.py', 'exec'))
write = _write

# The mark's four colors (tokens.css, light). In chrome they color only chart-type thumbnails (DESIGN.md, Chart-type tile).
BRAND = ':root{--brand-bar:#3d6fe0;--brand-point:#e8a23a;--brand-arc:#d1458f;--brand-area:#0a9cb5}'
def map_page(title, desc, html, w, h):
    return page(title, desc, html, w=w, h=h).replace('body{margin:0}', 'body{margin:0}\n' + BRAND, 1)

def map_screens(name, title, desc, items, cols):
    """screens_page, with the brand colors the thumbnails need."""
    global write
    real = write
    out = {}
    write = lambda n, html: out.__setitem__(n, html)
    try:
        screens_page(name, title, desc, items, cols)
    finally:
        write = real
    write(name, out[name].replace('body{margin:0}', 'body{margin:0}\n' + BRAND, 1))

SEARCH = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"></path></svg>'

# ---------------------------------------------------------------- thumbnails, colored as ChartThumbnail.tsx colors them
FAMILY = {'bar': 'bar', 'sbar': 'bar', 'gbar': 'bar', 'split': 'bar', 'col': 'bar', 'scol': 'bar', 'gcol': 'bar', 'hist': 'bar', 'line': 'bar',
          'dot': 'point', 'lolli': 'point', 'range': 'point', 'scatter': 'point', 'pie': 'arc', 'donut': 'arc', 'area': 'area', 'sarea': 'area'}
GRAY = 'var(--line-control)'

def thumb(key, cls, dim=False):
    fam = FAMILY.get(key)
    col = GRAY if dim else (f'var(--brand-{fam})' if fam else 'currentColor')
    paint = f'stroke: {col}' if cls.startswith('s') else f'fill: {col}'
    return f'<svg viewBox="0 0 88 56" aria-hidden="true"><path class="{cls}" d="{thumbs[key]}" style="{paint}"></path></svg>'

# Choropleth: six neighboring regions in three strengths of the area color. Symbol map: an outline
# (a guide, in the tile's text color) with circles of three sizes.
REGIONS = ['M10 12L32 9L34 26L12 29Z', 'M32 9L56 7L54 24L34 26Z', 'M56 7L78 12L76 29L54 24Z',
           'M12 29L34 26L37 47L15 44Z', 'M34 26L54 24L58 43L37 47Z', 'M54 24L76 29L71 47L58 43Z']
STRENGTH = [100, 45, 70, 25, 100, 45]
def choro_thumb(dim=False):
    base = GRAY if dim else 'var(--brand-area)'
    return '<svg viewBox="0 0 88 56" aria-hidden="true">' + ''.join(
        f'<path d="{d}" style="fill: color-mix(in srgb, {base} {s}%, var(--canvas)); stroke: var(--canvas)" stroke-width="1.5"></path>' for d, s in zip(REGIONS, STRENGTH)) + '</svg>'
OUTLINE = 'M9 15L30 10L54 12L79 10L82 23L71 35L63 47L50 41L31 45L15 37Z'
def symbol_thumb(dim=False):
    dot = GRAY if dim else 'var(--brand-area)'
    guide = GRAY if dim else 'currentColor'
    circles = [(28, 24, 7), (52, 22, 4.5), (66, 30, 3), (44, 36, 3)]
    return f'<svg viewBox="0 0 88 56" aria-hidden="true"><path d="{OUTLINE}" style="fill: none; stroke: {guide}" stroke-width="1.5" stroke-linejoin="round"></path>' + ''.join(
        f'<circle cx="{x}" cy="{y}" r="{r}" style="fill: {dot}; stroke: var(--canvas)" stroke-width="1"></circle>' for x, y, r in circles) + '</svg>'

def ctile(name, svg, pressed=False, hint='', disabled=False, extra='', expanded=None):
    t = tile(name, 'table', 's', pressed=pressed, hint=hint, disabled=disabled, extra=extra)
    t = re.sub(r'<svg viewBox="0 0 88 56" aria-hidden="true">.*?</svg>', lambda m: svg, t, count=1, flags=re.S)
    if expanded is not None:
        t = t.replace('tabindex=', f'aria-haspopup="dialog" aria-expanded="{"true" if expanded else "false"}" tabindex=', 1)
    return t

MAP_GALLERY = [g for g in GALLERY if g[0] != 'Tables and maps'] + [('Tables and maps', [('Table', 'table', 's'), ('Choropleth map', 'choro', ''), ('Symbol map', 'symbol', '')])]
FOCUS = '; outline: 2px solid var(--accent); outline-offset: 2px'
PENDING = '; border-color: var(--line-strong); color: var(--ink)'

def map_gallery(from_group, pressed=None, dimmed=None, focus=None, pending=None, after=None):
    """Chart type groups from from_group down, map tiles included. after: markup placed at the end of the Tables and maps group (the popover)."""
    dimmed = dimmed or {}
    gs = MAP_GALLERY[[g for g, _ in MAP_GALLERY].index(from_group):]
    out = []
    for g, ts in gs:
        tl = []
        for n, k, c in ts:
            dim = n in dimmed
            svg = choro_thumb(dim) if k == 'choro' else symbol_thumb(dim) if k == 'symbol' else thumb(k, c, dim)
            ex = (FOCUS if n == focus else '') + (PENDING if n == pending else '')
            hint = dimmed.get(n, 'In use' if n == pressed else '')
            tl.append(ctile(n, svg, pressed=(n == pressed), hint=hint, disabled=dim, extra=ex,
                            expanded=(n == pending) if k in ('choro', 'symbol') else None))
        sec_ = group(g, tl)
        if after and g == 'Tables and maps':
            sec_ = sec_.replace('<section class="os-section" style="', '<section class="os-section" style="position: relative; ', 1)
            sec_ = sec_[:sec_.rindex('</section>')] + after + '\n        </section>'
        out.append(sec_)
    return '\n'.join(out)


# ---------------------------------------------------------------- data
FIPS = {'01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC', '12': 'FL', '13': 'GA', '15': 'HI', '16': 'ID',
        '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO',
        '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA',
        '44': 'RI', '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY'}
SHAPES = json.load(open(os.path.join(HERE, 'data', 'us-states-albers.json')))  # name: [fips, path]
assert sorted(FIPS[f] for f, _ in SHAPES.values()) == sorted(ALL24), 'every state and DC has a shape and a rate'
STATE_NAME = {FIPS[f]: n for n, (f, _) in SHAPES.items()}
CENSUS_REGION = {**{s: 'Northeast' for s in 'CT ME MA NH RI VT NJ NY PA'.split()}, **{s: 'Midwest' for s in 'IL IN MI OH WI IA KS MN MO NE ND SD'.split()},
                 **{s: 'South' for s in 'DE DC FL GA MD NC SC VA WV AL KY MS TN AR LA OK TX'.split()}, **{s: 'West' for s in 'AZ CO ID MT NV NM UT WY AK CA HI OR WA'.split()}}
_counties = None
def counties():
    """US counties: shapes from us-atlas, 2023 unemployment from County Health Rankings 2025 (BLS LAUS), and the
    places a name match leaves unmatched or ambiguous when the County column's suffixes are stripped (County, Parish,
    Borough, Census Area): mostly Virginia's independent cities, whose boundary names drop the word city."""
    global _counties
    if _counties:
        return _counties
    import csv
    shapes = json.load(open(os.path.join(HERE, 'data', 'us-counties-albers.json')))  # fips: [name, path]
    rows = list(csv.DictReader(open(os.path.join(HERE, 'data', 'county-unemployment-chr2025.csv'))))
    by_name = {}
    for f, (n, _) in shapes.items():
        by_name.setdefault((f[:2], n.lower()), []).append(f)
    norm = lambda n: re.sub(r' (county|parish|borough|census area|municipality|city and borough)$', '', n.lower())
    unmatched, ambiguous = [], []
    for r in rows:
        hits = by_name.get((r['fips'][:2], norm(r['county'])), [])
        if not hits:
            unmatched.append(r)
        elif len(hits) > 1:
            ambiguous.append((r, sorted(hits)))
    _counties = dict(shapes=shapes, rows=rows, unmatched=unmatched, ambiguous=ambiguous)
    return _counties

# ---------------------------------------------------------------- color
RAMP = ['#dbe6fa', '#a9c1f0', '#7198e3', '#3867d6', '#1c3f94']  # --seq-1 to --seq-5 in shell.css: the sample theme's sequential palette
DIVERGE = ['#3867d6', '#9db4ea', '#f1f1ee', '#efb08f', '#d9622b']  # --sample-1, --div-4, --div-3, --div-2, --sample-2
CATS = {'Northeast': 'var(--sample-1)', 'Midwest': 'var(--sample-2)', 'South': 'var(--sample-3)', 'West': 'var(--sample-4)'}
NO_DATA = '#e4e4e4'  # --chart-grid: a region with no value
LO, HI = min(ALL24.values()), max(ALL24.values())
VALS = sorted(ALL24.values())
MEDIAN = VALS[len(VALS) // 2]

def mix(pal, t):
    t = max(0.0, min(1.0, t)) * (len(pal) - 1)
    i = min(int(t), len(pal) - 2)
    f = t - i
    a, b = pal[i], pal[i + 1]
    return '#' + ''.join(f'{round(int(a[k:k + 2], 16) * (1 - f) + int(b[k:k + 2], 16) * f):02x}' for k in (1, 3, 5))

def quantiles(vals, n):
    v = sorted(vals)
    out = []
    for k in range(1, n):
        p = (len(v) - 1) * k / n
        i = int(p)
        out.append(round(v[i] + (v[min(i + 1, len(v) - 1)] - v[i]) * (p - i), 1))
    return out

class Scale:
    """The Refine scale model drawn on the board: continuous, stepped (breaks), diverging (midpoint) or categories."""
    def __init__(self, kind='continuous', breaks=(), mid=None, lo=LO, hi=HI, pal=RAMP):
        self.kind, self.breaks, self.mid, self.lo, self.hi, self.pal = kind, list(breaks), mid, lo, hi, pal
    def color(self, v):
        if self.kind == 'stepped':
            k = sum(v >= b for b in self.breaks)
            return mix(self.pal, k / len(self.breaks))
        if self.kind == 'diverging':
            t = 0.5 * (v - self.lo) / (self.mid - self.lo) if v < self.mid else 0.5 + 0.5 * (v - self.mid) / (self.hi - self.mid)
            return mix(self.pal, t)
        return mix(self.pal, (v - self.lo) / (self.hi - self.lo))

SEQ = Scale()
QUANT = Scale('stepped', quantiles(VALS, 5))
CUSTOM = Scale('stepped', [3.0, 4.0, 5.0])
DIV = Scale('diverging', mid=4.0, pal=DIVERGE)
DIV_OUT = Scale('diverging', mid=8.0, pal=DIVERGE)

# ---------------------------------------------------------------- the chart on the desk (the chart's font and colors)
def legend_svg(scale, W=VAL_W, ticks=(2, 3, 4, 5)):
    out = [f'<svg viewBox="0 0 {W} 40" aria-hidden="true" style="width: 100%; height: auto; display: block; {CF}">']
    if scale is None:
        return ''
    if scale == 'cats':
        return '<div style="display: flex; justify-content: flex-end; gap: 4px 14px; font-size: 12px; line-height: 16px; color: var(--chart-ink-2)">' + ''.join(
            f'<span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 10px; height: 10px; background: {c}"></span>{n}</span>' for n, c in CATS.items()) + '</div>'
    lw, lx = 240, W - 240 - 12
    lo, hi = (scale.lo, scale.hi) if isinstance(scale, Scale) else (LO, HI)
    x = lambda v: lx + (v - lo) / (hi - lo) * lw
    if scale.kind == 'stepped':
        edges = [lo] + scale.breaks + [hi]
        n = len(edges) - 1
        bw = lw / n
        for i in range(n):
            out.append(f'<rect x="{lx + i * bw:.1f}" y="10" width="{bw:.1f}" height="10" fill="{mix(scale.pal, i / (n - 1))}"></rect>')
        for i, b in enumerate(scale.breaks):
            out.append(f'<text x="{lx + (i + 1) * bw:.1f}" y="34" font-size="11" text-anchor="middle" style="fill: var(--chart-muted)">{b:.1f}%</text>')
    else:
        stops = ''.join(f'<stop offset="{(v - lo) / (hi - lo):.3f}" stop-color="{scale.color(v)}"></stop>' for v in [lo + (hi - lo) * k / 20 for k in range(21)])
        gid = f'ramp-{scale.kind}-{scale.mid or 0:.0f}-{hi:.0f}'
        out.append(f'<defs><linearGradient id="{gid}">{stops}</linearGradient></defs><rect x="{lx}" y="10" width="{lw}" height="10" fill="url(#{gid})"></rect>')
        for v in ticks:
            out.append(f'<line x1="{x(v):.1f}" y1="10" x2="{x(v):.1f}" y2="24" stroke-width="1" style="stroke: var(--chart-ink)"></line><text x="{x(v):.1f}" y="35" font-size="11" text-anchor="middle" style="fill: var(--chart-muted)">{v}%</text>')
    out.append('</svg>')
    return ''.join(out)

def states_svg(fill, label, W=VAL_W):
    paths = ''.join(f'<path d="{d}" fill="{fill(FIPS[f])}"></path>' for n, (f, d) in sorted(SHAPES.items()))
    return f'<svg viewBox="0 0 975 610" role="img" aria-label="{label}" style="width: 100%; height: auto; display: block"><g stroke="#ffffff" stroke-width="1" stroke-linejoin="round">{paths}</g></svg>'

def counties_svg(fill, label):
    c = counties()
    paths = ''.join(f'<path d="{d}" fill="{fill(f)}"></path>' for f, (n, d) in c['shapes'].items())
    borders = ''.join(f'<path d="{d}"></path>' for n, (f, d) in SHAPES.items())
    return f'<svg viewBox="0 0 975 610" role="img" aria-label="{label}" style="width: 100%; height: auto; display: block"><g stroke="#ffffff" stroke-width="0.4" stroke-linejoin="round">{paths}</g><g fill="none" stroke="#ffffff" stroke-width="1.4">{borders}</g></svg>'

MAP_TITLE = 'Unemployment was highest in Nevada in 2024'
MAP_SUB = 'Annual average unemployment rate in 2024, percent'
def state_map(scale=SEQ, fill=None, title=MAP_TITLE, sub=MAP_SUB, label=None, legend=True):
    fill = fill or (lambda s: scale.color(ALL24[s]))
    label = label or 'Choropleth map of the 50 states and DC shaded by 2024 unemployment rate, from 1.8% in South Dakota to 5.4% in Nevada.'
    return article(title, sub, (legend_svg(scale) if legend else '') + states_svg(fill, label), st_src)

map_paper = state_map()
cols_paper = article('Unemployment in every state, 2024', 'Annual average unemployment rate, percent',
                     re.sub(r'fill="(var\(--sample-\d\)|#[0-9a-f]{6})"', 'fill="var(--sample-1)"', cols51_svg('Column chart of 51 states by 2024 unemployment rate, highest first: Nevada 5.4%.')), st_src)
# Country, GDP: World Bank, GDP in current US dollars, 2024, trillions, rounded.
GDP = [('United States', 29.2), ('China', 18.7), ('Germany', 4.7), ('Japan', 4.0), ('India', 3.9), ('United Kingdom', 3.6), ('France', 3.2), ('Italy', 2.4), ('Canada', 2.2), ('Brazil', 2.2)]
gdp_paper = article('The ten largest economies, 2024', 'Gross domestic product, trillions of US dollars',
                    hbars_svg(GDP, 'Bar chart of GDP for ten countries, United States first at 29.2 trillion dollars.', colors={n: 'var(--sample-1)' for n, _ in GDP}, vmax=32, fmt=lambda v: f'${v:.1f}tn'),
                    'Source: World Bank, GDP in current US dollars')

def months_svg(W=VAL_W, H=268):
    l, r, t, b = 30, 132, 10, 22
    pw, ph = W - l - r, H - t - b
    x = lambda i: l + pw * i / 11
    y = lambda v: t + ph * (1 - (v - 3.5) / 2.5)
    out = ['<g style="stroke: var(--chart-grid)">' + ''.join(f'<line x1="{l}" y1="{y(v):.1f}" x2="{W - r + 8}" y2="{y(v):.1f}"></line>' for v in (4, 5, 6)) + '</g>']
    out.append('<g font-size="11" style="fill: var(--chart-muted)">' + ''.join(f'<text x="0" y="{y(v) + 4:.1f}">{v}%</text>' for v in (4, 5, 6)) + '</g>')
    last = -99
    for i, (n, ab, reg, r24, r23, m) in enumerate(sorted(STATES, key=lambda s: -s[5][-1])):
        c = ['var(--sample-1)', 'var(--sample-2)', 'var(--sample-3)', 'var(--sample-4)', 'var(--sample-5)', '#6d597a', '#4c956c', '#e07a5f', '#3d5a80'][i]
        out.append(f'<polyline points="{" ".join(f"{x(k):.1f},{y(v):.1f}" for k, v in enumerate(m))}" fill="none" stroke-width="2" style="stroke: {c}"></polyline>')
        yy = max(y(m[-1]) + 4, last + 12)
        last = yy
        out.append(f'<text x="{W - r + 12}" y="{yy:.1f}" font-size="11" style="fill: var(--chart-ink)">{n}</text>')
    out.append(f'<line x1="{l}" y1="{t + ph:.1f}" x2="{W - r + 8}" y2="{t + ph:.1f}" style="stroke: var(--chart-ink)"></line>')
    out.append('<g font-size="11" text-anchor="middle" style="fill: var(--chart-muted)">' + ''.join(f'<text x="{x(k):.1f}" y="{H - 6}">{mn}</text>' for k, mn in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()) if k % 2 == 0) + '</g>')
    return _svg(W, H, 'Line chart of the monthly 2024 unemployment rate in nine states, one column per state.', ''.join(out))
wide_paper = article('Monthly unemployment in nine places, 2024', 'Unemployment rate, percent; one column per place', months_svg(), st_src)
one_col_paper = article('Highest unemployment, 2024', 'Nine states, names only', state_table([('state', 'State', 'left')]), st_src)

# ---------------------------------------------------------------- notices: blocks (warning title), warns (quiet, ink title), failed (danger)
def notice(kind, title, body='', actions='', style=''):
    cls = {'blocks': 'os-notice os-notice-warning', 'warns': 'os-notice', 'failed': 'os-notice os-notice-danger'}[kind]
    icon = WARN if kind != 'warns' else ''
    b = f'\n              <p>{body}</p>' if body else ''
    a = f'\n              <div style="display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-top: var(--space-2)">{actions}</div>' if actions else ''
    st = f' style="{style}"' if style else ''
    role = 'alert' if kind == 'failed' else 'status'
    return f'''            <div class="{cls}" role="{role}"{st}>
              <p class="os-notice-title">{icon}{title}</p>{b}{a}
            </div>'''
BTN = lambda t, cls='': f'<button class="os-btn{(" " + cls) if cls else ""}" type="button">{t}</button>'

# ---------------------------------------------------------------- the geography picker
# RFC 08 catalog.ts: the four bundled sets, their source line and what a row may hold, in the author's words (ISO and
# FIPS codes are "country codes" and "Census codes"); an upload is GeoJSON or TopoJSON up to 10 MB.
SETS = [('World countries', 'Natural Earth', 'Country names or codes'),
        ('US states', 'US Census Bureau', 'State names, postal codes or Census codes'),
        ('US counties', 'US Census Bureau', 'Census codes, or county and state names'),
        ('Europe countries', 'Natural Earth', 'Country names or codes')]
ROW = 'display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; column-gap: var(--space-3); width: 100%; min-height: 44px; padding: 6px var(--space-3); border: 0; background: none; color: var(--ink-2); font: inherit; text-align: left; cursor: pointer'
ON = '; background: var(--panel); color: var(--ink)'  # focused or selected: a panel fill and ink text, no leading rule
DOTS = '<span aria-hidden="true" style="display: inline-flex; gap: 3px; margin-right: 6px">' + '<span style="width: 4px; height: 4px; background: currentColor"></span>' * 3 + '</span>'
# How many of the author's places each set matches, from loadNamesIndex before any set loads (the same counts rank the sets).
STATE_HINTS = {'World countries': '1 of 51 match', 'US states': '51 of 51 match', 'US counties': 'None match', 'Europe countries': 'None match'}

def set_row(name, source, keys, hint='', selected=False, loading=False, focused=False):
    """A set: its name and how many of the author's places it matches; under it what a row may hold and the source.
    The selected set, the one the primary button uses, takes the panel fill, weight 600 and a check."""
    chk = ic('check', 'width: 12px; height: 12px') if selected else ''
    if loading:
        end = f'<span role="status" style="display: inline-flex; align-items: center; {META}">{DOTS}Loading</span>'
    else:
        faint = not hint or hint.startswith(('None', 'No '))
        end = f'<span style="display: inline-flex; align-items: center; gap: 4px; {META}; color: {"var(--muted)" if faint else "var(--ink)"}">{chk}{hint}</span>'
    return f'''              <div role="option" aria-selected="{"true" if selected else "false"}" tabindex="-1" style="{ROW}{ON if selected or focused else ''}">
                <span style="font-weight: {600 if selected else 400}; font-size: 13px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span>{end}
                <span style="grid-column: 1 / -1; {META}">{keys}. Source: {source}</span>
              </div>'''

UPLOAD_ROW = f'''            <button type="button" style="{ROW}">
              <span style="color: var(--ink); font-weight: 500; font-size: 13px; line-height: 18px">Upload boundaries</span><span style="{META}">Opens a file</span>
              <span style="grid-column: 1 / -1; {META}">GeoJSON or TopoJSON, up to 10 MB</span>
            </button>'''
def picker_list(selected='US states', loading=None, hints=None, upload=True, focused=None):
    hints = STATE_HINTS if hints is None else hints
    rows = '\n'.join(set_row(n, s, k, hint=hints.get(n, ''), selected=(n == selected), loading=(n == loading), focused=(n == focused)) for n, s, k in SETS)
    return f'''            <label class="os-input-wrap">{SEARCH}<input class="os-input" type="search" placeholder="Search geographies" aria-label="Search geographies" aria-controls="geo-list"></label>
            <div id="geo-list" role="listbox" aria-label="Geographies" style="display: flex; flex-direction: column; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)">
{rows}
            </div>''' + ('\n' + UPLOAD_ROW if upload else '')

def lead(col):
    return f'            <p>Counts are places matched from your <b style="font-weight: 600; color: var(--ink)">{col}</b> column.</p>' if col else ''
FAILED = notice('failed', 'The US states boundaries could not be loaded.', 'Check the connection and try again. The chart has not changed.', BTN('Try again'))

def pick_foot(primary, why='', disabled=False):
    """Cancel, then the one primary button, which applies the selected set; a disabled primary says why beside it."""
    w = f'<span style="margin-right: auto; align-self: center; {META}">{why}</span>' if why else ''
    return f'{w}{BTN("Cancel")}<button class="os-btn os-btn-primary" type="button"{" disabled" if disabled else ""}>{primary}</button>'

def geo_dialog(body_extra='', loading=None, selected='US states', col='State', hints=None, primary=None, why='', disabled=False, focused=None):
    body = '\n'.join(x for x in [lead(col), body_extra, picker_list(selected=selected, loading=loading, hints=hints, focused=focused)] if x)
    if loading:
        primary, disabled = f'Loading {loading}', True
    return dialog('Choose a geography for the map', body, pick_foot(primary or f'Use {selected}', why, disabled), width=480)

# The data checks the picker runs on a chosen set before it closes (RFC 08 Data checks).
NO_PLACE = notice('blocks', 'No column matches US states.', 'No column holds state names or codes. Choose the column with your places, or another set below.',
                  f'<span class="os-field-label" style="margin-right: var(--space-1)">Places are in</span>{selbtn("Places are in", "Choose a column", style="width: 180px")}')
OTHER_GEO = notice('blocks', 'Country looks like World countries, not US states.', 'It matches 10 of 10 rows in World countries and none in US states.', BTN('Use World countries'))
HEADERS = notice('blocks', '9 column headers are places, such as Nevada and District of Columbia.', 'A map needs one row per place: stack those columns.', BTN('Stack the place columns in Data'))
GDP_HINTS = {'World countries': '10 of 10 match', 'US states': 'None match', 'US counties': 'None match', 'Europe countries': '4 of 10 match'}

# The popover (variant B, not chosen): the same list, anchored under the Choropleth tile in the tab.
geo_popover = f'''
          <div class="os-popover" role="dialog" aria-label="Choose a geography for the map" style="position: absolute; left: var(--space-3); right: var(--space-3); top: calc(100% - var(--space-2)); z-index: 3; display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-2) 0 0">
            <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: 0 var(--space-2)">
{picker_list()}
            </div>
            <div style="display: flex; justify-content: flex-end; gap: var(--space-2); padding: var(--space-2); border-top: 1px solid var(--line)">{pick_foot('Use US states')}</div>
          </div>'''

# ---------------------------------------------------------------- the Chart type tab around them
def roles(kind='bars', labels='State', values='Rate', summary='51 of 51 places matched in US states.'):
    if kind == 'map':
        inner = f'''{field("Places", selbtn("Places", labels))}
{field("Value", selbtn("Value", values))}
            <p style="margin: 0; display: flex; align-items: center; gap: var(--space-1); color: var(--ink-2); font: 500 11px/14px var(--font-sans)">{ic("check", "width: 12px; height: 12px")}{summary}</p>''' if summary else \
                f'''{field("Places", selbtn("Places", labels))}
{field("Value", selbtn("Value", values))}'''
    elif kind == 'one':
        inner = f'''{field("Labels", selbtn("Labels", labels))}
{field("Values", selbtn("Values", "None"))}'''
    else:
        inner = f'''{field("Labels", selbtn("Labels", labels))}
{field("Values", selbtn("Values", values), help_="Choose several columns to draw one series for each.")}
{field("Group by", selbtn("Group by", "None"))}'''
    return cols_block(inner)

def ct(paper, inspector, title='Unemployment by state', **kw):
    return vis_screen(paper, inspector, 'Chart type', title=title, **kw)

STATE_DIM = {'Scatter': 'Needs two numeric columns'}
FEW = 'Needs a place column and a value column'  # too-few-columns, shortened from the RFC's sentence to the gallery's 'Needs ...' form
ONE_DIM = {'Choropleth map': FEW, 'Symbol map': FEW, 'Scatter': 'Needs two numeric columns', 'Histogram': 'Needs one numeric column'}
pick = lambda **kw: map_gallery('Distribution', dimmed=STATE_DIM, pending='Choropleth map', **kw)
year_cols = roles(labels='Year')
month_cols = cols_block(f'''{field("Labels", selbtn("Labels", "Month"))}
{field("Values", selbtn("Values", "Nevada, District of Columbia and 7 more"))}
{field("Group by", selbtn("Group by", "None"))}''')

# A saved map opened while its boundaries cannot be loaded: the RenderError layout, in place of the preview.
unattached = f'''<div style="min-height: 440px; display: flex; flex-direction: column; justify-content: center; gap: var(--space-3); padding: var(--space-6)">
{notice('failed', 'The US states boundaries could not be loaded.', 'Check the connection and try again. Your data and settings are kept, and you can keep editing.')}
          <div style="display: flex; flex-wrap: wrap; gap: var(--space-2)">{BTN('Try again')}</div>
        </div>'''

geo_items = [
    ('1. Tables and maps on State, Rate: three tiles; focus on Choropleth map',
     ct(cols_paper, [roles(), map_gallery('Distribution', dimmed=STATE_DIM, focus='Choropleth map')])),
    ('1. too-few-columns: one column, so both map tiles dim with the check’s sentence',
     ct(one_col_paper, [roles('one'), map_gallery('Distribution', dimmed=ONE_DIM, focus='Choropleth map')], title='States')),
    ('2. The picker (chosen): US states preselected by its match count; Use US states applies it',
     ct(cols_paper, [roles(), pick()]), {'overlay': geo_dialog()}),
    ('2. Not chosen: the same list in a popover under the tile',
     ct(cols_paper, [map_gallery('Correlation', dimmed=STATE_DIM, pending='Choropleth map', after=geo_popover)])),
    ('3. US states loading after the pick; the chart has not changed yet',
     ct(cols_paper, [roles(), pick()]), {'overlay': geo_dialog(loading='US states')}),
    ('3. US states failed to load: the notice and Try again',
     ct(cols_paper, [roles(), pick()]), {'overlay': geo_dialog(body_extra=FAILED)}),
    ('4. no-place-column: US states picked on Year, Rate; the dialog stays open',
     ct(CHART, [year_cols, pick()], title='Unemployment rate'), {'overlay': geo_dialog(body_extra=NO_PLACE, col=None, hints={}, disabled=True, why='Choose the place column first.')}),
    ('4. other-geography: US states picked on Country, GDP',
     ct(gdp_paper, [roles(labels='Country', values='GDP'), pick()], title='Largest economies'), {'overlay': geo_dialog(body_extra=OTHER_GEO, col='Country', hints=GDP_HINTS, disabled=True, why='No place matches US states.')}),
    ('4. places-in-headers: one column per state',
     ct(wide_paper, [month_cols, pick()], title='Unemployment by month'), {'overlay': geo_dialog(body_extra=HEADERS, col=None, hints={}, disabled=True, why='Stack the place columns first.')}),
    ('5. US states picked: the map drawn, Places and Value, every place matched',
     ct(map_paper, [roles('map'), map_gallery('Distribution', dimmed=STATE_DIM, pressed='Choropleth map')])),
    ('5. A saved map opened while its boundaries cannot load',
     ct(unattached, [roles('map', summary=''), map_gallery('Distribution', dimmed=STATE_DIM, pressed='Choropleth map')])),
]
map_screens('MapGeography', 'Chart type, map tiles, the geography picker and its data checks',
            'RFC 08 maps, how an author starts a map: the Tables and maps group with Table, Choropleth map and Symbol map; the tiles dimmed only when the table has one column; the geography picker as a dialog (chosen) and as a popover (not chosen); a set loading and failing to load; the data checks a pick can raise, shown in the dialog before it closes; the choropleth drawn from State, Rate with its match summary; and a saved map whose boundaries cannot load.',
            geo_items, cols=4)

# ---------------------------------------------------------------- Refine: Geography and Match
def refine(paper, sections, title='Unemployment by state'):
    return vis_screen(paper, sections, 'Refine', title=title)

def geo_sec(set_='US states', source='US Census Bureau', match=(('Places', 'State'),), meta='', open_=True):
    rows = [field('Map of', f'<div style="display: flex; align-items: center; gap: var(--space-2)"><span style="flex: 1 1 auto; color: var(--ink)">{set_}</span>{BTN("Change")}</div>', help_=f'Source: {source}')]
    rows += [field(lab, selbtn(lab, val)) for lab, val in match]
    return sec('Geography', '\n'.join(rows), meta=meta or set_, open_=open_)

GROUP_H = 'margin: var(--space-2) 0 0; display: flex; justify-content: space-between; font: 600 12px/16px var(--font-sans); color: var(--ink)'
ITEM = 'display: grid; gap: 6px; padding: var(--space-2) 0; border-top: 1px solid var(--line)'
def group_head(name, count):
    return f'            <h3 style="{GROUP_H}">{name}<span style="{META}; font-weight: 500">{count}</span></h3>'
def place_head(name, meta):
    return f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2)"><span style="color: var(--ink); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span><span style="{META}; flex: none">{meta}</span></div>'
CARET_IN = 'position: absolute; top: 0; right: 0; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; color: var(--muted); pointer-events: none'
def region_picker(place, value='Choose a region', open_=None):
    """The editor's Combobox (ui/Combobox.tsx): a text input with a caret whose list filters as the author types,
    then Leave off, which runs map.ignorePlace for this one place."""
    trig = (f'<span style="position: relative; flex: 1 1 auto; min-width: 0"><input class="os-input" type="text" role="combobox" aria-expanded="{"true" if open_ else "false"}" aria-label="Region for {place}" placeholder="{value}"'
            f'{f" value={chr(34)}{open_[0]}{chr(34)}" if open_ else ""} style="padding-right: 28px; border-color: {"var(--line-strong)" if open_ else "var(--line-control)"}"><span style="{CARET_IN}">{CARET}</span></span>')
    pop = ''
    if open_:
        q, opts = open_
        pop = f'''
                <div class="os-popover" style="position: absolute; left: 0; right: 0; top: 100%; z-index: 3; margin-top: 2px">
                  <div role="listbox" aria-label="Regions" style="display: flex; flex-direction: column; padding: 4px 0">''' + ''.join(
            f'<div role="option" aria-selected="false" style="display: flex; justify-content: space-between; gap: var(--space-2); padding: 5px 10px{ON if i == 0 else ""}"><span>{o}</span><span style="{META}">{m}</span></div>' for i, (o, m) in enumerate(opts)) + f'''</div>
                  <p role="status" style="margin: 0; padding: 6px 10px; border-top: 1px solid var(--line); {META}">{len(opts)} regions match “{q}”</p>
                </div>'''
    return f'<div style="position: relative; display: flex; gap: var(--space-2)">{trig}<button class="os-btn" type="button" aria-label="Leave {place} off the map">Leave off</button>{pop}</div>'
def unmatched(place, rows='1 row', open_=None):
    return f'            <div style="{ITEM}">{place_head(place, rows)}{region_picker(place, open_=open_)}</div>'
CHOICE = 'display: flex; justify-content: space-between; align-items: center; width: 100%; padding: 0 10px'
def ambiguous(place, cands, rows='1 row'):
    """A place that matches several regions: one button per candidate with its name and kind, its code muted at the end."""
    btns = ''.join(f'<button class="os-btn" type="button" style="{CHOICE}"><span>Use {c.rsplit(", ", 1)[0]}</span><span style="{META}; font-family: var(--font-mono)">{c.rsplit(", ", 1)[1]}</span></button>' for c in cands)
    return f'            <div style="{ITEM}">{place_head(place, rows)}<div style="display: grid; gap: var(--space-1)">{btns}</div></div>'
def duplicate(place, vals):
    return (f'            <div style="{ITEM}">{place_head(f"{len(vals)} rows for {place}", " and ".join(vals))}<div style="display: flex; gap: var(--space-2)">{BTN("Sum")}{BTN("Average")}</div>'
            f'<p class="os-field-help">The map shows the last row until you choose. Either adds a step in Data that you can remove.</p></div>')
def leave_all(n):
    """The bulk action: after the list it acts on, apart from the per-place buttons, saying how to undo it."""
    return (f'            <div style="display: grid; gap: var(--space-1); padding-top: var(--space-2); border-top: 1px solid var(--line)">'
            f'<button class="os-btn" type="button" style="justify-self: start">Leave all {n} off the map</button>'
            f'<p class="os-field-help">Each one can be put back from Left off the map.</p></div>')
def summary(text, quiet=True):
    ic_ = ic('check', 'width: 12px; height: 12px') if quiet else ''
    return f'            <p style="margin: 0; display: flex; align-items: center; gap: var(--space-1); color: var(--ink-2)">{ic_}{text}</p>'
PARTLY_BODY = 'The rest are gray on the map. Choose a region for each, or leave it off the map.'
closed_color = closed('Color', 'Continuous')
closed_readers = closed('Readers', 'Tooltips and legend')

# 48 of 50: the lower 48 states, plus a "Washington DC" row and a "United States" total row; Texas twice.
LOWER48 = {s: v for s, v in ALL24.items() if s not in ('AK', 'HI', 'DC')}
partly_paper = state_map(fill=lambda s: SEQ.color(LOWER48[s]) if s in LOWER48 else NO_DATA,
                         label='Choropleth map of the lower 48 states by 2024 unemployment rate; Alaska, Hawaii and DC have no value and are gray.')
# The open region picker is on the report's last place, so it drops over the bulk button and the closed sections below,
# never over another place's heading (it used to cover "2 rows for Texas").
TX = f'{ALL24["TX"]:.1f}'
partly = [geo_sec(), sec('Match', '\n'.join([
    notice('warns', '48 of 50 places matched.', PARTLY_BODY),
    group_head('Several rows', '1'),
    duplicate('Texas', [TX, TX]),
    group_head('Not matched', '2'),
    unmatched('United States'),
    unmatched('Washington DC', open_=('Washington', [('District of Columbia', 'US state'), ('Washington', 'US state')])),
    leave_all(2)]), meta='48 of 50'), closed_color, closed_readers]

all_matched = [geo_sec(), sec('Match', summary('All 51 places matched.'), meta='51 of 51'), closed_color, closed_readers]

def county_screens():
    c = counties()
    bad = {r['fips'] for r in c['unmatched']} | {r['fips'] for r, _ in c['ambiguous']}
    rate = {r['fips']: float(r['rate']) for r in c['rows']}
    cs = Scale(lo=2.0, hi=8.0)
    fill = lambda f: NO_DATA if (f in bad or f not in rate) else cs.color(rate[f])
    total = len(c['rows'])
    ok = total - len(c['unmatched']) - len(c['ambiguous'])
    st = lambda ab: STATE_NAME[ab]
    paper = article('Unemployment by county, 2023', 'Annual average unemployment rate, percent',
                    legend_svg(cs, ticks=(2, 4, 6, 8)) + counties_svg(fill, f'Choropleth map of {ok:,} US counties by 2023 unemployment rate; {total - ok} places not yet matched are gray.'),
                    'Source: County Health Rankings 2025, from BLS Local Area Unemployment Statistics')
    names = {f: n for f, (n, _) in c['shapes'].items()}
    amb = [ambiguous(f"{r['county']}, {st(r['state'])}", [f"{names[h]} {'city' if int(h[2:]) >= 500 else 'County'}, {h}" for h in hits]) for r, hits in c['ambiguous'][:1]]
    un = [unmatched(f"{r['county']}, {st(r['state'])}") for r in c['unmatched'][:3]]
    report = [notice('warns', f'{ok:,} of {total:,} places matched.', PARTLY_BODY),
              group_head('Matches two regions', str(len(c['ambiguous']))), *amb,
              f'            <button class="os-btn-text" type="button" style="justify-self: start">Show {len(c["ambiguous"]) - 1} more</button>',
              group_head('Not matched', str(len(c['unmatched']))),
              f'            <label class="os-input-wrap">{SEARCH}<input class="os-input" type="search" placeholder="Find a place" aria-label="Find a place that is not matched"></label>',
              *un,
              f'            <button class="os-btn-text" type="button" style="justify-self: start">Show {len(c["unmatched"]) - 3} more</button>',
              leave_all(len(c['unmatched']))]
    long_ = [geo_sec('US counties', match=(('County', 'County'), ('State', 'State')), meta='US counties, by County and State', open_=False), sec('Match', '\n'.join(report), meta=f'{ok:,} of {total:,}'), closed_color, closed_readers]
    gray = counties_svg(lambda f: NO_DATA, 'US counties with no values drawn: the places cannot be matched yet.')
    blocked_paper = article('Unemployment by county, 2023', 'Annual average unemployment rate, percent', gray, 'Source: County Health Rankings 2025, from BLS Local Area Unemployment Statistics')
    needs = [geo_sec('US counties', match=(('County', 'County'), ('State', 'None'))), sec('Match', notice('blocks', 'Counties like “Washington” are in 30 states.', 'Add a state column, or use 5-digit county codes (FIPS).', BTN('Match by County and State')), meta='Not matched'), closed_color, closed_readers]
    return paper, long_, blocked_paper, needs

# several-rows-per-place: State, Year, Rate with 2023 and 2024 rows; the map shows whichever row came last.
several = [geo_sec(), sec('Match', '\n'.join([
    notice('warns', 'Each place has several rows, one for each Year.', 'The map shows each place’s last row. Keep one year or combine them; each choice adds a step in Data that you can remove.', BTN('Keep only 2024') + BTN('Sum') + BTN('Average')),
    summary('51 of 51 places matched.')]), meta='51 of 51'), closed_color, closed_readers]
# value-is-text: Rate's cells carry a footnote mark, "5.4 (p)", so the column reads as text.
gray_states = state_map(fill=lambda s: NO_DATA, legend=False, label='Map of the 50 states and DC with no colors: Rate is read as text.')
value_text = [geo_sec(), sec('Match', '\n'.join([
    notice('blocks', 'Rate is read as text, with cells like “5.4 (p)”.', 'Read it as a number to color by it.', BTN('Open Rate in Data')),
    summary('All 51 places matched.')]), meta='51 of 51'), closed('Color', 'No value'), closed_readers]

county_paper, county_long, county_blocked, county_needs = county_screens()
match_items = [
    ('All 51 places matched: the section stays quiet',
     refine(map_paper, all_matched)),
    ('partly-matched: 48 of 50, a total row, a region picker open, Texas twice',
     refine(partly_paper, partly, title='Unemployment, lower 48')),
    ('A long report: US counties by name, 6 places matching two regions, 49 not matched',
     refine(county_paper, county_long, title='Unemployment by county')),
    ('county-needs-state: US counties matched by County alone',
     refine(county_blocked, county_needs, title='Unemployment by county')),
    ('several-rows-per-place: a row per state per year',
     refine(map_paper, several, title='Unemployment by state and year')),
    ('value-is-text: Rate carries footnote marks',
     refine(gray_states, value_text)),
]
map_screens('MapMatch', 'Refine, the map’s Geography and Match sections',
            'RFC 08 maps, Refine for a choropleth: the Geography section (the set with Change, the match columns) and the Match section in each state: all matched and quiet, partly matched with a region picker and Leave off per place, Leave all N off the map after the list, and a duplicate with Sum and Average, a long county report collapsed by group, county names without a state, several rows per place, and a value column read as text.',
            match_items, cols=3)

# ---------------------------------------------------------------- Refine: Color
HW, HH = 296, 78
def hist_svg(scale=None, breaks=(), mid=None):
    """The values under the scale: gray bars (chrome, never chart colors), breaks and the midpoint in ink."""
    lo, hi, step = 1.75, 5.5, 0.25
    n = round((hi - lo) / step)
    counts = [sum(lo + i * step <= v < lo + (i + 1) * step for v in VALS) for i in range(n)]
    x = lambda v: 4 + (v - lo) / (hi - lo) * (HW - 8)
    top = 4
    bh = HH - 34
    mx = max(counts)
    out = [f'<svg viewBox="0 0 {HW} {HH}" role="img" aria-label="Histogram of the 51 values, 1.8 to 5.4" style="width: 100%; height: auto; display: block">']
    out += [f'<rect x="{x(lo + i * step) + 0.5:.1f}" y="{top + bh * (1 - c / mx):.1f}" width="{x(lo + step) - x(lo) - 1:.1f}" height="{bh * c / mx:.1f}" style="fill: var(--line-control)"></rect>' for i, c in enumerate(counts) if c]
    out.append(f'<line x1="0" y1="{top + bh + 0.5}" x2="{HW}" y2="{top + bh + 0.5}" style="stroke: var(--line-strong)"></line>')
    lab = lambda v, row=0, weight='400': f'<text x="{x(v):.1f}" y="{top + bh + 15 + row * 13}" text-anchor="middle" style="fill: var(--ink-2); font: {weight} 11px var(--font-mono)">{v:.1f}</text>'
    marks = list(breaks) + ([mid] if mid is not None and lo <= mid <= hi else [])
    prev, row = -99, 0
    for b in marks:
        dash = ' stroke-dasharray="3 2"' if b == mid else ''
        row = 1 - row if x(b) - prev < 26 else 0  # close breaks alternate between two label rows
        prev = x(b)
        out.append(f'<line x1="{x(b):.1f}" y1="{top - 2}" x2="{x(b):.1f}" y2="{top + bh + 4 + row * 13}" stroke-width="1.5"{dash} style="stroke: var(--ink)"></line>')
        out.append(lab(b, row, weight='500'))
    if not breaks:
        out.append(f'<text x="2" y="{top + bh + 15}" style="fill: var(--muted); font: 400 11px var(--font-mono)">{LO:.1f}</text><text x="{HW - 2}" y="{top + bh + 15}" text-anchor="end" style="fill: var(--muted); font: 400 11px var(--font-mono)">{HI:.1f}</text>')
    out.append('</svg>')
    return ''.join(out)

def hist_field(scale=None, breaks=(), mid=None, note='51 places, 1.8 to 5.4'):
    return f'''            <div class="os-field os-field-stack">
              <span class="os-field-label">Values</span>
              <div style="padding: var(--space-1) 0 0">{hist_svg(scale, breaks, mid)}</div>
              {f'<p class="os-field-help">{note}</p>' if note else ''}
            </div>'''

SEQ_STRIP = strip('Palette', RAMP)
DIV_STRIP = strip('Palette', DIVERGE)
CAT_STRIP = strip('Palette', list(CATS.values()))
def breaks_row(vals, bad=None):
    inputs = []
    for i, v in enumerate(vals):
        n = number(f'{v:.1f}', f'Break {i + 1}', width=60)
        if i == bad:
            n = n.replace('<label class="os-number"', '<label class="os-number" aria-invalid="true"', 1).replace('aria-label', 'aria-describedby="brk-err" aria-label', 1)
        inputs.append(n)
    return field('Breaks at', f'<div style="display: flex; flex-wrap: wrap; gap: var(--space-1)">{"".join(inputs)}</div>')

def color_sec(body, meta):
    return [closed('Geography', 'US states, by State'), closed('Match', '51 of 51'), sec('Color', body, meta=meta), closed_readers]
value_f = lambda v='Rate': field('Value', selbtn('Value', v))
# The words the undo labels use ("Color the map in 5 quantile steps"): Steps, not Stepped or Classes. The methods say
# what they keep equal, so "quantile" never has to be explained.
scale_f = lambda on: field('Scale', segctl('Scale', ['Continuous', 'Steps'], on))
classes_f = lambda n: field('Steps', number(str(n), 'Number of steps', width=60))
method_f = lambda on: field('Split by', segctl('Split by', ['Equal ranges', 'Equal counts', 'Custom'], on), stack=True)
COUNTS = [sum((i == 0 or v >= QUANT.breaks[i - 1]) and (i == 4 or v < QUANT.breaks[i]) for v in VALS) for i in range(5)]

c_cont = color_sec('\n'.join([value_f(), SEQ_STRIP, scale_f('Continuous'), hist_field()]), 'Continuous')
c_quant = color_sec('\n'.join([value_f(), SEQ_STRIP, scale_f('Steps'), method_f('Equal counts'), classes_f(5), hist_field(breaks=QUANT.breaks, note='Places per step: ' + ', '.join(map(str, COUNTS)) + '. Ties keep the counts from being equal.')]), '5 steps, equal counts')
# Custom: the breaks fields sit right under the histogram, in the same left-to-right order as its markers.
c_custom = color_sec('\n'.join([value_f(), SEQ_STRIP, scale_f('Steps'), method_f('Custom'), classes_f(4), hist_field(breaks=CUSTOM.breaks, note=f'Under 3.0: {sum(v < 3 for v in VALS)} places. 5.0 and up: {sum(v >= 5 for v in VALS)} places.'), breaks_row(CUSTOM.breaks)]), '4 custom steps')
BRK_ERR = notice('blocks', 'Breaks not applied', 'Each break must be above the one before it, and 4.0 is not above 5.0. Put the breaks in ascending order. The map keeps 3.0, 4.0 and 5.0 until then.').replace('role="status"', 'role="alert" id="brk-err"', 1)
c_bad = color_sec('\n'.join([value_f(), SEQ_STRIP, scale_f('Steps'), method_f('Custom'), classes_f(4), hist_field(breaks=CUSTOM.breaks, note=''), breaks_row([3.0, 5.0, 4.0], bad=2), BRK_ERR]), 'Not applied')
mid_f = lambda v: field('Midpoint', number(v, 'Midpoint', unit='%', width=88), help_='Values above it take the orange side of the palette, values below it the blue.')
c_div = color_sec('\n'.join([value_f(), DIV_STRIP, scale_f('Continuous'), mid_f('4.0'), hist_field(mid=4.0, note=f'The dashed line is the midpoint: {sum(v < 4.0 for v in VALS)} places below 4.0, {sum(v >= 4.0 for v in VALS)} at or above.')]), 'Diverging at 4.0')
MID_OUT = notice('warns', '8.0 is above every value.', f'The values run from {LO:.1f} to {HI:.1f}, so the map uses only the blue side. Use the median or a midpoint in that range.', BTN(f'Use the median, {MEDIAN:.1f}'))
c_mid_out = color_sec('\n'.join([value_f(), DIV_STRIP, scale_f('Continuous'), mid_f('8.0'), MID_OUT, hist_field(note='51 places, 1.8 to 5.4.')]), 'Diverging at 8.0')
c_cats = color_sec('\n'.join([value_f('Region'), CAT_STRIP, '            <p class="os-field-help">Region is text, so each of its 4 values gets its own color. Choose a number column for a scale.</p>']), 'Categories')

color_items = [
    ('Continuous on a sequential palette: no Midpoint field', refine(state_map(SEQ), c_cont)),
    ('Steps, 5 with equal counts (quantile): the breaks on the histogram', refine(state_map(QUANT), c_quant)),
    ('Steps, custom breaks at 3, 4 and 5, typed under the histogram', refine(state_map(CUSTOM), c_custom)),
    ('Custom breaks out of order: not applied, the map keeps the last good breaks', refine(state_map(CUSTOM), c_bad)),
    ('Diverging palette with a midpoint at the national rate, 4.0', refine(state_map(DIV, title='Above and below the national rate of 4.0%'), c_div)),
    ('A midpoint outside the data: the map still draws, with a way back', refine(state_map(DIV_OUT, title='Above and below the national rate of 4.0%'), c_mid_out)),
    ('A text value column: one color per category, no scale controls',
     refine(state_map(None, fill=lambda s: CATS[CENSUS_REGION[s]], title='The four census regions', sub='States by census region', label='Map of the 50 states and DC colored by census region.').replace('</h1>', '</h1>', 1).replace(
         '<p style="margin: 0; font-size: 14px; line-height: 20px; color: var(--chart-ink-2)">States by census region</p>',
         '<p style="margin: 0; font-size: 14px; line-height: 20px; color: var(--chart-ink-2)">States by census region</p>' + legend_svg('cats'), 1), c_cats, title='Census regions')),
]
map_screens('MapColor', 'Refine, the map’s Color section',
            'RFC 08 maps, Refine’s Color section for a choropleth: value, palette, Continuous or Steps, how the steps split (equal ranges, equal counts or custom) and how many, with editable custom breaks under the histogram, a diverging palette with a midpoint, the histogram of values with the breaks marked, and its checks: breaks out of order, a midpoint outside the data, and a text value column with category colors. The map beside each shows the effect.',
            color_items, cols=4)

# ================================================================ MapSymbols
import math, csv
DEG = math.pi / 180
def _conic(y0, y1):
    sy0 = math.sin(y0 * DEG)
    n = (sy0 + math.sin(y1 * DEG)) / 2
    c = 1 + sy0 * (2 * n - sy0)
    r0 = math.sqrt(c) / n
    def raw(lam, phi):
        r = math.sqrt(c - 2 * n * math.sin(phi)) / n
        return r * math.sin(lam * n), r0 - r * math.cos(lam * n)
    return raw
def _albers(rot, center, par, k, tx, ty):
    raw = _conic(*par)
    cx, cy = raw(center[0] * DEG, center[1] * DEG)
    def p(lon, lat):
        x, y = raw((((lon + rot) + 180) % 360 - 180) * DEG, lat * DEG)
        return tx + k * (x - cx), ty - k * (y - cy)
    return p
# d3.geoAlbersUsa().scale(1300).translate([487.5, 305]): the projection us-atlas used for the shapes in data/.
_K, _TX, _TY = 1300, 487.5, 305
_L48 = _albers(96, (-0.6, 38.7), (29.5, 45.5), _K, _TX, _TY)
_AK = _albers(154, (-2, 58.5), (55, 65), 0.35 * _K, _TX - 0.307 * _K, _TY + 0.201 * _K)
_HI = _albers(157, (-3, 19.9), (8, 18), _K, _TX - 0.205 * _K, _TY + 0.212 * _K)
def project(lon, lat):
    if lat > 50 and lon < -129:
        return _AK(lon, lat)
    if lat < 23 and lon < -150:
        return _HI(lon, lat)
    return _L48(lon, lat)

def rings(d):
    return [[tuple(map(float, xy.split(','))) for xy in re.findall(r'-?[\d.]+,-?[\d.]+', part)] for part in re.findall(r'M[^M]*', d)]
def centroid(d):
    """The area centroid of a path's largest ring: where a symbol at a region's center sits."""
    best = None
    for ring in rings(d):
        a = cx = cy = 0
        for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
            f = x1 * y2 - x2 * y1
            a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f
        if a and (best is None or abs(a) > abs(best[0])):
            best = (a, cx / (3 * a), cy / (3 * a))
    if best is None:  # a county simplified to a sliver: the mean of its points
        pts = [p for r in rings(d) for p in r]
        return sum(x for x, _ in pts) / len(pts), sum(y for _, y in pts) / len(pts)
    return best[1], best[2]

U = 975 / VAL_W  # map units per screen pixel on the 620 px paper
def px(v):
    return v * U

# The 30 most populous US cities, Census Bureau Vintage 2023 estimates (July 1, 2023), with city-hall coordinates. Check before reuse.
CITIES = [('New York', 'NY', 40.71, -74.01, 8258035), ('Los Angeles', 'CA', 34.05, -118.24, 3820914), ('Chicago', 'IL', 41.88, -87.63, 2664452),
          ('Houston', 'TX', 29.76, -95.37, 2314157), ('Phoenix', 'AZ', 33.45, -112.07, 1650070), ('Philadelphia', 'PA', 39.95, -75.17, 1550542),
          ('San Antonio', 'TX', 29.42, -98.49, 1495295), ('San Diego', 'CA', 32.72, -117.16, 1388320), ('Dallas', 'TX', 32.78, -96.80, 1302868),
          ('Jacksonville', 'FL', 30.33, -81.66, 985843), ('Austin', 'TX', 30.27, -97.74, 979882), ('Fort Worth', 'TX', 32.76, -97.33, 978468),
          ('San Jose', 'CA', 37.34, -121.89, 969655), ('Columbus', 'OH', 39.96, -83.00, 913175), ('Charlotte', 'NC', 35.23, -80.84, 911311),
          ('Indianapolis', 'IN', 39.77, -86.16, 879293), ('San Francisco', 'CA', 37.77, -122.42, 808988), ('Seattle', 'WA', 47.61, -122.33, 755078),
          ('Denver', 'CO', 39.74, -104.99, 716577), ('Oklahoma City', 'OK', 35.47, -97.52, 702767), ('Nashville', 'TN', 36.16, -86.78, 687788),
          ('Washington', 'DC', 38.91, -77.04, 678972), ('El Paso', 'TX', 31.76, -106.49, 678958), ('Las Vegas', 'NV', 36.17, -115.14, 660929),
          ('Boston', 'MA', 42.36, -71.06, 653833), ('Detroit', 'MI', 42.33, -83.05, 633218), ('Portland', 'OR', 45.52, -122.68, 630498),
          ('Louisville', 'KY', 38.25, -85.76, 622981), ('Memphis', 'TN', 35.15, -90.05, 613817), ('Baltimore', 'MD', 39.29, -76.61, 565239)]
POP_LO, POP_HI = min(c[4] for c in CITIES), max(c[4] for c in CITIES)
R_MIN, R_MAX = 3, 20  # OpenChart's map point size range (SIZE_SCALE_DEFAULTS.mapPoint), sqrt, over the data's extent
R_ONE = 5             # one size, OpenChart's DEFAULT_POINT_RADIUS
OPACITY = 0.85        # OpenChart's default point opacity (compile-geo-map.ts)
def radius(v, lo=POP_LO, hi=POP_HI, rmin=R_MIN, rmax=R_MAX):
    return rmin + (rmax - rmin) * (math.sqrt(v) - math.sqrt(lo)) / (math.sqrt(hi) - math.sqrt(lo))
SYM = 'var(--sample-1)'
CHART_FS = lambda s: f'font-size="{px(s):.1f}"'

def shape_path(shape, x, y, r):
    if shape == 'square':
        s = r * math.sqrt(math.pi) / 2
        return f'<rect x="{x - s:.1f}" y="{y - s:.1f}" width="{2 * s:.1f}" height="{2 * s:.1f}"'
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}"'

def symbols_svg(points, label, shape='circle', size_key=None, hover=None, base=NO_DATA, focus_fill=None, size_fn=None):
    """Symbols over the base states, drawn as OpenChart draws a points layer: larger symbols first, so they sit under
    the small ones; 85% fill opacity; a 1 px knockout stroke in the paper color. points: (x, y, r_px, color)."""
    states = ''.join(f'<path d="{d}" fill="{(focus_fill or (lambda s: base))(FIPS[f])}"></path>' for n, (f, d) in sorted(SHAPES.items()))
    marks = []
    for i, (x, y, r, col) in sorted(enumerate(points), key=lambda t: (t[0] == hover, -t[1][2])):  # the hovered symbol is raised to the front
        stroke = 'stroke="var(--chart-ink)" stroke-width="1.5"' if i == hover else 'stroke="#ffffff" stroke-width="1"'
        marks.append(f'{shape_path(shape, x, y, px(r))} fill="{col}" fill-opacity="{OPACITY if i != hover else 1}" {stroke} vector-effect="non-scaling-stroke"></{"rect" if shape == "square" else "circle"}>')
    key = ''
    if size_key:
        title, vals = size_key
        rr = [(v, px((size_fn or radius)(v)), t) for v, t in vals]
        big = max(r for _, r, _ in rr)
        cx, base_y = 975 - big - px(26), 610 - px(4)
        key = f'<g style="{CF}"><text x="{cx - big:.1f}" y="{base_y - 2 * big - px(8):.1f}" {CHART_FS(11)} font-weight="600" style="fill: var(--chart-ink)">{title}</text>'
        last = -1e9
        for v, r, t in sorted(rr, key=lambda e: -e[1]):
            if shape == 'square':
                h = r * math.sqrt(math.pi) / 2
                top_ = base_y - 2 * h
                key += f'<rect x="{cx - h:.1f}" y="{top_:.1f}" width="{2 * h:.1f}" height="{2 * h:.1f}" fill="none" stroke-width="1" vector-effect="non-scaling-stroke" style="stroke: var(--chart-muted)"></rect>'
                edge = cx + h
            else:
                top_ = base_y - 2 * r
                key += f'<circle cx="{cx:.1f}" cy="{base_y - r:.1f}" r="{r:.1f}" fill="none" stroke-width="1" vector-effect="non-scaling-stroke" style="stroke: var(--chart-muted)"></circle>'
                edge = cx
            ty = max(top_ + px(4), last + px(16))
            last = ty
            key += f'<polyline points="{edge:.1f},{top_:.1f} {cx + big + px(4):.1f},{top_:.1f} {cx + big + px(6):.1f},{ty - px(4):.1f}" fill="none" stroke-width="1" vector-effect="non-scaling-stroke" style="stroke: var(--chart-muted)"></polyline>'
            key += f'<text x="{cx + big + px(9):.1f}" y="{ty:.1f}" {CHART_FS(11)} style="fill: var(--chart-muted)">{t}</text>'
        key += '</g>'
    return (f'<svg viewBox="0 0 975 610" role="img" aria-label="{label}" style="width: 100%; height: auto; display: block">'
            f'<g stroke="#ffffff" stroke-width="1" stroke-linejoin="round">{states}</g><g>{"".join(marks)}</g>{key}</svg>')

def tooltip(x, y, title, sub, rows, side='right'):
    """The chart's own tooltip (OpenChart draws it, in the chart's font), placed beside the symbol so it never covers it."""
    left = f'left: calc({x / 975 * 100:.2f}% + 14px)' if side == 'right' else f'right: calc({100 - x / 975 * 100:.2f}% + 14px)'
    body = ''.join(f'<div style="display: flex; justify-content: space-between; gap: 16px"><span style="color: var(--chart-muted)">{k}</span><span style="font-variant-numeric: tabular-nums">{v}</span></div>' for k, v in rows)
    return (f'<div role="tooltip" style="position: absolute; {left}; top: calc({y / 610 * 100:.2f}% - 22px); z-index: 2; min-width: 150px; padding: 8px 10px; background: var(--chart-paper); '
            f'border: 1px solid var(--chart-grid); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12); font: 400 12px/16px var(--font-chart); color: var(--chart-ink)">'
            f'<div style="font-weight: 600">{title}</div><div style="margin-bottom: 4px; color: var(--chart-muted)">{sub}</div>{body}</div>')

def with_overlay(svg, overlay):
    return f'<div style="position: relative">{svg}{overlay}</div>' if overlay else svg

CITY_STATE = {'NY': 'New York', 'CA': 'California', 'IL': 'Illinois', 'TX': 'Texas', 'AZ': 'Arizona', 'PA': 'Pennsylvania', 'FL': 'Florida',
              'OH': 'Ohio', 'NC': 'North Carolina', 'IN': 'Indiana', 'WA': 'Washington', 'CO': 'Colorado', 'OK': 'Oklahoma', 'TN': 'Tennessee',
              'DC': 'District of Columbia', 'NV': 'Nevada', 'MA': 'Massachusetts', 'MI': 'Michigan', 'OR': 'Oregon', 'KY': 'Kentucky', 'MD': 'Maryland'}
CITY_XY = [project(lon, lat) for _, _, lat, lon, _ in CITIES]
POP_KEY = ('Population', [(1_000_000, '1M'), (4_000_000, '4M'), (8_000_000, '8M')])
CITY_TITLE = 'New York has more people than the next three cities combined'
CITY_SUB = 'Population of the 30 largest US cities, 2023'
CITY_SRC = 'Source: US Census Bureau, Vintage 2023 population estimates'
fmt_int = lambda v: f'{v:,}'

def city_points(size=True, color=lambda c: SYM, skip=()):
    return [(x, y, radius(c[4]) if size else R_ONE, color(c)) for i, ((x, y), c) in enumerate(zip(CITY_XY, CITIES)) if i not in skip]

def city_map(points=None, shape='circle', size_key=POP_KEY, legend='', hover=None, overlay='', label=None, title=CITY_TITLE, sub=CITY_SUB):
    pts = city_points() if points is None else points
    label = label or f'Symbol map of the {len(pts)} largest US cities, circles sized by 2023 population, New York largest at 8.3 million.'
    return article(title, sub, legend + with_overlay(symbols_svg(pts, label, shape=shape, size_key=size_key, hover=hover), overlay), CITY_SRC)

city_paper = city_map()
city_bars = article('The ten largest US cities, 2023', 'Population, millions',
                    hbars_svg([(c[0], round(c[4] / 1e6, 2)) for c in CITIES[:10]], 'Bar chart of the ten largest US cities by 2023 population, New York first at 8.26 million.', colors={c[0]: SYM for c in CITIES}, vmax=8, fmt=lambda v: f'{v:.1f}M'), CITY_SRC)

# The geography dialog for Symbol map: the same list, with what the coordinates fit.
def sym_dialog(lead_html, hints=None, selected='US states', body_extra='', disabled=False, why=''):
    """The geography dialog for Symbol map: the same list, each set with how many rows its outline holds, no upload."""
    body = '\n'.join(x for x in [lead_html, body_extra, picker_list(selected=selected, hints=hints or {}, upload=False)] if x)
    return dialog('Choose a map for the symbols', body, pick_foot(f'Use {selected}' if selected else 'Use this map', why, disabled), width=480)
FITS = {'US states': 'All 30 rows inside', 'US counties': 'All 30 rows inside', 'World countries': 'All 30 rows inside', 'Europe countries': 'No rows inside'}
SYM_LEAD = '            <p>Your <b style="font-weight: 600; color: var(--ink)">Lat</b> and <b style="font-weight: 600; color: var(--ink)">Lon</b> columns place each row. Choose the map to draw them on.</p>'

def sym_roles(lat='Lat', lon='Lon', size='Population', summary='30 of 30 rows placed on US states.'):
    s = f'''
            <p style="margin: 0; display: flex; align-items: center; gap: var(--space-1); color: var(--ink-2); font: 500 11px/14px var(--font-sans)">{ic("check", "width: 12px; height: 12px")}{summary}</p>''' if summary else ''
    return cols_block(f'''{field("Latitude", selbtn("Latitude", lat))}
{field("Longitude", selbtn("Longitude", lon))}
{field("Size", selbtn("Size", size))}{s}''')

NO_COORDS = notice('blocks', 'A symbol map needs columns named Latitude and Longitude (or Lat and Lon), or a column of places.',
                   'City matches none of these maps. If Y and X hold the coordinates, choose them.',
                   f'''<div style="display: grid; grid-template-columns: auto 160px; align-items: center; gap: var(--space-2) var(--space-2)"><span class="os-field-label">Latitude</span>{selbtn("Latitude", "Choose a column")}<span class="os-field-label">Longitude</span>{selbtn("Longitude", "Choose a column")}</div>''')
xy_cols = cols_block(f'''{field("Latitude", selbtn("Latitude", "None"))}
{field("Longitude", selbtn("Longitude", "None"))}
{field("Size", selbtn("Size", "Population"))}''')

# ---------------------------------------------------------------- Refine: Symbols
def opacity_f(v=85):
    return field('Opacity', f'<div class="os-slider-row" style="width: 100%"><input class="os-slider" type="range" min="0" max="100" value="{v}" aria-label="Opacity" style="--os-fill: {v}%">{number(str(v), "Opacity value", unit="%", width=64)}</div>')
def radius_f(lo=R_MIN, hi=R_MAX):
    n1, n2 = number(str(lo), 'Smallest radius', unit='px', width=72), number(str(hi), 'Largest radius', unit='px', width=72)
    return field('Radius', f'<div style="display: flex; align-items: center; gap: var(--space-2)">{n1}<span style="{META}">to</span>{n2}</div>',
                 help_='Smallest and largest. Twice the value draws twice the area.')
def sym_sec(place='Coordinates', lat='Lat', lon='Lon', size='Population', color='One color', color_by='Region', shape='Circle', notices=(), meta='', open_=True, foot_help=None):
    rows = [field('Place symbols at', segctl('Place symbols at', ['Coordinates', 'Region centers'], place), stack=True)]
    if place == 'Coordinates':
        rows += [field('Latitude', selbtn('Latitude', lat)), field('Longitude', selbtn('Longitude', lon))]
    else:
        rows += ['            <p class="os-field-help">Each symbol sits at the center of the region its row matches. The place column and the match are in Geography and Match.</p>']
    rows += list(notices)
    rows += [field('Size by', selbtn('Size by', size))]
    if size != 'One size':
        rows += [radius_f()]
    rows += [field('Color', segctl('Symbol color', ['One color', 'By column'], color))]
    if color == 'One color':
        # The editor's ColorField, labeled the way ColorsSection labels it ("Bar color", "Chart color").
        rows += [field('Symbol color', f'<div class="os-swatch-field"><button class="os-swatch" type="button" aria-label="Symbol color, #3867d6" style="--os-color: #3867d6"></button><input class="os-input os-input-mono" type="text" value="#3867d6" aria-label="Symbol color hex"></div>')]
    else:
        rows += [field('Color by', selbtn('Color by', color_by)), strip('Palette', list(CATS.values()))]
    rows += [field('Shape', selbtn('Shape', shape)), opacity_f()]
    if foot_help:
        rows += [foot_help]
    return sec('Symbols', '\n'.join(rows), meta=meta or ('By coordinates' if place == 'Coordinates' else 'At region centers'), open_=open_)

sym_geo = lambda: sec('Geography', field('Map of', f'<div style="display: flex; align-items: center; gap: var(--space-2)"><span style="flex: 1 1 auto; color: var(--ink)">US states</span>{BTN("Change")}</div>', help_='Source: US Census Bureau'), meta='US states')
sym_geo_closed = closed('Geography', 'US states')
closed_sym_readers = closed('Readers', 'Tooltips and keys')
def sym_refine(paper, sections, title='Largest US cities'):
    return refine(paper, sections, title=title)

# Coordinates off the map: four rows lost their decimal point (Chicago, Houston, Philadelphia, San Antonio: rows 3, 4, 6, 7).
OFF = (2, 3, 5, 6)
off_paper = city_map(city_points(skip=OFF), label='Symbol map of 26 of the 30 largest US cities; 4 rows with coordinates off the map are not drawn.')
OUT_RANGE = notice('warns', '4 rows have coordinates off the map: rows 3, 4, 6, 7.', 'Lat must be within ±90 and Lon within ±180; Chicago’s Lon reads −876.3. The other 26 rows are drawn.', BTN('Show the rows in Data'))
# Swapped: Latitude holds longitudes in every row, so nothing can be placed.
swap_paper = city_map([], size_key=None, label='Map of the US states with no symbols: latitude and longitude look swapped.')
_past = sum(abs(c[3]) > 90 for c in CITIES)  # rows whose longitude, read as a latitude, is past 90
SWAPPED = notice('blocks', f'Lat and Lon look swapped: Lat is past ±90 in {_past} of 30 rows.', 'Swapping puts every row on the map.', BTN('Swap Latitude and Longitude'))
# value-is-text on the size column: the symbols keep one size until it reads as a number.
text_paper = city_map(city_points(size=False), size_key=None, label='Symbol map of the 30 largest US cities, all at one size: Population is read as text.')
POP_TEXT = notice('blocks', 'Population is read as text, with cells like “8,258,035 (e)”. Read it as a number to size by it.', 'The symbols keep one size until then.', BTN('Open Population in Data'))

# Category colors and squares.
cat_legend = '<div style="display: flex; justify-content: flex-end; gap: 4px 14px; font-size: 12px; line-height: 16px; color: var(--chart-ink-2)">' + ''.join(
    f'<span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 10px; height: 10px; background: {c}"></span>{n}</span>' for n, c in CATS.items()) + '</div>'
cat_paper = city_map(city_points(color=lambda c: CATS[CENSUS_REGION[c[1]]]), shape='square', legend=cat_legend,
                     label='Symbol map of the 30 largest US cities as squares sized by population and colored by census region.')

# Symbols at region centers: counties with unemployment of 4.5% or more, counted by state (County Health Rankings 2025, BLS LAUS 2023).
_c = counties()
HIGH = 4.5
by_state = {}
for r in _c['rows']:
    if float(r['rate']) >= HIGH:
        by_state[r['state']] = by_state.get(r['state'], 0) + 1
STATE_XY = {FIPS[f]: centroid(d) for n, (f, d) in SHAPES.items()}
CNT_LO, CNT_HI = min(by_state.values()), max(by_state.values())
def center_points(skip=()):
    return [(STATE_XY[s][0], STATE_XY[s][1], radius(n, CNT_LO, CNT_HI), SYM) for s, n in sorted(by_state.items()) if s not in skip]
_top = max(by_state, key=by_state.get)
CNT_TITLE = f'{STATE_NAME[_top]} had the most counties with high unemployment in 2023'
CNT_SUB = f'Counties with an unemployment rate of {HIGH}% or more, by state'
CNT_SRC = 'Source: County Health Rankings 2025, from BLS Local Area Unemployment Statistics'
def center_paper(skip=()):
    pts = center_points(skip)
    key = ('Counties', [(v, str(v)) for v in (CNT_LO, round(CNT_HI / 2), CNT_HI)])
    svg = symbols_svg(pts, f'Symbol map with a circle at the center of each of {len(pts)} states, sized by its count of counties with unemployment of {HIGH}% or more.',
                      size_key=key, size_fn=lambda v: radius(v, CNT_LO, CNT_HI))
    return article(CNT_TITLE, CNT_SUB, svg, CNT_SRC)
N_STATES = len(by_state)
center_ok = [geo_sec(meta='US states, by State', open_=False), sec('Match', summary(f'All {N_STATES} places matched.'), meta=f'{N_STATES} of {N_STATES}'),
             sym_sec(place='Region centers', size='Counties'), closed_sym_readers]
# Partly matched: the table also has a "Washington DC" row and a "United States" total, which match no state.
PART_SKIP = ('DC',) if 'DC' in by_state else ()
n_part_rows = N_STATES - len(PART_SKIP) + 2
n_part_ok = N_STATES - len(PART_SKIP)
PARTLY_SYM = notice('warns', f'{n_part_ok} of {n_part_rows} places matched.', 'The places left have no symbol. The match report lists them with a fix for each.', BTN('Open the match report'))
center_part = [geo_sec(meta='US states, by State', open_=False), closed('Match', f'{n_part_ok} of {n_part_rows}'),
               sym_sec(place='Region centers', size='Counties', notices=[PARTLY_SYM]), closed_sym_readers]

# The dense case: every county at 4.5% or more, one circle each at its center, one size.
_shapes_c = _c['shapes']
dense = [(f, r) for f, r in ((r['fips'], r) for r in _c['rows']) if float(r['rate']) >= HIGH and f in _shapes_c]
# Three places simplify away to nothing at this scale; they take their town's coordinates instead.
_TINY = {'02230': (-135.31, 59.46), '51595': (-77.54, 36.69), '51690': (-79.87, 36.69)}
DENSE_XY = [project(*_TINY[f]) if f in _TINY else centroid(_shapes_c[f][1]) for f, _ in dense]
_hov = next(i for i, (f, r) in enumerate(dense) if r['county'].startswith('Harlan') and r['state'] == 'KY')
dense_pts = [(x, y, R_ONE, SYM) for x, y in DENSE_XY]
hx, hy = DENSE_XY[_hov]
hr = dense[_hov][1]
dense_tip = tooltip(hx, hy, hr['county'], STATE_NAME[hr['state']], [('Unemployment', f'{float(hr["rate"]):.1f}%')], side='left')
dense_paper = article(f'Where county unemployment reached {HIGH}% or more in 2023', 'One circle at the center of each county',
                      with_overlay(symbols_svg(dense_pts, f'Symbol map of {len(dense)} US counties with unemployment of {HIGH}% or more, one circle each; they crowd together in Appalachia, the Southwest and California.', hover=_hov), dense_tip), CNT_SRC)
DENSE_HELP = f'            <p class="os-field-help">{len(dense)} symbols at one size. Where they crowd, lower the opacity or the size, or color a choropleth instead.</p>'

# The tooltip on the cities map: Chicago hovered, the tooltip beside it.
_chi = 2
cx_, cy_ = CITY_XY[_chi]
chi_tip = tooltip(cx_, cy_, 'Chicago', 'Illinois', [('Population', fmt_int(CITIES[_chi][4]))], side='left')
readers_sym = sec('Readers', '\n'.join([
    field('Tooltip', selbtn('Tooltip', 'City and 2 more')),
    check('Size key', True, True),
    # Off and disabled while the symbols are one color, with the reason under it.
    '            <label class="os-choice" style="color: var(--muted)"><input class="os-switch" type="checkbox" role="switch" disabled aria-describedby="ck-why"><span>Color key</span></label>',
    '            <p class="os-field-help" id="ck-why" style="margin-top: calc(-1 * var(--space-1))">Color symbols by a column to show a color key.</p>',
    check('Let readers zoom', False, True)]), meta='Tooltips and keys')

sym_items = [
    ('Symbol map picked on City, State, Lat, Lon, Population: the coordinates are found',
     ct(city_bars, [sym_roles(summary=''), map_gallery('Distribution', pending='Symbol map')], title='Largest US cities'),
     {'overlay': sym_dialog(SYM_LEAD, hints=FITS)}),
    ('US states picked: 30 circles sized by Population',
     ct(city_paper, [sym_roles(), map_gallery('Distribution', pressed='Symbol map')], title='Largest US cities')),
    ('no-coordinates: the columns are named Y and X; the dialog asks for them',
     ct(city_bars, [xy_cols, map_gallery('Distribution', pending='Symbol map')], title='Largest US cities'),
     {'overlay': sym_dialog('', body_extra=NO_COORDS, disabled=True, why='Choose the coordinate columns first.')}),
    ('Refine, Symbols: size by Population, one color, circles at 85%',
     sym_refine(city_paper, [sym_geo_closed, sym_sec(), closed_sym_readers])),
    ('Color by a column (Region), square symbols',
     sym_refine(cat_paper, [sym_geo_closed, sym_sec(color='By column', shape='Square'), closed_sym_readers])),
    ('Place symbols at region centers: State, Counties; Geography and Match are shared',
     sym_refine(center_paper(), center_ok, title='High unemployment by state')),
    ('Region centers, partly matched: the fix opens the match report',
     sym_refine(center_paper(PART_SKIP), center_part, title='High unemployment by state')),
    ('coordinates-out-of-range: 4 rows off the map, 26 drawn',
     sym_refine(off_paper, [sym_geo_closed, sym_sec(notices=[OUT_RANGE]), closed_sym_readers])),
    ('coordinates-swapped: nothing can be placed until the columns swap',
     sym_refine(swap_paper, [sym_geo_closed, sym_sec(notices=[SWAPPED], meta='Not placed'), closed_sym_readers])),
    ('value-is-text on Size by: one size until Population reads as a number',
     sym_refine(text_paper, [sym_geo_closed, sym_sec(notices=[POP_TEXT], size='Population'), closed_sym_readers])),
    (f'Dense: {len(dense)} counties at the default 85%, and the tooltip on one',
     sym_refine(dense_paper, [sym_geo_closed, sym_sec(size='One size', lat='Latitude', lon='Longitude', foot_help=DENSE_HELP), closed_sym_readers], title='High-unemployment counties')),
    ('Readers: the tooltip on Chicago and the size key',
     sym_refine(city_map(hover=_chi, overlay=chi_tip), [sym_geo_closed, closed('Symbols', 'By coordinates'), readers_sym])),
]
map_screens('MapSymbols', 'Chart type and Refine for a symbol map',
            'RFC 08 maps, the symbol map: picking Symbol map on a table with latitude and longitude, where the coordinates are found and the dialog says which maps they fit; the drawn map with Latitude, Longitude and Size; Refine’s Symbols section (place at coordinates or region centers, size with a radius range and a size key, one color or by column, shape, opacity); symbols at region centers sharing Geography and Match; and the data checks a symbol map can raise: no coordinates, coordinates off the map, swapped coordinates, a text size column and a partial match. A dense case shows overlap at the default opacity and the tooltip.',
            sym_items, cols=4)

# ================================================================ MapUpload
DIVISIONS = {'New England': 'CT ME MA NH RI VT', 'Middle Atlantic': 'NJ NY PA', 'East North Central': 'IL IN MI OH WI',
             'West North Central': 'IA KS MN MO NE ND SD', 'South Atlantic': 'DE DC FL GA MD NC SC VA WV', 'East South Central': 'AL KY MS TN',
             'West South Central': 'AR LA OK TX', 'Mountain': 'AZ CO ID MT NV NM UT WY', 'Pacific': 'AK CA HI OR WA'}
DIV_OF = {s: d for d, ss in DIVISIONS.items() for s in ss.split()}
DIV_ID = {d: str(i + 1) for i, d in enumerate(DIVISIONS)}
assert sorted(DIV_OF) == sorted(ALL24), 'every state and DC is in one division'
def _median(v):
    v = sorted(v)
    return round((v[len(v) // 2] + v[(len(v) - 1) // 2]) / 2, 1)
DIV_RATE = {d: _median([float(r['rate']) for r in _c['rows'] if DIV_OF.get(r['state']) == d]) for d in DIVISIONS}

def outline(states):
    """The outer edge of a group of states: the segments that only one of them has (shared borders cancel)."""
    seen = {}
    for s in states:
        name = STATE_NAME[s]
        for ring in rings(SHAPES[name][1]):
            for a, b in zip(ring, ring[1:] + ring[:1]):
                k = (min(a, b), max(a, b))
                seen[k] = seen.get(k, 0) + 1
    return ''.join(f'M{a[0]},{a[1]}L{b[0]},{b[1]}' for (a, b), n in seen.items() if n == 1)
DIV_EDGE = {d: outline(ss.split()) for d, ss in DIVISIONS.items()}

def divisions_svg(fill, label, edge='#ffffff', width=1.5, chrome=False, parts=None):
    """The nine census divisions, dissolved from the state shapes; parts=True leaves Alaska and Hawaii as their own outlines."""
    body = ''.join(f'<path d="{d}" fill="{fill(DIV_OF[FIPS[f]])}" stroke="{fill(DIV_OF[FIPS[f]])}" stroke-width="1.2"></path>' for n, (f, d) in sorted(SHAPES.items()))
    edges = ''.join(f'<path d="{e}"></path>' for e in DIV_EDGE.values())
    st = f'style="stroke: {edge}"' if chrome else f'stroke="{edge}"'
    return (f'<svg viewBox="0 0 975 610" role="img" aria-label="{label}" style="width: 100%; height: auto; display: block">{body}'
            f'<g fill="none" {st} stroke-width="{width}" stroke-linejoin="round" vector-effect="non-scaling-stroke">{edges}</g></svg>')

# The outline preview in the dialog is chrome: gray fill, ink-2 edges; no chart colors before the map is drawn.
PREVIEW = divisions_svg(lambda d: 'var(--line)', 'Preview of the uploaded file: nine regions covering the United States.', edge='var(--ink-2)', width=1, chrome=True)

DIV_SCALE = Scale(lo=min(DIV_RATE.values()), hi=max(DIV_RATE.values()))
_t0, _t1 = math.ceil(DIV_SCALE.lo * 2) / 2, math.floor(DIV_SCALE.hi * 2) / 2
DIV_TICKS = tuple(round(_t0 + k * 0.5, 1) for k in range(int((_t1 - _t0) / 0.5) + 1))
_hi_div = max(DIV_RATE, key=DIV_RATE.get)
div_paper = article(f'County unemployment ran highest in the {_hi_div} division', 'Median county unemployment rate by census division, 2023, percent',
                    legend_svg(DIV_SCALE, ticks=DIV_TICKS) + divisions_svg(lambda d: DIV_SCALE.color(DIV_RATE[d]), 'Choropleth map of the nine census divisions by median county unemployment rate in 2023.'), CNT_SRC)
div_bars = article('Unemployment by census division, 2023', 'Median county unemployment rate, percent',
                   hbars_svg(sorted(((('Mid-Atlantic' if d == 'Middle Atlantic' else d), DIV_RATE[d]) for d in DIVISIONS), key=lambda kv: -kv[1]),
                             'Bar chart of median county unemployment in nine census divisions.', colors={}, vmax=6), CNT_SRC)

MONO12 = 'font: 400 12px/16px var(--font-mono)'
# Author-facing words: a GeoJSON feature is a "shape", a feature property is a "field", a TopoJSON object is a
# "set of boundaries". The file's own names (NAME, GEOID, divisions) still show as they are, in mono.
UP_LEAD = '            <p>Each shape in the file becomes a region your rows can match.</p>'
UP_LIMIT = 'GeoJSON or TopoJSON, up to 10 MB, in longitude and latitude.'
def dropzone(state='', name=''):
    cls = {'': 'os-dropzone', 'over': 'os-dropzone is-over', 'error': 'os-dropzone is-error'}[state]
    head = 'Drop the file to upload it' if state == 'over' else 'Drop a boundary file'
    sub = f'<p style="color: var(--ink); {MONO12}">{name}</p>' if state == 'over' else f'<p style="font-size: 13px; line-height: 18px">{UP_LIMIT}</p>'
    btn = '' if state == 'over' else BTN('Choose another file' if state == 'error' else 'Choose a file')
    return f'''            <div class="{cls}">
              <h3 class="os-dropzone-title">{head}</h3>
              {sub}{btn}
            </div>'''
def file_row(name, meta, action='Change file'):
    return f'''            <div style="display: flex; align-items: baseline; gap: var(--space-2); padding: var(--space-2) 0; border-top: 1px solid var(--line-strong); border-bottom: 1px solid var(--line)">
              <span style="flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink); {MONO12}">{name}</span><span style="{META}; flex: none">{meta}</span>{f'<button class="os-btn-text" type="button" style="height: auto">{action}</button>' if action else ''}
            </div>'''
def prop_row(name, samples, meta, checked=False, disabled=False, group='prop'):
    return f'''              <label class="os-choice" style="display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: var(--space-2); align-items: center; min-height: 36px; padding: 2px 0; border-bottom: 1px solid var(--line)">
                <input class="os-radio" type="radio" name="{group}"{" checked" if checked else ""}{" disabled" if disabled else ""}>
                <span style="display: grid; min-width: 0"><span style="{MONO12}; color: {"var(--muted)" if disabled else "var(--ink)"}">{name}</span><span style="{META}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{samples}</span></span>
                <span style="{META}; color: {"var(--muted)" if disabled or meta.startswith("None") else "var(--ink)"}">{meta}</span>
              </label>'''
def prop_group(legend, rows, more=''):
    m = f'\n              <button class="os-btn-text" type="button" style="justify-self: start">{more}</button>' if more else ''
    return f'''            <fieldset class="os-radio-group" style="gap: 0">
              <legend class="os-field-label" style="margin-bottom: var(--space-1)">{legend}</legend>
{chr(10).join(rows)}{m}
            </fieldset>'''
NAME_ROWS = [prop_row('NAME', 'New England, Middle Atlantic, East North Central', '8 of 10 places match', checked=True, group='good-prop'),
             prop_row('GEOID', '1, 2, 3, 4, 5, 6, 7, 8, 9', 'None match', group='good-prop'),
             prop_row('AFFGEOID', '0300000US1, 0300000US2, 0300000US3', 'None match', group='good-prop'),
             prop_row('LSAD', '68 in every shape', 'Same in every shape', disabled=True, group='good-prop')]
DIV_FILE = 'cb_2023_us_division_5m.geojson'
STATE_FILE = 'cb_2023_us_state_5m.geojson'

def up_dialog(body, ready=False, why=''):
    """Back, Cancel and the primary; while it is disabled the reason sits beside it."""
    w = f'<span style="align-self: center; margin-right: auto; {META}">{why}</span>' if why and not ready else ''
    back = f'<button class="os-btn os-btn-ghost" type="button"{"" if w else " style=" + chr(34) + "margin-right: auto" + chr(34)}>Back</button>'
    foot = f'{back}{w}{BTN("Cancel")}<button class="os-btn os-btn-primary" type="button"{"" if ready else " disabled"}>Use these boundaries</button>'
    return dialog('Upload boundaries', body, foot, width=520)
def preview_box(svg=PREVIEW):
    """The outline, kept small: it confirms the right file; the choice below it is the work."""
    return f'            <div style="width: 280px; justify-self: center">{svg}</div>'

up_empty = up_dialog('\n'.join([UP_LEAD, dropzone()]), why='Choose a file first.')
up_over = up_dialog('\n'.join([UP_LEAD, dropzone('over', DIV_FILE)]), why='Choose a file first.')
up_good = up_dialog('\n'.join([file_row(DIV_FILE, '9 shapes, 1.2 MB'), preview_box(), prop_group('Region names are in', NAME_ROWS, 'Show 3 more fields'),
                               '            <p class="os-field-help" style="margin: 0">Rows in Division match on the field you choose. The 2 places left are listed in Refine.</p>']), ready=True)
TOPO_FILE = 'cb_2023_us_regions.topojson'
OBJ_ROWS = [prop_row('divisions', '9 shapes: New England, Middle Atlantic and 7 more', '8 of 10 places match', checked=True, group='obj'),
            prop_row('regions', '4 shapes: Northeast, Midwest, South, West', 'None match', group='obj'),
            prop_row('nation', '1 shape: United States', '1 of 10 places match', group='obj')]
# The same radio list with samples and counts as the GeoJSON case, so the one choice looks the same in both files.
TOPO_NAME_ROWS = [prop_row('NAME', 'New England, Middle Atlantic, East North Central', '8 of 10 places match', checked=True, group='topo-prop'),
                  prop_row('GEOID', '1, 2, 3, 4, 5, 6, 7, 8, 9', 'None match', group='topo-prop')]
up_topo = up_dialog('\n'.join([file_row(TOPO_FILE, '3 sets of boundaries, 860 KB'), prop_group('Boundaries to use', OBJ_ROWS), preview_box(),
                               prop_group('Region names are in', TOPO_NAME_ROWS)]), ready=True)
# Duplicate ids: the file keeps Alaska and Hawaii as their own Pacific shapes. It warns and does not block.
DUP_ROWS = [prop_row('NAME', 'New England, Middle Atlantic, East North Central', '11 shapes, 9 names', checked=True, group='dup-prop'),
            prop_row('GEOID', '1, 2, 3, 4, 5, 6, 7, 8, 9', 'None match', group='dup-prop'),
            prop_row('PART', '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11', 'None match', group='dup-prop')]
DUP = notice('warns', '3 shapes share the name Pacific.', 'A row for Pacific colors all 3. If they are different places, choose a field that is different in each.')
up_dup = up_dialog('\n'.join([file_row('census_divisions_parts.geojson', '11 shapes, 1.2 MB'), preview_box(), prop_group('Region names are in', DUP_ROWS), DUP]), ready=True)

def refused(name, meta, title, body):
    return up_dialog('\n'.join([UP_LEAD, notice('failed', title, body), dropzone('error')]), why='Choose another file first.')
REFUSALS = [
    ('Refused: not JSON (a zipped shapefile)', refused('wards.zip', '2.4 MB', 'wards.zip is not a JSON file.', 'Upload GeoJSON or TopoJSON. Convert a shapefile to GeoJSON first.')),
    ('Refused: JSON, but neither GeoJSON nor TopoJSON', refused('boundaries.json', '318 KB', 'boundaries.json is not GeoJSON or TopoJSON.', 'It is JSON, but its top level is a list, not a FeatureCollection or a Topology. Export the boundaries as GeoJSON and upload them again.')),
    ('Refused: no polygons, only points', refused('stations.geojson', '212 points, 41 KB', 'stations.geojson has no areas, only points.', 'A map’s boundaries need polygons. To draw these 212 points, make a Symbol map from a table with their latitude and longitude.')),
    ('Refused: over the 10 MB limit', refused('tracts_2023.geojson', '46.2 MB', 'tracts_2023.geojson is 46.2 MB. The limit is 10 MB.', 'Simplify the shapes or keep fewer regions, then upload it again.')),
    ('Refused: nothing in the file names the regions', refused('regions.geojson', '9 shapes, 1.1 MB', 'Nothing in this file names its regions.', 'Its 9 shapes have no names or codes, so no row can match them. Add a name or code to each shape and upload it again.')),
    ('Refused: projected coordinates, not longitude and latitude', refused('wards_stateplane.geojson', '50 shapes, 3.8 MB', 'The coordinates are not longitude and latitude.', 'Values like 1,163,402 look like a projected system in meters or feet. Save the file in WGS 84 (EPSG:4326) and upload it again.')),
]

# The picker with Upload boundaries focused (MapGeography's list, entered from the Choropleth tile).
DIV_HINTS = {n: 'None match' for n, _, _ in SETS}
REPLACE_HINTS = {**STATE_HINTS, 'US states': '50 of 51 match'}
pick_upload = geo_dialog(col='Division', selected=None, hints=DIV_HINTS, primary='Use a set', disabled=True, why='No set matches Division.').replace(f'<button type="button" style="{ROW}">', f'<button type="button" style="{ROW}{ON}">', 1)
div_cols = roles(labels='Division', values='Rate')

# The map drawn from the upload: Geography names the file and says its boundaries are saved in the chart.
def up_geo_sec(name='cb_2023_us_division_5m', match='Division', prop='NAME'):
    return sec('Geography', '\n'.join([
        field('Map of', f'<div style="display: flex; align-items: center; gap: var(--space-2)"><span style="flex: 1 1 auto; min-width: 0; color: var(--ink); {MONO12}">{name}</span>{BTN("Change")}</div>',
              help_='Your file. Its boundaries are saved in the chart.', stack=True),
        field('Places', selbtn('Places', match)),
        field('Region names', selbtn('Region names', prop), help_='The field in the file that each row matches.')]), meta='Uploaded')
DISC_CARET = CARET.replace('aria-hidden="true"', 'aria-hidden="true" style="width: 12px; height: 12px"', 1)
def left_off(rows):
    """Left off the map: a disclosure (collapsed by default, open here), each place with Put back."""
    items = ''.join(f'            <div style="{ITEM}; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline">{place_head(p, n)}<button class="os-btn-text" type="button" style="height: auto" aria-label="Put {p} back on the map">Put back</button></div>\n' for p, n in rows)
    return (f'            <button type="button" aria-expanded="true" style="{GROUP_H}; justify-content: flex-start; gap: var(--space-1); width: 100%; padding: 0; border: 0; background: none; cursor: pointer">'
            f'{DISC_CARET}Left off the map<span style="{META}; font-weight: 500; margin-left: auto">{len(rows)}</span></button>\n' + items.rstrip('\n'))
def hand_row(place, region):
    return f'            <div style="{ITEM}">{place_head(place, f"Matched to {region}")}</div>'
up_match = sec('Match', '\n'.join([
    summary('All 9 places matched.'),
    group_head('Matched by hand', '1'),
    hand_row('Mid-Atlantic', 'Middle Atlantic'),
    left_off([('United States', '1 row')])]), meta='9 of 9, 1 left off')
up_drawn = refine(div_paper, [up_geo_sec(), up_match, closed_color, closed_readers], title='Unemployment by division')

# Replacing an upload with a bundled set: the plan's rule (Log, lane 2/b) is that map.setGeography picks the match columns
# again and drops assign and ignore. Shown on a State, Rate chart whose boundaries were the Census states file, uploaded.
REPLACE = notice('warns', 'Choosing a bundled set removes the uploaded boundaries.', 'The match column is picked again, and the 1 place you matched by hand is dropped. Undo brings both back.')
_up_row = set_row('cb_2023_us_state_5m', 'your file', 'Saved in this chart', hint='In use')
replace_dialog = geo_dialog(body_extra=REPLACE + '\n            <div role="listbox" aria-label="In this chart" style="border-top: 1px solid var(--line)">\n' + _up_row + '\n            </div>', col='State', hints=REPLACE_HINTS)
up_state_geo = up_geo_sec('cb_2023_us_state_5m', 'State', 'NAME')
up_state_match = sec('Match', '\n'.join([summary('All 51 places matched.'), group_head('Matched by hand', '1'),
                                         hand_row('Washington DC', 'District of Columbia')]), meta='51 of 51')
after_replace = [geo_sec(), sec('Match', '\n'.join([
    notice('warns', '50 of 51 places matched.', 'Washington DC was matched by hand to the uploaded boundaries and is gray now. Choose its region again, or leave it off the map.'),
    group_head('Not matched', '1'),
    unmatched('Washington DC')]), meta='50 of 51'), closed_color, closed_readers]
dc_gray = state_map(fill=lambda s: NO_DATA if s == 'DC' else SEQ.color(ALL24[s]), label='Choropleth map of the states by 2024 unemployment rate; DC has no value until it is matched again.')

up_items = [
    ('The picker: Upload boundaries, after the four bundled sets',
     ct(div_bars, [div_cols, pick()], title='Unemployment by division'), {'overlay': pick_upload}),
    ('Upload boundaries: the drop target', ct(div_bars, [div_cols, pick()], title='Unemployment by division'), {'overlay': up_empty}),
    ('A file over the drop target', ct(div_bars, [div_cols, pick()], title='Unemployment by division'), {'overlay': up_over}),
    ('A good GeoJSON: its shapes, a small outline, and the field that names each region',
     ct(div_bars, [div_cols, pick()], title='Unemployment by division'), {'overlay': up_good}),
    ('A TopoJSON with three sets of boundaries: choose one, then the names field',
     ct(div_bars, [div_cols, pick()], title='Unemployment by division'), {'overlay': up_topo}),
    ('Duplicate names warn and do not block',
     ct(div_bars, [div_cols, pick()], title='Unemployment by division'), {'overlay': up_dup}),
    ('The map drawn from the upload; its boundaries are saved in the chart', up_drawn),
    ('Replacing the upload with a bundled set: what happens to the match',
     refine(map_paper, [up_state_geo, up_state_match, closed_color, closed_readers]), {'overlay': replace_dialog}),
    ('After the replace: State picked again, the hand match dropped',
     refine(dc_gray, after_replace)),
] + [(label, ct(div_bars, [div_cols, pick()], title='Unemployment by division'), {'overlay': d}) for label, d in REFUSALS]
# Board order: the flow first, then the six refusals, then replacing.
up_items = up_items[:7] + up_items[9:] + up_items[7:9]
map_screens('MapUpload', 'Uploading map boundaries',
            'RFC 08 maps, an author’s own boundaries: Upload boundaries in the geography picker; the drop target; a good GeoJSON with its shape count, a small outline and the field that names each region; a TopoJSON with several sets of boundaries; duplicate names, which warn; the map drawn from the upload, whose boundaries are saved in the chart; the six refusals, each with what to do; and replacing an upload with a bundled set, which picks the match column again and drops hand matches.',
            up_items, cols=4)
print('ok')
