import { createContext } from "react";

/** The signed-in user, so account pickers can leave out accounts other
 * members shared with the household (they are read-only for you). Null in
 * demo and local mode, where every account is yours. */
export const AccountViewerContext = createContext<string | null>(null);
