"""Builds the boards for the new-chart page, the public-data search and the assistant's waiting and single-composer states.

Usage: python3 build_new_chart_boards.py <mocks dir> [<preview dir>]
With a preview dir it also writes standalone HTML (no canvas runtime) for rendering to PNG.
"""
import sys, os
P = sys.argv[1].rstrip('/') + '/'
PREVIEW = sys.argv[2].rstrip('/') + '/' if len(sys.argv) > 2 else None
HERE = os.path.dirname(os.path.abspath(__file__)) + '/'

META = 'color: var(--muted); font: 500 11px/14px var(--font-sans)'
MONO = 'font: 400 11px/14px var(--font-mono)'
SR = 'position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)'
FONTS = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Newsreader:wght@500&family=Schibsted+Grotesk:wght@400;500;600;700&display=swap'
# The mark's four colors. In chrome they color chart-like thumbnails, the coverage bars and the public-data card's top edge.
BRAND = ':root{--brand-bar:#3d6fe0;--brand-point:#e8a23a;--brand-arc:#d1458f;--brand-area:#0a9cb5}'
G = 'color-mix(in srgb, var(--line-control) 42%, var(--panel))'
G2 = 'color-mix(in srgb, var(--line-control) 55%, var(--panel))'
MARK = '<svg viewBox="0 0 16 16" role="img" aria-label="OpenStudio"><path fill="currentColor" d="M4 0h12v2H4zM14 2h2v10h-2z"></path><path fill="var(--brand-bar)" d="M0 4h5v5H0z"></path><circle fill="var(--brand-point)" cx="9.5" cy="6.5" r="2.5"></circle><path fill="var(--brand-arc)" d="M0 11a5 5 0 0 1 5 5H0z"></path><path fill="var(--brand-area)" d="M7 16l5-5v5z"></path></svg>'
CARET = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true" style="color: var(--muted)"><path d="M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z"></path></svg>'
CLOSE = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>'
SEARCH = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"></path></svg>'
CHECK = '<svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true" style="color: var(--ink-2)"><path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z"></path></svg>'

THUMBS = {
    'line': f'<svg viewBox="0 0 200 72" width="100%" height="72" preserveAspectRatio="none" aria-hidden="true"><polyline points="8,52 40,48 72,50 104,40 136,44 168,36 192,38" fill="none" stroke="{G2}" stroke-width="1.5"/><polyline points="8,58 40,56 72,52 104,54 136,50 168,52 192,48" fill="none" stroke="{G2}" stroke-width="1.5"/><polyline points="8,46 40,40 72,42 104,28 136,30 168,16 192,12" fill="none" stroke="var(--brand-bar)" stroke-width="2"/><rect x="189" y="9" width="6" height="6" fill="var(--brand-bar)"/></svg>',
    'bar': f'<svg viewBox="0 0 200 72" width="100%" height="72" preserveAspectRatio="none" aria-hidden="true"><rect x="8" y="10" width="172" height="10" fill="var(--brand-point)"/><rect x="8" y="26" width="128" height="10" fill="{G}"/><rect x="8" y="42" width="96" height="10" fill="{G}"/><rect x="8" y="58" width="60" height="10" fill="{G}"/></svg>',
    'area': f'<svg viewBox="0 0 200 72" width="100%" height="72" preserveAspectRatio="none" aria-hidden="true"><polygon points="8,64 8,34 56,30 104,24 152,26 192,14 192,64" fill="{G}"/><polygon points="8,64 8,50 56,48 104,40 152,36 192,26 192,64" fill="var(--brand-area)"/></svg>',
    'dots': '<svg viewBox="0 0 200 72" width="100%" height="72" aria-hidden="true">' + ''.join(f'<circle cx="{x}" cy="{y}" r="3.5" fill="{G}"/>' for x, y in [(30,40),(44,34),(52,44),(60,38),(68,30),(74,42),(82,36),(90,46),(96,32),(104,40),(112,36),(120,44)]) + '<circle cx="168" cy="22" r="4" fill="var(--brand-arc)"/><circle cx="184" cy="34" r="4" fill="var(--brand-arc)"/></svg>',
}

