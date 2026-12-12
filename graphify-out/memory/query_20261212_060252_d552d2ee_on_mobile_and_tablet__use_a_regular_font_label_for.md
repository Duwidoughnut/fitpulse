---
type: "query"
date: "2026-12-12T06:02:52.053258+00:00"
question: "on mobile and tablet, use a regular font label for nav bar and not bold"
contributor: "graphify"
outcome: "useful"
source_nodes: ["BottomNav()", "MobileLayout()", "DashboardShell()"]
---

# Q: on mobile and tablet, use a regular font label for nav bar and not bold

## Answer

Expanded via graph vocabulary: bottom nav mobile layout dashboard shell. Graph identified BottomNav.jsx, MobileLayout.jsx and DashboardShell.jsx. Source inspection found mobile bottom navigation at weight 800 and tablet sidebar at 500. Changed mobile.css bottom navigation weight to 400 and added a 400 override to the existing 768-1023px media query in admin-layout.css. Desktop remains 500. Production build passed.

## Outcome

- Signal: useful

## Source Nodes

- BottomNav()
- MobileLayout()
- DashboardShell()