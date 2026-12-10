"""Builds the canvas size board: the Height field, resize handles on the paper, a desk that scrolls, and zoom.

Run with the canvas's project folder:
    python3 plans/design/build_size_boards.py plans/design/mocks
It loads build_spec_boards.py's helpers (shell, top bar, inspector, tables) without rewriting that
script's boards, as build_map_boards.py does, and takes the Refine inspector from Main.dc.html so the
chart screens match it. The chart is the sample's column chart (BLS annual averages of monthly rates),
drawn at the size of the paper it sits on.
"""
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
_MARK = "exec(_src[:_src.index('# ---------------------------------------------------------------- Refine')])"
_spec = open(os.path.join(HERE, 'build_spec_boards.py')).read()
assert _MARK in _spec, 'build_spec_boards.py no longer loads build_boards.py the way this script expects'
exec(compile(_spec.replace(_MARK, _MARK + '\n_write, write = write, (lambda name, html: None)', 1), 'build_spec_boards.py', 'exec'))
write = _write

MAIN_ASIDE = main_src[main_src.index('  <aside class="os-side"'):main_src.index('</aside>') + len('</aside>')]

def phos(d, size=16, extra=''):
    return f'<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true" style="width: {size}px; height: {size}px{"; " + extra if extra else ""}"><path d="{d}"></path></svg>'
MINUS = 'M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128Z'
PLUS = 'M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z'
X = 'M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z'
UNDO = main_src[main_src.index('<button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Undo">'):main_src.index('<button class="os-btn os-btn-ghost" type="button">Replay</button>')]
HINT_CHART = 'Click any part of the chart to change it.'

# ---------------------------------------------------------------- the canvas toolbar (CanvasToolbar.tsx: one row of controls, one caption line)
def width_field(value):
    return f'<label class="os-number" style="width: 96px"><input type="text" inputmode="numeric" value="{value}" aria-label="Width in pixels"><span class="os-number-unit">px</span></label>'

def height_field(value=None, disabled=False, focused=False):
    """Empty is Auto (the placeholder, no unit). A value gets its unit and a clear button that returns to Auto."""
    if disabled:
        return ('<label class="os-number is-disabled" style="width: 96px"><input type="text" inputmode="numeric" value="" placeholder="Auto" disabled '
                'aria-label="Height in pixels" aria-describedby="height-reason" style="color: var(--muted)"></label>')
    if value is None:
        return '<label class="os-number" style="width: 96px"><input type="text" inputmode="numeric" value="" placeholder="Auto" aria-label="Height in pixels"></label>'
    clear = (f'<button class="os-btn os-btn-ghost" type="button" aria-label="Clear height" '
             f'style="flex: none; width: 22px; height: 22px; padding: 0; margin-right: 2px; justify-content: center; color: var(--muted)">{phos(X, 12)}</button>')
    return (f'<label class="os-number" style="width: 96px"><input type="text" inputmode="numeric" value="{value}" aria-label="Height in pixels">'
            f'<span class="os-number-unit" style="padding-right: 2px">px</span>{clear}</label>')

def toolbar(preset='Tablet', width=768, height=None, disabled=False, hint=HINT_CHART, reason=''):
    segs = ''.join(f'<button class="os-segment" type="button" aria-pressed="{"true" if p == preset else "false"}">{p}</button>' for p in ['Phone', 'Tablet', 'Desktop'])
    cap = f'<span>{hint}</span>' + (f'<span id="height-reason">{reason}</span>' if reason else '')
    return f'''<div style="display: grid; gap: var(--space-1); padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--line); background: var(--canvas)">
      <div style="display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2) var(--space-6); min-width: 0">
        <div style="display: flex; align-items: center; gap: var(--space-2)">
          <span class="os-field-label">Preview width</span>
          <div class="os-segmented" role="group" aria-label="Preview width">{segs}</div>
          {width_field(width)}
        </div>
        <div style="display: flex; align-items: center; gap: var(--space-2)">
          <span class="os-field-label"{' style="color: var(--muted)"' if disabled else ''}>Height</span>
          {height_field(height, disabled)}
        </div>
        <div style="margin-left: auto; display: flex; align-items: center; gap: var(--space-1)">
          {UNDO}<button class="os-btn os-btn-ghost" type="button">Replay</button>
        </div>
      </div>
      <p style="display: flex; flex-wrap: wrap; gap: 0 var(--space-2); margin: 0; color: var(--muted); font: 500 11px/14px var(--font-sans)">{cap}</p>
    </div>'''

