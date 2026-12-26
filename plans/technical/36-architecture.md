# 36 architecture: live charts, drawn

> **Status:** DRAFT, 26 December 2026
> **Product plan:** [36 Live charts](../36-live-charts.md) · **Contracts:** [36 technical design](36-live-charts.md)

This is the whole system once plan 36 is built. Start with the first drawing and open the parts you need. The first run of fences is one connected set: the server, its publisher, its permissions, its records, the bucket, the page and the command each open from the drawing above them. Three smaller drawings follow, for a chart's life, a race between two people, and where things run.

View it with `relay open plans/technical/36-architecture.md`. Every fence is also ordinary Mermaid.

## The system

Everything left of the bucket is private. Everything right of it is static files that keep working when the left side is down.

```mermaid
flowchart LR
  agent[Agent] --> command[Command]
  person@{ shape: person, label: "Author" } --> server[Studio server]
  command --> server
  server --> charts[(Charts)]
  server --> db[(Records)]
  server --> bucket[(Public files)]
  command --> site[Site repository]
  site --> page[Article]
  bucket --> page

  %%@relay 1
  %%@view studio "Live charts"
  %%@kind agent external
  %%@subtitle command "openstudio mcp"
  %%@subtitle server "Private, one box"
  %%@subtitle charts "Drafts, one file each"
  %%@subtitle db "SQLite"
  %%@subtitle bucket "R2 or disk, behind a CDN"
  %%@subtitle site "Link files in git"
  %%@subtitle page "What readers open"
  %%@step make "The agent makes a chart from a local data file"
  %%@send agent -> command "create_chart"
  %%@then
  %%@send command -> server "Rows and chart"
  %%@then
  %%@send server -> charts "Revision 1"
  %%@step place "The command leaves a link file, and the agent places one line"
  %%@send command -> site "Link, draft"
  %%@state page waiting "For a first publish"
  %%@step tune "The author adjusts it. Only the draft changes"
  %%@send person -> server "Save"
  %%@then
  %%@send server -> charts "Revision 2"
  %%@step publish "The agent publishes it for the first time"
  %%@send agent -> command "publish_chart"
  %%@then
  %%@send command -> server "Revision 2"
  %%@then
  %%@send server -> bucket "Version 1"
  %%@send server -> db "Version 1"
  %%@then
  %%@send command -> site "Link, version 1"
  %%@step build "The site builds with no network, and readers load the chart"
  %%@send site -> page "Title, alt, sizes"
  %%@send bucket -> page "Chart"
  %%@state page done
  %%@step fix "Later, the agent fixes a label and republishes. The site isn't touched"
  %%@send agent -> command "change_chart, publish_chart"
  %%@then
  %%@send command -> server "Revision 3"
  %%@then
  %%@send server -> charts "Revision 3"
  %%@send server -> bucket "Version 2"
  %%@then
  %%@send bucket -> page "Chart"
  %%@step waiting "The author starts rewriting the title and hasn't published it"
  %%@send person -> server "Save"
  %%@then
  %%@send server -> charts "Revision 4"
  %%@step refuse "The agent may not publish the author's unfinished title"
  %%@send agent -> command "publish_chart"
  %%@then
  %%@send command -> server "Revision 4" blocked
  %%@state agent waiting "For the author"
  %%@step correct "The author finishes and republishes"
  %%@send person -> server "Republish"
  %%@then
  %%@send server -> bucket "Version 3"
  %%@then
  %%@send bucket -> page "Chart"
```

```mermaid
flowchart TB
  command[Command] --> guard[Guard]
  person@{ shape: person, label: "Author" } --> guard
  guard --> tools[MCP tools]
  guard --> v1[Bearer API]
  guard --> routes[Editor API]
  tools --> store[Chart store]
  v1 --> publisher[Publisher]
  tools --> publisher
  routes --> publisher
  routes --> store
  routes --> previews
  v1 --> previews[Previews]
  previews --> store
  publisher --> bucket[(Public files)]
  publisher --> db[(Records)]
  store --> charts[(Charts)]

  %%@relay 1
  %%@view studio.server
  %%@subtitle guard "Session or token"
  %%@subtitle tools "/mcp"
  %%@subtitle v1 "/api/v1"
  %%@subtitle routes "/_studio/v1"
  %%@subtitle publisher "One writer at a time"
  %%@subtitle store "Files and revisions"
  %%@subtitle previews "/preview, no session"
```

