/** The client accepts a reply only from an exact, authenticated server receipt.
 * An old cached server response, relay acknowledgement or late callback is not
 * an employee message. Transport cancel is best-effort; the server expiry is
 * authoritative and the local session always ignores late replies. */
export interface EncounterInput {
  memberId:number;message:string;history:{from:"boss"|"member";text:string}[];
  sceneName?:string;sceneBackground?:string;controlledName?:string;
}
type RequestKey={memberId:number;requestId:string;receiptId:string};
type CancellationKey=Omit<RequestKey,"receiptId">&{receiptId?:string};
export interface EncounterTransport {
  start:(args:EncounterInput&{requestId:string})=>Promise<unknown>;
  receipt:(key:RequestKey)=>Promise<unknown>;
  cancel:(key:CancellationKey)=>Promise<unknown>;
}
export interface VerifiedEncounterReply {
  reply:string;relayed:true;memberName:string;identityVerified:true;
}
const isRecord=(v:unknown):v is Record<string,unknown>=>typeof v==="object"&&v!==null;
const message=(v:unknown,fallback:string)=>typeof v==="string"&&v.trim()?v:fallback;
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function awaitVerifiedEncounter(
  input:EncounterInput,transport:EncounterTransport,signal?:AbortSignal,
  timing:{pollMs:number;timeoutMs:number}={pollMs:1500,timeoutMs:125_000},
):Promise<VerifiedEncounterReply>{
  if(signal?.aborted)throw new Error("本次对话已取消。");
  const key:CancellationKey={memberId:input.memberId,requestId:crypto.randomUUID()};
  let stopped=false;
  const cancel=()=>{try{void transport.cancel(key).catch(()=>{});}catch{}};
  let interrupt!: (reason:Error)=>void;
  const stoppedPromise=new Promise<never>((_,reject)=>{interrupt=reject;});
  const onAbort=()=>interrupt(new Error("本次对话已取消。"));
  const deadline=setTimeout(()=>interrupt(new Error("等待本人回执超时；未收到可核验回复。")),timing.timeoutMs);
  signal?.addEventListener("abort",onAbort,{once:true});
  const wait=<T>(p:Promise<T>)=>Promise.race([p,stoppedPromise]);
  try{
    const start=transport.start({...input,requestId:key.requestId});
    // Closing before the network request returns may cancel an absent slot;
    // cancel the same ID once more when that pending creation actually settles.
    void start.then(result=>{if(stopped){if(isRecord(result)&&result.requestId===key.requestId&&uuid(result.receiptId))key.receiptId=result.receiptId;cancel();}},()=>{if(stopped)cancel();});
    const initial=await wait(start);
    if(signal?.aborted)throw new Error("本次对话已取消。");
    if(!isRecord(initial)||initial.requestId!==key.requestId||initial.status!=="waiting"||
      initial.reply!==""||initial.relayed!==false||!uuid(initial.receiptId)||typeof initial.memberName!=="string"||!initial.memberName||
      typeof initial.expiresAt!=="number"||!Number.isFinite(initial.expiresAt)||initial.expiresAt<=0)
      throw new Error("当前服务未提供可信身份回执，请更新或检查真实连接。");
    key.receiptId=initial.receiptId;
    const exactKey:RequestKey={...key,receiptId:initial.receiptId};
    for(;;){
      const receipt=await wait(transport.receipt(exactKey));
      if(signal?.aborted)throw new Error("本次对话已取消。");
      if(!isRecord(receipt)||receipt.requestId!==key.requestId||receipt.receiptId!==exactKey.receiptId||receipt.memberId!==input.memberId)
        throw new Error("收到不匹配的回执，已拒绝显示回复。");
      if(receipt.status==="failed"||receipt.status==="cancelled")
        throw new Error(message(receipt.reason,"真实连接不可用，未收到本人回复。"));
      if(receipt.memberName!==initial.memberName||receipt.expiresAt!==initial.expiresAt)
        throw new Error("回执身份或有效期不一致，已拒绝显示回复。");
      if(receipt.status==="received"){
        if(receipt.identityVerified!==true||typeof receipt.reply!=="string"||!receipt.reply.trim()||typeof receipt.receivedAt!=="number"||!Number.isFinite(receipt.receivedAt)||receipt.receivedAt<=0||receipt.receivedAt>=initial.expiresAt||Date.now()>=initial.expiresAt)
          throw new Error("回复未通过本人身份核验，已拒绝显示。");
        return {reply:receipt.reply,relayed:true,memberName:initial.memberName,identityVerified:true};
      }
      if(receipt.status!=="waiting"||receipt.reply!==""||receipt.identityVerified!==false)
        throw new Error("回执状态无效，已拒绝显示回复。");
      let timer:ReturnType<typeof setTimeout>|undefined;
      try{await wait(new Promise<void>(resolve=>{timer=setTimeout(resolve,timing.pollMs);}));}
      finally{if(timer!==undefined)clearTimeout(timer);}
    }
  }catch(error){
    stopped=true;cancel();
    throw error;
  }finally{
    clearTimeout(deadline);
    signal?.removeEventListener("abort",onAbort);
  }
}