# ---------------------------------------------------------------- the chart, drawn at the paper's size
YRS = list(range(2015, 2025))
RATE = [5.3, 4.9, 4.4, 3.9, 3.7, 8.1, 5.4, 3.6, 3.6, 4.0]
CHROME_H = 146  # the article around the plot: padding, title, subtitle, source and their gaps
def auto_plot_h(W):
    return min(round((W - 48) * 268 / 572), 420)

def columns_svg(W, H):
    left, top_, bottom, right = 28, 20, 28, 0
    pw, ph = W - left - right, H - top_ - bottom
    y = lambda v: top_ + ph * (1 - v / 9)
    slot = pw / len(YRS)
    bw = min(slot * 0.44, 64)
    out = [f'<svg viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="Column chart of the U.S. unemployment rate by year, 2015 to 2024. It averaged 8.1% in 2020." style="display: block; font-family: var(--font-chart)">']
    out.append('<g style="stroke: var(--chart-grid)" stroke-width="1">' + ''.join(f'<line x1="{left}" y1="{y(t) + .5:.1f}" x2="{W}" y2="{y(t) + .5:.1f}"></line>' for t in (3, 6, 9)) + '</g>')
    out.append('<g font-size="11" style="fill: var(--chart-muted)">' + ''.join(f'<text x="0" y="{y(t) + 4:.1f}">{t}%</text>' for t in (0, 3, 6, 9)) + '</g>')
    hi = YRS.index(2020)
    cx = lambda i: left + slot * (i + .5)
    out.append(f'<rect x="{cx(hi) - slot * .4:.1f}" y="{top_}" width="{slot * .8:.1f}" height="{ph}" style="fill: var(--chart-grid)" opacity="0.6"></rect>')
    out.append('<g style="fill: var(--chart-series)">' + ''.join(f'<rect x="{cx(i) - bw / 2:.1f}" y="{y(v):.1f}" width="{bw:.1f}" height="{top_ + ph - y(v):.1f}"></rect>' for i, v in enumerate(RATE) if i != hi) + '</g>')
    out.append(f'<rect x="{cx(hi) - bw / 2:.1f}" y="{y(8.1):.1f}" width="{bw:.1f}" height="{top_ + ph - y(8.1):.1f}" style="fill: var(--chart-highlight)"></rect>')
    out.append(f'<text x="{cx(hi):.1f}" y="{y(8.1) - 7:.1f}" font-size="12" font-weight="600" text-anchor="middle" style="fill: var(--chart-ink)">8.1%</text>')
    nx = cx(hi) + slot * .4 + 4
    out.append(f'<line x1="{nx - 2:.1f}" y1="{y(7.4) + .5:.1f}" x2="{nx + 9:.1f}" y2="{y(7.4) + .5:.1f}" stroke-width="1" style="stroke: var(--chart-ink-2)"></line>')
    out.append(f'<text x="{nx + 13:.1f}" y="{y(7.4) - 2:.1f}" font-size="11" style="fill: var(--chart-ink-2)"><tspan x="{nx + 13:.1f}">Monthly peak of 14.8%</tspan><tspan x="{nx + 13:.1f}" dy="14">in April</tspan></text>')
    out.append(f'<line x1="{left}" y1="{top_ + ph + .5:.1f}" x2="{W}" y2="{top_ + ph + .5:.1f}" stroke-width="1" style="stroke: var(--chart-ink)"></line>')
    out.append('<g font-size="11" text-anchor="middle" style="fill: var(--chart-muted)">' + ''.join(
        f'<text x="{cx(i):.1f}" y="{H - 10}"{" font-weight=" + chr(34) + "600" + chr(34) + " style=" + chr(34) + "fill: var(--chart-ink)" + chr(34) if i == hi else ""}>{yr}</text>' for i, yr in enumerate(YRS)) + '</g>')
    out.append('</svg>')
    return ''.join(out)

