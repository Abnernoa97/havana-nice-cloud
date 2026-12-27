import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const component=read('src/features/drive/DriveAccountsSection.tsx');
const css=read('src/styles/profile/account-access.css');
const setup=read('src/features/drive/useDriveSetupState.ts');
const main=readAppImplementation();

test('Profile has one closed-by-default, accessible native accordion for every Drive account',()=>{
  assert.equal((component.match(/<details\b/g)||[]).length,1);
  assert.equal((component.match(/<summary\b/g)||[]).length,1);
  assert.match(component,/<details className="galaxyAccountsAccordion" open=\{showAddDriveSetup\}>/);
  const summary=component.indexOf('<summary className="galaxyRenewSummary">');
  const summaryEnd=component.indexOf('</summary>',summary);
  const card=component.indexOf('<div className="galaxyAccountsCard">',summaryEnd);
  const rows=component.indexOf('googleAccounts.map((account)',card);
  const add=component.indexOf('Añadir cuenta',rows);
  const finish=component.indexOf('onClick={onFinishSetup}',add);
  const end=component.indexOf('</details>',finish);
  assert.ok(summary>=0 && summaryEnd>summary && card>summaryEnd && rows>card && add>rows && finish>add && end>finish);
  assert.match(component,/googleAccounts.filter\(\(account\) => account.fullDriveAccess && account.lastOAuthAuthorizationAt\)\.length/);
  assert.match(component,/googleAccounts.filter\(\(account\) => account.fullDriveAccess\)\.length/);
  assert.match(component,/galaxyAccountsAccordionChevron" aria-hidden="true"/);
  assert.doesNotMatch(component,/<div className="galaxyRenewSummary" role="status">/);
  assert.doesNotMatch(component,/\bdefaultOpen\b|useState\(|useEffect\(|addEventListener\(/);
});

test('OAuth return can reveal the active setup and keeps old account actions working',()=>{
  assert.match(setup,/const \[showAddDriveSetup, setShowAddDriveSetup\] = useState/);
  assert.match(setup,/hn_drive_setup_open/);
  assert.match(setup,/hn_drive_link_in_progress/);
  assert.match(setup,/window.location.href = '\/api\/oauth\/google\/start'/);
  assert.match(component,/onClick=\{onStartOAuth\}/);
  assert.match(component,/onClick=\{\(\) => onAuthorize\(account\)\}/);
  assert.match(component,/onClick=\{onToggleSetup\}/);
  assert.match(component,/onClick=\{onFinishSetup\}/);
  assert.match(component,/galaxyRenewIndicator/);
  assert.match(component,/formatStorage\(free\)/);
  assert.match(component,/formatStorage\(used\)/);
  assert.match(main,/onAuthorize: authorizeFullDrive/);
  assert.doesNotMatch(component,/\bfetch\(|localStorage|indexedDB/);
});

test('collapsed summary owns the full card and keyboard focus without styles for fake results',()=>{
  assert.match(css,/\.galaxyAccountsAccordion\s*\{/);
  assert.match(css,/\.galaxyAccountsAccordion > \.galaxyRenewSummary:focus-visible/);
  assert.match(css,/\.galaxyAccountsAccordion > \.galaxyRenewSummary::-webkit-details-marker/);
  assert.match(css,/\.galaxyAccountsAccordion\[open\] > \.galaxyRenewSummary/);
  assert.match(css,/\.galaxyAccountsAccordion > \.galaxyAccountsCard/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(component,/\bMath\.max\(14|autorizaciones registradas<|mock/i);
});
