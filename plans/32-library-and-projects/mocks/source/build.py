"""Builds the library and projects boards (plan 32) as static .dc.html artboards."""
import json, os, datetime

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'boards')

I = {
    'search': 'M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z',
    'overflow': 'M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128Zm56-12a12,12,0,1,0,12,12A12,12,0,0,0,196,116ZM60,116a12,12,0,1,0,12,12A12,12,0,0,0,60,116Z',
    'caret': 'M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z',
    'x': 'M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z',
    'plus': 'M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z',
    'check': 'M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z',
}

def icon(name, size=16, label=None):
    aria = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    return f'<svg class="os-icon" viewBox="0 0 256 256" {aria} style="width: {size}px; height: {size}px; fill: currentColor"><path d="{I[name]}"></path></svg>'

MARK = ('<svg viewBox="0 0 16 16" role="img" aria-label="OpenStudio"><path fill="currentColor" d="M4 0h12v2H4zM14 2h2v10h-2z"></path>'
        '<path fill="var(--brand-bar)" d="M0 4h5v5H0z"></path><circle fill="var(--brand-point)" cx="9.5" cy="6.5" r="2.5"></circle>'
        '<path fill="var(--brand-arc)" d="M0 11a5 5 0 0 1 5 5H0z"></path><path fill="var(--brand-area)" d="M7 16l5-5v5z"></path></svg>')

# Chart thumbnails stand in for the real renders ChartThumb shows. They are chart ink, so they may carry chart colors.
GRAY, HI, BLUE, TEAL = '#8a8f98', '#d9622b', '#3867d6', '#2a9d8f'

def thumb(kind, w=72, h=44, cls='lib-thumb'):
    vb = '0 0 72 44'
    g = '<path d="M6 38H66" stroke="#e4e4e4" stroke-width="1"></path>'
    if kind == 'line':
        body = g + f'<path d="M6 30 L18 26 L30 28 L42 18 L54 20 L66 10" fill="none" stroke="{HI}" stroke-width="2"></path><path d="M6 32 L18 31 L30 30 L42 28 L54 29 L66 26" fill="none" stroke="{GRAY}" stroke-width="1.5"></path>'
    elif kind == 'line2':
        body = g + f'<path d="M6 14 L18 18 L30 16 L42 24 L54 28 L66 32" fill="none" stroke="{BLUE}" stroke-width="2"></path><path d="M6 24 L18 22 L30 25 L42 23 L54 24 L66 22" fill="none" stroke="{GRAY}" stroke-width="1.5"></path>'
    elif kind == 'bar':
        body = ''.join(f'<rect x="8" y="{6+i*7}" width="{v}" height="4" fill="{HI if i==0 else GRAY}"></rect>' for i, v in enumerate([54, 44, 36, 28, 20]))
    elif kind == 'column':
        body = g + ''.join(f'<rect x="{8+i*10}" y="{38-v}" width="6" height="{v}" fill="{BLUE if i==4 else GRAY}"></rect>' for i, v in enumerate([14, 20, 17, 24, 30, 22]))
    elif kind == 'map':
        cells = [(c, r) for r in range(4) for c in range(7) if (c + r) % 5 != 4]
        shades = ['#dbe6fa', '#a9c1f0', '#7198e3', '#3867d6', '#1c3f94']
        body = ''.join(f'<rect x="{9+c*8}" y="{6+r*8}" width="7" height="7" fill="{shades[(c*3+r*2)%5]}"></rect>' for c, r in cells)
    elif kind == 'table':
        body = '<path d="M8 9H64" stroke="#1a1a1a" stroke-width="1"></path>' + ''.join(f'<path d="M8 {16+i*7}H64" stroke="#e4e4e4" stroke-width="1"></path><rect x="8" y="{12+i*7}" width="22" height="2" fill="#4a4a4a"></rect><rect x="46" y="{12+i*7}" width="{6+(i*5)%12}" height="2" fill="{BLUE}"></rect>' for i in range(4))
    elif kind == 'area':
        body = g + f'<path d="M6 38 L6 28 L18 24 L30 26 L42 16 L54 18 L66 12 L66 38Z" fill="{TEAL}" opacity="0.85"></path><path d="M6 38 L6 33 L18 31 L30 32 L42 27 L54 29 L66 25 L66 38Z" fill="#a8d5cf"></path>'
    elif kind == 'dots':
        body = g + ''.join(f'<path d="M{10+i*0} {8+i*7}H62" stroke="#e4e4e4"></path><circle cx="{20+(i*9)%20}" cy="{8+i*7}" r="2.5" fill="{GRAY}"></circle><circle cx="{38+(i*7)%22}" cy="{8+i*7}" r="2.5" fill="{HI}"></circle>' for i in range(4))
    elif kind == 'donut':
        body = f'<circle cx="36" cy="22" r="14" fill="none" stroke="{GRAY}" stroke-width="7"></circle><path d="M36 8 A14 14 0 0 1 49.3 26.3" fill="none" stroke="{HI}" stroke-width="7"></path><path d="M49.3 26.3 A14 14 0 0 1 30 34.7" fill="none" stroke="{BLUE}" stroke-width="7"></path>'
    elif kind == 'pending':
        body = '<path d="M8 9H64" stroke="#c9c9c4" stroke-width="1"></path>' + ''.join(f'<path d="M8 {16+i*7}H64" stroke="#e4e4e4" stroke-width="1"></path>' for i in range(4))
    else:
        body = ''
    return f'<svg class="{cls}" viewBox="{vb}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">{body}</svg>'

def topbar(new_chart=True, primary=True, title=None, crumb=None):
    find = (f'<a class="lib-topbar-search" href="QuickSwitcher.dc.html">{icon("search")}<span>Find a chart or project</span><span class="lib-kbd">⌘K</span></a>')
    btn = ''
    if new_chart:
        btn = f'<a class="os-btn{" os-btn-primary" if primary else ""}" href="#">New chart</a>'
    return f'''<header class="os-topbar">
    <a class="os-brand" href="Main.dc.html">{MARK}<span>OpenStudio</span></a>
    <div class="os-topbar-actions" style="margin-left: auto; display: flex; align-items: center; gap: var(--space-3)">{find}{btn}</div>
  </header>'''

