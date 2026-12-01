"""Builds the boards added for specs 04, 05, 06, 07, 09, 10, 11, 13, 16 and 19 on the editor canvas.

Run with the canvas's project folder (the one holding Main.dc.html and shell.css):
    python3 plans/design/build_spec_boards.py plans/design/mocks
It reuses the shell helpers from build_boards.py (everything above its first board) so the
new boards share the exact top bar, desk, tabs, sections and fields of the existing ones.
Chart data is real: BLS Local Area Unemployment Statistics (annual averages of monthly
rates) and company annual reports (revenue in billions of US dollars).
"""
import os, sys, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(HERE, 'build_boards.py')).read()
exec(_src[:_src.index('# ---------------------------------------------------------------- Refine')])

def ic(name, extra=''):
    paths = {
        'text-t': 'M208,56V88a8,8,0,0,1-16,0V64H136V192h24a8,8,0,0,1,0,16H96a8,8,0,0,1,0-16h24V64H64V88a8,8,0,0,1-16,0V56a8,8,0,0,1,8-8H200A8,8,0,0,1,208,56Z',
        'hash': 'M224,88H175.4l8.47-46.57a8,8,0,0,0-15.74-2.86l-9,49.43H111.4l8.47-46.57a8,8,0,0,0-15.74-2.86L95.14,88H48a8,8,0,0,0,0,16H92.23L83.5,152H32a8,8,0,0,0,0,16H80.6l-8.47,46.57a8,8,0,0,0,6.44,9.3A7.79,7.79,0,0,0,80,224a8,8,0,0,0,7.86-6.57l9-49.43H144.6l-8.47,46.57a8,8,0,0,0,6.44,9.3A7.79,7.79,0,0,0,144,224a8,8,0,0,0,7.86-6.57l9-49.43H208a8,8,0,0,0,0-16H163.77l8.73-48H224a8,8,0,0,0,0-16Zm-76.5,64H99.77l8.73-48h47.73Z',
        'calendar-blank': 'M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Z',
        'close': 'M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z',
        'warning': WARN[WARN.index('d="') + 3:WARN.index('"></path>')],
        'caret': CARET[CARET.index('d="') + 3:CARET.index('"></path>')],
        'check': CHECK[CHECK.index('d="') + 3:CHECK.index('"></path>')],
        'dots-six-vertical': 'M104,60A12,12,0,1,1,92,48,12,12,0,0,1,104,60Zm60,12a12,12,0,1,0-12-12A12,12,0,0,0,164,72ZM92,116a12,12,0,1,0,12,12A12,12,0,0,0,92,116Zm72,0a12,12,0,1,0,12,12A12,12,0,0,0,164,116ZM92,184a12,12,0,1,0,12,12A12,12,0,0,0,92,184Zm72,0a12,12,0,1,0,12,12A12,12,0,0,0,164,184Z',
    }
    st = f' style="{extra}"' if extra else ''
    return f'<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"{st}><path d="{paths[name]}"></path></svg>'

SR = 'position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)'
NUM = 'font: 400 12px/16px var(--font-mono)'
fmt1 = lambda v: f'{v:.1f}'

# ---------------------------------------------------------------- data
YEARS = list(range(2018, 2025))
REV = {  # annual revenue, billions of US dollars (Apple and Microsoft by fiscal year)
    'Amazon':    [232.9, 280.5, 386.1, 469.8, 514.0, 574.8, 638.0],
    'Apple':     [265.6, 260.2, 274.5, 365.8, 394.3, 383.3, 391.0],
    'Alphabet':  [136.8, 161.9, 182.5, 257.6, 282.8, 307.4, 350.0],
    'Microsoft': [110.4, 125.8, 143.0, 168.1, 198.3, 211.9, 245.1],
    'Meta':      [55.8, 70.7, 86.0, 117.9, 116.6, 134.9, 164.5],
}
WIDE_ORDER = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta']
PAL = {'Apple': 'var(--sample-1)', 'Microsoft': 'var(--sample-2)', 'Alphabet': 'var(--sample-3)', 'Amazon': 'var(--sample-4)', 'Meta': 'var(--sample-5)'}
# 2024 and 2023 annual average unemployment rate, 2024 by month (BLS LAUS)
STATES = [
    ('Nevada', 'NV', 'West', 5.4, 5.1, [5.2, 5.2, 5.3, 5.4, 5.4, 5.4, 5.5, 5.5, 5.5, 5.5, 5.4, 5.4]),
    ('District of Columbia', 'DC', 'South', 5.3, 4.9, [5.1, 5.1, 5.1, 5.2, 5.2, 5.3, 5.4, 5.4, 5.4, 5.4, 5.5, 5.6]),
    ('California', 'CA', 'West', 5.3, 4.7, [5.1, 5.1, 5.2, 5.2, 5.2, 5.3, 5.4, 5.4, 5.4, 5.4, 5.4, 5.4]),
    ('Illinois', 'IL', 'Midwest', 5.0, 4.5, [4.9, 4.9, 5.0, 5.1, 5.1, 5.1, 5.1, 5.1, 5.0, 4.9, 4.8, 4.8]),
    ('Kentucky', 'KY', 'South', 4.8, 4.3, [4.6, 4.6, 4.7, 4.8, 4.8, 4.9, 4.9, 4.9, 4.9, 4.9, 4.9, 4.9]),
    ('Michigan', 'MI', 'Midwest', 4.7, 3.9, [3.9, 4.0, 4.2, 4.4, 4.5, 4.7, 4.8, 5.0, 5.1, 5.1, 5.2, 5.3]),
    ('New Jersey', 'NJ', 'Northeast', 4.6, 4.3, [4.5, 4.5, 4.5, 4.6, 4.6, 4.6, 4.7, 4.7, 4.7, 4.7, 4.8, 4.8]),
    ('Alaska', 'AK', 'West', 4.5, 4.3, [4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.6, 4.6, 4.6, 4.6, 4.6, 4.5]),
    ('Washington', 'WA', 'West', 4.5, 4.2, [4.6, 4.6, 4.6, 4.6, 4.6, 4.6, 4.5, 4.5, 4.4, 4.4, 4.3, 4.3]),
]
REGION_COLOR = {'West': 'var(--sample-1)', 'South': 'var(--sample-2)', 'Midwest': 'var(--sample-3)', 'Northeast': 'var(--sample-4)'}
ALL24 = {'AL': 3.0, 'AK': 4.5, 'AZ': 3.7, 'AR': 3.5, 'CA': 5.3, 'CO': 4.1, 'CT': 3.3, 'DE': 3.9, 'DC': 5.3, 'FL': 3.4, 'GA': 3.4, 'HI': 2.8, 'ID': 3.6, 'IL': 5.0, 'IN': 4.0, 'IA': 3.1, 'KS': 3.5, 'KY': 4.8, 'LA': 4.3, 'ME': 3.0, 'MD': 3.2, 'MA': 4.0, 'MI': 4.7, 'MN': 3.1, 'MS': 3.2, 'MO': 3.7, 'MT': 3.0, 'NE': 2.7, 'NV': 5.4, 'NH': 2.6, 'NJ': 4.6, 'NM': 4.1, 'NY': 4.1, 'NC': 3.6, 'ND': 2.4, 'OH': 4.4, 'OK': 3.2, 'OR': 4.3, 'PA': 3.8, 'RI': 4.3, 'SC': 4.1, 'SD': 1.8, 'TN': 3.4, 'TX': 4.1, 'UT': 3.3, 'VT': 2.3, 'VA': 2.9, 'WA': 4.5, 'WV': 4.1, 'WI': 3.0, 'WY': 3.1}
TILES = {'AK': (0, 0), 'ME': (11, 0), 'VT': (10, 1), 'NH': (11, 1),
         'WA': (1, 2), 'ID': (2, 2), 'MT': (3, 2), 'ND': (4, 2), 'MN': (5, 2), 'IL': (6, 2), 'WI': (7, 2), 'MI': (8, 2), 'NY': (9, 2), 'RI': (10, 2), 'MA': (11, 2),
         'OR': (1, 3), 'NV': (2, 3), 'WY': (3, 3), 'SD': (4, 3), 'IA': (5, 3), 'IN': (6, 3), 'OH': (7, 3), 'PA': (8, 3), 'NJ': (9, 3), 'CT': (10, 3),
         'CA': (1, 4), 'UT': (2, 4), 'CO': (3, 4), 'NE': (4, 4), 'MO': (5, 4), 'KY': (6, 4), 'WV': (7, 4), 'VA': (8, 4), 'MD': (9, 4), 'DE': (10, 4),
         'AZ': (2, 5), 'NM': (3, 5), 'KS': (4, 5), 'AR': (5, 5), 'TN': (6, 5), 'NC': (7, 5), 'SC': (8, 5), 'DC': (9, 5),
         'OK': (4, 6), 'LA': (5, 6), 'MS': (6, 6), 'AL': (7, 6), 'GA': (8, 6), 'HI': (0, 7), 'TX': (4, 7), 'FL': (9, 7)}

# ---------------------------------------------------------------- chart drawing (the chart's theme font, never the chrome's)
def article(title, sub, body, source, font='var(--font-chart)', title_font=None, pad='var(--space-6)', title_size=22, extra_foot=''):
    tf = title_font or font
    return f'''<article style="box-sizing: border-box; padding: {pad}; display: flex; flex-direction: column; gap: var(--space-3); background: var(--chart-paper); font-family: {font}; color: var(--chart-ink)">
          <h1 style="margin: 0; font-family: {tf}; font-size: {title_size}px; line-height: 1.27; font-weight: 700; letter-spacing: -0.01em">{title}</h1>
          <p style="margin: 0; font-size: 14px; line-height: 20px; color: var(--chart-ink-2)">{sub}</p>
          {body}
          <div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 12px"><p style="margin: 0; font-size: 11px; line-height: 14px; color: var(--chart-muted)">{source}</p>{extra_foot}</div>
        </article>'''

def lines_svg(W, H, colors, ymax, ticks, tick_label, end_label, label, bold=(), font='var(--font-chart)', fs=11, right=96, widths=None, dashes=None, show_end=True, marker=None, selected=None):
    left, top, bottom = 34, 14, 22
    pw, ph = W - left - right, H - top - bottom
    x = lambda i: left + pw * i / (len(YEARS) - 1)
    y = lambda v: top + ph * (1 - v / ymax)
    out = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{label}" style="width: 100%; height: auto; display: block; font-family: {font}">']
    out.append('<g style="stroke: var(--chart-grid)" stroke-width="1">' + ''.join(f'<line x1="{left}" y1="{y(t):.1f}" x2="{W - right + 40}" y2="{y(t):.1f}"></line>' for t in ticks if t) + '</g>')
    out.append(f'<g font-size="{fs}" style="fill: var(--chart-muted)">' + ''.join(f'<text x="0" y="{y(t) + 4:.1f}">{tick_label(t)}</text>' for t in ticks) + '</g>')
    order = [n for n in colors if n not in bold] + [n for n in colors if n in bold]
    ends = []
    for n in order:
        pts = ' '.join(f'{x(i):.1f},{y(v):.1f}' for i, v in enumerate(REV[n]))
        w = (widths or {}).get(n, 3 if n in bold else 2)
        d = ' stroke-dasharray="5 4"' if (dashes or {}).get(n) else ''
        if n == selected:
            out.append(f'<polyline points="{pts}" fill="none" stroke-width="9" stroke-linejoin="round" opacity="0.22" style="stroke: var(--accent)"></polyline>')
        out.append(f'<polyline points="{pts}" fill="none" stroke-width="{w}"{d} stroke-linejoin="round" style="stroke: {colors[n]}"></polyline>')
        ends.append((y(REV[n][-1]), n))
    if show_end:
        ends.sort()
        last = -99
        for yy, n in ends:
            yy = max(yy, last + fs + 3)
            last = yy
            wt = ' font-weight="600"' if n in bold else ''
            col = 'var(--chart-ink)' if (n in bold or not bold) else 'var(--chart-muted)'
            out.append(f'<text x="{W - right + 6}" y="{yy + 4:.1f}" font-size="{fs}"{wt} style="fill: {col}">{end_label(n)}</text>')
    if selected:
        # the name tag in ink, as on every selection; a line is not draggable, so it gets no handles
        tx, ty = x(4) - 30, y(REV[selected][4]) - 26
        out.append(f'<g aria-hidden="true"><rect x="{tx:.1f}" y="{ty:.1f}" width="72" height="18" style="fill: var(--ink)"></rect><text x="{tx + 6:.1f}" y="{ty + 13:.1f}" font-size="11" font-weight="500" style="fill: var(--canvas); font-family: var(--font-sans)">{selected} line</text></g>')
    out.append(f'<line x1="{left}" y1="{top + ph + 0.5:.1f}" x2="{W - right + 40}" y2="{top + ph + 0.5:.1f}" stroke-width="1" style="stroke: var(--chart-ink)"></line>')
    step = 1 if pw / len(YEARS) > 34 else 2
    out.append(f'<g font-size="{fs}" text-anchor="middle" style="fill: var(--chart-muted)">' + ''.join(f'<text x="{x(i):.1f}" y="{H - 6}">{yr}</text>' for i, yr in enumerate(YEARS) if i % step == 0 or i == len(YEARS) - 1) + '</g>')
    out.append('</svg>')
    return ''.join(out)

def stacked_svg(W, H, order, ymax, ticks, label, labels=True):
    left, top, bottom, right = 44, 10, 22, 4
    pw, ph = W - left - right, H - top - bottom
    slot = pw / len(YEARS)
    bw = slot * 0.56
    y = lambda v: top + ph * (1 - v / ymax)
    out = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{label}" style="width: 100%; height: auto; display: block; font-family: var(--font-chart)">']
    out.append('<g style="stroke: var(--chart-grid)" stroke-width="1">' + ''.join(f'<line x1="{left}" y1="{y(t):.1f}" x2="{W}" y2="{y(t):.1f}"></line>' for t in ticks if t) + '</g>')
    out.append('<g font-size="11" style="fill: var(--chart-muted)">' + ''.join(f'<text x="0" y="{y(t) + 4:.1f}">{"$" if t == ticks[-1] else ""}{t:,}{"bn" if t == ticks[-1] else ""}</text>' for t in ticks) + '</g>')
    for i, yr in enumerate(YEARS):
        acc = 0
        x0 = left + slot * i + (slot - bw) / 2
        for n in order:
            v = REV[n][i]
            hgt = y(acc) - y(acc + v)
            out.append(f'<rect x="{x0:.1f}" y="{y(acc + v):.1f}" width="{bw:.1f}" height="{hgt:.1f}" style="fill: {PAL[n]}; stroke: var(--chart-paper)" stroke-width="1"></rect>')
            if labels and hgt >= 16:  # adaptive placement: a label goes inside a part tall enough to hold it
                ink = 'var(--chart-ink)' if n in ('Alphabet', 'Meta') else '#ffffff'
                out.append(f'<text x="{x0 + bw / 2:.1f}" y="{y(acc + v) + hgt / 2 + 4:.1f}" font-size="10.5" font-weight="600" text-anchor="middle" style="fill: {ink}">${v:,.0f}bn</text>')
            acc += v
        out.append(f'<text x="{x0 + bw / 2:.1f}" y="{H - 6}" font-size="11" text-anchor="middle" style="fill: var(--chart-muted)">{yr}</text>')
    out.append(f'<line x1="{left}" y1="{top + ph + 0.5:.1f}" x2="{W}" y2="{top + ph + 0.5:.1f}" stroke-width="1" style="stroke: var(--chart-ink)"></line></svg>')
    return ''.join(out)

def legend(order, fs=12):
    return '<div style="display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: %dpx; line-height: 16px; color: var(--chart-ink-2)">' % fs + ''.join(
        f'<span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 10px; height: 10px; background: {PAL[n]}"></span>{n}</span>' for n in order) + '</div>'

def spark(vals, w=72, h=18, lo=3.8, hi=5.7, stroke='var(--chart-ink-2)'):
    pts = ' '.join(f'{w * i / (len(vals) - 1):.1f},{h - 1 - (h - 2) * (v - lo) / (hi - lo):.1f}' for i, v in enumerate(vals))
    return f'<svg viewBox="0 0 {w} {h}" width="{w}" height="{h}" aria-hidden="true" style="display: block"><polyline points="{pts}" fill="none" stroke-width="1.5" style="stroke: {stroke}"></polyline></svg>'

def chip(text, color, fs=12):
    return f'<span style="display: inline-block; padding: 1px 6px; background: color-mix(in srgb, {color} 20%, var(--chart-paper)); color: var(--chart-ink); font-size: {fs}px; line-height: 16px">{text}</span>'

def state_table(columns, rows=STATES, selected=None, font='var(--font-chart)', fs=13, search=True, wrap_style=''):
    """columns: list of (key, heading, align). Draws the engine's table look in the chart's font."""
    th = []
    for key, head, align in columns:
        sel = key == selected
        inner = f'<button type="button" aria-pressed="{"true" if sel else "false"}" style="padding: 0; border: 0; background: none; font: inherit; color: inherit; cursor: pointer; white-space: nowrap">{head}</button>' if selected is not None else head
        sty = f'padding: 6px 8px; border-bottom: 1px solid var(--chart-ink); text-align: {align}; font-weight: 600; font-size: {fs - 1}px; color: var(--chart-ink-2); white-space: nowrap; position: relative'
        if sel:
            sty += '; outline: 1px solid var(--accent); outline-offset: -1px; background: color-mix(in srgb, var(--chart-ink) 6%, var(--chart-paper))'
            inner += sel_tag(head + ' column', 'left: -1px; bottom: calc(100% + 2px); font-weight: 500')
        th.append(f'<th scope="col" style="{sty}">{inner}</th>')
    body = []
    for name, code, region, r24, r23, months in rows:
        cells = []
        for key, head, align in columns:
            s = f'padding: 6px 8px; border-bottom: 1px solid var(--chart-grid); text-align: {align}; white-space: nowrap; vertical-align: middle'
            if key == 'state':
                v = name
                s += '; position: sticky; left: 0; background: var(--chart-paper)'
            elif key == 'code':
                v = code
            elif key == 'rate':
                v = f'<span style="display: inline-flex; align-items: center; gap: 6px"><span style="font-variant-numeric: tabular-nums">{fmt1(r24)}</span><span style="display: inline-block; width: {r24 / 5.6 * 64:.0f}px; height: 10px; background: var(--chart-series)"></span></span>'
            elif key == 'rate-plain':
                v = f'<span style="font-variant-numeric: tabular-nums">{fmt1(r24)}</span>'
            elif key == 'change':
                v = chip(f'+{r24 - r23:.1f}', 'var(--chart-highlight)', fs - 1)
            elif key == 'region':
                v = chip(region, REGION_COLOR[region], fs - 1)
            elif key == 'trend':
                v = spark(months)
            if key == selected:
                s += '; background: color-mix(in srgb, var(--chart-ink) 6%, var(--chart-paper))'
            cells.append(f'<td style="{s}">{v}</td>')
        body.append('<tr>' + ''.join(cells) + '</tr>')
    srch = f'<div style="display: flex; align-items: center; height: 30px; padding: 0 8px; border: 1px solid var(--chart-grid); color: var(--chart-muted); font-size: {fs - 1}px">Search 9 rows</div>' if search else ''
    if selected:
        wrap_style = 'padding-top: 22px; margin-top: -22px' + ('; ' + wrap_style if wrap_style else '')  # room for the name tag inside the scroll box
    return f'''{srch}<div style="overflow-x: auto{"; " + wrap_style if wrap_style else ""}"><table style="width: 100%; border-collapse: collapse; font-family: {font}; font-size: {fs}px; line-height: 18px; color: var(--chart-ink)"><thead><tr>{"".join(th)}</tr></thead><tbody>{"".join(body)}</tbody></table></div>'''

# ---------------------------------------------------------------- shared chrome bits
def tabs_to(sel, targets):
    out = ['    <div class="os-tabs" role="tablist">']
    for name in ['Chart type', 'Refine', 'Annotate', 'Layout']:
        out.append(f'      <a class="os-tab" role="tab" aria-selected="{"true" if name == sel else "false"}" href="{targets[name]}.dc.html" style="text-decoration: none">{name}</a>')
    return '\n'.join(out + ['    </div>'])

def side_to(inner, sel, targets, footer):
    return f'''  <aside class="os-side" aria-label="Inspector" style="grid-template-rows: auto minmax(0, 1fr) auto">
{tabs_to(sel, targets)}
    <div class="os-side-scroll">
      <div class="os-inspector">
{inner}
      </div>
    </div>
{footer}
  </aside>'''

def deskbar(preset=None, width='620', end_extra=''):
    seg_ = ''.join(f'<button class="os-segment" type="button" aria-pressed="{"true" if p == preset else "false"}">{p}</button>' for p in ['Phone', 'Tablet', 'Desktop'])
    return DESKBAR.replace(DESKBAR[DESKBAR.index('<div class="os-segmented"'):DESKBAR.index('</div>', DESKBAR.index('<div class="os-segmented"')) + 6],
                           f'<div class="os-segmented" role="group" aria-label="Preview width">{seg_}</div>').replace('value="620"', f'value="{width}"')

def number(value, label, unit='', width=72, placeholder=''):
    u = f'<span class="os-number-unit">{unit}</span>' if unit else ''
    ph = f' placeholder="{placeholder}"' if placeholder else ''
    return f'<label class="os-number" style="width: {width}px"><input type="text" inputmode="decimal" value="{value}"{ph} aria-label="{label}">{u}</label>'

def field(label, control, help_='', stack=False):
    h = f'\n              <p class="os-field-help">{help_}</p>' if help_ else ''
    return f'''            <div class="os-field{' os-field-stack' if stack else ''}">
              <span class="os-field-label">{label}</span>
              {control}{h}
            </div>'''

def selbtn(label, value, expanded=False, style=''):
    st = f' style="{style}"' if style else ''
    return f'<button class="os-select" type="button" aria-haspopup="listbox" aria-expanded="{"true" if expanded else "false"}" aria-label="{label}"{st}><span>{value}</span>{CARET}</button>'

def segctl(label, options, on, disabled=()):
    return f'<div class="os-segmented" role="group" aria-label="{label}">' + ''.join(
        f'<button class="os-segment" type="button" aria-pressed="{"true" if o == on else "false"}"{" disabled" if o in disabled else ""}>{o}</button>' for o in options) + '</div>'

SEL_HEAD = 'background: var(--panel); box-shadow: inset 0 -1px 0 var(--accent)'

def ann_row(label, kind, current, status='', h=28):
    st = f'<span style="display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; {META}; color: var(--warning)">{ic("warning", "width: 12px; height: 12px")}{status}</span>' if status else f'<span style="{META}">{kind}</span>'
    sel = '; background: var(--panel); border-left-color: var(--accent)' if current else ''
    return f'''              <div role="row" aria-selected="{"true" if current else "false"}" style="display: flex; align-items: stretch; min-width: 0">
                <button class="os-menu-item" type="button" role="gridcell" style="flex: 1 1 auto; min-width: 0; min-height: {h}px{sel}">
                  <span style="flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: {"var(--ink)" if not status else "var(--ink-2)"}{'; font-weight: 600' if current else ''}">{label}</span>
                  {st}
                </button>
                <button class="os-btn-text" type="button" aria-label="Remove {label}" style="flex: none; min-height: {h}px; padding: 0 var(--space-2)">Remove</button>
              </div>'''

def strip_page(name, title, desc, cols, w, h, pad='var(--space-6)'):
    """A board of inspector-width variants side by side, each under a one-line board note."""
    body = ''.join(f'''
  <div style="flex: 0 0 {cw}px; display: flex; flex-direction: column; gap: var(--space-2); min-width: 0">
    <p style="margin: 0; color: var(--muted); font: 500 12px/16px var(--font-sans)">{note}</p>
    <div style="border: 1px solid var(--line); background: var(--canvas)">
{inner}
    </div>
  </div>''' for note, inner, cw in cols)
    html = f'''<div style="box-sizing: border-box; width: 100%; min-height: 100vh; padding: {pad}; display: flex; align-items: flex-start; gap: var(--space-6); background: var(--panel); color: var(--ink); font: 400 13px/18px var(--font-sans)">{body}
</div>'''
    write(name, page(title, desc, html, w=w, h=h))

def screens_page(name, title, desc, items, cols, sw=1440, sh=900, fonts=''):
    """Full screens on one board, each under a one-line label: a state is always drawn inside the screen it belongs to.
    An item is (label, body) or (label, body, opts) with opts w, h (a phone is 390 by 844) and overlay (a dialog over a scrim)."""
    gap, pad, lab = 96, 64, 44
    rows = [items[i:i + cols] for i in range(0, len(items), cols)]
    size = lambda it: ((it[2] if len(it) > 2 else {}).get('w', sw), (it[2] if len(it) > 2 else {}).get('h', sh))
    W = pad * 2 + max(sum(size(it)[0] for it in r) + (len(r) - 1) * gap for r in rows)
    H = pad * 2 + sum(max(size(it)[1] for it in r) + lab for r in rows) + (len(rows) - 1) * gap
    def cell(it):
        label, body = it[0], it[1]
        o = it[2] if len(it) > 2 else {}
        w, h = size(it)
        ov = o.get('overlay')
        scrim = f"""
      <div style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: var(--space-4); background: color-mix(in srgb, var(--ink) 40%, transparent)">
{ov}
      </div>""" if ov else ''
        return f"""
  <section aria-label="{label}" style="flex: none; display: flex; flex-direction: column; gap: 16px; width: {w}px">
    <h2 style="margin: 0; min-height: 28px; font: 600 20px/28px var(--font-sans); color: var(--ink)">{label}</h2>
    <div style="position: relative; width: {w}px; height: {h}px; overflow: hidden; outline: 1px solid var(--line-strong)">
{body.replace('height: 100vh; min-height: 640px', f'height: {h}px').replace('height: 100vh; min-height: 640px', f'height: {h}px')}{scrim}
    </div>
  </section>"""
    rows_html = ''.join(f"""
 <div style="display: flex; align-items: flex-start; gap: {gap}px">{''.join(cell(it) for it in r)}
 </div>""" for r in rows)
    html = f"""<div style="box-sizing: border-box; width: 100%; min-height: 100vh; padding: {pad}px; display: flex; flex-direction: column; gap: {gap}px; background: var(--panel); color: var(--ink); font: 400 13px/18px var(--font-sans)">{rows_html}
</div>"""
    out = page(title, desc, html, w=W, h=H)
    if fonts:
        out = out.replace('<link rel="stylesheet" href="https://fonts.googleapis.com', f'<link rel="stylesheet" href="{fonts}">\n<link rel="stylesheet" href="https://fonts.googleapis.com', 1)
    write(name, out)

def unwrap(x):
    """The sections inside an insp() block, so a variant can sit in a real inspector."""
    a = '      <div class="os-inspector">\n'
    return x[len(a):-len('\n      </div>')] if x.startswith(a) else x