def page(name, title, desc, body, w=1440, h=900):
    doc = f'''<!doctype html>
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
{BRAND}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
  renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
'''
    open(P + name + '.dc.html', 'w').write(doc)
    if PREVIEW:
        open(PREVIEW + name + '.html', 'w').write(f'<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="{FONTS}"><link rel="stylesheet" href="file://{HERE}mocks/shell.css"><link rel="stylesheet" href="file://{HERE}os-bundle.css"><style>body{{margin:0}}{BRAND}</style></head><body>{body}</body></html>')

def topbar_new():
    return f'''  <header class="os-topbar">
    <a class="os-brand" href="Library.dc.html">{MARK}<span>OpenStudio</span></a>
    <span class="os-topbar-title">Untitled chart</span>
    <nav class="os-steps" aria-label="Steps">
      <a class="os-step" href="NewChartImport.dc.html" aria-current="step" style="text-decoration: none">Data</a>
      <span class="os-step" style="color: var(--muted)">Visualize</span>
      <span class="os-step" style="color: var(--muted)">Publish</span>
    </nav>
  </header>'''

def topbar_editor(title):
    return f'''  <header class="os-topbar">
    <a class="os-brand" href="Library.dc.html">{MARK}<span>OpenStudio</span></a>
    <button class="os-btn os-btn-ghost" type="button" aria-haspopup="menu" aria-expanded="false" style="color: var(--ink); font-weight: 600; padding: 0 6px"><span class="os-topbar-title">{title}</span>{CARET}</button>
    <span class="os-badge os-badge-published" role="status">Saved</span>
    <nav class="os-steps" aria-label="Steps">
      <a class="os-step" href="Data.dc.html" aria-current="step" style="text-decoration: none">Data</a>
      <a class="os-step" href="Main.dc.html" style="text-decoration: none">Visualize</a>
      <a class="os-step" href="Publish.dc.html" style="text-decoration: none">Publish</a>
    </nav>
    <button class="os-btn" type="button" aria-pressed="true" aria-controls="assistant">Assistant</button>
  </header>'''

# ---- New chart: one import box, the public-data card, sample tiles ----

PASTED = 'State,2023,2024&#10;District of Columbia,101027,106287&#10;Massachusetts,99858,104828&#10;New Jersey,99781,103556&#10;Maryland,98461,101652&#10;Hawaii,95322,98317&#10;California,95521,96334&#10;New Hampshire,96838,99782'

def tag(text):
    return f'<span style="padding: 1px 6px; border: 1px solid var(--line); color: var(--ink-2); {MONO}">{text}</span>'

def sample_tile(title, hint, kind):
    return f'''          <a href="Data.dc.html" style="display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; text-decoration: none; color: inherit">
            <span style="display: block; padding: var(--space-3); background: var(--panel)">{THUMBS[kind]}</span>
            <span style="display: flex; flex-direction: column; gap: 2px"><span style="color: var(--ink); font-weight: 600">{title}</span><span style="{META}">{hint}</span></span>
          </a>'''

def example(text):
    return f'<a href="FindData.dc.html" style="display: flex; align-items: center; min-height: var(--control-h); border-top: 1px solid var(--line); color: var(--ink-2); text-decoration: none">{text}</a>'

def import_box(state):
    over = state == 'over'
    frame = 'border: 2px solid var(--accent); background: var(--accent-wash)' if over else 'border: 1px dashed var(--line-control); background: var(--canvas)'
    # The 2px edge replaces the 1px one, so the padding gives a pixel back and nothing moves.
    pad = 'calc(var(--space-6) - 1px)' if over else 'var(--space-6)'
    value = PASTED if state == 'pasted' else ''
    create = '' if state == 'pasted' else ' disabled'
    heading = 'Drop the file to import it' if over else 'Paste a table or drop a file'
    sub = 'household-income-2024.xlsx' if over else 'Copy cells from a spreadsheet and paste them here, or anywhere on this page.'
    sub_style = f'margin: 0; color: var(--ink); {MONO.replace("11px/14px", "12px/18px")}' if over else 'margin: 0; color: var(--ink-2)'
    tags = ''.join(tag(t) for t in ['CSV', 'TSV', 'XLSX', 'JSON'])
    return f'''        <section aria-label="Your data" style="display: flex; flex-direction: column; {frame}">
          <div style="display: flex; flex-direction: column; gap: var(--space-1); padding: {pad} {pad} var(--space-4)">
            <h2 class="os-dropzone-title">{heading}</h2>
            <p style="{sub_style}">{sub}</p>
          </div>
          <label style="display: block; padding: 0 {pad}">
            <span style="{SR}">Your data</span>
            <textarea class="os-textarea os-input-mono" rows="10" placeholder="State,2023,2024&#10;Maryland,98461,101652&#10;Utah,91750,93421" style="min-height: 196px; padding: 10px 12px; line-height: 18px">{value}</textarea>
          </label>
          <div style="display: flex; align-items: center; gap: var(--space-3); padding: var(--space-4) {pad} {pad}">
            <button class="os-btn" type="button">Choose a file</button>
            <span style="display: inline-flex; gap: var(--space-1)">{tags}</span>
            <span style="{META}">Up to 5 MB and 20,000 rows</span>
            <button class="os-btn os-btn-primary" type="button"{create} style="margin-left: auto">Create chart</button>
          </div>
        </section>'''