PROJECTS = sorted([
    ('Texas schools', 8), ('Election 2026', 34), ('Housing costs', 12), ('City budget', 15),
    ('Heat and drought', 9), ('Weekly jobs report', 52), ('Transit ridership', 6),
])

def rail(current='all', projects=PROJECTS, archived=14, counts=None, drop=None, accounts=False, first_run=False, examples=4, trash=7, filter_box=False):
    counts = counts or {'all': '612', 'mine': '148'}
    def place(key, name, count, href, extra=''):
        cur = ' aria-current="page"' if key == current else ''
        cnt = f'<span class="lib-count">{count}</span>' if count != '' else ''
        return f'<a class="lib-place{extra}" href="{href}"{cur}><span class="lib-place-name">{name}</span>{cnt}</a>'
    top = place('all', 'All charts', counts['all'], 'Main.dc.html')
    if accounts:
        top += place('mine', 'Created by me', counts['mine'], 'AccountsMode.dc.html')
    if first_run:
        proj = ('<p style="margin: 0; padding: 4px var(--space-4) 0; color: var(--muted); font: 500 11px/14px var(--font-sans); white-space: normal">'
                'A project holds the charts for one story.</p>')
    else:
        proj = ''.join(place(n, n, c, 'Project.dc.html' if n == 'Texas schools' else '#', ' is-drop' if n == drop else '') for n, c in sorted(projects))
        proj += f'<a class="lib-place is-archived" href="#"><span class="lib-place-name">Archived projects</span><span class="lib-count">{archived}</span></a>'
    new_proj = '<button class="os-btn-text" type="button" style="font: 500 12px/16px var(--font-sans); color: var(--ink-2)">New project</button>'
    fbox = (f'<div style="padding: 0 var(--space-4) var(--space-2)"><label class="os-input-wrap">{icon("search")}<input class="os-input" type="search" placeholder="Filter projects" aria-label="Filter projects"></label></div>') if filter_box else ''
    ex = place('examples', 'Examples', examples, '#')
    tr = place('trash', 'Trash', trash, 'Trash.dc.html')
    if accounts:
        foot = ('<p><strong>Newsroom server</strong><br>charts.example-news.org</p>')
    else:
        foot = ('<p><strong>Stored in this browser.</strong> Last backed up 12 days ago.</p>'
                '<div style="display: flex; gap: var(--space-2)"><button class="os-btn" type="button">Back up all</button><button class="os-btn os-btn-ghost" type="button">Import</button></div>')
    return f'''<nav class="lib-rail" aria-label="Library">
      <div class="lib-rail-group" style="padding-top: var(--space-4)">{top}</div>
      <div class="lib-rail-head" style="margin-top: var(--space-4)"><span>Projects</span>{new_proj}</div>
      {fbox}
      <div class="lib-rail-projects">{proj}</div>
      <div class="lib-rail-group" style="padding: var(--space-2) 0; border-top: 1px solid var(--line)">{ex}{tr}</div>
      <div class="lib-rail-foot">{foot}</div>
    </nav>'''

def filt(label, on=False):
    return f'<button class="lib-filter{" is-on" if on else ""}" type="button" aria-haspopup="menu">{label}{icon("caret", 12)}</button>'

def token(label):
    return f'<span class="lib-token">{label}<button type="button" aria-label="Remove {label}">{icon("x", 12)}</button></span>'

def toolbar(query='', tokens=(), meta='', view='List', placeholder='Search titles, notes, sources and columns', filters=('Project', 'Type', 'Status', 'Edited'), on=(), sort='Last edited'):
    q = f' value="{query}"' if query else ''
    t = ''.join(token(x) for x in tokens)
    clear = '<button class="os-btn-text" type="button" style="color: var(--ink-2)">Clear filters</button>' if tokens else ''
    seg = ''.join(f'<button class="os-segment" type="button" aria-pressed="{"true" if v == view else "false"}">{v}</button>' for v in ('List', 'Grid'))
    fl = ''.join(filt(f, f in on) for f in filters)
    return f'''<div class="lib-toolbar" role="toolbar" aria-label="Find charts">
        <label class="os-input-wrap lib-search">{icon("search")}<input class="os-input" type="search" placeholder="{placeholder}" aria-label="Search charts"{q}></label>
        {fl}
        <span class="lib-spacer"></span>
        <span class="lib-meta">{meta}</span>
        {filt("Sort: " + sort)}
        <div class="os-segmented" role="group" aria-label="View">{seg}</div>
      </div>{('<div class="lib-tokens" aria-label="Active filters">' + t + clear + '</div>') if tokens else ''}'''

def badge(status):
    cls = {'Published': ' os-badge-published', 'Unpublished changes': ' os-badge-changes'}.get(status, '')
    return f'<span class="os-badge{cls}">{status}</span>'

def row(c, selected=False, show_check=False, show_project=True, people=False):
    title, typ, kind, project, status, edited = c[:6]
    sub = c[6] if len(c) > 6 else ''
    chk_cls = '' if (show_check or selected) else ' lib-check-hidden'
    chk = f'<input class="os-checkbox{chk_cls}" type="checkbox" aria-label="Select {title}"{" checked" if selected else ""}>'
    subline = f'<span>{typ}</span>' + (f'<span>{sub}</span>' if sub else '')
    proj = f'<span class="lib-cell"><a href="#">{project}</a></span>' if project else '<span class="lib-cell is-muted">No project</span>'
    if not show_project:
        proj = ''
    return f'''<div class="lib-row{" is-selected" if selected else ""}">
          {chk}
          {thumb(kind)}
          <div class="lib-title"><a href="#" title="{title}">{title}</a><span class="lib-sub">{subline}</span></div>
          {proj}
          <span class="lib-cell">{badge(status)}</span>
          <span class="lib-cell is-muted">{edited}</span>
          <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="More for {title}">{icon("overflow")}</button>
        </div>'''

def list_head(show_project=True, sort='Last edited', check_state=''):
    proj = '<span>Project</span>' if show_project else ''
    chk = f'<input class="os-checkbox" type="checkbox" aria-label="Select all matching"{check_state} style="justify-self: center">'
    return f'''<div class="lib-list-head">{chk}<span></span><span>Title</span>{proj}<span>Status</span><span>Last edited</span><span></span></div>'''

