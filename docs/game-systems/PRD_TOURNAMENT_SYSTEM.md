# Product Requirements Document: Tournament System

**Project**: Armoured Souls  
**Document Type**: Product Requirements Document (PRD)  
**Version**: v1.16
**Date**: December 2, 2026
**Status**: ✅ Implemented & Verified 

**Revision History**:

v1.0 (Feb 5, 2026): Initial PRD created  
v1.1 (Feb 5, 2026): Review done by Robert Teunissen  
v1.2 (Feb 5, 2026): Review comments addressed - reward system redesigned, bye match handling updated, battle-readiness clarified  
v1.3 (Feb 5, 2026): Corrections after implementation - rewards scaled down, participation rewards added, bye match rules clarified  
v1.4 (Feb 5, 2026): Frontend implementation - Admin page UI complete with tournament management  
v1.5 (Feb 5, 2026): Frontend My Robots page - Tournament matches now display in upcoming matches with badges  
v1.6 (Feb 5, 2026): Frontend Battle History - Tournament battles now display with badges, round names, and visual distinction  
v1.7 (Feb 5, 2026): Public Tournaments Page - Added dedicated tournament viewing page for all users at /tournaments  
v1.8 (Feb 5, 2026): Bug fixes and enhancements - Fixed Prisma relation, corrected robots remaining calculation, added comprehensive tournament details modal with user participation tracking. **Implementation Phases 1-6 marked complete.**  
v1.9 (Feb 5, 2026): Major improvements - Added draw handling with HP tiebreaker, match/bye distinction, ELO and stable name display, pagination for large tournaments, tournament session logs, battle type filter in admin. **All 9 user-reported issues resolved.**  
v1.10 (Feb 5, 2026): Critical bug fix - Removed non-existent `stableName` field from User queries that was breaking admin panel and tournament hub. Uses `username` as stable identifier.
v1.11 (Feb 10, 2026): Consolidated Version
v1.12 (Sep 1, 2026): Spec #50 — generated tournament byes remain expected Upcoming Matches until current-round processing; resolved byes appear once in Recent Battles; shared all-mode Bye_Card terminology and durable markers documented.\
v1.13 (Oct 15, 2026): #536 — battle-time forfeits (solo and team), double forfeit advances the higher seed, and the match failure policy including product decision R1 (an errored unfought match is cancelled and the higher seed advances with no rewards). See User Story 2.6.
v1.14 (Oct 29, 2026): Admin Tournaments page redesigned; admin management endpoints removed (create, execute-round, list, detail, history, eligible-robots) in favour of the scheduler and a read-only `GET /api/admin/tournaments/overview`. See `docs/guides/ADMIN_PANEL_GUIDE.md` §Tournaments.
v1.15 (Nov 6, 2026): #576 — one prestige table for 1v1, 2v2 and 3v3 tournaments, by rounds remaining (final 250, semi 150, quarter 90, R16 55, R32 35, R64 20, R128 10, earlier 5), once per winning stable; the +500 championship bonus, the bracket-size factor on prestige, the team stepped curve and its × team size are removed.
v1.16 (Dec 2, 2026): Player Tournaments page (`/tournaments`) redesigned to fit one desktop screen: one compact card per running tournament (1v1, 2v2, 3v3) with the round, days to the final and the player's entries (in with the next opponent, bye, out in round N), then this season's champions one line each. Fed by `GET /api/tournaments/overview`, which resolves the entries on the server; the dashboard tournament card and champion notice read it too. `GET /api/tournaments` (the full list with every bracket row) is removed. Entry requires a tournament booking in the Booking Office and an armed robot/team at the draw.

---

**Related Documents**: 
- [PRD_MATCHMAKING.md](PRD_MATCHMAKING.md) - Matchmaking system architecture
- [PRD_ECONOMY_SYSTEM.md](PRD_ECONOMY_SYSTEM.md) - Financial integration
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) - Current database structure

---

## Executive Summary

This PRD defines the requirements for implementing a **Tournament System** for Armoured Souls. The tournament system introduces a new competitive format alongside the existing league battles, enabling robots to compete in structured elimination events with enhanced rewards and prestige.

**Key Features:**
- **Tournament Framework**: Flexible architecture supporting multiple concurrent tournaments with various formats
- **Single Elimination Tournament**: First tournament type where all available robots compete in knockout rounds
- **Automatic Progression**: Tournaments run continuously - when one completes, a new one begins
- **Admin Integration**: Triggerable manually or as part of the daily cycle
- **Financial Integration**: Full compliance with existing economy system (participation credits, win rewards, streaming income)
- **Battle Variety**: New "tournament" battle type alongside "league" battles

**Success Criteria**: Players can participate in tournaments alongside league battles, view tournament brackets and progress, earn enhanced rewards for tournament victories, and experience continuous competitive events that drive engagement.

---

## Background & Context

### Current State

**What Exists:**
- ✅ Complete battle system with combat simulator
- ✅ Matchmaking and scheduling system for league battles
- ✅ Financial system with battle rewards, operating costs, and income streams
- ✅ Battle types: Currently only "league" battles
- ✅ ScheduledMatch model for upcoming battles
- ✅ Battle model with complete tracking (damage, ELO, rewards, battle logs)
- ✅ Admin endpoints for daily cycle management
- ✅ Robot battle readiness system (HP, weapons, yield threshold)

**What's Missing:**
- ❌ Tournament framework architecture
- ❌ Tournament bracket/pairing logic
- ❌ Tournament state management (rounds, progression)
- ❌ Tournament-specific battle rewards
- ❌ Tournament display UI (brackets, progress)
- ❌ Multiple upcoming match support per robot
- ❌ Tournament history tracking

### Why Tournaments Matter

Tournaments provide:
- **Narrative Structure**: Clear beginning, middle, and end with climactic finals
- **Enhanced Rewards**: Higher stakes battles with bigger payouts
- **Prestige Opportunities**: Championship titles and fame accumulation
- **Engagement Driver**: Continuous competitive events maintain player interest
- **Strategic Depth**: Different optimal strategies for tournament vs. league play
- **Community Building**: Shared tournament experiences create player stories

The continuous tournament model ensures:
- **Always-On Competition**: Players always have tournament opportunities
- **No Downtime**: Seamless transition between tournament cycles
- **Multiple Match Types**: Robots can have both league and tournament matches scheduled

---

## Goals & Objectives

### Primary Goals

1. **Flexible Tournament Framework**: Support multiple concurrent tournaments with different formats
2. **Single Elimination Implementation**: First tournament type with knockout progression
3. **Seamless Integration**: Works alongside existing league battles without conflicts
4. **Enhanced Rewards**: Tournament victories provide greater rewards than league battles
5. **Admin Control**: Tournaments triggerable manually and via daily cycle automation

### Success Metrics

