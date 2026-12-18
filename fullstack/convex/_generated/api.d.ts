/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as authHelpers from "../authHelpers.js";
import type * as crons from "../crons.js";
import type * as groupTweetActions from "../groupTweetActions.js";
import type * as groupTweetFormat from "../groupTweetFormat.js";
import type * as groupTweets from "../groupTweets.js";
import type * as http from "../http.js";
import type * as meetupEmails from "../meetupEmails.js";
import type * as meetups from "../meetups.js";
import type * as offerActions from "../offerActions.js";
import type * as offers from "../offers.js";
import type * as push from "../push.js";
import type * as pushActions from "../pushActions.js";
import type * as refreshActions from "../refreshActions.js";
import type * as reviewLab from "../reviewLab.js";
import type * as reviewSignals from "../reviewSignals.js";
import type * as saved from "../saved.js";
import type * as social from "../social.js";
import type * as validation from "../validation.js";
import type * as venueGeoIndex from "../venueGeoIndex.js";
import type * as venues from "../venues.js";
import type * as xBot from "../xBot.js";
import type * as xBotActions from "../xBotActions.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  authHelpers: typeof authHelpers;
  crons: typeof crons;
  groupTweetActions: typeof groupTweetActions;
  groupTweetFormat: typeof groupTweetFormat;
  groupTweets: typeof groupTweets;
  http: typeof http;
  meetupEmails: typeof meetupEmails;
  meetups: typeof meetups;
  offerActions: typeof offerActions;
  offers: typeof offers;
  push: typeof push;
  pushActions: typeof pushActions;
  refreshActions: typeof refreshActions;
  reviewLab: typeof reviewLab;
  reviewSignals: typeof reviewSignals;
  saved: typeof saved;
  social: typeof social;
  validation: typeof validation;
  venueGeoIndex: typeof venueGeoIndex;
  venues: typeof venues;
  xBot: typeof xBot;
  xBotActions: typeof xBotActions;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