```mermaid
flowchart TB
  request([Request]) --> path{Which path?}
  path -->|/_studio| session{Session and CSRF?}
  path -->|/mcp, /api/v1| bearer{Live token?}
  path -->|/preview| link{Live link?}
  bearer -->|yes| permission{Has permission?}
  session -->|yes| allow([Run it])
  permission -->|yes| allow
  link -->|yes| draft([One draft])
  session -->|no| deny([Refuse])
  bearer -->|no| deny
  permission -->|no| deny
  link -->|no| gone([404])

  %%@relay 1
  %%@view studio.server.guard
```

```mermaid
sequenceDiagram
  %%@relay 1
  %%@view studio.server.publisher
  participant tools as MCP tools
  participant publisher as Publisher
  participant store as Chart store
  participant db as Records
  participant bucket as Public files
  tools->>publisher: Publish revision 9, expect version 3
  publisher->>db: Undo anything left half done
  publisher->>db: Is version 3 live, and is a person's change waiting?
  alt Allowed
    publisher->>store: Read revision 9
    publisher->>publisher: Render page, images, heights
    publisher->>db: Check quota, write the undo journal
    publisher->>bucket: Put version 4 files
    publisher->>store: Still revision 9?
    publisher->>bucket: Put stable files, page last
    publisher->>db: Commit version 4, snapshot, clear journal
    publisher->>bucket: Retire versions past 20, purge the edge
    publisher-->>tools: Version 4 is live
  else Not allowed
    publisher-->>tools: Not published. Whose changes are waiting
  end
```

```mermaid
sequenceDiagram
  %%@relay 1
  %%@view studio.server.previews
  participant v1 as Bearer API
  participant previews as Previews
  participant frame as Draft frame
  v1->>previews: Preview link for one chart, 24 hours
  previews-->>v1: Address with a secret, stored as a hash
  frame->>previews: Open the address
  previews-->>frame: Reader's view of the current save, no-store
  loop Every 3 seconds while visible
    frame->>previews: Which revision?
    previews-->>frame: 10
  end
  frame->>previews: Reload, because it was 9
  previews-->>frame: Revision 10
```

```mermaid
erDiagram
  "user" {
    text id PK
    text role
  }
  agent_token {
    text id PK
    text userId FK
    text tokenHash UK
    json permissions
    int expiresAt
  }
  chart_publish {
    text chartId PK
    text publicId UK
    int version
    int published
    text fingerprint
    text publishedBy
    text publisherToken
  }
  chart_publish_version {
    text chartId PK
    int version PK
    text runtime
    json keys
    blob project
    text fingerprint
    int restoredFrom
  }
  publish_object {
    text key PK
    int bytes
    text cache
    text location
  }
  publish_journal {
    text key PK
    text action PK
    text location PK
    blob previous
  }
  chart_address {
    text chartId PK
    text publicId UK
  }
  chart_preview {
    text id PK
    text tokenHash UK
    text chartId
    text createdBy FK
    text tokenId FK
    int expiresAt
  }
  "user" ||--o{ agent_token : owns
  "user" ||--o{ chart_preview : makes
  agent_token |o..o{ chart_preview : "may make"
  chart_address ||--o| chart_publish : "becomes"
  chart_publish ||--o{ chart_publish_version : keeps
  chart_publish_version ||..o{ publish_object : lists
  publish_object ||..o{ publish_journal : "can undo"

  %%@relay 1
  %%@view studio.db
```

```mermaid
flowchart LR
  loader[Loader] --> stable[Stable page]
  manifest[embed.json] --> stable
  images[Pictures]
  stable --> parts[Version files]
  stable --> runtime[Runtime]
  stable --> fonts[Fonts]
  version[Version page] --> parts
  version --> runtime
  version --> fonts

  %%@relay 1
  %%@view studio.bucket
  %%@subtitle stable "c/ID/, an hour"
  %%@subtitle loader "embed/v1.js, an hour"
  %%@subtitle manifest "c/ID/, an hour"
  %%@subtitle images "c/ID/, light and dark"
  %%@subtitle version "c/ID/v/4/, a day"
  %%@subtitle parts "Own fonts, CSV, a day"
  %%@subtitle runtime "runtime/HASH/, a year"
  %%@subtitle fonts "fonts/HASH, a year"
```

```mermaid
sequenceDiagram
  %%@relay 1
  %%@view studio.page
  participant page as Article
  participant loader as Loader
  participant frame as Chart frame
  participant bucket as Public files
  page->>page: Show picture and alt text at the right height
  page->>loader: Start
  loader->>page: Is the page light or dark?
  loader->>frame: Add when near the reader, theme=dark
  frame->>bucket: Page, runtime, fonts
  frame->>frame: Draw
  frame->>loader: Height, state drawn
  loader->>page: Swap picture for chart
  opt The reader uses the page's switch
    page->>loader: Now light
    loader->>frame: Theme, light
    frame->>frame: Redraw
  end
  opt The page is printed
    loader->>page: Show the picture
  end
```

