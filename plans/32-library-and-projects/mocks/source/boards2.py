# Boards added after the mock review: missing states, drag to a project, the rail at scale.
# exec'd by build.py before ORDER, so it sees every helper there.

# 12. No match, while the search backfill is still reading older charts
BOARDS['SearchNoMatch'] = ('Search with no match', 'A search that matches nothing names what it searched and the filters in play, and offers the two ways out; the backfill line shows while older charts are still being read.', f'''
  {topbar()}
  <div class="lib">
    {rail(current='Texas schools')}
    <main class="lib-main">
      {phead('Texas schools', 'Runs Sunday. Enrollment from TEA PEIMS, Dec 4 pull; poverty from SAIPE 2023.', 'Made by you · 3 published, 4 drafts, 1 waiting for data')}
      {toolbar(query='enrolment', tokens=('Status: Published',), meta='0 of 8 charts', view='Grid', placeholder='Search in Texas schools', filters=('Type', 'Status', 'Edited'), on=('Status',), sort='Best match')}
      <div class="lib-empty" role="status">
        <h2>No charts match “enrolment” in Texas schools</h2>
        <p>Searched titles, notes, sources, bylines and column names, with Status: Published.</p>
        <div class="lib-empty-actions"><button class="os-btn" type="button">Clear filters</button><button class="os-btn" type="button">Search all charts</button></div>
      </div>
      <div class="lib-notice" style="margin-top: auto"><span class="pulse" aria-hidden="true" style="display: inline-flex; gap: 3px"><i style="width: 4px; height: 4px; background: var(--muted)"></i><i style="width: 4px; height: 4px; background: var(--muted)"></i><i style="width: 4px; height: 4px; background: var(--muted)"></i></span><p class="lib-meta" style="color: var(--ink-2)">Reading older charts so search can cover their notes and columns: 212 of 612 done. Titles are already searchable.</p></div>
    </main>
  </div>''')

# 13. Row states: partial bulk result, damaged and newer charts
STATES = CHARTS[:3] + CHARTS[5:9]
def odd_row(title, reason, edited, tone="danger"):
    color = 'var(--danger)' if tone == 'danger' else 'var(--ink-2)'
    return f'''<div class="lib-row">
          <input class="os-checkbox lib-check-hidden" type="checkbox" aria-label="Select {title}">
          <span aria-hidden="true" class="lib-thumb" style="border-style: dashed; border-color: var(--line-control)"></span>
          <div class="lib-title"><span style="overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap">{title}</span><span class="lib-sub" style="color: {color}">{reason}</span></div>
          <span class="lib-cell is-muted">No project</span>
          <span class="lib-cell"></span>
          <span class="lib-cell is-muted">{edited}</span>
          <button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="More for {title}">{icon("overflow")}</button>
        </div>'''
st_rows = ''.join(row(c) for c in STATES[:3]) + odd_row('School enrollment, 2019 draft', 'This chart’s file is damaged and cannot be opened here. Download it to keep the raw file.', 'Edited 2 weeks ago') + odd_row('Turnout map from the newsroom server', 'Saved by a newer OpenStudio. Update to open it.', "Edited 3 weeks ago", tone="ink") + ''.join(row(c) for c in STATES[3:])
BOARDS['RowStates'] = ('Bulk result and unusual rows', 'A bulk action that partly worked reports both halves in one notice with one Undo; damaged and newer charts stay in the list and can still be moved, deleted and downloaded.', f'''
  {topbar()}
  <div class="lib">
    {rail()}
    <main class="lib-main">
      <div class="lib-head"><h1>All charts</h1></div>
      {toolbar(meta='602 charts, 2 that cannot open')}
      <div class="lib-list">{list_head()}{st_rows}</div>
    </main>
  </div>''', f'''<div class="lib-pop lib-toast" role="status" style="max-width: 720px"><p>Deleted 10 of 12 charts. <span style="color: var(--ink-2)">2 are open in another tab: “Payrolls added 142,000 jobs in November” and “Police overtime is the fastest-growing line item”. Close them there and delete again.</span></p><button class="os-btn" type="button">Undo</button><button class="os-btn os-btn-ghost os-btn-icon" type="button" aria-label="Dismiss">{icon("x")}</button></div>''')

