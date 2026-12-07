/**
 * CometChatPreparedCall Storybook Stories
 *
 * The ongoing call screen of a ringing-flow call: it joins the session the Calls SDK prepared
 * while the call rang. The story uses a session that only records that it was joined.
 *
 * @module components/cometchat-prepared-call
 */

import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { CommonModule } from '@angular/common';

import { CometChatPreparedCallComponent } from './cometchat-prepared-call.component';
import { CallStoreService, type RingingSession } from '../../services/call-store.service';
import { CallAnnouncerService } from '../../services/call-announcer.service';
import { mockCallAnnouncer } from '../../../../../../.storybook/utils/mock-services';

/** A prepared session that joins nothing: the call frame stays empty. */
const storySession: RingingSession = {
  join: async () => undefined,
  leave: async () => undefined,
  addEventListener: () => () => undefined,
};

const meta: Meta<CometChatPreparedCallComponent> = {
  title: 'Components/Calls/CometChat Prepared Call',
  component: CometChatPreparedCallComponent,
  tags: ['autodocs'],
  decorators: [
    moduleMetadata({
      imports: [CommonModule],
      providers: [CallStoreService, { provide: CallAnnouncerService, useValue: mockCallAnnouncer }],
    }),
  ],
  args: {
    session: storySession,
  },
  argTypes: {
    session: {
      control: false,
      description: 'The session the Calls SDK prepared while the call rang.',
      table: { type: { summary: 'RingingSession' }, category: 'Inputs' },
    },
    call: {
      control: false,
      description: 'The call, for the ccCallEnded event.',
      table: { type: { summary: 'CometChat.Call | null' }, defaultValue: { summary: 'null' }, category: 'Inputs' },
    },
    onCallEnded: {
      control: false,
      description: 'Called after the call ends, once the call store is cleared.',
      table: { type: { summary: '(() => void) | null' }, defaultValue: { summary: 'null' }, category: 'Callbacks' },
    },
    callEnded: {
      action: 'callEnded',
      description: 'Emitted when the call ends.',
      table: { type: { summary: 'EventEmitter<void>' }, category: 'Events' },
    },
  },
  parameters: {
    docs: {
      description: {
        component:
          'CometChatPreparedCall is the ongoing call screen of a ringing-flow call. It joins the session prepared while the call rang and ends when the session is left or closes. It is internal to the Calls SDK 5.1 ringing flow.',
      },
    },
  },
};

export default meta;
type Story = StoryObj<CometChatPreparedCallComponent>;

/** The call frame the prepared session joins. */
export const Default: Story = {};
