"""Regenerates the editor boards that share the shell, after the product review."""
import re, sys, json
P = sys.argv[1].rstrip('/') + '/'

CARET = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z"></path></svg>'
CHEV = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z"></path></svg>'
WARN = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM222.93,203.8a8.5,8.5,0,0,1-7.48,4.2H40.55a8.5,8.5,0,0,1-7.48-4.2,7.59,7.59,0,0,1,0-7.72L120.52,44.21a8.75,8.75,0,0,1,15,0l87.45,151.87A7.59,7.59,0,0,1,222.93,203.8ZM120,144V104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,180Z"></path></svg>'
CHECK = '<svg class="os-icon os-check" viewBox="0 0 256 256" aria-hidden="true"><path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z"></path></svg>'
MARK = '<svg viewBox="0 0 18 18" role="img" aria-label="OpenChart mark placeholder"><rect x="0.5" y="0.5" width="17" height="17" fill="none" stroke="currentColor" stroke-dasharray="2 2"></rect></svg>'
META = 'color: var(--muted); font: 500 11px/14px var(--font-sans)'
FONTS = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600;700&family=Newsreader:wght@500&family=Schibsted+Grotesk:wght@400;500;600;700&display=swap'

main_src = open(P + 'Main.dc.html').read()
DESKBAR = main_src[main_src.index('<div class="os-deskbar">'):main_src.index('<div class="os-stage">')].rstrip()

