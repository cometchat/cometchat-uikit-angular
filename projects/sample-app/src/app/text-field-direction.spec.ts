/**
 * The sample app's own text fields keep typed text in its own order (RTL QA): in the Arabic app,
 * "hello world." typed in the create-group name, the login UID, or a shown group password read
 * ".hello world". Like the kit's fields, they give typed text its own direction
 * (`unicode-bidi: plaintext`); an empty field's placeholder reads in its own direction.
 */
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

const css = (file: string) => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\s+/g, ' ');

describe('sample-app text fields: typed text in its own direction', () => {
  it.each([
    ['components/cometchat-create-group/cometchat-create-group.component.css', '.cometchat-create-group__input'],
    ['components/cometchat-join-group/cometchat-join-group.component.css', '.cometchat-join-group__input'],
    ['pages/login/login-page.component.css', '.cometchat-login__input'],
  ])('%s gives %s unicode-bidi: plaintext', (file, selector) => {
    expect(css(file)).toContain(`${selector} { unicode-bidi: plaintext; }`);
  });
});