def public_data_card():
    examples = ''.join(example(t) for t in ['Unemployment rate since 2000', 'Median household income by state', 'US electricity generation by source'])
    strip = ''.join(f'<i style="background: var(--brand-{c})"></i>' for c in ['bar', 'point', 'arc', 'area'])
    return f'''        <aside aria-label="Public data" style="display: flex; flex-direction: column; border: 1px solid var(--line); background: var(--canvas)">
          <span aria-hidden="true" style="display: grid; grid-template-columns: repeat(4, 1fr); height: 3px; margin: -1px -1px 0">{strip}</span>
          <div style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4)">
            <div style="display: flex; flex-direction: column; gap: var(--space-1)">
              <h2 style="margin: 0; display: flex; align-items: baseline; justify-content: space-between; font: 600 13px/18px var(--font-sans)">No data yet? <span style="{META}">via OpenData</span></h2>
              <p style="margin: 0; color: var(--ink-2)">Search tables from the Census Bureau, BLS, the Fed and other agencies.</p>
            </div>
            <div style="display: flex; gap: var(--space-2)">
              <span class="os-input-wrap" style="flex: 1; min-width: 0; width: auto">{SEARCH}<input class="os-input" type="text" aria-label="Search public data" placeholder="Rent by state since 2015"></span>
              <button class="os-btn" type="button">Search</button>
            </div>
            <div style="display: flex; flex-direction: column; border-bottom: 1px solid var(--line)">{examples}</div>
            <p style="margin: 0; {META}">Your search is sent to OpenData.</p>
          </div>
        </aside>'''

def new_chart(state):
    tiles = '\n'.join(sample_tile(*t) for t in [('Change over time', 'Find the signal in several series', 'line'), ('A clear comparison', 'Make magnitude easy to read', 'bar'), ('Parts of the whole', 'Show how the mix is changing', 'area'), ('Spread &amp; outliers', 'Look beyond the average', 'dots')])
    return f'''<div class="os-shell is-wide" style="min-height: 100vh; height: auto">

{topbar_new()}

  <main>
    <div style="box-sizing: border-box; width: 100%; max-width: 1080px; margin: 0 auto; padding: 40px var(--space-8) var(--space-8); display: flex; flex-direction: column; gap: var(--space-8)">
      <div style="display: flex; flex-direction: column; gap: var(--space-1)">
        <h1 style="margin: 0; color: var(--ink); font: 500 28px/34px var(--font-display); letter-spacing: -0.01em">New chart</h1>
        <p style="margin: 0; color: var(--ink-2); font-size: 14px; line-height: 20px">Bring a table, search public data, or open a sample.</p>
      </div>
      <div style="display: grid; grid-template-columns: minmax(0, 1fr) 328px; gap: var(--space-8); align-items: start">
{import_box(state)}
{public_data_card()}
      </div>
      <section style="display: flex; flex-direction: column; gap: var(--space-4)">
        <h2 style="margin: 0; padding: 0 0 var(--space-2); border-bottom: 1px solid var(--line-strong); font: 600 13px/18px var(--font-sans)">Try a sample</h2>
        <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-6)">
{tiles}
        </div>
      </section>
    </div>
  </main>

</div>'''

