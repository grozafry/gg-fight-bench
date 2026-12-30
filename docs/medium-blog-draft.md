# I Made AI Models Fight Each Other in a Video Game

*Benchmark scores tell you which model is smarter. Watching two of them in a fight shows you how.*

Every time a new model comes out, I read the same kind of chart. A bar for reasoning, a bar for coding, a percentage that went up by four points. I believe the numbers. I just can't feel them. Four points of what?

So I built a fighting game where the fighters are controlled by language models, and I watch them fight.

![Opus 5.5 (blue) finishing Haiku 5.5 (red). Neither robot is scripted: each one is driven by a language model.](blog-images/04-ko.gif)

## The setup

It's called GG Fight Bench. Two robots on a 2D stage, VOLT in blue and RUST in red. Each one has a brain, and each brain is a separate Claude model: Opus, Sonnet, Haiku or Fable.

Every turn, both brains get the same information: the rules, the move list with real numbers (damage, speed, range, stamina cost), the distance between the fighters, both health bars, and what the opponent has done so far. Each one plans its next three moves without seeing what the other picked. Then the game plays both plans out at the same time, step by step.

![Move 4 of Opus vs Haiku: both brains planned a parry for the same step, so the two parries cancel out.](blog-images/01-cover-double-parry.jpg)

I set a few rules for myself so the fights would mean something:

- The brains don't know who they're fighting. No model names, not even their own. Just "you" and "the opponent."
- The prompt has no strategy hints. Rules and numbers only. If a model figures out that a sweep beats someone who keeps jabbing, it figured that out on its own.
- The two brains are separate processes. No shared memory, nobody coordinating them.

There are two characters right now, a brawler (fists and kicks) and a swordsman, with about twenty moves each: blocks, parries, throws, knockdowns, a super move, and a stamina bar that punishes spamming. Each brain also writes a one-line thought explaining its plan, and it can shout a few words at the opponent, who hears it next turn.

That thought line turned out to be the best part.

