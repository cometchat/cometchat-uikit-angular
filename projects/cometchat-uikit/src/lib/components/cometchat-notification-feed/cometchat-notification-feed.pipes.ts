import { Pipe, PipeTransform } from '@angular/core';
import { NotificationFeedItem } from './cometchat-notification-feed.types';
import { formatCount } from '../../utils/bidi-text';
import { CometChatLocalize } from '../../resources/CometChatLocalize/cometchat-localize';

/**
 * Formats a badge count with a 99+ cap, in the UI locale's digits ("٩٩+" in Arabic).
 * Impure so a language switch reaches an unchanged count; it formats again only when the count,
 * the cap or the locale changes.
 */
@Pipe({
  name: 'badgeCount',
  standalone: true,
  pure: false,
})
export class BadgeCountPipe implements PipeTransform {
  private lastKey = '';
  private lastText = '';

  transform(count: number, max: number = 99): string {
    const key = `${count}|${max}|${CometChatLocalize.getDateLocaleLanguage()}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.lastText = count > max ? `${formatCount(max)}+` : formatCount(count);
    }
    return this.lastText;
  }
}

/**
 * Pure pipe to extract card JSON string from a NotificationFeedItem.
 * Replaces method call in template to avoid JSON.stringify on every CD cycle.
 */
@Pipe({
  name: 'cardJson',
  standalone: true,
  pure: true,
})
export class CardJsonPipe implements PipeTransform {
  transform(item: NotificationFeedItem): string {
    try {
      const content = item.getContent();
      return typeof content === 'string' ? content : JSON.stringify(content);
    } catch {
      return '';
    }
  }
}

/**
 * Pure pipe to get category unread count from the Map.
 * Replaces method call in template to avoid re-evaluation on every CD cycle.
 */
@Pipe({
  name: 'categoryUnreadCount',
  standalone: true,
  pure: true,
})
export class CategoryUnreadCountPipe implements PipeTransform {
  transform(categoryId: string, categoryUnreadCounts: Map<string, number>): number {
    return categoryUnreadCounts.get(categoryId) || 0;
  }
}
