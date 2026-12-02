# Main-island Lv3 acceptance

The [manor progression audit](../../../docs/garden-economy/manor-progression.md)
documents the DUET-158 route and the approved prices and durations. Final land,
landscaping and all three optional facilities (fountain, woodshop and
observatory) are open to ordinary gardens.

## Progression review

Use an operator-created test garden with two players. The final land setup
preset prepares Lv2 and both workshops. Use the construction panel to place one
stone per member and donate in batches. Capture the opening ceremony and a
partially supplied site. Finish final land, verify the earned tier stays at Lv2,
then complete landscaping and check the single final celebration. Both players
should see the two milestones in notices and in the expansion album.

The final-land, completed-landscape and optional-buildings presets prepare
those views directly. Use a fresh test garden if the current garden has moved
past the state needed for a comparison. Existing objects stay where players
placed them. Occupied optional plots require clearance before starting work.

## Art mounts

The [model catalog](../../../assets/garden/manor-lv3/catalog.json) records the
supplied manor models. Upgraded cottages reuse the existing entrance threshold.
The guest cottage has its own exterior and appears when its footprint is clear.

The live basin, shoreline, dock and boardwalk follow the pond contour selected
for the garden. An occupied new bank uses a smaller contour to preserve placed
objects. At Lv3, check the waterfall and the rowboat at the boardwalk. The boat
has a procedural fallback while its model loads.

The observatory is drawn only on its plot, once it is built. Its 818 KB
compressed model is an accepted size exception. The scene and the rules share
the cottage position (`cottageShift`), pond center (`pondCenter`), flower beds
(`plotPlace`) and lawn furniture (`manorGroundProps`). The cottage keeps its
earlier position while saved objects occupy the new one, and furniture steps
aside for anything players place.

Flower beds move to the flower islet when landscaping is complete, not when the
final land is. Gardens with a farm then also get the garden islet, joined to the
farm by a bridge. It is derived from progress and never saved.

Check both mainland bridges at Lv2 and Lv3, and the farm-to-garden bridge at Lv3. Their mainland ends follow the
expanded lawn, and the far ends follow the farm and flower islet. Verify that
the deck is visible over open air and that the dog can reach both landings.
Saved decorations and flower beds should stay registered to their islands.

## Scene review

Use the automatic overview and the home-only view at 1280×900.
Capture the final land before landscaping, the finished perimeter and the
lakeside boardwalk at noon and midnight. Use the cottage and pond presets for
close-ups. Check the three reserved plots in a completed manor and preview each
optional building. Keep baselines at the same camera and conditions. Store all
review captures in ignored `work/` and request independent visual review.
