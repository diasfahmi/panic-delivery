// The gameplay-side view of the city: collision + surface + area queries. Pure (no Three.js).
import { CollisionWorld } from './collision.js';
import { G, SURFACE, AREA_INFO } from './cityPlan.js';

export function createWorld(plan) {
  const collision = new CollisionWorld(plan.colliders, plan.SIZE);
  return {
    plan,
    collision,
    bumps: plan.bumps,
    potholes: plan.potholes,
    groundAt: plan.groundAt,
    surfaceAt: (x, z) => SURFACE[plan.groundAt(x, z)] || SURFACE[G.LOT],
    areaAt: (x, z) => AREA_INFO[plan.areaAt(x, z)],
  };
}