page('NewChartImport', 'New chart, data pasted', 'New chart with rows pasted into the one import box: Create chart is the primary action; the public-data card sits beside it and sample tiles below.', new_chart('pasted'))
page('NewChartEmpty', 'New chart, nothing yet', 'New chart before any data: the import box shows its placeholder and Create chart is disabled.', new_chart('empty'))
page('NewChartDrop', 'New chart, file over the box', 'New chart while a file is dragged over the import box: accent edge and wash, and the file is named.', new_chart('over'))

# ---- Public data: search results beside the selected dataset's detail ----

AXIS_FROM, AXIS_TO, AXIS_W = 1980, 2026, 132

def coverage(period):
    if not period:
        return f'<span style="{META}">No period</span>'
    a, b = period
    x = max(0, (a - AXIS_FROM) / (AXIS_TO - AXIS_FROM)) * AXIS_W
    w = (min(b, AXIS_TO) - max(a, AXIS_FROM)) / (AXIS_TO - AXIS_FROM) * AXIS_W
    return f'<span style="display: inline-flex; align-items: center; gap: var(--space-2)"><span style="color: var(--ink-2); {MONO}">{a}–{b}</span><svg width="{AXIS_W}" height="8" viewBox="0 0 {AXIS_W} 8" role="img" aria-label="Covers {a} to {b}"><rect x="0" y="3" width="{AXIS_W}" height="2" fill="var(--line)"/><rect x="{x:.1f}" y="1" width="{w:.1f}" height="6" fill="var(--brand-bar)"/></svg></span>'

def result(name, agency, rows, period, grain, geo, text, cols, more=0, selected=False, large=False):
    sel = 'background: var(--panel)' if selected else ''
    caret = f'<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style="flex: none; visibility: {"visible" if selected else "hidden"}"><path d="M4 2l4 4-4 4" fill="none" stroke="var(--ink)" stroke-width="1.5"/></svg>'
    facts = ' · '.join(x for x in [agency, f'{rows} rows' + (', too large to chart directly' if large else ''), grain, geo] if x)
    tags = ''.join(tag(c) for c in cols) + (f'<span style="{META}">+{more} more</span>' if more else '')
    return f'''          <li role="option" aria-selected="{'true' if selected else 'false'}" style="display: flex; flex-direction: column; gap: 6px; padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--line); {sel}">
            <div style="display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-4)"><span style="color: var(--ink); font-weight: 600">{name}</span><span style="display: inline-flex; align-items: center; gap: var(--space-3)">{coverage(period)}{caret}</span></div>
            <span style="{META}">{facts}</span>
            <p style="margin: 0; color: var(--ink-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden">{text}</p>
            <span style="display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1)">{tags}</span>
          </li>'''

RESULTS = [
    ('State Median Household Income (ACS)', 'United States Census Bureau', '728', (2010, 2024), 'Yearly', 'States', 'Median household income for every state and DC, one row per state and year. Values are in the dollars of each year.', ['state', 'year', 'median_household_income', 'margin_of_error'], 0, True),
    ('Real Median Household Income by State', 'Federal Reserve Economic Data', '2,091', (1984, 2024), 'Yearly', 'States', 'The same measure adjusted for inflation, so years can be compared directly. Built from the Current Population Survey.', ['state', 'date', 'value'], 0),
    ('Nominal Median Household Income', 'Federal Reserve Economic Data', '42', (1984, 2025), 'Yearly', 'National', 'One national figure per year, in the dollars of that year. In 1984 it was about $25,000; by 2023 it had passed $74,000.', ['date', 'value'], 0),
    ('American Community Survey 5-Year Estimates', 'United States Census Bureau', '52', None, None, 'States', 'Five-year rolling estimates of who lives where and what they earn, released every year for each state.', ['state', 'population', 'median_income', 'poverty_rate'], 6),
    ('Household Income by County (SAIPE)', 'United States Census Bureau', '203,795', (1989, 2023), 'Yearly', 'Counties', 'Model-based income and poverty estimates for every county. The assistant can narrow it to one state or one year.', ['county', 'state', 'year', 'median_income'], 3, False, True),
    ('Personal Income per Capita by State', 'Bureau of Economic Analysis', '4,896', (1929, 2025), 'Yearly', 'States', 'Total personal income divided by population. A different measure from household income: it counts every source of income.', ['state', 'year', 'per_capita_income'], 0),
]

