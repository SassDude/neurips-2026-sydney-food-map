/* eslint-disable */
/**
 * Standard Convex generated API types (auto-refreshed on `npx convex dev`).
 */
import type {
  ApiFromModules,
  FilterApi,
  FunctionReference
} from "convex/server";
import type * as auth from "../auth.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as meetups from "../meetups.js";
import type * as refreshActions from "../refreshActions.js";
import type * as saved from "../saved.js";
import type * as social from "../social.js";
import type * as venues from "../venues.js";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  crons: typeof crons;
  http: typeof http;
  meetups: typeof meetups;
  refreshActions: typeof refreshActions;
  saved: typeof saved;
  social: typeof social;
  venues: typeof venues;
}>;

export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