def page(title, desc, body, w=1440, h=900, script='renderVals() { return {}; }'):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="description" content="{desc}">
<title>{title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="shell.css">
<link rel="stylesheet" href="ds/openstudio/components/bundle.css">
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="{FONTS}">
<style>
body{{margin:0}}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
  {script}
}}
</script>
</body>
</html>
'''

def top(step, save='<span class="os-badge os-badge-published" role="status">Saved</span>', extra='', title='Unemployment rate', checks=True, menu_open=False):
    cur = lambda s: ' aria-current="step"' if s == step else ''
    count = f'<span style="font: 500 11px/14px var(--font-sans)">2 checks</span>' if checks else ''
    label = ' aria-label="Publish, 2 checks"' if checks else ''
    return f'''  <header class="os-topbar">
    <a class="os-brand" href="Library.dc.html">
      {MARK}
      <span>OpenStudio</span>
    </a>
    <button class="os-btn os-btn-ghost" type="button" aria-haspopup="menu" aria-expanded="{'true' if menu_open else 'false'}" aria-label="{title}, document menu" style="color: var(--ink); font-weight: 600; padding: 0 6px">
      <span class="os-topbar-title">{title}</span>
      {CARET.replace('aria-hidden="true"', 'aria-hidden="true" style="color: var(--muted)"')}
    </button>
    {save}{extra}
    <nav class="os-steps" aria-label="Steps">
      <a class="os-step" href="Data.dc.html"{cur('Data')} style="text-decoration: none">Data</a>
      <a class="os-step" href="Main.dc.html"{cur('Visualize')} style="text-decoration: none">Visualize</a>
      <a class="os-step" href="Publish.dc.html"{cur('Publish')}{label} style="text-decoration: none; gap: 6px">Publish{count}</a>
    </nav>
  </header>'''

CHART = '<dc-import name="Chart" hint-size="100%,440px"></dc-import>'
def desk(paper=CHART, deskbar=DESKBAR, before_stage='', paper_style='', rows=''):
    st = f' style="{paper_style}"' if paper_style else ''
    rs = f' style="grid-template-rows: {rows}"' if rows else ''
    return f'''  <main class="os-desk"{rs}>
    {deskbar}
{before_stage}    <div class="os-stage">
      <div class="os-paper"{st}>
        {paper}
      </div>
    </div>
  </main>'''

def tabs(sel):
    out = ['    <div class="os-tabs" role="tablist">']
    for name, href in [('Chart type', 'ChartType'), ('Refine', 'Main'), ('Annotate', 'Annotate'), ('Layout', 'Layout')]:
        out.append(f'      <a class="os-tab" role="tab" aria-selected="{"true" if name == sel else "false"}" href="{href}.dc.html" style="text-decoration: none">{name}</a>')
    return '\n'.join(out + ['    </div>'])

def sec(title, body='', meta='', open_=True, head_style=''):
    m = f'\n            <span class="os-section-meta">{meta}</span>' if meta else ''
    hs = f' style="{head_style}"' if head_style else ''
    b = f'\n          <div class="os-section-body">\n{body}\n          </div>' if open_ and body else ''
    return f'''        <section class="os-section">
          <button class="os-section-head" type="button" aria-expanded="{'true' if open_ and body else 'false'}"{hs}>
            {CHEV}
            <span>{title}</span>{m}
          </button>{b}
        </section>'''

def select(label, value, stack=False, help_=''):
    h = f'\n              <p class="os-field-help">{help_}</p>' if help_ else ''
    return f'''            <div class="os-field{' os-field-stack' if stack else ''}">
              <span class="os-field-label">{label}</span>
              <button class="os-select" type="button" aria-haspopup="listbox" aria-expanded="false" aria-label="{label}"><span>{value}</span>{CARET}</button>{h}
            </div>'''

def text(label, value='', placeholder='', rows=0, help_='', type_='text'):
    ph = f' placeholder="{placeholder}"' if placeholder else ''
    if rows:
        ctl = f'<textarea class="os-input" rows="{rows}" style="height: auto; padding-block: 5px; resize: vertical"{ph}>{value}</textarea>'
    else:
        ctl = f'<input class="os-input" type="{type_}" value="{value}"{ph}>'
    h = f'\n              <span class="os-field-help">{help_}</span>' if help_ else ''
    return f'''            <label class="os-field os-field-stack">
              <span class="os-field-label">{label}</span>
              {ctl}{h}
            </label>'''

def seg(label, options, on, stack=False):
    btns = ''.join(f'<button class="os-segment" type="button" aria-pressed="{"true" if o == on else "false"}">{o}</button>' for o in options)
    return f'''            <div class="os-field{' os-field-stack' if stack else ''}">
              <span class="os-field-label">{label}</span>
              <div class="os-segmented" role="group" aria-label="{label}">{btns}</div>
            </div>'''

def check(label, on=False, switch=False):
    cls, role = ('os-switch', ' role="switch"') if switch else ('os-checkbox', '')
    return f'            <label class="os-choice"><input class="{cls}" type="checkbox"{role}{" checked" if on else ""}><span>{label}</span></label>'

def foot(back=None, nxt=None, primary=True, extra=''):
    b = f'<a class="os-btn" href="{back}.dc.html">Back</a>' if back else '<span></span>'
    n = f'<a class="os-btn{" os-btn-primary" if primary else ""}" href="{nxt}.dc.html">Proceed</a>' if nxt else ''
    return f'''    <div style="display: flex; justify-content: space-between; gap: var(--space-2); padding: var(--space-3); border-top: 1px solid var(--line)">
      {b}{extra}{n}
    </div>'''

def side(inner, label='Inspector', tab=None, footer=''):
    rows = ('auto ' if tab else '') + 'minmax(0, 1fr)' + (' auto' if footer else '')
    return f'''  <aside class="os-side" aria-label="{label}" style="grid-template-rows: {rows}">
{tabs(tab) if tab else ''}
    <div class="os-side-scroll">
      <div class="os-inspector">
{inner}
      </div>
    </div>
{footer}
  </aside>'''

def shell(*parts):
    return '<div class="os-shell" style="height: 100vh; min-height: 640px">\n\n' + '\n\n'.join(parts) + '\n\n</div>'

def write(name, html):
    open(P + name + '.dc.html', 'w').write(html)

# ---------------------------------------------------------------- Refine
def refine_sections(axes_head=''):
    axes = f'''            <div class="os-field">
              <span class="os-field-label">Range</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">
                <label class="os-number" style="width: 72px"><input type="text" inputmode="decimal" value="0" aria-label="Range minimum"><span class="os-number-unit">%</span></label>
                <span style="color: var(--muted); font-size: 12px">to</span>
                <label class="os-number" style="width: 72px"><input type="text" inputmode="decimal" value="9" aria-label="Range maximum"><span class="os-number-unit">%</span></label>
              </div>
            </div>
            <div class="os-field">
              <span class="os-field-label">Ticks</span>
              <label class="os-number" style="width: 72px"><input type="text" inputmode="numeric" value="3" aria-label="Tick spacing"><span class="os-number-unit">%</span></label>
            </div>
            <div class="os-field">
              <span class="os-field-label">Decimals</span>
              <label class="os-number" style="width: 72px"><input type="text" inputmode="numeric" value="1" aria-label="Decimals"></label>
            </div>
            <div class="os-field">
              <span class="os-field-label">Before the number</span>
              <input class="os-input" type="text" value="" aria-label="Text before the number" style="width: 72px">
            </div>
            <div class="os-field">
              <span class="os-field-label">After the number</span>
              <input class="os-input" type="text" value="%" aria-label="Text after the number" style="width: 72px">
            </div>
{check('Thousands separator')}
{check('Values are fractions: show 0.053 as 5.3%')}
            <p class="os-field-help" role="status">In your data, 5.3 is shown as <span style="color: var(--ink); font: 500 12px/16px var(--font-mono)">5.3%</span>. <button class="os-btn-text" type="button">Write a custom format</button></p>'''
    colors = '''            <div class="os-field">
              <span class="os-field-label">Bars</span>
              <div class="os-swatch-field">
                <button class="os-swatch" type="button" aria-label="Bar color, #8a8f98" style="--os-color: var(--chart-series)"></button>
                <input class="os-input os-input-mono" type="text" value="#8a8f98" aria-label="Bar color hex">
              </div>
            </div>
            <div class="os-field">
              <span class="os-field-label">Highlight</span>
              <div class="os-swatch-field">
                <button class="os-swatch" type="button" aria-label="Highlight color, #d9622b" style="--os-color: var(--chart-highlight)"></button>
                <input class="os-input os-input-mono" type="text" value="#d9622b" aria-label="Highlight color hex">
              </div>
            </div>
