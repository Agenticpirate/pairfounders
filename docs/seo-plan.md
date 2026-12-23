# PairFounders: SEO, AEO and GEO plan

Audited 19 Dec 2026, from the code in `public/` and live search results.

## Where the site stands

**Done well already**
- **robots.txt** welcomes Google, Bing and the AI crawlers (GPTBot, ClaudeBot, PerplexityBot and others), and keeps `/chat` and `/api` out of search.
- **llms.txt and llms-full.txt** give AI assistants a clean summary to quote.
- **Structured data** on the homepage covers Organization, WebSite, WebApplication (free offer) and a FAQPage with 6 questions.
- **Basics:** canonical tags, a sitemap and a clean robots meta tag are all in place.

**What's missing (biggest first)**
1. **Only 3 pages can rank:** home, guidelines and privacy. One homepage can't rank for "feedback on my SaaS", "find a co-founder", "pitch deck feedback" and "fundraising" at once, because each is a different search intent.
2. **The homepage title has no search terms:** "PairFounders: Meet founders. Not strangers." Nobody searches for that phrase.
3. **Keywords are thin on the homepage** (about 1,000 words): "co-founder" appears 6 times, "pitch deck" 2, "fundraising" 2, and "cofounder", "investor", "validate", "accountability" and "founder community" not at once.
4. **Two h1 headings:** the hidden app views (Past chats, setup, search) sit in the same HTML as the homepage, so Google sees a second h1 ("Past chats") and setup-form h2s.
5. **Weak entity signals** for Google and AI answers: there's no About page, and the Organization schema's `sameAs` only lists X. AI engines cite brands they can tie to a person and to other profiles (LinkedIn, GitHub, Product Hunt).
6. **Few or no mentions elsewhere.** The search results for these topics are dominated by directories and "best X" lists, such as SourceForge's co-founder matching category, GrowthMentor's "startup idea feedback sites" and Product Hunt. PairFounders doesn't appear on any of them yet. AI answers draw heavily from exactly those lists.

Not checked: page speed (Core Web Vitals), backlink counts and Search Console data. Check Search Console for real impressions before and after these changes.

## What ranks today (and what that means)

- **"get feedback on my SaaS from founders":** Indie Hackers threads, Product Hunt discussions, Reddit, listicles (GrowthMentor, Microlaunch), and FeedbackSwap. → Rank with a page that answers the question and lists the options honestly, and get added to those listicles.
- **"find a co-founder online":** YC Co-Founder Matching, CoFoundersLab, and directories (SourceForge, Slashdot, Founders Network). → YC dominates the short term. The realistic win is "YC co-founder matching alternatives" and "how to find a technical co-founder" long tails.
- **"free pitch deck feedback":** one-off offers on Product Hunt, AI deck scorers and Upwork gigs. → A clear "get pitch deck feedback from another founder, free" page has little real competition.
- **"talk to other founders anonymously":** Founder Anonymous (Discord), ketl, Skool groups. → This is PairFounders' strongest, least crowded angle.

## Keyword map: one page per intent

| Page (new unless noted) | Main keywords | Long tails to cover |
|---|---|---|
| `/` (home, retitled) | founder chat, talk to other founders, startup founder community | anonymous founder chat, chat with startup founders online free, Omegle/chatroulette for founders |
| `/feedback` | SaaS feedback, product feedback from founders | where to get honest feedback on my SaaS, roast my landing page, validate my startup idea, startup idea feedback |
| `/find-a-cofounder` | find a co-founder, co-founder matching | how to find a technical co-founder, find a cofounder online free, YC co-founder matching alternatives |
| `/pitch-deck-feedback` | pitch deck feedback, pitch deck review | free pitch deck review, pitch deck checklist, what investors look for in a pitch deck |
| `/fundraising` | talk to founders about fundraising | pre-seed vs bootstrapping, how to raise a pre-seed round, first investor conversations |
| `/about` | PairFounders, who built it | (entity and trust page for Google and AI answers) |