CHARTS = [
    ('Enrollment fell fastest in the biggest urban districts', 'Line chart', 'line2', 'Texas schools', 'Draft', 'Edited 12 minutes ago'),
    ('Where the bond measures passed, county by county', 'Map', 'map', 'Election 2026', 'Unpublished changes', 'Edited 1 hour ago'),
    ('Median rent outpaced wages in 9 of 10 metros', 'Dot plot', 'dots', 'Housing costs', 'Published', 'Edited 3 hours ago'),
    ('Payrolls added 142,000 jobs in November', 'Column chart', 'column', 'Weekly jobs report', 'Published', 'Edited yesterday'),
    ('STAAR accountability ratings by district', 'Table', 'pending', 'Texas schools', 'Waiting for data', 'Edited yesterday'),
    ('Police overtime is the fastest-growing line item', 'Bar chart', 'bar', 'City budget', 'Draft', 'Edited 2 days ago'),
    ('Turnout by age group, 2018 to 2026', 'Line chart', 'line', 'Election 2026', 'Published', 'Edited 2 days ago'),
    ('Days above 100°F in Austin each summer', 'Column chart', 'column', 'Heat and drought', 'Published', 'Edited 4 days ago'),
    ('Copy of Payrolls added 142,000 jobs in November', 'Column chart', 'column', '', 'Draft', 'Edited 5 days ago'),
    ('Share of the budget by department', 'Donut chart', 'donut', 'City budget', 'Draft', 'Edited last week'),
    ('Reservoir levels against the 30-year normal', 'Area chart', 'area', 'Heat and drought', 'Published', 'Edited last week'),
    ('Bus ridership recovered to 84% of 2019', 'Line chart', 'line', 'Transit ridership', 'Published', 'Edited 2 weeks ago'),
]

