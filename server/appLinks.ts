import { APPLE_TEAM_ID, APP_BUNDLE_ID } from '../shared/app';

/** What iOS reads to open invite links (/?code=ABCD) in the app. Nothing until the Apple team id is known. */
export function appSiteAssociation(team = APPLE_TEAM_ID) {
  if (!team) return null;
  return {
    applinks: {
      details: [{
        appIDs: [`${team}.${APP_BUNDLE_ID}`],
        components: [{ '/': '/', '?': { code: '????' }, comment: 'Party invites' }],
      }],
    },
  };
}
