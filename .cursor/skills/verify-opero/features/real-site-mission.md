# Real-site mission

The standing drive for every house `behavior` pull request. A person asks for something in plain words and names no website. The planner chooses the site, the agent browses it the way a person would, and the chat answer comes from the real page. The example.com run is only a quick health check. It is never a pass for this feature.

## Sub-features

- `planner-picks-site` writes a plan whose steps name a real site the person never typed.
- `clicks-through` uses `stagehand_act` to click from the list or section page to one article.
- `answer-checked` sends the agent's done to the planner while later steps are open, and the planner accepts it only when the opened page meets the end. The thread shows "Checking the answer against the page…" at that moment.
- `real-answer` finishes Done with a headline and one fact, both on the opened article page.
- `blocked-site-replans` moves to another public site when the chosen site blocks the browser (a verification wall), instead of asking the person.

## How to get to it (user POV)

- Open the page, open the agent, and type this mission in the composer. It names no site:
  "What's the news from today about the global markets? Tell me the headline of the newest story and one key fact from it."
- Press Send and watch the Computer until the mission pill shows Done.

## Driving it with control-ui

Preconditions:

- Doctor passes: connection Live, badge Ready or מוכן.
- No other mission is running. A running mission is aborted by this Send, which is a different feature.

Drive:

- `node .cursor/skills/verify-opero/bin/drive.mjs send real-site --text "<mission>" --wait-ms 180000`
- Open `data/traces/<missionId>.jsonl` for that mission.

Pass needs all of these:

- The mission pill is Done.
- The `plan` line and the first `apply` name a site the mission text did not contain.
- The trace has at least one `stagehand_act` click on that site after it opened.
- The `url` on the final `done` action is an article page, not the home page and not a section or list page.
- The last agent line in the thread names a headline and one fact. Both appear on that article page, as the evidence `page.png` or the Computer picture shows.
- The report names the site the planner chose.

Fail when any of these happen:

- The answer is from example.com, from memory, or from a list or section page.
- The mission ends Blocked, or ends on "I need a different approach" after a site blocked the browser and no other site was tried.
- The headline or the fact is not on the article page.

A bot check on every site the planner tries is Not checked, with the screenshot as the reason. It is never a pass.

## Gotchas

- News changes by the minute. Judge the answer against the page the agent opened, not a page opened later.
- Reuters hides zero-width characters between words. A quote that looks identical on screen is still a match.
- Cookie and consent banners are expected. The agent dismisses them with `stagehand_act`. A banner alone is not a block.
- Planner and Browserbase latency can reach a minute or two. Use the full wait before judging.
- A transact mission such as "build a cart with milk and chocolate and order it" uses the same planner path, but it stops at the approval question before any order. Do not use it as the standing drive.