FOOTS = {'Chart type': ('Data', 'Main'), 'Refine': ('ChartType', 'Annotate'), 'Annotate': ('Main', 'Layout'), 'Layout': ('Annotate', 'Publish')}
def vis_screen(paper, sections, tab, title='Unemployment rate', deskbar_=None, before_stage='', paper_style='', rows=''):
    b, n = FOOTS[tab]
    kw = {'deskbar': deskbar_ or DESKBAR}
    return shell(top('Visualize', title=title), desk(paper, before_stage=before_stage, paper_style=paper_style, rows=rows, **kw),
                 side('\n\n'.join(sections), tab=tab, footer=foot(b, n)))
closed = lambda name, meta='': sec(name, '', meta=meta, open_=False)

def insp(*sections):
    return '      <div class="os-inspector">\n' + '\n'.join(sections) + '\n      </div>'

def reorder_row(label, meta='', checked=True, current=False, dragging=False, href='', show=True, select=False):
    sty = 'display: flex; align-items: center; gap: var(--space-2); min-height: 32px; padding: 0 var(--space-2) 0 6px; border-left: 2px solid transparent; border-bottom: 1px solid var(--line)'
    if current:
        sty += '; background: var(--panel); border-left-color: var(--accent)'
    if dragging:
        sty += '; background: var(--panel)'
    name_style = 'flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: ' + ('var(--ink)' if checked else 'var(--muted)') + ('; font-weight: 600' if current else '')
    btn_style = 'padding: 0; border: 0; background: none; font: inherit; text-align: left; cursor: pointer; min-height: 28px'
    if href:
        name = f'<a href="{href}.dc.html" aria-label="{label} settings" style="{name_style}; text-decoration: none; display: flex; align-items: center; min-height: 28px">{label}</a>'
    elif select:
        name = f'<button type="button" aria-label="{label} settings" style="{name_style}; {btn_style}">{label}</button>'
    else:
        name = f'<span style="{name_style}">{label}</span>'
    box = f'<input class="os-checkbox" type="checkbox"{" checked" if checked else ""} aria-label="Show {label}">' if show else ''
    m = f'<span style="{META}">{meta}</span>' if meta else ''
    cur = ' aria-current="true"' if current else ''
    # hidden rows are not draggable: no handle, the name lines up after the handle's column
    handle = f'<button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Move {label}" style="width: 28px; min-width: 28px; cursor: grab">{ic("dots-six-vertical")}</button>' if checked else '<span aria-hidden="true" style="flex: 0 0 28px"></span>'
    return f'''              <div role="row"{cur} style="{sty}">
                <div role="gridcell" style="display: contents">{handle}{box}{name}{m}</div>
              </div>'''

DROP_RULE = '              <div aria-hidden="true" style="height: 0; border-top: 2px solid var(--ink); margin: -1px 0"></div>'
REORDER_HELP = '            <p class="os-field-help">Drag a handle to reorder. With the keyboard: Enter, then the arrow keys, then Enter.</p>'

# ---------------------------------------------------------------- 04 Data: range selected, row menu, hidden column
UNEMP = [(2015, '5.3'), (2016, '4.9'), (2017, '4.4'), (2018, '3.9'), (2019, '3.7'), (2020, '8.1'), (2021, '5.4'), (2022, '3.7'), (2023, '3.6'), (2024, '4.0')]

def col_head(name, icon, fmt, samples, menu=False, hidden=False, width=150, num=False, warn=False):
    fmt_style = 'color: var(--warning); font: 500 11px/14px var(--font-sans)' if warn else 'color: var(--muted); font: 400 11px/14px var(--font-sans)'
    hid = f'<span style="{META}">Hidden</span>' if hidden else ''
    bg = 'var(--panel)' if (menu or hidden) else 'none'
    label = f'{name} column, {fmt}{", hidden" if hidden else ""}. Open column menu'
    return f'''            <th scope="col" style="position: relative; min-width: {width}px; height: auto; padding: 0; vertical-align: top">
              <button type="button" aria-haspopup="menu" aria-expanded="{"true" if menu else "false"}" aria-label="{label}" style="display: flex; flex-direction: column; gap: 1px; width: 100%; padding: 5px 8px; border: 0; background: {bg}; color: {"var(--muted)" if hidden else "var(--ink)"}; font: inherit; text-align: left; cursor: pointer">
                <span style="display: flex; align-items: center; gap: 6px; font-weight: 600">{ic(icon, "margin: 0; color: var(--muted)")}<span style="flex: 1 1 auto">{name}</span>{hid}{ic("caret", "margin: 0")}</span>
                <span style="{fmt_style}">{fmt}</span>
                <span style="color: var(--muted); font: 400 11px/14px var(--font-mono)">{samples}</span>
              </button>
            </th>'''

def data_top(title='Unemployment rate', checks=True):
    return top('Data', title=title, checks=checks)

def data_side(recipe_meta, recipe_body):
    # The Preview section with "Open in Visualize" is deferred (sprint-data-grid.md Out of scope).
    return f'''  <aside class="os-side" aria-label="Recipe and preview" style="grid-template-rows: minmax(0, 1fr) auto">
    <div class="os-side-scroll">
      <div class="os-inspector">
{sec('Recipe', recipe_body, meta=recipe_meta)}
      </div>
    </div>
    <div style="display: flex; justify-content: flex-end; gap: var(--space-2); padding: var(--space-3); border-top: 1px solid var(--line)">
      <a class="os-btn os-btn-primary" href="ChartType.dc.html">Proceed</a>
    </div>
  </aside>'''

def source_bar(count):
    # The Source segment and the origin caption are deferred (sprint-data-grid.md:49, :127): the bar keeps today's count and Import data.
    return f'''    <div class="os-deskbar">
      <span style="color: var(--muted); font-size: 12px; line-height: 16px">{count}</span>
      <div class="os-deskbar-end">
        <button class="os-btn" type="button">Import data</button>
      </div>
    </div>'''

def table_bar(status=''):
    st = f'\n      <div class="os-deskbar-end"><span role="status" style="color: var(--muted); font-size: 12px; line-height: 16px">{status}</span></div>' if status else ''
    return f'''    <div class="os-deskbar" style="gap: var(--space-2)">
      <label class="os-choice" style="margin-right: var(--space-2)"><input class="os-checkbox" type="checkbox" checked><span>First row is header</span></label>
      <button class="os-btn os-btn-ghost" type="button">Swap rows and columns</button>
      <button class="os-btn os-btn-ghost" type="button">Stack columns into series</button>
      <button class="os-btn os-btn-ghost" type="button">Add column</button>
      <button class="os-btn os-btn-ghost" type="button">Filter rows</button>{st}
    </div>'''

RECIPE_EMPTY = '            <p class="os-field-help">Nothing has been changed. Stacking, filtering or sorting adds a step here that you can remove. The source rows are never changed.</p>'

def range_rows():
    out = []
    for i, (yr, rate) in enumerate(UNEMP):
        n = i + 1
        inr = 4 <= n <= 6
        note = 'Monthly peak of 14.8% in April' if yr == 2020 else ''
        cls = 'is-number' + (' is-range' if inr else '') + (' is-selected' if n == 4 else '')
        rowh = 'color: var(--ink); background: var(--panel); font-weight: 600' if inr else ''
        menu = ''
        if n == 6:
            menu = f'''
                <div class="os-popover" style="position: absolute; left: 100%; top: 0; z-index: 2; width: 220px; margin-left: 2px; text-align: left; font: 400 13px/18px var(--font-sans)">
                  <div class="os-menu" role="menu" aria-label="Rows 4 to 6">
                    <button class="os-menu-item" type="button" role="menuitem"><span>Insert row above</span></button>
                    <button class="os-menu-item" type="button" role="menuitem"><span>Insert row below</span></button>
                    <hr class="os-menu-rule">
                    <button class="os-menu-item" type="button" role="menuitem"><span>Copy 3 cells</span></button>
                    <button class="os-menu-item" type="button" role="menuitem"><span>Clear 3 cells</span><span class="os-menu-meta">Delete</span></button>
                    <hr class="os-menu-rule">
                    <button class="os-menu-item os-menu-item-danger" type="button" role="menuitem"><span>Delete 3 rows</span></button>
                  </div>
                </div>'''
        rh = f'''<th class="os-grid-row" scope="row" style="position: relative; padding: 0; {rowh}"><button type="button" aria-haspopup="menu" aria-expanded="{"true" if n == 6 else "false"}" aria-label="Row {n}. Open row menu" style="width: 100%; height: 100%; padding: 0 8px; border: 0; background: none; color: inherit; font: inherit; text-align: right; cursor: pointer">{n}</button>{menu}</th>'''
        out.append(f'''          <tr>
            {rh}
            <td class="is-number" role="gridcell" aria-label="Year, row {n}">{yr}</td>
            <td class="{cls}" role="gridcell" aria-selected="{"true" if inr else "false"}" aria-label="Rate, row {n}">{rate}</td>
            <td class="is-hidden-col{"" if note else " is-empty"}" role="gridcell" aria-label="Note, row {n}">{note}</td>
          </tr>''')
    return '\n'.join(out)

data_range_main = f'''  <main style="display: grid; grid-template-rows: auto auto minmax(0, 1fr); min-width: 0">
{source_bar("10 rows, 3 columns")}
{table_bar("3 cells selected: Rate, rows 4 to 6")}
    <div class="mk-scroll-x" style="overflow: auto; padding: var(--space-4) var(--space-4) 280px">
      <table class="os-grid" role="grid" aria-label="Data editor" aria-multiselectable="true">
        <thead>
          <tr>
            <th class="os-grid-row" scope="col"><span style="{SR}">Row</span></th>
{col_head("Year", "calendar-blank", "Date, as YYYY", "2015, 2016, 2017")}
{col_head("Rate", "hash", "Number", "5.3, 4.9, 4.4", width=170)}
{col_head("Note", "text-t", "Text", "Monthly peak of 14.8% in April", hidden=True, width=240)}
          </tr>
        </thead>
        <tbody>
{range_rows()}
        </tbody>
      </table>
      <p class="os-caption" style="margin-top: var(--space-2)">Note is hidden: it stays in this project and leaves nothing on the chart or in anything published.</p>
    </div>
  </main>'''
write('DataRange', page('Data, cells selected and the row menu open', 'The Data step grid: a range of cells selected with the active cell marked, the row menu open on the selection, and a hidden column dimmed and labelled.',
      shell(data_top(), data_range_main, data_side('No steps', RECIPE_EMPTY)).replace('class="os-shell"', 'class="os-shell is-data"')))

# ---------------------------------------------------------------- 04 Data: recipe with a broken step after a replace
wide_rows = []
for i, yr in enumerate(YEARS):
    cells = ''.join(f'<td class="is-number">{REV[n][i]:.1f}</td>' for n in WIDE_ORDER if n != 'Meta')
    wide_rows.append(f'          <tr><th class="os-grid-row" scope="row">{i + 1}</th><td class="is-number">{yr}</td>{cells}</tr>')

def step_row(n, label, meta_lines, actions, broken=False):
    meta = ''.join(f'<span style="display: flex; align-items: center; gap: var(--space-1); {META}{"; color: var(--warning)" if "Broken" in m else ""}">{ic("warning", "width: 12px; height: 12px") if "Broken" in m else ""}{m}</span>' for m in meta_lines)
    acts = ''.join(actions)
    return f'''              <div role="listitem" style="display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 2px var(--space-2); padding: var(--space-2) 0; border-bottom: 1px solid var(--line)">
                <span style="{NUM}; color: var(--muted)">{n}</span>
                <div style="display: flex; flex-direction: column; gap: 2px; min-width: 0">
                  <p style="margin: 0; color: var(--ink)">{label}</p>
                  {meta}
                  <div style="display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: 2px">{acts}</div>
                </div>
              </div>'''

tb = lambda t, dis=False: f'<button class="os-btn-text" type="button"{" disabled" if dis else ""}>{t}</button>'
recipe_body = f'''            <div role="list" aria-label="Recipe steps" style="border-top: 1px solid var(--line)">
{step_row(1, "Filtered: year ≥ 2019", [], [tb("Edit"), tb("Move up", True), tb("Move down"), tb("Remove")])}
{step_row(2, "Sorted: year, newest first", [], [tb("Edit"), tb("Move up"), tb("Move down", True), tb("Remove")])}
{step_row(3, "Stacked 5 columns into Series / Value", ["Managed in Columns", "Broken: Meta is missing"], ['<a class="os-btn" href="ColumnsValues.dc.html">Open Columns</a>'], True)}
            </div>
            <p class="os-field-help">Steps run from the top on a copy of the source. The step Columns made always runs last, so Sorted cannot move below it. While a step is broken, none of them run and the chart keeps the data it had before.</p>
            <button class="os-btn" type="button" style="align-self: flex-start">Summarize rows</button>'''
recipe_notice = '''    <div class="os-notice os-notice-warning" style="display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin: var(--space-4) var(--space-4) 0">
      <div style="flex: 1 1 320px">
        <p class="os-notice-title">''' + WARN + '''Data replaced</p>
        <p>1 column in Columns is missing: Meta. Choose its values again in Chart type. Until then the chart keeps the data it had before the replace.</p>
      </div>
      <a class="os-btn" href="ColumnsValues.dc.html">Open Columns</a>
    </div>
'''
rev_heads = ''.join(col_head(n, 'hash', 'Number, as 1,234.5', ', '.join(fmt1(v) for v in REV[n][:3]), width=120) for n in WIDE_ORDER if n != 'Meta')
data_recipe_main = f'''  <main style="display: grid; grid-template-rows: auto auto auto minmax(0, 1fr); min-width: 0">
{source_bar("7 rows, 5 columns")}
{table_bar()}
{recipe_notice}    <div class="mk-scroll-x" style="overflow: auto; padding: var(--space-4) var(--space-4) 200px">
      <table class="os-grid" role="grid" aria-label="Data editor">
        <thead>
          <tr>
            <th class="os-grid-row" scope="col"><span style="{SR}">Row</span></th>
{col_head("year", "calendar-blank", "Date, as YYYY", "2018, 2019, 2020", width=110)}
{rev_heads}
          </tr>
        </thead>
        <tbody>
{chr(10).join(wide_rows)}
        </tbody>
      </table>
    </div>
  </main>'''
write('DataRecipe', page('Data, a recipe step broken after a replace', 'The Data step after replacing the data with a table that lacks a column: the recipe lists its steps with their actions, the broken step is marked, and the chart keeps its last good data.',
      shell(data_top(title='Big Tech revenue'), data_recipe_main, data_side('3 steps, 1 broken', recipe_body))))

# ---------------------------------------------------------------- 04 Data: dates that read two ways (part)
dates = [('03/04/2024', '41.2'), ('05/06/2024', '18.7'), ('07/08/2024', '63.0'), ('09/10/2024', '22.4'), ('11/12/2024', '35.9')]
date_rows = ''.join(f'<tr><th class="os-grid-row" scope="row">{i + 1}</th><td>{d}</td><td>Downtown</td><td class="is-number">{r}</td></tr>' for i, (d, r) in enumerate(dates))
def reading(btn, samples):
    return f'''      <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3)">
        <button class="os-btn" type="button" style="white-space: nowrap; min-width: 112px">{btn}</button>
        <span style="flex: 1 1 260px; color: var(--ink-2)">{samples}</span>
      </div>'''
dates_notice = f'''    <div class="os-notice os-notice-warning" role="group" aria-labelledby="dates-title" style="display: flex; flex-direction: column; gap: var(--space-2); margin: var(--space-4) var(--space-4) 0">
      <div>
        <p class="os-notice-title" id="dates-title">{WARN}Dates in Day could be read two ways</p>
        <p>Every value works day first and month first, so Day is read as text until you choose. Nothing is guessed. Each button shows the first three values as that reading would date them.</p>
      </div>
{reading("Day first", "3 April 2024; 5 June 2024; 7 August 2024")}
{reading("Month first", "4 March 2024; 6 May 2024; 8 July 2024")}
    </div>
'''
dates_main = f'''  <main style="display: grid; grid-template-rows: auto auto auto minmax(0, 1fr); min-width: 0">
{source_bar("5 rows, 3 columns")}
{table_bar()}
{dates_notice}    <div class="mk-scroll-x" style="overflow: auto; padding: var(--space-4)">
      <table class="os-grid" role="grid" aria-label="Data editor">
        <thead>
          <tr>
            <th class="os-grid-row" scope="col"><span style="{SR}">Row</span></th>
{col_head("Day", "text-t", "Text", "03/04/2024, 05/06/2024, 07/08/2024", width=190)}
{col_head("Station", "text-t", "Text", "Downtown, Downtown, Downtown", width=150)}
{col_head("Rainfall (mm)", "hash", "Number", "41.2, 18.7, 63.0", width=150)}
          </tr>
        </thead>
        <tbody>{date_rows}</tbody>
      </table>
    </div>
  </main>'''
write('DataDates', page('Data, dates that read two ways', 'The Data step right after an import whose date column fits day-first and month-first: the notice above the grid with both readings and three parsed values each, one choice to read the column.',
      shell(data_top(title='Rainfall by station'), dates_main, data_side('No steps', RECIPE_EMPTY))))

# ---------------------------------------------------------------- 04 Data: filter, stack and sheet dialogs (part)
def dialog(title, body, foot_btns, width=480):
    return f'''  <div class="os-popover os-dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-{title[:6].replace(' ', '')}" style="width: {width}px; flex: none">
    <div class="os-dialog-head"><h2 class="os-dialog-title" id="dlg-{title[:6].replace(' ', '')}">{title}</h2></div>
    <div class="os-dialog-body">
{body}
    </div>
    <div class="os-dialog-foot">{foot_btns}</div>
  </div>'''

def cond(col, op, value, n):
    return f'''      <div role="group" aria-label="Condition {n}" style="display: grid; grid-template-columns: 112px 128px minmax(0, 1fr) 28px; gap: var(--space-2); align-items: center">
        {selbtn(f"Condition {n} column", col)}
        {selbtn(f"Condition {n} test", op)}
        {value}
        <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Remove condition {n}">{ic("close")}</button>
      </div>'''
filter_body = f'''      <div class="os-field os-field-stack">
        <span class="os-field-label">Keep rows that match</span>
        {segctl("Keep rows that match", ["All conditions", "Any condition"], "All conditions")}
      </div>
{cond("year", "is at least", '<input class="os-input os-input-mono" type="text" value="2019" aria-label="Condition 1 value">', 1)}
{cond("company", "is one of", selbtn("Condition 2 values", "Apple, Meta"), 2)}
      <button class="os-btn-text" type="button" style="justify-self: start">Add condition</button>
      <p role="status" style="color: var(--ink-2)">Keeps 12 of 35 rows. Values are read in each column’s format.</p>'''
STACK_SRC = ['year'] + WIDE_ORDER + ['note']
stack_cols = ''.join(f'<label class="os-choice"><input class="os-checkbox" type="checkbox"{" checked" if n != "year" else ""}><span>{n}</span></label>' for n in STACK_SRC)
stack_body = f"""      <p>Turns one column per series into two columns, so each series becomes rows. Use it when a chart needs a series column; choosing several Values in Visualize does this for you.</p>
      <fieldset class="os-radio-group" style="grid-template-columns: repeat(3, minmax(0, 1fr))">
        <legend class="os-field-label" style="margin-bottom: var(--space-1)">Columns to stack</legend>
        {stack_cols}
      </fieldset>
      <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2)">
        <label class="os-field os-field-stack"><span class="os-field-label">Name column</span><input class="os-input" type="text" value="company"></label>
        <label class="os-field os-field-stack"><span class="os-field-label">Value column</span><input class="os-input" type="text" value="revenue"></label>
      </div>
      <div class="os-notice os-notice-warning" role="alert"><p class="os-notice-title">{WARN}These columns cannot be stacked</p><p>Stack columns of one type. Apple is a number and note is text.</p></div>"""
# names only, one 28px row each (DESIGN.md rule 5), as a radio group
sheet_body = f"""      <p>city-budget.xlsx has 2 sheets. Choose the one to import; the other is left out.</p>
      <fieldset class="os-radio-group" style="gap: 0">
        <legend style="{SR}">Sheet</legend>
        <label class="os-choice" style="min-height: 28px; border-top: 1px solid var(--line)"><input class="os-radio" type="radio" name="sheet"><span>2023</span></label>
        <label class="os-choice" style="min-height: 28px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)"><input class="os-radio" type="radio" name="sheet" checked><span>2024</span></label>
      </fieldset>"""
# phone, 390 by 844: each condition takes two rows so the value gets the full width; controls are 44px
T44 = 'min-height: 44px; height: 44px'
def pcond(col, op, value, n):
    return f"""      <div role="group" aria-label="Condition {n}" style="display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 44px; gap: var(--space-2); padding-bottom: var(--space-3); border-bottom: 1px solid var(--line)">
        {selbtn(f"Condition {n} column", col, style=T44)}
        {selbtn(f"Condition {n} test", op, style=T44)}
        <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Remove condition {n}" style="width: 44px; {T44}">{ic("close")}</button>
        <div style="grid-column: 1 / -1; display: flex; flex-direction: column; gap: var(--space-1)">{value}</div>
      </div>"""
pf_value = '<input class="os-input os-input-mono" type="text" value="20l9" aria-label="Condition 1 value" aria-invalid="true" aria-describedby="pf-err" style="width: 100%; ' + T44 + '"><p class="os-field-error" id="pf-err" style="margin: 0; font: 500 12px/16px var(--font-sans)">“20l9” is not a date in year (YYYY). Correct the value or read year as text.</p>'
phone_filter = f"""<div style="flex: none; box-sizing: border-box; width: 390px; display: flex; flex-direction: column; gap: var(--space-2)">
  <p style="margin: 0; color: var(--muted); font: 500 12px/16px var(--font-sans)">Phone, 390 wide: a value that does not read in the column’s format</p>
  <div class="os-popover os-dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-pfilter" style="box-sizing: border-box; width: 390px; max-width: 100%">
    <div class="os-dialog-head"><h2 class="os-dialog-title" id="dlg-pfilter">Filter rows</h2></div>
    <div class="os-dialog-body">
      <div class="os-field os-field-stack">
        <span class="os-field-label">Keep rows that match</span>
        <div class="os-segmented" role="group" aria-label="Keep rows that match" style="width: 100%"><button class="os-segment" type="button" aria-pressed="true" style="flex: 1 1 0; {T44}">All conditions</button><button class="os-segment" type="button" aria-pressed="false" style="flex: 1 1 0; {T44}">Any condition</button></div>
      </div>
{pcond("year", "is at least", pf_value, 1)}
{pcond("company", "is one of", selbtn("Condition 2 values", "Apple, Meta", style="width: 100%; " + T44), 2)}
      <button class="os-btn-text" type="button" style="justify-self: start; min-height: 44px">Add condition</button>
    </div>
    <div class="os-dialog-foot"><button class="os-btn" type="button" style="{T44}">Cancel</button><button class="os-btn os-btn-primary" type="button" style="{T44}">Filter rows</button></div>
  </div>
</div>"""
# Dialogs drawn over the screen they open from (DESIGN.md: scrim is ink at 40%).
LONG = [(yr, n, REV[n][i]) for n in WIDE_ORDER for i, yr in enumerate(YEARS)]
def grid_main(heads, rows_html, count, status=''):
    return f'''  <main style="display: grid; grid-template-rows: auto auto minmax(0, 1fr); min-width: 0">
{source_bar(count)}
{table_bar(status)}
    <div class="mk-scroll-x" style="overflow: hidden; padding: var(--space-4)">
      <table class="os-grid" role="grid" aria-label="Data editor">
        <thead>
          <tr>
            <th class="os-grid-row" scope="col"><span style="{SR}">Row</span></th>
{heads}
          </tr>
        </thead>
        <tbody>
{rows_html}
        </tbody>
      </table>
    </div>
  </main>'''
long_heads = '\n'.join([col_head("year", "calendar-blank", "Date, as YYYY", "2018, 2019, 2020", width=110), col_head("company", "text-t", "Text", "Apple, Apple, Apple", width=150), col_head("revenue", "hash", "Number, as 1,234.5", "265.6, 260.2, 274.5", width=130)])
long_rows = '\n'.join(f'          <tr><th class="os-grid-row" scope="row">{i + 1}</th><td class="is-number">{yr}</td><td>{n}</td><td class="is-number">{v:,.1f}</td></tr>' for i, (yr, n, v) in enumerate(LONG))
long_screen = shell(data_top(title='Big Tech revenue'), grid_main(long_heads, long_rows, '35 rows, 3 columns'), data_side('No steps', RECIPE_EMPTY))
NOTES = {2020: 'Pandemic year'}
wide_heads = '\n'.join([col_head("year", "calendar-blank", "Date, as YYYY", "2018, 2019, 2020", width=90)] + [col_head(n, 'hash', 'Number', ', '.join(f'{v:,.1f}' for v in REV[n][:2]), width=104) for n in WIDE_ORDER] + [col_head("note", "text-t", "Text", "Pandemic year", width=130)])
wide_rows2 = '\n'.join(f'          <tr><th class="os-grid-row" scope="row">{i + 1}</th><td class="is-number">{yr}</td>' + ''.join(f'<td class="is-number">{REV[n][i]:,.1f}</td>' for n in WIDE_ORDER) + f'<td class="{"" if yr in NOTES else "is-empty"}">{NOTES.get(yr, "")}</td></tr>' for i, yr in enumerate(YEARS))
wide_screen = shell(data_top(title='Big Tech revenue'), grid_main(wide_heads, wide_rows2, '7 rows, 7 columns'), data_side('No steps', RECIPE_EMPTY))
_nc = open(P + 'NewChart.dc.html').read() if os.path.exists(P + 'NewChart.dc.html') else ''
newchart_screen = _nc[_nc.index('<div class="os-shell is-wide"'):_nc.index('</x-dc>')].rstrip() if _nc else ''
newchart_screen = newchart_screen.replace('style="min-height: 100vh; height: auto"', 'style="height: 100vh; min-height: 640px"')
def data_phone():
    rows = '\n'.join(f'          <tr><th class="os-grid-row" scope="row">{i + 1}</th><td class="is-number">{yr}</td><td>{n}</td><td class="is-number">{v:,.1f}</td></tr>' for i, (yr, n, v) in enumerate(LONG[:20]))
    return f"""  <div style="width: 390px; height: 844px; overflow: hidden; --control-h: var(--control-h-touch); display: grid; grid-template-rows: auto auto auto minmax(0, 1fr); background: var(--panel); color: var(--ink); font: 400 14px/20px var(--font-sans)">
{ph_top("Big Tech revenue")}
{ph_steps("Data", checks=False)}
    <div style="display: flex; align-items: center; gap: var(--space-2); min-height: 48px; padding: 0 var(--space-3); border-bottom: 1px solid var(--line); background: var(--canvas)"><span style="flex: 1 1 auto; color: var(--muted); font-size: 12px">35 rows, 3 columns</span><button class="os-btn" type="button">Filter rows</button></div>
    <div style="overflow: hidden; padding: var(--space-3)">
      <table class="os-grid" role="grid" aria-label="Data editor">
        <thead><tr><th class="os-grid-row" scope="col"><span style="{SR}">Row</span></th>{col_head("year", "calendar-blank", "Date, as YYYY", "2018, 2019", width=80)}{col_head("company", "text-t", "Text", "Apple", width=110)}{col_head("revenue", "hash", "Number", "265.6", width=100)}</tr></thead>
        <tbody>
{rows}
        </tbody>
      </table>
    </div>
  </div>"""
