---
title: "Tag Team Battles"
description: "How Tag Team combat works — phased 1v1 battles with tag-in mechanics, Active/Reserve roles, rewards, LP, and how it differs from simultaneous 2v2 League."
order: 2
lastUpdated: "2026-12-05"
relatedArticles:
  - team-battles/overview
  - facilities/booking-office
  - leagues/league-tiers
  - combat/battle-flow
---

## What Is Tag Team?

Tag Team is a **combat mode** for 2v2 teams. Unlike 2v2 League (where both robots fight simultaneously), Tag Team battles are **phased**: one robot per side is Active at a time, while the other waits in Reserve. When the Active robot yields or is destroyed, the Reserve robot tags in and continues the fight.

Your existing 2v2 team IS your tag team — no separate registration needed. To enter tag team matchmaking, subscribe both team members to the `tag_team` event via the [Booking Office](/guide/facilities/booking-office).

```callout-info
The same 2v2 team can participate in both 2v2 League (simultaneous) and Tag Team (phased). They're different combat modes, not different teams. Subscribe to both events if you want to compete in both.
```

## How a Tag Team Battle Plays Out

1. **Round 1** — Both teams' Slot 1 (Active) robots face off in a 1v1 fight
2. **Tag-in trigger** — When the Active robot yields (HP drops below yield threshold) or is destroyed, the Reserve robot tags in
3. **Round 2** — The winning robot continues with its current HP against the fresh Reserve robot
4. **Resolution** — The battle ends when one side has no robots left (both Active and Reserve yielded or destroyed). That side loses, even if its last robot had more HP than the opponent's.

### Time Limit and Draws

A Tag Team battle has **5 minutes** of combat time, shared by all rounds: a round never ends the battle early on its own clock, so the Reserves get to fight. The battle is a **draw** when the 5 minutes run out with both sides still having a robot standing, whatever the HP, or when both sides lose their last robot at the same moment. This is the same rule as 1v1 and 2v2/3v3 League: there is no HP tiebreak.

```callout-info
Until December 2026 each round had its own 2-minute limit, and a round that ran out of time ended the whole battle in a draw, often before any Reserve had fought.
```

### Slot Roles

Your team's slot order determines the roles:

- **Slot 1** (first member) = **Active** — starts the fight
- **Slot 2** (second member) = **Reserve** — tags in when Active yields or is destroyed

You can swap slot positions on the [Team Battles](/team-battles) page to change which robot leads, also while a battle is scheduled. The battle uses the order at the moment it starts. Replacing a member with a different robot stays blocked until the scheduled battle is done.

```callout-tip
Position your tankier robot in Slot 1 (Active) to absorb early damage, and a high-damage robot in Slot 2 (Reserve) to finish off a weakened opponent. Or do the opposite — lead with a glass cannon to deal burst damage, then tag in a defensive robot to clean up.
```

## Key Differences from 2v2 League

| Aspect | 2v2 League | Tag Team |
|--------|-----------|----------|
| Combat style | All 4 robots fight simultaneously | 1v1 phased — one active per side |
| Team coordination effects | Active (focus fire, shield regen, formation) | Not active (only 1 robot fighting at a time) |
| HP carries over | N/A (simultaneous) | Yes — winning robot keeps its HP for the next round |
| Relevant attributes | Team attributes (Sync, Support, Formation) | Individual combat attributes |
| Subscription event | `league_2v2` | `tag_team` |

## Matchmaking

Tag Team uses the same LP-primary matchmaking as other leagues:

- Teams are paired within the same **tag team league tier and instance**
- LP difference is the primary scoring factor
- Recent opponents are penalised to force variety
- Same-stable teams cannot be matched against each other
- Byes are issued when an odd number of teams are eligible. A bye is an automatic win paying a team pool of the participation reward × 2 × 0.75 (1.5× the solo figure), with no prestige, no fame, and no damage taken — nothing is simulated
- Weapons are checked again when the battle starts. If either robot (Active **or** Reserve) has no main weapon, the team **forfeits**: an automatic loss with no credits, and the other team wins with the same reward as a bye. If both teams have an unarmed robot, the battle is a draw with no credits