def fact(label, value):
    return f'<div style="display: contents"><dt style="color: var(--muted); font-size: 12px; line-height: 16px">{label}</dt><dd style="margin: 0; color: var(--ink)">{value}</dd></div>'

def column_row(name, kind, samples):
    return f'<tr><th scope="row" style="padding: 5px var(--space-3) 5px 0; border-bottom: 1px solid var(--line); text-align: left; color: var(--ink); font: 400 12px/16px var(--font-mono)">{name}</th><td style="padding: 5px var(--space-3) 5px 0; border-bottom: 1px solid var(--line); color: var(--ink-2); font-size: 12px; line-height: 16px">{kind}</td><td style="padding: 5px 0; border-bottom: 1px solid var(--line); color: var(--muted); {MONO}">{samples}</td></tr>'

def find_data():
    rows = '\n'.join(result(*r) for r in RESULTS)
    chips = ''.join(f'<button class="os-btn os-btn-ghost" type="button">{t}</button>' for t in ['Unemployment rate since 2000', 'Median household income by state', 'US electricity generation by source'])
    facts = ''.join(fact(*f) for f in [('Rows', '<span style="font: 400 12px/18px var(--font-mono)">728</span>'), ('Period', coverage((2010, 2024))), ('Every', 'Year'), ('Geography', 'States and DC'), ('Updated', 'Mar 24, 2026')])
    cols = ''.join(column_row(*c) for c in [('state', 'Text', 'Alabama, Alaska, Arizona'), ('year', 'Date', '2010, 2011, 2012'), ('median_household_income', 'Number', '42081, 64635, 50448'), ('margin_of_error', 'Number', '312, 1104, 287')])
    th = 'padding: 0 var(--space-3) 5px 0; border-bottom: 1px solid var(--line-strong); text-align: left; color: var(--ink-2); font: 600 12px/16px var(--font-sans)'
    return f'''<div class="os-shell is-wide" style="min-height: 100vh; height: auto">

{topbar_new()}

  <main>
    <div style="box-sizing: border-box; width: 100%; max-width: 1240px; margin: 0 auto; padding: var(--space-8) var(--space-8); display: flex; flex-direction: column; gap: var(--space-6)">
      <div style="display: flex; flex-direction: column; gap: var(--space-3)">
        <nav aria-label="Breadcrumb" style="display: flex; gap: var(--space-2); color: var(--muted); font-size: 12px; line-height: 16px"><a class="os-link" href="NewChartImport.dc.html" style="color: var(--ink-2)">New chart</a><span aria-hidden="true">/</span><span>Public data</span></nav>
        <h1 style="margin: 0; color: var(--ink); font: 500 28px/34px var(--font-display); letter-spacing: -0.01em">Public data</h1>
        <form style="display: flex; gap: var(--space-2); max-width: 720px">
          <span class="os-input-wrap" style="flex: 1; min-width: 0; width: auto">{SEARCH}<input class="os-input" type="text" aria-label="Search public data" value="Median household income by state"></span>
          <button class="os-btn" type="button">Search</button>
        </form>
        <div style="display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); margin-left: -10px">{chips}</div>
      </div>

      <div style="display: grid; grid-template-columns: minmax(0, 1fr) 456px; gap: 0; align-items: stretch; border-top: 1px solid var(--line-strong)">
        <section aria-label="Results" style="display: flex; flex-direction: column; min-width: 0">
          <p role="status" style="margin: 0; padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--line); {META}">6 datasets found. The bar shows the years each one covers, from {AXIS_FROM} to today.</p>
          <ul role="listbox" aria-label="Search results" style="margin: 0; padding: 0; list-style: none">
{rows}
          </ul>
        </section>

        <aside aria-label="Selected dataset" style="display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-6); border-left: 1px solid var(--line-strong)">
          <div style="display: flex; flex-direction: column; gap: var(--space-1)">
            <h2 style="margin: 0; color: var(--ink); font: 500 20px/26px var(--font-display); letter-spacing: -0.01em">State Median Household Income (ACS)</h2>
            <span style="display: flex; align-items: baseline; justify-content: space-between; color: var(--ink-2)">United States Census Bureau <a class="os-link" href="#" style="font-size: 12px; line-height: 16px">View on OpenData</a></span>
          </div>
          <dl style="display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 6px var(--space-3); margin: 0; padding: var(--space-3) 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); align-items: center">{facts}</dl>
          <p style="margin: 0; color: var(--ink-2)">What a typical household brings in per year in each state. This is the middle point, where half earn more and half earn less, for every state going back 15 years.</p>
          <div style="display: flex; flex-direction: column; gap: var(--space-1)">
            <h3 style="margin: 0; font: 600 12px/16px var(--font-sans)">Limitations</h3>
            <ul style="margin: 0; padding-left: 16px; color: var(--ink-2)"><li>Values are in the dollars of each year and are not adjusted for inflation.</li><li>The 2020 release is experimental because of low survey response.</li></ul>
          </div>
          <div style="display: flex; flex-direction: column; gap: var(--space-2)">
            <h3 style="margin: 0; font: 600 12px/16px var(--font-sans)">Columns</h3>
            <table style="width: 100%; border-collapse: collapse"><thead><tr><th scope="col" style="{th}">Name</th><th scope="col" style="{th}">Type</th><th scope="col" style="{th}; padding-right: 0">Sample values</th></tr></thead><tbody>{cols}</tbody></table>
          </div>
          <div style="display: flex; flex-direction: column; gap: var(--space-2); padding-top: var(--space-2)">
            <div><button class="os-btn os-btn-primary" type="button">Use this dataset</button></div>
            <p style="margin: 0; {META}">Opens a new chart with the assistant. Nothing is sent to a model until you send it.</p>
          </div>
        </aside>
      </div>
    </div>
  </main>

</div>'''