pdlg = phone_filter[phone_filter.index('  <div class="os-popover os-dialog"'):phone_filter.rindex('</div>')].rstrip()
pdlg = pdlg.replace('style="box-sizing: border-box; width: 390px; max-width: 100%"', 'style="box-sizing: border-box; width: 100%; align-self: flex-end; --control-h: var(--control-h-touch)"')
screens_page('DataDialogs', 'Filter, stack and sheet dialogs', 'Dialogs from the Data step drawn over the screen they open from: a filter with two conditions matched together over long data, a stack refused for mixing types over wide data, choosing a sheet from a workbook on the new-chart screen, and the filter on a phone with a value that does not read.', [
    ('Filter rows: two conditions matched together', long_screen, {'overlay': dialog("Filter rows", filter_body, '<button class="os-btn" type="button">Cancel</button><button class="os-btn os-btn-primary" type="button">Filter rows</button>')}),
    ('Stack columns refused: the checked columns are of two types', wide_screen, {'overlay': dialog("Stack columns into series", stack_body, '<button class="os-btn" type="button">Cancel</button><button class="os-btn os-btn-primary" type="button">Stack 6 columns</button>')}),
    ('A workbook with two sheets, names only', newchart_screen, {'overlay': dialog("Which sheet?", sheet_body, '<button class="os-btn" type="button">Cancel</button><button class="os-btn os-btn-primary" type="button">Import sheet</button>', width=400)}),
    ('Phone: a value that does not read in the column’s format', data_phone(), {'w': 390, 'h': 844, 'overlay': pdlg})], cols=4)

# ---------------------------------------------------------------- 05 Chart type: five series and the Values picker open
VAL_W = 572
five_lines = lines_svg(VAL_W, 268, {n: PAL[n] for n in WIDE_ORDER}, 700, [0, 200, 400, 600], lambda t: f'${t}bn' if t == 600 else str(t), lambda n: n,
                       'Line chart of annual revenue for Apple, Microsoft, Alphabet, Amazon and Meta, 2018 to 2024. Amazon rises fastest, to 638 billion dollars in 2024.')
rev_chart = article('Big Tech revenue since 2018', 'Annual revenue, billions of US dollars, 2018 to 2024', five_lines, 'Source: Company annual reports. Apple and Microsoft report by fiscal year.')

thumbs = {
    'bar': 'M10 10h50v8H10z M10 24h66v8H10z M10 38h34v8H10z',
    'sbar': 'M10 10h30v8H10z M40 10h20v8H40z M10 24h40v8H10z M50 24h26v8H50z M10 38h20v8H10z M30 38h14v8H30z',
    'gbar': 'M10 8h46v5H10z M10 14h34v5H10z M10 26h60v5H10z M10 32h40v5H10z M10 44h28v5H10z',
    'split': 'M10 10h20v8H10z M46 10h26v8H46z M10 24h28v8H10z M46 24h14v8H46z M10 38h12v8H10z M46 38h30v8H46z',
    'lolli': 'M10 13h46 M10 27h62 M10 41h32',
    'col': 'M12 48V26h10v22z M28 48V20h10v28z M44 48V30h10v18z M60 48V10h10v38z',
    'scol': 'M12 48V34h10v14z M12 32V24h10v8z M28 48V30h10v18z M28 28V16h10v12z M44 48V36h10v12z M44 34V28h10v6z M60 48V26h10v22z M60 24V10h10v14z',
    'gcol': 'M12 48V26h6v22z M19 48V32h6v16z M36 48V18h6v30z M43 48V28h6v20z M60 48V12h6v36z M67 48V24h6v24z',
    'line': 'M8 42 L26 30 L44 34 L62 14 L80 20',
    'area': 'M8 48 L8 38 L26 28 L44 32 L62 14 L80 20 L80 48 Z',
    'sarea': 'M8 48 L8 30 L26 22 L44 26 L62 10 L80 14 L80 48 Z',
    'pie': 'M44 8a20 20 0 1 1-17.3 10L44 28z',
    'donut': 'M44 8a20 20 0 1 1-17.3 10l7 4A12 12 0 1 0 44 16z',
    'hist': 'M10 48V36h10v12z M21 48V22h10v26z M32 48V12h10v36z M43 48V20h10v28z M54 48V34h10v14z M65 48V42h10v6z',
    'dot': 'M30 13a3 3 0 1 0 .01 0z M56 13a3 3 0 1 0 .01 0z M20 27a3 3 0 1 0 .01 0z M64 27a3 3 0 1 0 .01 0z M38 41a3 3 0 1 0 .01 0z M50 41a3 3 0 1 0 .01 0z',
    'range': 'M24 13h34 M16 27h50 M34 41h30',
    'scatter': 'M18 38a3 3 0 1 0 .01 0z M34 28a3 3 0 1 0 .01 0z M50 32a3 3 0 1 0 .01 0z M62 16a3 3 0 1 0 .01 0z M70 24a3 3 0 1 0 .01 0z',
    'table': 'M10 12h68 M10 24h68 M10 36h68 M10 48h44',
}
TILE_SEL = '; border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); color: var(--ink)'
def tile(name, key, cls='m', pressed=False, hint='', disabled=False, extra=''):
    tid = f'why-{key}-{zlib.crc32((name + hint).encode()) % 10000}'
    desc = f' aria-describedby="{tid}"' if hint else ''
    return f'''              <div class="os-tile" role="row" aria-selected="{"true" if pressed else "false"}" aria-disabled="{"true" if disabled else "false"}" tabindex="{"0" if pressed else "-1"}"{desc} style="width: auto{TILE_SEL if pressed else ""}{extra}">
                <div role="gridcell" style="display: contents">
                  <svg viewBox="0 0 88 56" aria-hidden="true"><path class="{cls}" d="{thumbs[key]}"></path></svg>
                  <span class="os-tile-name">{name}<span class="os-tile-hint" id="{tid}">{hint}</span></span>
                </div>
              </div>'''
def group(name, tiles):
    return f'''        <section class="os-section" style="padding: var(--space-2) var(--space-3) var(--space-3)">
          <h2 style="margin: 0 0 var(--space-2); font: 600 12px/16px var(--font-sans)">{name}</h2>
          <div role="grid" aria-label="{name}" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-2)">
{chr(10).join(tiles)}
          </div>
        </section>'''
values_pop = f'''              <div class="os-popover" style="position: absolute; left: 0; right: 0; top: 100%; z-index: 3; margin-top: 2px">
                <div style="padding: var(--space-2) var(--space-2) var(--space-1)"><input class="os-input" type="text" placeholder="Column name" aria-label="Find a column"></div>
                <div class="os-menu" role="listbox" aria-label="Values" aria-multiselectable="true" style="min-width: 0">
                  <div class="os-menu-item" role="option" aria-selected="false" aria-disabled="true">{ic("calendar-blank", "margin: 0")}<span style="flex: 1 1 auto">year</span><span class="os-menu-meta">Used as labels</span></div>
''' + ''.join(f'''                  <div class="os-menu-item" role="option" aria-selected="true">{ic("hash", "margin: 0")}<span style="flex: 1 1 auto; color: var(--ink)">{n}</span><span class="os-menu-meta">{min(REV[n]):.0f} to {max(REV[n]):.0f}</span>{CHECK}</div>
''' for n in WIDE_ORDER) + '''                </div>
                <p class="os-field-help" style="margin: 0; padding: var(--space-2) var(--space-3); border-top: 1px solid var(--line)">Choose several columns to draw one series for each. This adds a step to the Data recipe that is managed here.</p>
              </div>'''
ct_inner = f'''        <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-bottom: 1px solid var(--line)">
{field("Labels", selbtn("Labels", "year"))}
            <div class="os-field" style="position: relative">
              <span class="os-field-label">Values</span>
              {selbtn("Values, 5 columns", "Apple, Microsoft and 3 more", expanded=True, style="border-color: var(--line-strong)")}
{values_pop}
            </div>
{field("Group by", selbtn("Group by", "None"))}
{check("Small multiples", False, True)}
            <p class="os-field-help">One panel for each series, side by side.</p>
        </div>
        <div style="padding: var(--space-3) var(--space-3) 0">
{field("What do you want to show?", selbtn("What do you want to show?", "Change over time"), stack=True)}
        </div>
{group("Suggested for your data", [tile("Line", "line", "s", hint="In use"), tile("Area", "area"), tile("Column", "col")])}
{group("Bars", [tile("Bar", "bar"), tile("Stacked bar", "sbar"), tile("Grouped bar", "gbar"), tile("Split bars", "split"), tile("Lollipop", "lolli", "s"), tile("Dot plot", "dot"), tile("Range plot", "range", "s")])}
{group("Columns", [tile("Column", "col"), tile("Stacked column", "scol"), tile("Grouped column", "gcol")])}
{group("Lines and areas", [tile("Line", "line", "s", pressed=True), tile("Area", "area"), tile("Stacked area", "sarea")])}
{group("Parts of a whole", [tile("Pie", "pie"), tile("Donut", "donut")])}
{group("Distribution", [tile("Histogram", "hist")])}
{group("Correlation", [tile("Scatter", "scatter")])}
{group("Tables and maps", [tile("Table", "table", "s")])}'''
REV_TABS = {'Chart type': 'ColumnsValues', 'Refine': 'RefineHighlight', 'Annotate': 'Annotate', 'Layout': 'Layout'}
write('ColumnsValues', page('Chart type, five series and the Values picker open', 'The Chart type tab for wide data: Values takes five columns at once so each becomes a line, the full gallery in its groups with every type this data can fill enabled, and the small multiples choice.',
      shell(top('Visualize', title='Big Tech revenue'), desk(rev_chart), side_to(ct_inner, 'Chart type', REV_TABS, foot('DataRecipe', 'RefineHighlight')))))

# ---------------------------------------------------------------- 06 Refine: line chart, Amazon highlighted
gray = {n: (PAL['Amazon'] if n == 'Amazon' else 'var(--chart-series)') for n in WIDE_ORDER}
hl_svg = lines_svg(VAL_W, 268, gray, 800, [0, 200, 400, 600, 800], lambda t: f'${t}bn' if t == 800 else str(t), lambda n: n,
                   'Line chart of annual revenue for five companies, 2018 to 2024, with Amazon highlighted and selected. Amazon reached 638 billion dollars in 2024; the others are drawn in gray.', bold=('Amazon',), selected='Amazon')
hl_chart = article('Amazon pulls away from the rest of Big Tech', 'Annual revenue, billions of US dollars, 2018 to 2024', hl_svg, 'Source: Company annual reports. Apple and Microsoft report by fiscal year.')

def series_row(n, on):
    color = PAL[n] if on else 'var(--chart-series)'
    hexv = '#b0518f'
    mark = '; margin: 0 calc(-1 * var(--space-3)); padding: 0 var(--space-3) 0 10px; background: var(--panel); border-left: 2px solid var(--accent)' if on else ''
    return f'''            <div{' aria-current="true"' if on else ''} style="display: grid; grid-template-columns: 20px minmax(0, 1fr) 20px; align-items: center; gap: var(--space-2); min-height: 28px{mark}">
              <input class="os-checkbox" type="checkbox"{" checked" if on else ""} aria-label="Highlight {n}">
              <span style="color: {"var(--ink)" if on else "var(--ink-2)"}{"; font-weight: 600" if on else ""}">{n}</span>
              {f'<button class="os-swatch" type="button" aria-label="{n} color, {hexv}" style="--os-color: {color}"></button>' if on else f'<span class="os-swatch" role="img" aria-label="{n} is muted" style="--os-color: {color}; cursor: default"></span>'}
            </div>'''
def line_row(n, w, dash):
    return f'''            <div style="display: grid; grid-template-columns: minmax(0, 1fr) 64px 124px; align-items: center; gap: var(--space-2)">
              <span style="color: var(--ink-2)">{n}</span>
              {number(w, f"{n} line width", "px", 64)}
              {segctl(f"{n} line style", ["Solid", "Dashed"], dash)}
            </div>'''
axes_hl = f'''            <div class="os-field">
              <span class="os-field-label">Range</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">
                {number("0", "Vertical axis minimum", width=72)}
                <span style="color: var(--muted); font-size: 12px">to</span>
                {number("800", "Vertical axis maximum", width=72)}
              </div>
              <p class="os-field-help">Enter both ends, or clear both for the automatic range.</p>
            </div>
{field("Grid", segctl("Grid lines", ["Automatic", "On", "Off"], "Automatic"))}'''
haxis_hl = f'''{field("Date labels", selbtn("Date labels", "2024"))}'''
colors_hl = f'''            {segctl("Color mode", ["Series", "Highlight"], "Highlight")}
{chr(10).join(series_row(n, n == "Amazon") for n in ["Amazon", "Apple", "Alphabet", "Microsoft", "Meta"])}
            <p class="os-field-help">Ticked series keep their color and the rest are drawn in gray.</p>'''
