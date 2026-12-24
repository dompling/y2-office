import type { AssetResource } from "../plugins/types";
/** Scene-object plugin descriptors: compiled data, not arbitrary remote JS.
 * Embedded scene furnishings are addressed through MapPackIndex; an
 * independent model resource can be loaded and unloaded with this plugin. */
export type TaskBadgeObject={kind:"task-badge";floor:number;x:number;y:number;z:number};
export type RecordPlayerObject={kind:"record-player";floor:number;x:number;y:number;z:number;yaw:number};
export type ModelObject={kind:"model";id:string;asset:AssetResource;floor:number;x:number;y:number;z:number;yaw?:number;scale?:number;hotspot?:string};
export type SceneObjectPlugin=TaskBadgeObject|RecordPlayerObject|ModelObject;
