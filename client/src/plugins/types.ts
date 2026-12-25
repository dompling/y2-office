/**
 * Trusted, compiled plugin manifests. Runtime data is declarative; registering
 * a plugin never evaluates downloaded code or inserts arbitrary HTML.
 */
export type ResourceKind = "glb" | "texture";
/** In-process provenance; declarative JSON cannot set this Symbol. */
export const compiledAsset = Symbol("compiled bundle import");
export interface AssetResource {
  readonly [compiledAsset]?: true;
  id: string;
  version: number;
  kind: ResourceKind;
  /** Bundler-owned URL or validated same-origin declarative URL. */
  url: string;
  /** Per-resource transfer and expanded-data budgets. */
  maxTransferBytes: number;
  maxDecodedBytes: number;
  required: boolean;
  /** Optional for compiled v1 resources; mandatory decoded-byte SHA-256 for content-pack v2. */
  sha256?: string;
}
export type PluginKind = "map" | "character" | "scene-object" | "portrait";
export interface PluginDependencyVersion {id:string;minVersion:number;maxVersion:number}
export interface AssetPlugin {
  id: string;
  version: number;
  kind: PluginKind;
  label: string;
  capabilities: readonly string[];
  dependencies?: readonly string[];
  dependencyVersions?:readonly PluginDependencyVersion[];
  contentContract?:{schemaVersion:2;engineMin:number;engineMax:number;requiredCapabilities:readonly string[]};
  assets: readonly AssetResource[];
  credits: readonly string[];
}
export const MiB = 1024 * 1024;
export function glbResource(id: string, url: string, maxTransferBytes: number,
  maxDecodedBytes: number, required = true): AssetResource {
  return { id, version: 1, kind: "glb", url, maxTransferBytes, maxDecodedBytes, required, [compiledAsset]: true };
}
export function textureResource(id: string, url: string, required=true): AssetResource {
  return { id, version: 1, kind: "texture", url, maxTransferBytes: MiB, maxDecodedBytes: MiB, required, [compiledAsset]: true };
}
export class PluginRegistry {
  private readonly plugins = new Map<string, AssetPlugin>();
  private readonly assets = new Map<string, AssetResource>();
  register(plugin: AssetPlugin) {
    if (!plugin.id || !Number.isInteger(plugin.version) || plugin.version < 1 ||
        this.plugins.has(plugin.id)) throw new Error("Invalid/duplicate plugin: " + plugin.id);
    const ranges=plugin.dependencyVersions??[];
    if(new Set(ranges.map(r=>r.id)).size!==ranges.length||ranges.some(r=>!plugin.dependencies?.includes(r.id)||
      !Number.isSafeInteger(r.minVersion)||!Number.isSafeInteger(r.maxVersion)||r.minVersion<1||r.maxVersion<r.minVersion))
      throw new Error("Invalid plugin dependency versions: "+plugin.id);
    const local = new Set<string>();
    for (const asset of plugin.assets) {
      if (!asset.id || !asset.url || !Number.isInteger(asset.version) || asset.version < 1 ||
          !Number.isFinite(asset.maxTransferBytes) || asset.maxTransferBytes <= 0 ||
          !Number.isFinite(asset.maxDecodedBytes) || asset.maxDecodedBytes <= 0 ||
          (asset.sha256!==undefined&&!/^[0-9a-f]{64}$/.test(asset.sha256)) ||
          local.has(asset.id) || this.assets.has(asset.id)) {
        throw new Error("Invalid/duplicate resource: " + asset.id);
      }
      local.add(asset.id);
    }
    this.plugins.set(plugin.id, plugin);
    for (const asset of plugin.assets) this.assets.set(asset.id, asset);
  }
  validateDependencies() {
    const visiting=new Set<string>(),done=new Set<string>();
    const visit=(id:string)=>{
      if(done.has(id))return;
      if(visiting.has(id))throw new Error("Cyclic plugin dependency: "+id);
      const plugin=this.plugins.get(id);
      if(!plugin)throw new Error("Missing plugin dependency: "+id);
      visiting.add(id);
      for(const dep of plugin.dependencies??[])visit(dep);
      for(const range of plugin.dependencyVersions??[]){
        const actual=this.plugins.get(range.id);
        if(!actual||actual.version<range.minVersion||actual.version>range.maxVersion)
          throw new Error("Incompatible plugin dependency version: "+id+" -> "+range.id);
      }
      visiting.delete(id);done.add(id);
    };
    for(const id of this.plugins.keys())visit(id);
  }
  get(id: string): AssetPlugin | undefined { return this.plugins.get(id); }
  resource(id: string): AssetResource | undefined { return this.assets.get(id); }
  list(kind?: PluginKind): readonly AssetPlugin[] {
    return Array.from(this.plugins.values()).filter(p => !kind || p.kind === kind);
  }
  /** Only the owner of an unloaded plugin should unregister it; active scenes
   * close their AssetSession first so in-flight requests cannot attach later. */
  unregister(id: string) {
    const plugin = this.plugins.get(id);
    if (!plugin) return;
    if([...this.plugins.values()].some(p=>p.dependencies?.includes(id)))throw new Error("Plugin still required: "+id);
    for (const a of plugin.assets) this.assets.delete(a.id);
    this.plugins.delete(id);
  }
}