''' + select('Highlighted bar', '2020')
    labels = check('Show value labels', True, switch=True) + '\n' + check('Only on the highlighted bar', True)
    bars = '''            <div class="os-field">
              <span class="os-field-label">Spacing</span>
              <div class="os-slider-row">
                <input class="os-slider" type="range" min="0" max="80" value="56" aria-label="Bar spacing" style="--os-fill: 70%">
                <label class="os-number"><input type="text" inputmode="numeric" value="56" aria-label="Bar spacing in percent"><span class="os-number-unit">%</span></label>
              </div>
            </div>'''
    return '\n\n'.join([sec('Vertical axis', axes, head_style=axes_head), sec('Colors', colors), sec('Labels', labels), sec('Bars', bars), sec('Sorting', '', meta='Data order', open_=False)])

write('Main', page('Visualize, Refine', 'The Visualize step on the Refine tab: axis range and number format, colors, labels and bar spacing beside the chart.',
    shell(top('Visualize'), desk(), side(refine_sections(), tab='Refine', footer=foot('ChartType', 'Annotate')))))

sel_overlay = CHART + '''
        <div role="group" aria-label="Selected on the chart: vertical axis" style="position: absolute; left: 20px; top: 106px; width: 30px; height: 242px; outline: 1px solid var(--accent); outline-offset: 2px; cursor: pointer"></div>
        <div class="os-tooltip" role="status" style="position: absolute; left: 60px; top: 108px">Vertical axis</div>'''
write('Selected', page('Visualize, an axis selected on the chart', 'Clicking a part of the chart selects it and opens its controls: here the vertical axis is selected and the inspector shows its section.',
    shell(top('Visualize'), desk(sel_overlay, paper_style='position: relative'),
          side(refine_sections(axes_head='background: var(--panel); box-shadow: inset 0 -1px 0 var(--accent)'), tab='Refine', footer=foot('ChartType', 'Annotate')))))

# ---------------------------------------------------------------- Chart type
def chart_type(name, title, desc, row):
    suggested_row = '''        <section class="os-section" style="padding: var(--space-2) var(--space-3) var(--space-3)">
          <h2 style="margin: 0 0 var(--space-2); font: 600 12px/16px var(--font-sans)">Suggested for your data</h2>
          <div role="group" aria-label="Suggested for your data" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-2)">
            <sc-for list="{{ suggested }}" as="tile" hint-placeholder-count="3">
              <button class="os-tile" type="button" aria-label="{{ tile.label }}" style="width: auto">
                <svg viewBox="0 0 88 56" aria-hidden="true"><path class="{{ tile.cls }}" d="{{ tile.d }}"></path></svg>
                <span class="os-tile-name">{{ tile.name }}<span class="os-tile-hint">{{ tile.hint }}</span></span>
              </button>
            </sc-for>
          </div>
        </section>