def page(title, desc, body, overlay='', script_props='{"$preview":{"width":1440,"height":900}}', min_h=900):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="description" content="{desc}">
<title>{title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="shell.css">
<link rel="stylesheet" href="ds/openstudio/components/bundle.css">
<link rel="stylesheet" href="library.css">
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&amp;family=Newsreader:wght@500&amp;family=Schibsted+Grotesk:wght@400;500;600;700&amp;display=swap">
<style>
body{{margin:0}}
</style>
</helmet>
<div class="os-shell is-wide" style="position: relative; min-height: {min_h}px; height: auto; grid-template-rows: var(--topbar-h) auto">
{body}
{overlay}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{script_props}'>
class Component extends DCLogic {{
  renderVals() {{
    return {{}};
  }}
}}
</script>
</body>
</html>
'''

BOARDS = {}

# 1. First run
sample = lambda kind, name, note: f'<a class="lib-sample" href="#">{thumb(kind, cls="")}<span class="lib-sample-name">{name}</span><span class="lib-sample-note">{note}</span></a>'
BOARDS['FirstRun'] = ('Library, first run', 'An empty library is the starting surface: paste or drop a table, search public data, or open an example.', f'''
  {topbar(new_chart=False)}
  <div class="lib">
    {rail(first_run=True, counts={'all': '', 'mine': ''}, examples='', trash='')}
    <main class="lib-main" style="gap: var(--space-8); max-width: 1080px">
      <div class="lib-head"><div><h1>Make your first chart</h1><p>Start from your own table, search public data, or open an example to see how one is put together.</p></div></div>
      <div class="lib-start">
        <section class="lib-drop" aria-label="Your data">
          <h2>Paste a table or drop a file</h2>
          <p>Copy cells from a spreadsheet and paste them anywhere on this page.</p>
          <label><span style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)">Your data</span>
          <textarea class="os-textarea os-input-mono" rows="7" placeholder="District,2014,2024&#10;Houston ISD,215225,183603&#10;Dallas ISD,160253,139096" style="width: 100%; box-sizing: border-box; min-height: 148px; padding: 10px 12px; line-height: 18px"></textarea></label>
          <div style="display: flex; align-items: center; gap: var(--space-3)">
            <button class="os-btn" type="button">Choose a file</button>
            <span style="display: inline-flex; gap: var(--space-1)"><span class="lib-fmt">CSV</span><span class="lib-fmt">XLSX</span><span class="lib-fmt">JSON</span></span>
            <span class="lib-meta">Up to 5 MB and 20,000 rows</span>
            <button class="os-btn os-btn-primary" type="button" disabled style="margin-left: auto">Create chart</button>
          </div>
        </section>
        <aside aria-label="Public data" style="display: flex; flex-direction: column; border: 1px solid var(--line); background: var(--canvas)">
          <span aria-hidden="true" style="display: grid; grid-template-columns: repeat(4, 1fr); height: 3px; margin: -1px -1px 0"><i style="background: var(--brand-bar)"></i><i style="background: var(--brand-point)"></i><i style="background: var(--brand-arc)"></i><i style="background: var(--brand-area)"></i></span>
          <div style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4)">
            <h2 style="margin: 0; display: flex; align-items: baseline; justify-content: space-between; font: 600 13px/18px var(--font-sans)">No data yet? <span class="lib-meta">via OpenData</span></h2>
            <p style="margin: 0; color: var(--ink-2)">Search tables from the Census Bureau, BLS, the Fed and other agencies, and start a chart from one.</p>
            <label class="os-input-wrap">{icon("search")}<input class="os-input" type="search" placeholder="School enrollment, rent, rainfall" aria-label="Search public data"></label>
            <button class="os-btn" type="button" style="align-self: flex-start">Find public data</button>
          </div>
        </aside>
      </div>
      <section aria-labelledby="examples-title" style="display: flex; flex-direction: column; gap: var(--space-3)">
        <div style="display: flex; align-items: baseline; gap: var(--space-3)"><h2 id="examples-title" class="lib-section-title">Examples</h2><span class="lib-meta">Each opens as a finished chart under Examples, apart from your own charts.</span></div>
        <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-4)">
          {sample('line', 'A trend over time', 'Line chart with a highlighted series and notes')}
          {sample('bar', 'A ranking', 'Bar chart sorted with one bar called out')}
          {sample('map', 'Places on a map', 'Choropleth of US states')}
          {sample('table', 'A table to search', 'Table with bars inside its cells')}
        </div>
      </section>
      <p class="lib-meta" style="margin: 0">Charts are saved in this browser as you work. Nothing is sent anywhere until you publish. Moving from another browser? <a class="os-link" href="#">Import a backup</a>.</p>
    </main>
  </div>''')

# 2. All charts at scale
rows = ''.join(row(c) for c in CHARTS)
BOARDS['Main'] = ('All charts', 'The library at scale: a rail of places and projects, one search with filters, and a dense list of 612 charts.', f'''
  {topbar()}
  <div class="lib">
    {rail()}
    <main class="lib-main">
      <div class="lib-head"><h1>All charts</h1></div>
      {toolbar(meta='612 charts')}
      <div class="lib-list">{list_head()}{rows}</div>
    </main>
  </div>''')

# 3. Search with filters and matched fields
S = [
    ('Enrollment fell fastest in the biggest urban districts', 'Line chart', 'line2', 'Texas schools', 'Draft', 'Edited 12 minutes ago', 'Title'),
    ('How many school-age children are enrolled? Austin, Dallas and Houston', 'Line chart', 'line', 'Texas schools', 'Published', 'Edited 9 days ago', 'Title'),
    ('Charter schools gained students every year since 2015', 'Line chart', 'line2', '', 'Draft', 'Edited 3 weeks ago', 'Column: <mark>enrollment</mark>_share'),
    ('Kindergarten counts dropped after 2020', 'Line chart', 'line', 'Archived: Back to school 2025', 'Published', 'Edited 4 months ago', 'Notes: “<mark>Enrollment</mark> from TEA PEIMS fall snapshot”'),
]
def srow(c):
    title, typ, kind, project, status, edited, match = c
    t = title.replace('Enrollment', '<mark>Enrollment</mark>').replace('enrolled', '<mark>enrolled</mark>')
    proj = f'<span class="lib-cell"><a href="#">{project}</a></span>' if project else '<span class="lib-cell is-muted">No project</span>'
    m = '' if match == 'Title' else f'<span>{match}</span>'
    return f'''<div class="lib-row">
          <input class="os-checkbox lib-check-hidden" type="checkbox" aria-label="Select {title}">
          {thumb(kind)}
          <div class="lib-title"><a href="#" title="{title}">{t}</a><span class="lib-sub"><span>{typ}</span>{m}</span></div>
          {proj}
          <span class="lib-cell">{badge(status)}</span>
          <span class="lib-cell is-muted">{edited}</span>
          <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="More for {title}">{icon("overflow")}</button>
        </div>'''
menu = f'''<div class="lib-pop" role="menu" aria-label="Edited" style="top: 158px; left: 868px; width: 220px">
      <div class="lib-pop-list">
        <span class="lib-opt" role="menuitemradio" aria-checked="false">Any time</span>
        <span class="lib-opt" role="menuitemradio" aria-checked="false">Today</span>
        <span class="lib-opt" role="menuitemradio" aria-checked="false">Past 7 days</span>
        <span class="lib-opt" role="menuitemradio" aria-checked="false">Past 30 days</span>
        <span class="lib-opt is-active" role="menuitemradio" aria-checked="true" style="font-weight: 600">Past 12 months<span class="lib-opt-meta" style="color: var(--ink)">{icon("check", 14)}</span></span>
        <span class="lib-opt" role="menuitemradio" aria-checked="false">Older than 30 days</span>
      </div>
      <div class="lib-pop-foot"><button class="os-btn-text" type="button" style="color: var(--ink)">Choose dates</button></div>
    </div>'''
BOARDS['Search'] = ('Search and filters', 'Search matches title, notes, source and column names and says which field matched; filters become removable tokens.', f'''
  {topbar()}
  <div class="lib">
    {rail()}
    <main class="lib-main">
      <div class="lib-head"><h1>All charts</h1></div>
      {toolbar(query='enrollment', tokens=('Type: Line chart', 'Edited: Past 12 months', 'Include archived'), meta='4 of 612 charts', on=('Type', 'Edited', 'Project'), sort='Best match')}
      <div class="lib-list">{list_head()}{''.join(srow(c) for c in S)}</div>
      <p class="lib-meta" style="margin: var(--space-2) 0 0">Searching titles, descriptions, notes, sources, bylines, column names and project names.</p>
    </main>
  </div>''', menu)

# 4. Selection with Move to project picker and a drag over the rail
SEL = [True, False, True, False, True, False, False, False, True, False, False, False]
sel_rows = ''.join(row(c, selected=s, show_check=True) for c, s in zip(CHARTS, SEL))
selbar = f'''<div class="lib-selbar" role="toolbar" aria-label="Selected charts">
        <span class="lib-selbar-count"><input class="os-checkbox" type="checkbox" aria-label="Select all 612 charts" checked>4 selected</span>
        <button class="os-btn" type="button" aria-haspopup="dialog" aria-expanded="true">Move to project</button>
        <button class="os-btn" type="button">Download</button>
        <button class="os-btn" type="button">Delete</button>
        <button class="os-btn os-btn-ghost" type="button">Clear selection</button>
        <span class="lib-spacer"></span>
        <span class="lib-meta">Shift-click selects a range. ⌘A selects all 612. Archived projects are not offered.</span>
      </div>'''
picker = f'''<div class="lib-pop" role="dialog" aria-label="Move 4 charts to a project" style="top: 172px; left: 378px; width: 300px">
      <div class="lib-pop-head"><label class="os-input-wrap">{icon("search")}<input class="os-input" type="search" value="tex" aria-label="Find a project"></label></div>
      <div class="lib-pop-list">
        <span class="lib-opt is-active"><span><mark style="background: var(--accent-wash)">Tex</mark>as schools</span><span class="lib-opt-meta">8</span></span>
        <span class="lib-opt"><span>Austin <mark style="background: var(--accent-wash)">tex</mark>tbook costs</span><span class="lib-opt-meta">3</span></span>
        <span class="lib-opt" style="border-top: 1px solid var(--line); margin-top: 4px; color: var(--ink-2)">New project named “tex”</span>
        <span class="lib-opt" style="color: var(--ink-2)">Remove from their projects</span>
      </div>
      <div class="lib-pop-foot">Enter moves · Esc closes</div>
    </div>
