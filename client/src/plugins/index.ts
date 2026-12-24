import { MAP_PLUGINS } from "../maps";
import { PluginRegistry, type AssetPlugin } from "./types";
import { rigPlugin, rolePlugins } from "./characters";
import { portraitPlugin } from "./portraits";

/** Map packs own their embedded furnishings, PBR materials, collisions,
 * stations/zones and per-map procedural objects. The renderer mounts only
 * the active map. External uploads never become executable JS plugins. */
export const pluginRegistry = new PluginRegistry();
for (const map of MAP_PLUGINS) {
  pluginRegistry.register({
    id:map.id,kind:"map",version:1,label:map.name,
    assets:[map.modelAsset],
    dependencies:map.sceneObjects.map(o=>map.id+"/"+(o.kind==="model"?o.id:o.kind)),
    capabilities:["building", "furniture", "materials", "walkability", "hotspots", "camera"],
    credits:map.credits.map(c=>c.label),
  });
  for(const object of map.sceneObjects) {
    const plugin:AssetPlugin={id:map.id+"/"+(object.kind==="model"?object.id:object.kind),kind:"scene-object",version:1,
      label:object.kind,assets:object.kind==="model"?[object.asset]:[],capabilities:[object.kind==="model"?"model":"procedural", "map-scoped"],credits:["Y2 original"]};
    pluginRegistry.register(plugin);
  }
}
pluginRegistry.register(rigPlugin);
for(const role of rolePlugins) pluginRegistry.register(role);

pluginRegistry.register(portraitPlugin);

pluginRegistry.validateDependencies();
