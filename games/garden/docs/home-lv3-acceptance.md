# Main-island Lv3 acceptance

The [manor progression audit](../../../docs/garden-economy/manor-progression.md)
documents the DUET-158 route, the baseline inventory, and the candidate prices
and durations. All five new projects share the disabled release switch.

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

The [reserved model catalog](../../../assets/garden/manor-lv3/catalog.json)
lists the six future deliveries. Only an approved or in-game entry with a runtime
file under `games/garden/public/models/` activates a download. Unassigned mounts
use the Lv2 cottage shell or the procedural shore, dock and amenity geometry.
Existing draft binaries stay in the repository and these mounts do not request
them. DUET-18's existing guest cottage uses its own exterior and clear-footprint
rule.

Cottage art uses the existing home position and rotation. Pond shore art mounts
at the pond center. The boardwalk uses the local `BOARDWALK_MOUNT` transform. The three amenity models use the centers in `AMENITIES`. Preserve the existing protected
bounds and entry coordinates when replacing placeholders. Keep the pond as the
live basin for fish and water interactions.

## Scene review

Use the automatic overview and the home-only view at 1280×900 and 390×844.
Capture the final land before landscaping, the finished perimeter and the
lakeside boardwalk at noon and midnight. Use the cottage and pond presets for
close-ups. Check the three reserved plots in a completed manor and preview each
optional building. Keep baselines at the same camera and conditions. Store all
review captures in ignored `work/` and request independent visual review.
