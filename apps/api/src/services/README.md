# Storage

Chart persistence uses `ChartStore` from `@openstudio/library/types`.
The chart routes receive a store through `AppOptions.store`.
The memory implementation is `@openstudio/library/memory-store`; the file
implementation lives in [../file-store/](../file-store/).
