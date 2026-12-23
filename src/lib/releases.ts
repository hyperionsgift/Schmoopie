export const APP_VERSION = '1.2.6';
export const CURRENT_LEGAL_VERSION = '2026-12-22';
export const CURRENT_LEGAL_EFFECTIVE_DATE = 'December 22, 2026';

export interface ReleaseFeatureSlide {
  id: string;
  releaseVersion: string;
  badge: string;
  title: string;
  description: string;
  icon: 'feed' | 'calendar' | 'games' | 'notifications';
  ctaLabel?: string;
  ctaHref?: string;
  isNotificationPrompt?: boolean;
}

/**
 * Ordered list of highlight slides. Bump LATEST_RELEASE_VERSION and append
 * new items here whenever shipping major features so returning users only
 * see what's new since their last visit.
 */
export const LATEST_RELEASE_VERSION = '2026.12.3';

export const RELEASE_SLIDES: ReleaseFeatureSlide[] = [
  {
    id: 'checkins-taste-dna',
    releaseVersion: '2026.12.3',
    badge: 'New Feature',
    title: 'Venue Check-Ins & Taste DNA',
    description:
      'Tap Check In from Home or Quick Log to drop a pin at your favorite spots with a vibe tag and photo, and watch your Taste DNA grow automatically from your food, drinks, and games.',
    icon: 'feed',
  },
  {
    id: 'home-feed-desk-frame',
    releaseVersion: '2026.12.2',
    badge: 'Redesigned Home',
    title: 'Your Living Moments Feed & Desk Frame',
    description:
      'Your Home screen is now a private couples feed with photo posts, reactions, comments, "Remember When" flashbacks, and—on desktop—a rotating Digital Picture Frame.',
    icon: 'feed',
  },
  {
    id: 'couple-calendar-rsvp',
    releaseVersion: '2026.12.2',
    badge: 'New Feature',
    title: 'Couple Calendar & Chat-to-Calendar',
    description:
      'Plan date nights, ask your partner to confirm or propose a new time & venue, pick from visited spots or nearby places, and push events straight to Google or Apple Calendar.',
    icon: 'calendar',
    ctaLabel: 'Explore Calendar',
    ctaHref: '/dashboard/calendar',
  },
  {
    id: 'games-albums',
    releaseVersion: '2026.12.1',
    badge: 'Games & Memories',
    title: 'Game Night Hub & Shared Photo Albums',
    description:
      'Track standings across Gin Rummy, Cribbage, Yahtzee, Euchre, Spades & Hearts, and custom board games—and organize your favorite shots in shared Photo Albums.',
    icon: 'games',
    ctaLabel: 'Open Games Hub',
    ctaHref: '/dashboard/games',
  },
  {
    id: 'push-notifications',
    releaseVersion: '2026.12.2',
    badge: 'Stay in Sync',
    title: 'Turn On Instant Notifications',
    description:
      'Get alerted right away when your partner sends a chat message, invites you to a date night, or posts a new shared moment.',
    icon: 'notifications',
    isNotificationPrompt: true,
  },
];

/**
 * Returns only the slides from releases strictly newer than `lastSeenVersion`.
 * If `lastSeenVersion` is empty/null, returns all current onboarding highlight slides.
 */
export function getUnseenReleaseSlides(
  lastSeenVersion?: string | null
): ReleaseFeatureSlide[] {
  if (!lastSeenVersion) {
    return RELEASE_SLIDES;
  }
  if (lastSeenVersion >= LATEST_RELEASE_VERSION) {
    return [];
  }
  return RELEASE_SLIDES.filter((s) => s.releaseVersion > lastSeenVersion);
}