page('FindData', 'Public data, results and a selected dataset', 'The public-data search on its own route: result rows with the years each covers, and the selected dataset with its facts, limitations and columns beside them.', find_data(), h=1060)

# ---- The editor's Data step with the assistant panel ----

def icon(d, extra=''):
    return f'<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" {extra}>{d}</svg>'

I_SEND = icon('<path d="M8 13V3.5M4 7l4-4 4 4"/>')
I_SUGGEST = icon('<path d="M3 13V8.5M8 13V3M13 13V6"/>')
I_SENT = icon('<rect x="2" y="3" width="12" height="10"/><path d="M2 6.5h12M2 10h12M6 3v10"/>')
I_SETTINGS = icon('<path d="M2 5h7M13 5h1M2 11h1M7 11h7"/><circle cx="11" cy="5" r="1.75"/><circle cx="5" cy="11" r="1.75"/>')
IBTN = 'display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--radius-xs, 2px); background: transparent; color: var(--ink-2); cursor: pointer'

def composer(value, model=None, context=None, suggest=False, focused=False, popover=False, tip=None, placeholder='Ask for a change, or ask about the data'):
    """One box: the request, then a single row with the model, what is sent, and the actions."""
    edge = 'border: 1px solid var(--accent); box-shadow: 0 0 0 1px var(--accent)' if focused else 'border: 1px solid var(--line-control)'
    can = bool(model)
    send = f'background: var(--accent); color: var(--canvas)' if can else 'background: var(--panel); color: var(--muted)'
    pick = 'color: var(--ink-2)' if model else 'color: var(--accent); font-weight: 600'
    pop = f"""<div role="dialog" aria-label="What is sent" style="position: absolute; left: var(--space-3); right: var(--space-3); bottom: calc(100% - 4px); display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border: 1px solid var(--line-strong); background: var(--canvas); box-shadow: 0 4px 16px rgb(0 0 0 / 0.12)">
          <label class="os-choice"><span class="os-switch" role="switch" aria-checked="false"></span><span>Send rows for this chart</span></label>
          <p style="margin: 0; {META}">Off: the column names and types are sent, no rows.</p>
          <div><button class="os-btn-text" type="button">See exactly what is sent</button></div>
        </div>""" if popover else ''
    tipbox = f'<span role="tooltip" style="position: absolute; right: var(--space-3); bottom: 52px; padding: 4px 8px; background: var(--ink); color: var(--canvas); font: 500 11px/14px var(--font-sans)">{tip}</span>' if tip else ''
    return f"""      <div style="position: relative; padding: var(--space-3); border-top: 1px solid var(--line-strong)">
        {pop}{tipbox}
        <div style="display: flex; flex-direction: column; background: var(--canvas); {edge}">
          {f'<p style="margin: 0; padding: var(--space-2) var(--space-2) 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {META}">{context}</p>' if context else ''}
          <label style="display: block"><span style="{SR}">Request</span><textarea rows="2" placeholder="{placeholder}" style="display: block; box-sizing: border-box; width: 100%; padding: var(--space-2); border: 0; outline: 0; resize: none; background: transparent; color: var(--ink); font: inherit">{value}</textarea></label>
          <div style="display: flex; align-items: center; gap: 2px; padding: 0 4px 4px 4px">
            <button type="button" aria-haspopup="listbox" aria-label="Model" style="display: inline-flex; align-items: center; gap: 4px; min-width: 0; height: 28px; padding: 0 6px; border: 0; background: transparent; font: 500 12px/16px var(--font-sans); cursor: pointer; {pick}"><span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{model or 'Choose a model'}</span>{icon('<path d="M4 6l4 4 4-4"/>', 'style="flex: none"')}</button>
            <span style="flex: 1"></span>
            <button type="button" aria-label="What is sent: no rows" aria-expanded="{'true' if popover else 'false'}" style="{IBTN}{'; background: var(--panel); color: var(--ink)' if popover else ''}">{I_SENT}</button>
            {f'<button type="button" aria-label="Suggest charts" style="{IBTN}">{I_SUGGEST}</button>' if suggest else ''}
            <button type="button" aria-label="Send" {'' if can else 'aria-disabled="true"'} style="{IBTN}; {send}">{I_SEND}</button>
          </div>
        </div>
      </div>"""

