# Product Requirements Document: Dashboard Page

**Project**: Armoured Souls  
**Document Type**: Product Requirements Document (PRD)  
**Version**: v2.3\
**Date**: December 2, 2026\
**Status**: Phase 1 & 2 Complete ✅

---

## Version History
- v1.0 (Feb 7, 2026): Initial PRD created
- v1.1 (Feb 7, 2026): Review by Robert Teunissen - Comments added
- v1.2 (Feb 7, 2026): Review comments addressed, implementation updated
- v1.3 (Feb 7, 2026): Compact cockpit layout complete
- v1.4 (Feb 7, 2026): All critical issues fixed - league matches, stats, scrolling, notifications
- **v2.0 (Feb 9, 2026): Complete PRD restructure**
  - ✅ Phase 1 & 2 fully implemented
  - ✅ Consolidated all DASHBOARD_ documents
  - ✅ Clear documentation of current state vs future enhancements
  - ✅ Removed redundant sections for implemented features
- **v2.1 (Feb 9, 2026): Enhanced prestige display requirements added**
  - **Added Phase 2 Enhancement: Enhanced Prestige Display (NOT IMPLEMENTED)**
  - Documented prestige rank tiers and progression display
  - Specified UI requirements for progress bars and next unlock preview
  - Added tooltip mockups and implementation notes
  - Cross-referenced with PRD_PRESTIGE_AND_FAME.md
