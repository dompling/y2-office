import {expansionTools,expansionToolDefinitions,type ExpansionTool} from "./expansionAdapter";
/** Installed by the separate MCP host with its existing authenticated
 * owner-bound Space action transport. Do not grant filesystem, shell,
 * credentials, arbitrary RPC names, or approval authority to MCP clients.
 * The actual approval action deliberately is NOT in the MCP tool list. */
export type ExpansionActionTransport=(name:"expansionTool",args:{tool:ExpansionTool;argumentsJson:string})=>Promise<{resultJson:string}>;
export function createExpansionMcpBridge(callSpaceAction:ExpansionActionTransport){
 return {
  tools:expansionToolDefinitions,
  async invoke(name:string,args:unknown){
   if(!expansionTools.includes(name as ExpansionTool))throw Error("未知扩建MCP工具");
   if(!args||typeof args!=="object"||Array.isArray(args))throw Error("扩建MCP参数必须是对象");
   const argumentsJson=JSON.stringify(args);
   if(argumentsJson.length>20000)throw Error("扩建MCP参数超限");
   // The real Space action subsequently authenticates owner context and
   // validates strict schemas, preview receipt and CAS. A tool caller
   // cannot pass any owner flags, approval booleans, or transport target.
   const result=await callSpaceAction("expansionTool",{tool:name as ExpansionTool,argumentsJson});
   if(typeof result.resultJson!=="string"||result.resultJson.length>150000)throw Error("扩建MCP响应无效");
   return JSON.parse(result.resultJson) as unknown;
  },
 };
}
