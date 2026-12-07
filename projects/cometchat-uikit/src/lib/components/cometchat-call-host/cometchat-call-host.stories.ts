/**
 * CometChatCallHost Storybook Stories
 *
 * The call host draws the screens of a call placed from the call buttons, at the root of the app.
 * - Default: no call, so it draws nothing
 * - Ringing: the outgoing call screen of a 1:1 call
 *
 * @module components/cometchat-call-host
 */

import type { Meta, StoryObj } from '@storybook/angular';
import { applicationConfig, moduleMetadata } from '@storybook/angular';
import { CommonModule } from '@angular/common';
import { CometChat } from '@cometchat/chat-sdk-javascript';

import { CometChatCallHostComponent } from './cometchat-call-host.component';
import { CallStoreService } from '../../services/call-store.service';
import { CallButtonsService } from '../../services/call-buttons.service';
import { OutgoingCallService } from '../../services/outgoing-call.service';
import { CallAnnouncerService } from '../../services/call-announcer.service';
import { DialogFocusManager } from '../../services/dialog-focus-manager.service';
import { createMockCall, createMockUser, MOCK_AVATARS } from '../../../../../../.storybook/utils/mock-data';
import {
  mockCallAnnouncer,
  MockDialogFocusManager,
} from '../../../../../../.storybook/utils/mock-services';

/** The call buttons service without the SDK: the host only starts its listeners and cancels. */
class MockCallButtonsService {
  initialize(): void {}
  async cancelPlacedCall(): Promise<void> {}
}

/** The outgoing call service without sounds, so the ringing screen renders without the SDK. */
class MockOutgoingCallService {
  activeCall = () => null;
  setDisableSoundForCalls(_v: boolean): void {}
  setCustomSoundForCalls(_v: string): void {}
  playOutgoingSound(): void {}
  stopOutgoingSound(): void {}
}

const meta: Meta<CometChatCallHostComponent> = {
  title: 'Components/Calls/CometChat Call Host',
  component: CometChatCallHostComponent,
  tags: ['autodocs'],
  decorators: [
    applicationConfig({ providers: [CallStoreService] }),
    moduleMetadata({
      imports: [CommonModule],
      providers: [
        { provide: CallButtonsService, useClass: MockCallButtonsService },
        { provide: OutgoingCallService, useClass: MockOutgoingCallService },
        { provide: CallAnnouncerService, useValue: mockCallAnnouncer },
        { provide: DialogFocusManager, useClass: MockDialogFocusManager },
      ],
    }),
  ],
  // The host has no inputs or outputs: it draws what the call store holds.
  argTypes: {},
  parameters: {
    docs: {
      description: {
        component:
          'CometChatCallHost draws the outgoing and ongoing call screens of a call placed from the call buttons, so they stay up when the button is destroyed. Put one at the root of the app.',
      },
    },
  },
};

export default meta;
type Story = StoryObj<CometChatCallHostComponent>;

/** No call is in progress, so the host draws nothing. */
export const Default: Story = {};

/** A 1:1 call that is ringing: the host draws the outgoing call screen. */
export const Ringing: Story = {
  decorators: [
    moduleMetadata({
      providers: [
        {
          provide: CallStoreService,
          useFactory: () => {
            const store = new CallStoreService();
            store.outgoingCallPlaced({
              call: createMockCall({
                type: CometChat.CALL_TYPE.AUDIO,
                status: 'initiated',
                callInitiator: createMockUser({ uid: 'me', name: 'Me' }),
                callReceiver: createMockUser({
                  uid: 'receiver-1',
                  name: 'Alice Johnson',
                  avatar: MOCK_AVATARS.nancyGrace,
                }),
              }),
              owner: 'story',
              screenOptions: { disableSoundForCalls: true },
              flow: 'ringing',
            });
            return store;
          },
        },
      ],
    }),
  ],
};