lines_hl = '\n'.join(line_row(n, '3' if n == 'Amazon' else '2', 'Solid') for n in ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'])
hl_inner = '\n\n'.join([sec('Horizontal axis', haxis_hl, meta='Years'), sec('Vertical axis', axes_hl, head_style=''), sec('Colors', colors_hl, meta='Amazon selected', head_style=SEL_HEAD), sec('Labels', '', meta='Names at line ends', open_=False),
                        sec('Lines', lines_hl), sec('Legend', '', meta='Automatic', open_=False)])
write('RefineHighlight', page('Refine, a series selected on the chart and highlighted', 'The Refine tab for a five-line chart: Amazon clicked on the chart opens and marks its color row (phase 4, gated on OpenChart selection mode, RFC 21), Highlight keeps it in color and the rest gray, the axis range set at both ends, and width and dash set per line.',
      shell(top('Visualize', title='Big Tech revenue'), desk(hl_chart), side_to(hl_inner, 'Refine', REV_TABS, foot('ColumnsValues', 'AnnotatePhone')))))

# ---------------------------------------------------------------- 06 Refine: stacked columns, series in a hand-set order
STACK_ORDER = ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta']
st_svg = stacked_svg(VAL_W, 300, STACK_ORDER, 2000, [0, 500, 1000, 1500, 2000], 'Stacked column chart of the combined annual revenue of Amazon, Apple, Alphabet, Microsoft and Meta, 2018 to 2024, rising from 802 to 1,789 billion dollars.')
st_chart = article('Big Tech’s combined revenue more than doubled since 2018', 'Annual revenue, billions of US dollars, 2018 to 2024', legend(STACK_ORDER) + st_svg, 'Source: Company annual reports. Apple and Microsoft report by fiscal year.')
bars_sec = f'''{field("Stack", segctl("Stack mode", ["Grouped", "Stacked", "Percent"], "Stacked"), stack=True)}
            <div class="os-field">
              <span class="os-field-label">Spacing</span>
              <div class="os-slider-row">
                <input class="os-slider" type="range" min="0" max="90" value="44" aria-label="Column spacing" style="--os-fill: 49%">
                <label class="os-number"><input type="text" inputmode="numeric" value="44" aria-label="Column spacing in percent"><span class="os-number-unit">%</span></label>
              </div>
            </div>'''
# legend.setPosition (position or auto) and legend.setShown (auto, on, off)
legend_sec = f'''{field("Position", segctl("Legend position", ["Automatic", "Top", "Right", "Bottom"], "Top"), stack=True)}
{field("Show", segctl("Legend shown", ["Automatic", "Shown", "Hidden"], "Automatic"), stack=True)}'''
# labels.setDataLabels, labels.setPlacement (adaptive, inside, outside), labels.setFormat (format, prefix, suffix)
labels_sec = f'''{check("Show values", True, True)}
{field("Placement", segctl("Label placement", ["Automatic", "Inside", "Outside"], "Automatic"), stack=True)}
            <div style="display: grid; grid-template-columns: 96px minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: var(--space-2)">
              <span class="os-field-label">Around values</span>
              <input class="os-input os-input-mono" type="text" value="$" aria-label="Prefix" placeholder="Prefix">
              <input class="os-input os-input-mono" type="text" value="bn" aria-label="Suffix" placeholder="Suffix">
            </div>
            <p class="os-field-help">Prefix and suffix. Labels read <span style="color: var(--ink); {NUM}">$575bn</span>. Automatic puts a label inside each part tall enough to hold it.</p>'''
# No Sorting section: the category axis is years (temporal), and sorting.setOrder takes a categorical axis only.
st_inner = '\n\n'.join([sec('Horizontal axis', '', meta='Years', open_=False), sec('Vertical axis', '', meta='0 to 2,000, automatic', open_=False), sec('Colors', '', meta='Series, theme palette', open_=False), sec('Labels', labels_sec, meta='Each part, $ and bn'),
                        sec('Bars', bars_sec), sec('Legend', legend_sec)])
write('RefineBars', page('Refine, stacked columns with value labels', 'The Refine tab for stacked columns over years: the stack mode and spacing, value labels with a prefix and suffix placed automatically, and the legend position and visibility. No Sorting section, since the axis is time.',
      shell(top('Visualize', title='Big Tech revenue'), desk(st_chart), side_to(st_inner, 'Refine', REV_TABS, foot('ColumnsValues', 'AnnotatePhone')))))

HINT_P4 = 'Press one, then click the chart where it goes. For a range, drag across the years.'
def add_with_values(open_=False, form=''):
    body = f"""
              <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-2) 0 0">
{form}
              </div>""" if open_ else ''
    return f"""            <div style="border-top: 1px solid var(--line)">
              <button class="os-section-head" type="button" aria-expanded="{"true" if open_ else "false"}" style="padding-left: 0; height: 32px; background: none">{CHEV}<span style="font-weight: 500">Add with values</span></button>{body}
            </div>"""
# ---------------------------------------------------------------- 07 Annotate at phone width, a note moved below the chart
def phone_columns():
    W, H, left, top_, bottom = 272, 200, 22, 12, 18
    ph = H - top_ - bottom
    slot = (W - left) / 10
    y = lambda v: top_ + ph * (1 - v / 9)
    out = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="Column chart of the U.S. unemployment rate by year, 2015 to 2024, with 2020 highlighted at 8.1% and note 1 marked on it." style="width: 100%; height: auto; display: block; font-family: var(--font-chart)">']
    out.append('<g style="stroke: var(--chart-grid)" stroke-width="1">' + ''.join(f'<line x1="{left}" y1="{y(t):.1f}" x2="{W}" y2="{y(t):.1f}"></line>' for t in (3, 6, 9)) + '</g>')
    out.append('<g font-size="11" style="fill: var(--chart-muted)">' + ''.join(f'<text x="0" y="{y(t) + 3:.1f}">{t}%</text>' for t in (0, 3, 6, 9)) + '</g>')
    out.append(f'<rect x="{left + slot * 5:.1f}" y="{top_}" width="{slot:.1f}" height="{ph}" style="fill: var(--chart-grid)" opacity="0.6"></rect>')
    for i, (yr, r) in enumerate(UNEMP):
        v = float(r)
        col = 'var(--chart-highlight)' if yr == 2020 else 'var(--chart-series)'
        out.append(f'<rect x="{left + slot * i + slot * 0.2:.1f}" y="{y(v):.1f}" width="{slot * 0.6:.1f}" height="{y(0) - y(v):.1f}" style="fill: {col}"></rect>')
    cx = left + slot * 5.5
    out.append(f'<circle cx="{cx:.1f}" cy="{y(8.1) - 12:.1f}" r="7" style="fill: var(--chart-ink)"></circle><text x="{cx:.1f}" y="{y(8.1) - 8.5:.1f}" font-size="11" font-weight="600" text-anchor="middle" style="fill: var(--chart-paper)">1</text>')
    out.append(f'<line x1="{left}" y1="{y(0) + 0.5:.1f}" x2="{W}" y2="{y(0) + 0.5:.1f}" stroke-width="1" style="stroke: var(--chart-ink)"></line>')
    out.append('<g font-size="11" text-anchor="middle" style="fill: var(--chart-muted)">' + ''.join(f'<text x="{left + slot * (i + 0.5):.1f}" y="{H - 4}">{yr}</text>' for i, (yr, _) in enumerate(UNEMP) if i in (0, 5, 9)) + '</g></svg>')
    return ''.join(out)
phone_note = '''<ol style="margin: 0; padding: 0; list-style: none; font-size: 12px; line-height: 16px; color: var(--chart-ink-2)"><li style="display: flex; gap: 6px"><span style="flex: none; display: inline-grid; place-items: center; width: 14px; height: 14px; border-radius: 50%; background: var(--chart-ink); color: var(--chart-paper); font-size: 11px; font-weight: 600">1</span><span>Monthly peak of 14.8% in April 2020</span></li></ol>'''
phone_chart = article('Unemployment averaged 8.1% in 2020', 'U.S. unemployment rate, average of monthly rates, 2015 to 2024', phone_columns() + phone_note, 'Source: Bureau of Labor Statistics, via FRED', pad='var(--space-4)', title_size=19)
ann_list2 = f'''            <p style="margin: 0; color: var(--ink-2)">Double-click the chart where the note goes.</p>
{add_with_values()}
            <div role="grid" aria-label="Notes" style="min-width: 0">
{ann_row('Monthly peak of 14.8% in April 2020', 'Text', True)}
              <hr class="os-rule">
{ann_row('2020', 'Range', False)}
              <hr class="os-rule">
{ann_row('Jobs back to the 2019 level', 'Text', False, 'Not on the chart')}
            </div>
{text('Text', 'Monthly peak of 14.8% in April 2020')}
            <div class="os-field">
              <span class="os-field-label">Anchored at</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">
                {number("2020", "Anchor year", width=72)}
                {number("8.1", "Anchor rate", "%", 72)}
              </div>
            </div>
{check("Draw a connector to the anchor", True)}
{check("Show on phones", False, True)}
            <p class="os-field-help">On, the note stays on the chart at every width. Off, a narrow chart can move it to the numbered list below; below 400px one note stays on the chart. Here it is note 1.</p>'''
tooltip_row = lambda col, lab, fmt: f'''            <div style="display: grid; grid-template-columns: 64px minmax(0, 1fr) 72px; align-items: center; gap: var(--space-2)">
              <span style="color: var(--ink-2)">{col}</span>
              <input class="os-input" type="text" value="{lab}" aria-label="{col} label in the tooltip">
              <input class="os-input os-input-mono" type="text" value="{fmt}" aria-label="{col} format in the tooltip">
            </div>'''
tooltips = f'''            <div style="display: grid; grid-template-columns: 64px minmax(0, 1fr) 72px; gap: var(--space-2)"><span class="os-field-label">Column</span><span class="os-field-label">Label</span><span class="os-field-label">Format</span></div>
{tooltip_row("Year", "Year", "")}
{tooltip_row("Rate", "Unemployment rate (%)", ".1f")}
            <button class="os-btn-text" type="button" style="align-self: flex-start">Add a column</button>
            <p class="os-field-help">Hover the chart on Refine to check.</p>'''
ann_inner = '\n\n'.join([sec('Text', '', meta='Title, description, source and 1 more', open_=False), sec('Annotations', ann_list2, meta='3'), sec('Tooltips', tooltips, meta='Year and Rate')])
write('AnnotatePhone', page('Annotate, phone preview with a note moved below', 'The Annotate tab with the preview at phone width: the selected note with Show on phones off shows as note 1 below the chart, a note whose anchor left the data, the double-click hint with Add with values, and the tooltip columns open.',
      shell(top('Visualize'), desk(phone_chart, deskbar=deskbar('Phone', '320'), paper_style='max-width: 320px'),
            side('\n'.join([ann_inner]), tab='Annotate', footer=foot('Main', 'Layout')))))

# ---------------------------------------------------------------- 09 Tables: a column selected from its header
TBL_TITLE = 'Where unemployment was highest in 2024'
TBL_SUB = 'Annual average unemployment rate, percent. Change is in percentage points from 2023.'
TBL_SRC = 'Source: Bureau of Labor Statistics, Local Area Unemployment Statistics'
COLS = [('state', 'State', 'left'), ('rate', 'Rate, 2024', 'left'), ('change', 'Change from 2023', 'right'), ('region', 'Region', 'left'), ('trend', '2024 by month', 'left')]
sel_table = state_table(COLS, selected='change')
tbl_paper = article(TBL_TITLE, TBL_SUB, sel_table, TBL_SRC)
TBL_TABS = {'Chart type': 'ChartType', 'Refine': 'TableList', 'Annotate': 'Annotate', 'Layout': 'Layout'}
col_section = f'''        <section class="os-section">
          <div style="display: flex; align-items: center; {SEL_HEAD}">
            <button class="os-section-head" type="button" aria-expanded="true" style="flex: 1 1 auto; background: none">
              {CHEV}
              <span>Change from 2023</span>
              <span class="os-section-meta">Column</span>
            </button>
            <a class="os-btn os-btn-ghost os-btn-icon" href="TableList.dc.html" aria-label="Close column settings" style="margin-right: var(--space-1)">{ic("close")}</a>
          </div>
          <div class="os-section-body">
{text("Column heading", "Change from 2023")}
{field("Show as", selbtn("Show as", "Change"))}
{field("Alignment", segctl("Alignment", ["Automatic", "Left", "Center", "Right"], "Automatic"), stack=True)}
{field("Width", number("", "Width", "px", 88), help_="Leave empty for automatic.")}
            <div class="os-field">
              <label class="os-field-label" for="chg-fmt">Number format</label>
              <input class="os-input os-input-mono" id="chg-fmt" type="text" value="+.1f" style="width: 88px">
              <p class="os-field-help">Shows 0.8 as <span style="color: var(--ink); {NUM}">+0.8</span>.</p>
            </div>
{field("Mobile priority", selbtn("Mobile priority", "Essential · always visible"), stack=True)}
{check("Allow sorting", True)}
          </div>
        </section>'''
LIST_ROWS = [('State', 'Text'), ('Rate, 2024', 'Bar'), ('Change from 2023', 'Change'), ('Region', 'Colored category'), ('2024 by month', 'Sparkline')]
def col_list(current=None, drag=None, drop_after=None):
    rows = []
    for i, (n, m) in enumerate(LIST_ROWS):
        rows.append(reorder_row(n, m, current=(n == current), dragging=(n == drag), href='TableColumn' if n == 'Change from 2023' and current != n else '', select=True))
        if drop_after is not None and n == drop_after:
            rows.append(DROP_RULE)
    rows.append(reorder_row('Postal code', 'Hidden', checked=False, select=True))
    return f'''            <div role="grid" aria-label="Columns" style="border-top: 1px solid var(--line)">
{chr(10).join(rows)}
            </div>'''
tc_inner = '\n\n'.join([sec('Table', '', meta='Sorted by Rate, descending', open_=False), col_section,
                        sec('Columns', col_list(current='Change from 2023') + '\n            <p class="os-field-help">Click a header on the table, or a name here, to open its settings.</p>\n' + REORDER_HELP, meta='5 of 6 shown')])
write('TableColumn', page('Refine, table column selected from its header', 'A table on the Refine tab: clicking the Change header on the canvas selects that column (the engine draws the outline and the column fill), its settings open above the list in the plan’s field order, and its row in the column list is marked.',
      shell(top('Visualize', title='Highest unemployment, 2024'), desk(tbl_paper, paper_style='position: relative; max-width: 680px'), side_to(tc_inner, 'Refine', TBL_TABS, foot('ChartType', 'Annotate')))))

# ---------------------------------------------------------------- 09 Tables: Show as open (part)
def show_opt(name, glyph, hint='', sel=False):
    dis = bool(hint)
    return f'''                  <div class="os-menu-item" role="option" aria-selected="{"true" if sel else "false"}" aria-disabled="{"true" if dis else "false"}" style="min-height: 32px">
                    <span aria-hidden="true" style="display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 18px; border: 1px solid var(--line); color: {"var(--line-control)" if dis else "var(--ink-2)"}">{glyph}</span>
                    <span style="flex: 1 1 auto">{name}</span>
                    {f'<span class="os-menu-meta">{hint}</span>' if hint else ''}{CHECK if sel else ''}
                  </div>'''
G = {
    'text': '<span style="font: 400 11px/14px var(--font-mono)">+0.8</span>',
    'bar': '<svg viewBox="0 0 32 10" width="32" height="10"><rect x="0" y="2" width="22" height="6" fill="currentColor"></rect></svg>',
    'heat': '<svg viewBox="0 0 32 10" width="32" height="10"><rect x="0" y="1" width="10" height="8" fill="currentColor" opacity="0.25"></rect><rect x="11" y="1" width="10" height="8" fill="currentColor" opacity="0.55"></rect><rect x="22" y="1" width="10" height="8" fill="currentColor"></rect></svg>',
    'chg': '<svg viewBox="0 0 32 12" width="32" height="12"><rect x="2" y="1" width="28" height="10" fill="none" stroke="currentColor"></rect><path d="M8 8l3-4 3 4z" fill="currentColor"></path><rect x="16" y="5" width="10" height="2" fill="currentColor"></rect></svg>',
    'spark': '<svg viewBox="0 0 32 10" width="32" height="10"><polyline points="0,8 6,6 12,7 18,3 24,4 32,1" fill="none" stroke="currentColor" stroke-width="1.5"></polyline></svg>',
    'img': '<svg viewBox="0 0 32 12" width="32" height="12"><rect x="10" y="0.5" width="12" height="11" fill="none" stroke="currentColor"></rect><path d="M11 10l4-4 3 3 2-2 2 3z" fill="currentColor"></path></svg>',
    'flag': '<svg viewBox="0 0 32 12" width="32" height="12"><rect x="9" y="1" width="14" height="10" fill="none" stroke="currentColor"></rect><rect x="9" y="1" width="5" height="10" fill="currentColor"></rect></svg>',
    'cat': '<svg viewBox="0 0 32 10" width="32" height="10"><rect x="2" y="1" width="28" height="8" fill="currentColor" opacity="0.3"></rect></svg>',
}
show_as_field = f'''            <div class="os-field" style="position: relative">
              <span class="os-field-label">Show as</span>
              {selbtn("Show as", "Change", expanded=True, style="border-color: var(--line-strong)")}
              <div class="os-popover" style="position: absolute; left: 0; right: 0; top: 100%; z-index: 2; margin-top: 2px">
                <div class="os-menu" role="listbox" aria-label="Show as" style="min-width: 0">
{show_opt("Text", G["text"])}
{show_opt("Bar", G["bar"])}
{show_opt("Heatmap", G["heat"])}
{show_opt("Change", G["chg"], sel=True)}
{show_opt("Sparkline", G["spark"], "Needs number lists")}
{show_opt("Image", G["img"], "Needs image links")}
{show_opt("Flag", G["flag"], "Needs country codes")}
{show_opt("Colored category", G["cat"], "Needs 6 or fewer values")}
                </div>
              </div>
            </div>'''
_sa = field("Show as", selbtn("Show as", "Change"))
assert _sa in col_section
sa_inner = tc_inner.replace(_sa, show_as_field)
write('TableShowAs', page('Table column, Show as open', 'The Refine tab with a table column selected and its Show as picker open: eight ways to draw the cells, each with a small preview, and the ones its data cannot support disabled with what they need.',
      shell(top('Visualize', title='Highest unemployment, 2024'), desk(tbl_paper, paper_style='position: relative; max-width: 680px'), side_to(sa_inner, 'Refine', TBL_TABS, foot('ChartType', 'Annotate')))))

# ---------------------------------------------------------------- 09 Tables: table settings, column list mid-drag, phone preview
PH_COLS = [('state', 'State', 'left'), ('rate-plain', 'Rate, 2024', 'right'), ('change', 'Change from 2023', 'right'), ('region', 'Region', 'left'), ('trend', '2024 by month', 'left')]
ph_table = state_table(PH_COLS, fs=12, search=True)
ph_paper = article(TBL_TITLE, TBL_SUB, ph_table, TBL_SRC, pad='var(--space-4)', title_size=19)
table_settings = f'''{check("Let readers search", True)}
{field("Rows per page", selbtn("Rows per page", "10"))}
            <div class="os-field os-field-stack">
              <span class="os-field-label">Phone layout</span>
              {selbtn("Phone layout", "Horizontal scroll")}
              <p class="os-field-help">This table is wider than a phone. Priority columns + details keeps it readable.</p>
              <button class="os-btn-text" type="button" style="align-self: flex-start">Use priority columns + details</button>
            </div>
{field("Default sort", selbtn("Default sort", "Rate, 2024"))}
{field("Sort direction", segctl("Sort direction", ["Ascending", "Descending"], "Descending"), stack=True)}
{check("Sticky first column", True)}
{check("Totals row")}'''
tl_list = col_list(drag='Region', drop_after='State')
tl_inner = '\n\n'.join([sec('Table', table_settings),
                        sec('Columns', tl_list + '\n' + REORDER_HELP + '\n            <p class="os-field-help">Untick a column to leave it out of the table and of what ships.</p>', meta='5 of 6 shown')])
write('TableList', page('Refine, table settings and the column list', 'A table on the Refine tab at the phone preview: table-wide settings in the plan’s order with the phone layout suggestion, and the column list with Region mid-drag, its drop line, each name selecting its column, and a hidden column without a handle.',
      shell(top('Visualize', title='Highest unemployment, 2024'), desk(ph_paper, deskbar=deskbar('Phone', '320'), paper_style='max-width: 320px'), side_to(tl_inner, 'Refine', TBL_TABS, foot('ChartType', 'Annotate')))))

# ---------------------------------------------------------------- 10 Theme editor
HERALD = ['#1d4e89', '#e07a2f', '#2f8f5b', '#c4403a', '#7a5aa6', '#c9a227']
HFONT_B = '"Libre Franklin", "Helvetica Neue", sans-serif'
THEME_FONTS = 'https://fonts.googleapis.com/css2?family=Libre+Franklin:ital,wght@0,400;0,600;1,400&display=swap'
HPAL = {n: HERALD[i] for i, n in enumerate(['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'])}

ATTR_FOOT = '<span style="flex: none; font-size: 11px; line-height: 14px; color: var(--chart-muted)">Made with OpenChart</span>'
def ref_line(foot=''):
    svg = lines_svg(460, 190, HPAL, 700, [0, 200, 400, 600], lambda t: str(t), lambda n: n, 'Reference line chart: five company revenue series drawn in the theme palette.', font=HFONT_B, fs=11, right=70)
    return article('Amazon pulls away', 'Annual revenue, billions of US dollars', svg, 'Source: Company annual reports', font=HFONT_B, pad='var(--space-4)', title_size=18, extra_foot=foot)
def ref_bars():
    rows = ''.join(f'<div style="display: grid; grid-template-columns: 130px minmax(0, 1fr); align-items: center; gap: 8px; font-size: 11px; line-height: 15px"><span style="color: var(--chart-ink-2); text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{n}</span><span style="display: flex; align-items: center; gap: 6px"><span style="display: inline-block; height: 11px; width: {r / 5.6 * 82:.0f}%; background: {HERALD[0]}"></span><span style="font-variant-numeric: tabular-nums">{fmt1(r)}</span></span></div>' for n, c, g, r, *_ in STATES)
    return article('Highest unemployment, 2024', 'Annual average, percent', f'<div role="img" aria-label="Reference bar chart of the nine highest state unemployment rates in 2024." style="display: grid; gap: 4px">{rows}</div>', 'Source: BLS', font=HFONT_B, pad='var(--space-4)', title_size=18)
SEQ = ['#dbe6f2', '#9dbbdc', '#5b8cc2', '#1d4e89']
def ref_map():
    cells = []
    for code, (cx, cy) in TILES.items():
        r = ALL24[code]
        b = 0 if r < 3 else 1 if r < 4 else 2 if r < 5 else 3
        fill = SEQ[b]
        tc = 'var(--chart-paper)' if b >= 2 else 'var(--chart-ink)'
        cells.append(f'<rect x="{cx * 34}" y="{cy * 26}" width="32" height="24" fill="{fill}"></rect><text x="{cx * 34 + 16}" y="{cy * 26 + 16}" font-size="11" text-anchor="middle" style="fill: {tc}">{code}</text>')
    keys = ''.join(f'<span style="display: inline-flex; align-items: center; gap: 4px"><span style="width: 18px; height: 10px; background: {SEQ[i]}"></span>{t}</span>' for i, t in enumerate(['Under 3%', '3 to 3.9', '4 to 4.9', '5% and up']))
    svg = f'<svg viewBox="0 0 406 206" role="img" aria-label="Reference choropleth: states as tiles shaded by their 2024 unemployment rate, in the theme’s sequential palette." style="width: 100%; height: auto; display: block; font-family: {HFONT_B}">{"".join(cells)}</svg>'
    return article('Unemployment by state, 2024', 'Annual average unemployment rate', f'<div style="display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; color: var(--chart-ink-2)">{keys}</div>' + svg, 'Source: BLS', font=HFONT_B, pad='var(--space-4)', title_size=18)
def ref_table():
    return article('Where it rose most', 'Change in percentage points, 2023 to 2024', state_table([('state', 'State', 'left'), ('rate-plain', '2024', 'right'), ('change', 'Change', 'right')], rows=STATES[:6], font=HFONT_B, fs=12, search=False), 'Source: BLS', font=HFONT_B, pad='var(--space-4)', title_size=18)
def make_sheet(foot=''):
    return f'''<div role="group" aria-label="Reference charts drawn with the Herald theme" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); background: var(--line); gap: 1px">
          <div style="background: var(--chart-paper)">{ref_line(foot)}</div>
          <div style="background: var(--chart-paper)">{ref_bars()}</div>
          <div style="background: var(--chart-paper)">{ref_map()}</div>
          <div style="background: var(--chart-paper)">{ref_table()}</div>
        </div>'''
ref_sheet = make_sheet()
CLARITY = ['#3867d6', '#d9622b', '#2a9d8f', '#c23b5a', '#7d5bbf', '#b88a00']
CSEQ = ['#dde6f8', '#a3bbec', '#6a8fe0', '#3867d6']
def clarity(html):
    for a, b in list(zip(HERALD, CLARITY)) + list(zip(SEQ, CSEQ)):
        html = html.replace(a, b)
    return html.replace('the Herald theme', 'the Clarity theme').replace(HFONT_B, 'Inter, "Helvetica Neue", sans-serif')
theme_top = f'''  <header class="os-topbar">
    <a class="os-brand" href="Library.dc.html">
      {MARK}
      <span>OpenStudio</span>
    </a>
    <button class="os-btn os-btn-ghost" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Herald, theme menu" style="color: var(--ink); font-weight: 600; padding: 0 6px">
      <span class="os-topbar-title">Herald</span>
      {CARET.replace('aria-hidden="true"', 'aria-hidden="true" style="color: var(--muted)"')}
    </button>
    <span style="{META}">Theme</span>
    <span class="os-badge os-badge-changes" role="status">Unsaved changes</span>
    <div style="margin-left: auto; display: flex; align-items: center; gap: var(--space-2)">
      <a class="os-btn os-btn-ghost" href="Layout.dc.html">Back to the chart</a>
    </div>
  </header>'''
def theme_deskbar(view):
    cb = f'''
      <span class="os-field-label" style="margin-left: var(--space-2); white-space: nowrap">Colors as seen with</span>
      {selbtn("Colors as seen with", view, style="width: 168px")}''' if view else ''
    return f'''    <div class="os-deskbar">
      <span class="os-field-label">Preview</span>
      {segctl("Preview", ["Light", "Dark"], "Light")}{cb}
      <div class="os-deskbar-end"><span style="color: var(--muted); font-size: 12px; line-height: 16px; white-space: nowrap">Drawn with your unsaved changes</span></div>
    </div>'''
theme_head = f'''        <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-bottom: 1px solid var(--line-strong)">
{text("Name", "Herald")}
{check("Use for new charts")}
            <p class="os-field-help" style="margin: 0">New charts start with Clarity now. Charts you already made keep their theme.</p>
        </div>'''
layout_sec = f'''            <span class="os-field-label">Space between</span>
            <div style="display: grid; grid-template-columns: minmax(0, 1fr) 88px; align-items: center; gap: var(--space-2)">
              <span style="color: var(--ink-2)">Header and chart</span>
              {number("16", "Space between header and chart", "px", 88)}
              <span style="color: var(--ink-2)">Chart and footer</span>
              {number("12", "Space between chart and footer", "px", 88)}
            </div>'''
def pal_row(i, hexv, warn=''):
    word, _, rest = warn.partition('|')
    w = f'<p class="os-field-help" style="grid-column: 2 / -1; padding-bottom: 4px"><span style="color: var(--warning)">{word}</span>{rest}</p>' if warn else ''
    return f'''            <div role="row" style="display: grid; grid-template-columns: 28px 16px 20px minmax(0, 1fr) 28px; align-items: center; gap: 4px var(--space-2); min-height: 32px; border-bottom: 1px solid var(--line)">
              <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Move color {i}" style="width: 28px; min-width: 28px; cursor: grab">{ic("dots-six-vertical")}</button>
              <span style="{NUM}; color: var(--muted)">{i}</span>
              <button class="os-swatch" type="button" aria-label="Color {i}, {hexv}" style="--os-color: {hexv}"></button>
              <input class="os-input os-input-mono" type="text" value="{hexv}" style="min-width: 0; width: 100%" aria-label="Color {i} hex"{' aria-invalid="false"' if not warn else ''}>
              <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Remove color {i}">{ic("close")}</button>
              {w}
            </div>'''
def strip(label, colors):
    return f'''            <div class="os-field">
              <span class="os-field-label">{label}</span>
              <button class="os-select" type="button" aria-haspopup="listbox" aria-label="{label if 'palette' in label.lower() else label + ' palette'}" style="display: flex; align-items: center; gap: var(--space-2)"><span class="os-palette-strip" style="flex: 1 1 auto">{"".join(f'<i style="--os-color: {c}"></i>' for c in colors)}</span>{CARET}</button>
            </div>'''
def sw(label, hexv):
    return field(label, f'<div class="os-swatch-field"><button class="os-swatch" type="button" aria-label="{label}, {hexv}" style="--os-color: {hexv}"></button><input class="os-input os-input-mono" type="text" value="{hexv}" aria-label="{label} hex"></div>')
colors_sec = f'''{sw("Background", "#ffffff")}
{sw("Text", "#1b1b1b")}
{sw("Grid lines", "#e2e2e2")}
            <span class="os-field-label" style="margin-top: var(--space-1)">Categorical palette</span>
            <div role="grid" aria-label="Categorical palette, in order" style="border-top: 1px solid var(--line)">
{pal_row(1, HERALD[0])}
{pal_row(2, HERALD[1])}
{pal_row(3, HERALD[2])}
{pal_row(4, HERALD[3])}
{pal_row(5, HERALD[4])}
{pal_row(6, HERALD[5])}
            </div>
{REORDER_HELP}
            <div style="display: flex; gap: var(--space-3)"><button class="os-btn-text" type="button">Add a color</button><button class="os-btn-text" type="button">Paste hex values</button></div>
{strip("Sequential", SEQ)}
{strip("Diverging", ["#c4403a", "#e9a29d", "#f1f1ee", "#9dbbdc", "#1d4e89"])}
            <div class="os-field">
              <span class="os-field-label">Dark variant</span>
              <span style="color: var(--ink-2)">Made from these colors</span>
            </div>'''
theme_foot = '''    <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-top: 1px solid var(--line)">
      <p class="os-field-help" style="margin: 0">After you save, charts using Herald show “Theme updated” in Layout. Nothing changes until their author applies it.</p>
      <div style="display: flex; justify-content: space-between; gap: var(--space-2)"><button class="os-btn" type="button">Discard changes</button><button class="os-btn os-btn-primary" type="button">Save theme</button></div>
    </div>'''
def theme_side(sections):
    return f'''  <aside class="os-side" aria-label="Theme settings" style="grid-template-rows: minmax(0, 1fr) auto">
    <div class="os-side-scroll">
      <div class="os-inspector">
{theme_head}
{sections}
      </div>
    </div>
{theme_foot}
  </aside>'''
def theme_row(name, note, colors, current=False):
    sty = 'border-left: 2px solid transparent; border-bottom: 1px solid var(--line)'
    if current:
        sty += '; background: var(--panel); border-left-color: var(--accent)'
    sw_ = ''.join(f'<i style="--os-color: {c}"></i>' for c in colors)
    return f'''      <div role="row" aria-selected="{"true" if current else "false"}" style="{sty}">
        <span role="gridcell" style="display: contents"><a href="#" style="display: flex; flex-direction: column; gap: 4px; padding: var(--space-2) var(--space-3) var(--space-2) 10px; text-decoration: none; color: var(--ink)">
          <span style="display: flex; align-items: baseline; gap: var(--space-2)"><span style="flex: 1 1 auto; font-weight: {600 if current else 400}">{name}</span><span style="{META}">{note}</span></span>
          <span class="os-palette-strip" style="width: 72px">{sw_}</span>
        </a></span>
      </div>'''
CLARITY3, BROAD3, WIRE3, HC3 = ['#3867d6', '#d9622b', '#2a9d8f'], ['#1b1b1b', '#9b2f2f', '#5c6b7a'], ['#0b5cad', '#e0a100', '#6c717a'], ['#000000', '#0057d9', '#d93a00']
THEME_LIST = f'''  <nav aria-label="Themes" style="grid-row: 2; display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line-strong); background: var(--canvas)">
    <div role="grid" aria-label="Themes" style="flex: 1 1 auto; overflow-y: auto">
{theme_row("Clarity", "Built in", CLARITY3)}
{theme_row("Broadsheet", "Built in", BROAD3)}
{theme_row("Wire", "Built in", WIRE3)}
{theme_row("High contrast", "Built in", HC3)}
{theme_row("Herald", "14 charts", HERALD[:3], True)}
{theme_row("Herald Sport", "3 charts", ["#0b6e4f", "#f2a541", "#1b1b1b"])}
    </div>
    <div style="display: flex; gap: var(--space-3); padding: var(--space-3); border-top: 1px solid var(--line)">
      <button class="os-btn" type="button">Duplicate</button>
      <button class="os-btn-text" type="button" aria-haspopup="dialog" style="align-self: center">Import</button>
    </div>
  </nav>'''
def theme_page(name, title, desc, sections, view, h=900, brand=False):
    html = page(title, desc, h=h, body=shell(theme_top, THEME_LIST, desk(make_sheet(ATTR_FOOT) if brand else ref_sheet, deskbar=theme_deskbar(view), paper_style='max-width: 1040px; border: 1px solid var(--line)'), theme_side(sections)))
    html = html.replace('<div class="os-shell" style="', '<div class="os-shell" style="grid-template-columns: 208px minmax(0, 1fr) var(--inspector-w); ', 1)
    return html.replace('<link rel="stylesheet" href="https://fonts.googleapis.com', f'<link rel="stylesheet" href="{THEME_FONTS}">\n<link rel="stylesheet" href="https://fonts.googleapis.com', 1)
write('ThemeColors', theme_page('ThemeColors', 'Theme editor, colors', 'The theme editor with Colors open: built-ins first in the list, base colors, the categorical palette in order with the phase 4 color-blindness and contrast flags, sequential and diverging palettes, and four reference charts updating live.',
      '\n\n'.join([sec('Typography', '', meta='Herald Sans', open_=False), sec('Colors', colors_sec, meta='6 categorical'), sec('Footer', '', meta='Attribution off', open_=False), sec('Layout', layout_sec, meta='16 and 12 px')]), 'Full color', h=1000))

def size_row(label, size, weight):
    return f'''            <div style="display: grid; grid-template-columns: minmax(0, 1fr) 72px 108px; align-items: center; gap: var(--space-2)">
              <span style="color: var(--ink-2)">{label}</span>
              {number(size, f"{label} size", "px", 72)}
              {selbtn(f"{label} weight", weight)}
            </div>'''
def font_file(name, kb):
    return f'''            <div style="display: flex; align-items: center; gap: var(--space-2); min-height: 28px; border-bottom: 1px solid var(--line)">
              <span style="flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {NUM}; color: var(--ink)">{name}</span>
              <span style="{META}">{kb}</span>
              <button class="os-btn-text" type="button">Remove</button>
            </div>'''
type_sec = f'''{field("Font", selbtn("Body font", "Herald Sans"))}
            <span class="os-field-label" style="margin-top: var(--space-1)">Uploaded fonts, 3 of 4</span>
            <div style="border-top: 1px solid var(--line)">
{font_file("HeraldSans-Regular.woff2", "41 KB")}
{font_file("HeraldSans-SemiBold.woff2", "42 KB")}
{font_file("HeraldSans-Italic.woff2", "44 KB")}
            </div>
            <div class="os-dropzone is-error" style="padding: var(--space-4) var(--space-3)">
              <p class="os-dropzone-title" style="font-size: 17px; line-height: 22px">Drop WOFF2 files here</p>
              <p style="font-size: 12px; line-height: 16px">Up to 2 MB per file and four files per theme.</p>
              <button class="os-btn" type="button" aria-describedby="font-err">Choose files</button>
            </div>
            <p class="os-field-error" id="font-err" role="alert" style="margin: 0; font: 500 12px/16px var(--font-sans)">HeraldSans-Bold.otf: This file is not a WOFF2 font. Convert it to WOFF2 and upload it again.</p>
            <label class="os-choice" style="align-items: flex-start"><input class="os-checkbox" type="checkbox" checked required aria-describedby="lic-help"><span>I may embed this font in published charts</span></label>
            <p class="os-field-help" id="lic-help">Fonts ship inside every export and embed. Uploading needs this box ticked.</p>
            <div style="display: grid; grid-template-columns: minmax(0, 1fr) 72px 108px; gap: var(--space-2); margin-top: var(--space-1)"><span class="os-field-label">Text</span><span class="os-field-label">Size</span><span class="os-field-label">Weight</span></div>
{size_row("Title", "22", "Semibold")}
{size_row("Description", "14", "Regular")}
{size_row("Axis labels", "11", "Regular")}
{size_row("Notes and source", "11", "Regular")}'''
footer_sec = f'''{check("Include OpenChart attribution", True, True)}
            <p class="os-field-help">The default for charts using this theme. Each chart can still change it in Layout.</p>'''
write('ThemeType', theme_page('ThemeType', 'Theme editor, type and footer', 'The theme editor with Typography and Footer open: the font from uploaded WOFF2 files with the embedding checkbox and the limits, a refused OTF file, text sizes and weights, and the credit default.',
      '\n\n'.join([sec('Typography', type_sec, meta='Herald Sans'), sec('Colors', '', meta='6 categorical', open_=False), sec('Footer', footer_sec, meta='Attribution on'), sec('Layout', layout_sec, meta='16 and 12 px')]), None, h=1260, brand=True))

# ---------------------------------------------------------------- 11 Publish: social card size with a live thumbnail
pub_svg = lines_svg(VAL_W, 268, gray, 700, [0, 200, 400, 600], lambda t: f'${t}bn' if t == 600 else str(t), lambda n: n,
                    'Line chart of annual revenue for five companies, 2018 to 2024, with Amazon highlighted. Amazon reached 638 billion dollars in 2024; the others are drawn in gray.', bold=('Amazon',))
pub_chart = article('Amazon pulls away from the rest of Big Tech', 'Annual revenue, billions of US dollars, 2018 to 2024', pub_svg, 'Source: Company annual reports. Apple and Microsoft report by fiscal year.')
def opt(name, meta, sel=False):
    return f'                  <div class="os-menu-item" role="option" aria-selected="{"true" if sel else "false"}"><span style="flex: 1 1 auto">{name}</span><span class="os-menu-meta">{meta}</span>{CHECK if sel else ""}</div>'
size_pop = f"""              <div class="os-popover" style="position: absolute; left: 0; right: 0; top: 100%; z-index: 3; margin-top: 2px">
                <div class="os-menu" role="listbox" aria-label="Size" style="min-width: 0">
{opt("Chart size", "620 × 440")}
{opt("Phone", "320 wide")}
{opt("Tablet", "768 wide")}
{opt("Desktop", "1280 wide")}
                  <hr class="os-menu-rule">
{opt("Social card", "1200 × 630", True)}
{opt("Square", "1080 × 1080")}
                  <hr class="os-menu-rule">
                  <div class="os-menu-item" role="option" aria-selected="false"><span style="flex: 1 1 auto">Custom width</span></div>
                </div>
              </div>"""
image_sec = f"""{field("Format", segctl("Format", ["PNG", "SVG", "JPG"], "PNG"))}
            <div class="os-field" style="position: relative">
              <span class="os-field-label">Size</span>
              {selbtn("Size", "Social card, 1200 × 630", expanded=True, style="border-color: var(--line-strong)")}
{size_pop}
            </div>
{field("Scale", segctl("Scale", ["1x", "2x", "3x"], "2x"))}
{field("Background", segctl("Background", ["Theme", "Transparent"], "Theme"))}
{check("Chart only, without title and footer")}
            <div style="display: flex; align-items: center; gap: var(--space-3)"><button class="os-btn" type="button">Export image</button><span style="{META}">amazon-pulls-away.png, 2400&nbsp;×&nbsp;1260</span></div>"""
pub_checks = sec('Checks', '', meta='None open', open_=False)
embed_lead = '            <p style="margin: 0">A folder to upload to your own site: the page, the chart’s data, the script, the fonts and a fallback image.</p>'
ships2 = """        <div style="display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-3); border-bottom: 1px solid var(--line)">
          <p style="margin: 0"><span style="color: var(--ink); font-weight: 600">What leaves with the chart:</span> the year, Series and Value columns, 35 rows. Nothing else is in this project.</p>
          <button class="os-btn-text" type="button" style="align-self: flex-start">Download data</button>
        </div>"""
pub_embed = f"""{embed_lead}
            <div style="display: flex; align-items: center; gap: var(--space-3)"><button class="os-btn os-btn-primary" type="button">Download embed</button><button class="os-btn-text" type="button">Test locally</button></div>
{field("Code", segctl("Code", ["Responsive", "Iframe"], "Responsive"))}"""
write('PublishSized', page('Publish, image at a social card size', 'The Publish step choosing an export size: Checks, Embed and Image in order with Download embed still the primary, the size presets open with Social card chosen, and the caption naming the file and its pixel size.',
      shell(top('Publish', title='Big Tech revenue', checks=False), desk(pub_chart),
            side('\n\n'.join([pub_checks, ships2, sec('Embed', pub_embed), sec('Image', image_sec)]), label='Publish', footer=foot('RefineHighlight')))))


# ---------------------------------------------------------------- small charts for the variant screens, drawn in the chart's font and tokens
import math
CF = 'font-family: var(--font-chart)'
def _svg(W, H, label, inner):
    return f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{label}" style="width: 100%; height: auto; display: block; {CF}">{inner}</svg>'
def hbars_svg(items, label, colors=None, vmax=6, W=VAL_W, fmt=lambda v: f'{v:.1f}%'):
    left, rh, top_ = 150, 26, 6
    H = top_ + rh * len(items) + 22
    sc = (W - left - 48) / vmax
    out = []
    for t in range(0, vmax + 1, 2):
        x = left + t * sc
        out.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{top_}" y2="{H - 20}" stroke="var(--chart-grid)"/><text x="{x:.1f}" y="{H - 6}" font-size="11" fill="var(--chart-muted)" text-anchor="middle">{t}%</text>')
    for i, (n, v) in enumerate(items):
        y = top_ + i * rh
        c = (colors or {}).get(n, 'var(--sample-1)')
        out.append(f'<text x="{left - 8}" y="{y + 16}" font-size="12" fill="var(--chart-ink)" text-anchor="end">{n}</text><rect x="{left}" y="{y + 5}" width="{v * sc:.1f}" height="15" fill="{c}"/><text x="{left + v * sc + 6:.1f}" y="{y + 16}" font-size="11" fill="var(--chart-ink-2)">{fmt(v)}</text>')
    return _svg(W, H, label, ''.join(out))
def donut_svg(parts, label, W=VAL_W, H=250):
    cx, cy, r, r2 = 130, H / 2, 105, 63
    tot = sum(v for _, v, _ in parts); a = -math.pi / 2; out = []
    for n, v, c in parts:
        b = a + 2 * math.pi * v / tot; lg = 1 if b - a > math.pi else 0
        p1 = (cx + r * math.cos(a), cy + r * math.sin(a)); p2 = (cx + r * math.cos(b), cy + r * math.sin(b))
        q1 = (cx + r2 * math.cos(b), cy + r2 * math.sin(b)); q2 = (cx + r2 * math.cos(a), cy + r2 * math.sin(a))
        out.append(f'<path d="M{p1[0]:.1f} {p1[1]:.1f}A{r} {r} 0 {lg} 1 {p2[0]:.1f} {p2[1]:.1f}L{q1[0]:.1f} {q1[1]:.1f}A{r2} {r2} 0 {lg} 0 {q2[0]:.1f} {q2[1]:.1f}Z" fill="{c}" stroke="var(--chart-paper)" stroke-width="1.5"/>')
        m = (a + b) / 2; lr = (r + r2) / 2
        out.append(f'<text x="{cx + lr * math.cos(m):.1f}" y="{cy + lr * math.sin(m) + 4:.1f}" font-size="11" fill="#fff" text-anchor="middle">{round(100 * v / tot)}%</text>')
        a = b
    for i, (n, v, c) in enumerate(parts):
        y = 60 + i * 26
        out.append(f'<rect x="290" y="{y - 10}" width="12" height="12" fill="{c}"/><text x="310" y="{y}" font-size="12" fill="var(--chart-ink)">{n}</text>')
    return _svg(W, H, label, ''.join(out))
def xy_frame(W, H, l, b, xs, ys, xl, yl, t=8):
    out = []
    for v, x in xs: out.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{t}" y2="{H - b}" stroke="var(--chart-grid)"/><text x="{x:.1f}" y="{H - b + 16}" font-size="11" fill="var(--chart-muted)" text-anchor="middle">{v}</text>')
    for v, y in ys: out.append(f'<line x1="{l}" x2="{W - 12}" y1="{y:.1f}" y2="{y:.1f}" stroke="var(--chart-grid)"/><text x="{l - 6}" y="{y + 4:.1f}" font-size="11" fill="var(--chart-muted)" text-anchor="end">{v}</text>')
    out.append(f'<text x="{(l + W) / 2:.0f}" y="{H - 4}" font-size="11" fill="var(--chart-ink-2)" text-anchor="middle">{xl}</text><text x="12" y="{(H - b) / 2:.0f}" font-size="11" fill="var(--chart-ink-2)" transform="rotate(-90 12 {(H - b) / 2:.0f})" text-anchor="middle">{yl}</text>')
    return out
def scatter_svg(label, W=VAL_W, H=300):
    l, b, lo, hi = 46, 40, 3.5, 5.5
    X = lambda v: l + (v - lo) / (hi - lo) * (W - l - 12); Y = lambda v: 32 + (hi - v) / (hi - lo) * (H - b - 32)
    out = xy_frame(W, H, l, b, [(f'{t:.1f}', X(t)) for t in (3.5, 4.0, 4.5, 5.0, 5.5)], [(f'{t:.1f}', Y(t)) for t in (3.5, 4.0, 4.5, 5.0, 5.5)], 'Rate, 2023', 'Rate, 2024', t=32)
    for n, ab, reg, r24, r23, _ in STATES:
        out.append(f'<circle cx="{X(r23):.1f}" cy="{Y(r24):.1f}" r="5" fill="{REGION_COLOR[reg]}" fill-opacity="0.85"/><text x="{X(r23) + 8:.1f}" y="{Y(r24) + 4:.1f}" font-size="10" fill="var(--chart-ink-2)">{ab}</text>')
    for i, reg in enumerate(REGION_COLOR):
        out.append(f'<circle cx="{l + 14 + i * 90}" cy="14" r="5" fill="{REGION_COLOR[reg]}"/><text x="{l + 24 + i * 90}" y="18" font-size="11" fill="var(--chart-ink)">{reg}</text>')
    return _svg(W, H, label, ''.join(out))
def dumbbell_svg(label, W=VAL_W):
    left, rh, lo, hi = 150, 26, 3.5, 6.0
    H = 6 + rh * len(STATES) + 22
    X = lambda v: left + (v - lo) / (hi - lo) * (W - left - 20)
    out = [f'<line x1="{X(t):.1f}" x2="{X(t):.1f}" y1="6" y2="{H - 20}" stroke="var(--chart-grid)"/><text x="{X(t):.1f}" y="{H - 6}" font-size="11" fill="var(--chart-muted)" text-anchor="middle">{t:.1f}%</text>' for t in (3.5, 4.5, 5.5)]
    for i, (n, ab, reg, r24, r23, _) in enumerate(STATES):
        y = 6 + i * rh + 12
        out.append(f'<text x="{left - 8}" y="{y + 4}" font-size="12" fill="var(--chart-ink)" text-anchor="end">{n}</text><line x1="{X(r23):.1f}" x2="{X(r24):.1f}" y1="{y}" y2="{y}" stroke="var(--chart-muted)" stroke-width="2"/><circle cx="{X(r23):.1f}" cy="{y}" r="4" fill="var(--chart-muted)"/><circle cx="{X(r24):.1f}" cy="{y}" r="4" fill="var(--chart-highlight)"/>')
    return _svg(W, H, label, ''.join(out))
def hist_svg(label, W=VAL_W, H=260):
    bins = [0] * 8
    for v in ALL24.values(): bins[min(7, int((v - 1.5) / 0.5))] += 1
    l, b = 40, 40; bw = (W - l - 12) / 8; Y = lambda c: 8 + (16 - c) / 16 * (H - b - 8)
    out = xy_frame(W, H, l, b, [(f'{1.5 + i * 0.5:.1f}', l + i * bw) for i in range(0, 9, 2)], [(str(t), Y(t)) for t in (0, 4, 8, 12, 16)], 'Rate, 2024 (%)', 'States')
    for i, c in enumerate(bins):
        out.append(f'<rect x="{l + i * bw + 1:.1f}" y="{Y(c):.1f}" width="{bw - 2:.1f}" height="{Y(0) - Y(c):.1f}" fill="var(--sample-1)"/>')
    return _svg(W, H, label, ''.join(out))
def cols51_svg(label, W=VAL_W, H=240):
    vals = sorted(ALL24.items(), key=lambda kv: -kv[1]); l, b = 30, 30
    cw = (W - l - 8) / len(vals); Y = lambda v: 8 + (6 - v) / 6 * (H - b - 8)
    cyc = ['var(--sample-1)', 'var(--sample-2)', 'var(--sample-3)', 'var(--sample-4)', 'var(--sample-5)', '#6d597a', '#4c956c', '#e07a5f', '#3d5a80', '#98c1d9', '#bc4749', '#8a6d3b']
    out = xy_frame(W, H, l, b, [], [(f'{t}%', Y(t)) for t in (0, 2, 4, 6)], 'States, highest rate first', '')
    out += [f'<rect x="{l + i * cw + 0.5:.1f}" y="{Y(v):.1f}" width="{cw - 1:.1f}" height="{Y(0) - Y(v):.1f}" fill="{cyc[i % 12]}"/>' for i, (ab, v) in enumerate(vals)]
    return _svg(W, H, label, ''.join(out))
STATE_RATES = [(n, r24) for n, ab, reg, r24, r23, _ in STATES]
st_title = 'Where unemployment was highest in 2024'
st_sub = 'Annual average unemployment rate, percent'
st_src = 'Source: Bureau of Labor Statistics, Local Area Unemployment Statistics'
by_hand = ['Nevada', 'California', 'District of Columbia', 'Illinois', 'Kentucky', 'Michigan']  # the current order; California is mid-drag
sorted_paper = article(st_title, st_sub, hbars_svg([(n, dict(STATE_RATES)[n]) for n in by_hand], 'Bar chart of six states in a hand-set order.'), st_src)
states_paper = article(st_title, st_sub, hbars_svg(STATE_RATES, 'Bar chart of nine states by 2024 unemployment rate, highest first: Nevada 5.4%.'), st_src)
region_avg = {}
for n, ab, reg, r24, r23, _ in STATES: region_avg.setdefault(reg, []).append(r24)
REG4 = sorted([(r, round(sum(v) / len(v), 1)) for r, v in region_avg.items()], key=lambda kv: -kv[1])
contrast_paper = article('Unemployment by region, 2024', 'Average of the states shown, percent', hbars_svg(REG4, 'Bar chart of four regions; West is drawn in a pale yellow.', colors={'West': '#f2d16b', 'South': 'var(--sample-2)', 'Midwest': 'var(--sample-3)', 'Northeast': 'var(--sample-4)'}), st_src)
many_paper = article('Unemployment in every state, 2024', 'Annual average unemployment rate, percent', cols51_svg('Column chart of 51 states, colored by state; the colors repeat.'), st_src)
REV24 = [(n, REV[n][-1], PAL[n]) for n in WIDE_ORDER]
donut_paper = article('Amazon earns the largest share of Big Tech revenue', 'Share of combined 2024 revenue', donut_svg(REV24, 'Donut chart of 2024 revenue share for five companies.'), 'Source: Company annual reports.')
scatter_paper = article('Most states’ unemployment rose from 2023 to 2024', 'Unemployment rate, percent, by state', scatter_svg('Scatter plot of nine states, 2023 rate across and 2024 rate up.'), st_src)
range_paper = article('Unemployment rose in every state shown', 'Rate in 2023 (gray dot) and 2024 (orange dot), percent', dumbbell_svg('Range plot of nine states from the 2023 rate to the 2024 rate.'), st_src)
hist_paper = article('Most states had unemployment between 3% and 4.5%', 'Number of states by 2024 unemployment rate', hist_svg('Histogram of 51 states by 2024 unemployment rate.'), st_src)

# ---------------------------------------------------------------- 07 Annotate variants: placing notes before and after placement tools, range and line settings
typed_range = f"""{field("Type", segctl("Note type", ["Text", "Range", "Line"], "Range"))}
            <div class="os-field">
              <span class="os-field-label">Anchored at</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">{number("2020", "Range start year", width=72)}<span style="color: var(--muted); font-size: 12px">to</span>{number("2021", "Range end year", width=72)}</div>
            </div>
{text("Label", "Pandemic recession")}
            <button class="os-btn" type="button" style="align-self: flex-start">Add range</button>"""
def list3(sel=None):
    rows = [('Monthly peak of 14.8% in April 2020', 'Text'), ('Pandemic recession', 'Range'), ('Pre-pandemic low', 'Line')]
    return '            <div role="grid" aria-label="Notes" style="min-width: 0">\n' + '\n              <hr class="os-rule">\n'.join(ann_row(l, k, l == sel) for l, k in rows) + '\n            </div>'
v_p2 = insp(sec('Annotations', f"""            <p style="margin: 0; color: var(--ink-2)">Double-click the chart where the note goes.</p>
{add_with_values(True, typed_range)}
{list3()}""", meta='3'))
v_armed = insp(sec('Annotations', f"""{field("Add", segctl("Add a note", ["Text", "Range", "Line"], "Range"), stack=True)}
            <p class="os-field-help" role="status">Drag across the years on the chart to place the range. Esc turns Range off.</p>
{add_with_values()}
{list3()}""", meta='3'))
v_pie = insp(sec('Annotations', f"""{field("Add", segctl("Add a note", ["Text", "Range", "Line"], None, disabled=("Range", "Line")), stack=True)}
            <p class="os-field-help">Range and Line need an axis of numbers or dates, and a donut has none. Text notes still work.</p>
{add_with_values()}
            <p class="os-field-help">No notes yet.</p>""", meta='None'))
v_range = insp(sec('Annotations', f"""{list3('Pandemic recession')}
{text("Label", "Pandemic recession")}
            <div class="os-field">
              <span class="os-field-label">Anchored at</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">{number("2020", "Range start year", width=72)}<span style="color: var(--muted); font-size: 12px">to</span>{number("2021", "Range end year", width=72)}</div>
            </div>
{check("Show on phones", True, True)}""", meta='3'))
v_line = insp(sec('Annotations', f"""{list3('Pre-pandemic low')}
{text("Label", "Pre-pandemic low")}
            <div class="os-field">
              <span class="os-field-label">Anchored at</span>
              <label class="os-number" style="width: 88px; border-color: var(--danger)"><input type="text" inputmode="decimal" value="3,5" aria-label="Line value" aria-invalid="true" aria-describedby="line-err"><span class="os-number-unit">%</span></label>
              <p class="os-field-error" id="line-err" style="grid-column: -2 / -1; margin: 0; font: 500 11px/14px var(--font-sans)">Use a numeric anchor on a numeric axis.</p>
            </div>
{check("Show on phones", True, True)}""", meta='3'))
ann_text_closed = closed('Text', 'Title, description, source and 1 more'); ann_tips = closed('Tooltips', 'Year and Rate')
ANN_HINT = deskbar_hint('Double-click text to edit. Drag notes to move them.')
def ann_screen(sec_, paper=CHART, overlay='', hint=ANN_HINT, title='Unemployment rate'):
    return vis_screen(paper + overlay, [ann_text_closed, unwrap(sec_), ann_tips], 'Annotate', title=title, deskbar_=hint, paper_style='position: relative')
band = lambda style, label, text='': f'<div role="group" aria-label="{label}" style="position: absolute; left: 326px; top: 94px; width: 106px; height: 244px; {style}"><span style="position: absolute; left: 4px; top: 2px; font: 500 10px/14px var(--font-chart); color: var(--chart-ink-2); white-space: nowrap">{text}</span></div>'
armed_band = band('background: color-mix(in srgb, var(--accent) 14%, transparent); outline: 1px dashed var(--accent); cursor: col-resize', 'Range being dragged, 2020 to 2021')
sel_band = band('outline: 1px solid var(--accent); cursor: move', 'Selected range note: Pandemic recession', 'Pandemic recession')
HANDLE = 'position: absolute; width: 7px; height: 7px; background: var(--accent)'
sel_band = sel_band.replace('</span></div>', '</span>' + sel_tag('Range note', 'left: -1px; bottom: calc(100% + 5px)') + f'<span aria-hidden="true" style="{HANDLE}; left: -4px; top: calc(50% - 4px)"></span><span aria-hidden="true" style="{HANDLE}; right: -4px; top: calc(50% - 4px)"></span></div>', 1)
v_src = insp(sec('Text', f'''{text("Title", "Unemployment averaged 8.1% in 2020")}
{text("Description", "U.S. unemployment rate, average of monthly rates, 2015 to 2024", rows=2)}
{text("Notes", placeholder="Method, caveats or definitions, shown under the chart", rows=2)}
{text("Source name", "Bureau of Labor Statistics, via FRED")}
{text("Source link", "https://fred.stlouisfed.org/series/UNRATE", help_="Readers can follow the source name to this page.")}
{text("Byline", placeholder="Name or desk", help_="Shown in the footer when filled in.")}'''), closed('Annotations', '3'))
screens_page('AnnotateVariants', 'Annotate, placing notes and range and line settings', 'Five Annotate screens: double-click placement with the typed Add with values form (phases 2 and 3), the Range tool armed while a range is dragged (phase 4), Range and Line disabled on a donut, and a selected range note and a line note whose anchor is refused.', [
    ('Phases 2 and 3: double-click to place, typed form for keyboard and touch', ann_screen(v_p2)),
    ('Phase 4, gated on RFC 21’s placement tools: the Range tool armed, a range mid-drag', ann_screen(v_armed, overlay=armed_band)),
    ('Phase 4 on a donut: Range and Line disabled with the reason', ann_screen(v_pie, paper=donut_paper, title='Big Tech revenue share')),
    ('A range note selected', ann_screen(v_range, overlay=sel_band)),
    ('A line note selected, anchor refused', ann_screen(v_line)),
    ('Phase 5, gated on RFC 21’s source link: the Source link field', vis_screen(CHART, [unwrap(v_src), ann_tips], 'Annotate', deskbar_=ANN_HINT, paper_style='position: relative'))], cols=3)

# ---------------------------------------------------------------- 05 Columns roles, the repeats alert and banner, a focused dimmed tile
def cols_block(inner):
    return f"""        <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-bottom: 1px solid var(--line)">
{inner}
        </div>"""
r_scatter = insp(cols_block(f"""{field("X", selbtn("X", "Rate, 2023"))}
{field("Y", selbtn("Y", "Rate, 2024"))}
{field("Size", selbtn("Size", "None"))}
{field("Group by", selbtn("Group by", "Region"))}
            <p class="os-field-help">A column in Size turns the dots into bubbles.</p>"""))
r_range = insp(cols_block(f"""{field("Labels", selbtn("Labels", "State"))}
{field("Start", selbtn("Start", "Rate, 2023"))}
{field("End", selbtn("End", "Rate, 2024"))}
            <p class="os-field-help">Each row draws a line from Start to End.</p>"""))
r_hist = insp(cols_block(f"""{field("Values", selbtn("Values", "Rate, 2024"))}
            <p class="os-field-help">Histograms take one value column and count the rows in each band.</p>"""))
REP_TEXT = '3 categories repeat.'
REP_BTNS = '<div style="display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2)"><button class="os-btn" type="button">Sum</button><button class="os-btn" type="button">Average</button><button class="os-btn" type="button">Show a table</button></div>'
r_alert = insp(cols_block(f"""{field("Labels", selbtn("Labels", "Region"))}
{field("Values", selbtn("Values", "Rate, 2024"))}
{field("Group by", selbtn("Group by", "None"))}
            <div class="os-notice os-notice-warning" role="alert">
              <p class="os-notice-title">{WARN}Bar was not applied</p>
              <p>{REP_TEXT} West has 4 rows, South 2 and Midwest 2. Sum them, average them, or show a table.</p>
              {REP_BTNS}
            </div>"""), group("Suggested for your data", [tile("Bar", "bar"), tile("Column", "col"), tile("Donut", "donut", "m2")]))
rep_banner = f"""      <div style="display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-4); background: var(--panel)">
        <div class="os-notice os-notice-warning" style="background: var(--canvas)">
          <p class="os-notice-title">{WARN}This file’s rows repeat.</p>
          <p>{REP_TEXT} West has 4 rows, South 2 and Midwest 2. Sum them, average them, or show a table. Your choice is added to the Data recipe, where you can remove it.</p>
          {REP_BTNS}
        </div>
        <div style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-6); background: var(--chart-paper); border: 1px solid var(--line)">
          <h1 style="margin: 0; font-family: var(--font-chart); font-size: 22px; line-height: 28px; font-weight: 700; color: var(--chart-ink)">Unemployment by region, 2024</h1>
          <p style="margin: 0; font-family: var(--font-chart); font-size: 14px; line-height: 20px; color: var(--chart-ink-2)">Annual average unemployment rate, percent</p>
          <div style="height: 120px; border-bottom: 1px solid var(--chart-ink); background: repeating-linear-gradient(to bottom, transparent 0 39px, var(--chart-grid) 39px 40px)"></div>
        </div>
      </div>"""
GALLERY = [("Bars", [("Bar", "bar", "m"), ("Stacked bar", "sbar", "m"), ("Grouped bar", "gbar", "m"), ("Split bars", "split", "m"), ("Lollipop", "lolli", "s"), ("Dot plot", "dot", "m"), ("Range plot", "range", "s")]),
           ("Columns", [("Column", "col", "m"), ("Stacked column", "scol", "m"), ("Grouped column", "gcol", "m")]),
           ("Lines and areas", [("Line", "line", "s"), ("Area", "area", "m"), ("Stacked area", "sarea", "m")]),
           ("Parts of a whole", [("Pie", "pie", "m"), ("Donut", "donut", "m")]),
           ("Distribution", [("Histogram", "hist", "m")]),
           ("Correlation", [("Scatter", "scatter", "m2")]),
           ("Tables and maps", [("Table", "table", "s")])]
def gallery(pressed, dimmed=None, suggested=None, question='Comparison', focus=None, from_group=None):
    """The Chart type tab below Columns: the question, Suggested and the full catalog (technical/05) with one type in use."""
    dimmed = dimmed or {}
    out = [] if from_group else ["        <div style=\"padding: var(--space-3) var(--space-3) 0\">\n" + field("What do you want to show?", selbtn("What do you want to show?", question), stack=True) + "\n        </div>"]
    if suggested and not from_group:
        out.append(group("Suggested for your data", [tile(n, k, c, hint=('In use' if n == pressed else '')) for n, k, c in suggested]))
    gs = GALLERY[[g for g, _ in GALLERY].index(from_group):] if from_group else GALLERY
    for g, ts in gs:
        tl = []
        for n, k, c in ts:
            ex = "; outline: 2px solid var(--accent); outline-offset: 2px" if n == focus else ''
            tl.append(tile(n, k, c, pressed=(n == pressed), hint=dimmed.get(n, ''), disabled=(n in dimmed), extra=ex))
        sec_ = group(g, tl)
        out.append(sec_)
    return '\n'.join(out)
def ct_screen(paper, cols, gal, title, before_stage='', rows=''):
    return vis_screen(paper, [cols, gal], 'Chart type', title=title, before_stage=before_stage, rows=rows)
SCAT_SUG = [("Scatter", "scatter", "m2"), ("Range plot", "range", "s"), ("Dot plot", "dot", "m")]
tbl_paper_cr = article(TBL_TITLE, TBL_SUB, state_table(COLS), TBL_SRC)
rep_notice = f"""    <div class="os-notice os-notice-warning" role="alert" style="margin: var(--space-4) var(--space-4) 0">
      <p class="os-notice-title">{WARN}This file’s rows repeat.</p>
      <p>{REP_TEXT} West has 4 rows, South 2 and Midwest 2. Sum them, average them, or show a table. Your choice is added to the Data recipe, where you can remove it.</p>
      {REP_BTNS}
    </div>
"""
alert_cols = unwrap(r_alert).split('        <section class="os-section"')[0].rstrip()
def roles_block(labels, values):
    return cols_block(f"""{field("Labels", selbtn("Labels", labels))}
{field("Values", selbtn("Values", values))}
{field("Group by", selbtn("Group by", "None"))}""")
screens_page('ColumnsRoles', 'Chart type, column roles, repeated categories and tile focus', 'Six Chart type screens: Columns for a scatter (X, Y, Size, Group by), a range plot (Labels, Start, End) and a histogram (Values); a pick refused because categories would repeat, with its three fixes; the desk banner when an opened file already repeats; and keyboard focus on a dimmed tile showing its reason.', [
    ('Scatter: X, Y, Size and Group by', ct_screen(scatter_paper, unwrap(r_scatter), gallery('Scatter', suggested=SCAT_SUG, question='Relationship'), 'Unemployment, 2023 and 2024')),
    ('Range plot: Labels, Start and End', ct_screen(range_paper, unwrap(r_range), gallery('Range plot', suggested=SCAT_SUG), 'Unemployment, 2023 and 2024')),
    ('Histogram: one Values', ct_screen(hist_paper, unwrap(r_hist), gallery('Histogram', suggested=[("Histogram", "hist", "m"), ("Dot plot", "dot", "m"), ("Bar", "bar", "m")], question='Distribution'), 'Unemployment in every state')),
    ('A pick that makes repeats is refused; the table stays', ct_screen(tbl_paper_cr, alert_cols, gallery('Table', suggested=[("Bar", "bar", "m"), ("Column", "col", "m"), ("Table", "table", "s")]), 'Unemployment by state')),
    ('Desk banner: an opened file whose rows repeat', ct_screen(tbl_paper_cr, roles_block('Region', 'Rate, 2024'), gallery('Table', suggested=[("Table", "table", "s")]), 'Unemployment by region', before_stage=rep_notice, rows='auto auto minmax(0, 1fr)')),
    ('Keyboard focus on a dimmed tile, its reason shown (inspector scrolled down)', vis_screen(CHART, [gallery('Column', dimmed={'Scatter': 'Needs two numeric columns'}, focus='Scatter', from_group='Lines and areas')], 'Chart type'))], cols=3)

# ---------------------------------------------------------------- 05 Chart type: the seven RFC 05 groups (replaces the four-group draft from build_boards)
ONE_SERIES = 'Needs several series'
CT_DIM = {'Stacked bar': ONE_SERIES, 'Grouped bar': ONE_SERIES, 'Split bars': ONE_SERIES, 'Stacked column': ONE_SERIES, 'Grouped column': ONE_SERIES, 'Stacked area': ONE_SERIES,
          'Range plot': 'Needs two numeric columns', 'Scatter': 'Needs two numeric columns'}
ct_cols = cols_block(f"""{field("Labels", selbtn("Labels", "Year"))}
{field("Values", selbtn("Values", "Rate"), help_="Choose several columns to draw one series for each.")}
{field("Group by", selbtn("Group by", "None"))}""")
def ct_board(name, title, desc, row):
    gal = gallery('Column', dimmed=CT_DIM, suggested=[("Line", "line", "s"), ("Column", "col", "m"), ("Area", "area", "m")] if row else None, question='Change over time')
    if not row:
        for n in ('Line', 'Area'):
            gal = gal.replace(f'<span class="os-tile-name">{n}<span class="os-tile-hint" id="', f'<span class="os-tile-name">{n}<span class="os-tile-hint" style="color: var(--accent)" id="', 1)
        gal = re.sub(r'(<span class="os-tile-name">(Line|Area)<span class="os-tile-hint" style="color: var\(--accent\)" id="[^"]*">)', r'\1Suggested', gal)
        gal = re.sub(r'(<span class="os-tile-name">Column<span class="os-tile-hint" id="[^"]*">)', r'\1Suggested', gal, count=1)
    write(name, page(title, desc, vis_screen(CHART, [ct_cols, gal], 'Chart type')))
ct_board('ChartType', 'Visualize, Chart type', 'The Chart type tab: the columns in use pinned on top, the question, a row of suggested types, then RFC 05’s seven groups and 18 types, with the ones this data cannot fill dimmed and their reason on the tile.', True)
ct_board('ChartTypeTags', 'Visualize, Chart type, suggestions as tags (alternative)', 'The alternative placement for suggestions, not the default: no separate row, with suggested types tagged inside RFC 05’s seven groups.', False)

# ---------------------------------------------------------------- 06 Refine variants
date_pop = f"""              <div class="os-popover" style="position: absolute; left: 0; right: 0; top: 100%; z-index: 3; margin-top: 2px">
                <div class="os-menu" role="listbox" aria-label="Date labels" style="min-width: 0">
{opt("2024", "YYYY", True)}
{opt("’24", "’YY")}
{opt("Jan 2024", "MMM YYYY")}
{opt("January 2024", "MMMM YYYY")}
{opt("2024-01", "YYYY-MM")}
                  <hr class="os-menu-rule">
                  <div class="os-menu-item" role="option" aria-selected="false"><span style="flex: 1 1 auto">Custom format</span></div>
                </div>
              </div>"""
f_date = insp(sec('Horizontal axis', f"""{field("Range", '<span style="color: var(--ink-2)">2018 to 2024, automatic</span>')}
            <div class="os-field" style="position: relative">
              <span class="os-field-label">Date labels</span>
              {selbtn("Date labels", "2024", expanded=True, style="border-color: var(--line-strong)")}
{date_pop}
            </div>
{field("Grid", segctl("Grid lines", ["Automatic", "On", "Off"], "Automatic"))}
            <div style="height: 150px"></div>""", meta='Time axis'))
f_bad = insp(sec('Vertical axis', f"""            <div class="os-field">
              <span class="os-field-label">Range</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">
                <label class="os-number" style="width: 72px; border-color: var(--danger)"><input type="text" inputmode="decimal" value="700" aria-label="Vertical axis minimum" aria-invalid="true" aria-describedby="rng-err"></label>
                <span style="color: var(--muted); font-size: 12px">to</span>
                {number("500", "Vertical axis maximum", width=72)}
              </div>
              <div class="os-notice os-notice-warning" role="alert" id="rng-err"><p class="os-notice-title">{WARN}Range not applied</p><p>The minimum has to be below the maximum, 500. The chart keeps its automatic range until this is fixed.</p></div>
            </div>
{field("Grid", segctl("Grid lines", ["Automatic", "On", "Off"], "Automatic"))}""", meta='Not applied'))
# Donut: Colors, Labels (values and format only) and Legend. No Axes, no Sorting (the engine orders slices by value), no hole size (openchart#146).
f_pie = insp(sec('Colors', strip("Palette", ["var(--sample-1)", "var(--sample-2)", "var(--sample-3)", "var(--sample-4)", "var(--sample-5)"]), meta='Series, 5 slices'),
             sec('Labels', f"""{check("Show values", True, True)}
{field("Format", selbtn("Label format", "12%"))}
            <p class="os-field-help">A donut has no axes and no sorting: slices are ordered by value.</p>""", meta='Values, 12%'),
             sec('Legend', '', meta='Automatic', open_=False))
# Sorting on a categorical axis: sorting.setOrder (data, value, name, manual) with descending and a hand-set order
SORT_STATES = ['Nevada', 'California', 'District of Columbia', 'Illinois', 'Kentucky', 'Michigan']
s_rows = [reorder_row(n, show=False, current=(n == 'California'), dragging=(n == 'California')) for n in SORT_STATES]
f_sort = insp(sec('Sorting', f"""{field("Order", segctl("Bar order", ["Data", "Value", "Name", "By hand"], "By hand"), stack=True)}
            <div role="grid" aria-label="Bar order, top first" style="border-top: 1px solid var(--line)">
{chr(10).join(s_rows[:4])}
{DROP_RULE}
{chr(10).join(s_rows[4:])}
            </div>
{REORDER_HELP}
{check("Reverse the order")}""", meta='By hand'))
def pair(lab, lo, hi):
    return f"""            <div class="os-field">
              <span class="os-field-label">{lab}</span>
              <span style="display: flex; align-items: center; gap: var(--space-2)">{number("", f"{lab} minimum, automatic {lo}", width=64, placeholder=lo)}<span style="color: var(--muted); font-size: 12px">to</span>{number("", f"{lab} maximum, automatic {hi}", width=64, placeholder=hi)}</span>
            </div>"""
f_scatter = insp(sec('Horizontal axis', pair("Range", "3.5", "5.5"), meta='Rate, 2023'), sec('Vertical axis', f"""{pair("Range", "3.5", "5.5")}
            <button class="os-btn" type="button" style="align-self: flex-start">Swap axes</button>
            <p class="os-field-help">Rate, 2023 is across and Rate, 2024 is up. Swapping exchanges X and Y in Columns.</p>""", meta='Rate, 2024'))
f_many = insp(sec('Colors', f"""{strip("Palette", ["var(--sample-1)", "var(--sample-2)", "var(--sample-3)", "var(--sample-4)", "var(--sample-5)", "var(--sample-1)", "var(--sample-2)"])}
            <p class="os-field-help">Colors repeat after 12. Consider highlighting a few.</p>
            <p class="os-field-help">Rows for single colors stop at 20 series; this chart has 51 categories.</p>""", meta='51 categories'))
f_contrast = insp(sec('Colors', f"""{strip("Palette", ["var(--sample-1)", "var(--sample-2)", "var(--sample-3)", "var(--sample-4)"])}
            <div class="os-field">
              <span class="os-field-label">West</span>
              <div class="os-swatch-field"><button class="os-swatch" type="button" aria-label="West color, #f2d16b" style="--os-color: #f2d16b"></button><input class="os-input os-input-mono" type="text" value="#f2d16b" aria-label="West color hex"></div>
              <p class="os-field-help"><span style="color: var(--warning)">Low contrast</span>, 1.6:1 on the background.</p>
            </div>""", meta='4 categories'))
f_date = f_date.replace('\n            <div style="height: 150px"></div>', '')
U = unwrap
c_lines = closed('Colors', 'Series, 5 lines'); c_lab = closed('Labels', 'Off')
c_ax = closed('Horizontal axis', 'Automatic') + '\n\n' + closed('Vertical axis', 'Automatic'); c_lab_v = closed('Labels', 'Values'); c_bars = closed('Bars', 'Spacing 56'); c_sort = closed('Sorting', 'Value, descending')
screens_page('RefineVariants', 'Refine, axis, sorting and color states in the editor', 'Seven Refine screens for states that change one section: the date label picker on a time axis, an axis range refused inline, a donut with no Axes or Sorting, a scatter with two value axes and Swap axes, states ordered by hand with one row mid-drag, 51 categories where colors repeat, and the Should low-contrast note on a custom color.', [
    ('Date label format on a time axis', vis_screen(rev_chart, [U(f_date), closed('Vertical axis', '0 to 700, automatic'), c_lines, c_lab, closed('Lines', '5 lines, 2px')], 'Refine', title='Big Tech revenue')),
    ('Axis range refused: minimum above maximum', vis_screen(rev_chart, [closed('Horizontal axis', 'Years'), U(f_bad), c_lines, c_lab, closed('Lines', '5 lines, 2px')], 'Refine', title='Big Tech revenue')),
    ('Donut: Colors, Labels and Legend only', vis_screen(donut_paper, [U(f_pie)], 'Refine', title='Big Tech revenue share')),
    ('Scatter: two value axes and Swap axes', vis_screen(scatter_paper, [U(f_scatter), closed('Colors', 'By region'), c_lab], 'Refine', title='Unemployment, 2023 and 2024')),
    ('Bars of states: ordered by hand, one row mid-drag', vis_screen(sorted_paper, [c_ax, closed('Colors', 'One color'), c_lab_v, c_bars, U(f_sort)], 'Refine', title='Unemployment by state')),
    ('Past 12 categories: colors repeat, no single-color rows', vis_screen(many_paper, [c_ax, U(f_many), c_lab, c_bars, c_sort], 'Refine', title='Unemployment in every state')),
    ('Phase 5 (Should): low contrast on a custom color', vis_screen(contrast_paper, [c_ax, U(f_contrast), c_lab_v, c_bars, c_sort], 'Refine', title='Unemployment by region'))], cols=4)

# ---------------------------------------------------------------- 10 Theme notices in Layout, delete and import dialogs
NEWS3 = CLARITY3
SPORT3 = ["#0b6e4f", "#f2a541", "#1b1b1b"]
def theme_list(rows):
    out = []
    for name, note, cs, sel in rows:
        sw_ = ''.join(f'<span style="width: 10px; height: 16px; background: {c}"></span>' for c in cs)
        cur = ' style="min-height: 36px; border-left-color: transparent"'
        chk = CHECK.replace('class="os-icon os-check"', f'class="os-icon os-check" style="visibility: {"visible" if sel else "hidden"}"')
        # the same grid list as Layout's theme list (build_boards.py): the row selects, More is a sibling cell
        out.append(f"""                <div class="os-menu-item" role="row" aria-selected="{"true" if sel else "false"}"{cur}>
                  <span role="gridcell" style="display: contents"><button type="button" style="display: flex; align-items: center; gap: var(--space-2); flex: 1 1 auto; min-width: 0; min-height: 36px; padding: 0; border: 0; background: none; text-align: left; cursor: pointer; font: inherit; color: inherit">
                    <span aria-hidden="true" style="display: inline-flex; gap: 2px">{sw_}</span>
                    <span style="flex: 1 1 auto; color: var(--ink); font-weight: {600 if sel else 400}">{name}</span>
                    <span style="{META}">{note}</span>
                    {chk}
                  </button></span>
                  <span role="gridcell" style="display: contents"><button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="More for {name}" style="width: 24px; min-width: 24px; height: 24px; margin-left: 2px"><svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128Zm56-12a12,12,0,1,0,12,12A12,12,0,0,0,196,116ZM60,116a12,12,0,1,0,12,12A12,12,0,0,0,60,116Z"></path></svg></button></span>
                </div>""")
    return '            <div role="grid" aria-label="Theme">\n' + '\n'.join(out) + '\n            </div>'
EDIT_T = '            <a class="os-btn" href="ThemeColors.dc.html" style="align-self: flex-start">Edit themes</a>'
t_updated = insp(sec('Theme', f"""            <div class="os-notice">
              <p class="os-notice-title">Theme updated</p>
              <p>“Herald” was updated. Apply it to this chart, or keep its current look.</p>
              <button class="os-btn" type="button" style="margin-top: var(--space-2)">Apply theme update</button>
            </div>
{theme_list([("Clarity", "Default for new charts", NEWS3, False), ("Herald", "In use", HERALD[:3], True), ("Herald Sport", "Yours", SPORT3, False)])}
{EDIT_T}"""))
t_missing = insp(sec('Theme', f"""            <div class="os-notice os-notice-warning">
              <p class="os-notice-title">{WARN}Theme not in this browser</p>
              <p>This chart uses “Herald”, which is not in this browser. It keeps its look. Import the theme or choose another to change it.</p>
              <a class="os-btn" href="ThemeDialogs.dc.html" style="margin-top: var(--space-2); align-self: flex-start">Import theme</a>
            </div>
{theme_list([("Clarity", "Default for new charts", NEWS3, False), ("Broadsheet", "", BROAD3, False), ("Herald Sport", "Yours", SPORT3, False)])}
{EDIT_T}"""))
d_delete = """      <div class="os-dialog" role="dialog" aria-modal="true" aria-labelledby="del-t" style="width: 100%; box-shadow: none">
        <div class="os-dialog-head"><h2 class="os-dialog-title" id="del-t">Delete theme</h2></div>
        <div class="os-dialog-body">
          <p>Herald is used by 14 charts in this browser. They keep their current look, and their Theme section says the theme is gone.</p>
          <p style="color: var(--ink-2)">This cannot be undone. Export the theme first if you may want it back.</p>
        </div>
        <div class="os-dialog-foot"><button class="os-btn" type="button" autofocus style="outline: 2px solid var(--accent); outline-offset: 2px">Cancel</button><button class="os-btn os-btn-primary" type="button">Delete theme</button></div>
      </div>"""
d_import = f"""      <div class="os-dialog" role="dialog" aria-modal="true" aria-labelledby="imp-t" style="width: 100%; box-shadow: none">
        <div class="os-dialog-head"><h2 class="os-dialog-title" id="imp-t">Import theme</h2></div>
        <div class="os-dialog-body">
          <p>Choose a theme file exported from OpenStudio. Its fonts and logo come with it.</p>
          <div style="display: flex; align-items: center; gap: var(--space-2); min-height: 28px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)">
            <span style="flex: 1 1 auto; {NUM}; color: var(--ink)">metro-desk.theme.json</span><button class="os-btn-text" type="button">Choose another file</button>
          </div>
          <div class="os-notice os-notice-warning" role="alert"><p class="os-notice-title">{WARN}This file cannot be imported</p><p>colors.categorical, item 4, is “blue”, not a hex color like #1d4e89.</p></div>
        </div>
        <div class="os-dialog-foot"><button class="os-btn" type="button">Cancel</button><button class="os-btn os-btn-primary" type="button" disabled>Import theme</button></div>
      </div>"""
def tdialog(tid, title, body, foot):
    return f"""      <div class="os-dialog" role="dialog" aria-modal="true" aria-labelledby="{tid}" style="width: 100%; box-shadow: none">
        <div class="os-dialog-head"><h2 class="os-dialog-title" id="{tid}">{title}</h2></div>
        <div class="os-dialog-body">
{body}
        </div>
        <div class="os-dialog-foot">{foot}</div>
      </div>"""
d_collide = tdialog('col-t', 'Import theme', f"""          <div style="display: flex; align-items: center; gap: var(--space-2); min-height: 28px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)">
            <span style="flex: 1 1 auto; {NUM}; color: var(--ink)">herald.theme.json</span><button class="os-btn-text" type="button">Choose another file</button>
          </div>
          <p class="os-field-error" role="alert" style="margin: 0; font: 500 12px/16px var(--font-sans)">“Herald” is already in this browser with different settings.</p>
          <p style="color: var(--ink-2)">Replace changes it for the 14 charts that use it the next time they apply it. A copy is added beside it.</p>""",
    '<button class="os-btn" type="button">Cancel</button><button class="os-btn" type="button">Replace</button><button class="os-btn os-btn-primary" type="button">Import as a copy</button>')
d_guard = tdialog('grd-t', 'Discard changes to “Herald”?', """          <p>Your edits since the last save are lost. The saved theme stays as it was.</p>""",
    '<button class="os-btn" type="button" autofocus style="outline: 2px solid var(--accent); outline-offset: 2px">Keep editing</button><button class="os-btn os-btn-primary" type="button">Discard changes</button>')
t_builtin = f"""      <div class="os-inspector">
        <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-bottom: 1px solid var(--line-strong)">
            <p style="margin: 0; color: var(--ink)"><span style="font-weight: 600">Clarity</span> is built in and opens read-only.</p>
            <button class="os-btn os-btn-primary" type="button" style="align-self: flex-start">Duplicate to edit</button>
        </div>
{sec('Typography', '', meta='Inter', open_=False)}
{sec('Colors', (sw('Background', '#ffffff') + chr(10) + strip('Categorical palette', CLARITY) + chr(10) + strip('Sequential', CSEQ)).replace('<button class="os-swatch" type="button"', '<button class="os-swatch" type="button" disabled').replace('<button class="os-select" type="button"', '<button class="os-select" type="button" disabled').replace('type="text"', 'type="text" readonly'), meta='6 categorical')}
{sec('Footer', '', meta='Attribution off', open_=False)}
      </div>"""
def tnote(title, body, btns='', kind=' os-notice-warning'):
    b = f'<div style="display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2)">{btns}</div>' if btns else ''
    w = WARN if kind else ''
    return f"""            <div class="os-notice{kind}">
              <p class="os-notice-title">{w}{title}</p>
              {f'<p>{body}</p>' if body else ''}{b}
            </div>"""
t_rows = f"""      <div style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-3)">
{tnote("This theme was changed in another tab.", "", '<button class="os-btn" type="button">Reload theme</button><button class="os-btn" type="button">Save as a copy</button>')}
{tnote("The theme was not saved.", "This browser is out of space; delete charts or themes.")}
{tnote("This theme was already deleted.", "")}
{tnote("Themes could not be loaded.", "Reload the page to try again.")}
{tnote("This theme is not in this browser.", "", '<a class="os-btn" href="ThemeColors.dc.html">Open themes</a>')}
{tnote("This browser is not keeping themes.", "Export themes to save them.", '<button class="os-btn" type="button">Export themes</button>')}
      </div>"""
SHELL3 = '<div class="os-shell" style="grid-template-columns: 208px minmax(0, 1fr) var(--inspector-w); '
def theme_screen(side_html, nav=THEME_LIST, top_=theme_top, sheet=None):
    body = shell(top_, nav, desk(sheet or ref_sheet, deskbar=theme_deskbar(None), paper_style='max-width: 1040px; border: 1px solid var(--line)'), side_html)
    return body.replace('<div class="os-shell" style="', SHELL3, 1)
herald_side = theme_side('\n\n'.join([sec('Typography', '', meta='Herald Sans', open_=False), sec('Colors', '', meta='6 categorical', open_=False), sec('Footer', '', meta='Attribution off', open_=False), sec('Layout', '', meta='16 and 12 px', open_=False)]))
notice_side = herald_side.replace('{theme_head}', '').replace('      <div class="os-inspector">\n', '      <div class="os-inspector">\n        <div style="padding: var(--space-3) var(--space-3) 0">\n' + tnote("This theme was changed in another tab.", "", '<button class="os-btn" type="button">Reload theme</button><button class="os-btn" type="button">Save as a copy</button>') + '\n        </div>\n', 1)
clarity_nav = THEME_LIST.replace(theme_row("Herald", "14 charts", HERALD[:3], True), theme_row("Herald", "14 charts", HERALD[:3]))
clarity_nav = clarity_nav.replace(theme_row("Clarity", "Built in", CLARITY3), theme_row("Clarity", "Built in", CLARITY3, True))
builtin_top = theme_top.replace('Herald, theme menu', 'Clarity, theme menu').replace('<span class="os-topbar-title">Herald</span>', '<span class="os-topbar-title">Clarity</span>').replace('<span class="os-badge os-badge-changes" role="status">Unsaved changes</span>', '<span style="' + META + '">Read-only</span>')
builtin_side = f"""  <aside class="os-side" aria-label="Theme settings">
    <div class="os-side-scroll">
{t_builtin}
    </div>
  </aside>"""
def layout_theme(theme_sec):
    return vis_screen(CHART, [unwrap(theme_sec), closed('Appearance', 'Reader’s device, Standard motion'), closed('Footer', 'Attribution off')], 'Layout', deskbar_=deskbar_hint(HINT))
dlg = lambda d: d.replace('style="width: 100%; box-shadow: none"', 'style="width: 440px"')
screens_page('ThemeDialogs', 'Theme notices, dialogs and editor states', 'Eight screens: the Theme section of Layout when the chart’s theme was updated and when it is not in this browser; the Delete theme dialog, the Import theme dialog refusing a file and on an id collision, and the unsaved-changes guard, each over the theme editor; a built-in opened read-only; and the editor’s notice row with one of its six states.', [
    ('Layout, Theme: the theme changed since this chart used it', layout_theme(t_updated)),
    ('Layout, Theme: the chart’s theme is not in this browser', layout_theme(t_missing)),
    ('Theme editor: Delete theme, focus starts on Cancel', theme_screen(herald_side.replace('{theme_head}', theme_head)), {'overlay': dlg(d_delete)}),
    ('Theme editor: Import theme, file refused', theme_screen(herald_side), {'overlay': dlg(d_import)}),
    ('Import theme: the id exists with different content', theme_screen(herald_side), {'overlay': dlg(d_collide)}),
    ('Leaving with unsaved changes (Back to the chart, route change)', theme_screen(herald_side), {'overlay': dlg(d_guard)}),
    ('A built-in opens read-only', theme_screen(builtin_side, nav=clarity_nav, top_=builtin_top, sheet=clarity(ref_sheet))),
    ('Theme editor notice row: changed in another tab', theme_screen(notice_side))], cols=4, fonts=THEME_FONTS)

# ---------------------------------------------------------------- 10 Theme editor: color-blindness and contrast flags (phase 4)
colors_flags = colors_sec
for i, w in [(3, "Similar|: hard to tell from 4 with red-green color blindness."), (4, "Similar|: hard to tell from 3 with red-green color blindness."), (6, "Low contrast|, 2.4:1 on the background. Fine for bars and areas, too faint for text.")]:
    colors_flags = colors_flags.replace(pal_row(i, HERALD[i - 1]), pal_row(i, HERALD[i - 1], w))
flags_side = theme_side('\n\n'.join([sec('Typography', '', meta='Herald Sans', open_=False), sec('Colors', colors_flags, meta='6 categorical, 3 flags'), sec('Footer', '', meta='Attribution off', open_=False), sec('Layout', '', meta='16 and 12 px', open_=False)]))
flags_scr = theme_screen(flags_side, sheet=ref_sheet).replace(theme_deskbar(None), theme_deskbar('Full color'))
screens_page('ThemeChecks', 'Theme editor, color checks', 'Phase 4: the categorical palette flags colors that are hard to tell apart with color blindness and colors with low contrast on the background, with the ratio as text beside the swatch. The flags sit under each swatch row; the reference charts stay in full color.', [
    ('Phase 4: color-blindness and contrast flags on the categorical palette', flags_scr)], cols=1, sh=1000, fonts=THEME_FONTS)

# ---------------------------------------------------------------- 11 Publish variants
def code(lines_html):
    return f"""            <div class="os-code">
              <div class="os-code-title"><span>Embed code</span><button class="os-btn-text" type="button">Copy</button></div>
              <pre aria-label="Embed code" style="white-space: pre-wrap; overflow-wrap: anywhere">{lines_html}</pre>
            </div>"""
MK = lambda t: f'<mark style="background: var(--accent-wash); color: inherit">{t}</mark>'
iframe_code = '&lt;iframe src="' + MK('https://YOUR-SITE/big-tech-revenue/') + 'index.html" title="Amazon pulls away from the rest of Big Tech" width="100%" height="452" style="border:0"&gt;&lt;/iframe&gt;'
gd_cols = ''.join(f'<label class="os-choice"><input class="os-checkbox" type="checkbox" checked><span>{c}</span></label>' for c in ['year', 'Series', 'Value'])
PUB_DESKBAR = DESKBAR[:DESKBAR.index('<div class="os-deskbar-end">')] + '<div class="os-deskbar-end">\n        <span style="color: var(--muted); font-size: 12px; line-height: 16px">Shown as readers will see it</span>\n      </div>\n    </div>'

def pub_screen(paper, sections, ships=None, title='Big Tech revenue'):
    return shell(top('Publish', title=title, checks=False), desk(paper, deskbar=PUB_DESKBAR),
                 side('\n\n'.join([pub_checks, ships or ships2] + sections), label='Publish', footer=foot('RefineHighlight')))

img_closed = sec('Image', '', meta='PNG, chart size', open_=False)
emb_btns = lambda primary_attrs='', test_attrs='', label='Download embed': f'            <div style="display: flex; align-items: center; gap: var(--space-3)"><button class="os-btn os-btn-primary" type="button"{primary_attrs}>{label}</button><button class="os-btn-text" type="button"{test_attrs}>Test locally</button></div>'
v_iframe = sec('Embed', f"""{embed_lead}
{emb_btns(test_attrs=' aria-describedby="pop-err"')}
            <p class="os-field-help os-field-error" id="pop-err" role="alert">Your browser blocked the new tab. Allow pop-ups for this site, then try again.</p>
{field("Code", segctl("Code", ["Responsive", "Iframe"], "Iframe"))}
{code(iframe_code)}
            <p class="os-field-help">An iframe keeps its height of 452 px. Use Responsive if your site allows scripts.</p>
{check("“Get the data” link", True, True)}
            <div role="group" aria-label="Columns readers can download" style="display: flex; flex-direction: column; gap: var(--space-1); padding-left: 28px">{gd_cols}</div>
            <p class="os-field-help">Readers get these columns as a CSV file from a link under the chart.</p>""")
v_making = sec('Embed', f"""{embed_lead}
{emb_btns(' disabled aria-describedby="mk-st"', ' disabled', 'Making embed…')}
            <p class="os-field-help" id="mk-st" role="status">Collecting the data, script and fonts.</p>
{field("Code", segctl("Code", ["Responsive", "Iframe"], "Responsive"))}""")
v_failed = sec('Embed', f"""{embed_lead}
{emb_btns()}
            <div class="os-notice os-notice-danger" role="alert">
              <p class="os-notice-title">{WARN}The embed could not be made</p>
              <p>Reload the page and try again.</p>
            </div>
{field("Code", segctl("Code", ["Responsive", "Iframe"], "Responsive"))}""")
v_embed_ok = sec('Embed', pub_embed)
v_table_img = sec('Image', f"""{field("Format", segctl("Format", ["PNG", "SVG", "JPG"], None, disabled=("PNG", "SVG", "JPG")))}
            <p class="os-field-help">Tables export as images once table rendering lands. Use the embed or Download data.</p>
            <div style="display: flex; align-items: center; gap: var(--space-3)"><button class="os-btn" type="button" disabled>Export image</button></div>""", meta='Table')
v_scale = sec('Image', f"""{field("Format", segctl("Format", ["PNG", "SVG", "JPG"], "PNG"))}
{field("Size", selbtn("Size", "Custom width"))}
{field("Width", number("1800", "Custom width", "px", 88))}
{field("Scale", segctl("Scale", ["1x", "2x", "3x"], "2x", disabled=("3x",)), help_="Too large at 3x. Largest available: 2x")}
{field("Background", segctl("Background", ["Theme", "Transparent"], "Theme"))}
{check("Chart only, without title and footer")}
            <div style="display: flex; align-items: center; gap: var(--space-3)"><button class="os-btn" type="button">Export image</button><span style="{META}">big-tech-revenue.png, 3600&nbsp;×&nbsp;2624</span></div>""")
v_refused = sec('Embed', f"""{embed_lead}
{emb_btns(' aria-describedby="ref-err"')}
            <p class="os-field-help os-field-error" id="ref-err" role="alert">The chart reads the Series column, which is not published. Publish it, or publish the columns the chart reads.</p>
            <button class="os-btn" type="button" style="align-self: flex-start">Publish the columns the chart reads</button>""")
ships_refused = ships2.replace('the year, Series and Value columns, 35 rows. Nothing else is in this project.', 'the year and Value columns, 35 rows. Series stays in this project.')
v_err_embed = sec('Embed', f"""{embed_lead}
{emb_btns(' disabled aria-describedby="re-c"', ' disabled')}
            <p class="os-field-help" id="re-c">Fix the chart in Visualize to export it.</p>""")
v_err_img = sec('Image', """            <div style="display: flex; align-items: center; gap: var(--space-3)"><button class="os-btn" type="button" disabled aria-describedby="re-c2">Export image</button></div>
            <p class="os-field-help" id="re-c2">Fix the chart in Visualize to export it.</p>""")
err_paper2 = f"""<div style="min-height: 440px; display: flex; flex-direction: column; justify-content: center; gap: var(--space-3); padding: var(--space-6)">
          <div class="os-notice os-notice-danger" role="alert">
            <p class="os-notice-title">{WARN}The chart could not be drawn</p>
            <p>The chart engine stopped after your last change. Your data is unchanged.</p>
          </div>
          <div><a class="os-btn" href="RenderError.dc.html">Undo last change</a></div>
        </div>"""
table_paper = article(TBL_TITLE, TBL_SUB, state_table(COLS), TBL_SRC)
ships_table = ships2.replace('the year, Series and Value columns, 35 rows. Nothing else is in this project.', 'the five columns the table shows, 9 rows. Nothing else is in this project.')
screens_page('PublishVariants', 'Publish variants: iframe, progress, refusals', 'Seven Publish states, each drawn in the full Publish screen: the iframe code with Get the data columns and a blocked Test locally tab, Download embed in progress, Download embed failed, a table with image formats disabled, a custom width where 3x is past the canvas limit, both exports disabled while the chart cannot be drawn, and Download embed refused for an unpublished column the chart reads.', [
    ('1. Iframe code chosen, Get the data columns, Test locally blocked', pub_screen(pub_chart, [v_iframe, img_closed])),
    ('2. Download embed in progress', pub_screen(pub_chart, [v_making, img_closed])),
    ('3. Download embed failed', pub_screen(pub_chart, [v_failed, img_closed])),
    ('4. A table: image formats disabled with the reason', pub_screen(table_paper, [v_embed_ok, v_table_img], ships=ships_table, title='Unemployment by state')),
    ('5. Custom width 1800: 3x is past the canvas limit', pub_screen(pub_chart, [sec('Embed', '', meta='Responsive', open_=False), v_scale])),
    ('6. The chart cannot be drawn: both exports disabled', pub_screen(err_paper2, [v_err_embed, v_err_img])),
    ('7. Download embed refused: an unpublished column the chart reads', pub_screen(pub_chart, [v_refused, img_closed], ships=ships_refused)),
], cols=4)

# ---------------------------------------------------------------- 11 The reader's embed page
DARK = '--chart-paper: #17191c; --chart-ink: #ecebe7; --chart-ink-2: #c4c6ca; --chart-muted: #9a9ea6; --chart-grid: #2e3136; --chart-series: #6c717a; --chart-highlight: #ef7a45'
get_data = '<a href="#" style="font-size: 11px; line-height: 14px; color: var(--chart-ink-2); text-decoration: underline; white-space: nowrap">Get the data</a>'
def reader(extra_style='', fallback=False, W=VAL_W, H=268):
    svg = lines_svg(W, H, gray, 700, [0, 200, 400, 600], lambda t: f'${t}bn' if t == 600 else str(t), lambda n: n,
                    'Line chart of annual revenue for five companies, 2018 to 2024, with Amazon highlighted. Amazon reached 638 billion dollars in 2024.', bold=('Amazon',))
    if fallback:
        # fallback.png: the whole chart as one image, its alt text the chart description; no hover, no link
        a = article('Amazon pulls away from the rest of Big Tech', 'Annual revenue, billions of US dollars, 2018 to 2024', svg, 'Source: Company annual reports. Apple and Microsoft report by fiscal year.')
        return f'<div role="img" aria-label="fallback.png: Amazon pulls away from the rest of Big Tech. Line chart of annual revenue for five companies, 2018 to 2024; Amazon reached 638 billion dollars in 2024." style="{extra_style}"><div aria-hidden="true">{a}</div></div>'
    a = article('Amazon pulls away from the rest of Big Tech', 'Annual revenue, billions of US dollars, 2018 to 2024', svg, 'Source: Company annual reports. Apple and Microsoft report by fiscal year.', extra_foot=get_data, **({'pad': 'var(--space-4)', 'title_size': 19} if W < 400 else {}))
    return f'<div style="{extra_style}">{a}</div>'
reader_tip = """<div role="tooltip" style="position: absolute; left: 352px; top: 150px; padding: 6px 8px; background: var(--chart-paper); border: 1px solid var(--chart-grid); box-shadow: var(--shadow-overlay); font-family: var(--font-chart); font-size: 12px; line-height: 16px; color: var(--chart-ink)"><b style="font-weight: 600">2023</b><br>Amazon $574.8bn</div>"""
def frame(note, inner, w=620):
    return f"""  <div style="flex: 0 0 {w}px; display: flex; flex-direction: column; gap: var(--space-2)">
    <p style="margin: 0; color: var(--muted); font: 500 12px/16px var(--font-sans)">{note}</p>
    <div style="position: relative; border: 1px solid var(--line)">{inner}</div>
  </div>"""
emb = f"""<div style="box-sizing: border-box; width: 100%; min-height: 100vh; padding: var(--space-6); display: flex; align-items: flex-start; gap: var(--space-6); background: var(--panel); font: 400 13px/18px var(--font-sans)">
{frame("index.html in a light page, a reader hovering 2023", reader() + reader_tip)}
{frame("Dark mode set to Reader’s device, on a dark device", reader(DARK))}
{frame("Scripts off or chart.json not loaded: fallback.png with alt text, no hover and no link", reader(fallback=True))}
{frame("A phone, 360 wide", reader(W=326, H=220), 360)}
</div>"""
write('EmbedPage', page('The reader’s embed page', 'What a reader sees from the downloaded embed: the page holds only the chart OpenChart draws, with its Get the data link, in light and dark, at phone width, and the fallback image with its alt text when the chart cannot load.', emb, w=2410, h=560))

# ---------------------------------------------------------------- 05, 07, 11 Phone sheets for Chart type, Annotate and Publish
def phone(step, tabs_sel, content, title='Unemployment rate', sheet_h=432):
    tabs = ph_tabs(tabs_sel, PH_TABS) if tabs_sel else ''
    sheet = ph_sheet('Inspector' if tabs_sel else 'Publish', tabs_sel or step, content, tabs=tabs, h=sheet_h)
    return ph_frame([ph_top(title), ph_steps(step)], PH_CHART, sheet, framed=True)
NEEDS2 = 'Needs two numeric columns'
ph_ct = f"""{cols_block(f'''{field("Labels", selbtn("Labels", "Year"))}
{field("Values", selbtn("Values", "Rate"))}
{field("Group by", selbtn("Group by", "None"))}''')}
{group("Suggested for your data", [tile("Column", "col", pressed=True, hint="In use"), tile("Line", "line", "s"), tile("Area", "area")])}
{group("Bars", [tile("Bar", "bar"), tile("Stacked bar", "sbar", hint=NEEDS2, disabled=True), tile("Grouped bar", "gbar", hint=NEEDS2, disabled=True)])}"""
typed_text = f'''{field("Type", segctl("Note type", ["Text", "Range", "Line"], "Text"))}
{text("Text", placeholder="What readers should notice")}
            <div class="os-field">
              <span class="os-field-label">Anchored at</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">{number("", "Anchor year", width=88, placeholder="Year")}{number("", "Anchor rate", "%", 88, placeholder="Rate")}</div>
            </div>
            <button class="os-btn" type="button" style="align-self: flex-start">Add note</button>'''
def ph_sec(title, body='', meta='', open_=True):
    m = f'<span class="os-section-meta">{meta}</span>' if meta else ''
    b = f"""
          <div class="os-section-body">
{body}
          </div>""" if open_ else ''
    return f"""        <section class="os-section">
          <button class="os-section-head" type="button" aria-expanded="{"true" if open_ else "false"}" style="height: 44px">{CHEV}<span>{title}</span>{m}</button>{b}
        </section>"""
ph_ann = ph_sec('Annotations', f"""            <p style="margin: 0; color: var(--ink-2)">Double-tap the chart where the note goes.</p>
{add_with_values(True, typed_text)}
            <div role="grid" aria-label="Notes" style="min-width: 0">
{ann_row('Monthly peak of 14.8% in April', 'Text', False, h=44)}
            </div>""", meta='1')
ph_pub = '\n'.join([ph_sec('Checks', meta='2 open', open_=False), ph_sec('Embed', f"""{embed_lead}
            <div style="display: flex; align-items: center; gap: var(--space-3)"><button class="os-btn os-btn-primary" type="button">Download embed</button><button class="os-btn-text" type="button" style="min-height: 44px">Test locally</button></div>
{field("Code", segctl("Code", ["Responsive", "Iframe"], "Responsive"))}
            <div class="os-code">
              <div class="os-code-title"><span>Embed code</span><button class="os-btn-text" type="button" style="min-height: 44px; color: var(--danger)">Copy failed</button></div>
              <pre aria-label="Embed code" style="white-space: pre-wrap; overflow-wrap: anywhere">&lt;div data-openstudio="https://YOUR-SITE/unemployment-rate/"&gt;&lt;/div&gt;
&lt;script async src="https://YOUR-SITE/unemployment-rate/embed.js"&gt;&lt;/script&gt;</pre>
            </div>"""), ph_sec('Image', meta='PNG, chart size', open_=False)])
sheets = f"""<div style="box-sizing: border-box; width: 100%; min-height: 100vh; padding: var(--space-6); display: flex; align-items: flex-start; gap: var(--space-6); background: var(--panel)">
{phone('Visualize', 'Chart type', ph_ct)}
{phone('Visualize', 'Annotate', ph_ann)}
{phone('Publish', None, ph_pub)}
</div>"""
write('PhoneSheets', page('Chart type, Annotate and Publish on a phone', 'The bottom sheet on a phone holding the Chart type tab, the Annotate tab with the typed form for touch, and the Publish sections.', sheets, w=1266, h=892))


# ---------------------------------------------------------------- 10 Theme editor on a phone
T44 = 'min-height: 44px; height: 44px'
tp_colors = f'''{sw("Background", "#ffffff")}
{sw("Text", "#1b1b1b")}
            <span class="os-field-label" style="margin-top: var(--space-1)">Categorical palette</span>
            <div role="grid" aria-label="Categorical palette, in order" style="border-top: 1px solid var(--line)">
{chr(10).join(pal_row(i + 1, h) for i, h in enumerate(HERALD[:4]))}
            </div>
{REORDER_HELP}'''
tp_lead = f"""<a class="os-btn os-btn-ghost" href="Layout.dc.html" style="flex: none; {T44}">Back</a>
    {selbtn("Theme", "Herald", style="flex: 1 1 auto; min-width: 0; " + T44)}"""
tp_desk = f"""    <div style="display: flex; flex-direction: column; gap: var(--space-2)">
      {segctl("Preview", ["Light", "Dark"], "Light").replace('class="os-segment"', 'class="os-segment" style="flex: 1 1 0; ' + T44 + '"')}
      <div style="border: 1px solid var(--line); background: var(--chart-paper)">{ref_line()}</div>
      <div style="display: flex; align-items: center; gap: var(--space-2)">
        <button class="os-btn" type="button" disabled style="{T44}">Previous</button>
        <span role="status" style="flex: 1 1 auto; text-align: center; color: var(--muted); font-size: 12px; line-height: 16px">Line chart, 1 of 4</span>
        <button class="os-btn" type="button" aria-label="Next reference chart: bar chart" style="{T44}">Next</button>
      </div>
    </div>"""
tp_foot = f"""
    <div style="display: flex; justify-content: space-between; gap: var(--space-2); padding: var(--space-3); border-top: 1px solid var(--line)"><button class="os-btn" type="button" style="{T44}">Discard changes</button><button class="os-btn os-btn-primary" type="button" style="{T44}">Save theme</button></div>"""
tp_body = '\n'.join([ph_sec('Typography', meta='Herald Sans', open_=False), ph_sec('Colors', tp_colors, meta='6 categorical'), ph_sec('Footer', meta='Attribution off', open_=False), ph_sec('Layout', meta='16 and 12 px', open_=False)])
theme_phone = ph_frame([ph_top(lead=tp_lead, save='<span class="os-badge os-badge-changes" role="status" style="flex: none">Unsaved</span>', ai=False).replace('<button class="os-btn os-btn-ghost" type="button" style="flex: none; padding: 0 8px">Undo</button>', '')], tp_desk, ph_sheet('Theme settings', 'Theme settings', tp_body, h=380, foot=tp_foot))
theme_phone = theme_phone.replace('style="width: 28px; min-width: 28px; cursor: grab"', 'style="width: 44px; min-width: 44px; height: 44px; cursor: grab"')
theme_phone = theme_phone.replace('grid-template-columns: 28px 16px 20px minmax(0, 1fr) 28px', 'grid-template-columns: 44px 16px 20px minmax(0, 1fr) 44px')
write('ThemePhone', page('Theme editor on a phone', 'The theme editor at 390 by 844: the theme chosen from a select in the header, the reference charts above one at a time with Previous and Next and the light and dark preview, and the settings in the bottom sheet with Colors open and Save theme at its foot.', theme_phone, w=390, h=844))
# ---------------------------------------------------------------- 19 AI assistant (RFC 19). All copy here is proposed; panel placement is open decision 19.
def top_ai(step, pressed=False, **kw):
    return top(step, ai_pressed=pressed, **kw)
AI_SHELL = '<div class="os-shell" style="grid-template-columns: var(--inspector-w) minmax(0, 1fr) var(--inspector-w); '
def ai_panel(body, compose=True, context='', draft='', footer=True, key='OpenRouter key ••••3f9a, this tab only'):
    ctx = f'''
        <div style="display: flex; align-items: center; gap: var(--space-2); min-height: 24px; padding: 0 2px 0 8px; align-self: flex-start; border: 1px solid var(--line-strong); border-radius: var(--radius-xs); background: var(--panel)">
          <span style="{META}">Selected</span><span style="color: var(--ink); font-weight: 500">{context}</span>
          <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Remove {context} from the request" style="width: 20px; height: 20px; min-height: 20px">{ic("close")}</button>
        </div>''' if context else ''
    comp = f'''
    <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-top: 1px solid var(--line-strong)">{ctx}
      <label style="{SR}" for="ai-input">Request</label>
      <textarea class="os-input" id="ai-input" rows="3" placeholder="Ask for a change, or ask about the data" aria-describedby="ai-keys" style="height: auto; padding-block: 5px; resize: none">{draft}</textarea>
      <p class="os-field-help" id="ai-keys" style="margin: 0">Enter sends. Shift+Enter starts a new line.</p>
      <div style="display: flex; align-items: center; gap: var(--space-2)">
        <span style="flex: 1 1 auto; {META}">No rows are sent.</span>
        <button class="os-btn-text" type="button" aria-haspopup="dialog">See what is sent</button>
        <button class="os-btn" type="button">Send</button>
      </div>
      <label class="os-choice"><input class="os-switch" type="checkbox" role="switch"><span>Send rows for this chart</span></label>
    </div>''' if compose else ''
    foot_ = f'''
    <div style="display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-2) var(--space-3); border-top: 1px solid var(--line)">
      <div style="display: flex; align-items: center; gap: var(--space-2)">
        {selbtn("Model", "Default model", style="width: 152px")}
        <span style="margin-left: auto; {META}">This conversation: $0.004</span>
      </div>
      <div style="display: flex; align-items: center; gap: var(--space-2)">
        <span style="flex: 1 1 auto; {META}">{key}</span>
        <button class="os-btn-text" type="button" style="height: 20px">Forget key</button>
      </div>
    </div>''' if footer else ''
    return f'''  <section id="assistant" aria-label="Assistant" style="grid-row: 2; display: grid; grid-template-rows: auto minmax(0, 1fr) auto auto; min-height: 0; border-right: 1px solid var(--line-strong); background: var(--canvas)">
    <div style="display: flex; align-items: center; gap: var(--space-2); min-height: 40px; padding: 0 var(--space-1) 0 var(--space-3); border-bottom: 1px solid var(--line)">
      <h2 style="flex: 1 1 auto; margin: 0; font: 600 13px/18px var(--font-sans)">Assistant</h2>
      <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Close the assistant">{ic("close")}</button>
    </div>
    <div style="overflow: auto; min-height: 0; padding: var(--space-3); display: flex; flex-direction: column; gap: var(--space-4)">
{body}
    </div>{comp}{foot_}
  </section>'''
def ai_shell(top_html, panel, desk_html, side_html):
    return shell(top_html, panel, desk_html, side_html).replace('<div class="os-shell" style="', AI_SHELL, 1)
def you(text):
    return f'''      <div style="display: flex; flex-direction: column; gap: 2px">
        <span style="{META}">You</span>
        <p style="margin: 0; color: var(--ink)">{text}</p>
      </div>'''
def reply(text, changes, undo=False, extra='', opened=None):
    def li(c):
        label, href = c
        cur = ' aria-current="true" style="font-weight: 600"' if label == opened else ''
        return f'<li style="padding: 4px 0; border-top: 1px solid var(--line)"><a class="os-btn-text" href="{href}.dc.html"{cur}>{label}</a></li>'
    lis = ''.join(li(c) for c in changes)
    u = '\n        <button class="os-btn" type="button" style="align-self: flex-start">Undo</button>' if undo else ''
    return f'''      <div style="display: flex; flex-direction: column; gap: var(--space-2)">
        <span style="{META}">Assistant</span>
        <p style="margin: 0; color: var(--ink)">{text}</p>
        <ul aria-label="What changed" style="margin: 0; padding: 0; list-style: none; border-bottom: 1px solid var(--line); color: var(--ink-2)">{lis}</ul>{extra}{u}
      </div>'''
# The chart after "highlight Amazon", not selected
hl_svg_plain = lines_svg(VAL_W, 268, gray, 800, [0, 200, 400, 600, 800], lambda t: f'${t}bn' if t == 800 else str(t), lambda n: n,
                   'Line chart of annual revenue for five companies, 2018 to 2024, with Amazon highlighted and the others in gray.', bold=('Amazon',))
hl_plain = article('Big Tech revenue since 2018', 'Annual revenue, billions of US dollars, 2018 to 2024', hl_svg_plain, 'Source: Company annual reports. Apple and Microsoft report by fiscal year.')
REV_SIDE = lambda inner: side_to(inner, 'Refine', REV_TABS, foot('ColumnsValues', 'AnnotatePhone'))
first_turn = you('Line chart of revenue by company') + '\n' + reply('Five lines, one per company, with years across, and a title.', [('Title: Big Tech revenue since 2018', 'Annotate'), ('Chart type: Line', 'ColumnsValues'), ('Labels: year', 'ColumnsValues'), ('Values: Apple, Microsoft and 3 more', 'ColumnsValues')])
SECOND = [('Colors: Highlight', 'RefineHighlight'), ('Highlight: Amazon', 'RefineHighlight'), ('Lines, Amazon width: 3 px', 'RefineHighlight')]
def second_turn_(opened=None):
    return you('Highlight Amazon and grey out the rest') + '\n' + reply('Amazon is in color and the other four are gray.', SECOND, undo=True, opened=opened)
second_turn = second_turn_()
hl_inner_plain = '\n\n'.join([sec('Horizontal axis', haxis_hl, meta='Years'), sec('Vertical axis', axes_hl, head_style=''), sec('Colors', colors_hl.replace(' aria-current="true"', '').replace('; margin: 0 calc(-1 * var(--space-3)); padding: 0 var(--space-3) 0 10px; background: var(--panel); border-left: 2px solid var(--accent)', ''), meta='Highlight, Amazon'), sec('Labels', '', meta='Names at line ends', open_=False),
                        sec('Lines', lines_hl), sec('Legend', '', meta='Automatic', open_=False)])
hl_inner_opened = hl_inner_plain.replace(sec('Colors', colors_hl.replace(' aria-current="true"', '').replace('; margin: 0 calc(-1 * var(--space-3)); padding: 0 var(--space-3) 0 10px; background: var(--panel); border-left: 2px solid var(--accent)', ''), meta='Highlight, Amazon'), sec('Colors', colors_hl.replace(' aria-current="true"', '').replace('; margin: 0 calc(-1 * var(--space-3)); padding: 0 var(--space-3) 0 10px; background: var(--panel); border-left: 2px solid var(--accent)', ''), meta='Highlight, Amazon', head_style=SEL_HEAD))
# Browser-held keys (decision 2026-11-30): the key lives in this browser and requests go from it straight to the provider, in every build.
BODY = 'margin: 0; font-size: 14px; line-height: 20px; color: var(--ink-2)'
H3 = 'margin: 0; font: 500 20px/26px var(--font-display)'
H4 = 'margin: 0; font: 600 13px/18px var(--font-sans); color: var(--ink)'
REMEMBER = f'''        <div style="display: flex; flex-direction: column; gap: var(--space-1)">
          <label class="os-choice"><input class="os-checkbox" type="checkbox"{{checked}} aria-describedby="remember-help"><span>Remember on this device</span></label>
          <p class="os-field-help" id="remember-help" style="margin: 0">Off, the key is gone when this tab closes. On, it stays in this browser, encrypted, until you forget it.</p>
        </div>'''
def remember(on=False):
    return REMEMBER.replace('{checked}', ' checked' if on else '')
def other_ways(skip=''):
    links = [('Paste a key', 'Paste a key'), ('Use an endpoint', 'Use an endpoint')]
    return '          <div style="display: flex; gap: var(--space-2)">' + ''.join(f'<button class="os-btn" type="button">{text}</button>' for key, text in links if key != skip) + '</div>'
def back_to_providers():
    return '        <button class="os-btn-text" type="button" style="align-self: flex-start">Back to all providers</button>'
setup_body = f'''      <div style="display: flex; flex-direction: column; gap: var(--space-4)">
        <div style="display: flex; flex-direction: column; gap: var(--space-3)">
          <h3 style="{H3}">Ask for a change in plain words</h3>
          <p style="{BODY}">The assistant changes this chart with the same controls you see on the right, lists each change under its reply, and Undo takes it back.</p>
          <p style="{BODY}">Each request goes from this browser straight to the provider you connect, with the chart’s settings, column names and types, number ranges and category values.</p>
          <p style="{BODY}">No rows are sent unless you turn that on for a chart, and OpenStudio never sees your key or your requests.</p>
        </div>
        <section aria-labelledby="connect-h" style="display: flex; flex-direction: column; gap: var(--space-3); padding-top: var(--space-3); border-top: 1px solid var(--line-strong)">
          <h4 id="connect-h" style="{H4}">Connect a provider</h4>
          <div style="display: flex; flex-direction: column; gap: var(--space-2)">
{field("Spend limit", number("10", "Spend limit in US dollars", unit="USD", width=96))}
{field("Key expires", selbtn("Key expires", "In 30 days", style="width: 140px"))}
          </div>
          <button class="os-btn os-btn-primary" type="button" style="align-self: flex-start">Sign in with OpenRouter</button>
          <p class="os-field-help" style="margin: 0">OpenRouter opens in a new window and makes a key with this limit and expiry. You can change both there.</p>
{remember()}
          <div style="display: flex; flex-direction: column; gap: var(--space-2); padding-top: var(--space-3); border-top: 1px solid var(--line)">
            <p style="margin: 0; color: var(--ink-2)">Already have an OpenRouter, OpenAI, Anthropic or Gemini key, or a model running on this computer?</p>
{other_ways()}
          </div>
        </section>
      </div>'''
def setup_wrap(title, inner, lede=''):
    l = f'\n        <p style="{BODY}">{lede}</p>' if lede else ''
    return f'''      <div style="display: flex; flex-direction: column; gap: var(--space-3)">
        <h3 style="{H3}">{title}</h3>{l}
{inner}
      </div>'''
def key_input(value, label, describedby='', invalid=False, placeholder=''):
    inv = ' aria-invalid="true"' if invalid else ''
    d = f' aria-describedby="{describedby}"' if describedby else ''
    ph = f' placeholder="{placeholder}"' if placeholder else ''
    bc = '; border-color: var(--danger)' if invalid else ''
    return f'<input class="os-input os-input-mono" type="password" value="{value}" aria-label="{label}"{d}{inv}{ph} autocomplete="off" style="width: 100%{bc}">'
def err(id_, text):
    return f'<p class="os-field-error" id="{id_}" style="margin: 0; font: 500 12px/16px var(--font-sans)">{text}</p>'
def stack_field(label, control, extra=''):
    return f'''        <div style="display: flex; flex-direction: column; gap: var(--space-1)">
          <span class="os-field-label">{label}</span>
          {control}{extra}
        </div>'''
def paste_form(invalid=False):
    if invalid:
        extra = '\n          ' + err('key-err', 'OpenAI refused this key: “Incorrect API key provided.” Check that you copied all of it.')
    else:
        extra = '\n          <p class="os-field-help" id="key-help" style="margin: 0">Make a key with a spend limit at platform.openai.com. It goes only to OpenAI.</p>'
    provider = stack_field("Provider", selbtn("Provider", "OpenAI", style="width: 100%"), "\n          <p class=\"os-field-help\" style=\"margin: 0\">OpenRouter, OpenAI, Anthropic or Google Gemini.</p>")
    key = stack_field("OpenAI key", key_input("•" * 28, "OpenAI key", "key-err" if invalid else "key-help", invalid), extra)
    return setup_wrap('Paste a key', '\n'.join([provider, key, remember(),
        '        <button class="os-btn os-btn-primary" type="button" style="align-self: flex-start">Connect</button>', back_to_providers()]))
endpoint_help = '<p class="os-field-help" style="margin: 0">Any server that speaks the OpenAI chat API, such as Ollama, LM Studio or a company gateway.</p>'
def endpoint_form(notice=''):
    url = stack_field("Base URL", '<input class="os-input os-input-mono" type="text" value="http://localhost:11434/v1" aria-label="Base URL" style="width: 100%">', '\n          ' + endpoint_help)
    key = stack_field("Key, if it needs one", key_input("", "Key, if it needs one", placeholder="None"))
    model = stack_field("Model", '<input class="os-input os-input-mono" type="text" value="qwen3:14b" aria-label="Model" aria-describedby="model-help" style="width: 100%">', '\n          <p class="os-field-help" id="model-help" style="margin: 0">The model name the server lists. It must support tool calls; untested models may make poor changes.</p>')
    parts = [url, key, model]
    if notice:
        parts.append(notice)
    parts += [remember(),
              f'        <button class="os-btn os-btn-primary" type="button" style="align-self: flex-start">{"Try again" if notice else "Connect"}</button>',
              back_to_providers()]
    return setup_wrap('Use an OpenAI-compatible endpoint', '\n'.join(parts))
cors_notice = f'''        <div class="os-notice os-notice-warning" role="alert" style="display: flex; flex-direction: column; gap: var(--space-1)">
          <p class="os-notice-title">{WARN}localhost:11434 did not answer this page</p>
          <p style="margin: 0">It may not be running, or it turns away requests from web pages. For Ollama, add this site to OLLAMA_ORIGINS. In LM Studio, turn on CORS in the server settings.</p>
        </div>'''
signin_body = setup_wrap('Finish in the OpenRouter window', f'''        <p style="{BODY}">Sign in there and approve the key. This panel picks it up as soon as you do.</p>
        <button class="os-btn" type="button" style="align-self: flex-start">Cancel</button>
        <p class="os-field-help" style="margin: 0">No window? Your browser may have blocked it. <button class="os-btn-text" type="button" style="height: auto; color: var(--ink); text-decoration: underline">Open OpenRouter in this tab</button>. The chart is saved and reopens when you come back.</p>''')
def sent_row(label, value):
    return f'''        <div style="display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: var(--space-3); padding: var(--space-2) 0; border-top: 1px solid var(--line)">
          <dt style="{META}; padding-top: 2px">{label}</dt>
          <dd style="margin: 0; color: var(--ink)">{value}</dd>
        </div>'''
sent_body = f'''      <p style="margin: 0 0 var(--space-3); color: var(--ink-2)">Each request goes from this browser to OpenRouter and nowhere else. This is the next one.</p>
      <dl style="margin: 0; border-bottom: 1px solid var(--line)">
{sent_row("Your words", "This conversation so far, and the request you are writing")}
{sent_row("The chart", "Its settings: type, title, colors, axes, labels and notes")}
{sent_row("Columns", "year, number, 2018 to 2024; Apple, Microsoft, Alphabet, Amazon and Meta, numbers, 55 to 638")}
{sent_row("Rows", "Not sent. Turn on Send rows for this chart to send all 7.")}
{sent_row("Tools", "Every edit it can make, described so the model can call it")}
      </dl>
      <div class="os-code" style="margin-top: var(--space-3)">
        <div class="os-code-title"><span>Request body</span><button class="os-btn-text" type="button">Copy</button></div>
        <pre aria-label="Request body">{{
  "model": "openrouter/auto",
  "messages": [ 3 messages ],
  "tools": [ one per edit it can make ]
}}</pre>
      </div>'''
def check_ai(textline, where, fix):
    return f'''            <div style="display: flex; flex-direction: column; gap: 2px">
              <p style="margin: 0; color: var(--ink)">{textline}</p>
              <div style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px var(--space-3)">
                <span style="flex: 1 1 100%; {META}">{where}</span>
                {fix}
                <button class="os-btn-text" type="button">Fix with assistant</button>
                <button class="os-btn-text" type="button">Dismiss</button>
              </div>
            </div>'''
check_fix = check_ai('Year labels overlap each other.', 'At phone width, 320 px', '<button class="os-btn-text" type="button">Preview fix</button>') + '\n            <hr class="os-rule">\n' + check_ai('Alt text is automatic. Write one in Annotate.', 'Advice', '<a class="os-btn-text" href="Annotate.dc.html">Open Annotate</a>')
ships_ai = '''        <div style="padding: var(--space-3); border-bottom: 1px solid var(--line)">
          <p style="margin: 0"><span style="color: var(--ink); font-weight: 600">What leaves with the chart:</span> the Year and Rate columns, 10 rows. The Note column stays in this project.</p>
        </div>'''
pub_fix_side = side('\n\n'.join([sec('Checks', check_fix, meta='2 open'), ships_ai, sec('Embed', '', meta='Download embed', open_=False), sec('Image', '', meta='PNG, chart size', open_=False)]), label='Publish', footer=foot('Layout'))
# Below 1440 px two docked 320 px panels leave the chart too little room (about 590 px at 1280), so the panel takes the inspector's column while open.
ai_laptop_panel = ai_panel(first_turn + '\n' + second_turn).replace('grid-row: 2; ', 'grid-row: 2; grid-column: 2; ', 1).replace('border-right: 1px solid var(--line-strong)', 'border-left: 1px solid var(--line-strong)', 1)
AI_TOP = lambda: top_ai('Visualize', pressed=True, title='Big Tech revenue')
CT_SIDE = lambda: side_to(ct_inner.replace(values_pop, ''), 'Chart type', REV_TABS, foot('DataRecipe', 'RefineHighlight', primary=False))
def setup_screen(body):
    return ai_shell(AI_TOP(), ai_panel(body, compose=False, footer=False), desk(rev_chart), CT_SIDE())
screens_page('Assistant', 'Assistant panel: connect a provider, a reply with its changes, selection and checks',
    'Twelve screens of the RFC 19 assistant with a key the browser holds: the one top-bar button before setup; first run, saying what it is, what is sent and to whom, with Sign in with OpenRouter; '
    'the sign-in waiting on the OpenRouter window; pasting an OpenRouter, OpenAI, Anthropic or Gemini key; an OpenAI-compatible endpoint; a rejected key; an endpoint that turns away browser requests; '
    'a reply on the browser-only build with no server, its change list, and the key-in-use line with Forget key; a selected line as context with a remembered key; what is sent, in a dialog; '
    'Fix with assistant on a design check; and a 1280 px laptop, where the open assistant takes the inspector’s column. All copy is proposed.', [
    ('Before setup: one button in the top bar, nothing else', shell(top_ai('Visualize', title='Big Tech revenue'), desk(hl_plain), REV_SIDE(hl_inner_plain))),
    ('First run: what it is, what is sent and to whom, Sign in with OpenRouter', setup_screen(setup_body)),
    ('Sign in with OpenRouter: waiting on the OpenRouter window', setup_screen(signin_body)),
    ('Paste a key: OpenRouter, OpenAI, Anthropic or Gemini, held for this tab unless remembered', setup_screen(paste_form())),
    ('An OpenAI-compatible endpoint: base URL, optional key and a model name', setup_screen(endpoint_form())),
    ('Key rejected: the provider’s reason under the field', setup_screen(paste_form(invalid=True))),
    ('The endpoint turns away browser requests, or is not running', setup_screen(endpoint_form(cors_notice))),
    ('Browser-only build, no server: a reply with its change list; the key-in-use line with Forget key', ai_shell(AI_TOP(), ai_panel(first_turn + '\n' + second_turn_('Colors: Highlight')), desk(hl_plain), REV_SIDE(hl_inner_opened))),
    ('A line selected on the chart joins the request as context; the key is remembered on this device', ai_shell(AI_TOP(), ai_panel(first_turn + '\n' + second_turn, context='Amazon line', draft='make this dashed', key='OpenRouter key ••••3f9a, remembered on this device'), desk(hl_chart), REV_SIDE(hl_inner))),
    ('See what is sent: the next request, item by item', ai_shell(AI_TOP(), ai_panel(first_turn + '\n' + second_turn), desk(hl_plain), REV_SIDE(hl_inner_plain)), {'overlay': dialog('What is sent to OpenRouter', sent_body, '<button class="os-btn" type="button">Close</button>', width=560)}),
    ('Should: Fix with assistant on a design check', ai_shell(top_ai('Publish', pressed=True, title='Unemployment rate'), ai_panel('''      <p class="os-field-help" style="margin: 0">Fix with assistant put the check into the request. Send it as it is, or edit it first.</p>''', draft='Fix the check “Year labels overlap each other” at phone width, 320 px'), desk(deskbar=PUB_DESKBAR), pub_fix_side)),
    ('1280 px laptop: while open, the assistant takes the inspector’s column and the chart keeps its width', shell(top_ai('Visualize', pressed=True, title='Big Tech revenue'), desk(hl_plain), ai_laptop_panel), {'w': 1280, 'h': 800})], cols=3)

# New chart: describe what you want to show, under the data, with up to three candidates
def cand(title, svg, kind, sel=False):
    return f'''          <button type="button" style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-2); border: 1px solid {"var(--accent)" if sel else "var(--line)"}; border-radius: 0; background: var(--canvas); text-align: left; font: inherit; color: var(--ink); cursor: pointer">
            <span style="display: block; background: var(--chart-paper)">{svg}</span>
            <span style="display: flex; flex-direction: column; gap: 2px"><span style="font: 500 13px/18px var(--font-sans); color: var(--ink)">{title}</span><span style="{META}">{kind}</span></span>
          </button>'''
c_lines = lines_svg(300, 150, {n: PAL[n] for n in WIDE_ORDER}, 700, [0, 350, 700], lambda t: str(t), lambda n: n, 'Thumbnail: five revenue lines, Amazon highest.', fs=9, right=56)
c_lines_hl = lines_svg(300, 150, gray, 700, [0, 350, 700], lambda t: str(t), lambda n: n, 'Thumbnail: Amazon in color, the others gray.', bold=('Amazon',), fs=9, right=56)
c_stack = stacked_svg(300, 150, WIDE_ORDER, 2000, [0, 1000, 2000], 'Thumbnail: stacked columns of combined revenue by year.', labels=False)
nc_cands = f'''      <section aria-labelledby="describe-h" style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4); border-top: 1px solid var(--line-strong)">
        <h2 id="describe-h" style="margin: 0; font: 500 20px/26px var(--font-display)">Describe what you want to show</h2>
        <div style="display: flex; gap: var(--space-2); align-items: flex-start; max-width: 760px">
          <textarea class="os-input" rows="2" aria-labelledby="describe-h" style="flex: 1 1 auto; height: auto; padding-block: 5px; resize: none">How Amazon pulled away from the others</textarea>
          <button class="os-btn" type="button">Suggest charts</button>
        </div>
        <p style="margin: 0; {META}">No rows are sent. Pick a chart to open it in the editor.</p>
        <div role="group" aria-label="Suggested charts" style="display: grid; grid-template-columns: repeat(3, minmax(0, 300px)); gap: var(--space-3)">
{cand("Amazon pulls away from the rest of Big Tech", c_lines_hl, "Lines, Amazon highlighted")}
{cand("Big Tech revenue since 2018", c_lines, "Lines, one per company")}
{cand("Big Tech’s combined revenue more than doubled", c_stack, "Stacked columns")}
        </div>
      </section>'''
wide_rows_nc = '\n'.join(f'          <tr><th class="os-grid-row" scope="row">{i + 1}</th><td class="is-number">{yr}</td>' + ''.join(f'<td class="is-number">{REV[n][i]:,.1f}</td>' for n in WIDE_ORDER) + '</tr>' for i, yr in enumerate(YEARS))
nc_heads = '\n'.join([col_head("year", "calendar-blank", "Date, as YYYY", "2018, 2019, 2020", width=90)] + [col_head(n, 'hash', 'Number', ', '.join(f'{v:,.1f}' for v in REV[n][:2]), width=110) for n in WIDE_ORDER])
nc_main = f'''  <main style="display: grid; grid-template-rows: auto auto auto minmax(0, 1fr); min-width: 0">
{source_bar("7 rows, 6 columns")}
{table_bar()}
    <div class="mk-scroll-x" style="overflow: auto; padding: var(--space-4)">
      <table class="os-grid" role="grid" aria-label="Data editor">
        <thead>
          <tr>
            <th class="os-grid-row" scope="col"><span style="{SR}">Row</span></th>
{nc_heads}
          </tr>
        </thead>
        <tbody>
{wide_rows_nc}
        </tbody>
      </table>
    </div>
{nc_cands}
  </main>'''
write('AssistantNewChart', page('New chart, describe what you want to show', 'The Data step of a new chart once the assistant is set up: under the pasted data, Describe what you want to show returns up to three candidate charts as thumbnails, and picking one opens it in the editor. All copy is proposed.',
      shell(top_ai('Data', title='Untitled chart', checks=False), nc_main, data_side('No steps', RECIPE_EMPTY))))

# ---------------------------------------------------------------- 13 Publish on a server: first publish, in progress, the first link, republish
_bsrc = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'build_boards.py')).read()
PUB = dict(globals()); PUB['write'] = lambda *a, **k: None
exec(_bsrc[_bsrc.index('# ---------------------------------------------------------------- Publish'):_bsrc.index('# ---------------------------------------------------------------- Failure states')], PUB)
def hosted(top_extra, publish_sec, versions_sec):
    side_ = side('\n\n'.join([sec('Checks', PUB['checks'], meta='2 open'), PUB['ships'], publish_sec, versions_sec,
                              sec('Image', '', meta='PNG, 620 × 440', open_=False), sec('Host it yourself', '', meta='Download embed', open_=False)]), label='Publish', footer=foot('Layout'))
    return unwrap(shell(top('Publish', extra=top_extra), desk(deskbar=PUB['pub_deskbar']), side_))