''' if row else ''
    inner = f'''        <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-bottom: 1px solid var(--line)">
{select('Labels', 'Year')}
{select('Values', 'Rate', help_='Choose several columns to draw one series for each.')}
{select('Group by', 'None')}
        </div>
        <div style="padding: var(--space-3) var(--space-3) 0">
{select('What do you want to show?', 'Change over time', stack=True)}
        </div>
{suggested_row}
        <sc-for list="{{{{ groups }}}}" as="group" hint-placeholder-count="4">
          <section class="os-section" style="padding: var(--space-2) var(--space-3) var(--space-3)">
            <h2 style="margin: 0 0 var(--space-2); font: 600 12px/16px var(--font-sans)">{{{{ group.name }}}}</h2>
            <div role="group" aria-label="{{{{ group.name }}}}" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-2)">
              <sc-for list="{{{{ group.tiles }}}}" as="tile" hint-placeholder-count="3">
                <button class="os-tile" type="button" aria-pressed="{{{{ tile.pressed }}}}" aria-disabled="{{{{ tile.disabled }}}}" style="width: auto">
                  <svg viewBox="0 0 88 56" aria-hidden="true"><path class="{{{{ tile.cls }}}}" d="{{{{ tile.d }}}}"></path></svg>
                  <span class="os-tile-name">{{{{ tile.name }}}}<span class="os-tile-hint">{{{{ tile.hint }}}}</span></span>
                </button>
              </sc-for>
            </div>
          </section>
        </sc-for>'''
    tag = "''" if row else "'Suggested'"
    script = f'''renderVals() {{
    var column = 'M12 48V26h10v22z M28 48V20h10v28z M44 48V30h10v18z M60 48V10h10v38z';
    var stacked = 'M12 48V34h10v14z M12 32V24h10v8z M28 48V30h10v18z M28 28V16h10v12z M44 48V36h10v12z M44 34V28h10v6z M60 48V26h10v22z M60 24V10h10v14z';
    var bar = 'M10 10h50v8H10z M10 24h66v8H10z M10 38h34v8H10z';
    var line = 'M8 42 L26 30 L44 34 L62 14 L80 20';
    var area = 'M8 48 L8 38 L26 28 L44 32 L62 14 L80 20 L80 48 Z';
    var dots = 'M18 38a3 3 0 1 0 .01 0z M34 28a3 3 0 1 0 .01 0z M50 32a3 3 0 1 0 .01 0z M62 16a3 3 0 1 0 .01 0z';
    var rows = 'M10 12h68 M10 24h68 M10 36h68 M10 48h44';
    var tag = {tag};
    var t = function (name, d, cls, opts) {{
      opts = opts || {{}};
      return {{ name: name, d: d, cls: cls, hint: opts.hint || '', label: name + (opts.hint ? ', ' + opts.hint : ''), pressed: opts.pressed ? 'true' : 'false', disabled: opts.disabled ? 'true' : 'false' }};
    }};
    return {{
      suggested: [t('Line', line, 's'), t('Column', column, 'm', {{ hint: 'In use' }}), t('Area', area, 'm')],
      groups: [
        {{ name: 'Bars and columns', tiles: [t('Bar', bar, 'm'), t('Column', column, 'm', {{ pressed: true, hint: tag }}), t('Stacked column', stacked, 'm', {{ disabled: true, hint: 'Needs two value columns' }})] }},
        {{ name: 'Lines and areas', tiles: [t('Line', line, 's', {{ hint: tag }}), t('Area', area, 'm', {{ hint: tag }})] }},
        {{ name: 'Correlation', tiles: [t('Scatter', dots, 'm2', {{ disabled: true, hint: 'Needs two numeric columns' }})] }},
        {{ name: 'Tables and maps', tiles: [t('Table', rows, 's')] }}
      ]
    }};
  }}'''
    write(name, page(title, desc, shell(top('Visualize'), desk(), side(inner, tab='Chart type', footer=foot('Data', 'Main'))), script=script))

chart_type('ChartType', 'Visualize, Chart type', 'The Chart type tab: the columns in use pinned on top, a row of suggested types, then the gallery with types that do not fit dimmed and explained.', True)
chart_type('ChartTypeTags', 'Visualize, Chart type, suggestions as tags', 'The other placement for suggestions: no separate row, with suggested types tagged inside the gallery.', False)

# ---------------------------------------------------------------- Annotate
ann_row = lambda label, kind, current: f'''              <div class="os-menu-item"{' aria-current="true" style="background: var(--panel); border-left-color: transparent"' if current else ''}>
                <span style="flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink){'; font-weight: 600' if current else ''}">{label}</span>
                <span style="{META}">{kind}</span>
                <button class="os-btn-text" type="button">Remove</button>
              </div>'''
ann_text = '\n'.join([
    text('Title', 'Unemployment averaged 8.1% in 2020'),
    text('Description', 'U.S. unemployment rate, average of monthly rates, 2015 to 2024', rows=2),
    text('Notes', placeholder='Method, caveats or definitions, shown under the chart', rows=2),
    text('Source name', 'Bureau of Labor Statistics, via FRED'),
    text('Source link', placeholder='https://', type_='url'),
    text('Byline', placeholder='Name or desk', help_='Shown in the footer when filled in.'),
    text('Alt text', placeholder='Column chart of the U.S. unemployment rate by year, 2015 to 2024. The highest value is 8.1% in 2020.', rows=3, help_='Left empty, the generated description shown here is used.')])
ann_list = f'''            <div style="display: flex; align-items: center; gap: var(--space-2)">
              <span class="os-field-label" style="flex: 1 1 auto">Add</span>
              <button class="os-btn" type="button" aria-pressed="false">Text</button>
              <button class="os-btn" type="button" aria-pressed="false">Range</button>
              <button class="os-btn" type="button" aria-pressed="false">Line</button>
            </div>
            <p class="os-field-help">Press one, then click the chart where it goes. For a range, drag across the years.</p>
            <div>
{ann_row('Monthly peak of 14.8% in April', 'Text', True)}
              <hr class="os-rule">
{ann_row('2020', 'Range', False)}
            </div>
{text('Text', 'Monthly peak of 14.8% in April')}
            <div class="os-field">
              <span class="os-field-label">Anchored at</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">
                <label class="os-number" style="width: 84px"><input type="text" value="2020" aria-label="Anchor year"></label>
                <label class="os-number" style="width: 72px"><input type="text" inputmode="decimal" value="8.1" aria-label="Anchor rate"><span class="os-number-unit">%</span></label>
              </div>
            </div>
{check('Draw a connector to the anchor', True)}
{check('Show on phones', True)}'''
ann_overlay = CHART + '''
        <div role="group" aria-label="Selected annotation: Monthly peak of 14.8% in April" style="position: absolute; left: 378px; top: 138px; width: 132px; height: 36px; outline: 1px solid var(--accent); cursor: move">
          <span aria-hidden="true" style="position: absolute; left: -4px; top: -4px; width: 7px; height: 7px; background: var(--accent)"></span>
          <span aria-hidden="true" style="position: absolute; right: -4px; top: -4px; width: 7px; height: 7px; background: var(--accent)"></span>
          <span aria-hidden="true" style="position: absolute; left: -4px; bottom: -4px; width: 7px; height: 7px; background: var(--accent)"></span>
          <span aria-hidden="true" style="position: absolute; right: -4px; bottom: -4px; width: 7px; height: 7px; background: var(--accent)"></span>
        </div>'''
write('Annotate', page('Visualize, Annotate', 'The Annotate tab: the text every chart carries, annotations placed by clicking the chart with one selected, and tooltips.',
    shell(top('Visualize'), desk(ann_overlay, paper_style='position: relative'),
          side('\n\n'.join([sec('Text', ann_text), sec('Annotations', ann_list, meta='2'), sec('Tooltips', '', meta='Year and Rate', open_=False)]), tab='Annotate', footer=foot('Main', 'Layout')))))

# ---------------------------------------------------------------- Layout
theme = f'''            <div role="listbox" aria-label="Theme">
              <sc-for list="{{{{ themes }}}}" as="theme" hint-placeholder-count="3">
                <div class="os-menu-item" role="option" aria-selected="{{{{ theme.selected }}}}" style="min-height: 36px; border-left-color: transparent">
                  <span aria-hidden="true" style="display: inline-flex; gap: 2px">
                    <span style="width: 10px; height: 16px; background: {{{{ theme.c1 }}}}"></span>
                    <span style="width: 10px; height: 16px; background: {{{{ theme.c2 }}}}"></span>
                    <span style="width: 10px; height: 16px; background: {{{{ theme.c3 }}}}"></span>
                  </span>
                  <span style="flex: 1 1 auto; color: var(--ink); font-weight: {{{{ theme.weight }}}}">{{{{ theme.name }}}}</span>
                  <span style="{META}">{{{{ theme.note }}}}</span>
                </div>
              </sc-for>
            </div>
            <button class="os-btn" type="button" style="align-self: flex-start">Edit themes</button>'''
size = select('Width', 'Fills the space it is given') + '''
            <div class="os-field">
              <span class="os-field-label">Height</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">
                <div class="os-segmented" role="group" aria-label="Height"><button class="os-segment" type="button" aria-pressed="true">Auto</button><button class="os-segment" type="button" aria-pressed="false">Fixed</button></div>
              </div>
            </div>
            <p class="os-field-help">The chart is 440 px tall at the 620 px preview width. The preview width above only changes what you see here.</p>'''
appearance = seg('Dark mode', ['Light', 'Dark', 'Reader’s device'], 'Reader’s device', stack=True) + '\n' + select('Output locale', 'English (United States)', help_='Sets decimal marks, thousands separators and date names.')
footer_sw = '\n'.join([check('Source line', True, True), check('Logo', False, True), check('“Get the data” link', False, True), check('“Made with OpenStudio” credit', False, True)]) + '\n            <p class="os-field-help">“Get the data” lets readers download the Year and Rate columns.</p>'
write('Layout', page('Visualize, Layout', 'The Layout tab: theme, the chart’s size, dark mode, output locale and the parts of the footer.',
    shell(top('Visualize'), desk(), side('\n\n'.join([sec('Theme', theme), sec('Size', size), sec('Appearance', appearance), sec('Footer', footer_sw)]), tab='Layout', footer=foot('Annotate', 'Publish'))),
    script='''renderVals() {
    var t = function (name, note, c, selected) {
      return { name: name, note: note, c1: c[0], c2: c[1], c3: c[2], selected: selected ? 'true' : 'false', weight: selected ? 600 : 400 };
    };
    return {
      themes: [
        t('Clarity', 'In use', ['var(--chart-series)', 'var(--chart-highlight)', 'var(--chart-ink)'], true),
        t('Newsprint', '', ['var(--sample-1)', 'var(--sample-2)', 'var(--sample-3)'], false),
        t('Metro desk', 'Yours', ['var(--sample-4)', 'var(--sample-5)', 'var(--chart-ink-2)'], false)
      ]
    };
  }'''))

# ---------------------------------------------------------------- Publish
pub_deskbar = DESKBAR[:DESKBAR.index('<div class="os-deskbar-end">')] + '<div class="os-deskbar-end">\n        <span style="color: var(--muted); font-size: 12px; line-height: 16px">Shown as readers will see it</span>\n      </div>\n    </div>'
pub_deskbar = pub_deskbar.replace('>Preview width<', '>Preview at<')
def a_check(textline, where, fix, fix_href=''):
    fixel = f'<a class="os-btn-text" href="{fix_href}.dc.html">{fix}</a>' if fix_href else f'<button class="os-btn-text" type="button">{fix}</button>'
    return f'''            <div style="display: flex; flex-direction: column; gap: 2px">
              <p style="margin: 0; color: var(--ink)">{textline}</p>
              <div style="display: flex; align-items: baseline; gap: var(--space-3)">
                <span style="flex: 1 1 auto; {META}">{where}</span>
                {fixel}
                <button class="os-btn-text" type="button">Dismiss</button>
              </div>
            </div>'''
checks = a_check('Year labels overlap each other.', 'At phone width, 320 px', 'Preview fix') + '\n            <hr class="os-rule">\n' + a_check('Alt text is automatic.', 'Advice', 'Write one', 'Annotate') + '\n            <p class="os-field-help">Checks never block publishing. A fix opens the setting, and Publish stays one click away in the top bar.</p>'
ships = '''        <div style="padding: var(--space-3); border-bottom: 1px solid var(--line)">
          <p style="margin: 0"><span style="color: var(--ink); font-weight: 600">What leaves with the chart:</span> the Year and Rate columns, 10 rows. The Note column stays in this project.</p>
        </div>'''
image = '\n'.join([seg('Format', ['PNG', 'SVG', 'JPG', 'PDF'], 'PNG'), select('Size', 'Chart size, 620 × 440'), seg('Scale', ['1x', '2x', '3x'], '2x'), seg('Background', ['Theme', 'Transparent'], 'Theme'),
    check('Chart only, without title and footer'),
    '            <div style="display: flex; align-items: center; gap: var(--space-3)"><button class="os-btn" type="button">Export image</button><span style="' + META + '">unemployment-rate.png, 1240 × 880</span></div>'])
def code(title, body, extra=''):
    return f'''            <div class="os-code">
              <div class="os-code-title">
                <span>{title}</span>
                <button class="os-btn-text" type="button">Copy</button>
              </div>
              <pre aria-label="{title}" style="white-space: pre-wrap; overflow-wrap: anywhere">{body}</pre>
            </div>{extra}'''
embed_self = lambda primary: f'''            <p style="margin: 0">A folder to upload to your own site: the page, the chart’s data, the script, the fonts and a fallback image.</p>
            <div style="display: flex; align-items: center; gap: var(--space-3)">
              <button class="os-btn{' os-btn-primary' if primary else ''}" type="button">Download embed</button>
              <button class="os-btn-text" type="button">Test locally</button>
            </div>
{seg('Code', ['Responsive', 'Iframe'], 'Responsive')}
{code('Embed code', '&lt;div data-openstudio="<mark style="background: var(--accent-wash); color: inherit">https://YOUR-SITE/unemployment-rate/</mark>"&gt;&lt;/div&gt;' + chr(10) + '&lt;script async src="<mark style="background: var(--accent-wash); color: inherit">https://YOUR-SITE/unemployment-rate/</mark>embed.js"&gt;&lt;/script&gt;')}
            <p class="os-field-help">Replace the marked address with where you uploaded the folder. The chart sizes itself to the article.</p>'''
write('Publish', page('Publish, without a server', 'The Publish step in the browser-only build: design checks, what data leaves with the chart, image export and a downloadable embed folder.',
    shell(top('Publish'), desk(deskbar=pub_deskbar),
          side('\n\n'.join([sec('Checks', checks, meta='2 open'), ships, sec('Embed', embed_self(True)), sec('Image', image)]), label='Publish', footer=foot('Layout')))))

changes = '<a class="os-badge os-badge-changes" href="PublishHosted.dc.html" style="text-decoration: none">Unpublished changes</a>'
published = f'''            <p style="margin: 0">Readers see version 3 until you publish again. The link and the embed code stay the same.</p>
            <div style="display: flex; align-items: center; gap: var(--space-3)">
              <button class="os-btn os-btn-primary" type="button">Republish</button>
              <button class="os-btn-text" type="button">Unpublish</button>
            </div>
            <label class="os-field os-field-stack">
              <span class="os-field-label">Public link</span>
              <span style="display: flex; gap: var(--space-2)"><input class="os-input os-input-mono" type="text" readonly value="https://charts.example.org/unemployment-rate" style="flex: 1 1 auto; min-width: 0"><button class="os-btn" type="button">Copy</button></span>
            </label>
{seg('Code', ['Responsive', 'Iframe', 'Image link'], 'Responsive')}
{code('Embed code', '&lt;div data-openstudio="https://charts.example.org/unemployment-rate/"&gt;&lt;/div&gt;' + chr(10) + '&lt;script async src="https://charts.example.org/embed.js"&gt;&lt;/script&gt;')}
{check('Readers can download the data', False, True)}
{check('Follow the reader’s dark mode', True, True)}
{check('Hide from search engines', False, True)}'''
ver = lambda n, when, who, live: f'''            <div style="display: flex; align-items: baseline; gap: var(--space-2); min-height: var(--control-h)">
              <span style="color: var(--ink); font-weight: {600 if live else 400}">Version {n}</span>
              <span style="flex: 1 1 auto; {META}">{when}, {who}</span>
              <button class="os-btn-text" type="button">View</button>
              {'<span style="' + META + '">Live</span>' if live else '<button class="os-btn-text" type="button">Restore</button>'}
            </div>'''
versions = ver(3, 'Today 14:02', 'M. Okafor', True) + '\n            <hr class="os-rule">\n' + ver(2, 'Yesterday 17:40', 'M. Okafor', False) + '\n            <hr class="os-rule">\n' + ver(1, 'Nov 24', 'J. Lindqvist', False)
write('PublishHosted', page('Publish, with a server', 'The Publish step when OpenStudio runs on a newsroom server: a published chart with unpublished changes, its public link, embed code and versions.',
    shell(top('Publish', extra='\n    ' + changes), desk(deskbar=pub_deskbar),
          side('\n\n'.join([sec('Checks', checks, meta='2 open'), ships, sec('Published', published, meta='Version 3'), sec('Versions', versions, meta='3'),
                            sec('Image', '', meta='PNG, 620 × 440', open_=False), sec('Host it yourself', '', meta='Download embed', open_=False)]), label='Publish', footer=foot('Layout')))))

# ---------------------------------------------------------------- Failure states
err_paper = f'''<div style="min-height: 440px; display: flex; flex-direction: column; justify-content: center; gap: var(--space-3); padding: var(--space-6)">
          <div class="os-notice os-notice-danger" role="alert">
            <p class="os-notice-title">{WARN}The chart could not be drawn</p>
            <p>The chart engine stopped after your last change, turning on “Values are fractions”. Your data is unchanged, and the saved chart is still the last version that drew.</p>
            <p style="margin-top: var(--space-2); font: 400 12px/16px var(--font-mono); color: var(--muted)">Scale domain is not finite for field “Rate”</p>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: var(--space-2)">
            <button class="os-btn" type="button" style="white-space: nowrap">Undo last change</button>
            <button class="os-btn os-btn-ghost" type="button" style="white-space: nowrap">Go back to the version saved at 14:02</button>
          </div>
        </div>'''
err_top = top('Visualize').replace('<a class="os-step" href="Publish.dc.html" aria-label="Publish, 2 checks" style="text-decoration: none; gap: 6px">Publish<span style="font: 500 11px/14px var(--font-sans)">2 checks</span></a>',
    '<a class="os-step" href="Publish.dc.html" aria-disabled="true" aria-label="Publish, unavailable until the chart draws" style="text-decoration: none; gap: 6px; color: var(--muted)">Publish<span style="font: 500 11px/14px var(--font-sans)">Chart error</span></a>')
write('RenderError', page('Visualize, chart could not be drawn', 'The Visualize step when the chart engine fails after a change: what happened, that the saved chart is safe, and two ways back.',
    shell(err_top, desk(err_paper), side(refine_sections(), tab='Refine', footer=foot('ChartType', 'Annotate', primary=False)))))

full_notice = '''    <div class="os-notice os-notice-danger" role="alert" style="display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin: var(--space-4) var(--space-4) 0">
      <div style="flex: 1 1 320px">
        <p class="os-notice-title">This browser is out of space</p>
        <p>Edits since 14:02 are only in this tab and will be lost if you close it. Download the project to keep them. To free space, back up and delete other charts in the library; saving resumes on its own once there is room.</p>
      </div>
      <button class="os-btn os-btn-primary" type="button">Download project</button>
      <button class="os-btn" type="button">Try saving again</button>
      <a class="os-btn os-btn-ghost" href="Library.dc.html">Open library</a>
    </div>