Tag Team has its own **separate LP and league tier** (`tagTeamLp`, `tagTeamLeague`) — independent from 2v2 League standings.

## Daily Schedule

| Time (UTC) | What happens |
|------------|-------------|
| 11:00 | All robots repaired → tag team battles executed → leagues rebalanced → next-day matchmaking |

Tag team runs daily. Matches scheduled today execute tomorrow at 11:00 UTC.

## Rewards

Each tag team earns one **team credit pool**: the solo reward × 2 robots × 0.75, so **1.5×** a standard league reward. A win pays 1.5× (win + participation); a loss or draw pays 1.5× the participation reward. The pool is paid to the stable and split evenly between the two robots (an odd credit goes to the active robot).

| Tier | Winner pool (per robot) | Loser/Draw pool (per robot) |
|------|-------------------|----------------------|
| Bronze | ₡13,500 (₡6,750) | ₡2,250 (₡1,125) |
| Silver | ₡27,000 (₡13,500) | ₡4,500 (₡2,250) |
| Gold | ₡54,000 (₡27,000) | ₡9,000 (₡4,500) |
| Platinum | ₡108,000 (₡54,000) | ₡18,000 (₡9,000) |
| Diamond | ₡207,000 (₡103,500) | ₡34,500 (₡17,250) |
| Champion | ₡405,000 (₡202,500) | ₡67,500 (₡33,750) |

```callout-info
Season 2 reduced team credit pools by 25%: tag team pools were 2× a solo reward. Fame, LP, ELO and streaming are unchanged.
```

### LP Changes

- **Win**: +3 LP
- **Draw**: +1 LP
- **Loss**: −1 LP (minimum 0)

### Prestige

A Tag Team win earns your stable the same Prestige as a 2v2 League win in the same tier (+5 in Bronze up to +75 in Champion), once per team win. Only winners earn prestige.

```callout-info
Tag Team used to pay 1.6× that amount, more than a 2v2 League win for the same two robots. It now pays the same.
```

### Fame & Streaming

Both robots earn fame and streaming revenue based on their individual performance, same as other modes.

### ELO

ELO changes are calculated from the combined team ELO (sum of both members' ELO). The change is applied equally to both robots on the team — even the Reserve robot who may not have fought.

## League System

Tag Team has its own 6-tier league, independent from 2v2 League:

- A team enters Tag Team's **Bronze** tier the first time both members are subscribed to `tag_team`, independently of its 2v2 League tier
- Promotion/demotion thresholds are the same as other leagues (top/bottom 10%)
- Requires 5 cycles in a tier before promotion/demotion applies
- Your tag team tier has no effect on your 2v2 League tier and vice versa

## Strategy Tips

- **Yield threshold matters more in Tag Team** — a higher threshold means your Active robot tags out earlier with more HP preserved for the Reserve to benefit from a weakened opponent. A lower threshold means your Active fights longer but the Reserve faces a stronger opponent.
- **Slot order is tactical** — lead with a robot built for endurance (high armor, shield, HP) to soften the opponent, then finish with a damage dealer.
- **Tuning is per-robot** — tune your Active robot for the expected first matchup and your Reserve for a different profile.
- **Tag Team rewards stack with 2v2 League** — subscribe to both events on the same team to earn from both modes daily.

## What's Next?

- [Team Battles Overview](/guide/team-battles/overview) — How simultaneous 2v2/3v3 League battles work
- [Booking Office](/guide/facilities/booking-office) — Manage subscriptions for tag team
- [Battle Flow](/guide/combat/battle-flow) — The combat resolution system used by all modes
- [Tactical Tuning](/guide/strategy/tactical-tuning) — How to tune robots differently for tag team
