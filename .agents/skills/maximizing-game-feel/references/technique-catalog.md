# Optional presentation techniques for tank combat

## Particles and trails

- Use dust for tracks and sudden stops; sparks or fragments for hits, wall bounces, destruction, and spawn; glints for rewards.
- Use color and density to distinguish gentle motion, danger, and reward.
- Give afterimages only to fast movement where the trail clarifies a trajectory. Trails on slow objects read as smears.
- Cap simultaneous particles and trail samples, especially on mobile or Web export.

## Easing and secondary motion

- Use ease-out for arrivals, ease-in for departures, and bounded overshoot for snap.
- Add readable anticipation before important actions and follow-through afterward.
- Let dependent visual parts lag slightly to imply connected mass.
- Telegraph enemy attacks before they become dangerous; let defeats settle instead of snapping.

## Hit flash

- Flash a damaged visual to a bright tint for roughly 1–3 frames and restore it fully.
- Keep flashes short enough to preserve the hazard silhouette; prevent repeated hits from producing unreadable strobing.

## Camera response

- Prefer a directional kick opposite impact or along firing direction over random jitter.
- Decay displacement to zero quickly; reserve the largest response for rare events.
- Cap displacement so the player and hazards remain spatially legible during precision play.

## Visual recoil

- Push a struck visual along the hit direction and give the attacker a smaller opposite recoil.
- Add a short weapon kick when firing when it supports the register.
- Keep the simulation and collision bounds unchanged.
- Use less visual displacement for heavier movable objects; fixed obstacles should answer through flash, particles, or camera response.
