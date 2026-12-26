import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const screen=read('src/features/drive/DriveAccountsSection.tsx');
const state=read('src/features/drive/useDriveSetupState.ts');
const app=readAppImplementation();
const css=read('src/styles/drive/setup.css');

test('manual Google Cloud link is completely absent from runtime UI and logic',()=>{
  assert.equal((screen.match(/className="hnDriveSetupStep"/g)||[]).length,1);
  assert.match(screen,/Vincular Google Drive/);
  assert.match(screen,/className="hnDriveSetupAction hnDriveSetupConnect"/);
  assert.match(screen,/onClick={onStartOAuth}/);
  assert.match(screen,/driveLinkConfirmed \? '✓' : '2'/);
  assert.match(screen,/hnDriveSetupSuccess/);
  assert.match(screen,/hnDriveSetupError/);
  assert.match(screen,/onFinishSetup/);
  for(const source of [screen,state,app]){
    assert.doesNotMatch(source,/hn_drive_console_link|changeDriveConsoleLink|openDriveConsole|driveConsoleLink|validDriveConsoleLink|onConsoleLinkChange|onOpenConsole|hnDriveSetupUrl/);
  }
  assert.doesNotMatch(screen,/Pega tu propio enlace|Enlace de autorización|Abrir mi enlace|console.cloud.google.com|Después de autorizar tu correo en Google Cloud/);
});

test('real Google OAuth, authorized account renewal and session redirect remain unchanged',()=>{
  assert.match(state,/window.location.href = '\/api\/oauth\/google\/start'/);
  assert.match(state,/window.sessionStorage.setItem\('hn_drive_setup_open', '1'\)/);
  assert.match(state,/window.sessionStorage.setItem\('hn_drive_link_in_progress', '1'\)/);
  assert.match(state,/new URLSearchParams\(window.location.search\).get\('google'\) === 'connected'/);
  assert.match(app,/\/api\/oauth\/google\/start\?accountId=/);
  assert.match(app,/onStartOAuth: startDriveOAuth/);
  assert.match(app,/onAuthorize: authorizeFullDrive/);
});

test('only live Drive step styles remain and legacy URL-input/step 1 styles are gone',()=>{
  for (const name of ['hnDriveSetup','hnDriveSetupStep','hnDriveSetupNumber','hnDriveSetupConnect','hnDriveSetupAction','hnDriveSetupSuccess','hnDriveSetupError','hnDriveSetupFinish']) {
    assert.match(css,new RegExp('\\.'+name+'\\b'));
  }
  assert.doesNotMatch(css,/hnDriveSetupUrl(?:Label|Input|Help)|MANUAL GOOGLE CLOUD URL FIELD|TWO-STEP GOOGLE DRIVE|hnDriveSetupStep\.completed|hnDriveSetupStep\.locked/);
  assert.match(css,/\.hnDriveSetupAction:disabled \{/);
});
