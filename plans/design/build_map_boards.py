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
# RFC 08 catalog.ts: the four bundled sets, their source line and key kinds; an upload is GeoJSON or TopoJSON up to 10 MB.
SETS = [('World countries', 'Natural Earth', 'Names and ISO codes'),
        ('US states', 'US Census Bureau', 'Names, postal codes and FIPS'),
        ('US counties', 'US Census Bureau', 'FIPS, or county and state'),
        ('Europe countries', 'Natural Earth', 'Names and ISO codes')]
ROW = 'display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; column-gap: var(--space-3); width: 100%; min-height: 44px; padding: 6px var(--space-3); border: 0; background: none; color: var(--ink-2); font: inherit; text-align: left; cursor: pointer'
ON = '; background: var(--panel); color: var(--ink)'  # focused: a panel fill and ink text, no leading rule
DOTS = '<span aria-hidden="true" style="display: inline-flex; gap: 3px; margin-right: 6px">' + '<span style="width: 4px; height: 4px; background: currentColor"></span>' * 3 + '</span>'

def set_row(name, source, keys, focused=False, loading=False, chosen=False):
    if loading:
        end = f'<span role="status" style="display: inline-flex; align-items: center; {META}">{DOTS}Loading</span>'
    elif chosen:
        end = f'<span style="display: inline-flex; align-items: center; gap: 4px; {META}; color: var(--ink)">{ic("check", "width: 12px; height: 12px")}Chosen</span>'
    else:
        end = f'<span style="{META}">{keys}</span>'
    return f'''              <div role="option" aria-selected="{"true" if chosen else "false"}" tabindex="-1" style="{ROW}{ON if focused else ''}">
                <span style="font-weight: {600 if focused else 400}; font-size: 13px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span>{end}
                <span style="grid-column: 1 / -1; {META}">Source: {source}</span>
              </div>'''

def picker_list(focused='US states', loading=None, chosen=None):
    rows = '\n'.join(set_row(n, s, k, focused=(n == focused), loading=(n == loading), chosen=(n == chosen)) for n, s, k in SETS)
    return f'''            <label class="os-input-wrap">{SEARCH}<input class="os-input" type="search" placeholder="Search geographies" aria-label="Search geographies" aria-controls="geo-list"></label>
            <div id="geo-list" role="listbox" aria-label="Geographies" style="display: flex; flex-direction: column; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)">
{rows}
            </div>
            <button type="button" style="{ROW}">
              <span style="color: var(--ink); font-weight: 500; font-size: 13px; line-height: 18px">Upload boundaries</span><span style="{META}">Opens a file</span>
              <span style="grid-column: 1 / -1; {META}">GeoJSON or TopoJSON, up to 10 MB</span>
            </button>'''

def lead(col):
    return f'            <p>Your <b style="font-weight: 600; color: var(--ink)">{col}</b> column is matched to the places in the set you choose.</p>' if col else \
           '            <p>Your place column is matched to the places in the set you choose.</p>'
FAILED = notice('failed', 'US states did not load', 'Check the connection and try again. The chart has not changed.', BTN('Try again'))

def geo_dialog(body_extra='', loading=None, chosen=None, col='State', focused='US states'):
    body = lead(col) + '\n' + (body_extra + '\n' if body_extra else '') + picker_list(loading=loading, chosen=chosen, focused=focused)
    return dialog('Choose a geography for the map', body, BTN('Cancel'), width=480)

# The data checks the picker runs on a chosen set before it closes (RFC 08 Data checks).
NO_PLACE = notice('blocks', 'No column matches US states.', 'Neither Year nor Rate holds state names or codes. Choose the column with your places, or another geography below.',
                  f'<span class="os-field-label" style="margin-right: var(--space-1)">Places are in</span>{selbtn("Places are in", "Choose a column", style="width: 180px")}')
OTHER_GEO = notice('blocks', 'Country looks like World countries, not US states.', 'It matches 10 of 10 world countries and no states.', BTN('Use World countries'))
HEADERS = notice('blocks', 'Your places are in the column headers.', 'A map needs one row for each place. Stacking the 9 place columns gives one Place column and one Rate column.', BTN('Stack the place columns in Data'))