first_body = lambda busy: f"""            <p style="margin: 0">Publishing puts the chart at a public link with embed code. Readers see nothing until then.</p>
            <div style="display: flex; align-items: center; gap: var(--space-3)">
              <button class="os-btn os-btn-primary" type="button"{' disabled aria-describedby="pub-status"' if busy else ''}>{'Publishing' if busy else 'Publish'}</button>
              {'<span id="pub-status" role="status" style="' + META + '">Uploading the chart, its data and fonts</span>' if busy else ''}
            </div>"""
not_pub = '<span class="os-badge" role="status">Not published</span>'
v1 = PUB['published'].replace('Readers see version 3 until you publish again. The link and the embed code stay the same.', 'Published. Readers see version 1 at this link, and the embed code below shows it in an article.').replace('>Republish<', ' disabled>Republish<')
screens_page('PublishHosted', 'Publish, with a server', 'Publish when OpenStudio runs on a newsroom server (plan 13, needs the server of plan 12): a chart never published, publishing in progress, the first link at version 1, and a published chart with unpublished changes, its link, embed code and versions.', [
    ('Never published: Publish is the one primary action', hosted('\n    ' + not_pub, sec('Publish', first_body(False), meta='Not published'), sec('Versions', '<p style="margin: 0; color: var(--muted)">None yet. Each publish adds a version you can restore.</p>', meta='0'))),
    ('Publishing: the button holds until the upload is done', hosted('\n    ' + not_pub, sec('Publish', first_body(True), meta='Publishing'), sec('Versions', '<p style="margin: 0; color: var(--muted)">None yet. Each publish adds a version you can restore.</p>', meta='0'))),
    ('The first link: version 1 is live', hosted('', sec('Published', v1, meta='Version 1'), sec('Versions', PUB['ver'](1, 'Today 14:02', 'M. Okafor', True), meta='1'))),
    ('Published, with unpublished changes: Republish', hosted('\n    ' + PUB['changes'], sec('Published', PUB['published'], meta='Version 3'), sec('Versions', PUB['versions'], meta='3')))], cols=2)

