// The signed-in role, handed down to every hub screen (accountRole.ts says what each role may do).
// A screen asks `useCan("delete-spaces")` and leaves the control out when the answer is no.
// The default is the owner — the demo and the tests have no sign-in and may do everything.
import { createContext, useContext } from "react";
import { can, type Ability, type AccountRole } from "./accountRole";

export const RoleContext = createContext<AccountRole>("owner");

export function useCan(what: Ability): boolean {
  return can(useContext(RoleContext), what);
}
