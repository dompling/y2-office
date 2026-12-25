export type CurrentStatus="discussing"|"concluded"|"boss_doing";
export type TaskBoardPriority="low"|"normal"|"high"|"urgent";
type TaskBoardSource={id:number;title:string;priority:TaskBoardPriority;status:CurrentStatus|"done"};
export interface TaskBoardRow {id:number;title:string;priority:TaskBoardPriority;status:CurrentStatus}
/** Exact original GLB mesh/material binding, declared by a map plugin. */
export interface TaskBoardSurface {floor:number;meshName:string;material:string}
const order:Record<CurrentStatus,number>={boss_doing:0,discussing:1,concluded:2};
/** Project only fields actually present in getOffice.tasks. Its current
 * response has no assigneeId; never invent an owner from the status. */
export function currentTaskBoardRows(tasks:readonly TaskBoardSource[]):TaskBoardRow[]{
 return tasks.filter((t):t is TaskBoardSource&{status:CurrentStatus}=>t.status!=="done")
  .map(({id,title,status,priority})=>({id,title,status,priority}))
  .sort((a,b)=>order[a.status]-order[b.status]||b.id-a.id);
}
