import { createContext, useContext } from "react";
import type { Role } from "./mock";
export const RoleContext = createContext<{ role: Role }>({ role: "OWNER" });
export const useRole = () => useContext(RoleContext);
