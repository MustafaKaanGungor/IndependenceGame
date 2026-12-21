# Game Design Document

## Overview

- **Subject:** The Turkish War of Independence, after the First World War.
- **Genre:** Map-based 4X-style strategy game.
- **Time model:** Real-time.
- **Start date:** May 1919, when Atatürk lands at Samsun. Starting province owners follow historical maps of that moment.

## Player

- **Faction:** Fixed; the player cannot choose another faction.
- **Role:** The player plays as Atatürk.

## Map

- **Extent:** Wider region: Anatolia and Thrace, all of Greece, the Caucasus, the Aegean islands, Syria, Iraq, Palestine and Transjordan.
- **Outside the play area:** Iran, Bulgaria and the other Balkan countries are not playable, but they are shown on the map with their names.
- **Structure:** Divided into provinces/regions that are owned and fought over.
- **Province shapes:** Follow today's real province borders; big real provinces are split into several game provinces.
- **Province count:** To be decided later, once the map can be seen in practice. First try was ~100; now trying about double that.
- **Labels:** Province names show only when zoomed in close. Zoomed out, only important places are named (which places: to be decided).
- **Map features:** Affect gameplay. What each feature does exactly is to be defined.
  - **Natural:** rivers, mountains & passes, terrain types, seas & coastline.
  - **Man-made:** railways, roads, ports, cities.
  - **Other:** telegraph lines, resources, fortifications.
- **Factions on the map:** Provinces are coloured by the faction that owns them. Faction names are printed on the map like country names.
- **Look:** 2D, classical map look. No 3D models.

## Technology

- **Engine / rendering:** three.js