Each new page uses the same pattern:
- **Answer first:** open with a 40–60 word direct answer to the main question. AI answers and featured snippets lift this.
- **Then explain:** say how PairFounders helps with that one goal, and pre-select the goal when the page's button starts the chat (for example, `/feedback` starts a chat with "Get product feedback" already chosen).
- **Question headings:** use H2s phrased as the actual searches ("How do I get honest feedback on my SaaS?"), each with a short answer, and add FAQPage schema.
- **Honest comparison:** include a short table of other options (Indie Hackers, Reddit, YC Co-Founder Matching and so on) and where PairFounders fits. AI engines like to cite balanced lists.
- **Internal links:** link from the homepage "Goals" section to each page, and between related pages.

## Blog: yes, but small and tied to the pages

A blog helps here because the searches above are answered by guides and lists, and the homepage can't be both. Keep it to posts that each point to one intent page:

1. Where to get honest feedback on your SaaS (12 places, compared) → `/feedback`
2. How to find a technical co-founder (and test the fit before committing) → `/find-a-cofounder`
3. YC Co-Founder Matching alternatives, compared → `/find-a-cofounder`
4. Pitch deck checklist: what to fix before investors see it → `/pitch-deck-feedback`
5. Pre-seed vs bootstrapping: questions to ask founders who did each → `/fundraising`
6. How to validate a startup idea in a week, by talking to people → `/feedback`
7. Founder loneliness is real: where to find people who get it → `/`
8. Cold DMs vs communities vs 1:1 chats: what works for founder networking → `/`

Write them from real experience and real conversations, with no invented stats, quotes or testimonials. Two a month is enough to start.

**Without a blog:** the five intent pages plus `/about` still cover most of the long tail. Start there either way, since those pages also convert better than blog posts.

## Off-site (often the biggest lever for a new domain)

- **Directories:** list PairFounders on SourceForge and Slashdot (co-founder matching, startup community), AlternativeTo (as an alternative to YC Co-Founder Matching and CoFoundersLab), BetaList, Microlaunch and Product Hunt (a proper launch, with the launch videos).
- **Listicles:** ask the authors of "startup idea feedback sites" and "best co-founder matching platforms" lists to add PairFounders.
- **Communities:** Indie Hackers, r/SaaS, r/startups and r/SideProject. Post genuinely helpful threads and mention the product only where the rules allow it.
- **Entity:** add the LinkedIn, GitHub and Product Hunt profiles to the Organization schema's `sameAs`.

## Quick technical fixes

