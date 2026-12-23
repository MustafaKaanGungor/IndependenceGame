# Game Design Document

## Overview

- **Subject:** The Turkish War of Independence, after the First World War.
- **Genre:** Map-based 4X-style strategy game.
- **Time model:** Real-time.
- **Start date:** May 1919, when Atatürk lands at Samsun. Starting province owners follow historical maps of that moment.
- **History:** The historical route has priority, with a little alternate history.
- **Freedom:** The game should be playable with many different strategies, including funny ones.

## Design Principles

- **Believability over realism:** Mechanics don't need to be extremely realistic, but they should be believable. This is how most Paradox games work.

## Game Phases

- **Before the parliament:** The early game. The player plays from a unit (Atatürk's group). To be designed first.
- **After founding the capital and parliament:** The player plays from a capital instead of a unit. This changes the mechanics the player uses; it is not a sudden change of how the game works. To be designed later.
- **Optional:** Founding the parliament and capital gives great bonuses, but is not required to move forward in the game.
- **What makes important steps possible:** Decisions and events (see Decisions and Events). The requirements for founding the parliament are to be decided.

## Player

- **Faction:** Fixed; the player cannot choose another faction.
- **Role:** The player plays as Atatürk.
- **Other characters (later, not a priority):** The player can play as different people, such as Kâzım Karabekir, and lead or start their own movement. Atatürk and the historical route come first.
- **Atatürk on the map:** He is a character who physically travels on the map.
- **Game over:** If Atatürk is captured or killed, the game ends.
- **Capital:** Later in the game Atatürk settles in a city and makes it the capital. The player picks the city.
- **Moving the capital:** The player can move the capital with enough resources and the support of the parliament. Based on history: when Greek forces came close to Ankara, moving the parliament east was considered.
- **Capital location (to do later):** Add more upsides and downsides for where the capital is.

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

## Control and Influence

- **Why:** The situation differs from most Paradox-style games. Invading forces, old Ottoman forces and smaller organisations fighting on both sides share the same land, and even villages hold different views.
- **Map painting:** Faction borders are painted by control over an area and influence in it, not by simple ownership.
- **When invaders leave:** The area they leave may turn to the Turkish defenders' side.
- **Spreading the word:** If word of the rebellion spreads enough, normally neutral areas can join it too.
- **Anatolia:** An influence struggle between Ottoman rule and Atatürk's new movement, fought by the player.
- **Istanbul's reaction:** The Istanbul government is not hostile at the start. It turns against Atatürk step by step as his movement grows. Exact steps to be decided.
- **Exact rules:** To be decided.

## Resources

- **Three resources:** People, weapons and supplies.
- **Supplies:** One resource that covers food, clothing, carts, tools and similar.
- **No money:** Like Hearts of Iron 4, the game has no money.
- **Stored in real places:** All three resources, people included, are stored in places on the map.
- **Delivery:** All three can be moved from place to place with delivery options.
- **Continuous flow:** Delivery is a continuous cycle, not separate units moving over the map.
- **Automatic balancing:** The game delivers by itself and tries to balance people, weapons and supplies between armies.
- **Priorities:** The player can set a priority for units or cities, so equipment doesn't pile up in far away cities and reaches the front lines. If there is a capital, it has the highest priority by default.
- **Supply view:** A map view that shows the delivery lines: lines linking each unit to its closest city, and lines between cities.
- **Breaking a line:** An enemy coming over a delivery line breaks it and gains some weapons/supplies.
- **Re-routing:** After some time, a broken line is re-established along a new safe route. This wait is also the cooldown for looting the same line again.
- **Cut-off units:** A unit without any delivery line receives nothing and can run out.
- **Turkish women (to do later):** The game should show the hardships of the Turkish women who carried weapons to the front line. For now, women are represented as leaders (see Units and Leaders).
- **Automated as much as possible:** A normal player may never need to look at storage and delivery. A player who wants to do something specific can see it and make their own choices.

## Units and Leaders

- **Every unit has a leader:** Each unit on the map has a leader and its own soldiers/people.
- **Who the leaders are:** A mix of real historical people and invented ones. Invented people can be added as development goes on.
- **Women leaders:** Women who fought in the war are among the leaders.
- **Loyalty:** Each leader has their own loyalty towards Atatürk.
- **Start of the game:** The player has a single group, led by Atatürk, with a few people under him. Exact number to be decided, based on how many came with him to Samsun.
- **Creating units:** As the game goes on, the player can create new units by choosing some soldiers and a leader. A leader is required.
- **Sub-units:** Commanders can have units under them, each with its own leader. For example, Kâzım Karabekir can have several units under his army.
- **Reference:** Hearts of Iron 4's army and army group mechanic, reduced to unit level.

### Unit loyalty

Every unit has a loyalty, including enemy units. A unit fights either with the player or against them; there is no "friendly" step in between.

| Loyalty | Who |
|---|---|
| **Joined** | Turkish unit controlled by the player |
| **Allied** | Turkish unit that is part of the movement, but not controlled by the player |
| **Independent** | Turkish unit fighting for its own cause, not influenced enough by the player yet. Attacks the player only if provoked |
| **Ottoman** | Turkish unit still following the Ottoman government's orders. The player can win it over |
| **Own country** | Foreign units are loyal to their country: a Greek army unit to Greece, a British army unit to Britain. A Greek rebel unit is also loyal to Greece |

## Armies and Independent Groups

- **No army at the start:** In the early years Atatürk leads the movement but has no army or soldiers of his own. Other rebels fight on their own, without orders from him.
- **Independent groups:** Armies and groups move and act on their own until they fully join Atatürk.
- **Allied but not controlled:** The player's faction (Atatürk's movement) can contain allied units that the player does not control.
- **Organised army:** Later in the game the player can establish an organised army, through a decision or an event.
- **Kâzım Karabekir:** Acts on his own until he meets Atatürk. Going east to win him over is an important early objective. Going too early fails: without enough influence, the player cannot convince him.

## Combat

- **Automatic battles:** Battles play out by themselves once enemy units meet. The player does not control the battle directly.
- **Beaten units:** A beaten unit retreats and can recover. It is destroyed only when it has no way out.
- **Leader death:** Leaders can die for good.
- **Leader injury:** Leaders can be injured. An injured leader keeps leading, but worse, until healed.

## Ending the Game

- **Peace treaty:** The game ends with a peace treaty that the player negotiates.
- **Losing:** The game is over if Atatürk is captured or killed (see Player).

## Decisions and Events

- **System:** A combination of decisions (what the player does) and events (what the world does). Not a focus tree.
- **Decision tree:** Shows the decisions the player made before and the ones they can make in the near future. The far future is not shown.
- **Tree layout:** Goes from left to right, like the technology/culture tree in Civilization 6, so it can keep growing longer. It also works as a timeline.
- **Closed paths:** Some decisions permanently close off others.

### Planned events

- **Western Thrace to Greece:** İskeçe, Gümülcine and Dedeağaç start under France. A later event gives them to Greece. To be written.

## Technology

- **Engine / rendering:** three.js
