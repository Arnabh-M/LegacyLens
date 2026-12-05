// Role homes (BUILD_PLAN 13.1, Phase 8; D-067): where each role starts. Pure; applied by useRoleHome.

import type { Wording } from "../../api/types";
import type { GroupBy, LensId } from "../../store/lens";
import type { Role } from "../../theme/labels";

/** How far the exploration map is opened on arrival. */
export type MapLevel = "areas" | "modules" | "programs";

export interface RoleHome {
  lens: LensId; // the lens the role starts on
  suggested: LensId; // the one marked "for you" in the lens bar
  map: MapLevel;
  groupBy: GroupBy; // Table, Matrix and Cards grouping
  wording: Wording; // explanations
  cypherOpen: boolean; // the query on the question card starts unfolded
  start: string; // "Starts on …", shown on the role picker and the role menu
}

export const HOME: Record<Role, RoleHome> = {
  business: {
    lens: "cards", suggested: "table", map: "areas", groupBy: "area", wording: "business", cypherOpen: false,
    start: "Knowledge cards of the business areas in plain words, the ranked table one click away",
  },
  architect: {
    lens: "graph", suggested: "matrix", map: "modules", groupBy: "cluster", wording: "business", cypherOpen: false,
    start: "The map opened to program groups, the dependency matrix one click away",
  },
  developer: {
    lens: "graph", suggested: "table", map: "programs", groupBy: "area", wording: "developer", cypherOpen: true,
    start: "The map at program level on the riskiest program, queries shown in full",
  },
};

export const homeOf = (role: Role | null): RoleHome => HOME[role ?? "architect"];
