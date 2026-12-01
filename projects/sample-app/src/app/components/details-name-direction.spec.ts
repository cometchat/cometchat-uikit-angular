/**
 * Group Info and User Info: the name under the avatar keeps its own word order (RTL QA). In an
 * Arabic page a name that starts with Latin text ("RTL QA مجموعة Very Long Group Name") took the
 * page's right-to-left direction and its words were reordered. The title takes its direction from
 * its own text (`dir="auto"`), as the kit's message header title does.
 */
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

const template = (file: string) => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\s+/g, ' ');

describe('Group Info and User Info name direction', () => {
  it('gives the Group Info name dir="auto"', () => {
    expect(template('cometchat-group-details/cometchat-group-details.component.html')).toContain(
      '<div class="cometchat-group-details__content-title" dir="auto">{{ activeGroup.getName() }}</div>'
    );
  });

  it('gives the User Info name dir="auto"', () => {
    expect(template('cometchat-user-details/cometchat-user-details.component.html')).toContain(
      '<div class="cometchat-user-details__content-title" dir="auto">{{ activeUser.getName() }}</div>'
    );
  });
});