- **v2.2 (Oct 15, 2026): Battle-time readiness alerts (#536)**
  - Robot readiness rung split into forfeit risk, no weapon and incomplete loadout, using the robot page's readiness rule
- **v2.3 (Dec 2, 2026): Robot cards and tournament card**
  - Robot cards show this season's tier per mode and the last five battles instead of the 1v1 League/LP line and the lifetime record; readiness uses the shared loadout rule ("Needs repair" is a separate line, the HP bar is gone); the loadout is listed. Data: `GET /api/robots/card-summaries`
  - The tournament card and the champion notice read `GET /api/tournaments/overview`

---

## Executive Summary

The Dashboard Page (`/dashboard`) is the most critical page in Armoured Souls - it's the first thing players see after logging in and serves as the command center for their robot stable. This PRD documents the transformation from a basic information page into an engaging, informational cockpit that embodies the "stable manager" fantasy.

**Key Achievements:**
- ✅ Transformed from text table to visual robot cards
- ✅ Added HP bars with color-coded health status
- ✅ Implemented battle readiness indicators
- ✅ Created notification system for actionable alerts
- ✅ Added aggregate stable statistics panel
- ✅ Achieved 100% design system compliance
- ✅ Compact "cockpit" layout (40% more space-efficient)
- ✅ Enhanced empty state for new player onboarding

**Success Criteria Met:**
- Players can assess stable health in <5 seconds ✅
- Dashboard communicates "This is YOUR stable. You're in control." ✅
- All design system requirements met (colors, typography) ✅
- Critical issues surfaced via notification system ✅
- Prestige displayed prominently ✅
- Empty state provides clear onboarding path ✅
- Both league and tournament matches visible ✅
- Responsive design works on desktop and mobile ✅

---

## References
- **Design System**: [docs/design_ux/DESIGN_SYSTEM_QUICK_REFERENCE.md](../design_ux/DESIGN_SYSTEM_QUICK_REFERENCE.md)
- **Related Files**:
  - Frontend: `app/frontend/src/pages/DashboardPage.tsx`
  - Components: `app/frontend/src/components/DashboardNotification.tsx`, `RobotDashboardCard.tsx`, `HPBar.tsx`, `BattleReadinessBadge.tsx`, `UpcomingMatches.tsx`, `RecentMatches.tsx`, `season/SeasonPhaseCard.tsx`
  - Overview Row (Spec #48): `app/frontend/src/components/dashboard/OverviewRow.tsx`, `PrestigeTile.tsx`, `TodaysBattlesTile.tsx`, `CreditsTile.tsx`, `DashboardTile.tsx` (plus `types.ts`, `placementFormatting.ts` and the `index.ts` barrel)
  - Hooks: `app/frontend/src/hooks/useDashboardData.ts`, `app/frontend/src/hooks/useAcknowledgedPrestigeLevel.ts`
  - Notification assembly: `app/frontend/src/utils/dashboardNotifications.ts`
  - Backend: `app/backend/src/routes/user.ts`, `app/backend/src/routes/dashboardCycle.ts` (`GET /api/dashboard/current-cycle`), `app/backend/src/services/dashboard/cycleProgressService.ts`, `app/backend/src/services/dashboard/cycleWindow.ts`
  - API Utils: `app/frontend/src/utils/userApi.ts`, `app/frontend/src/utils/dashboardApi.ts`
  - **Deleted by Spec #48**: `StableStatistics.tsx`, `FinancialSummary.tsx`

---

## Current Implementation Status

### ✅ Phase 1: Foundation & Visual Transformation (COMPLETE)

**Implemented Features:**

1. **Design System Colors** - All components
   - Background: #0a0e14
   - Surface: #1a1f29
   - Surface Elevated: #252b38
   - Primary: #58a6ff
   - Success: #3fb950
   - Error: #f85149
   - Warning: #d29922

2. **Dashboard Header** - `DashboardPage.tsx`
   - Page title: "Command Center"
   - Stable name display: "{username}'s Stable"
   - Border separator

3. **Notification System** - `DashboardNotification.tsx`
   - Unified component for all dashboard alerts
   - Color-coded by variant: success (green), warning (amber), danger (red), info (blue)
   - Consistent layout: border-l-4 accent, icon, message, optional detail line, optional action button, optional dismiss
   - Ordered: season phase (preparation, or the cycle 1 scheduling notice; `season/SeasonPhaseCard.tsx`, info variant) → tier changes → season countdown → robot readiness → team gaps → team creation suggestions
   - Priority cascade: one notification per tier for robot issues, naming the most urgent robot
   - Types: tier promotions/demotions, season ending, forfeit risk, no weapon, incomplete loadout, no subscriptions, subscription slots available, unallocated tuning, damaged, team mode gaps, team creation hints, onboarding/welcome
   - Robot readiness rungs, in order (`buildRobotReadinessNotifications`, #536). The first three use the same rule as the Robot Detail "Not Battle Ready" badge (`getOwnerBattleReadiness`), so the two views agree:
     1. `readiness-forfeit-risk` (danger): no main weapon **and** booked matches (`heldSlots` from the subscription overview). "{robot} will forfeit its booked matches unless re-armed", detail lists the booked events by label; action Equip Weapon
     2. `readiness-no-weapon` (danger): no main weapon and nothing booked (or no overview). "{robot} has no weapon equipped"; action Equip Weapon
     3. `readiness-incomplete-loadout` (warning): main weapon present but the loadout is not ready (Weapon+Shield without a shield, Dual-Wield without an offhand). "{robot} is not battle ready", detail "{reason}. It won't be scheduled, and booked matches are fought with a single weapon"; action Fix Loadout
     4. then no subscriptions → slots free → tuning → damaged, unchanged. The two subscription rungs ("Manage Subscriptions", "View Subscriptions") open the Booking Office (`/booking-office`), where subscriptions are managed (#607; they used to open the robot's public profile)
   - Each rung names the first matching robot and adds "(+N more)" for the rest

4. **Visual Robot Cards** - `RobotDashboardCard.tsx` (shared with the /stables roster Cards view)
   - Portrait (128 px, 64 px on phones), name (two lines before truncating), ELO
   - "⚠ Not battle ready: {reason}" from the shared loadout rule (`app/shared/utils/loadout-readiness.ts`; HP is not a criterion, automatic repair runs before every battle) and "🔧 Needs repair" when HP is below max
   - Tier in each of the six tiered modes (`ModeStrip`), this season
   - Last five battles across all modes (`FormStrip`: green win, gold 1st, red loss, grey other; result in the hover text)
   - Loadout line ("Plasma Rifle + Combat Shield")
   - Data: the robot store plus `GET /api/robots/card-summaries` (standings and each robot's own last five battles, one request for the roster)
   - Click card to open the Workshop; responsive grid (1/2/3 columns)

5. **HP Bar Component** - `HPBar.tsx`
   - Color-coded health bars
   - Green (70-100%), Yellow (30-69%), Red (0-29%)
   - Size variants: sm, md, lg
   - Smooth transitions
   - Reusable across pages

6. **Battle Readiness** - shown as text on the robot card (the `BattleReadinessBadge` component was removed in v2.3)

7. **Enhanced Empty State** - `DashboardPage.tsx`
   - Welcoming message for new players
   - 4-step onboarding guide
   - Large "Get Started" button
   - Current balance display
   - Elevated surface styling

8. **Financial Summary** - `FinancialSummary.tsx`
   - Design system colors applied
   - Compact layout (30% smaller than v1.2)
   - Current balance, daily net income
   - Prestige and battle bonus
   - Warning messages for low balance

9. **Match Sections** - `UpcomingMatches.tsx`, `RecentMatches.tsx`
   - Compact card layout
   - Left border color coding
   - League and tournament differentiation
   - Scrollable containers (max 5 visible)
   - Custom scrollbar styling

### ✅ Phase 2: Stable Statistics Panel (COMPLETE)

**Backend Implementation** - `app/backend/src/routes/user.ts`
- **GET /api/user/stats** endpoint
- Calculates aggregate statistics across all robots
- Returns: totalBattles, wins, losses, draws, winRate, avgELO, highestLeague, totalRobots, robotsReady
- Handles edge cases (0 robots, 0 battles)

**Frontend Implementation** - `StableStatistics.tsx`
- Fetches aggregate stats from API
- 3x2 grid layout (6 stats total)
- Displays:
  - Total Robots count
  - Robots Ready count (battle-ready)
  - Total Battles
  - Win Rate (color-coded)
  - Average ELO
  - Highest League
- W/L/D record inline display
- Loading and error states
- Compact sizing

### ✅ v1.3: Compact Cockpit Layout (COMPLETE)

**Major Changes:**
1. **Reduced Stable Overview Size** - 67% height reduction
   - Changed to 3x2 grid layout
   - Reduced padding: p-6 → p-4
   - Reduced fonts: text-2xl → text-lg
   - Inline W/L/D display

2. **Removed Quick Action Buttons**
   - Deleted 3-button section at bottom
   - Not needed with notification system
   - Not part of PRD proposed structure

3. **Compact Match Cards**
   - Reduced padding: p-6 → p-4, p-4 → p-2
   - Smaller fonts: text-2xl → text-lg, text-sm → text-xs
   - Left border color coding
   - More compact spacing

4. **Removed Repair Button from Robot Cards**
   - Removed blue "Repair Robot" button section
   - Kept red "Needs Repair" badge only
   - Click card to navigate to repair page

5. **Financial Overview Compact**
   - 30% height reduction
   - Reduced padding and fonts
   - Maintains readability

### ✅ v1.4: Critical Fixes (COMPLETE)

**Issues Fixed:**

1. **Upcoming League Matches Bug** - `UpcomingMatches.tsx`
   - Fixed filtering logic that hid league matches
   - Removed overly strict user validation
   - Both league and tournament matches now display

2. **Stable Overview Missing Stats** - `StableStatistics.tsx`, `user.ts`
   - Added Total Robots count
   - Added Robots Ready count
   - Changed from 2x2 to 3x2 grid layout

3. **Financial Overview Too Large** - `FinancialSummary.tsx`
   - Reduced all padding and fonts by 30%
   - More compact "cockpit-like" layout

4. **Match Sections Scrollbar** - `UpcomingMatches.tsx`, `RecentMatches.tsx`, `index.css`
   - Added max-height: 400px
   - Custom scrollbar styling
   - Shows ~5 matches at a time

5. **Notification Navigation** - `DashboardPage.tsx`
   - Changed from `/robots/{id}` to `/robots`
   - Button label: "Fix Now" → "View Robots"
   - Better UX for multiple robots needing attention

---

## Current Dashboard Structure

### Page Layout (Top to Bottom)

```
/dashboard Page Layout

├── Navigation Bar (global)
├── Dashboard Header ✅
│   ├── Title: "Command Center"
│   └── Stable Name: "{username}'s Stable"
├── Notification System ✅
│   ├── Tier change events (promotions/demotions)
│   ├── Season phase notice (preparation, cycle 1 scheduling)
│   ├── Season ending countdown (≤7 cycles, dismissible)
│   ├── Robot readiness cascade (forfeit risk → no weapon → incomplete loadout → no subs → slots free → tuning → damaged)
│   ├── Team mode subscription gaps
│   ├── Team creation suggestions
│   ├── Onboarding/welcome (when no robots)
│   └── Stable Notes card (private strategy note; shown only when non-empty) ✅ [#611]
├── Overview Row (1 column mobile / 3 columns ≥1024px) ✅  [Spec #48]
│   │   Position invariant: immediately after the notification stack and
│   │   immediately before the Match Section, regardless of how many
│   │   notifications render — including zero. Tile count and tile order
│   │   never depend on data availability.
│   ├── Prestige Tile — "am I climbing?"
│   │   ├── Prestige total
│   │   ├── Prestige earned this cycle (vs last completed cycle)
│   │   └── Progress toward the next Prestige_Gate
│   ├── Today's Battles Tile — "has today happened yet, and how did it go?"
│   │   │   Aggregate only, never a list. The three figures reconcile:
│   │   │   win/loss matches + placement events = battles fought.
│   │   ├── Battles fought (fought + still to come today; fought ⊆ scheduled
│   │   │   by construction, so the ratio can never exceed 100%)
│   │   ├── Wins and losses (N matches) — W/L/D for Win_Loss_Modes
│   │   ├── Placement events (N) — best placement + field size for Placement_Modes
│   │   └── Remaining Battle_Slot times today, or the settlement countdown
│   └── Credits Tile — "am I making or losing money, and where is it going?"
│       ├── Current balance
│       ├── Battle earnings this cycle (vs last completed cycle)
│       ├── Automatic repairs this cycle — full price, the cost of not being there
│       └── Manual repairs this cycle — taken at the 50% discount
│           (both omitted together when nothing was spent; no combined total)
├── Match Section (2 columns, conditional) ✅
│   ├── Upcoming Matches (scrollable)
│   └── Recent Matches (scrollable)
├── My Robots Section (conditional) ✅
│   └── Robot Cards Grid (1/2/3 columns responsive)
│       ├── Portrait placeholder (96x96px)
│       ├── HP bar with percentage
│       ├── Battle readiness badge
│       ├── ELO & League display
│       ├── W/L/D record
│       └── Click to navigate
```

### Stable Notes (#611)

A private, free-text strategy note scoped to a single stable (account). ACC players
often run several stables at once, each with its own long-term plan, and the gaps
between action moments can be days or weeks — the note lets an owner record the plan
for *this* stable so they do not confuse it with another.

- **Purpose:** private reminder of the stable's long-term strategy. Only the owner
  can see it; it is never shown on the public stable page or to other players.
- **Storage & limit:** persisted on the account (`users.stable_note`, nullable
  `TEXT`), up to **2000 characters**. The cap is enforced in validation (backend Zod
  schema + `updateUserProfile`, and the Profile-page form), not by a column type.
- **Editing:** done on the Profile page (`/profile`), in a dedicated "Stable Notes"
  card with an expandable multi-line textarea, a live `n/2000` counter, and the same
  save/validation flow as the rest of the profile. Saving an empty (or
  whitespace-only) note clears it.
- **Display on the dashboard:** rendered read-only at the end of the notification
  stack as an info-variant panel (`StableNoteCard`), matching the other dashboard
  notifications (left accent, 📝 icon, `bg-primary/10 border-primary`). Line breaks
  and paragraphs are preserved (`whitespace-pre-wrap`). It links to `/profile` to
  edit and is **not dismissible** — it is persistent state, not an alert.
- **Hidden when empty:** a stable with no note shows nothing, so the feature costs no
  screen space for players who do not use it.

### Component Hierarchy

```
DashboardPage.tsx ✅
├── Navigation (global component)
├── Dashboard Header (inline)
├── DashboardNotification (unified, repeated per notification)
│   ├── SeasonPhaseCard first (preparation + cycle 1 only, info variant)
│   └── Variants: success, warning, danger, info
├── dashboard/OverviewRow.tsx ✅  [Spec #48]
│   │   grid-cols-1 lg:grid-cols-3 — fixed left-to-right tile order
│   ├── dashboard/PrestigeTile.tsx ✅
│   ├── dashboard/TodaysBattlesTile.tsx ✅
│   ├── dashboard/CreditsTile.tsx ✅
│   └── dashboard/DashboardTile.tsx ✅ (shared, used by all three)
│       ├── Container, H3 heading step, reserved content height
│       ├── The only stat-value colour map on the row
│       ├── Loading and error states with identical geometry
│       └── Content primitives: Stat, Progress, Lines, Prompt, Note
├── Match Section (conditional)
│   ├── UpcomingMatches.tsx ✅
│   │   ├── League matches
│   │   ├── Tournament matches
│   │   └── Scrollable container
│   └── RecentMatches.tsx ✅
│       ├── Match history
│       ├── Outcome color coding
│       └── Scrollable container
├── My Robots Section (conditional)
│   └── RobotDashboardCard.tsx (repeated) ✅
│       ├── Portrait placeholder
│       ├── HPBar.tsx ✅
│       ├── BattleReadinessBadge.tsx ✅
│       ├── Stats display
│       └── Click navigation
└── Empty State (conditional) ✅
    └── Onboarding content
```

---

## Design Specifications

### Design System Alignment

**Colors** (✅ Implemented):
```css
background: #0a0e14          /* Deep space black */
surface: #1a1f29             /* Dark panel */
surface-elevated: #252b38    /* Raised cards */
primary: #58a6ff             /* Cyan-blue */
success: #3fb950             /* Green */
warning: #d29922             /* Amber */
error: #f85149               /* Red */
text-primary: #e6edf3        /* Off-white */
text-secondary: #8b949e      /* Gray */
text-tertiary: #57606a       /* Muted gray */
```

**Typography** (✅ Implemented):
- Page Title (H1): `text-3xl font-bold` (30px)
- Section Headers: `text-2xl font-semibold` (24px) → Reduced to `text-lg` in v1.3
- Card Headers: `text-lg font-semibold` (18px) → Reduced to `text-base` in v1.3
- Body Text: `text-sm` (14px) → Reduced to `text-xs` in v1.3
- Labels: `text-xs` (12px)

**Spacing** (✅ Implemented):
- Card Padding: p-4 (16px) - reduced from p-6
- Card Spacing: space-y-2 (8px) - reduced from space-y-4
- Grid Gap: gap-6 (24px) for main sections
- Grid Gap: gap-4 (16px) for robot cards

**Motion** (✅ Implemented):
- HP bar transitions: 300ms ease-out
- Card hover: 150ms ease-out
- Button hover: 200ms ease-out

---

## Technical Implementation

### Frontend Architecture

**State Management** (`DashboardPage.tsx`):
```typescript
// Robot data
const [robots, setRobots] = useState<Robot[]>([]);

// Notifications
const [notifications, setNotifications] = useState<Notification[]>([]);

// User data from AuthContext
const { user, logout } = useAuth();
```

**Data Fetching** (all reads issued from `hooks/useDashboardData.ts`):
- Robots: `GET /api/robots`
- Overview Row: `GET /api/dashboard/current-cycle` — the one read behind all three tiles.
  Unlike the optional reads beside it, a failure here sets an explicit error rather than
  failing silently, because three tiles depend on it. The same effect calls `refreshUser()`
  exactly once, so the balance and prestige total describe the same moment as the
  current-cycle figures next to them; a rejection is swallowed and the context values stand.
- Matches: `GET /api/matches/upcoming`, `GET /api/matches/history`
- **Not fetched for tile rendering**: `GET /api/user/stats` and `GET /api/finances/summary`.
  Both left the Dashboard with `StableStatistics` and `FinancialSummary` (Spec #48).

**Performance Optimizations**:
- Single API call per data source
- Efficient React rendering
- CSS transitions (GPU-accelerated)
- Conditional rendering (hide sections when empty)

**Responsive Design**:
- Desktop (≥1024px): 3-column robot grid, 3-column Overview Row
- Tablet (768-1023px): 2-column robot grid, stacked Overview Row
- Mobile (<768px): 1-column layout throughout; Battle_Slot times wrap rather than truncate

### Backend API

**Endpoint**: `GET /api/user/stats`

**Response Format**:
```typescript
{
  totalBattles: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;        // Percentage, 1 decimal place
  avgELO: number;         // Rounded to integer
  highestLeague: string | null;
  totalRobots: number;
  robotsReady: number;    // HP full + weapon equipped
}
```

**Counting rule** (`services/auth/userProfileService.getStableStats`):
- `totalBattles`/`wins`/`losses`/`draws` count each battle once per stable: the sum of the
  stable's robot career counters minus the shared-side overlap from
  `services/auth/stable-battle-overlap.ts`. A team battle (tag team, 2v2/3v3 League,
  2v2/3v3 tournament) adds +1 to every member's counter, so a side on which the stable
  fielded k robots is k counter entries for one battle; the k − 1 surplus is subtracted under
  that side's `battles.winning_side` outcome (never `battle_log`). Per-robot counters are
  unchanged.
- Tag-team standings are read for `highestTagTeamLeague` only; their W/L/D are already inside
  the robot counters and are not added again (before this fix a same-stable tag-team battle
  counted three times).
- Byes count as battles (and wins), once per stable, exactly as the robot counters record
  them. Placement modes (KotH, Grand Melee) are not in these totals.
- Two of the stable's teams meeting (possible in tournaments) count as one win and one loss.
- `cycleChanges.wins`/`losses` follow the same rule: audit rows sharing a battle and a result
  count once.
- The same rule produces every other counter-based stable total: the admin Players list and
  detail summary (`getEngagementPlayers`, `getRecentUserActivity`) and the season archive's
  `stable_season_archives` record, through the batch `getStableBattleOverlapsByUser` (one
  query for the whole list or archive batch).
- Stable View (`stableViewService.getStableProfile`) counts distinct battle rows instead and
  still differs in three cases: it includes tournament byes (1v1, 2v2, 3v3; their Bye_Mode_Table
  entry has `updatesElo: false`, so the robot counters never record them); a same-stable 1v1
  meeting is one win there but a win and a loss here, and a same-stable draw is one draw there
  but one per side here; a legacy team row with a `winner_id` but no `winning_side` is not
  counted there but stays in the robot counters here. Aligning them would change how one of the
  two views counts byes, so they are left as they are.

**Edge Cases Handled**:
- 0 robots → Returns all zeros
- 0 battles → Win rate 0%
- Null leagues → Filtered properly
- Robot readiness calculation: currentHP === maxHP && mainWeapon !== null

**Other Endpoints Used**:
- `GET /api/robots` - User's robots with full data
- `GET /api/finances/summary` - Financial overview
- `GET /api/matches/upcoming` - Upcoming matches
- `GET /api/matches/history` - Recent matches

---

## Review Comments Responses

This section addresses all review comments from v1.1:

### 1. Quick Actions vs Notifications ✅
**Comment**: "Do we want Quick Action buttons or do we want the player to use the underlying pages?"

**Decision**: Notifications + Links approach
- Dashboard shows prominent notification banners for issues requiring attention
- Each notification has an actionable button that links to the appropriate page
- Quick Action buttons removed in v1.3 (not needed with notification system)
- **Status**: ✅ Complete - Notification system implemented, Quick Actions removed

### 2. Battle Readiness Indicators ✅
**Comment**: "What is this? Isn't this on a robot level instead of stable level?"

**Decision**: Show on both levels
- Dashboard (Stable Level): Badge on each robot card shows ready/needs repair/no weapon
- Dashboard (Cockpit Level): Notification banner if any robot needs attention
- Robot Detail Page: Full repair interface with costs and actions
- **Status**: ✅ Complete - Badges on cards + notification system

### 3. Robot Card vs /robots Page ✅
**Comment**: "How is this different from the robot card on /robots?"

**Decision**: Dashboard cards are summary/preview, /robots is detailed management
- Dashboard Card: Portrait placeholder (96x96), HP bar, battle readiness, basic stats, click to detail
- /robots Page: Full management interface, repair actions, weapon equipping, upgrades
- **Status**: ✅ Complete - Compact dashboard cards link to detail pages

### 4. Tournament vs League Information ✅
**Comment**: "Do we need information on tournament matches? Separate League from Tournament information?"

**Decision**: Show both, visually separated
- UpcomingMatches: Shows both types with visual distinction
  - League matches: Standard border, league tier color, scheduled time
  - Tournament matches: Gold/yellow border, trophy icon, round information
- **Status**: ✅ Complete - Both types displayed with visual separation

### 5. Prominent Warnings/Notifications ✅
**Comment**: "Would it be beneficial to have some sort of action displayed prominently?"

**Decision**: Yes - Critical notifications at top of dashboard
- Location: Immediately below header, above all other content
- Types: Danger (red), Warning (yellow), Info (blue)
- Features: Icon, message, actionable button
- **Status**: ✅ Complete - Notification system implemented

### 6. Stable Name Editing ⏳
**Comment**: "I think we have Stable Name in the database, but no means to change it"

**Decision**: Phase 2 feature
- Current: Display stable name in header (shows "{username}'s Stable")
- Future: Add edit functionality (modal or inline edit)
- **Status**: ⏳ Display implemented, editing deferred to Phase 2

### 7. Prestige Prominence ✅
**Comment**: "Current prestige? This is the most important stat on Stable level"

**Decision**: Prestige is now most prominent stat
- Location: Top of Stable Overview card (first stat)
- Display: Large text, purple/info color
- Visibility: Shows before all other stats
- **Status**: ✅ Complete - Prestige displayed prominently in Financial Summary

### 8. Additional Stable Stats ⏳
**Comments**: "Trophies / Achievements? Tournament wins? Robot with highest fame?"

**Decision**: Future enhancements
- Current MVP: Prestige, total battles, win rate, avg ELO, highest league, robot counts
- Phase 2: Tournament wins count, trophy display
- Phase 3: Achievements system, fame leaderboard
- **Status**: ⏳ Core stats complete, achievements deferred

### 9. Repair Actions Location ✅
**Comment**: "Repair here or repair on /robots?"

**Decision**: Link from dashboard, repair on /robots
- Dashboard: Shows "needs repair" status, click navigates to /robots page
- Robot Detail Page: Full repair interface with cost breakdown
- **Status**: ✅ Complete - Links to /robots page (v1.4 fix)

### 10. Robot Card Responsive Layout ✅
**Comment**: "How many cards on a row? Responsive? What if a user has 10 robots?"

**Decision**: Responsive grid with scroll
- Mobile: 1 card per row
- Tablet: 2 cards per row
- Desktop: 3 cards per row
- Many Robots: All cards visible in grid, page scrolls naturally
- **Status**: ✅ Complete - Responsive grid implemented

### 11. Shield Bar Removal ✅
**Comment**: "What is a shield bar? Why would that matter here? Shields are always full"

**Decision**: Shield bars removed
- Reasoning: Shields regenerate after each battle, always at full
- Not relevant for battle readiness assessment
- **Status**: ✅ Complete - Shield bars not implemented

### 12. Component Reuse ✅
**Comments**: "Are these all new? We already have an HP bar on /robots?"

**Decision**: Reuse and standardize
- HPBar: Created as reusable component, used on both dashboard and /robots
- BattleReadinessBadge: New reusable component
- RobotDashboardCard: New component specific to dashboard (compact view)
- **Status**: ✅ Complete - Reusable components created

---

## Known Issues & Future Enhancements

### Phase 2: Planned Enhancements (NOT IMPLEMENTED)

**1. Stable Name Editing**
- Inline editing of stable name
- Backend storage of custom stable names
- Validation (length, profanity filter)

**2. Tournament Wins Counter**
- Track tournament victories
- Display in Stable Statistics
- Requires backend schema update

**3. Expected Winnings Display**
- Show prize pools for upcoming matches
- Requires backend calculation
- Display in match cards

**4. Achievement/Trophy System**
- Achievement badges display
- Trophy icons for milestones
- Notification toasts for achievements

**5. Enhanced Prestige Display** ❌ **NOT IMPLEMENTED**

**Status**: ❌ **NOT IMPLEMENTED**

**Reference**: See [PRD_PRESTIGE_AND_FAME.md](../game-systems/PRD_PRESTIGE_AND_FAME.md) for complete prestige system specification.

**Current Implementation**:
- Prestige displayed as numeric value in Financial Summary component
- Shows: "Prestige: 1,250"
- No additional context or progression information

**User Story**: "As a player, I want to understand my prestige rank and see my progress toward the next tier so I can track my stable's reputation growth."

**Required Enhancements**:

**a) Prestige Rank Title Display**
- Show rank tier based on prestige value
- Rank tiers (from PRD_PRESTIGE_AND_FAME.md):
  - Novice: 0-999 prestige
  - Established: 1,000-4,999 prestige
  - Veteran: 5,000-9,999 prestige
  - Elite: 10,000-24,999 prestige
  - Champion: 25,000-49,999 prestige
  - Legendary: 50,000+ prestige

**Example Display**:
```
Prestige: 1,250 ⭐ (Established)
```

**b) Progress Bar to Next Threshold**
- Visual progress bar showing advancement to next tier
- Display current/required prestige
- Color-coded by tier (bronze → silver → gold → platinum → diamond → legendary)

**Example Display**:
```
Prestige: 1,250 ⭐ (Established)
▓▓░░░░░░░░ 25% to Veteran (1,250 / 5,000)
```

**c) Next Unlock Preview**
- Show closest facility level that requires prestige
- Display prestige requirement and benefit
- Link to facilities page

**Example Display**:
```
Prestige: 1,250 ⭐ (Established)
▓▓░░░░░░░░ 25% to Veteran (1,250 / 5,000)

Next Unlock: Training Facility Level 4 (requires 1,000 prestige) ✓
Coming Soon: Roster Expansion Level 4 (requires 1,000 prestige) ✓
```

**d) Explanatory Tooltip**
- Hover/click tooltip explaining prestige system
- Show how to earn prestige
- Link to prestige leaderboard

**Tooltip Content**:
```
╔═══════════════════════════════════════╗
║ PRESTIGE SYSTEM                       ║
╠═══════════════════════════════════════╣
║ Prestige represents your stable's    ║
║ reputation and success.               ║
║                                       ║
║ Your rank: Established (1,250)        ║
║ Next tier: Veteran (5,000)            ║
║                                       ║
║ Earn prestige by:                     ║
║ • Winning battles (5-75 per win)      ║
║ • Tournament victories (100-2,500)    ║
║ • Reaching milestones (50-500)        ║
║                                       ║
║ Benefits:                             ║
║ • Unlock advanced facility levels     ║
║ • Increase battle winnings (+5-20%)   ║
║ • Boost merchandising income          ║
║                                       ║
║ [View Prestige Leaderboard →]        ║
╚═══════════════════════════════════════╝
```

**UI Mockup - Enhanced Financial Summary**:
```
┌───────────────────────────────────────┐
│ Financial Overview                    │
├───────────────────────────────────────┤
│ Balance: ₡250,000                     │
│ Daily Net: +₡5,000                    │
│                                       │
│ Prestige: 1,250 ⭐ (Established) ℹ️   │
│ ▓▓░░░░░░░░ 25% to Veteran            │
│                                       │
│ Battle Bonus: +5%                     │
│                                       │
│ Next Unlock:                          │
│ Training Facility Lvl 4 ✓             │
└───────────────────────────────────────┘
```

**Implementation Requirements**:

**Backend**:
- No changes needed (prestige already in User model)
- Optional: Add `/api/user/prestige-info` endpoint with rank calculation

**Frontend**:
- ~~Update `FinancialSummary.tsx` component~~ — **largely delivered by Spec #48.** The
  prestige total, the progress bar toward the next Prestige_Gate and the percentage as text
  now live in `components/dashboard/PrestigeTile.tsx`, computed on the Frontend from
  `app/shared/utils/prestigeGates.ts`. `FinancialSummary.tsx` is deleted. What remains
  unbuilt from this proposal is the named rank label ("Established", "Veteran") and its
  tooltip.
- Add prestige rank calculation function
- Add tooltip component

**Priority**: P2 (Medium - Quality of Life)

**Estimated Effort**: 1-2 days
- Frontend: 1-2 days (UI components, calculations, tooltips)

### Phase 3: Advanced Features (NOT IMPLEMENTED)

**1. Loading Skeletons**
- Skeleton states while fetching data
- Improves perceived performance
- Prevents layout shift

**2. Real-Time Updates**
- WebSocket connection for live match results
- Toast notifications for completed battles
- Dashboard auto-refresh

**3. Robot Portraits**
- Actual robot images (256×256px or 128×128px)
- Portrait generation system
- Damage state visualization

**4. Advanced Statistics**
- Performance graphs
- Trend indicators (arrows for improving stats)
- Comparison with other stables

**5. Stable Customization**
- Background themes
- Custom color schemes
- Profile badges and titles

**6. Advanced Filtering & Sorting**
- Sort robots by: ELO, HP, League, Wins, Name
- Filter robots by: League, HP status, Readiness
- Search robots by name

---

## Testing

### Manual Testing Checklist

#### Phase 1 & 2 Features
- [x] Dashboard loads without errors
- [x] Design system colors applied throughout
- [x] Notification system displays correctly
- [x] Notifications navigate to correct pages
- [x] Stable statistics calculate correctly
- [x] Financial summary displays correctly
- [x] Robot cards display all information
- [x] HP bars show correct colors
- [x] Battle readiness badges show correct status
- [x] Robot cards navigate to detail pages
- [x] Match sections display league and tournament matches
- [x] Match sections are scrollable
- [x] Empty state shows when no robots
- [x] Responsive layout works (mobile/tablet/desktop)

#### Browser Testing
- [ ] Chrome (desktop)
- [ ] Firefox (desktop)
- [ ] Safari (desktop)
- [ ] Chrome (mobile)
- [ ] Safari (iOS)

#### Edge Cases
- [x] Works with 0 robots (empty state)
- [x] Works with 1 robot
- [x] Works with 10+ robots
- [x] Works with 0 battles
- [x] Works with no upcoming matches
- [x] Low balance warning appears
- [x] Multiple robots needing repair show count

### Accessibility

**Implemented**:
- Keyboard accessible controls
- Semantic HTML elements
- Proper focus states on interactive elements

**To Verify**:
- [ ] Screen reader announces notifications correctly
- [ ] ARIA labels for icon-only elements
- [ ] Color contrast meets WCAG AA standards
- [ ] Keyboard navigation works without mouse

---

## Success Metrics

### Phase 1 & 2 (✅ ACHIEVED)
- ✅ Visual transformation (table → cards)
- ✅ Health status at a glance (HP bars)
- ✅ Battle readiness clear (badges)
- ✅ Aggregate performance metrics (stats panel)
- ✅ Design system compliant (100%)
- ✅ Responsive design (mobile to desktop)
- ✅ Enhanced onboarding (empty state)
- ✅ Notification system for actionable alerts
- ✅ Compact "cockpit" layout (40% more space-efficient)
- ✅ Both league and tournament matches visible

### Phase 2 & 3 (Future)
- Loading skeletons for smooth UX
- Real-time updates via WebSocket
- Robot portrait system
- Stable name editing
- Achievement/trophy system
- Advanced statistics and graphs
- WCAG AA accessibility compliance

---

## File Structure

### Backend Files
```
app/backend/src/routes/
├── user.ts                    # ✅ GET /api/user/stats endpoint (no longer read by the Dashboard)
└── dashboardCycle.ts          # ✅ GET /api/dashboard/current-cycle (Spec #48)

app/backend/src/services/dashboard/
├── cycleProgressService.ts    # ✅ Current-cycle aggregate behind the Overview Row
└── cycleWindow.ts             # ✅ Midnight-UTC cycle window resolution
```

### Frontend Components
```
app/frontend/src/components/
├── HPBar.tsx                  # ✅ Reusable HP bar component
├── BattleReadinessBadge.tsx   # ✅ Status badge component
├── RobotDashboardCard.tsx     # ✅ Compact robot card
├── UpcomingMatches.tsx        # ✅ Upcoming matches (updated)
├── RecentMatches.tsx          # ✅ Recent matches (updated)
└── dashboard/                 # ✅ Overview Row (Spec #48)
    ├── DashboardTile.tsx      #    Shared tile: container, heading, colours, states
    ├── OverviewRow.tsx        #    grid-cols-1 lg:grid-cols-3, fixed tile order
    ├── PrestigeTile.tsx
    ├── TodaysBattlesTile.tsx
    ├── CreditsTile.tsx
    ├── placementFormatting.ts
    ├── types.ts
    └── index.ts

Removed by Spec #48: StableStatistics.tsx, FinancialSummary.tsx
```

### Frontend Pages
```
app/frontend/src/pages/
└── DashboardPage.tsx          # ✅ Main dashboard page (major refactor)
```

### Frontend Hooks
```
app/frontend/src/hooks/
├── useDashboardData.ts             # ✅ Every Dashboard read, one userId-keyed effect
└── useAcknowledgedPrestigeLevel.ts # ✅ Prestige unlock acknowledgement
```

### Frontend Utils
```
app/frontend/src/utils/
├── userApi.ts                 # ✅ User API utilities
├── dashboardApi.ts            # ✅ GET /api/dashboard/current-cycle client
└── dashboardNotifications.ts  # ✅ Notification stack assembly
```

### Styles
```
app/frontend/src/
└── index.css                  # ✅ Custom scrollbar styling
```

---

## Code Statistics

### Implementation Metrics
- **Files Changed**: 9 files (6 new, 3 modified)
- **Lines Added**: ~600
- **Lines Modified**: ~80
- **Total Effort**: ~3-4 hours
- **Design System Compliance**: 100%
- **PRD Compliance**: Phase 1 & 2 complete

### Size Improvements

*Historical (February 2026). The two cards these figures measured — Stable Overview and
Financial Overview — were deleted by Spec #48 and replaced by the three-tile Overview Row,
so the two card-height figures no longer describe anything on the page.*

- ~~Stable Overview height: -67%~~ (component deleted)
- ~~Financial Overview height: -30%~~ (component deleted)
- Dashboard height (with data): -30%
- Match container: Scrollable (max 400px)
- Information density: High ↑

---

## Decision Record: Overview Row Time Basis (Spec #48)

**The Dashboard states current-cycle figures against the last completed cycle.** A cycle
runs from one midnight UTC settlement boundary to the next; the current-cycle figure covers
that boundary up to the moment of the request.

This is a real, moving figure rather than a rounding of a daily total: credits, prestige and
fame are awarded at battle completion, and there are nine battle slots a day, so a player's
totals move up to nine times between logins. Only passive income and operating costs wait
for settlement.

Three alternatives were rejected:

- **Rolling 24 hours** — figures shrink between refreshes as events age out of the window. A
  module whose job is to show momentum cannot have its numbers fall because time passed.
- **Since last login** — `lastLoginAt` is written at login as a fire-and-forget update, so by
  the time the Dashboard's requests land the window is already empty. The tier-changes
  endpoint uses a fixed 24h window specifically to dodge this race; that precedent rules the
  approach out rather than inviting a second workaround.
- **Last completed cycle only** — static for a whole day, in the most prominent position on
  the page.

The tier-change notification keeps its fixed 24h window, and that is not an inconsistency: a
tier change is an event, shown once, that either happened or did not. A total is a quantity,
so it needs a period with edges.

**Nine lifetime stats were removed rather than rehomed**: `highestELO`, `highestLeague`,
`highestTagTeamLeague`, `totalRobots`, `totalBattles`, lifetime wins, lifetime losses,
lifetime draws and lifetime win rate. None of them can change within a day, which is the
opposite of what the first module on a landing page should carry. They need no new home —
per-robot detail pages and league standings already show them, and `GET /api/user/stats`
still returns every field unchanged for those consumers.

---

## Appendix: Visual Mockups

### Desktop View (1920×1080)

```
┌─────────────────────────────────────────────────────────────────┐
│ Navigation Bar (Direction B logo)                               │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ Command Center                        username's Stable         │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ ⚠️ Robot X needs repair (+2 more)          [View Robots]       │
└─────────────────────────────────────────────────────────────────┘

┌───────────────────────────┬─────────────────────────────────────┐
│ Stable Statistics         │ Financial Overview                  │
├───────────────────────────┼─────────────────────────────────────┤
│ Robots: 3    Ready: 1     │ Balance: ₡250,000                   │
│ Battles: 58  Win Rate: 60%│ Daily Net: +₡5,000                  │
│ Avg ELO: 1542  League: Slv│ Prestige: 1,250  Bonus: +25%        │
└───────────────────────────┴─────────────────────────────────────┘

┌───────────────────────────┬─────────────────────────────────────┐
│ Upcoming Matches          │ Recent Matches                      │
├───────────────────────────┼─────────────────────────────────────┤
│ [Scrollable, max 5]       │ [Scrollable, max 5]                 │
└───────────────────────────┴─────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ My Robots                                                       │
├─────────────────────────────────────────────────────────────────┤
│ ┌──────────────┬──────────────┬──────────────┐                 │
│ │ [96x96]      │ [96x96]      │ [96x96]      │                 │
│ │ Thunder Bot  │ Steel Fist   │ Apex Hunter  │                 │
│ │ [✓Ready]     │ [⚠Repair]    │ [✓Ready]     │                 │
│ │ HP: ████ 85% │ HP: ██░░ 45% │ HP: ████ 95% │                 │
│ │ ELO: 1542    │ ELO: 1398    │ ELO: 1625    │                 │
│ └──────────────┴──────────────┴──────────────┘                 │
└─────────────────────────────────────────────────────────────────┘
```

### Empty State View

```
┌─────────────────────────────────────────────────────────────────┐
│ Command Center                        newplayer's Stable        │
└─────────────────────────────────────────────────────────────────┘

┌───────────────────────────┬─────────────────────────────────────┐
│ Stable Statistics         │ Financial Overview                  │
│ (All zeros)               │ Balance: ₡500,000                   │
└───────────────────────────┴─────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                  Welcome to Your Stable!                        │
│                                                                 │
│  You're ready to build your robot fighting empire.             │
│  Here's how to get started:                                    │
│                                                                 │
│  ┌──────────────────┬──────────────────┐                       │
│  │ 1. Upgrade       │ 2. Create Robot  │                       │
│  │    Facilities    │                  │                       │
│  └──────────────────┴──────────────────┘                       │
│  ┌──────────────────┬──────────────────┐                       │
│  │ 3. Equip Weapons │ 4. Enter Battles │                       │
│  └──────────────────┴──────────────────┘                       │
│                                                                 │
│              [Get Started]                                      │
│                                                                 │
│  You have ₡500,000 to spend on upgrades and robots.            │
└─────────────────────────────────────────────────────────────────┘
```

---

## Onboarding System Integration

**Status**: ✅ **IMPLEMENTED**

**Reference**: See [../game-systems/PRD_ONBOARDING_SYSTEM.md](../game-systems/PRD_ONBOARDING_SYSTEM.md) for complete onboarding system specification.

The dashboard serves as the primary entry point for the new player onboarding tutorial system. The existing "Welcome to Your Stable" empty state has been replaced with an interactive onboarding trigger for new users.

### Onboarding Trigger Behavior

The dashboard conditionally renders onboarding content based on the user's `hasCompletedOnboarding` and `onboardingStep` fields from the User model.

**New Users (`hasCompletedOnboarding = false`, `onboardingStep = 1`)**:
- The existing 4-step "Welcome to Your Stable" getting started guide is replaced
- Displays a "Start Your Journey" section with a prominent "Begin Interactive Tutorial" button (primary CTA)
- Shows brief description: "Learn strategic decisions in 5 guided steps"
- The tutorial covers roster strategy, facility timing, budget allocation, robot creation, weapon education, and battle readiness

**Incomplete Onboarding (`hasCompletedOnboarding = false`, `onboardingStep > 1`)**:
- Displays a "Resume Tutorial" button instead of "Begin Interactive Tutorial"
- Shows a progress indicator: "Continue from Step X of 5"
- Includes a brief reminder of the last completed step to re-orient the player
- A compact progress indicator also appears in the dashboard header as a "Complete Setup" call-to-action badge

**Completed Users (`hasCompletedOnboarding = true`)**:
- Normal dashboard experience with no onboarding prompts
- All onboarding UI elements are hidden
- Existing dashboard sections (Stable Statistics, Financial Summary, Robot Cards, Matches) display as documented above

### Visual Mockup - Onboarding Trigger (New User)

```
┌─────────────────────────────────────────────────────────────────┐
│ Command Center                        newplayer's Stable        │
└─────────────────────────────────────────────────────────────────┘

┌───────────────────────────┬─────────────────────────────────────┐
│ Stable Statistics         │ Financial Overview                  │
│ (All zeros)               │ Balance: ₡3,000,000                 │
└───────────────────────────┴─────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                  🚀 Start Your Journey                          │
│                                                                 │
│  Welcome, Commander! Before you dive into battle, let us       │
│  guide you through the key strategic decisions that will       │
│  shape your stable's future.                                   │
│                                                                 │
│  Learn about roster strategies, facility investments,          │
│  weapon loadouts, and budget allocation in 5 guided steps.     │
│                                                                 │
│              [Begin Interactive Tutorial]                        │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Visual Mockup - Resume Tutorial (Incomplete Onboarding)

```
┌─────────────────────────────────────────────────────────────────┐
│ Command Center                [Complete Setup ▓▓▓░░░░░░ 2/5]   │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                  📋 Continue Your Setup                          │
│                                                                 │
│  You're making progress! Pick up where you left off.           │
│                                                                 │
│  Continue from Step 2 of 5: Facility Investment                │
│  ▓▓▓░░░░░░ 20% complete                                       │
│                                                                 │
│              [Resume Tutorial]                                   │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Implementation Details

**Frontend Changes** (`DashboardPage.tsx`):
- Reads `hasCompletedOnboarding` and `onboardingStep` from user context
- Conditionally renders onboarding trigger or normal empty state
- "Begin Interactive Tutorial" navigates to the OnboardingContainer component
- "Resume Tutorial" navigates to OnboardingContainer starting at the user's current step
- Progress indicator in header uses compact badge format

**Backend Dependencies**:
- `GET /api/onboarding/state` - Fetches current tutorial state
- User model fields: `hasCompletedOnboarding`, `onboardingStep`

**Related Components**:
- `OnboardingContainer` - Main tutorial orchestration component
- `ProgressIndicator` - Visual step progress bar
- `OnboardingContext` - React context for tutorial state management

---

**End of Document**

