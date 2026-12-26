import type { OfficeMapPlugin, MapStation } from "../../maps/types";
import { studioId } from "../../maps/studioLayout";
import { supportedStationAction } from "../../engine/stationPose";

interface Resident {
  id:number;
  isBoss:boolean;
  status:string;
  kind:string;
  deskIndex:number;
}
interface Schedule {bossDeveloping:boolean;discussing:boolean}

// Preserve legacy identity and ordering. Never include player-only interactions
// in the NPC pool, even when a map provides no seated activities.
export function legacyStations(mapPlugin:Readonly<OfficeMapPlugin>) {
  const S = mapPlugin.stations;
  const ALL_STATIONS: MapStation[] = [
    mapPlugin.spawn,
    S.bossSeat,
    S.bossBoard,
    ...S.desks,
    ...S.meet,
    ...S.sofa,
    ...S.coffeeStools,
    S.coffeeBack,
    S.designSeat,
    ...S.wander,
  ];
  const playerStations=[...ALL_STATIONS,...(mapPlugin.interactionStations??[])];
  function homeStation(person: Resident): MapStation {
    if (person.isBoss) return S.bossSeat;
    if (person.kind === "design") return S.designSeat;
    if (person.kind === "coffee") {
      // Outdoor maps: 大宝 sips at the teahouse instead of typing
      // in mid-air on a beach stool.
      if (mapPlugin.walkArea) return S.coffeeBack;
      const stool = S.coffeeStools[0] ?? S.coffeeBack;
      return { ...stool, action: "type" as const };
    }
    return S.desks[person.deskIndex % Math.max(1, S.desks.length)] ?? S.desks[0] ?? mapPlugin.spawn;
  }
  function assign(people:readonly Resident[], flags:Schedule): Map<number, MapStation | null> {
    const map = new Map<number, MapStation | null>();
    const meeting = people.filter((p) => !p.isBoss && p.status === "meeting");
    const slacking = people.filter((p) => !p.isBoss && p.status === "slacking");
    for (const p of people) {
      if (p.isBoss) {
        map.set(p.id, flags.bossDeveloping ? S.bossSeat : flags.discussing ? (mapPlugin.id===studioId ? S.meet[6]! : S.bossBoard) : null);
        continue;
      }
      if (p.status === "meeting") {
        map.set(p.id, S.meet[meeting.indexOf(p) % Math.max(1, S.meet.length)] ?? null);
      } else if (p.status === "slacking") {
        // Only pin to a real seat/activity; stand-only leisure spots
        // mean scene-activity roaming, not freezing in place.
        const pool = [...S.sofa, ...S.coffeeStools, ...S.meet]
          .filter(st => supportedStationAction(mapPlugin.id, st.action, st) !== "stand");
        map.set(p.id, pool.length ? pool[slacking.indexOf(p) % pool.length] ?? null : null);
      } else if (p.status === "busy" || p.status === "offline") {
        // Scene-driven: stay only if home station has a real activity
        // (type/meet/rest/sip); a bare stand spot means free-roam.
        // Applies to every current and future map plugin.
        const home = homeStation(p);
        map.set(p.id, home.action === "stand" ? null : home);
      } else {
        map.set(p.id, null);
      }
    }
    return map;
  }
  return {stations:S,npc:ALL_STATIONS,player:playerStations,homeStation,assign};
}