def panel(body):
    return f'''  <aside id="assistant" aria-label="Assistant" style="display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line-strong); background: var(--canvas)">
      <header style="display: flex; align-items: center; justify-content: space-between; height: 40px; padding: 0 var(--space-1) 0 var(--space-3); border-bottom: 1px solid var(--line)"><h2 style="margin: 0; font: 600 13px/18px var(--font-sans)">Assistant</h2><span style="display: inline-flex; align-items: center"><button type="button" aria-label="Provider, key and cost" style="{IBTN}">{I_SETTINGS}</button><button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Close the assistant">{CLOSE}</button></span></header>
{body}
  </aside>'''

def recipe():
    return '''  <aside class="os-side" aria-label="Recipe" style="display: block">
    <div class="os-inspector"><section class="os-section"><button class="os-section-head" type="button" aria-expanded="true"><svg class="os-icon" viewBox="0 0 256 256" aria-hidden="true"><path d="M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z"></path></svg><span>Recipe</span><span class="os-section-meta">No steps</span></button><div class="os-section-body"><p class="os-field-help">Nothing has been changed. Stacking, filtering or sorting adds a step here that you can remove. The source rows are never changed.</p></div></section></div>
  </aside>'''

def editor(title, side, desk):
    return f'''<div class="os-shell" style="height: 100vh; min-height: 640px; grid-template-columns: 336px minmax(0, 1fr) var(--inspector-w)">

{topbar_editor(title)}

{side}

  <main style="display: flex; flex-direction: column; min-width: 0; min-height: 0">
{desk}
  </main>

{recipe()}

</div>'''

def step(n, name, line, action):
    return f'<li style="display: flex; gap: var(--space-2)"><span style="width: 12px; color: var(--muted); font-weight: 600">{n}</span><div style="display: flex; flex: 1; flex-direction: column; gap: 2px"><span style="display: flex; align-items: center; gap: 6px; font-weight: 600">{name}{CHECK}</span><span style="{META}">{line}</span></div><button class="os-btn-text" type="button" style="align-self: flex-start">{action}</button></li>'

def assistant_ready():
    steps = step(1, 'OpenData', 'Connected to OpenData', 'Disconnect') + step(2, 'Model', 'Connected to OpenRouter', 'Change')
    body = f'''      <ol aria-label="Find data steps" style="display: flex; flex-direction: column; gap: var(--space-3); margin: 0; padding: var(--space-3); list-style: none; border-bottom: 1px solid var(--line)">{steps}</ol>
      <p style="margin: 0; padding: var(--space-3); {META}">Your question and the dataset names go to OpenData. Your question, the dataset's columns and up to 50 preview rows go to your model provider.</p>
      <div style="flex: 1"></div>
{composer('Median household income by state', context='Dataset: State Median Household Income (ACS)', focused=True, placeholder='Describe the data you want')}'''
    desk = '''    <div style="display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-8)">
      <h2 style="margin: 0; font: 500 20px/26px var(--font-display); letter-spacing: -0.01em">This chart is waiting for its data</h2>
      <p style="margin: 0; max-width: 44ch; color: var(--ink-2); font-size: 14px; line-height: 20px">Its rows appear here when you use the assistant's data plan. To use your own data instead, paste a table or choose Import data.</p>
      <div style="padding-top: var(--space-2)"><button class="os-btn" type="button">Import data</button></div>
    </div>'''
    return editor('State Median Household Income (ACS)', panel(body), desk)