'''
BOARDS['Selection'] = ('Bulk selection', 'Selecting charts swaps the toolbar for a selection bar; Move to project opens a searchable picker. Dragging rows onto a project in the rail does the same.', f'''
  {topbar()}
  <div class="lib">
    {rail()}
    <main class="lib-main">
      <div class="lib-head"><h1>All charts</h1></div>
      {selbar}
      <div class="lib-list">{list_head(check_state=' data-mixed')}{sel_rows}</div>
    </main>
  </div>''', picker)

# 5. Project page, grid view, with result notice
P = [
    ('Enrollment fell fastest in the biggest urban districts', 'Line chart', 'line2', 'Draft', 'Edited 12 minutes ago'),
    ('How many school-age children are enrolled? Austin, Dallas and Houston', 'Line chart', 'line', 'Published', 'Edited 9 days ago'),
    ('STAAR accountability ratings by district', 'Table', 'pending', 'Waiting for data', 'Edited yesterday'),
    ('Child poverty and enrollment, by district', 'Table', 'table', 'Unpublished changes', 'Edited 2 days ago'),
    ('Districts that closed campuses since 2020', 'Map', 'map', 'Draft', 'Edited 3 days ago'),
    ('Per-student funding, largest 10 districts', 'Bar chart', 'bar', 'Published', 'Edited 5 days ago'),
    ('Charter share of enrollment, 2014 to 2024', 'Area chart', 'area', 'Draft', 'Edited 6 days ago'),
    ('Teacher vacancies by region', 'Dot plot', 'dots', 'Draft', 'Edited 8 days ago'),
]
def card(c):
    title, typ, kind, status, edited = c
    return f'''<div class="lib-card">
          <a class="lib-card-thumb" href="#" aria-label="Open {title}">{thumb(kind, cls="")}</a>
          <a class="lib-card-title" href="#" title="{title}" style="text-decoration: none">{title}</a>
          <span class="lib-sub" style="justify-content: space-between"><span>{typ}</span>{badge(status)}</span>
          <span class="lib-sub">{edited}</span>
        </div>'''

def phead(name, note, meta, open_menu=False):
    exp = ' aria-expanded="true" style="background: var(--panel)"' if open_menu else ''
    return f'''<div class="lib-phead">
        <div class="lib-phead-title"><h1>{name}</h1><button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="More for {name}"{exp}>{icon("overflow")}</button></div>
        <p>{note}</p>
        <p class="lib-meta">{meta}</p>
      </div>'''

PILLUS = '''<svg class="lib-illus" viewBox="0 0 240 112" width="240" height="112" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <rect x="8" y="22" width="96" height="62" stroke="var(--line-strong)" stroke-width="1" fill="var(--canvas)"/>
  <path d="M18 72H94" stroke="var(--line)"/><path d="M18 60 L34 52 L50 56 L66 42 L82 46 L94 34" stroke="var(--muted)" stroke-width="1.5"/>
  <rect x="72" y="12" width="96" height="62" stroke="var(--line-strong)" stroke-width="1" fill="var(--canvas)"/>
  <path d="M82 64H158" stroke="var(--line)"/><path d="M86 64V48M96 64V40M106 64V52M126 64V44" stroke="var(--muted)" stroke-width="6" stroke-linecap="butt"/><path d="M116 64V30" stroke="var(--accent)" stroke-width="6" stroke-linecap="butt"/>
  <rect x="136" y="34" width="96" height="62" stroke="var(--ink-2)" stroke-width="1" stroke-dasharray="4 4" fill="var(--canvas)"/>
</svg>'''

BOARDS['Project'] = ('Project page', 'A project holds one story’s charts: its note, New chart born inside it, and a grid view remembered for this project.', f'''
  {topbar()}
  <div class="lib">
    {rail(current='Texas schools')}
    <main class="lib-main">
      {phead('Texas schools', 'Runs Sunday. Enrollment from TEA PEIMS, Dec 4 pull; poverty from SAIPE 2023.', 'Made by you · 3 published, 4 drafts, 1 waiting for data')}
      {toolbar(meta='8 charts', view='Grid', placeholder='Search in Texas schools', filters=('Type', 'Status', 'Edited'))}
      <div class="lib-grid">{''.join(card(c) for c in P)}</div>
    </main>
  </div>''', f'''<div class="lib-pop lib-toast" role="status"><p>Moved 2 charts to Texas schools.</p><button class="os-btn" type="button">Undo</button><button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Dismiss">{icon("x")}</button></div>''')

# 6. Empty project with its menu open
pmenu = f'''<div class="lib-pop os-menu" role="menu" aria-label="More for Transit ridership" style="top: 106px; left: 472px; width: 230px">
      <div class="lib-pop-list">
        <span class="lib-opt" role="menuitem">Rename project</span>
        <span class="lib-opt" role="menuitem">Edit note</span>
        <span class="lib-opt" role="menuitem" style="color: var(--muted)">Download project charts</span>
        <span class="lib-opt is-active" role="menuitem">Archive project</span>
        <span class="lib-opt" role="menuitem" style="border-top: 1px solid var(--line); margin-top: 4px; color: var(--danger)">Delete project</span>
      </div>
    </div>'''
BOARDS['ProjectEmpty'] = ('Empty project', 'A new project says what it is for and offers the two ways to fill it; its menu holds rename, note, archive and delete.', f'''
  {topbar()}
  <div class="lib">
    {rail(current='Transit ridership', projects=[(n, 0 if n == 'Transit ridership' else c) for n, c in PROJECTS])}
    <main class="lib-main">
      {phead('Transit ridership', '<button class="os-btn-text" type="button" style="color: var(--ink-2)">Add a note</button> <span class="lib-meta">such as when it runs or where the data came from</span>', 'Made by you today', open_menu=True)}
      <div style="border-top: 1px solid var(--line-strong)"></div>
      <div class="lib-empty">
        {PILLUS}
        <h2>No charts in Transit ridership yet</h2>
        <p>New chart starts a chart here. You can also move charts you already have into this project.</p>
        <div class="lib-empty-actions"><button class="os-btn" type="button">Move charts here</button></div>
      </div>
    </main>
  </div>''', pmenu)