# ---------------------------------------------------------------- 16 Local mode: charts as files in a folder (technical/16-local-mode.md, Interface and Errors)
# Copy is the RFC's Interface table (itself marked proposed copy for this board). The library is drawn as LibraryScreen ships today;
# only the strings the RFC changes and its two new notices are new. No Assistant button: RFC 19 is not built.
LM_FOLDER = '/Users/a/OpenStudio/charts'
LM_SAVED = '<span class="os-badge os-badge-published" role="status">Saved</span>'
LM_NOT_SAVED = '<span class="os-badge os-badge-error" role="alert">Not saved</span>'
def lm_notice(tone, title, body='', actions='', role=None):
    cls = {'info': 'os-notice', 'warning': 'os-notice os-notice-warning', 'danger': 'os-notice os-notice-danger'}[tone]
    r = role or {'info': 'status', 'warning': 'status', 'danger': 'alert'}[tone]
    icon = WARN if tone != 'info' else ''
    b = f'\n        <p>{body}</p>' if body else ''
    a = f'\n      <div style="display: flex; flex-wrap: wrap; gap: var(--space-2)">{actions}</div>' if actions else ''
    return f"""    <div class="{cls}" role="{r}" style="display: flex; flex-direction: column; gap: var(--space-2); margin: var(--space-4) var(--space-4) 0">
      <div>
        <p class="os-notice-title">{icon}{title}</p>{b}
      </div>{a}
    </div>
"""
DISMISS = '<button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Dismiss notification">' + CLOSE + '</button>'
def lm_editor(save, notice='', deskbar_=None, title='Unemployment rate', primary=True):
    return shell(top('Visualize', save=save, title=title, ai=False), desk(deskbar=deskbar_ or DESKBAR, before_stage=notice, rows='auto auto minmax(0, 1fr)' if notice else ''),
                 side('\n\n'.join([closed('Vertical axis'), closed('Horizontal axis'), closed('Colors'), closed('Labels'), closed('Bars'), closed('Sorting')]), tab='Refine', footer=foot('ChartType', 'Annotate', primary=primary)))

