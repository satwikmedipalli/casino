import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appSiteAssociation } from './appLinks';
import { APP_BUNDLE_ID, APP_SCHEME, SITE_URL } from '../shared/app';

test('invite links: nothing is published without a team id, and only party links open the app with one', () => {
  assert.equal(appSiteAssociation(''), null);
  const { details } = appSiteAssociation('ABCDE12345')!.applinks;
  assert.deepEqual(details[0].appIDs, [`ABCDE12345.${APP_BUNDLE_ID}`]);
  assert.deepEqual(details[0].components[0]['?'], { code: '????' });
});

test('the app project and the site agree on the bundle id, the link scheme and the domain', () => {
  const read = (f: string) => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('capacitor.config.json')).appId, APP_BUNDLE_ID);
  assert.ok(read('ios/App/App.xcodeproj/project.pbxproj').includes(`PRODUCT_BUNDLE_IDENTIFIER = ${APP_BUNDLE_ID};`));
  assert.ok(read('ios/App/App/Info.plist').includes(`<string>${APP_SCHEME}</string>`));
  assert.ok(read('ios/App/App/App.entitlements').includes(`applinks:${new URL(SITE_URL).host}`));
});