# 7. Trash
T = [
    ('Copy of Turnout by age group, 2018 to 2026', 'Line chart', 'line', 'Election 2026', 'Deleted today', 'Removed for good in 30 days'),
    ('Untitled chart', 'Table', 'pending', '', 'Deleted yesterday', 'Removed for good in 29 days'),
    ('Untitled chart', 'Bar chart', 'bar', '', 'Deleted yesterday', 'Removed for good in 29 days'),
    ('Rent burden, draft 2', 'Dot plot', 'dots', 'Housing costs', 'Deleted 4 days ago', 'Removed for good in 26 days'),
    ('Copy of Days above 100°F', 'Column chart', 'column', 'Heat and drought', 'Deleted 9 days ago', 'Removed for good in 21 days'),
    ('Budget by department (old theme)', 'Donut chart', 'donut', 'City budget', 'Deleted 3 weeks ago', 'Removed for good in 9 days'),
    ('Test map', 'Map', 'map', '', 'Deleted 27 days ago', 'Removed for good in 3 days'),
]
def trow(c, hovered=False):
    title, typ, kind, project, deleted, left = c
    proj = f'<span class="lib-cell">{project}</span>' if project else '<span class="lib-cell is-muted">No project</span>'
    warn = ' style="color: var(--warning)"' if 'in 3 days' in left else ''
    vis = '' if hovered else ' lib-check-hidden'
    return f'''<div class="lib-row{" is-hover" if hovered else ""}" style="grid-template-columns: 24px 72px minmax(0, 1fr) 180px 150px 190px 160px">
          <input class="os-checkbox{vis}" type="checkbox" aria-label="Select {title}">
          {thumb(kind)}
          <div class="lib-title"><span style="overflow: hidden; color: var(--ink-2); font-weight: 600; text-overflow: ellipsis; white-space: nowrap">{title}</span><span class="lib-sub">{typ}</span></div>
          {proj}
          <span class="lib-cell is-muted">{deleted}</span>
          <span class="lib-cell is-muted"{warn}>{left}</span>
          <span class="lib-row-actions{vis}" style="display: flex; gap: var(--space-2); justify-content: flex-end"><button class="os-btn" type="button">Restore</button><button class="os-btn os-btn-ghost" type="button">Delete now</button></span>
        </div>'''
BOARDS['Trash'] = ('Trash', 'Deleted charts stay 30 days with the time left shown; Restore returns a chart to its project.', f'''
  {topbar()}
  <div class="lib">
    {rail(current='trash')}
    <main class="lib-main">
      <div class="lib-head"><div><h1>Trash</h1><p>Deleted charts are kept for 30 days, then removed for good. A restored chart goes back to its project.</p></div>
        <div class="lib-head-actions"><button class="os-btn" type="button">Empty trash</button></div></div>
      {toolbar(meta='7 charts', placeholder='Search in Trash', filters=('Project', 'Type'), sort='Recently deleted')}
      <div class="lib-list">
        <div class="lib-list-head" style="grid-template-columns: 24px 72px minmax(0, 1fr) 180px 150px 190px 160px"><input class="os-checkbox" type="checkbox" aria-label="Select all in Trash" style="justify-self: center"><span></span><span>Title</span><span>Was in</span><span>Deleted</span><span>Time left</span><span></span></div>
        {''.join(trow(c, i == 3) for i, c in enumerate(T))}
      </div>
    </main>
  </div>''')

# 8. Quick switcher over All charts
qs = f'''<div class="lib-scrim"></div>
    <div class="lib-pop" role="dialog" aria-label="Find a chart or project" style="top: 120px; left: 50%; margin-left: -300px; width: 600px">
      <div class="lib-pop-head" style="padding: var(--space-3)"><label class="os-input-wrap">{icon("search")}<input class="os-input" type="search" value="texas" aria-label="Find a chart or project" style="height: 36px; font-size: 14px"></label></div>
      <div class="lib-pop-list" style="padding: 4px 0 8px">
        <span class="lib-opt-group">Projects</span>
        <span class="lib-opt is-active"><span><mark style="background: var(--accent-wash)">Texas</mark> schools</span><span class="lib-meta" style="margin-left: auto">8 charts</span></span>
        <span class="lib-opt-group">Charts</span>
        <span class="lib-opt" style="min-height: 48px">{thumb('pending', cls='lib-thumb')}<span style="display: flex; flex-direction: column; min-width: 0"><span style="font-weight: 600"><mark style="background: var(--accent-wash)">Texas</mark> STAAR accountability performance</span><span class="lib-meta">Table · Texas schools · Edited yesterday</span></span></span>
        <span class="lib-opt" style="min-height: 48px">{thumb('line', cls='lib-thumb')}<span style="display: flex; flex-direction: column; min-width: 0"><span style="font-weight: 600"><mark style="background: var(--accent-wash)">Texas</mark> spending per student against the U.S. average</span><span class="lib-meta">Line chart · Back to school 2025 (archived) · Edited 4 months ago</span></span></span>
        <span class="lib-opt" style="min-height: 48px">{thumb('map', cls='lib-thumb')}<span style="display: flex; flex-direction: column; min-width: 0"><span style="font-weight: 600">Where the bond measures passed, county by county</span><span class="lib-meta">Map · Election 2026 · Source matches: “<mark style="background: var(--accent-wash)">Texas</mark> Secretary of State”</span></span></span>
        <span class="lib-opt-group">Actions</span>
        <span class="lib-opt">New chart in Texas schools</span>
        <span class="lib-opt">New chart</span>
      </div>
      <div class="lib-pop-foot">Arrow keys move · Enter opens · ⌘ Enter opens in a new tab · Esc closes</div>
    </div>'''
BOARDS['QuickSwitcher'] = ('Quick switcher', 'Cmd K from any screen finds a chart, a project or an action by a few letters, archived projects included.', f'''
  {topbar()}
  <div class="lib">
    {rail()}
    <main class="lib-main">
      <div class="lib-head"><h1>All charts</h1></div>
      {toolbar(meta='612 charts')}
      <div class="lib-list">{list_head()}{''.join(row(c) for c in CHARTS[:8])}</div>
    </main>
  </div>''', qs)