- **Homepage title:** "Anonymous 1:1 Chat with Startup Founders, Free · PairFounders" (about 60 characters).
- **Meta description:** keep it, and add "co-founder" and "pitch deck".
- **One h1:** demote the hidden app-view headings (Past chats and the setup steps) so the page has a single h1.
- **Sitemap:** add each new page, and stop listing `llms.txt` (it's linked from the page head already).
- **OG image:** deliberately removed. That's fine for rankings. It only affects how links look on social.

---

# Full audit, round 2 (19 Dec 2026)

Done since round 1 (local, not deployed): five topic pages, `/founder-dating`, `/about`, new homepage title and description, a single h1, footer and sitemap links, and FAQ and breadcrumb schema on every new page. In this round I also added the new pages to the Worker's `run_worker_first` list in `wrangler.jsonc`, so AI-crawler visits to them are reported and their CSS/JS is cached per deploy. I also shortened two titles that were over 60 characters.

## Critical: search engines don't know the site exists yet

- **Nothing is indexed.** A web search for `site:pairfounders.com` returns no pages. A search for "pairfounders" returns only unrelated companies named Pair, Pairs and Pairwise (Pairwise is an AI co-founder matcher, so the names will get confused).
- **The Product Hunt launch doesn't show up in search either.** Check that the 14 Dec launch went live, and link to it.
- **No verification tags were found for Google Search Console or Bing Webmaster Tools.** They may be verified by DNS instead, so check.

**Do this first:**
1. **Deploy the new pages.**
2. **Google Search Console:** verify the domain, submit `https://pairfounders.com/sitemap.xml`, and use URL Inspection → Request indexing on the homepage and each of the six new pages.
3. **Bing Webmaster Tools:** verify (you can import from Google) and submit the sitemap. Bing's index feeds ChatGPT search, Copilot and DuckDuckGo, so for GEO it matters as much as Google.
4. **IndexNow:** Bing, Yandex and others re-crawl within minutes. It takes a key file in `public/` and one request to `api.indexnow.org` per deploy. That's small, and I can add it.

## High: entity and off-site signals (what AI engines lean on most)

- **sameAs links:** the Organization schema links only to X. Add GitHub (`github.com/Agenticpirate/pairfounders`), the Product Hunt page, a LinkedIn company page and a Crunchbase profile once they exist. A consistent name and description everywhere helps search engines and AI engines tell PairFounders apart from "Pair" and "Pairwise".
- **Who's behind it:** the About page says "an independent founder". A named founder, with a photo, an X profile and a line on why you built it, is a strong E-E-A-T and AI-trust signal. Add a `founder` Person to the schema if you're comfortable with that.
- **Directories and listicles:** list on SourceForge and Slashdot (co-founder matching), AlternativeTo, BetaList, Microlaunch, Peerlist, Indie Hackers' products page, and SaaSHub. Then ask the authors of "best co-founder matching platforms" and "startup feedback sites" lists to include PairFounders.
- **Direct competitors to compare against:** RandomFounder and Founder Friends (random founder video chat), ketl (anonymous founder app), Founder Anonymous (Discord), and, for dating, BiggDate, LovenWork and MatchMe AI. Each of these is a "<name> alternative" search you can own with an honest comparison page.
- **Reddit and YouTube:** AI answers cite both heavily. Post the three launch videos on YouTube with keyword-rich titles and descriptions (for example "Anonymous chat for startup founders – PairFounders"), and take part in r/SaaS, r/startups and r/Entrepreneur threads, mentioning the product only where it's allowed.

## Medium: content that earns citations

- **Original data:** you have real anonymous counts (conversations, messages, countries, and which goals people pick). A monthly "What founders talked about this month" post built from those real numbers, with no message content, is the kind of unique source AI engines cite and journalists link to.
- **Guides:** the eight posts from round 1, plus "<competitor> alternatives" pages. Two a month.
- **Freshness:** Perplexity in particular favours recently updated pages. Update the visible "Last updated" date and `dateModified` when a page actually changes.

## Low: technical polish

- **Redirect type:** `/guidelines/` and `/guidelines.html` redirect with a temporary 307 instead of a permanent 301. The canonical tags already cover this, so it's low priority.
- **Social image:** there's no `og:image` (removed on purpose). It doesn't affect rankings, only how shared links look.
- **Speed:** PageSpeed Insights hit its daily limit, so it isn't measured yet. Run it in Search Console or at pagespeed.web.dev after deploy. From here the homepage answered in about 0.5 s and is 10.8 KB compressed, which is good.
- **Homepage heading:** the h1, "Meet founders. Not strangers.", has no keywords. That's acceptable because the title and the opening paragraph carry them.

## What I can't verify from here

Search Console impressions and indexing status, backlinks, Core Web Vitals field data, and whether ChatGPT or Perplexity mention PairFounders today.

## Round 3 (19 Dec 2026)

- **Checked the round 1–2 work locally:** all topic pages, `/about` and `/founder-dating` load with one h1 and their own title. Topic-page buttons start a chat with the goal picked. The consent banner shows, and Reject keeps analytics off. Unit and end-to-end tests pass.
- **sameAs:** added the Product Hunt page (the launch went live on 14 Dec) and the GitHub repo to the Organization schema.
- **IndexNow:** key file in `public/`, and `scripts/indexnow.mjs` runs after `npm run deploy` to submit every sitemap URL.
- **Still to do by hand:** verify Google Search Console and Bing Webmaster Tools, submit the sitemap, and request indexing.

## Round 4 (23 Dec 2026)

Audited against the claude-seo and SuperSEO toolkits.

- **Authorship:** guides now have a visible byline and date, and Article schema names a Person (@Agenticpirate) as author. The Organization names the same person as founder.
- **Structured data:** every page with schema now defines the organisation, site and maker it refers to. Before, subpages pointed at ids that only existed on the home page.
- **Sources:** guides cite Carta (equity splits), YC's Startup School FAQ (trial projects) and Founder Reports (loneliness and burnout). Each figure was read on the source's own page.
- **New guide:** `/guides/yc-cofounder-matching-alternatives`. Re-check its competitor facts every few months.
- **Technical:** `/guides/` and `/guides/index.html` redirect permanently to `/guides`.
- **FAQ schema:** kept because it is accurate, but Google stopped showing FAQ rich results in May 2026, so do not expect them.
- **Still to do by hand:** a search for "PairFounders" still did not surface the site. Search Console, Bing Webmaster Tools and directory listings remain the biggest levers.

## Round 5 (23 Dec 2026): Jacky Chou playbook

Source: `YStartUps/.claude/skills/jacky-chou-seo-playbook/SKILL.md`. Its numbers are the author's claims, not verified.

- **Applied:** titles cut towards 40-55 characters, vague headings turned into questions, HTML tables on every topic page and guide, and at least 3 links in body copy to every topic page and guide (`/guides` had none).
- **Left out on purpose:** simulated clicks and BrowserBlast, bought links and PBNs, Reddit upvote seeding, and "research" that hides who owns it. They break Google's or Reddit's rules.
- **Owner decision:** the home page H1 is a slogan with no search phrase. The playbook wants the main keyword there.
- **Owner tasks:** Search Console and Bing, business profiles and directories (months 1-2), a YouTube video per main topic, and being included in other sites' "best co-founder matching" lists.
- **Pace:** about one edited guide a week for a new site.

## Round 6 (23 Dec 2026): "SEO MAXXING" checklist

Source: https://x.com/borjafat/status/2115050945746739607. The author sells Distribb, a link-exchange tool the post promotes.

- **Demand:** Google autocomplete has many "co-founder equity split calculator" searches, and none for "random chat for founders".
- **Built:** `/cofounder-equity-calculator`, tested in `test/equity.test.js`. Linked from every footer, the find-a-cofounder and fundraising pages, and two guides.
- **Left out:** link exchanges (Google counts excessive swaps as link spam) and mass-produced pages.
- **Next pages with search demand:** "questions to ask a potential co-founder", "co-founder agreement template", "co-founder vesting".
- **Needs owner data or accounts:** Search Console queries, YouTube demos, G2 and Capterra, journalist requests, original statistics once there are enough chats.

## Round 7 (23 Dec 2026): 2027 roadmap

Source: https://x.com/BowTiedBills/status/2134420347458097197, a plan for local businesses. Only the general parts apply.

- **Applied:** `/guides/questions-to-ask-a-cofounder` (a checklist, something useful before the chat), plus longer questions answered on the equity calculator and find-a-cofounder pages.
- **Does not apply:** Google Business Profile, map grid, Yelp, review routing, local sponsorships. PairFounders has no premises.
- **Left out:** a page per city (near-identical pages count as doorway pages) and bought links.

| When | Do |
|---|---|
| Week of 28 Dec | Record the baseline: Search Console, visits, chats, AI answers |
| January | One new page a week: co-founder agreement checklist, then co-founder vesting |
| February | Outreach to list authors and journalists; one YouTube demo |
| March | Rework pages with impressions but few clicks, then compare with the baseline |

## Round 8 (23 Dec 2026): backlinks

Source: https://x.com/borjafat/status/2129584284885303637. It says to use the tactics that fit, not all fourteen.

- **Recovered:** the old share images (`/og.jpg`, `/og.png`, `/share-v2.jpg`) returned 404; they now redirect to the current banner.
- **Prepared:** broken-link and outdated-guide outreach, kept outside the public repo.
- **Left out:** link exchanges and paid placements.
- **Later:** a statistics page, once there are enough chats to publish original numbers.
