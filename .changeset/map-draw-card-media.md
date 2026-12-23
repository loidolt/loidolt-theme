---
'@loidolt/theme-maps': minor
'@loidolt/theme-svelte': minor
'@loidolt/theme-styles': minor
---

Add `MapDraw` for drawing points, lines and areas on a map, a `media` slot on `Card` for a picture
across the top, and `DescriptionList` for facts as terms and values.

Fields in a row no longer stretch when one has a longer description, and buttons in a table's action
column keep their words whole on narrow screens. The maps README now loads MapLibre's worker with
`?url`: with Vite 6, `?worker&url` broke vector tiles and GeoJSON in production builds.