# 9. Dialogs: new project and delete project, drawn over the library
dlg = f'''<div class="lib-scrim"></div>
    <div class="os-dialog" role="dialog" aria-labelledby="np-title" style="position: absolute; top: 160px; left: 300px; width: 360px; z-index: 2">
      <div class="os-dialog-head" style="padding: var(--space-4) var(--space-4) 0"><h2 id="np-title" class="os-dialog-title" style="margin: 0; font: 500 20px/26px var(--font-display)">New project</h2></div>
      <div class="os-dialog-body" style="display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-4)">
        <label class="os-field-stack" style="display: flex; flex-direction: column; gap: 4px"><span class="os-field-label">Name</span><input class="os-input" type="text" value="Texas schools" aria-invalid="true" style="border-color: var(--danger)"><span class="os-field-error" style="color: var(--danger); font: 500 11px/14px var(--font-sans)">A project named Texas schools already exists.</span></label>
        <label class="os-field-stack" style="display: flex; flex-direction: column; gap: 4px"><span class="os-field-label">Note <span style="color: var(--muted)">(optional)</span></span><input class="os-input" type="text" placeholder="When it runs, where the data came from"></label>
        <p style="margin: 0; color: var(--muted); font: 500 11px/14px var(--font-sans)">The 3 selected charts move into it.</p>
      </div>
      <div class="os-dialog-foot" style="display: flex; justify-content: flex-end; gap: var(--space-2); padding: var(--space-3) var(--space-4); border-top: 1px solid var(--line)"><button class="os-btn" type="button">Cancel</button><button class="os-btn os-btn-primary" type="button" disabled>Create project</button></div>
    </div>
    <div class="os-dialog" role="dialog" aria-labelledby="dp-title" style="position: absolute; top: 160px; left: 690px; width: 360px; z-index: 2">
      <div class="os-dialog-head" style="padding: var(--space-4) var(--space-4) 0"><h2 id="dp-title" class="os-dialog-title" style="margin: 0; font: 500 20px/26px var(--font-display)">Delete Election 2026?</h2></div>
      <div class="os-dialog-body" style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4)">
        <p style="margin: 0; color: var(--ink-2); font-size: 14px; line-height: 20px">It holds 34 charts. What should happen to them?</p>
        <div class="os-radio-group" role="radiogroup" aria-label="Charts in Election 2026" style="display: flex; flex-direction: column; gap: var(--space-2)">
          <label style="display: flex; gap: var(--space-2); align-items: flex-start"><input class="os-radio" type="radio" name="dp" checked><span><span style="display: block">Keep them, in no project</span><span style="color: var(--muted); font: 500 11px/14px var(--font-sans)">They stay in All charts.</span></span></label>
          <label style="display: flex; gap: var(--space-2); align-items: flex-start"><input class="os-radio" type="radio" name="dp"><span><span style="display: block">Move them to Trash</span><span style="color: var(--muted); font: 500 11px/14px var(--font-sans)">Restorable for 30 days.</span></span></label>
        </div>
        <p style="margin: 0; color: var(--muted); font: 500 11px/14px var(--font-sans)">Only Dana Ruiz, who made this project, or an admin can delete it.</p>
      </div>
      <div class="os-dialog-foot" style="display: flex; justify-content: flex-end; gap: var(--space-2); padding: var(--space-3) var(--space-4); border-top: 1px solid var(--line)"><button class="os-btn" type="button">Cancel</button><button class="os-btn" type="button" style="color: var(--danger); border-color: var(--danger)">Delete project</button></div>
    </div>
    <div class="os-dialog" role="dialog" aria-labelledby="et-title" style="position: absolute; top: 160px; left: 1080px; width: 330px; z-index: 2">
      <div class="os-dialog-head" style="padding: var(--space-4) var(--space-4) 0"><h2 id="et-title" class="os-dialog-title" style="margin: 0; font: 500 20px/26px var(--font-display)">Empty Trash?</h2></div>
      <div class="os-dialog-body" style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4)">
        <p style="margin: 0; color: var(--ink-2); font-size: 14px; line-height: 20px">7 charts will be removed for good. This cannot be undone.</p>
        <p style="margin: 0; color: var(--muted); font: 500 11px/14px var(--font-sans)">Download them first if you might need them again.</p>
      </div>
      <div class="os-dialog-foot" style="display: flex; justify-content: flex-end; gap: var(--space-2); padding: var(--space-3) var(--space-4); border-top: 1px solid var(--line)"><button class="os-btn" type="button">Cancel</button><button class="os-btn" type="button" style="color: var(--danger); border-color: var(--danger)">Remove 7 charts</button></div>
    </div>'''
BOARDS['Dialogs'] = ('Dialogs', 'New project (with its name error), Delete project (keeps the charts by default) and Empty Trash, the one action that cannot be undone.', f'''
  {topbar()}
  <div class="lib">
    {rail()}
    <main class="lib-main">
      <div class="lib-head"><h1>All charts</h1></div>
      {toolbar(meta='612 charts')}
      <div class="lib-list">{list_head()}{''.join(row(c) for c in CHARTS[:8])}</div>
    </main>
  </div>''', dlg)

# 10. Accounts mode: Created by me, people columns
A = [
    ('Where the bond measures passed, county by county', 'Map', 'map', 'Election 2026', 'Unpublished changes', 'Dana Ruiz, 1 hour ago', 'Created by you'),
    ('Turnout by age group, 2018 to 2026', 'Line chart', 'line', 'Election 2026', 'Published', 'You, 2 days ago', 'Created by you'),
    ('Early vote by day, Harris County', 'Column chart', 'column', 'Election 2026', 'Draft', 'You, 3 days ago', 'Created by you'),
    ('Median rent outpaced wages in 9 of 10 metros', 'Dot plot', 'dots', 'Housing costs', 'Published', 'Sam Okafor, last week', 'Created by you'),
    ('Untitled chart', 'Table', 'pending', '', 'Waiting for data', 'You, last week', 'Created by you'),
]
def arow(c):
    title, typ, kind, project, status, edited, created = c
    proj = f'<span class="lib-cell"><a href="#">{project}</a></span>' if project else '<span class="lib-cell is-muted">No project</span>'
    return f'''<div class="lib-row">
          <input class="os-checkbox lib-check-hidden" type="checkbox" aria-label="Select {title}">
          {thumb(kind)}
          <div class="lib-title"><a href="#" title="{title}">{title}</a><span class="lib-sub"><span>{typ}</span></span></div>
          {proj}
          <span class="lib-cell">{badge(status)}</span>
          <span class="lib-cell is-muted">{edited}</span>
          <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="More for {title}">{icon("overflow")}</button>
        </div>'''
