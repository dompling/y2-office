/** Axis-aligned footprint people walk around. */
export interface MapCollider {
  floor: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /**
   * Seat furniture (chair, sofa, desk bench): ignored only within ~0.9m
   * of the traveller's own start/destination so they can sit down and
   * get up, while everyone else routes around it.
   */
  seat?: boolean;
  label?: string;
  /** Extra body clearance for thin tall partitions. */
  clearance?:number;
}

export interface MapCircleCollider {
  floor: number;
  x: number;
  z: number;
  r: number;
  seat?: boolean;
  label?: string;
}

/**
 * Straight stair ramp between floor 0 and floor 1: walking from
 * (centerX, zBottom) to (centerX, zTop) climbs one floorHeight.
 * Entry is only possible at the two landings (side edges are guarded).
 */
export interface MapStair {
  x0: number;
  x1: number;
  centerX: number;
  zBottom: number;
  zTop: number;
  /** Physical number of steps and character half-width clearance. */
  treads?:number;
  railClearance?:number;
  tailLift?:number;
  /** Optional authored source for click selection of tread/riser, not rail. */
  pickTreads?: {group:string;materialPrefixes:readonly string[]};
}

/** Bounded, measured horizontal ground patches (metres, single outdoor
 * floor only). Distinct visible plank top/base levels and gaps; they never
 * broaden the authored walkArea or static colliders. */
export interface MapWalkSupport {
  x0:number;x1:number;z0:number;z1:number;y:number;
  /** Real sanitized ancestor of supplied GLB ground meshes. */
  sourceName:string;
  sourceMeshPrefixes:readonly string[];
}
export interface NavigationInput{
  bounds:{x0:number;x1:number;z0:number;z1:number};
  colliders:MapCollider[];
  circles:MapCircleCollider[];
  bodyRadius?:number;
  navRadius?:number;
  wallClearance?:number;
  walkArea?:{radius:number;dock?:[number,number,number,number]};
  stair?:MapStair;
}
export type ExpansionValidationBase=NavigationInput&{id:string;floors:number;floorHeight:number};
