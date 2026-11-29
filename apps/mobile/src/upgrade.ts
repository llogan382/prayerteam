import { createFlag } from "./flag";

// Set once any API response is 426 upgrade_required; the root layout then
// shows the forced-update screen in place of every route. It lives in
// memory, so restarting the app clears it and the next request decides
// again.
const upgradeRequired = createFlag();

export const markUpgradeRequired = upgradeRequired.set;
export const useUpgradeRequired = upgradeRequired.useValue;