# 14. Dragging rows onto a project in the rail
DRAG_SEL = [True, False, True, False, False, False, False, False, False, False, False, False]
BOARDS['DragToProject'] = ('Drag to a project', 'Dragging selected rows onto a project in the rail moves them; the project takes a panel fill and a 2px accent rule while the drag is over it. Move to project does the same from the keyboard.', f'''
  {topbar()}
  <div class="lib">
    {rail(drop='Housing costs')}
    <main class="lib-main">
      <div class="lib-head"><h1>All charts</h1></div>
      <div class="lib-selbar" role="toolbar" aria-label="Selected charts">
        <span class="lib-selbar-count"><input class="os-checkbox" type="checkbox" aria-label="Select all 612 charts" data-mixed>2 selected</span>
        <button class="os-btn" type="button">Move to project</button><button class="os-btn" type="button">Download</button><button class="os-btn" type="button">Delete</button><button class="os-btn os-btn-ghost" type="button">Clear selection</button>
      </div>
      <div class="lib-list">{list_head(check_state=' data-mixed')}{''.join(row(c, selected=s, show_check=True) for c, s in zip(CHARTS, DRAG_SEL))}</div>
    </main>
  </div>''', '''<div aria-hidden="true" style="position: absolute; top: 300px; left: 168px; z-index: 3; padding: 4px 8px; border: 1px solid var(--line-strong); background: var(--canvas); box-shadow: var(--shadow-overlay); font: 600 12px/16px var(--font-sans); white-space: nowrap">Move 2 charts to Housing costs</div>''')

# AccountsMode rebuilt: 38 workspace projects, filter box, a project menu for a non-owner
MANY = [('Election 2026', 96), ('Housing costs', 31), ('City budget', 44), ('Weekly jobs report', 210), ('Texas schools', 8),
        ('Back to school 2026: enrollment, staffing and the bond package', 23), ('Hurricane season', 17), ('Property taxes', 12),
        ('Census 2030 prep', 5), ('Airport expansion', 9), ('Opioid settlement spending', 14), ('Power grid', 21), ('Water rates', 6),
        ('Police budget', 18), ('Public health', 27), ('Transit ridership', 11), ('Wildfire smoke', 7), ('Minimum wage', 4),
        ('County jail', 13), ('Housing permits', 19), ('Legislature 2027', 33), ('Medicaid', 15), ('Evictions', 22), ('Broadband', 3),
        ('School shootings database', 41), ('Sports', 38), ('Weather', 64), ('Obituaries data', 2), ('Gas prices', 26), ('Crime', 57),
        ('Drought', 16), ('Higher ed', 20), ('Immigration courts', 12), ('Pensions', 8), ('Road deaths', 24), ('Real estate', 30), ('Tourism', 5), ('Zoning', 9)]
acct_menu = f'''<div class="lib-pop" role="menu" aria-label="More for Election 2026" style="top: 444px; left: 236px; width: 260px">
      <div style="padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--line)"><span style="display: block; font-weight: 600">Election 2026</span><span class="lib-meta">Made by Dana Ruiz · 96 charts</span></div>
      <div class="lib-pop-list">
        <span class="lib-opt is-active" role="menuitem">Open project</span>
        <span class="lib-opt" role="menuitem">Download project charts</span>
        <span class="lib-opt" role="menuitem" aria-disabled="true" style="color: var(--muted)">Rename project</span>
        <span class="lib-opt" role="menuitem" aria-disabled="true" style="color: var(--muted)">Archive project</span>
        <span class="lib-opt" role="menuitem" aria-disabled="true" style="color: var(--muted)">Delete project</span>
      </div>
      <div class="lib-pop-foot" style="white-space: normal">Only Dana Ruiz or an admin can rename, archive or delete it. Anyone can move charts in or out.</div>
    </div>'''
BOARDS['AccountsMode'] = ('Accounts mode', 'On a server the library is the workspace’s: Created by me sits under All charts, rows say who edited last, 38 projects scroll under a filter box between pinned places, and a project’s menu says who may change it.', f'''
  {acct_top}
  <div class="lib">
    {rail(current='mine', accounts=True, counts={'all': '2,418', 'mine': '148'}, projects=MANY, archived=63, trash=19, filter_box=True)}
    <main class="lib-main">
      <div class="lib-head"><div><h1>Created by me</h1><p>Charts you started, in any project. Projects are shared with everyone on this server.</p></div></div>
      {toolbar(meta='148 of 2,418 charts', filters=('Project', 'Type', 'Status', 'Edited', 'Edited by'))}
      <div class="lib-list">
        <div class="lib-list-head"><input class="os-checkbox" type="checkbox" aria-label="Select all matching" style="justify-self: center"><span></span><span>Title</span><span>Project</span><span>Status</span><span>Last edited</span><span></span></div>
        {''.join(arow(c) for c in A)}
      </div>
    </main>
  </div>''', acct_menu)