def chart_paper(W, H=None):
    """Returns (article html, paper height). H is the author's height; None is Auto."""
    ph = (H - 2 - CHROME_H) if H else auto_plot_h(W)
    a = article('Unemployment averaged 8.1% in 2020', 'U.S. unemployment rate, average of monthly rates, 2015 to 2024',
                columns_svg(W - 50, ph), 'Source: Bureau of Labor Statistics, via FRED')
    return a, (H or ph + CHROME_H + 2)

# ---------------------------------------------------------------- the handles, drawn on the paper's edge outside the chart
HAIR = 'position: absolute; background: var(--accent)'
def handles(W, H, state='idle', table=False):
    """state: idle, bottom-hover, right-hover, corner-drag. 8px hit areas centred on the edge; only the corner grip shows at rest."""
    r_on = state in ('right-hover', 'corner-drag')
    b_on = state in ('bottom-hover', 'corner-drag')
    out = [f'<div role="separator" aria-orientation="vertical" aria-label="Chart width" aria-valuenow="{W}" aria-valuemin="280" aria-valuemax="1600" tabindex="0" '
           f'style="position: absolute; top: 0; bottom: 0; right: -4px; width: 8px; cursor: ew-resize">'
           + (f'<span style="{HAIR}; top: 0; bottom: 0; left: 3px; width: 1px"></span>' if r_on else '') + '</div>']
    if not table:
        out.append(f'<div role="separator" aria-orientation="horizontal" aria-label="Chart height" aria-valuenow="{H}" aria-valuemin="200" aria-valuemax="2400" tabindex="0" '
                   f'style="position: absolute; left: 0; right: 0; bottom: -4px; height: 8px; cursor: ns-resize">'
                   + (f'<span style="{HAIR}; left: 0; right: 0; top: 3px; height: 1px"></span>' if b_on else '') + '</div>')
        grip = 'background: var(--accent); border-color: var(--accent)' if state == 'corner-drag' else 'background: var(--canvas); border-color: var(--line-control)'
        out.append(f'<div aria-hidden="true" style="position: absolute; right: -4px; bottom: -4px; width: 8px; height: 8px; box-sizing: border-box; border: 1px solid; {grip}; cursor: nwse-resize"></div>')
    return ''.join(out)

def cursor(kind, x, y):
    """The system pointer, drawn only so the board shows where it is. kind: ns, ew, nwse."""
    rot = {'ns': 0, 'ew': 90, 'nwse': -45}[kind]
    return (f'<svg aria-hidden="true" width="22" height="22" viewBox="-11 -11 22 22" style="position: absolute; left: {x - 11}px; top: {y - 11}px; z-index: 3; overflow: visible; pointer-events: none">'
            f'<g transform="rotate({rot})"><path d="M0,-10 L5,-4 L1.6,-4 L1.6,4 L5,4 L0,10 L-5,4 L-1.6,4 L-1.6,-4 L-5,-4 Z" fill="#000" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"></path></g></svg>')

# ---------------------------------------------------------------- zoom, floating at the desk's bottom-right
def zoom(pct='100%', open_=False):
    btn = 'height: 26px; border: 0; border-radius: 0'
    menu = ''
    if open_:
        row = 'min-height: var(--control-h); border-left-color: transparent'
        menu = f'''<div class="os-popover" style="position: absolute; right: -1px; bottom: calc(100% + 4px); z-index: 2">
            <div class="os-menu" role="menu" aria-label="Zoom" style="min-width: 152px">
              <button class="os-menu-item" role="menuitem" type="button" style="{row}; background: var(--panel); color: var(--ink)">Fit width</button>
              <hr class="os-menu-rule">
              <button class="os-menu-item" role="menuitem" type="button" style="{row}">50%</button>
              <button class="os-menu-item" role="menuitem" type="button" style="{row}">100%</button>
              <button class="os-menu-item" role="menuitem" type="button" style="{row}">200%</button>
            </div>
          </div>'''
    trig = 'background: var(--panel); color: var(--ink)' if open_ else ''
    return f'''<div role="group" aria-label="Zoom" style="position: absolute; right: var(--space-4); bottom: var(--space-4); z-index: 2; display: flex; align-items: center; border: 1px solid var(--line-strong); border-radius: var(--radius-xs); background: var(--canvas)">
          {menu}
          <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Zoom out" style="{btn}">{phos(MINUS)}</button>
          <button class="os-btn os-btn-ghost" type="button" aria-haspopup="menu" aria-expanded="{"true" if open_ else "false"}" aria-label="Zoom, {pct}" style="{btn}; width: 52px; padding: 0; justify-content: center; border-inline: 1px solid var(--line); font: 400 12px/16px var(--font-mono); {trig}">{pct}</button>
          <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Zoom in" style="{btn}">{phos(PLUS)}</button>
        </div>'''

