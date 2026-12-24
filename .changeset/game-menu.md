---
'@loidolt/theme-svelte': minor
'@loidolt/theme-styles': minor
---

Pages can open inside an `IslandWorld`: pass one as `reading`, and it gets a window beside the place it
belongs to, with tabs for the other places on that island. The model next to it can be taken in hand and
turned. A `Hero` in such a window is a plain heading.

Add `GameMenu`, the one menu of a full-screen page without a header. It works without scripts.

Things in an `IslandWorld` can say how large they really are with `size`, in metres. Large ones stand on the
floor and small ones on the workbench.

An `AppShell` without a header gives the first row to its content.