```mermaid
flowchart LR
  agent[Agent] --> stdio[MCP stdio]
  stdio --> where{Is it a file?}
  where -->|no| remote[Forward with token]
  where -->|yes| local[Local server]
  data[(Data)] --> stdio
  creds[(Credentials)] --> remote
  remote --> server[Studio server]
  remote --> link@{ shape: doc, label: "Link file" }
  local --> file@{ shape: doc, label: "Chart file" }

  %%@relay 1
  %%@view studio.command
  %%@subtitle where "Or no server set"
  %%@subtitle local "Phase 1"
  %%@subtitle remote "Phase 2"
  %%@subtitle creds "Never in the repository"
```

The times are how long the edge keeps each file when purging is set up. Browsers keep the hour-long ones for a minute.

The stable page is a copy of the newest version's page. It points at that version's own files, so replacing one small page moves every reader.

## A chart's life

Saving never changes what readers see. Only Publish, Republish, Restore and Unpublish do. A restore leaves the draft alone, so the draft then counts as a change that is waiting.

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Live : publish
  Live --> Waiting : save a change
  Waiting --> Live : republish
  Waiting --> Live : undo the change
  Live --> Waiting : restore an older version
  Live --> Down : unpublish
  Waiting --> Down : unpublish
  Down --> Live : publish again
  Draft --> [*] : delete

  %%@relay 1
  %%@view life "A chart's life"
```

A live chart can't be deleted until it is unpublished. An agent with `publish` can publish, republish and publish again. If a person's changes are waiting, it has to name them. Restore and unpublish need a person.

## Two people publish at once

The writer takes one at a time, and each request says which version it expects.

```mermaid
sequenceDiagram
  %%@relay 1
  %%@view race "Two people publish at once"
  participant ana as Ana
  participant publisher as Publisher
  participant agent as Agent
  ana->>publisher: Republish, expect version 3
  agent->>publisher: Publish, expect version 3
  publisher->>publisher: Ana's first
  publisher-->>ana: Version 4 is live
  publisher-->>agent: Refused, version 4 is live now
  agent->>publisher: Read the chart again
  publisher-->>agent: Revision 10, version 4
```

## Where it runs

This is the project's own installation. A desk can run the same server with files on its disk and no CDN.

```mermaid
flowchart TB
  members[Members and agents] --> worker[Edge router]
  worker --> static[Editor files]
  worker --> tunnel[Tunnel] --> box[Studio]
  box --> disk[(Data volume)]
  box --> r2[(R2 bucket)]
  box --> backup[(Backup copy)]
  readers[Readers] --> cdn[CDN cache] --> r2

  %%@relay 1
  %%@view hosting "Where it runs"
  %%@kind members external
  %%@kind readers external
  %%@subtitle worker "studio.steamfield.io"
  %%@subtitle cdn "cdn.steamfield.io"
  %%@subtitle box "prod-local, 2 GB limit"
  %%@subtitle disk "Charts and server.db"
  %%@subtitle backup "Another place, daily"
  %%@step normal "Members work through the tunnel. Readers never do"
  %%@send members -> worker
  %%@send readers -> cdn
  %%@then
  %%@send worker -> tunnel
  %%@send cdn -> r2 "Cache miss"
  %%@then
  %%@send tunnel -> box
  %%@step down "The box stops. Editing stops, and every published chart still loads"
  %%@state box failed "Stopped"
  %%@send readers -> cdn
  %%@then
  %%@send cdn -> r2 "Cache miss"
```

## What fails, and what readers see

| Down | Authors and agents | Readers |
| --- | --- | --- |
| The Studio container | Can't edit, preview or publish | Nothing changes |
| The tunnel or edge router | The same | Nothing changes |
| The bucket, during a publish | "Not published", and the undo journal restores the old files on the next try | Usually nothing. If the undo is also blocked, stable files can be from two versions until it runs, with the page itself written last |
| The purge service | "Some readers may see version 3 until 15:02". Retried every minute | The old version for up to an hour |
| The CDN | Publish works | The article's text, titles and alt text, without charts |
| The site's scheduled refresh | Nothing | The current chart, with the page's older title and alt text |
| The database | Restore from the daily backup. Public ids are in it, so losing it breaks the link between a chart and its address | Nothing changes |
