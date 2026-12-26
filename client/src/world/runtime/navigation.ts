import type { OfficeMapPlugin } from "../../maps/types";
import { FloorBoundsIndex } from "../../engine/navigationIndex";
import { stairBlockedOnFloor } from "../../engine/navigationSurface";

// A compiled parcel need not have a GLB, roster or office stations.
export type NavigationInput = Pick<OfficeMapPlugin,
  "bounds"|"colliders"|"circles"|"bodyRadius"|"navRadius"|"wallClearance"|"walkArea"|"stair">;
type Pt = [number,number];

export function createNavigation(mapPlugin: Readonly<NavigationInput>, measured=false) {
  const BODY_R = mapPlugin.bodyRadius ?? 0.2;
  const NAV_R = mapPlugin.navRadius ?? 0.27;
  // Conservative broad phase: exact legacy checks below decide every
  // wall, seat and circle collision.
  const rectIndex=new FloorBoundsIndex(mapPlugin.colliders,o=>{
    const c=Math.max(0,o.clearance??0);return {floor:o.floor,x0:o.x0-c,x1:o.x1+c,z0:o.z0-c,z1:o.z1+c};
  },1.5,measured);
  const circleIndex=new FloorBoundsIndex(mapPlugin.circles,c=>({floor:c.floor,x0:c.x-c.r,x1:c.x+c.r,z0:c.z-c.r,z1:c.z+c.r}),1.5,measured);
  const free = (floor: number, x: number, z: number, r = BODY_R, ignore: Pt[] = []) => {
    const b = mapPlugin.bounds;
    const inset = Math.max(0.18, r * 0.75,mapPlugin.wallClearance??0);
    if (x < b.x0 + inset || x > b.x1 - inset || z < b.z0 + inset || z > b.z1 - inset)
      return false;
    const wa = mapPlugin.walkArea;
    if (wa && floor === 0) {
      const q = 0.18;
      const inDisc = Math.hypot(x, z) < wa.radius - 0.1;
      const d = wa.dock;
      const inDock = d ? x > d[0] + q && x < d[2] - q && z > d[1] && z < d[3] - q : false;
      if (!inDisc && !inDock) return false;
    }
    // The stair ramp is traversed on its centreline (nav) or via
    // groundFor (manual control), never as flat floor.
    if (mapPlugin.stair&&stairBlockedOnFloor(mapPlugin.stair,floor,x,z)) return false;
    for (const o of rectIndex.query(floor,x,z,r)) {
      if (o.floor !== floor) continue;
      const rr=Math.max(r,o.clearance??0);
      if (!(x > o.x0 - rr && x < o.x1 + rr && z > o.z0 - rr && z < o.z1 + rr)) continue;
      if (o.seat) {
        // Only endpoints actually near this seat count: a start
        // station on another floor can share the same XZ footprint
        // and must not shrink the sit-down exemption.
        const pts = ignore.filter(
          (p) =>
            p[0] > o.x0 - 0.12 &&
            p[0] < o.x1 + 0.12 &&
            p[1] > o.z0 - 0.12 &&
            p[1] < o.z1 + 0.12 &&
            Math.hypot(x - p[0], z - p[1]) < 1.8,
        );
        const radius = 0.95;
        if (pts.some((p) => Math.hypot(x - p[0], z - p[1]) < radius)) continue;
      }
      return false;
    }
    for (const c of circleIndex.query(floor,x,z,r)) {
      if (c.floor !== floor) continue;
      if (Math.hypot(x - c.x, z - c.z) < c.r + r) return false;
    }
    return true;
  };
  return {bodyRadius:BODY_R,navRadius:NAV_R,rectIndex,circleIndex,free};
}