# The popover (variant B, not chosen): the same list, anchored under the Choropleth tile in the tab.
geo_popover = f'''
          <div class="os-popover" role="dialog" aria-label="Choose a geography for the map" style="position: absolute; left: var(--space-3); right: var(--space-3); top: calc(100% - var(--space-2)); z-index: 3; display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-2) 0 0">
            <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: 0 var(--space-2)">
{picker_list()}
            </div>
            <div style="display: flex; justify-content: flex-end; padding: var(--space-2); border-top: 1px solid var(--line)">{BTN('Cancel')}</div>
          </div>'''

# ---------------------------------------------------------------- the Chart type tab around them
def roles(kind='bars', labels='State', values='Rate', summary='51 of 51 places matched in US states.'):
    if kind == 'map':
        inner = f'''{field("Region", selbtn("Region", labels))}
{field("Value", selbtn("Value", values))}
            <p style="margin: 0; display: flex; align-items: center; gap: var(--space-1); color: var(--ink-2); font: 500 11px/14px var(--font-sans)">{ic("check", "width: 12px; height: 12px")}{summary}</p>''' if summary else \
                f'''{field("Region", selbtn("Region", labels))}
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
{notice('failed', 'The map’s boundaries could not be loaded.', 'US states did not load. Your data and settings are kept, and you can keep editing.')}
          <div style="display: flex; flex-wrap: wrap; gap: var(--space-2)">{BTN('Try again')}</div>
        </div>'''