# ---------------------------------------------------------------- the desk
DESK_W = 1440 - 320  # beside the docked inspector
def desk_html(paper, W, H, state='idle', table=False, readout='', z=1.0, pct='100%', menu=False, cur='', scroll=False, **tb):
    zw = round(W * z)
    zh = round(H * z) if H else None
    hs = f'; height: {H}px' if H else ''
    whs = f'; height: {zh}px' if H else ''
    inner = f'<div class="os-paper" style="box-sizing: border-box; width: {W}px{hs}; max-width: none; zoom: {z}">{paper}</div>' if z != 1 else \
            f'<div class="os-paper" style="box-sizing: border-box; width: {W}px{hs}; max-width: none">{paper}</div>'
    ro = f'<p aria-hidden="true" style="margin: var(--space-2) 0 0; text-align: center; color: var(--ink); font: 400 12px/16px var(--font-mono)">{readout}</p>' if readout else ''
    bar = ''
    if scroll:
        view = DESK_W - 1
        thumb = view * view / (W + 48)
        bar = f'<div aria-hidden="true" style="position: absolute; left: 0; right: 0; bottom: 0; height: 12px; background: var(--panel); border-top: 1px solid var(--line)"><span style="position: absolute; left: 2px; top: 3px; width: {thumb:.0f}px; height: 6px; border-radius: 3px; background: var(--line-control)"></span></div>'
    return f'''  <main class="os-desk" aria-label="Desk" style="grid-template-rows: auto minmax(0, 1fr)">
    {toolbar(**tb)}
    <div style="position: relative; min-height: 0; overflow: hidden">
      <div class="os-stage" style="justify-items: safe center; height: 100%; box-sizing: border-box; overflow: hidden">
        <div>
          <div style="position: relative; width: {zw}px{whs}">
            {inner}
            {handles(zw, zh, state, table)}
            {cur}
          </div>
          {ro}
        </div>
      </div>
      {zoom(pct, menu)}
      {bar}
    </div>
  </main>'''

def chart_screen(W, H=None, preset='Tablet', state='idle', set_height=None, **kw):
    a, ph = chart_paper(W, H)
    return shell(top('Visualize'), desk_html(a, W, ph, state=state, preset=preset, width=W, height=set_height, **kw), MAIN_ASIDE)

# 1. At rest: Tablet, height Auto. Only the corner grip shows.
s_idle = chart_screen(768)
# 2. A height of 520 px, the pointer on the bottom edge.
s_hover = chart_screen(768, 520, state='bottom-hover', set_height=520, cur=cursor('ns', 470, 524))
# 3. Dragging the corner: both edges and the grip in accent, the fields and the readout live.
s_drag = chart_screen(896, 580, preset=None, state='corner-drag', set_height=580, readout='896 × 580', cur=cursor('nwse', 909, 593))
# 4. Desktop at 1280 is wider than the desk: the paper keeps its width and the desk scrolls sideways.
s_wide = chart_screen(1280, preset='Desktop', scroll=True)
# 5. Zoom at 67%, its menu open: the Desktop paper drawn whole.
s_zoom = chart_screen(1280, preset='Desktop', z=0.67, pct='67%', menu=True)
# 6. A table: Height is disabled with its reason in the caption line; the paper has only the right handle.
TBL = [('state', 'State', 'left'), ('rate', 'Rate, 2024', 'left'), ('change', 'Change from 2023', 'right'), ('region', 'Region', 'left'), ('trend', '2024 by month', 'left')]
tbl_art = article(TBL_TITLE, TBL_SUB, state_table(TBL), TBL_SRC)
tbl_side = side_to('\n\n'.join([sec('Table', table_settings), sec('Columns', col_list() + '\n' + REORDER_HELP, meta='5 of 6 shown')]), 'Refine', TBL_TABS, foot('ChartType', 'Annotate'))
s_table = shell(top('Visualize', title='Highest unemployment, 2024'),
                desk_html(tbl_art, 768, None, state='right-hover', table=True, preset='Tablet', width=768, disabled=True,
                          reason='Tables grow with their rows.', cur=cursor('ew', 768, 300)),
                tbl_side)