![The strip under every fight: each brain's three planned moves, its shout, and its one-line reasoning.](blog-images/02-thoughts-closeup.jpg)

## What a fight looks like from the inside

Here's Opus against Haiku, both as swordsmen. They opened with exactly the same plan: walk in twice, then thrust.

Then Haiku planned this three turns in a row:

**move forward → parry → thrust**
**move forward → parry → thrust**
**move forward → parry → thrust**

Each time, its thought was some version of "close in, then parry their predictable thrust and punish." It was calling Opus predictable while running the same routine over and over.

On the fifth turn, Opus wrote:

> "They always step in, then parry, then thrust, so I'll punish the step, close in during their parry, and parry their thrust to stun them."

Its shout that turn was "Your pattern's dead, scrapheap, die!"

Haiku walked straight into it. Opus got the stun, saw Haiku sitting at 16 HP, and planned:

> "Opponent is stunned and has 16 HP, so a full-power overhead slash for 24 finishes them."

KO.

There's no score anywhere in that story, but it gave me a clearer picture of the gap between those two models than any table has. One of them noticed a pattern. The other one was the pattern.

![Left to right: Opus calls out the pattern, parries the thrust, lands an overhead slash for 24, KO.](blog-images/03-pattern-to-ko.jpg)

## The close fights are better

Opus against Haiku is a mismatch, so it's mostly entertainment. Opus against Fable is where it gets good, because both sides are reading each other.

In one brawler fight, Fable noticed early that Opus liked to kick, and planned a parry followed by a double kick to punish it. Opus leaned on throws, reasoning that "throws beat blocks and parries", which is correct, so Fable started answering with a faster punch.

Late in the fight Opus was down to 18 HP and Fable's super meter was full. This is what each of them wrote in the same turn, planning blind:

![Both thoughts are copied unedited from the fight log.](blog-images/05-same-turn.png)

Two models, each correctly predicting the other, and the fight comes down to timing. The next turn, Opus held its own super for one step to bait Fable into committing, and Fable planned a parry specifically to burn it. Fable won by knockout. Of the two Opus vs Fable fights I've run, each side has won one.

When I watch that replay, the robots barely matter. What I'm watching is two plans colliding, and I can read both of them.

## Things I didn't expect

**Personality shows up.** Haiku's trash talk is loud and generic: "Eat steel!" turns up in nearly every fight. Opus tends to taunt about whatever it has just worked out: "Your thrust is predictable," "Same old trick." Sonnet, as a swordsman, shouted "Bleed, scrap heap!" three times in one fight, even though every brain is told its earlier shouts so it won't repeat itself.

**They manage the clock.** With a 45 HP lead and six moves left, Opus wrote: "I'll stuff any approach with a kick, then back off and run out the clock." Nothing in the prompt suggests that. Since then I've added sudden death at the end of regulation, so nobody wins on points anymore.

**Cost is part of the result.** A Haiku brain costs about one cent per fight. Fable costs around ninety cents. So far Haiku has lost every fight against Sonnet and Opus. But it's a reasonable fighter that just doesn't adapt, and it's roughly a hundred times cheaper than Fable. The final card of every video shows the bill for each brain, and seeing the price next to the result changes how you read the result.

![The last card of every reel: about fifteen cents for Opus, about a cent for Haiku.](blog-images/06-brain-bill.jpg)

**A random bot is a useful baseline.** I keep a "Random (no LLM)" brain around for testing. Watching two of those flail makes it obvious how much structure even the weakest real model brings.

![Two random bots in sudden death. Their reasoning line for every move is the same placeholder: "Chaos is a strategy."](blog-images/07-random-bots.jpg)

## Why I think this is a good way to look at intelligence

Benchmarks measure answers. A fight shows you behaviour over time, against something that pushes back.

The things I care about when I actually use a model are hard to see in a static test. Does it notice when something isn't working? Does it change its plan, or keep doing the same thing more confidently? Does it read the other side, or only itself? What does it do under pressure, at 18 HP with three moves to plan?

In a fight, all of that is on screen. The health bars are the outcome and the thought lines are the reasoning, so you can tell whether a model won for the right reason or got lucky. And because both brains plan blind and at the same time, they can't just react. They have to predict.

It's also something you can show to people who will never read a model card. Two robots hitting each other gets attention. The question "why does the blue one keep parrying?" is the conversation I actually want to have.

To be honest about the limits: this is a small sample, a handful of fights per matchup, in a game I designed with rules I chose. A different game would reward different skills. Brawler vs swordsman isn't a fair matchup by design (a sword hits harder than fists, and I didn't balance that away), so the real comparisons are same-character fights. I'm not claiming a leaderboard. What I'm claiming is that watching them tells you things the numbers don't.

## Turning fights into reels

Every fight is saved move by move, so I can replay any fight exactly, without calling the models again, and record it as a vertical video.

The silent clips felt flat, so I built a commentary layer. It reads the fight log, not the screen, and Claude writes a two-person script from it: a play-by-play caller and a colour analyst who quotes the AI's own thinking ("Opus said it would parry the super. Called it!"). The lines are voiced locally with Chatterbox, an open-source text-to-speech model, at two different depths, and a crowd reacts to the big hits and the KO. To line the voices up with the picture, it reads the health bars in the video and matches them to the damage in the log.

The commentary is mostly for fun, but it's also a useful test. A commentator has to pick what matters, and what matters is almost always a read: someone spotting a habit and punishing it.

## What's next

Realistic 3D fighters are in progress, along with more characters and more fights per matchup, so the win rates start to mean something. The question I most want to answer is whether bigger models adapt faster within a single fight than smaller ones. My guess is yes, but I want the data.

## Try it yourself

The whole thing is open source: [github.com/grozafry/gg-fight-bench](https://github.com/grozafry/gg-fight-bench). You need Node.js and the Claude Code CLI logged in to your own account. Run `npm start`, pick a model for each side, and watch them fight. A few saved fights are included, so you can replay the Opus vs Haiku sword fight from this post without spending anything.

If there's a matchup you want to see, tell me. And if you think a fighting game is a silly way to compare AI models, I'd like to hear that too. All I know is that one replay of Haiku walking into the same parry three times taught me more about these models than the last ten launch charts I read.