acct_top = f'''<header class="os-topbar">
    <a class="os-brand" href="Main.dc.html">{MARK}<span>OpenStudio</span></a>
    <div class="os-topbar-actions" style="margin-left: auto; display: flex; align-items: center; gap: var(--space-3)"><a class="lib-topbar-search" href="QuickSwitcher.dc.html">{icon("search")}<span>Find a chart or project</span><span class="lib-kbd">⌘K</span></a><a class="os-btn os-btn-primary" href="#">New chart</a><button class="os-btn os-btn-ghost" type="button" aria-haspopup="menu">Riley H.{icon("caret", 12)}</button></div>
  </header>'''
BOARDS['AccountsMode'] = ('Accounts mode', 'On a server the library is the workspace’s: Created by me sits under All charts, rows say who edited last, and projects are workspace-wide.', f'''
  {acct_top}
  <div class="lib">
    {rail(current='mine', accounts=True, counts={'all': '2,418', 'mine': '148'}, projects=[('Election 2026', 96), ('Housing costs', 31), ('City budget', 44), ('Weekly jobs report', 210), ('Texas schools', 8)], archived=63, trash=19)}
    <main class="lib-main">
      <div class="lib-head"><div><h1>Created by me</h1><p>Charts you started, in any project. Projects are shared with everyone on this server.</p></div></div>
      {toolbar(meta='148 of 2,418 charts', filters=('Project', 'Type', 'Status', 'Edited', 'Edited by'))}
      <div class="lib-list">
        <div class="lib-list-head"><input class="os-checkbox" type="checkbox" aria-label="Select all matching" style="justify-self: center"><span></span><span>Title</span><span>Project</span><span>Status</span><span class="is-sorted" style="display: inline-flex; align-items: center; gap: 4px">Last edited{icon("caret", 12)}</span><span></span></div>
        {''.join(arow(c) for c in A)}
      </div>
    </main>
  </div>''')

# 11. Editor top bar with the project crumb, at 1440 and 1024
def ebar(width, project):
    title = 'Enrollment fell fastest in the biggest urban districts'
    cur = ' aria-current="step"'
    steps = ''.join(f'<span class="os-step"{cur if s == "Visualize" else ""}>{s}</span>' for s in ('Data', 'Visualize', 'Publish'))
    crumb = f'<a href="Project.dc.html" style="flex: 0 1 auto; min-width: 48px; overflow: hidden; color: var(--muted); text-decoration: none; text-overflow: ellipsis; white-space: nowrap" title="{project}">{project}</a><span style="color: var(--muted); flex: none">/</span>'
    return f'''<div style="display: flex; flex-direction: column; gap: var(--space-2)">
      <span class="lib-meta">{width} px wide</span>
      <header class="os-topbar" style="width: {width}px; box-sizing: border-box; border: 1px solid var(--line); border-bottom: 1px solid var(--line-strong); gap: var(--space-3)">
        <a class="os-brand" href="Main.dc.html" style="flex: none">{MARK}<span>OpenStudio</span></a>
        <span style="display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1 1 auto; font-weight: 600">{crumb}<span style="flex: 0 1 auto; min-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{title}</span>{icon("caret", 12)}<span class="os-badge os-badge-published" style="flex: none; margin-left: 4px; font-weight: 500">Saved</span></span>
        <span aria-hidden="true" style="flex: none; width: 24px"></span><nav class="os-steps" aria-label="Steps" style="flex: none">{steps}</nav>
        <span style="display: flex; gap: var(--space-1); flex: none"><button class="os-btn os-btn-ghost" type="button">Assistant</button><button class="os-btn os-btn-ghost" type="button">Inspector</button><button class="os-btn os-btn-ghost" type="button">Arrange panels</button></span>
      </header>
    </div>'''
BOARDS['EditorCrumb'] = ('Editor top bar with project', 'The editor shows the chart’s project before its title and links back to it; at 1024 px the project name truncates first, then the title.', f'''
  <main style="padding: var(--space-8); display: flex; flex-direction: column; gap: var(--space-8); background: var(--panel); grid-column: 1 / -1; grid-row: 1 / -1">
    <div class="lib-head"><div><h1>Editor top bar with the project</h1><p>The top bar as the editor draws it today, with the project before the title. The project name links back to the project page and truncates first; the title keeps at least 160px.</p></div></div>
    {ebar(1376, 'Back to school 2025: enrollment and staffing')}
    {ebar(1024, 'Back to school 2025: enrollment and staffing')}
  </main>''', '', '{"$preview":{"width":1440,"height":520}}')

exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'boards2.py')).read())

ORDER = ['Main', 'FirstRun', 'Search', 'SearchNoMatch', 'Selection', 'DragToProject', 'Project', 'ProjectEmpty', 'RowStates', 'Trash', 'Dialogs', 'QuickSwitcher', 'AccountsMode', 'EditorCrumb']
HEIGHTS = {'EditorCrumb': 520}

def main():
    os.makedirs(ROOT, exist_ok=True)
    boards, order = {}, []
    x = y = 0
    for i, name in enumerate(ORDER):
        title, desc, body, *rest = BOARDS[name]
        overlay = rest[0] if rest else ''
        props = rest[1] if len(rest) > 1 else '{"$preview":{"width":1440,"height":%d}}' % HEIGHTS.get(name, 900)
        html = page(title, desc, body, overlay, props, HEIGHTS.get(name, 900))
        path = f'{name}.dc.html'
        open(os.path.join(ROOT, path), 'w').write(html)
        col, r = i % 3, i // 3
        boards[path] = {'x': col * (1440 + 80), 'y': r * (900 + 120 + 160), 'w': 1440, 'h': HEIGHTS.get(name, 900), 'title': title, 'expand': 'fill'}
        order.append(path)
    # The entry board is Main.dc.html: a short index of the screens.
    return boards, order

if __name__ == '__main__':
    b, o = main()
    json.dump({'boards': b, 'order': o}, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'layout.json'), 'w'), indent=1)
    print('\n'.join(o))