'''
write('StorageFull', page('Visualize, browser storage full', 'The Visualize step when the browser has no space left to save: what is at risk, the download that keeps it, and how saving resumes.',
    shell(top('Visualize', save='<span class="os-badge os-badge-error" role="alert">Not saved</span>'), desk(before_stage=full_notice, rows='auto auto minmax(0, 1fr)'),
          side(refine_sections(), tab='Refine', footer=foot('ChartType', 'Annotate', primary=False)))))

nodata = '''<div style="min-height: 300px; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: var(--space-3); padding: var(--space-8)">
          <h1 style="margin: 0; font: 500 22px/28px var(--font-display)">No data yet</h1>
          <p style="margin: 0; max-width: 44ch; color: var(--ink-2)">A chart needs a table. Paste one, drop a file or open a sample in the Data step, and it is drawn here.</p>
          <a class="os-btn os-btn-primary" href="NewChart.dc.html">Go to Data</a>
        </div>'''
nodata_side = '''        <div style="padding: var(--space-4) var(--space-3)">
          <p style="margin: 0; color: var(--muted)">Chart types and their settings appear here once the chart has data.</p>
        </div>'''
write('NoData', page('Visualize, no data yet', 'The Visualize step opened before any data was added: steps are never locked, so the screen says what is missing and where to add it.',
    shell(top('Visualize', save='', title='Untitled chart', checks=False), desk(nodata), side(nodata_side, tab='Chart type', footer=foot('NewChart')))))

# ---------------------------------------------------------------- Document menu (part)
item = lambda label, meta='', cls='': f'<button class="os-menu-item{cls}" type="button" role="menuitem"><span>{label}</span>{f"<span class=\"os-menu-meta\">{meta}</span>" if meta else ""}</button>'
docmenu = f'''<div style="box-sizing: border-box; width: 100%; min-height: 100vh; background: var(--canvas); color: var(--ink); font: 400 13px/18px var(--font-sans)">
{top('Visualize', menu_open=True)}
  <div class="os-popover" style="width: 260px; margin: 4px 0 0 132px">
    <div style="padding: var(--space-2) var(--space-3)">
      <label class="os-field os-field-stack" style="margin: 0">
        <span class="os-field-label">Name</span>
        <input class="os-input" type="text" value="Unemployment rate">
      </label>
    </div>
    <hr class="os-menu-rule">
    <div class="os-menu" role="menu" aria-label="Unemployment rate">
      {item('Duplicate')}
      {item('Download project', '.studio.json')}
      {item('Version history')}
      <hr class="os-menu-rule">
      {item('Back to all charts')}
      {item('Delete chart', cls=' os-menu-item-danger')}
    </div>
  </div>