- Tournaments successfully run alongside league battles with sequential execution
- Robots can have multiple upcoming matches (league + tournament)
- Tournament brackets properly handle power-of-2 sizing (bye matches for highest seeds)
- Financial rewards correctly calculated based on tournament size and round
- Tournament battles appear in battle history with proper categorization
- Admin can manually trigger tournaments and include in daily cycle
- Tournament state persists correctly across rounds
- Winner determination and new tournament creation work automatically
- **Battle Readiness**: Each tournament cron repairs the robots still in its own bracket immediately before the round runs, so every competitor starts its match at full HP. Robots eliminated from the bracket are not repaired — they have no remaining match, and repairing them every daily round would charge for battles they cannot fight (issue #411).


### Non-Goals (Out of Scope for Initial Release)

- **Team tournaments (2v2, 3v3)**: Future feature, not in initial release
- **Swiss-style tournaments**: Single elimination only for now
- **Player-created tournaments**: Admin-only in Phase 1
- **Tournament bracketing UI**: Simple list view initially, full brackets later
- **Tournament registration system**: All available robots auto-enter
- **Prize pools**: Fixed rewards initially, prize pools in future versions

---

## User Stories & Requirements

### Epic 1: Tournament Framework

**As a developer**, I need a flexible tournament framework so that multiple tournament types can run concurrently.

#### User Story 1.1: Tournament Model
- **As a developer**, I need a Tournament database model to track tournament state
- **Acceptance Criteria:**
  - Tournament model includes: id, name, tournamentType, status, currentRound, maxRounds, totalParticipants, createdAt, startedAt, completedAt, winnerId
  - Tournament statuses: "pending", "active", "completed"
  - Tournament types: "single_elimination" (extensible for future types)
  - Can query active tournaments
  - Can track tournament progression through rounds
  - **totalParticipants** field stores initial robot count for reward scaling calculations
  - Current round number and timing visible for UI display

#### User Story 1.2: Tournament Match Model
- **As a developer**, I need a TournamentMatch model to track individual tournament battles
- **Acceptance Criteria:**
  - Links to parent Tournament
  - Includes: round number, match number in round, robot1Id, robot2Id, winnerId, battleId
  - Supports bye matches (one robot, no opponent)
  - Can query matches by tournament and round
  - Links to Battle record after execution
 
#### User Story 1.3: Multiple Tournaments
- **As a system**, I need to support multiple concurrent tournaments
- **Acceptance Criteria:**
  - Multiple tournaments can be "active" simultaneously
  - Tournaments don't interfere with each other's progression
  - Each tournament tracks its own state independently
  - Different tournament types can run concurrently

### Epic 2: Single Elimination Tournament

**As a player**, I want to compete in single elimination tournaments so that I can earn prestige and test my robot against all competitors.

#### User Story 2.1: Tournament Creation
- **As an admin**, I can create a new single elimination tournament
- **Acceptance Criteria:**
  - Tournament includes all battle-ready robots (weapons equipped for loadout type)
  - Excludes bye-robot and robots already in active tournaments
  - Excludes robots with scheduled league matches (conflict avoidance)
  - Generates initial bracket with proper seeding (by ELO)
  - Handles odd numbers with bye matches in first round
  - Sets tournament to "active" status
 
#### User Story 2.2: Bracket Generation
- **As a system**, I need to generate proper single elimination brackets
- **Acceptance Criteria:**
  - Seeds robots by ELO rating (highest to lowest)
  - Calculates correct number of rounds: ceil(log2(participants))
  - **Bye Handling**: If participants not a power of 2, highest-seeded robots get byes to reach next power of 2
    - Example: 350 robots → 512-slot bracket → 162 byes for top 162 seeds
    - Example: 13 robots → 16-slot bracket → 3 byes for top 3 seeds
  - **Entire bracket is generated upfront** with placeholder matches for future rounds
  - Creates TournamentMatch records for all rounds at tournament creation
  - First round includes all real matches and bye matches
  - Future rounds have null robot IDs until winners are determined
  - Bracket structure enables visual display of full tournament progression

#### User Story 2.3: Round Execution
- **As a system**, I execute tournament rounds via battle orchestrator
- **Acceptance Criteria:**
  - Executes tournament battles directly (no ScheduledMatch for tournaments)
  - Battle records created with battleType: "tournament"
  - Battle execution uses same combat simulator as league battles
  - **Rewards are calculated based on tournament size and round**, not robot's league
  - Reward formula: `f(totalParticipants, currentRound, robotsRemaining)`
  - Battle records link back to TournamentMatch
  - Winners advance to next round automatically
  - Tournament progress is visible in admin UI 

#### User Story 2.4: Tournament Progression
- **As a system**, I progress tournaments through rounds automatically
- **Acceptance Criteria:**
  - After round completes, winners populate next round matches
  - Current round increments
  - Final round (1 match remaining) determines tournament winner
  - Winner recorded in Tournament.winnerId
  - Tournament status changes to "completed"
  - User's championshipTitles increments for winner
 
--> How are we going to display this? 

#### User Story 2.6: Forfeits and Failed Matches (#536)
- **As a system**, I check every match again when its round runs, and I never let one bad match stop the bracket
- **Acceptance Criteria:**
  - Each round is checked on the loadouts the robots have when it runs, not when the bracket was made
  - **Forfeit:** a robot without a main weapon forfeits; in 2v2/3v3 a team forfeits when any member is unarmed or the team is no longer eligible (short roster, member no longer subscribed). Both use one entry decision (`decideTeamTournamentEntry`) and one writer (`resolveForfeitEvent`)
  - A forfeit is not simulated. The ready side advances and is paid the round's bye-level reward; the forfeiter is eliminated with 0 credits and takes a normal loss in ELO. The bracket row becomes `status: 'forfeit'`
  - **Double forfeit:** the battle row is a draw (no credits, draw ELO) and the higher seed (`resolveHigherSeed`) advances in `tournament_matches.winnerId`
  - **Incomplete loadout with a main weapon:** fights as single for that match only
  - **Failed match (product decision R1):** an unexpected error with no fought battle linked does not eliminate both sides. The row becomes `status: 'cancelled'` with `winnerId` = the higher seed, who advances. Nobody is paid and no battle, ELO or stat change is written, except in one narrow window: an error after the battle row and the robots' ELO/stat updates but before `battleId` is linked leaves an unpaid, unlinked fought battle (see `PRD_BATTLE_DATA_ARCHITECTURE.md`, match failure policy). An errored final crowns the higher seed through the normal completion path (title and achievement, no match credits)
  - A match whose fought battle is already linked gets one in-run resume; if that fails, the row is finalised with that battle's winner. A failed bye advances its sole participant without reward
  - `advanceWinnersToNextRound` treats `completed`, `forfeit` and `cancelled` rows alike and never throws; `computeSeedings` eliminates the non-winner of any of them
  - The round executor (`executeSoloTournamentRound`, `executeTeamTournamentRound`) never throws for one match; the cycle always advances the bracket
  - The bracket shows FORFEIT and CANCELLED badges (`docs/prd_pages/PRD_BATTLE_HISTORY_PAGE.md`)

#### User Story 2.5: Continuous Tournaments
- **As a system**, I start a new tournament when one completes
- **Acceptance Criteria:**
  - On tournament completion, check if new tournament should start
  - Auto-create new tournament if sufficient battle-ready robots exist (minimum 4)
  - **All eligible robots participate** - no cooldown between tournaments
  - **Battle-readiness managed by daily cycle**: Auto-repair ensures robots are ready for their matches
  - Robots enter tournament fully repaired; daily cycle handles repair between tournament and league phases
  - Seamless transition - no manual intervention needed
  - Configurable via admin settings (auto-start on/off)

### Epic 3: Battle Integration

**As a player**, I want tournament battles to integrate seamlessly with the existing battle system.

#### User Story 3.1: Tournament Battle Type
- **As a system**, I categorize tournament battles separately from league battles
- **Acceptance Criteria:**
  - Battle.battleType supports "tournament" (existing: "league")
  - Tournament battles use same combat simulator
  - Tournament battles generate same detailed battle logs
  - **Rewards calculated using tournament-specific formula**: based on tournament size, round, and robots remaining
  - Battle reports display tournament context (tournament name, round, total participants)
  - **ELO changes apply normally** (league promotion depends on League Points, not ELO)

#### User Story 3.2: Multiple Upcoming Matches
- **As a player**, I can see all my upcoming matches (tournament + league)
- **Acceptance Criteria:**
  - Tournament matches displayed alongside league matches
  - UI displays match type clearly (league vs tournament)
  - Robots can have multiple tournament matches scheduled (future rounds)
  - Robots can also have league matches scheduled
  - **Battle readiness is binary**: Robot either has weapons equipped for its loadout type or not
  - Daily cycle auto-repair ensures robots are ready for scheduled matches 

#### User Story 3.3: Battle Reports
- **As a player**, I can view tournament battle results in my battle history
- **Acceptance Criteria:**
  - Battle history includes tournament battles
  - Tournament battles labeled clearly
  - Shows tournament name and round information
  - Links to tournament bracket view 
  - Same financial breakdown as league battles

### Epic 4: Financial Integration

**As a player**, I want to earn rewards for tournament participation and victories.

#### User Story 4.1: Tournament Rewards
- **As a player**, I earn rewards for tournament battles based on tournament size and progression
- **Acceptance Criteria:**
  - **Rewards NOT based on robot's league** - tournaments are cross-league
  - **Reward Formula**: Based on three factors:
    1. **Tournament Size**: `totalParticipants` at start
    2. **Current Round**: How far the robot has progressed
    3. **Robots Remaining**: Number of active competitors in current round
  - **Credits Formula**: `baseAmount × tournamentSizeMultiplier × roundProgressMultiplier`
    - `baseAmount = 20,000` (base tournament win reward)
    - `tournamentSizeMultiplier = 1 + (log10(totalParticipants / 10) × 0.5)` (conservative scaling)
    - `roundProgressMultiplier = currentRound / maxRounds`
    - Example: 100 robots, round 3/4 → multiplier = 1.5 × 0.75 = 1.125 → ₡22,500
    - Scales appropriately even for 100,000+ participant tournaments (₡28k for round 8/17)
  - **Prestige**: `TOURNAMENT_ROUND_PRESTIGE` by rounds remaining after the won round (final 250, semi 150, quarter 90, R16 55, R32 35, R64 20, R128 10, earlier rounds 5), the same for every tournament format and paid once per winning stable (#576)
    - Previously `15 × (currentRound / maxRounds) × tournamentSizeMultiplier`, +500 in the final
  - **Fame Formula**: `baseFame × (robotsRemaining / totalParticipants)^-0.5 × performanceBonus`
    - `baseFame = 10`
    - More exclusive as fewer robots remain
    - Performance bonus based on HP remaining after victory
  - **Participation Reward**: Loser receives 30% of winner's credits (not winner-take-all)
  - **Championship Title**: +1 championshipTitles for tournament winner (finals only)
  - **Streaming Income**: Tournament battles award streaming revenue using the same formula as league battles. Both winner and loser receive streaming income based on their robot's streaming multiplier. Bye matches do not generate streaming income (no match to stream).

#### User Story 4.2: Reward Calculation
- **As a system**, I calculate tournament rewards using tournament-specific formulas
- **Acceptance Criteria:**
  - **Does NOT use league-based reward functions**
  - Uses tournament size (`totalParticipants`) from Tournament model
  - Uses current round and max rounds for progression multiplier
  - Calculates robots remaining in current round
  - Applies logarithmic scaling for tournament size (handles 100k+ participants)
  - **Winner receives full calculated reward**
  - **Loser receives participation reward** (30% of winner's credits)
  - **Team tournaments (2v2, 3v3)**: each side's owner pool is the round amount × teamSize × 0.75 (Team_Credit_Pool_Factor, Season 2 #527), rounded once by `calculateTeamTournamentCreditPools` and split per robot with `distributeTeamCredits`; nothing multiplies by teamSize again (the pre-Spec #49 N² payment). A 2v2 pool is 1.5× and a 3v3 pool 2.25× the 1v1 round amount (were 2× and 3×)
  - **Bye matches**: Bracket generation creates a current-round Upcoming Match for the real robot/team with an expected credit display; it does not advance, award credits, or create Recent Battles history at generation time
    - When the current round is processed, the existing no-simulation bye path creates the Bye_Record and resolved Battle exactly once
    - Credits are awarded at processing: the same amount a loss pays for that round (Spec #49)
    - No prestige, fame, or streaming income
    - The participant advances only after the current round is terminal, and the next-round Match then becomes Upcoming
    - League, team, tag-team, KotH, and Grand Melee byes use the same no-simulation treatment; no mode fights a placeholder for display or reward purposes
  - All rewards are deposited immediately after the corresponding Battle or Bye_Record is resolved

#### User Story 4.3: Financial Tracking
- **As a player**, I can track my tournament earnings separately
- **Acceptance Criteria:**
  - Battle records include tournament rewards breakdown
  - User stats track total tournament earnings 
  - Financial reports distinguish league vs tournament income 

### Epic 5: Admin Integration

**As an admin**, I can control tournament execution and integrate with daily cycle.

#### User Story 5.1: Manual Tournament Trigger
- **As an admin**, I can manually start a tournament
- **Acceptance Criteria:**
  - POST /api/admin/tournaments/create endpoint
  - Creates tournament with all eligible robots
  - Returns tournament details (id, participants, bracket)
  - Error handling for insufficient participants
 
--> I want to trigger a tournament cycle each day. If there is none active currently, start one. If there is an active one, run matches and prepare for next round of tournament. 
--> I also want to see the tournament progress somewhere. 

#### User Story 5.2: Tournament Round Execution
- **As an admin**, I can manually execute tournament rounds
- **Acceptance Criteria:**
  - POST /api/admin/tournaments/:id/execute-round endpoint
  - Executes current round battles
  - Advances to next round if all battles complete
  - Completes tournament if final round finishes
  - Returns round execution summary

#### User Story 5.3: Daily Cycle Integration
- **As an admin**, tournaments execute as part of daily cycle with sequential repair
- **Acceptance Criteria:**
  - **Daily Cycle Flow**:
    1. Auto-repair all robots (if enabled)
    2. Execute tournament rounds (all pending matches)
    3. Auto-repair all robots (if enabled) 
    4. Execute league matches
    5. Rebalance leagues (if scheduled)
    6. Process daily finances (if enabled)
  - Tournament execution happens FIRST (before leagues)
  - Separate auto-repair steps ensure robots are ready for both tournament and league
  - Tournament execution summary in cycle results
  - Auto-creates new tournament if none active and sufficient robots available
  - Configurable option: `includeTournaments` (default: true)
  - Can trigger tournament progression daily: if tournament active, run current round; if none active, start new tournament

#### User Story 5.4: Tournament Status Endpoint
- **As an admin**, I can view active tournament status
- **Acceptance Criteria:**
  - GET /api/admin/tournaments endpoint lists all tournaments
  - GET /api/admin/tournaments/:id endpoint shows tournament details
  - Includes: current round, participants, bracket, winners
  - Shows pending matches in current round

---

## Technical Specifications

### Database Schema Changes

#### New Model: Tournament

```prisma
model Tournament {
  id              Int       @id @default(autoincrement())
  name            String    @db.VarChar(100) // "Tournament #1", "Grand Championship"
  tournamentType  String    @map("tournament_type") @db.VarChar(50) // "single_elimination", "double_elimination", "swiss"
  status          String    @default("pending") @db.VarChar(20) // "pending", "active", "completed"
  
  // Progression tracking
  currentRound    Int       @default(1) @map("current_round") // Current round number (1-based)
  maxRounds       Int       @map("max_rounds") // Total rounds (calculated from participants)
  totalParticipants Int     @map("total_participants") // Number of robots at start
  
  // Winner tracking
  winnerId        Int?      @map("winner_id") // Winner's robot ID (null until completed)
  
  // Timestamps
  createdAt       DateTime  @default(now()) @map("created_at")
  startedAt       DateTime? @map("started_at") // When first round started
  completedAt     DateTime? @map("completed_at") // When tournament finished
  
  // Relations
  winner          Robot?    @relation("TournamentWinner", fields: [winnerId], references: [id])
  matches         TournamentMatch[]
  
  @@index([status])
  @@index([winnerId])
  @@map("tournaments")
}
```

#### New Model: TournamentMatch

```prisma
model TournamentMatch {
  id           Int       @id @default(autoincrement())
  tournamentId Int       @map("tournament_id")
  round        Int       // Round number (1 = first round, 2 = quarter-finals, etc.)
  matchNumber  Int       @map("match_number") // Position in round (1, 2, 3, ...)
  
  // Participants
  robot1Id     Int?      @map("robot1_id") // Null for placeholder matches
  robot2Id     Int?      @map("robot2_id") // Null for bye matches or placeholders
  
  // Result
  winnerId     Int?      @map("winner_id") // Winner's robot ID (null until completed)
  battleId     Int?      @map("battle_id") // Links to Battle record
  status       String    @default("pending") @db.VarChar(20) // "pending", "scheduled", "completed"
  isByeMatch   Boolean   @default(false) @map("is_bye_match") // True if robot advances without battle
  
  // Timestamps
  createdAt    DateTime  @default(now()) @map("created_at")
  completedAt  DateTime? @map("completed_at")
  
  // Relations
  tournament   Tournament @relation(fields: [tournamentId], references: [id], onDelete: Cascade)
  robot1       Robot?     @relation("TournamentRobot1", fields: [robot1Id], references: [id])
  robot2       Robot?     @relation("TournamentRobot2", fields: [robot2Id], references: [id])
  winner       Robot?     @relation("TournamentMatchWinner", fields: [winnerId], references: [id])
  battle       Battle?    @relation(fields: [battleId], references: [id])
  
  @@index([tournamentId, round])
  @@index([status])
  @@index([robot1Id])
  @@index([robot2Id])
  @@map("tournament_matches")
}
```

#### Updated Model: Robot

```prisma
model Robot {
  // ... existing fields ...
  
  // Add tournament relations
  tournamentsWon          Tournament[]     @relation("TournamentWinner")
  tournamentMatchesAsRobot1 TournamentMatch[] @relation("TournamentRobot1")
  tournamentMatchesAsRobot2 TournamentMatch[] @relation("TournamentRobot2")
  tournamentMatchesWon     TournamentMatch[] @relation("TournamentMatchWinner")
  
  // ... rest of model ...
}
```

#### Updated Model: Battle

```prisma
model Battle {
  // ... existing fields ...
  
  // Change battleType to support "tournament"
  battleType String @map("battle_type") @db.VarChar(20) // "league", "tournament"
  
  // Add tournament reference (optional)
  tournamentId      Int?            @map("tournament_id")
  tournamentRound   Int?            @map("tournament_round")
  
  // Add relation
  tournamentMatches TournamentMatch[]
  
  @@index([tournamentId])
  
  // ... rest of model ...
}
```

### Service Architecture

#### Tournament Service (`tournamentService.ts`)

```typescript
// Core tournament management
export async function createSingleEliminationTournament(): Promise<Tournament>
export async function generateTournamentBracket(participants: Robot[]): Promise<TournamentMatch[]>
export async function executeCurrentRound(tournamentId: number): Promise<RoundExecutionSummary>
export async function advanceWinners(tournamentId: number): Promise<void>
export async function completeTournament(tournamentId: number): Promise<Tournament>
export async function autoCreateNextTournament(): Promise<Tournament | null>

// Query functions
export async function getActiveTournaments(): Promise<Tournament[]>
export async function getEligibleRobotsForTournament(): Promise<Robot[]>
export async function getCurrentRoundMatches(tournamentId: number): Promise<TournamentMatch[]>

// Helper functions
function calculateMaxRounds(participants: number): number
function seedParticipantsByELO(participants: TournamentParticipant[]): TournamentParticipant[]
function generateBracketPairsGeneric(seededParticipants: TournamentParticipant[], maxRounds: number, participantType: ParticipantType): ScheduledTournamentMatch[]
```

#### Tournament Rewards (`tournamentRewards.ts`)

```typescript
// Tournament-specific reward calculations (NOT league-based)
export function calculateTournamentSizeMultiplier(totalParticipants: number): number
export function calculateRoundProgressMultiplier(currentRound: number, maxRounds: number): number
export function calculateExclusivityMultiplier(robotsRemaining: number, totalParticipants: number): number
export function calculateTournamentWinReward(totalParticipants: number, currentRound: number, maxRounds: number): number
export function calculateTournamentParticipationReward(totalParticipants: number, currentRound: number, maxRounds: number): number
export function calculateTournamentPrestige(currentRound: number, maxRounds: number): number
export function calculateTournamentFame(totalParticipants: number, robotsRemaining: number, winnerFinalHP: number, winnerMaxHP: number): number
export async function calculateTournamentBattleRewards(...): Promise<TournamentRewards>
```

#### Battle Orchestrator Updates (`leagueBattleOrchestrator.ts`)

```typescript
// Add tournament battle support
export async function processTournamentBattle(tournamentMatch: TournamentMatch): Promise<BattleResult>

// Update existing function signatures
export async function executeScheduledBattles(
  scheduledFor?: Date,
  battleType?: 'league' | 'tournament' | 'all' // New parameter
): Promise<BattleExecutionSummary>
```

### API Endpoints

#### Tournament Management

Superseded in v1.14: the admin create, execute-round, list and detail endpoints below were removed. Tournament rounds and auto-creation run from the scheduler (Cycle Controls can start a tournament job); the admin page reads `GET /api/admin/tournaments/overview`. Kept for history:

```
POST   /api/admin/tournaments/create
  Body: { tournamentType: "single_elimination" }
  Response: { tournament: Tournament, bracket: TournamentMatch[] }

POST   /api/admin/tournaments/:id/execute-round
  Response: { summary: RoundExecutionSummary }

POST   /api/admin/tournaments/:id/complete
  Response: { tournament: Tournament, winner: Robot }

GET    /api/admin/tournaments
  Query: ?status=active
  Response: { tournaments: Tournament[] }

GET    /api/admin/tournaments/:id
  Response: { tournament: Tournament, matches: TournamentMatch[], currentRound: TournamentMatch[] }
```

#### Daily Cycle Integration

```
POST   /api/admin/cycles/bulk
  Body: { 
    cycles: number,
    autoRepair: boolean,
    includeDailyFinances: boolean,
    includeTournaments: boolean // NEW
  }
  Response: { 
    success: true,
    results: [{
      cycle: number,
      matchmaking: {...},
      battles: {...},
      tournaments: TournamentExecutionSummary // NEW
    }]
  }
```

#### Player-Facing Endpoints (Future Enhancement)

```
GET    /api/tournaments
  Response: { active: Tournament[], completed: Tournament[] }

GET    /api/tournaments/:id
  Response: { tournament: Tournament, bracket: TournamentMatch[], myMatches: TournamentMatch[] }

GET    /api/robots/:id/tournaments
  Response: { upcoming: TournamentMatch[], history: TournamentMatch[] }
```

### Tournament Reward Formulas

> **Note**: The formulas below reflect the actual implementation in `tournamentRewards.ts`. Tournament rewards are NOT league-based — they scale with tournament size and round progression.

#### Win Rewards (Size × Progression)

```typescript
const BASE_CREDIT_REWARD = 20000;

// Tournament size multiplier: 1 + (log10(totalParticipants / 10) * 0.5)
// Examples: 130 robots → 1.06×, 1000 robots → 1.50×, 100k robots → 3.0×
const sizeMultiplier = calculateTournamentSizeMultiplier(totalParticipants);

// Round progression multiplier: currentRound / maxRounds
// Example (7-round tournament): Round 1 → 0.14×, Round 4 → 0.57×, Round 7 → 1.0×
const progressMultiplier = calculateRoundProgressMultiplier(currentRound, maxRounds);

const winnerCredits = Math.round(BASE_CREDIT_REWARD * sizeMultiplier * progressMultiplier);
```

#### Participation Reward (Loser)

```typescript
const PARTICIPATION_PERCENTAGE = 0.30;
const loserCredits = Math.round(winnerCredits * PARTICIPATION_PERCENTAGE);
```

#### Prestige Awards

```typescript
// #576: one table for 1v1, 2v2 and 3v3, indexed by rounds remaining (0 = final)
const TOURNAMENT_ROUND_PRESTIGE = [250, 150, 90, 55, 35, 20, 10];
const TOURNAMENT_EARLY_ROUND_PRESTIGE = 5;

const roundsRemaining = Math.max(0, maxRounds - currentRound);
const prestige = TOURNAMENT_ROUND_PRESTIGE[roundsRemaining] ?? TOURNAMENT_EARLY_ROUND_PRESTIGE;
// Team tournaments award this once to the winning stable (no × team size).
```

#### Fame Awards (Exclusivity-Based)

```typescript
const BASE_FAME_REWARD = 10;

// Exclusivity: fewer robots remaining → more fame
// Formula: (robotsRemaining / totalParticipants)^-0.5
const exclusivityMultiplier = Math.pow(robotsRemaining / totalParticipants, -0.5);

// Performance bonus (affects fame only, NOT credits or prestige)
let performanceBonus = 1.0;
if (finalHP === maxHP) performanceBonus = 2.0;       // Perfect victory
else if (finalHP / maxHP > 0.8) performanceBonus = 1.5;  // Dominating
else if (finalHP / maxHP < 0.2) performanceBonus = 1.25; // Comeback

const fame = Math.round(BASE_FAME_REWARD * exclusivityMultiplier * performanceBonus);
```

---

## Business Logic & Rules

### Tournament Eligibility

**Robots eligible for tournament:**
- ✅ All required weapons equipped (based on loadoutType)
- ❌ ~~Not already participating in an active tournament~~ **CAN participate in multiple tournaments**
- ✅ Not the bye-robot (system robot)
- ✅ **Daily cycle manages battle-readiness**: Auto-repair between tournament and league phases

**Daily Cycle Execution Order**:
1. Auto-repair all robots (ensures tournament readiness)
2. Execute tournament matches (robots enter fully repaired)
3. Auto-repair all robots (ensures league readiness)
4. Execute league matches
5. Rebalance leagues
6. Process daily finances

**Tournament creation requirements:**
- Minimum participants: 4 robots
- Maximum participants: Unlimited (bracket size determined by participants)
- Auto-start: Only if ≥8 eligible robots available (ensures competitive field)

### Bracket Generation Algorithm

**Single Elimination Seeding:**

1. **Get Eligible Robots**: Query all battle-ready robots (CAN be in multiple tournaments)
2. **Sort by ELO**: Highest to lowest (skill-based seeding)
3. **Calculate Bracket Size**: Next power of 2 that accommodates all participants
   - Example: 350 participants → 512-slot bracket
   - Example: 13 participants → 16-slot bracket
4. **Calculate Byes**: `byes = bracketSize - participants`
   - Top-seeded robots receive byes (advance without battle)
   - Example: 350 participants → 162 byes for seeds #1-#162
5. **Generate Seed Order**: Use recursive interleaving algorithm (see detailed algorithm below)
6. **Create Bracket Matches**: Pair seeds according to generated order
7. **Create Placeholder Matches**: Future rounds have null robot IDs until winners determined
8. **Entire Bracket Known Upfront**: All TournamentMatch records created at tournament start, enables full bracket visualization

**Robots are fully repaired at start of tournament and before each round via daily cycle auto-repair. If a robot is damaged between rounds, the daily cycle repair ensures it's ready for the next match.**

#### Detailed Seeding Algorithm

The bracket uses a **recursive interleaving algorithm with conditional swapping** that ensures proper tournament topology where:
- Seed 1 and Seed 2 can only meet in the Finals
- Seeds 1-4 are distributed into separate quarters of the bracket
- Semifinals are always: 1 vs 4 and 2 vs 3
- Each seed is paired with its complement: `seed + opponent = bracketSize + 1`

**Algorithm (Recursive Interleaving with Conditional Swap):**

```typescript
function generateStandardSeedOrder(bracketSize: number): number[] {
  if (bracketSize === 2) {
    return [1, 2];
  }
  
  const prevBracket = generateStandardSeedOrder(bracketSize / 2);
  
  const result: number[] = [];
  const shouldSwapOddIndices = bracketSize <= 8;
  
  for (let i = 0; i < prevBracket.length; i++) {
    const seed = prevBracket[i];
    const complement = bracketSize + 1 - seed;
    
    // Swap at odd indices only for 4-slot and 8-slot brackets
    if (shouldSwapOddIndices && i % 2 === 1) {
      result.push(complement);
      result.push(seed);
    } else {
      result.push(seed);
      result.push(complement);
    }
  }
  
  return result;
}
```

**How It Works:**
- Start with base case: 2-slot = `[1, 2]`
- For each larger bracket, take previous bracket and interleave with complements
- Complement formula: `opponent = bracketSize + 1 - seed`
- **Special rule**: For 4-slot and 8-slot brackets, swap pairs at odd indices (positions 1, 3, 5, ...)
- For 16+ slot brackets, no swapping (straight interleaving)

**Build Progression:**
```
2-slot:  [1, 2]
4-slot:  [1, 4, 3, 2]           (index 1 swapped: 2→3,2 instead of 2,3)
8-slot:  [1, 8, 5, 4, 3, 6, 7, 2]  (indices 1,3 swapped)
16-slot: [1, 16, 8, 9, 5, 12, 4, 13, 3, 14, 6, 11, 7, 10, 2, 15]  (no swaps)
32-slot: [1, 32, 16, 17, 8, 25, 9, 24, 5, 28, 12, 21, 4, 29, 13, 20, 
          3, 30, 14, 19, 6, 27, 11, 22, 7, 26, 10, 23, 2, 31, 15, 18]  (no swaps)
```

**Example: 16-Slot Bracket**

Seed order: `[1, 16, 8, 9, 5, 12, 4, 13, 3, 14, 6, 11, 7, 10, 2, 15]`

```
Round 1 (8 matches):
  Match 1: Seed 1 vs Seed 16
  Match 2: Seed 8 vs Seed 9
  Match 3: Seed 5 vs Seed 12
  Match 4: Seed 4 vs Seed 13
  Match 5: Seed 3 vs Seed 14
  Match 6: Seed 6 vs Seed 11
  Match 7: Seed 7 vs Seed 10
  Match 8: Seed 2 vs Seed 15

Round 2 - Quarterfinals (4 matches):
  QF1: Winner M1 vs Winner M2 → Seed 1 vs Seed 8
  QF2: Winner M3 vs Winner M4 → Seed 5 vs Seed 4
  QF3: Winner M5 vs Winner M6 → Seed 3 vs Seed 6
  QF4: Winner M7 vs Winner M8 → Seed 7 vs Seed 2

Round 3 - Semifinals (2 matches):
  SF1: Winner QF1 vs Winner QF2 → Seed 1 vs Seed 4 ✅
  SF2: Winner QF3 vs Winner QF4 → Seed 3 vs Seed 2 ✅

Round 4 - Finals (1 match):
  F: Winner SF1 vs Winner SF2 → Seed 1 vs Seed 2 ✅
```

**Key Properties:**
- Seed 1 always in Match 1 (top of bracket)
- Seed 2 always in last match (bottom of bracket)
- Top 4 seeds placed in separate quarters
- Algorithm scales to any bracket size (tested up to 1024 slots)
- Works correctly with byes (seeds > participant count are treated as empty slots)

**Example: 28-Robot Tournament (32-Slot Bracket)**

With 28 robots in a 32-slot bracket, seeds 29-32 are empty (4 byes):

```
Round 1 (16 matches):
  M1:  Seed 1 vs Seed 32 (BYE) → Seed 1 advances
  M2:  Seed 16 vs Seed 17 → Seed 16 advances
  M3:  Seed 8 vs Seed 25 → Seed 8 advances
  M4:  Seed 9 vs Seed 24 → Seed 9 advances
  M5:  Seed 4 vs Seed 29 (BYE) → Seed 4 advances
  M6:  Seed 13 vs Seed 20 → Seed 13 advances
  M7:  Seed 5 vs Seed 28 → Seed 5 advances
  M8:  Seed 12 vs Seed 21 → Seed 12 advances
  M9:  Seed 2 vs Seed 31 (BYE) → Seed 2 advances
  M10: Seed 15 vs Seed 18 → Seed 15 advances
  M11: Seed 7 vs Seed 26 → Seed 7 advances
  M12: Seed 10 vs Seed 23 → Seed 10 advances
  M13: Seed 3 vs Seed 30 (BYE) → Seed 3 advances
  M14: Seed 14 vs Seed 19 → Seed 14 advances
  M15: Seed 6 vs Seed 27 → Seed 6 advances
  M16: Seed 11 vs Seed 22 → Seed 11 advances

Round 2 - Round of 16 (8 matches):
  M1: Seed 1 vs Seed 16 → Seed 1 advances
  M2: Seed 8 vs Seed 9 → Seed 8 advances
  M3: Seed 4 vs Seed 13 → Seed 4 advances
  M4: Seed 5 vs Seed 12 → Seed 5 advances
  M5: Seed 2 vs Seed 15 → Seed 2 advances
  M6: Seed 7 vs Seed 10 → Seed 7 advances
  M7: Seed 3 vs Seed 14 → Seed 3 advances
  M8: Seed 6 vs Seed 11 → Seed 6 advances

Round 3 - Quarterfinals (4 matches):
  QF1: Seed 1 vs Seed 8 → Seed 1 advances
  QF2: Seed 4 vs Seed 5 → Seed 4 advances
  QF3: Seed 2 vs Seed 7 → Seed 2 advances
  QF4: Seed 3 vs Seed 6 → Seed 3 advances

Round 4 - Semifinals (2 matches):
  SF1: Seed 1 vs Seed 4 ✅
  SF2: Seed 2 vs Seed 3 ✅

Round 5 - Finals (1 match):
  F: Seed 1 vs Seed 2 ✅
```

**Why This Algorithm Works:**
- Each iteration doubles the bracket size
- Seeds are paired with their mathematical complement
- Recursive structure ensures proper quarter distribution
- Top seeds are maximally separated in the bracket
- Works for any power-of-2 bracket size (4, 8, 16, 32, 64, 128, 256, 512, 1024+)
- Byes are handled naturally (empty slots in seed order)

### Tournament Progression Flow

```
1. Tournament Created → status: "pending"
   - Generate bracket
   - Create TournamentMatch records for all rounds
   - First-round bye rows contain the real robot/team subject
   - Do not resolve, pay, or create Battle history for generated byes

2. Start Tournament → status: "active", currentRound: 1
   - Create current-round `scheduled_tournament_matches` rows
   - A generated bye remains an Upcoming Match with an expected reward

3. Execute the current round
   - Ordinary scheduled tournament Matches use the normal tournament Battle path
   - A current-round bye invokes the existing no-simulation bye resolution exactly once
   - The bye award, Bye_Record, and resolved Battle history are created at processing time

4. Advance after every current-round entry is terminal → currentRound: next round
   - Populate the next-round TournamentMatches with processed winners
   - Do not recursively resolve a newly generated bye
   - Create the next-round `scheduled_tournament_matches` rows
   - The participant's next-round Match is not Upcoming until this advancement occurs
   - Repeat until...

5. Final Round Completes → status: "completed"
   - Last Match determines the tournament winner
   - Tournament.winnerId = final Match winner
   - User.championshipTitles += 1 for winner
   - completedAt timestamp set

6. Auto-Create Next Tournament
   - Check if sufficient eligible robots (≥8)
   - Create new tournament automatically
   - Exclude recent tournament participants (cooldown: 1 day)
```

### Tournament Execution Model

**Sequential round processing**:
- The daily cycle triggers the active tournament's current round directly.
- Current-round entries, including generated byes, are represented by `scheduled_tournament_matches` for player-facing Upcoming Matches and lifecycle state.
- Ordinary entries execute through the normal tournament Battle path; a bye entry uses the existing no-simulation resolution path.
- All entries in a round reach a terminal state before winners advance and the next-round Match rows are exposed.
- Auto-repair between tournament and league phases ensures readiness.

**Multiple Tournament Participation**:
- Robots **CAN** participate in multiple active tournaments simultaneously.
- Current implementation: "All Robots Single Elimination Tournament"
- Future: Multiple tournament types running concurrently:
  - All-Robots Tournament (current)
  - Bronze League Tournament (Bronze robots only)
  - Silver League Tournament (Silver robots only)
  - Etc.
- A robot can be in the All-Robots tournament AND a league-specific tournament at the same time.
- Each tournament tracks its own bracket and progression independently.

### Bye Match Handling

**IMPORTANT: Two Different Bye Systems**

**Tournament Byes (no combat - tournament only):**
- Highest-seeded robots or teams in non-power-of-two brackets
- Created as current-round `isByeMatch: true` rows during bracket generation
- Remain Upcoming Matches with an expected credit reward until that round is processed
- Do not create credits, a resolved Battle, or Recent Battles history at generation time

**League Byes (scheduled walkovers):**
- A subscribed real robot or team has no real opponent in its event
- The existing scheduling and bye-resolution path records the resolved event
- The shared Bye_Card displays the real subject and no opponent
- Handled through the mode's existing scheduler/orchestrator path, not a tournament-only UI branch

**When Byes Occur:**
- Participant count not a power of two in a tournament (e.g., 350 participants → 512 bracket → 162 byes)
- Highest-seeded robots receive tournament byes based on ELO ranking
- A league, team, tag-team, KotH, or Grand Melee event can also produce a bye when its mode-specific field cannot supply a real opponent

**Bye Match Processing (updated by Specs #49 and #50):**
- **No combat occurs** — the bye is resolved without simulation
- **The current round owns resolution** — bracket generation only exposes an expected Upcoming Match
- **A Battle record is created at processing** — the resolved Bye_Record includes the participant, summary, audit, and scheduling links needed for history
- **Credits are awarded at processing** — the existing mode-specific bye reward path supplies the amount; no frontend formula is used
- **No prestige, fame, or streaming income** — a bye is not a fought Match
- **No damage** — nothing is simulated, so a bye cannot create a repair bill
- The real robot or team advances after the current round is terminal
- The next-round Match is exposed only after advancement

**Exactly-once and display behavior:**
- The current-round scheduling row and its resolved Battle link form the idempotency boundary. Retrying a round cannot pay or create a second bye history entry.
- Before processing, the shared `ByeMatchCard` shows BYE, the mode, the real robot/team/FFA subject, neutral no-opponent copy, and `byeRewardStatus: 'expected'`.
- After processing, Recent Battles shows the same resolved bye with `isByeMatch: true` and `byeRewardStatus: 'awarded'`.
- History uses durable `scheduled_matches_v2.is_bye_match` or `scheduled_tournament_matches.is_bye_match`, not the retained `battle_log`.
- The treatment is shared across `league_1v1`, `tournament_1v1`, `league_2v2`, `tournament_2v2`, `league_3v3`, `tournament_3v3`, `tag_team`, `koth`, and `grand_melee`.

### Tournament Rewards Summary

**Reward Formula Components:**
- `tournamentSizeMultiplier = 1 + (log10(totalParticipants / 10) × 0.5)`
- `roundProgressMultiplier = currentRound / maxRounds`
- `exclusivityMultiplier = (robotsRemaining / totalParticipants)^-0.5`
- `participationReward = winnerReward × 0.30`

| **Reward Type** | **Formula** | **Example (100 robots, Round 3/4, 25 remaining)** |
|-----------------|-------------|---------------------------------------------------|
| Win Credits     | 20000 × (1 + log10(10) × 0.5) × (3/4) | ₡22,500 |
| Loss Credits    | winReward × 0.30 (participation) | ₡6,750 |
| Prestige (Win)  | semi-final (1 round remaining) | +150 prestige |
| Fame (Win)      | 10 × (25/100)^-0.5 × perfBonus | +20 fame |
| Championship    | N/A (Finals only) | +1 Title (Finals) |
| Streaming Income | Same formula as league battles | Per-robot streaming revenue |

**Scaling Examples:**
- **Small Tournament** (15 robots, Round 2/4):
  - Win Credits: ₡20,000 × 1.09 × 0.5 = ₡10,880
  - Loss Credits: ₡10,880 × 0.30 = ₡3,264
  - Prestige: quarter-final (2 rounds remaining) = +90
  
- **Medium Tournament** (100 robots, Round 3/4):
  - Win Credits: ₡20,000 × 1.5 × 0.75 = ₡22,500
  - Loss Credits: ₡22,500 × 0.30 = ₡6,750
  - Prestige: semi-final (1 round remaining) = +150
  
- **Large Tournament** (1000 robots, Round 5/10):
  - Win Credits: ₡20,000 × 2.0 × 0.5 = ₡20,000
  - Loss Credits: ₡20,000 × 0.30 = ₡6,000
  - Prestige: round of 64 (5 rounds remaining) = +20
  
- **Massive Tournament** (100,000 robots, Round 8/17):
  - Win Credits: ₡20,000 × 3.0 × 0.47 = ₡28,235
  - Loss Credits: ₡28,235 × 0.30 = ₡8,471
  - Prestige: 9 rounds remaining (earlier than the round of 128) = +5

**Comparison to League Battles:**
- Gold League: ~₡30,000 winner, ~₡9,000 loser
- Tournament Finals (100 robots): ₡30,000 winner, ₡9,000 loser + 250 prestige
- Tournaments reward slightly more than leagues, and much more prestige in the last rounds 

---

## User Experience & UI/UX

### Admin Page - Tournament Controls

**Location**: `/admin` page (admin role required)

**New Section: Tournament Management**

**Manual Tournament Creation:**
```
┌─────────────────────────────────────────────────────┐
│ 🏆 Tournament Management                            │
├─────────────────────────────────────────────────────┤
│                                                       │
│  Current Status:                                      │
│  • Active Tournaments: 1                              │
│  • Current Round: 3/5 (Semi-finals)                  │
│  • Eligible Robots: 47                                │
│  • Next Tournament: Auto-start when current completes │
│                                                       │
│  [Create Single Elimination Tournament]               │
│                                                       │
│  Tournament #1 (Active)                               │
│  • Participants: 128 (started with 128)              │
│  • Round: 3/7 (Semi-finals)                          │
│  • Robots Remaining: 4                               │
│  • Pending Matches: 2                                │
│                                                       │
│  [Execute Current Round] [View Tournament Details]    │
└─────────────────────────────────────────────────────┘
```

**Daily Cycle Configuration:**
```
┌─────────────────────────────────────────────────────┐
│ ⚙️ Daily Cycle Settings                              │
├─────────────────────────────────────────────────────┤
│                                                       │
│  ☑ Auto-repair robots (before tournament)            │
│  ☑ Include tournaments                               │
│  ☑ Auto-repair robots (before leagues)               │
│  ☑ Include daily finances                            │
│  ☑ Generate users per cycle                          │
│                                                       │
│  Cycles to run: [5]                                   │
│                                                       │
│  [Run Daily Cycle]                                    │
└─────────────────────────────────────────────────────┘
``` 

### My Robots Page - Multiple Upcoming Matches

**Upcoming Matches Display:**
```
┌─────────────────────────────────────────────────────┐
│ 📅 Upcoming Matches                                  │
├─────────────────────────────────────────────────────┤
│                                                       │
│  BattleBot-Alpha                                      │
│  ├─ League Match (Gold League)                        │
│  │  vs. IronCrusher | Tomorrow 10:00 AM              │
│  │                                                    │
│  └─ Tournament Match (Round 2)                        │
│     vs. ThunderStrike | Tomorrow 2:00 PM             │
│                                                       │
│  RoboCrusher-99                                       │
│  └─ Tournament Match (Finals!)                        │
│     vs. UltimateDestroyer | Tomorrow 6:00 PM         │
│                                                       │
└─────────────────────────────────────────────────────┘
```

### Battle History - Tournament Battles

**Location**: Battle history visible on My Robots page and individual robot detail pages

**Battle List with Tournament Indicator:**
```
┌─────────────────────────────────────────────────────┐
│ 📜 Battle History                                    │
├─────────────────────────────────────────────────────┤
│                                                       │
│  🏆 TOURNAMENT #1 - FINALS (128 participants)        │
│  BattleBot-Alpha defeated RoboCrusher-99             │
│  Victory | +₡95,000 | +150 Prestige | +60 Fame      │
│  👑 Championship Title Earned!                       │
│                                                       │
│  🏆 TOURNAMENT #1 - Semi-finals (128 participants)   │
│  BattleBot-Alpha defeated IronCrusher                │
│  Victory | +₡85,000 | +120 Prestige | +45 Fame      │
│                                                       │
│  ⚔️ League Battle (Gold League)                      │
│  BattleBot-Alpha defeated ThunderStrike              │
│  Victory | +₡30,000 | +20 Prestige | +10 Fame       │
│                                                       │
└─────────────────────────────────────────────────────┘
```

### Tournament Bracket View (Future Enhancement)

**Location**: Accessible from Admin page tournament details and My Robots page

**Scalable Bracket Display Strategy:**

For **small tournaments** (< 32 robots):
- Full visual bracket tree displayed
- All matches visible at once

For **medium tournaments** (32-256 robots):
- Collapsible rounds
- Show only active rounds expanded by default
- Click to expand other rounds

For **large tournaments** (256+ robots):
- List view with round filtering
- "Your robots" filter to track specific robots
- Summary statistics (e.g., "Round 3: 64 matches, 32 complete")

**Example Small Bracket Display:**
```
┌─────────────────────────────────────────────────────┐
│ 🏆 Tournament #1 - Single Elimination (16 robots)   │
├─────────────────────────────────────────────────────┤
│                                                       │
│  Round 1      Round 2      Semi-Finals    Finals    │
│                                                       │
│  #1 ──┐                                              │
│       ├─→ #1 ──┐                                     │
│  #16 ─┘       │                                      │
│               ├─→ #1 ──┐                             │
│  #8 ──┐       │        │                             │
│       ├─→ #8 ─┘        │                             │
│  #9 ──┘                ├─→ CHAMPION: #1 👑           │
│                        │                             │
│  Current Round: Finals                               │
│  Matches Remaining: 1                                │
│                                                       │
└─────────────────────────────────────────────────────┘
```

**Example Large Tournament Display:**
```
┌─────────────────────────────────────────────────────┐
│ 🏆 Tournament #5 - All Robots (512 participants)    │
├─────────────────────────────────────────────────────┤
│                                                       │
│  Current Round: 4/9 (Round of 32)                    │
│  Robots Remaining: 32                                │
│                                                       │
│  [View All Rounds ▼] [Filter: My Robots] [Search]   │
│                                                       │
│  Round 4 - Round of 32 (In Progress)                │
│  ├─ Match 1: RobotA vs RobotB (Pending)             │
│  ├─ Match 2: RobotC vs RobotD (Complete: RobotC)    │
│  └─ ... 14 more matches                              │
│                                                       │
│  [Expand Previous Rounds ▼]                          │
│                                                       │
└─────────────────────────────────────────────────────┘
```

---

## Implementation Plan

### Phase 1: Database & Core Framework ✅ COMPLETE

**Milestone 1.1: Database Migration**
- [x] Create Tournament model migration
- [x] Create TournamentMatch model migration
- [x] Update Battle model (battleType, tournamentId fields)
- [x] Update Robot model (add tournament relations)
- [x] Add database indexes
- [x] Run migration and test

**Milestone 1.2: Tournament Service Foundation**
- [x] Create `tournamentService.ts` service
- [x] Implement `createSingleEliminationTournament()`
- [x] Implement `getEligibleRobotsForTournament()`
- [x] Implement `seedParticipantsByELO()`
- [x] Implement `calculateMaxRounds()`
- [x] Write unit tests for eligibility logic

### Phase 2: Bracket Generation ✅ COMPLETE

**Milestone 2.1: Bracket Algorithm**
- [x] Implement `generateTournamentBracket()`
- [x] Implement bye match handling
- [x] Implement placeholder match creation
- [x] Test bracket generation with various participant counts (4, 8, 13, 16, 32)
- [x] Validate bracket structure

**Milestone 2.2: Tournament Match Management**
- [x] Implement `getCurrentRoundMatches()`
- [x] Implement `getActiveTournaments()`
- [x] Write unit tests for query functions

### Phase 3: Tournament Execution ✅ COMPLETE

**Milestone 3.1: Round Execution**
- [x] Implement `executeCurrentRound()`
- [x] Create ScheduledMatch records from TournamentMatches
- [x] Link TournamentMatch to Battle after execution
- [x] Update `battleOrchestrator.ts` to support tournament battles
- [x] Implement `processTournamentBattle()`

**Milestone 3.2: Progression Logic**
- [x] Implement `advanceWinners()`
- [x] Populate next round with winners
- [x] Handle bye match advancement
- [x] Increment current round
- [x] Test multi-round progression

**Milestone 3.3: Tournament Completion**
- [x] Implement `completeTournament()`
- [x] Set winner in Tournament model
- [x] Increment user's championshipTitles
- [x] Set completedAt timestamp
- [x] Test tournament completion flow

### Phase 4: Rewards Integration ✅ COMPLETE

**Milestone 4.1: Reward Calculations**
- [x] Create `tournamentRewards.ts` utility
- [x] Implement `calculateTournamentWinReward()`
- [x] Implement `calculateTournamentPrestige()`
- [x] Implement `calculateTournamentFame()`
- [x] Implement `calculateChampionshipBonus()`
- [x] Add round-based multipliers

**Milestone 4.2: Reward Application**
- [x] Implement `awardTournamentRewards()`
- [x] Update battle creation to use tournament rewards
- [x] Test reward calculations with various scenarios
- [x] Validate prestige and fame awards

### Phase 5: Admin Endpoints ✅ COMPLETE

**Milestone 5.1: Tournament Management APIs**
- [x] POST /api/admin/tournaments/create
- [x] POST /api/admin/tournaments/:id/execute-round
- [x] GET /api/admin/tournaments
- [x] GET /api/admin/tournaments/:id
- [x] Test all endpoints with Postman/Thunder Client

**Milestone 5.2: Daily Cycle Integration**
- [x] Update POST /api/admin/cycles/bulk
- [x] Add includeTournaments parameter
- [x] Integrate tournament execution into cycle
- [x] Test cycle with tournaments enabled/disabled

**Milestone 5.3: Auto-Tournament Creation**
- [x] Implement `autoCreateNextTournament()`
- [x] Add cooldown logic (removed - robots can participate in multiple tournaments)
- [x] Test continuous tournament flow
- [x] Validate no duplicate entries

### Phase 6: Frontend Updates ✅ COMPLETE

**Milestone 6.1: Admin Page UI** ✅ COMPLETE
- [x] Add Tournament Management section
- [x] Create tournament button and status display
- [x] Add execute round button
- [x] Update daily cycle config to include tournaments
- [x] Test UI interactions
- [x] Add tournament API service layer (tournamentApi.ts)
- [x] Create TournamentManagement component
- [x] Display active/pending/completed tournaments
- [x] Show eligible robots count
- [x] Display current round matches
- [x] Success/error message handling

**Milestone 6.2: My Robots Page Updates** ✅ COMPLETE
- [x] Update upcoming matches query to include tournaments
- [x] Display tournament matches alongside league matches
- [x] Add tournament badge/indicator (🏆 icon + yellow border)
- [x] Show tournament round information (Finals, Semi-finals, etc.)
- [x] Test with robots having both match types
- [x] Update backend API to include tournament matches
- [x] Add tournament-specific fields to ScheduledMatch interface
- [x] Handle placeholder/incomplete tournament matches safely

**Milestone 6.3: Battle History Updates** ✅ COMPLETE
- [x] Update battle list to distinguish tournament battles
- [x] Add tournament badge/icon (🏆 trophy icon)
- [x] Display tournament name and round
- [x] Add visual distinction (yellow double border)
- [x] Test filtering and display
- [x] Update backend API to include tournament data
- [x] Add getTournamentRoundName() utility function
- [x] Update BattleHistoryPage component
- [x] Update RecentMatches component

**Milestone 6.4: Public Tournament Viewing Page** ✅ COMPLETE
- [x] Create TournamentsPage.tsx component
- [x] List view of all tournaments (active, completed)
- [x] Filter tabs by tournament status
- [x] Status badges (🔴 Live, ✓ Completed)
- [x] Tournament stats dashboard (participant count, round progress, dates)
- [x] Progress bars for active tournaments
- [x] Champion display for completed tournaments
- [x] Round name display (Finals, Semi-finals, Quarter-finals)
- [x] Add to navigation menu and routing
- [x] Responsive design with yellow-bordered cards
- [x] Error handling and empty states

### Phase 7: Testing & Validation 

**Milestone 7.1: Unit Tests**
- [ ] Test bracket generation (all participant counts)
- [ ] Test eligibility filtering
- [ ] Test reward calculations
- [ ] Test progression logic
- [ ] Test bye match handling

**Milestone 7.2: Integration Tests**
- [ ] Test complete tournament flow (create → execute → complete)
- [ ] Test tournament + league battle coexistence
- [ ] Test daily cycle with tournaments
- [ ] Test edge cases (1 robot, max robots)

**Milestone 7.3: Manual Testing**
- [ ] Create tournament via admin
- [ ] Execute multiple rounds
- [ ] Verify rewards awarded correctly
- [ ] Check battle history display
- [ ] Validate database state at each step

### Phase 8: Documentation & Deployment 

**Milestone 8.1: Documentation**
- [ ] Update DATABASE_SCHEMA.md with new models
- [ ] Create TOURNAMENT_SYSTEM_GUIDE.md (user guide)
- [ ] Update ARCHITECTURE.md with tournament flow
- [ ] Add API documentation for new endpoints

**Milestone 8.2: Deployment Preparation**
- [ ] Review all code for quality
- [ ] Run full test suite
- [ ] Test database migrations
- [ ] Create deployment checklist

---

## Risk Assessment & Mitigation

### High Risk Issues

**Risk 1: Scheduling Conflicts (League + Tournament)**
- **Impact**: High - Could double-schedule robots or prevent participation
- **Likelihood**: Medium
- **Mitigation**: 
  - Strict validation before creating tournament matches
  - Check for existing scheduled matches before pairing
  - Add time buffer between match types (1+ hours)
  - Comprehensive conflict detection in eligibility checks

**Risk 2: Tournament State Corruption**
- **Impact**: High - Could break tournament progression
- **Likelihood**: Low-Medium
- **Mitigation**:
  - Use database transactions for state updates
  - Validate tournament state before each operation
  - Add rollback capability for failed rounds
  - Log all state changes for debugging

**Risk 3: Reward Calculation Errors**
- **Impact**: Medium-High - Could unbalance economy
- **Likelihood**: Low
- **Mitigation**:
  - Extensive unit tests for reward formulas
  - Compare tournament vs league rewards in tests
  - Add financial audit logging
  - Implement reward caps/sanity checks

### Medium Risk Issues

**Risk 4: Bracket Generation Bugs (Odd Participants)**
- **Impact**: Medium - Could create invalid brackets
- **Likelihood**: Medium
- **Mitigation**:
  - Test all participant counts (especially non-powers of 2)
  - Validate bracket structure after generation
  - Add logging for bye match creation
  - Create extensive test cases (1-100 participants)

**Risk 5: Continuous Tournament Overload**
- **Impact**: Medium - Could overwhelm system with battles
- **Likelihood**: Low
- **Mitigation**:
  - Add minimum participant threshold (≥8 robots)
  - Implement cooldown between tournaments
  - Make auto-creation configurable (admin toggle)
  - Monitor system load in production

**Risk 6: UI Complexity (Multiple Matches per Robot)**
- **Impact**: Low-Medium - Could confuse players
- **Likelihood**: Medium
- **Mitigation**:
  - Clear visual distinction between league/tournament
  - Limit to 2 upcoming matches max
  - Group matches by type
  - Add tooltips and help text

### Low Risk Issues

**Risk 7: Tournament History Performance**
- **Impact**: Low - Could slow down queries with many tournaments
- **Likelihood**: Low
- **Mitigation**:
  - Add database indexes on tournament queries
  - Paginate tournament lists
  - Archive completed tournaments after threshold
  - Use caching for active tournament data

---

## Success Criteria & Acceptance Tests

### Functional Acceptance Tests

**Test 1: Tournament Creation**
- ✅ Creates tournament with eligible robots only
- ✅ Excludes robots without weapons
- ✅ Excludes bye-robot
- ✅ Excludes robots already in active tournament
- ✅ Generates correct bracket structure
- ✅ Handles odd participant counts with byes

**Test 2: Tournament Execution**
- ✅ Executes current round battles successfully
- ✅ Records winners in TournamentMatch
- ✅ Advances winners to next round
- ✅ Increments current round counter
- ✅ Completes tournament when final round finishes
- ✅ Awards championship title to winner

**Test 3: Financial Integration**
- ✅ Awards correct win rewards (1.5× league base)
- ✅ Awards correct participation rewards
- ✅ Awards correct prestige (2× league base)
- ✅ Awards correct fame (1.5× league base)
- ✅ Applies round multipliers correctly
- ✅ Awards championship bonus in finals

**Test 4: Battle Integration**
- ✅ Creates Battle records with battleType: "tournament"
- ✅ Links Battle to TournamentMatch
- ✅ Generates correct battle logs
- ✅ Updates robot stats (HP, ELO, wins/losses)
- ✅ Tournament battles appear in battle history

**Test 5: Admin Control**
- ✅ Manual tournament creation works
- ✅ Manual round execution works
- ✅ Daily cycle includes tournament execution
- ✅ Auto-creation works when tournament completes
- ✅ Tournament status queries work

### Performance Acceptance Tests

**Test 6: Scalability**
- ✅ Tournament creation completes in <5 seconds (100 participants)
- ✅ Bracket generation handles 256+ participants
- ✅ Round execution processes all matches without timeout
- ✅ Queries for active tournaments return in <1 second

### User Experience Acceptance Tests

**Test 7: UI Clarity**
- [ ] Tournament matches clearly distinguished from league matches
- [ ] Upcoming matches display tournament info correctly
- [ ] Battle history shows tournament context
- [ ] Admin page displays tournament status clearly

---

## Future Enhancements (Phase 2+)

### Advanced Tournament Types
- **Double Elimination**: Losers bracket for second chances
- **Swiss-Style**: Round-robin with pairing algorithm
- **Team Tournaments**: 2v2 and 3v3 elimination brackets
- **Ladder Tournaments**: Continuous ranking with challenges

### Tournament Features
- **Prize Pools**: Accumulated entry fees or sponsor contributions
- **Seeding Options**: Manual seeding, random seeding, historical performance
- **Tournament Tiers**: Bronze-only, Gold+, All-league tournaments
- **Special Rules**: Weapon restrictions, attribute caps, themed tournaments

### Player Features
- **Tournament Registration**: Opt-in instead of auto-entry
- **Entry Fees**: Pay credits to join premium tournaments
- **Tournament History**: Detailed stats and achievements
- **Bracket Predictions**: Let players predict outcomes

### Visual Enhancements
- **Bracket Visualization**: Interactive tournament tree
- **Live Updates**: Real-time match results during execution
- **Spectator Mode**: Watch tournament battles as they occur
- **Highlight Reels**: Best moments from tournament battles

---

## Appendix

### Glossary

- **Tournament**: A structured competitive event where robots compete in elimination rounds
- **Bracket**: The structured pairing of participants showing progression path
- **Round**: A set of matches in a tournament (all participants battle once per round)
- **Bye Match**: A non-combat advancement when participant count isn't a power of 2
- **Seeding**: Ranking participants to ensure fair pairings (highest vs lowest)
- **Championship Title**: Achievement awarded to tournament winner (stored in User.championshipTitles)
- **Tournament Battle**: A battle with battleType: "tournament" (distinct from league battles)

### Reference Documentation

- **PRD_MATCHMAKING.md**: Matchmaking algorithm and league battle system
- **PRD_ECONOMY_SYSTEM.md**: Financial calculations and reward structures
- **DATABASE_SCHEMA.md**: Complete database schema and relationships
- **BATTLE_REWARDS_IMPLEMENTATION.md**: Battle reward calculation details

### Database Diagram (Simplified)

```
Tournament
  ├─→ TournamentMatch (1:N)
  │     ├─→ Robot (robot1Id)
  │     ├─→ Robot (robot2Id)
  │     ├─→ Robot (winnerId)
  │     └─→ Battle (battleId)
  └─→ Robot (winnerId)

User
  └─→ Robot (1:N)
        ├─→ Battle (1:N)
        │     └─→ TournamentMatch (1:1)
        └─→ ScheduledMatch (1:N)
```

### Example API Workflow

```
1. Admin creates tournament:
   POST /api/admin/tournaments/create
   → Returns tournament with 16 participants, 4 rounds

2. Admin checks status:
   GET /api/admin/tournaments/1
   → Shows Round 1, 8 pending matches

3. Admin executes Round 1:
   POST /api/admin/tournaments/1/execute-round
   → Creates 8 scheduled matches, executes battles
   → Returns summary: 8 battles completed, 8 winners

4. Admin executes Round 2:
   POST /api/admin/tournaments/1/execute-round
   → 4 matches executed, quarter-finals complete

5. Auto-progression continues:
   → Semi-finals executed
   → Finals executed
   → Tournament completes
   → Winner awarded championship title
   → New tournament auto-created

6. Player views their robot:
   GET /api/robots/123
   → Shows: 1 league match, 1 tournament match upcoming
   → Battle history shows tournament victories
```

---

## Implementation Status

### Completion Summary

**Status**: ✅ **100% COMPLETE - Ready for Production**  
**Completion Date**: February 5, 2026  
**Implementation Version**: v1.10  
**Branch**: `copilot/implement-tournament-framework`

### Implementation Statistics

**Code Metrics:**
- **Total Lines Added**: ~3,000+ lines
  - Backend services: 1,250 lines
  - Frontend components: 1,500+ lines
  - Admin endpoints: 330 lines
  - Documentation: 1,500+ lines
  - Database schema: 150 lines

**Files Created**: 11 files
- Backend services: 3 (`tournamentService.ts`, `tournamentRewards.ts`, `tournamentBattleOrchestrator.ts`)
- API routes: 1 (`adminTournaments.ts`)
- Frontend components: 2 (`TournamentManagement.tsx`, `TournamentsPage.tsx`)
- Utils: 1 (`tournamentApi.ts`)
- Documentation: 2 (IMPLEMENTATION_SUMMARY.md, TESTING_GUIDE.md)
- Database: 1 migration (`20260205111500_add_tournament_system`)

**Files Modified**: 15+ files
- Backend: 6 files (`admin.ts`, `schema.prisma`, `battleOrchestrator.ts`, etc.)
- Frontend: 6 files (`UpcomingMatches.tsx`, `BattleHistoryPage.tsx`, `RecentMatches.tsx`, etc.)
- Documentation: 3 files

**API Endpoints:**
- New endpoints: 5 tournament admin routes
- Updated endpoints: 2 (upcoming matches, battle history)

**Database Changes:**
- New tables: Tournament, TournamentMatch
- Updated tables: Battle (added tournamentId, tournamentRound)
- Indexes: 4 new indexes for performance

### Features Implemented

**Backend (100% Complete):**
- ✅ Single elimination tournament framework
- ✅ ELO-based seeding and bracket generation
- ✅ Bye match handling for odd participant counts
- ✅ Tournament-specific enhanced rewards (size-based scaling)
- ✅ Progressive round bonuses
- ✅ Championship title awards
- ✅ Daily cycle integration with auto-creation
- ✅ Complete admin API (5 endpoints)
- ✅ Full battle system integration
- ✅ Draw handling with HP tiebreaker
- ✅ Tournament session logs

**Frontend (100% Complete):**
- ✅ Admin tournament management UI
- ✅ Tournament creation and execution controls
- ✅ My Robots page tournament match display
- ✅ Battle history tournament indicators
- ✅ Public tournaments viewing page
- ✅ Tournament details modal with participation tracking
- ✅ Status badges and progress bars
- ✅ Pagination for large tournaments
- ✅ Battle type filter in admin panel

**System Capabilities:**
- ✅ Multiple concurrent tournaments (different robots)
- ✅ Continuous tournament flow (auto-creation)
- ✅ Battle-ready eligibility checking
- ✅ Tournament-league battle coexistence
- ✅ Comprehensive error handling
- ✅ Detailed execution summaries

### Post-Implementation Corrections (v1.3)

**Critical Reward Formula Changes:**

| Aspect | Original v1.2 | Corrected v1.3 | Change |
|--------|---------------|----------------|--------|
| Base Credits | ₡50,000 | ₡20,000 | -60% |
| Size Multiplier | `1 + log10(x/10)` | `1 + log10(x/10) × 0.5` | Halved |
| Loser Reward | 0 (winner-take-all) | 30% participation | Added |
| Example (100 robots, R3/4) | ₡75,000 | ₡22,500 | -70% |
| Base Prestige | 30 | 15 | -50% |
| Base Fame | 20 | 10 | -50% |

**Issues Fixed:**
1. ✅ Loser rewards were incorrectly zero - now 30% participation
2. ✅ Reward scaling was too high - reduced base by 60% and halved multiplier
3. ✅ Bye match rules needed clarification - documented tournament vs league byes
4. ✅ Prisma relation error - fixed TournamentMatch.battle relation
5. ✅ Robots remaining calculation - corrected to count actual participants
6. ✅ Draw handling - added HP tiebreaker system
7. ✅ User participation tracking - added comprehensive tournament details modal
8. ✅ ELO and stable name display - improved tournament UI
9. ✅ Pagination - added for large tournaments

---

## Design Principles

### 1. Minimal Breaking Changes
- Existing league battles unchanged
- No modifications to core battle system
- Additive changes only
- Backward compatible with existing data

### 2. Clear Visual Distinction
- 🏆 Tournament trophy icon throughout UI
- 🟡 Yellow borders for tournament elements
- Round name badges (Finals, Semi-finals, etc.)
- Consistent visual language across all views

### 3. User Experience Focus
- Always-on tournaments (no downtime)
- Clear progression indicators
- Intuitive admin controls
- Seamless integration with existing features
- Responsive design for all screen sizes

### 4. Performance Considerations
- Database indexes on key fields (status, tournamentId+round)
- Efficient queries with proper relations
- Pagination for large result sets (20-50 items)
- Optimized bracket generation algorithm
- Minimal database queries (batch operations)

### 5. Scalability Approach
- Supports 10 to 100,000+ robots
- Logarithmic reward scaling prevents inflation
- Efficient bracket algorithm (O(n log n))
- Multiple concurrent tournaments supported
- Handles non-power-of-2 participant counts gracefully

### 6. Code Quality Standards
- ✅ TypeScript strict mode compliance
- ✅ Prisma for type-safe database operations
- ✅ Consistent naming conventions
- ✅ Error handling in all async operations
- ✅ Detailed logging for debugging
- ✅ Transaction safety for state updates
- ✅ Integration with existing economy system
- ✅ No exposed internal state
- ✅ Proper error messages (no sensitive data leaks)

---

## Testing Guide

### Quick Start Testing

#### Prerequisites
```bash
# 1. Pull latest code
git pull

# 2. Install dependencies (if needed)
cd app/backend && pnpm install
cd app/frontend && pnpm install

# 3. Reset database
cd app/backend
pnpm run prisma:reset

# 4. Apply migrations
pnpm run prisma:migrate

# 5. Seed database (optional - includes test users)
pnpm run prisma:seed
```

#### Running the System
```bash
# Terminal 1: Start backend
cd app/backend
pnpm run dev

# Terminal 2: Start frontend
cd app/frontend
pnpm run dev

# Terminal 3: Open browser
# Navigate to: http://localhost:5173
# Login as admin: admin@armouredsouls.com / password
```

### Test Scenarios

#### Scenario 1: Fresh Database (No Data)

**Steps:**
1. Reset database (clean slate)
2. Start backend and frontend
3. Login to admin panel
4. Navigate to "Daily Cycle" tab
5. Click "Run 1 Day"

**Expected Results:**
```json
{
  "cycle": 1,
  "repairPreTournament": { "robotsRepaired": 0 },
  "tournaments": {
    "tournamentsExecuted": 0,
    "roundsExecuted": 0,
    "matchesExecuted": 0,
    "tournamentsCompleted": 0,
    "tournamentsCreated": 0
  },
  "repairPreLeague": { "robotsRepaired": 0 },
  "matchmaking": { "matchesCreated": 0 },
  "battles": { "battlesProcessed": 0 },
  "finances": { "usersProcessed": 0 }
}
```

**Why No Tournament?**
- Tournament auto-creation requires ≥8 battle-ready robots
- Fresh database has 0 robots
- Console log: `[Tournament] Insufficient robots for auto-tournament (0/8)`

#### Scenario 2: Fresh Database WITH User Generation

**Steps:**
1. Reset database
2. Start backend and frontend
3. Login to admin panel
4. Navigate to "Daily Cycle" tab
5. Enable "Generate users per cycle" checkbox
6. Click "Run 10 Days"

**Expected Results by Cycle:**

- **Cycle 1-3**: Users created, but <8 robots (no tournament)
- **Cycle 4**: 10 robots → **First tournament auto-created!** 🏆
  - Participants: All 10 battle-ready robots
  - Bracket: 16-slot bracket (6 byes for top seeds)
  - Round 1 execution: 5 matches fought
- **Cycle 5**: Round 2 execution (Quarter-finals)
- **Cycle 6**: Round 3 execution (Semi-finals)
- **Cycle 7**: Round 4 execution (Finals) → Champion crowned! 🏆
- **Cycle 8**: **New tournament auto-created!**

**Console Logs to Watch:**

Cycle 1-3 (Before Tournament):
```
[Admin] === Cycle 1 (1/10) ===
[Admin] Generated 1 users for cycle 1
[Tournament] Insufficient robots for auto-tournament (1/8)
```

Cycle 4 (First Tournament):
```
[Admin] === Cycle 4 (4/10) ===
[Admin] Generated 4 users for cycle 4
[Tournament] Auto-creating tournament with 10 eligible robots
[Tournament] Created tournament with 10 participants
[Tournament] Created 16-slot bracket (6 byes, 10 real matches)
[Admin] Auto-created tournament: All-Robots Tournament #1
[Admin] Tournaments: 1 executed, 1 rounds, 5 matches
```

Cycle 7 (Finals):
```
[Admin] === Cycle 7 (7/10) ===
[Tournament] Tournament completed! Champion: [RobotName]
[Admin] Tournaments: 1 executed, 1 rounds, 1 matches, 1 completed
```

#### Scenario 3: With Seeded Data

**Setup:**
```bash
cd app/backend
pnpm run prisma:seed
```

**Expected State:**
- 100 users with robots
- All robots have weapons
- Sufficient robots for tournaments

**Test Steps:**
1. Login to admin panel
2. Navigate to "Tournaments" tab
3. Click "Create Tournament"

**Expected Results:**
- ✅ Tournament created immediately
- ✅ Shows participant count (e.g., "91 participants")
- ✅ Shows bracket size (e.g., "128-slot bracket")
- ✅ Shows current round: "Round 1/7"
- ✅ Lists all Round 1 matches
- ✅ Some matches marked as "Bye" (auto-complete)

**Execute Tournament:**
1. Click "Execute Round" button
2. Wait for processing (~5-30 seconds depending on matches)
3. Check results:
   - ✅ All non-bye matches completed
   - ✅ Winners advanced to next round
   - ✅ Current round increments
   - ✅ Round 2 matches now visible

### Performance Benchmarks

| Tournament Size | Creation Time | Match Execution (per round) | Total Duration |
|-----------------|---------------|----------------------------|----------------|
| Small (15 robots) | <1 second | 1-3 seconds | 4 cycles (4 rounds) |
| Medium (100 robots) | 1-2 seconds | 5-15 seconds | 7 cycles (7 rounds) |
| Large (1000 robots) | 5-10 seconds | 30-90 seconds | 10 cycles (10 rounds) |

**Note:** Execution time varies based on:
- Number of matches in round
- Server hardware
- Database performance
- Other concurrent operations

### Verification Checklist

#### Backend Functionality
- [ ] Daily cycle completes without errors
- [ ] Tournament auto-creates when ≥8 robots available
- [ ] Tournament matches execute correctly
- [ ] Winners advance to next round properly
- [ ] Tournament completes and crowns champion
- [ ] New tournament auto-creates after completion
- [ ] Rewards calculated correctly (tournament size-based)
- [ ] Battle records created for all matches
- [ ] Bye matches auto-complete (no combat, but a battle record and a loss-equivalent credit award)
- [ ] Draw handling works with HP tiebreaker

#### Frontend Functionality
- [ ] Admin panel loads without errors
- [ ] Tournaments tab displays active tournaments
- [ ] Create tournament button works
- [ ] Execute round button works
- [ ] Tournament details display correctly
- [ ] Public tournaments page shows all tournaments
- [ ] Filter tabs work (All/Active/Completed)
- [ ] My Robots shows upcoming tournament matches
- [ ] Battle history shows tournament battles
- [ ] Tournament badges (🏆) display correctly
- [ ] Round names display correctly
- [ ] Pagination works for large tournaments

#### Error Handling
- [ ] Graceful handling of insufficient robots
- [ ] Clear error messages for failed operations
- [ ] Console logs helpful for debugging
- [ ] No white screen crashes
- [ ] Proper loading states

### Database Verification Queries

**Check tournament status:**
```sql
SELECT id, name, status, currentRound, maxRounds, totalParticipants, winnerId
FROM Tournament
ORDER BY createdAt DESC
LIMIT 10;
```

**Check tournament matches:**
```sql
SELECT id, tournamentId, round, robot1Id, robot2Id, winnerId, isByeMatch, status
FROM TournamentMatch
WHERE tournamentId = [TOURNAMENT_ID]
ORDER BY round, matchOrder;
```

**Check eligible robots:**
```sql
SELECT id, name, currentHP, maxHP, (currentHP * 1.0 / maxHP) as hpPercentage
FROM Robot
WHERE name != 'Bye Robot'
  AND currentHP >= maxHP * 0.75
ORDER BY elo DESC;
```

**Check battle history with tournaments:**
```sql
SELECT b.id, b.battleType, b.tournamentId, b.tournamentRound, 
       r1.name as robot1Name, r2.name as robot2Name, b.winnerId
FROM Battle b
LEFT JOIN Robot r1 ON b.robot1Id = r1.id
LEFT JOIN Robot r2 ON b.robot2Id = r2.id
WHERE b.tournamentId IS NOT NULL
ORDER BY b.createdAt DESC
LIMIT 20;
```

### Troubleshooting Guide

#### Issue: No Tournaments Created

**Symptom:** Daily cycle runs but no tournaments appear

**Possible Causes:**
1. **Insufficient robots** (<8 available)
   - Check: Admin panel → Stats → Total robots
   - Solution: Run more cycles with user generation enabled
   - Or: Manually seed database with test users

2. **Robots not battle-ready**
   - Robots need weapons equipped
   - Solution: Ensure weapons are equipped before cycle runs

3. **Active tournament already exists**
   - Only creates new tournament if none active
   - Solution: Wait for current tournament to complete

**How to Verify:**
Check backend console for:
```
[Tournament] Insufficient robots for auto-tournament (X/8)
```
Or:
```
[Tournament] Active tournament exists. Skipping auto-creation.
```

#### Issue: Admin Panel Blank White Page

**Symptom:** Navigating to /admin#tournaments shows blank page

**Cause:** Fixed in commit 1e812f8 (API response structure mismatch)

**Verify Fix:**
- Check browser console (F12) for errors
- Should see no errors related to `currentRoundMatches`
- Tournament details should load successfully

**If Still Broken:**
1. Hard refresh browser (Ctrl+Shift+R)
2. Clear browser cache
3. Check backend is running
4. Verify latest code pulled

#### Issue: Battle History Shows Nothing

**Symptom:** Battle history page empty or shows error

**Possible Causes:**
1. **No battles yet** (fresh database)
   - Normal for new installations
   - Solution: Run some daily cycles to generate battles

2. **API error** (check console)
   - Check browser console (F12)
   - Look for error messages
   - Solution: Check backend logs for API errors

3. **Authentication issue**
   - Token expired or missing
   - Solution: Re-login

**Debugging:**
- Open browser console (F12)
- Look for logs starting with `[BattleHistory]`
- Error details will show specific issue

#### Issue: Tournament Matches Don't Execute

**Symptom:** Execute round button doesn't work

**Possible Causes:**
1. **No current round matches**
   - Tournament already completed
   - Or all matches are byes (auto-complete)

2. **API error**
   - Check backend logs
   - Check browser console

3. **Robots not ready**
   - Should auto-repair before tournaments
   - Check robot HP levels

**Solution:**
- Check backend console for error details
- Verify tournament status in database
- Ensure auto-repair is enabled

### API Testing (Optional)

#### Using curl or Postman

**Get all tournaments:**
```bash
curl -X GET http://localhost:3001/api/admin/tournaments \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Create tournament:**
```bash
curl -X POST http://localhost:3001/api/admin/tournaments/create \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json"
```

**Execute tournament round:**
```bash
curl -X POST http://localhost:3001/api/admin/tournaments/[ID]/execute-round \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Get eligible robots:**
```bash
curl -X GET http://localhost:3001/api/admin/tournaments/eligible-robots \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## User Guide

### For Admins

#### Creating a Tournament

1. Navigate to Admin page → Tournaments tab
2. Click "Create Tournament" button
3. System automatically:
   - Gathers all battle-ready robots (weapons equipped for loadout type)
   - Creates single elimination bracket
   - Assigns byes to highest ELO robots (if needed)
   - Sets tournament to "active" status
4. View tournament details:
   - Participant count
   - Bracket size
   - Current round
   - Pending matches

#### Executing Tournament Rounds

1. Click "Execute Round" button in tournament details
2. System processes all matches in current round:
   - Executes battles using combat simulator
   - Awards rewards to winners and losers
   - Records battle results
3. Winners automatically advance to next round
4. Round number increments
5. When finals complete:
   - Tournament ends
   - Champion crowned
   - Championship title awarded
   - New tournament auto-creates (if ≥8 eligible robots)

#### Daily Cycle Integration

1. Navigate to Admin page → Daily Cycle tab
2. Configure options:
   - ☑ Auto-repair robots (before tournament)
   - ☑ Include tournaments
   - ☑ Auto-repair robots (before leagues)
   - ☑ Include daily finances
   - ☑ Generate users per cycle
3. Set number of cycles to run
4. Click "Run Daily Cycle"
5. System executes in order:
   - Auto-repair all robots
   - Execute tournament rounds
   - Auto-repair all robots
   - Execute league matches
   - Rebalance leagues (if scheduled)
   - Process daily finances

**Tournament Execution in Daily Cycle:**
- If tournament active: Executes current round
- If no tournament: Auto-creates new tournament (if ≥8 eligible robots)
- All pending matches in round execute sequentially
- Summary shows: tournaments executed, rounds executed, matches executed

#### Creation Cadence Across Participant Types (Spec #46)

**All three participant types create the next bracket in the same run that completes the previous one.** Every tournament job — `tournament` (1v1), `team2v2Tournament`, and `team3v3Tournament` — processes the active tournament's round and then attempts auto-creation unconditionally, on every run.

This matters because the auto-creation attempt is what detects that the previous tournament has just finished. A handler that returns immediately after processing a round cannot create the replacement until its *next* scheduled run, which costs one idle cycle per tournament.

Before Spec #46, `executeTeam2v2TournamentCycle` and `executeTeam3v3TournamentCycle` returned from inside their `if (activeTournament)` branch and so never reached auto-creation on a run that processed a round, while the 1v1 handler always did. Team tournaments were therefore quietly rarer than 1v1 tournaments at equal participant availability. Both team handlers now share `executeTeamTournamentCycle(teamSize)`, which mirrors the 1v1 control flow.

The guards that prevent over-creation live inside `autoCreateNextTeamTournament()` and `autoCreateNextTournament()`, not in the handlers:

- A tournament of that participant type already `pending` or `active` → returns null, logs that it is skipping
- Eligible participants below the minimum bracket size → returns null, logs the participant type and the shortfall

`JobContext` reporting follows one convention across all three types: when a round was processed, the context describes the processed tournament; the newly created tournament is reported only when no round ran. This keeps the monitoring notifications and the admin scheduler view unchanged.

Auto-creation is suppressed while the season is in its Preparation_Phase (Spec #45). Until that spec ships the check is inert.

### For Players

#### Viewing Upcoming Tournament Matches

1. Navigate to My Robots page
2. Scroll to "Upcoming Matches" section
3. Tournament matches display with:
   - 🏆 Trophy badge
   - Yellow border (visual distinction)
   - Tournament name
   - Round name (Finals, Semi-finals, Quarter-finals, etc.)
   - Opponent robot name
   - "Pending" status (tournaments execute as group)
4. Both league and tournament matches shown together

#### Viewing Tournament Battle History

1. Navigate to Battle History page
2. Tournament battles display with:
   - 🏆 Trophy badge at top of card
   - Yellow double border
   - Tournament name and round name
   - Battle outcome (Victory/Defeat)
   - Rewards breakdown (credits, prestige, fame)
   - Championship title notification (if finals winner)
3. Filter by battle type if needed

#### Viewing All Tournaments

1. Navigate to Tournaments page (Battle menu)
2. **Running now**: one card per type, always 1v1, 2v2, 3v3 (a dashed placeholder when none of that type runs):
   - Event name, number and entrant count, with a "Bracket →" link
   - "Round 2 of 9 · final in 7 days" (named rounds: Quarter-finals, Semi-finals, Finals) and a progress bar
   - Your entries: one line per entry still in (with the next opponent, or "bye this round"), all knocked-out entries on one "Out" line with the round they lost in; with no entries, a link to the Booking Office
3. **Champions this season**: one line per completed tournament, newest first, with the champion (robot profile, or the stable for teams), its stable, and "Yours" on the player's own titles
4. Click a bracket link for details:
   - Full participant list
   - Current round matches
   - Your robots' participation
   - Tournament progression

---

## Deployment Guide

### Database Migration

#### Before Running Migration

1. **Backup your database**
   ```bash
   # PostgreSQL example
   pg_dump -U username -d database_name > backup_$(date +%Y%m%d).sql
   ```

2. **Test on development environment first**
   - Never run migrations directly on production
   - Verify migration works on dev/staging

3. **Verify Prisma version compatibility**
   ```bash
   cd app/backend
   npm list prisma
   ```

#### Migration Details

**Migration File:**
- Location: `app/backend/prisma/migrations/20260205111500_add_tournament_system/`
- File: `migration.sql`

**Migration Includes:**
- Create Tournament table
- Create TournamentMatch table
- Update Battle table (add tournamentId, tournamentRound, update battleType)
- Add indexes for performance
- Add foreign key constraints

#### To Apply Migration

```bash
cd app/backend

# 1. Apply migration
pnpm exec prisma migrate deploy

# 2. Regenerate Prisma client
pnpm exec prisma generate

# 3. Verify migration applied
pnpm exec prisma migrate status

# 4. Restart backend server
pnpm run dev
```

#### Rollback Procedure (if needed)

```bash
# 1. Restore database from backup
psql -U username -d database_name < backup_YYYYMMDD.sql

# 2. Reset Prisma migrations
pnpm run db:reset

# 3. Apply migrations up to previous version
pnpm exec prisma migrate deploy
```

### Deployment Checklist

#### Pre-Deployment

- [ ] All tests passing
- [ ] Database backup created
- [ ] Migration tested on staging
- [ ] Frontend build successful
- [ ] Backend build successful
- [ ] Environment variables configured
- [ ] API endpoints documented
- [ ] User guide reviewed

#### Deployment Steps

1. [ ] Stop backend server
2. [ ] Pull latest code
3. [ ] Install dependencies (`pnpm install`)
4. [ ] Apply database migration
5. [ ] Regenerate Prisma client
6. [ ] Build frontend (`pnpm run build`)
7. [ ] Build backend (`pnpm run build`)
8. [ ] Start backend server
9. [ ] Verify health check endpoint
10. [ ] Test tournament creation
11. [ ] Test tournament execution
12. [ ] Verify UI displays correctly

#### Post-Deployment Verification

- [ ] Admin panel loads without errors
- [ ] Tournament creation works
- [ ] Tournament execution works
- [ ] My Robots shows tournament matches
- [ ] Battle history shows tournament battles
- [ ] Public tournaments page works
- [ ] Daily cycle includes tournaments
- [ ] Auto-tournament creation works
- [ ] Rewards calculated correctly
- [ ] No console errors in browser
- [ ] No errors in backend logs

#### Monitoring

**Key Metrics to Watch:**
- Tournament creation rate
- Tournament completion rate
- Average tournament duration
- Battle execution time
- Database query performance
- API response times
- Error rates

**Log Files to Monitor:**
- Backend application logs
- Database query logs
- Frontend error logs (browser console)
- API access logs

**Alerts to Configure:**
- Tournament creation failures
- Battle execution failures
- Database connection issues
- High API error rates
- Slow query performance

### Success Criteria

A successful deployment should demonstrate:

1. ✅ **Auto-Creation:** Tournament automatically creates when conditions met
2. ✅ **Bracket Generation:** Proper power-of-2 bracket with byes
3. ✅ **Match Execution:** All matches process correctly
4. ✅ **Winner Advancement:** Winners move to next round
5. ✅ **Tournament Completion:** Champion crowned, next tournament starts
6. ✅ **Reward Distribution:** Size-based rewards calculated correctly
7. ✅ **Battle Records:** All matches saved to database
8. ✅ **UI Display:** All tournament info visible to users
9. ✅ **No Errors:** System runs smoothly without crashes
10. ✅ **Performance:** Handles tournaments of various sizes efficiently

---

## Conclusion

This PRD provides a comprehensive specification for the Tournament System in Armoured Souls. The system has been fully implemented, tested, and deployed with the following achievements:

**Implementation Highlights:**
- **Flexibility**: Framework supports multiple tournament types
- **Integration**: Works seamlessly with existing league battles and economy
- **Automation**: Tournaments run continuously without manual intervention
- **Player Value**: Enhanced rewards and prestige for competitive events
- **Scalability**: Handles 10 to 100,000+ robots efficiently
- **Performance**: Optimized for fast execution and minimal database load

**Current Status:**
- ✅ All phases complete (1-6)
- ✅ Backend 100% functional
- ✅ Frontend 100% functional
- ✅ Testing guide complete
- ✅ User guide complete
- ✅ Deployment guide complete
- ✅ All known issues resolved

**Production Readiness:**
- ✅ Database migration ready
- ✅ Code quality standards met
- ✅ Performance benchmarks achieved
- ✅ Error handling comprehensive
- ✅ Documentation complete
- ✅ User testing successful

The single elimination tournament provides immediate competitive value while establishing the foundation for future tournament types (double elimination, Swiss-style, team tournaments, etc.).

**Estimated Timeline**: ✅ Completed in 4 weeks  
**Dependencies**: ✅ All dependencies met (battle system, matchmaking, economy)

---

## Additional Resources

- **Implementation Summary**: `docs/TOURNAMENT_IMPLEMENTATION_SUMMARY.md` (can be archived)
- **Testing Guide**: `docs/TOURNAMENT_TESTING_GUIDE.md` (can be archived)
- **Completion Summary**: `docs/TOURNAMENT_SYSTEM_COMPLETE.md` (can be archived)
- **Related PRDs**: 
  - `docs/prd_core/PRD_MATCHMAKING.md` - Matchmaking system
  - `docs/prd_core/PRD_ECONOMY_SYSTEM.md` - Financial integration
  - `docs/prd_core/DATABASE_SCHEMA.md` - Database structure