geo_items = [
    ('1. Tables and maps on State, Rate: three tiles; focus on Choropleth map',
     ct(cols_paper, [roles(), map_gallery('Distribution', dimmed=STATE_DIM, focus='Choropleth map')])),
    ('1. too-few-columns: one column, so both map tiles dim with the check’s sentence',
     ct(one_col_paper, [roles('one'), map_gallery('Distribution', dimmed=ONE_DIM, focus='Choropleth map')], title='States')),
    ('2. The picker (chosen): Choropleth map asks for a geography in a dialog',
     ct(cols_paper, [roles(), pick()]), {'overlay': geo_dialog()}),
    ('2. Not chosen: the same list in a popover under the tile',
     ct(cols_paper, [map_gallery('Correlation', dimmed=STATE_DIM, pending='Choropleth map', after=geo_popover)])),
    ('3. US states loading after the pick; the chart has not changed yet',
     ct(cols_paper, [roles(), pick()]), {'overlay': geo_dialog(loading='US states')}),
    ('3. US states failed to load: the notice and Try again',
     ct(cols_paper, [roles(), pick()]), {'overlay': geo_dialog(body_extra=FAILED)}),
    ('4. no-place-column: US states picked on Year, Rate; the dialog stays open',
     ct(CHART, [year_cols, pick()], title='Unemployment rate'), {'overlay': geo_dialog(body_extra=NO_PLACE, chosen='US states', col=None)}),
    ('4. other-geography: US states picked on Country, GDP',
     ct(gdp_paper, [roles(labels='Country', values='GDP'), pick()], title='Largest economies'), {'overlay': geo_dialog(body_extra=OTHER_GEO, chosen='US states', col='Country')}),
    ('4. places-in-headers: one column per state',
     ct(wide_paper, [month_cols, pick()], title='Unemployment by month'), {'overlay': geo_dialog(body_extra=HEADERS, chosen='US states', col=None)}),
    ('5. US states picked: the map drawn, Region and Value, every place matched',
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

def geo_sec(set_='US states', source='US Census Bureau', match=(('Match by', 'State'),), meta='', open_=True):
    rows = [field('Set', f'<div style="display: flex; align-items: center; gap: var(--space-2)"><span style="flex: 1 1 auto; color: var(--ink)">{set_}</span>{BTN("Change")}</div>', help_=f'Source: {source}')]
    rows += [field(lab, selbtn(lab, val)) for lab, val in match]
    return sec('Geography', '\n'.join(rows), meta=meta or set_, open_=open_)

GROUP_H = 'margin: var(--space-2) 0 0; display: flex; justify-content: space-between; font: 600 12px/16px var(--font-sans); color: var(--ink)'
ITEM = 'display: grid; gap: 6px; padding: var(--space-2) 0; border-top: 1px solid var(--line)'
def group_head(name, count):
    return f'            <h3 style="{GROUP_H}">{name}<span style="{META}; font-weight: 500">{count}</span></h3>'
def place_head(name, meta):
    return f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2)"><span style="color: var(--ink); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span><span style="{META}; flex: none">{meta}</span></div>'
def region_picker(place, value='Choose a region', open_=None):
    trig = f'<label class="os-input-wrap" style="flex: 1 1 auto; min-width: 0">{SEARCH}<input class="os-input" type="text" role="combobox" aria-expanded="{"true" if open_ else "false"}" aria-label="Region for {place}" placeholder="{value}"{f" value={chr(34)}{open_[0]}{chr(34)}" if open_ else ""} style="border-color: {"var(--line-strong)" if open_ else "var(--line-control)"}"></label>'
    pop = ''
    if open_:
        q, opts = open_
        pop = f'''
                <div class="os-popover" style="position: absolute; left: 0; right: 0; top: 100%; z-index: 3; margin-top: 2px">
                  <div role="listbox" aria-label="Regions" style="display: flex; flex-direction: column; padding: 4px 0">''' + ''.join(
            f'<div role="option" aria-selected="false" style="display: flex; justify-content: space-between; gap: var(--space-2); padding: 5px 10px{ON if i == 0 else ""}"><span>{o}</span><span style="{META}">{m}</span></div>' for i, (o, m) in enumerate(opts)) + '''</div>
                </div>'''
    return f'<div style="position: relative; display: flex; gap: var(--space-2)">{trig}<button class="os-btn os-btn-ghost" type="button" aria-label="Ignore {place}">Ignore</button>{pop}</div>'
def unmatched(place, rows='1 row', open_=None):
    return f'            <div style="{ITEM}">{place_head(place, rows)}{region_picker(place, open_=open_)}</div>'
def ambiguous(place, cands):
    btns = ''.join(f'<button class="os-btn" type="button">{c}</button>' for c in cands)
    return f'            <div style="{ITEM}">{place_head(place, f"Matches {len(cands)} regions")}<div style="display: flex; flex-wrap: wrap; gap: var(--space-2)">{btns}</div></div>'
def duplicate(place, n):
    return f'            <div style="{ITEM}">{place_head(f"{n} rows for {place}", "")}<div style="display: flex; gap: var(--space-2)">{BTN("Sum")}{BTN("Average")}</div></div>'
def summary(text, quiet=True):
    ic_ = ic('check', 'width: 12px; height: 12px') if quiet else ''
    return f'            <p style="margin: 0; display: flex; align-items: center; gap: var(--space-1); color: var(--ink-2)">{ic_}{text}</p>'
MATCH_HELP = '            <p class="os-field-help" style="margin-top: var(--space-1)">Places that are not matched stay uncolored. Sum and Average add a step to the Data recipe.</p>'
closed_color = closed('Color', 'Continuous')
closed_readers = closed('Readers', 'Tooltips and legend')

# 48 of 50: the lower 48 states, plus a "Washington DC" row and a "United States" total row; Texas twice.
LOWER48 = {s: v for s, v in ALL24.items() if s not in ('AK', 'HI', 'DC')}
partly_paper = state_map(fill=lambda s: SEQ.color(LOWER48[s]) if s in LOWER48 else NO_DATA,
                         label='Choropleth map of the lower 48 states by 2024 unemployment rate; Alaska, Hawaii and DC have no value and are gray.')
partly = [geo_sec(), sec('Match', '\n'.join([
    notice('warns', '48 of 50 places matched.', 'Choose a region for each place left, or ignore it.'),
    group_head('Not matched', '2'),
    unmatched('United States'),
    unmatched('Washington DC', open_=('Washington', [('District of Columbia', 'US state'), ('Washington', 'US state')])),
    group_head('Several rows', '1'),
    duplicate('Texas', 2),
    MATCH_HELP]), meta='48 of 50'), closed_color, closed_readers]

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
    report = [notice('warns', f'{ok:,} of {total:,} places matched.', 'Choose a region for each place left, or ignore it.'),
              group_head('Matches two regions', str(len(c['ambiguous']))), *amb,
              f'            <button class="os-btn-text" type="button" style="justify-self: start">Show {len(c["ambiguous"]) - 1} more</button>',
              group_head('Not matched', str(len(c['unmatched']))),
              f'            <label class="os-input-wrap">{SEARCH}<input class="os-input" type="search" placeholder="Find a place" aria-label="Find a place that is not matched"></label>',
              *un,
              f'            <button class="os-btn-text" type="button" style="justify-self: start">Show {len(c["unmatched"]) - 3} more</button>',
              MATCH_HELP]
    long_ = [geo_sec('US counties', match=(('County', 'County'), ('State', 'State')), meta='US counties, by County and State', open_=False), sec('Match', '\n'.join(report), meta=f'{ok:,} of {total:,}'), closed_color, closed_readers]
    gray = counties_svg(lambda f: NO_DATA, 'US counties with no values drawn: the places cannot be matched yet.')
    blocked_paper = article('Unemployment by county, 2023', 'Annual average unemployment rate, percent', gray, 'Source: County Health Rankings 2025, from BLS Local Area Unemployment Statistics')
    needs = [geo_sec('US counties', match=(('County', 'County'), ('State', 'None'))), sec('Match', notice('blocks', 'County names repeat across states.', 'Add a state column or use FIPS codes. Your table has a State column.', BTN('Match by County and State')), meta='Not matched'), closed_color, closed_readers]
    return paper, long_, blocked_paper, needs

# several-rows-per-place: State, Year, Rate with 2023 and 2024 rows; the map shows whichever row came last.
several = [geo_sec(), sec('Match', '\n'.join([
    notice('warns', 'Each place has several rows, one for each Year.', 'Keep one year or combine them.', BTN('Keep only 2024') + BTN('Sum') + BTN('Average')),
    summary('51 of 51 places matched.'),
    '            <p class="os-field-help">Each choice adds a step to the Data recipe, where you can remove it.</p>']), meta='51 of 51'), closed_color, closed_readers]
# value-is-text: Rate's cells carry a footnote mark, "5.4 (p)", so the column reads as text.
gray_states = state_map(fill=lambda s: NO_DATA, legend=False, label='Map of the 50 states and DC with no colors: Rate is read as text.')
value_text = [geo_sec(), sec('Match', '\n'.join([
    notice('blocks', 'Rate is read as text.', 'Read it as a number to color by it. 51 cells end in “(p)”, a footnote mark.', BTN('Open Rate in Data')),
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
            'RFC 08 maps, Refine for a choropleth: the Geography section (the set with Change, the match columns) and the Match section in each state: all matched and quiet, partly matched with a region picker and Ignore per place and a duplicate with Sum and Average, a long county report collapsed by group, county names without a state, several rows per place, and a value column read as text.',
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
              <p class="os-field-help">{note}</p>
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
    return field('Breaks at', f'<div style="display: flex; gap: var(--space-1)">{"".join(inputs)}</div>')

def color_sec(body, meta):
    return [closed('Geography', 'US states, by State'), closed('Match', '51 of 51'), sec('Color', body, meta=meta), closed_readers]
value_f = lambda v='Rate': field('Value', selbtn('Value', v))
scale_f = lambda on: field('Scale', segctl('Scale', ['Continuous', 'Stepped'], on))
classes_f = lambda n: field('Classes', number(str(n), 'Classes', width=60))
method_f = lambda on: field('Method', segctl('Break method', ['Equal', 'Quantile', 'Custom'], on))

c_cont = color_sec('\n'.join([value_f(), SEQ_STRIP, scale_f('Continuous'), hist_field()]), 'Continuous')
c_quant = color_sec('\n'.join([value_f(), SEQ_STRIP, scale_f('Stepped'), classes_f(5), method_f('Quantile'), hist_field(breaks=QUANT.breaks, note='Places per step: ' + ', '.join(str(sum((i == 0 or v >= QUANT.breaks[i - 1]) and (i == 4 or v < QUANT.breaks[i]) for v in VALS)) for i in range(5)) + '. Ties keep a step from being even.')]), '5 quantile steps')
c_custom = color_sec('\n'.join([value_f(), SEQ_STRIP, scale_f('Stepped'), classes_f(4), method_f('Custom'), breaks_row(CUSTOM.breaks), hist_field(breaks=CUSTOM.breaks, note=f'Under 3.0: {sum(v < 3 for v in VALS)} places. 5.0 and up: {sum(v >= 5 for v in VALS)} places.')]), '4 custom steps')
BRK_ERR = notice('blocks', 'Breaks not applied', 'Each break has to be above the one before it, and 4.0 is below 5.0. The map keeps 3.0, 4.0 and 5.0 until this is fixed.').replace('role="status"', 'role="alert" id="brk-err"', 1)
c_bad = color_sec('\n'.join([value_f(), SEQ_STRIP, scale_f('Stepped'), classes_f(4), method_f('Custom'), breaks_row([3.0, 5.0, 4.0], bad=2), BRK_ERR, hist_field(breaks=CUSTOM.breaks, note='Showing the breaks in use: 3.0, 4.0 and 5.0.')]), 'Not applied')
mid_f = lambda v: field('Midpoint', number(v, 'Midpoint', unit='%', width=88), help_='Values above it take the orange side of the palette.')
c_div = color_sec('\n'.join([value_f(), DIV_STRIP, scale_f('Continuous'), mid_f('4.0'), hist_field(mid=4.0, note=f'The dashed line is the midpoint: {sum(v < 4.0 for v in VALS)} places below 4.0, {sum(v >= 4.0 for v in VALS)} at or above.')]), 'Diverging at 4.0')
MID_OUT = notice('warns', '8.0 is above every value.', f'The values run from {LO:.1f} to {HI:.1f}, so the map uses only the blue side of the palette.', BTN(f'Use the median, {MEDIAN:.1f}'))
c_mid_out = color_sec('\n'.join([value_f(), DIV_STRIP, scale_f('Continuous'), mid_f('8.0'), MID_OUT, hist_field(note='51 places, 1.8 to 5.4. The midpoint is off this range.')]), 'Diverging at 8.0')
c_cats = color_sec('\n'.join([value_f('Region'), CAT_STRIP, '            <p class="os-field-help">Region is text, so each of its 4 values gets its own color. Choose a number column for a scale.</p>']), 'Categories')

color_items = [
    ('Continuous on a sequential palette: no Midpoint field', refine(state_map(SEQ), c_cont)),
    ('Stepped, 5 classes by quantile: the breaks on the histogram', refine(state_map(QUANT), c_quant)),
    ('Stepped, custom breaks at 3, 4 and 5', refine(state_map(CUSTOM), c_custom)),
    ('Custom breaks out of order: not applied, the map keeps the last good breaks', refine(state_map(CUSTOM), c_bad)),
    ('Diverging palette with a midpoint at the national rate, 4.0', refine(state_map(DIV, title='Above and below the national rate of 4.0%'), c_div)),
    ('A midpoint outside the data: the map still draws, with a way back', refine(state_map(DIV_OUT, title='Above and below the national rate of 4.0%'), c_mid_out)),
    ('A text value column: one color per category, no scale controls',
     refine(state_map(None, fill=lambda s: CATS[CENSUS_REGION[s]], title='The four census regions', sub='States by census region', label='Map of the 50 states and DC colored by census region.').replace('</h1>', '</h1>', 1).replace(
         '<p style="margin: 0; font-size: 14px; line-height: 20px; color: var(--chart-ink-2)">States by census region</p>',
         '<p style="margin: 0; font-size: 14px; line-height: 20px; color: var(--chart-ink-2)">States by census region</p>' + legend_svg('cats'), 1), c_cats, title='Census regions')),
]
map_screens('MapColor', 'Refine, the map’s Color section',
            'RFC 08 maps, Refine’s Color section for a choropleth: value, palette, Continuous or Stepped, classes and break method with editable custom breaks, a diverging palette with a midpoint, the histogram of values with the breaks marked, and its checks: breaks out of order, a midpoint outside the data, and a text value column with category colors. The map beside each shows the effect.',
            color_items, cols=4)
print('ok')