BARS_SK = 'M8 34V18h8v16z M20 34V12h8v22z M32 34V22h8v12z M44 34V8h8v26z'
LINE_SK = 'M6 30 L18 22 L30 26 L42 12 L58 16'
ROWS_SK = 'M8 10h48 M8 18h48 M8 26h48 M8 34h30'
DOTS = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128Zm56-12a12,12,0,1,0,12,12A12,12,0,0,0,196,116ZM60,116a12,12,0,1,0,12,12A12,12,0,0,0,60,116Z"></path></svg>'
def lm_row(title, kind, edited, sk, filled):
    fill, stroke = ('currentColor', 'none') if filled else ('none', 'currentColor')
    return f"""        <li style="display: flex; align-items: center; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--line)">
          <svg viewBox="0 0 64 40" aria-hidden="true" style="width: 64px; height: 40px; flex: none; border: 1px solid var(--line); background: var(--canvas); color: var(--ink-2)"><path d="{sk}" fill="{fill}" stroke="{stroke}" stroke-width="2"></path></svg>
          <div style="flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px">
            <a class="os-link" href="Main.dc.html" style="font-weight: 600; text-decoration: none">{title}</a>
            <span style="{META}">{kind}</span>
          </div>
          <span style="flex: none; width: 120px; color: var(--muted); font-size: 12px; line-height: 16px">{edited}</span>
          <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-haspopup="menu" aria-label="{title}, chart actions" style="flex: none">{DOTS}</button>
        </li>"""
