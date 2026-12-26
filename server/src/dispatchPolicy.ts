// Never echo arbitrary agent output, addresses or credentials in task cards.
export function dispatchDiagnostic(reason: string): string {
  if (/权限|未授权|拒绝|forbidden|unauthorized|access denied|403|401/i.test(reason)) return "权限不足";
  if (/超时|timeout|timed out/i.test(reason)) return "请求超时";
  if (/网络|network|ECONN|ENOTFOUND/i.test(reason)) return "网络异常";
  if (/限流|429|rate limit/i.test(reason)) return "请求受限";
  if (/未加载|缺少.*工具|工具不可用|tool not found|unknown tool/i.test(reason)) return "工具不可用";
  return "原因未分类";
}

export function expectedMeetingAction(recipientCount: number) {
  return recipientCount > 0 ? "confirmMeetingCall" : "setConclusion";
}