</div>'''
write('DocMenu', page('Document menu', 'The chart title in the top bar opened as a menu: rename in place, duplicate, download the project, history and delete.', docmenu, w=760, h=360))

# ---------------------------------------------------------------- Phone
ph_head = 'min-height: 44px'
phone = f'''<div style="--control-h: var(--control-h-touch); display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; width: 100%; height: 100vh; min-height: 640px; background: var(--panel); color: var(--ink); font: 400 14px/20px var(--font-sans)">

  <header style="display: flex; align-items: center; gap: var(--space-2); min-height: 48px; padding: 0 var(--space-3); border-bottom: 1px solid var(--line); background: var(--canvas)">
    <a href="Library.dc.html" aria-label="All charts" style="display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-left: -12px; color: var(--ink)">
      <span style="display: inline-flex; width: 18px; height: 18px">{MARK}</span>
    </a>
    <button class="os-btn os-btn-ghost" type="button" aria-haspopup="menu" aria-label="Unemployment rate, document menu" style="flex: 1 1 auto; min-width: 0; justify-content: flex-start; color: var(--ink); font-weight: 600; padding: 0 6px">
      <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">Unemployment rate</span>
    </button>
    <span class="os-badge os-badge-published" role="status" style="flex: none">Saved</span>
    <button class="os-btn os-btn-ghost" type="button" style="flex: none">Undo</button>
  </header>

  <nav class="os-steps" aria-label="Steps" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0; border-bottom: 1px solid var(--line); background: var(--canvas)">
    <a class="os-step" href="Data.dc.html" style="justify-content: center; min-height: 44px; text-decoration: none">Data</a>
    <a class="os-step" href="Main.dc.html" aria-current="step" style="justify-content: center; min-height: 44px; text-decoration: none">Visualize</a>
    <a class="os-step" href="Publish.dc.html" style="justify-content: center; min-height: 44px; text-decoration: none; gap: 6px">Publish<span style="font: 500 11px/14px var(--font-sans)">2 checks</span></a>
  </nav>

  <div style="overflow-y: auto; min-height: 0; padding: var(--space-3)">
    <div class="os-paper" style="width: 100%; box-sizing: border-box">
      <dc-import name="Chart" hint-size="100%,300px"></dc-import>
    </div>
  </div>

  <section aria-label="Editor" style="display: grid; grid-template-rows: auto auto minmax(0, 1fr); height: 392px; border-top: 1px solid var(--line-strong); background: var(--canvas)">
    <button type="button" aria-expanded="true" aria-label="Editor panel. Drag or tap to make it taller or put it away" style="display: flex; align-items: center; justify-content: center; height: 24px; border: 0; background: none; cursor: grab">
      <span aria-hidden="true" style="width: 36px; height: 3px; background: var(--line-strong)"></span>
    </button>
    <div class="os-tabs mk-scroll-x" role="tablist" style="overflow-x: auto">
      <a class="os-tab" role="tab" aria-selected="false" href="ChartType.dc.html" style="flex: none; {ph_head}; display: inline-flex; align-items: center; text-decoration: none">Chart type</a>
      <a class="os-tab" role="tab" aria-selected="true" href="Main.dc.html" style="flex: none; {ph_head}; display: inline-flex; align-items: center; text-decoration: none">Refine</a>
      <a class="os-tab" role="tab" aria-selected="false" href="Annotate.dc.html" style="flex: none; {ph_head}; display: inline-flex; align-items: center; text-decoration: none">Annotate</a>
      <a class="os-tab" role="tab" aria-selected="false" href="Layout.dc.html" style="flex: none; {ph_head}; display: inline-flex; align-items: center; text-decoration: none">Layout</a>
    </div>
    <div style="overflow-y: auto; min-height: 0">
      <div class="os-inspector">
{sec('Vertical axis', """            <div class="os-field os-field-stack">
              <span class="os-field-label">Range</span>
              <div style="display: flex; align-items: center; gap: var(--space-2)">
                <label class="os-number" style="flex: 1 1 0"><input type="text" inputmode="decimal" value="0" aria-label="Range minimum"><span class="os-number-unit">%</span></label>
                <span style="color: var(--muted); font-size: 12px">to</span>
                <label class="os-number" style="flex: 1 1 0"><input type="text" inputmode="decimal" value="9" aria-label="Range maximum"><span class="os-number-unit">%</span></label>
              </div>
            </div>""", head_style='height: 44px')}
{sec('Colors', '', meta='2020 highlighted', open_=False, head_style='height: 44px')}
{sec('Labels', '', meta='On', open_=False, head_style='height: 44px')}
{sec('Bars', '', open_=False, head_style='height: 44px')}
      </div>
    </div>
  </section>

</div>'''
write('Phone', page('Visualize on a phone', 'The Visualize step on a phone: the chart fills the screen and the editor is a bottom sheet that can be raised, lowered or put away.', phone, w=390, h=844))
print('ok')