page('AssistantReady', 'Assistant, set up and waiting for the author', 'A chart opened from a public dataset after OpenData and a model are connected: the request sits in the one composer, no model is chosen and nothing has been sent.', assistant_ready())

GRID = [('District of Columbia', '101,027', '106,287'), ('Massachusetts', '99,858', '104,828'), ('New Jersey', '99,781', '103,556'), ('Maryland', '98,461', '101,652'), ('Hawaii', '95,322', '98,317'), ('California', '95,521', '96,334'), ('New Hampshire', '96,838', '99,782'), ('Washington', '94,605', '97,970'), ('Colorado', '92,911', '95,470'), ('Utah', '91,750', '93,421'), ('Connecticut', '91,665', '93,760'), ('Alaska', '86,631', '89,740')]

def candidate(title, hint, kind):
    return f'<button type="button" style="display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: var(--space-3); align-items: center; padding: var(--space-2); border: 1px solid var(--line); border-radius: 0; background: var(--canvas); text-align: left; font: inherit; color: var(--ink); cursor: pointer"><span style="display: block; padding: 6px; background: var(--panel)">{THUMBS[kind].replace(chr(34)+"72"+chr(34), chr(34)+"48"+chr(34))}</span><span style="display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 600">{title}</span><span style="{META}">{hint}</span></span></button>'

def assistant_composer():
    cands = candidate('DC and Massachusetts lead on household income', 'Bars, sorted, top two highlighted', 'bar') + candidate('Most states sit between $70,000 and $95,000', 'Dot plot, one dot per state', 'dots') + candidate('Incomes rose in every state from 2023 to 2024', 'Slope lines, 2023 to 2024', 'line')
    body = f'''      <div role="log" aria-label="Conversation" style="display: flex; flex: 1; flex-direction: column; gap: var(--space-3); min-height: 0; padding: var(--space-3); overflow: auto">
        <div role="group" aria-label="Suggested charts" style="display: flex; flex-direction: column; gap: var(--space-2)">
          <div style="display: flex; align-items: baseline; justify-content: space-between"><h3 style="margin: 0; font: 600 12px/16px var(--font-sans)">Suggested charts</h3><button class="os-btn-text" type="button">Clear suggestions</button></div>
          {cands}
          <p style="margin: 0; {META}">Pick a chart to open it in the editor.</p>
        </div>
      </div>
{composer('Which states gained the most since 2023?', model='DeepSeek V4.1 Flash', suggest=True, popover=True)}'''
    head = ''.join(f'<th scope="col" style="text-align: {a}">{t}</th>' for t, a in [('State', 'left'), ('2023', 'right'), ('2024', 'right')])
    rows = ''.join(f'<tr><th class="os-grid-row" scope="row">{i + 1}</th><td>{s}</td><td class="is-number">{a}</td><td class="is-number">{b}</td></tr>' for i, (s, a, b) in enumerate(GRID))
    desk = f'''    <div class="os-deskbar"><span style="color: var(--muted); font-size: 12px; line-height: 16px">51 rows, 3 columns</span><div class="os-deskbar-end"><button class="os-btn" type="button">Import data</button></div></div>
    <div style="overflow: auto; padding: var(--space-4)"><table class="os-grid" role="grid" aria-label="Data editor" style="width: 100%"><thead><tr><th class="os-grid-row" scope="col"></th>{head}</tr></thead><tbody>{rows}</tbody></table></div>'''
    return editor('State Median Household Income (ACS)', panel(body), desk)

page('AssistantComposer', 'Assistant, one composer with suggested charts', 'The Data step with data: one request field at the foot of the panel with Send and Suggest charts, the suggested charts above it, with the model and what is sent in the same row.', assistant_composer())
