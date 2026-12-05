# Real-site mission

The standing drive for every house `behavior` pull request. Opero browses a real news site the way a person asks it to: it opens the site, clicks through to the newest global markets story, reads it, and answers in chat with that story's real headline and one fact from it. The example.com run is only a quick health check. It is never a pass for this feature.

## Sub-features

- `opens-site` opens the news site in the Computer from a plain chat mission.
- `clicks-through` uses `stagehand_act` to click from the front or section page to one article.
- `reads-article` uses `stagehand_extract` on the article page.
- `real-answer` finishes Done with a headline and one fact that are on that article page.

## How to get to it (user POV)

- Open the page, open the agent, and type the mission in the composer:
  "Open apnews.com, go to the business or markets section, open the newest story about global markets, and tell me its headline and one key fact from it."
- Press Send and watch the Computer until the mission pill shows Done.
- If AP News blocks the browser (a bot check or an access-denied page), send the same mission with Yahoo Finance instead: "Open finance.yahoo.com/topic/stock-market-news, open the newest story about global markets, and tell me its headline and one key fact from it."

## Driving it with control-ui

Preconditions:

- Doctor passes: connection Live, badge Ready or מוכן.
- No other mission is running. A running mission is aborted by this Send, which is a different feature.

Drive:

- `node .cursor/skills/verify-opero/bin/drive.mjs send real-site --text "<mission>" --wait-ms 180000`
- Open `data/traces/<missionId>.jsonl` for that mission.

Pass needs all of these:

- The mission pill is Done.
- The trace has at least one `apply` line whose action is `stagehand_act` with a click on the site, and at least one `stagehand_extract`.
- The last page in the trace is an article page on the news site, not the home page and not a section front page.
- The last agent line in the thread names a headline and one fact. Both appear on that article page, as the evidence `page.png` or the Computer picture shows.
- The report names which site was used.

Fail when any of these happen:

- The answer is from example.com, from memory, or from a section front page.
- The mission ends Blocked, or ends on a question that is not a bot check.
- The headline or the fact is not on the article page.

A bot check on both sites is Not checked, with the screenshot as the reason. It is never a pass.

## Gotchas

- News sites change by the minute. Judge the answer against the page the agent opened, not against a page opened later.
- Cookie and consent banners are expected. The agent dismisses them with `stagehand_act`. A banner alone is not a block.
- Planner and Browserbase latency can reach a minute. Use the full wait before judging.