def lm_damaged(title, reason, edited, download=True):
    btn = '\n          <button class="os-btn" type="button" style="flex: none">Download raw file</button>' if download else '\n          <span style="flex: none; width: 132px"></span>'
    return f"""        <li style="display: flex; align-items: center; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--line)">
          <span aria-hidden="true" style="width: 64px; height: 40px; flex: none; border: 1px dashed var(--line-strong)"></span>
          <div style="flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px">
            <span style="font-weight: 600">{title}</span>
            <span style="color: var(--danger); {META[META.index('font'):]}">{reason}</span>
          </div>
          <span style="flex: none; width: 120px; color: var(--muted); font-size: 12px; line-height: 16px">{edited}</span>{btn}
        </li>"""
SEARCH_IC = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"></path></svg>'
lm_misnamed = f"""    <div class="os-notice os-notice-warning" role="status" style="display: flex; flex-direction: column; gap: var(--space-2)">
      <div>
        <p class="os-notice-title">{WARN}2 files in charts were not opened</p>
        <p>Rename them to letters, digits and dashes.</p>
      </div>
      <ul style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 2px; font: 400 12px/16px var(--font-mono); color: var(--ink-2)">
        <li>Jobs Report.studio.json</li>
        <li>3f9c2a7e-6b1d (conflicted copy).studio.json</li>
      </ul>
    </div>"""
lm_library = f"""<div class="os-shell is-wide" style="height: 100vh; min-height: 640px; overflow: hidden">

  <header class="os-topbar">
    <a class="os-brand" href="Library.dc.html">
      {MARK}
      <span>OpenStudio</span>
    </a>
    <div class="os-topbar-actions" style="margin-left: auto">
      <a class="os-btn os-btn-primary" href="NewChart.dc.html">New chart</a>
    </div>
  </header>

  <main style="box-sizing: border-box; width: 100%; max-width: 1024px; margin: 0 auto; padding: var(--space-8); display: flex; flex-direction: column; gap: var(--space-4)">
    <h1 style="margin: 0; font: 500 28px/34px var(--font-display); letter-spacing: -0.01em">Charts</h1>

    <div class="os-notice" style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px">
      <p style="flex: 1 1 280px; font-weight: 600; color: var(--ink)">Stored in {LM_FOLDER}.</p>
      <button class="os-btn" type="button">Back up all</button>
      <button class="os-btn os-btn-ghost" type="button">Import projects</button>
    </div>

{lm_misnamed}

    <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 8px">
      <label class="os-input-wrap" style="flex: 1 1 240px; max-width: 320px">
        {SEARCH_IC}
        <input class="os-input" type="text" placeholder="Search by title" aria-label="Search by title">
      </label>
      <span style="margin-left: auto; {META}">5 charts, 2 damaged</span>
    </div>

    <div>
      <div class="os-rule-axis"></div>
      <ul style="margin: 0; padding: 0; list-style: none">
{lm_row('Unemployment rate', 'Column chart', 'Edited 2 minutes ago', BARS_SK, True)}
{lm_row('Home prices by metro area', 'Line chart', 'Edited yesterday', LINE_SK, False)}
{lm_row('Council votes by ward', 'Table', 'Edited 3 days ago', ROWS_SK, False)}
{lm_damaged('School enrollment', 'This chart’s file is damaged and cannot be opened here.', 'Edited last week')}
{lm_damaged('Rainfall', 'Linked files are not opened.', 'Edited last week', download=False)}
      </ul>
    </div>
  </main>

</div>"""

lm_conflict = lm_notice('danger', 'This chart’s file was changed outside this tab.', actions='<button class="os-btn" type="button">Load the newer version</button><button class="os-btn" type="button">Keep this tab’s version</button>')
lm_stopped = lm_notice('warning', 'OpenStudio on this computer stopped', 'Start it again; your edits are kept in this tab.')
lm_failed = lm_notice('danger', 'Your changes are not saved to the chart’s file', 'OpenStudio could not write the chart’s file.', actions='<button class="os-btn os-btn-primary" type="button">Download project</button>' + DISMISS)
lm_full = f"""    <div class="os-notice os-notice-danger" role="alert" style="display: flex; flex-direction: column; gap: var(--space-2); margin: var(--space-4) var(--space-4) 0">
      <div>
        <p class="os-notice-title">{WARN}This computer is out of disk space</p>
        <p>Edits since 14:02 are only in this tab. Closing this tab will lose your unsaved edits. Download this project to keep your work. Saving starts again when you choose Try saving again.</p>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: var(--space-2)"><button class="os-btn os-btn-primary" type="button">Download project</button><button class="os-btn" type="button">Try saving again</button><a class="os-btn os-btn-ghost" href="#">Open library</a></div>
    </div>
"""
# phase 1b: an outside edit to a saved, open chart reloads in place as one undo step; Undo's tooltip names it (HistoryButtons: "Undo: <label>")
lm_undo_tip = '<span role="tooltip" style="position: absolute; left: 50%; top: calc(100% + 4px); transform: translateX(-50%); z-index: 2; padding: 4px 8px; background: var(--ink); color: var(--canvas); font: 400 12px/16px var(--font-sans); white-space: nowrap">Undo: change made outside the editor</span>'
_u0 = DESKBAR.index('<button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Undo">')
_u1 = DESKBAR.index('</button>', _u0) + len('</button>')
lm_deskbar_1b = DESKBAR[:_u0] + '<span style="position: relative; display: inline-flex">' + DESKBAR[_u0:_u1].replace('aria-label="Undo">', 'aria-label="Undo" style="background: var(--panel)">', 1) + lm_undo_tip + '</span>' + DESKBAR[_u1:]

lm_term = f"""<div style="box-sizing: border-box; height: 100vh; min-height: 640px; padding: var(--space-4); background: var(--canvas); color: var(--ink); font: 400 12px/18px var(--font-mono); white-space: pre">$ openstudio local
OpenStudio 0.2.0, local mode
Charts   {LM_FOLDER} (5 charts)
Editor   http://127.0.0.1:6170/
Only this computer can connect. Press Ctrl+C to stop.

$ openstudio local
Port 6170 is in use. Stop the other program or pass --port.

$ openstudio local
Another OpenStudio is using this folder (process 4182). Stop it first.</div>"""

screens_page('LocalMode', 'Local mode: charts as files in a folder', 'RFC 16 local mode, phases 1a and 1b: the library and editor when charts are files in a folder on this computer. The folder line, the misnamed-files notice, a linked file, a stale save, the server stopped, a failed write, the disk full, an outside edit reloaded as one undo step, and what the command prints. All copy is the RFC’s proposed copy.', [
    ('Library in a folder: the strip names the folder; misnamed files and a linked file', lm_library),
    ('1a: the file changed outside while this tab had unsaved edits', lm_editor(LM_NOT_SAVED, lm_conflict)),
    ('1a: OpenStudio on this computer stopped; edits stay in this tab', lm_editor(LM_NOT_SAVED, lm_stopped)),
    ('1a: the chart’s file could not be written', lm_editor(LM_NOT_SAVED, lm_failed, primary=False)),
    ('1a: the disk is full', lm_editor(LM_NOT_SAVED, lm_full, primary=False)),
    ('1b: an outside edit to a saved chart reloaded in place; Undo names it', lm_editor(LM_SAVED, deskbar_=lm_deskbar_1b, title='Unemployment rate, 2015 to 2024')),
    ('The command: what it prints at start, and its two refusals', lm_term, {'w': 760, 'h': 232})], cols=3)

print('ok')
