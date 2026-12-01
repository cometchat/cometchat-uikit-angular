/**
 * ENG-41607: the composer's attachment menu shows all its options. The action sheet caps itself
 * at 310px and hides its scrollbar, so the last of the 7 options were cut off with no sign that
 * the menu scrolls. Inside the composer the cap is lifted; the popover caps the menu to the room
 * above the button instead (cometchat-popover.on-screen.spec.ts).
 */
import * as fs from 'fs';
import * as path from 'path';

const read = (file: string): string =>
  fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\s+/g, ' ');

describe('the composer\'s attachment menu (ENG-41607)', () => {
  it('lifts the action sheet\'s height cap inside the attachment button', () => {
    expect(read('cometchat-message-composer.component.css')).toContain(
      '.cometchat-message-composer__attachment-button-wrapper { --cometchat-action-sheet-max-height: var(--cometchat-message-composer-attachment-menu-max-height, none); }'
    );
  });

  it('renders its action sheet inside that wrapper, so the lifted cap reaches it', () => {
    const html = fs.readFileSync(path.join(__dirname, 'cometchat-message-composer.component.html'), 'utf8');
    // Every popover that opens the attachment menu sits inside the wrapper.
    const wrappers = html.split('class="cometchat-message-composer__attachment-button-wrapper"').slice(1);
    expect(wrappers.length).toBeGreaterThanOrEqual(2);
    for (const w of wrappers) {
      expect(w.slice(0, w.indexOf('</cometchat-popover>'))).toContain('[content]="attachmentMenuContent"');
    }
  });

  it('reads the cap from the action sheet\'s own variable', () => {
    const sheetCss = fs
      .readFileSync(path.join(__dirname, '../base-elements/cometchat-action-sheet/cometchat-action-sheet.component.css'), 'utf8')
      .replace(/\s+/g, ' ');
    expect(sheetCss).toContain('max-height: var(--cometchat-action-sheet-max-height, 310px);');
  });
});