# ---------------------------------------------------------------- the board
NOTE = '''Spec: chart size (sprint/chart-size). State: a column chart on Visualize, Refine, at the Tablet preview, then a table. The height is saved on the chart through layout.setHeight (one undo step, "Set chart height", "Reset chart height" when cleared), 200 to 2400 px, 320 for small multiples. The preview width stays editor state, as today.
Drawn: Height in the canvas toolbar, Auto and 520 px; the paper at exactly the preview width, the desk scrolling sideways when it is wider; right, bottom and corner resize handles at rest, hovered and dragged with the live readout; zoom, closed and with its menu open at 67%; a table, where Height is disabled and only the right handle exists.
Decisions: the table's reason sits in the toolbar's caption line (where the year note goes), tied to the field by aria-describedby, because a disabled field takes no focus or hover. Focus on a handle draws the accent line at 2px, the focus-ring width; hover draws it at 1px. Zoom steps follow a ladder (25, 33, 50, 67, 75, 100, 125, 150, 200), so 67% is one press below 75%. Zoom scales only the drawing on the desk; the handles stay at screen size.
Left out: zoom shortcuts in the menu (DESIGN.md lists them), a height readout on hover, handles on Publish's preview.
Proposed copy: "Height", "Auto", "Clear height", "Tables grow with their rows.", "Chart width", "Chart height", "Zoom out", "Zoom in", "Fit width".'''

ITEMS = [
    ('At rest: Tablet, height Auto, only the corner grip shows', s_idle),
    ('Height 520 px, the pointer on the bottom edge', s_hover),
    ('Dragging the corner, the size live under the paper', s_drag),
    ('Desktop at 1280, wider than the desk: the desk scrolls', s_wide),
    ('Zoom menu open, the paper at 67%', s_zoom),
    ('A table: Height disabled with its reason, only the right handle', s_table),
]

captured = {}
_real = write
write = lambda n, html: captured.__setitem__(n, html)
try:
    screens_page('CanvasSize', 'Canvas size: height, resize handles and zoom',
                 'The paper at exactly the preview width with a Height field in the canvas toolbar, resize handles on the paper’s right and bottom edges and corner, a desk that scrolls when the paper is wider, and a zoom control at the desk’s bottom-right. A table has no height and only the width handle.',
                 ITEMS, cols=3)
finally:
    write = _real
html = captured['CanvasSize']
# The board note sits above the frames, as wide as a canvas note, in the board's own type.
note_html = ''.join(f'<p style="margin: 0">{line}</p>' for line in NOTE.split('\n'))
note = f'''
 <aside aria-label="Board note" style="width: 900px; display: grid; gap: var(--space-2); padding: var(--space-4); border: 1px solid var(--line); background: var(--canvas); color: var(--ink-2); font: 400 14px/20px var(--font-sans)">{note_html}</aside>'''
anchor = 'font: 400 13px/18px var(--font-sans)">'
i = html.index(anchor, html.index('<x-dc>')) + len(anchor)
html = html[:i] + note + html[i:]
NOTE_H = 422  # measured in the render: the note and the 96px gap under it
html = html.replace('"height":2112}', f'"height":{2112 + NOTE_H}}}', 1)
write('CanvasSize', html)
print('ok')
