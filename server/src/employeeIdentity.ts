import type { Ctx } from "@hatch/space-sdk";

// The four shared employees, matched by the Muse ID the runtime verified.
const EMPLOYEE_MEMBER_BY_MUSE_ID: Record<string, string> = {
  muse1lffwxnmnxae0025dk8z2wqjlzzff9kpfhv9rurfuhzprf3vdd3kqewq8mj: "Ziggy",
  muse1m5c7ckyxd3p6sdtwjjuk4smhats4vut54nlza5lvx983ldv9qxuqhaycva: "多啦A",
  muse1s9jhmk3jh6mchgadluls62mt3ezwpdh6flnc2m5vggp032c87jesx850da: "恒恒的 Muse",
  muse1swpz8hlq3xxj55xh44u6l899apr84jps39pryt0dtce8pxd23xsqtshqpr: "Hana",
};

// Reverse lookup so the meeting-call message can name each employee's
// exact Muse Network connection instead of leaving the boss agent to
// guess which connection is who.
export const EMPLOYEE_MUSE_ID_BY_MEMBER: Record<string, string> = Object.fromEntries(
  Object.entries(EMPLOYEE_MEMBER_BY_MUSE_ID).map(([museId, name]) => [name, museId]),
);

type EmployeeIdentity = { museId: string; memberName: string | null };

export function employeeIdentity(ctx: Ctx): EmployeeIdentity | null {
  const viewer = ctx.viewer;
  if (!viewer || viewer.isOwner) return null;
  let museId: string | undefined;
  let role: string | undefined;
  if (viewer.source === "peer") {
    museId = viewer.museId;
    role = viewer.role;
  } else if (viewer.source === "local" && viewer.onBehalfOf) {
    museId = viewer.onBehalfOf.museId;
    role = viewer.onBehalfOf.role;
  }
  if (!museId || (role !== "use" && role !== "edit")) return null;
  return { museId, memberName: Object.hasOwn(EMPLOYEE_MEMBER_BY_MUSE_ID,museId) ? EMPLOYEE_MEMBER_BY_MUSE_ID[museId]??null : null };
}

export function linkedMuseId(name:string):string|undefined {
  return Object.hasOwn(EMPLOYEE_MUSE_ID_BY_MEMBER,name)?EMPLOYEE_MUSE_ID_BY_MEMBER[name]:undefined;
}

// chat.send_message addresses a connection conversation by its chat ID,
// not by the employee Muse ID used for identity verification. Keep both:
// Muse ID proves who replied; connection ID is where dispatch must go.
export const EMPLOYEE_CONNECTION_ID_BY_MEMBER: Record<string, string> = {
  "多啦A": "57bd1cd4-9d79-46f8-8d9e-260149a9b71a",
  Hana: "6731a4c1-efd2-4951-b3b9-637e4f64b696",
  Ziggy: "69b9ffc9-5f43-4239-a840-88b6ac3effa7",
  "恒恒的 Muse": "67c4ef43-e3db-4aa7-8a02-de34c7463975",
};

export function linkedConnectionId(name:string):string|undefined {
  return Object.hasOwn(EMPLOYEE_CONNECTION_ID_BY_MEMBER,name)?EMPLOYEE_CONNECTION_ID_BY_MEMBER[name]:undefined;
}
