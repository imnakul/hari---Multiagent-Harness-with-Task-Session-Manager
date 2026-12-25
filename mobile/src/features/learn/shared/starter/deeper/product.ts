import type { LearnQuestion } from "../../types";
import { open } from "../build";

/** How and why things work, with the examples beside each answer. */
export const DEEPER_PRODUCT: LearnQuestion[] = [
  open("product", {
    id: "product-problem-statement",
    topic: "product",
    prompt: "“We need a chatbot.” How do you turn a sentence like that into a problem worth solving?",
    answer:
      "“We need a chatbot” is a solution. Go one step back: **who has trouble, doing what, how often, and what does it cost them?**\n\nWrite it as: “**[People]** can't **[do something]** because **[reason]**, so **[result]**.” The solution is not in the sentence.\n\nThen check it's real: when did it last happen, and what do they do today? With the problem on the table, several solutions become possible, and some are far cheaper than the first one.",
    checklist: ["Spots the solution in disguise", "Who, what, why, cost", "Solution left out", "Checks it really happens"],
    examples: [
      "**Rewritten:** “Shop owners answer ‘Where is my order?’ about 30 times a day, because customers can't see the status.” A tracking page may beat a chatbot.",
      "**Test:** if your sentence allows only one solution, it still has the solution inside.",
    ],
  }),
  open("product", {
    id: "product-riskiest-assumption",
    topic: "product",
    prompt: "Before building anything, how do you find out what could sink the idea?",
    answer:
      "Every idea rests on things you believe but haven't checked (assumptions). List them in four groups:\n\n- **Wanted:** do people care enough?\n- **Usable:** can they work it out?\n- **Possible:** can we build and run it?\n- **Worth it:** does it pay, is it legal?\n\nThen find the one that is **most uncertain and would hurt most if wrong**. Test that first, in the cheapest way. Teams often test what is easy, which is usually whether they can build it.",
    checklist: ["Lists assumptions", "Several kinds of risk", "Most uncertain and most harmful first", "Cheapest test"],
    examples: [
      "**Tutor marketplace:** the risk isn't the booking page. It's whether good tutors will come at all. Phone ten of them.",
      "**Cheap test:** offer the service by hand to five people this week, with no software.",
    ],
    source: { label: "SVPG: four big risks", url: "https://www.svpg.com/four-big-risks/" },
  }),
  open("product", {
    id: "product-leading-metric",
    topic: "product",
    prompt: "Your real goal is that customers renew after a year. How do you know this month if you're on the right track?",
    answer:
      "Renewal tells you what happened, too late to change it (lagging measure). You need something you can see **early** and that **tends to come before** renewal (leading measure).\n\nFind it by comparing: what did customers who renewed do in their first weeks that others didn't? Perhaps they invited a colleague, or used it every week.\n\nThen be careful: that is a **link, not a proof**. Push people towards it and check whether renewals rise too. If only the early number rises, you've found the wrong one.",
    checklist: [
      "Renewal arrives too late",
      "Finds an early sign",
      "By comparing groups",
      "Checks that it really leads to the goal",
    ],
    examples: [
      "**Gym:** renewal is late. Visits in the first month are early, and you can act on them.",
      "**Trap:** customers who upload a logo renew more. Forcing everyone to upload one won't make them stay.",
    ],
  }),
  open("product", {
    id: "product-first-value",
    topic: "product",
    prompt: "A new user signs up and never comes back. How do you find out what went wrong?",
    answer:
      "Follow the way to the **first moment the product is useful to them** (activation).\n\n1. Name that moment: first invoice sent, not “account created”.\n2. List every step before it, with how many people drop out at each.\n3. **Watch five new people** do it, silently. Numbers say where, watching says why.\n4. Remove steps, or move them to after the moment.\n5. Check who is signing up: perhaps the ad promised something else.\n\nReaching it on the first day matters most. Few come back to try again.",
    checklist: ["Names the useful moment", "Counts each step", "Watches real people", "Removes or delays steps"],
    examples: [
      "**Invoice app:** asks for logo, tax number and bank first. Let people make an invoice, then ask when they press Send.",
      "**Different cause:** they only wanted to look at the price. That's a website problem, not an onboarding one.",
    ],
  }),
  open("product", {
    id: "product-trial-or-free",
    topic: "product",
    prompt: "What is the difference between a free trial and a free plan, and how do you choose?",
    answer:
      "**Free trial:** everything, for a limited time. **Free plan** (freemium): a part, for as long as you like.\n\nA trial fits when the value shows quickly and a business pays. The end date makes people decide.\n\nA free plan fits when each free user costs little and **brings something**: other users, content, word of mouth. It needs many people, because only a small part ever pays.\n\nThe hard question for a free plan is where to draw the line: it must be useful enough to stay, and limited enough to grow out of.",
    checklist: ["Time limit or feature limit", "When each fits", "Free users cost money", "Where the line goes"],
    examples: [
      "**Trial:** accounting software. Two weeks with your real data shows it.",
      "**Free plan:** a design tool where each shared file brings in new people.",
    ],
  }),
  open("product", {
    id: "product-pricing-basis",
    topic: "product",
    prompt: "You have to put a price on your product. Where do you start?",
    answer:
      "Not with your costs, and not only with a competitor. Start with **what it's worth to the customer**: time saved, money earned, trouble avoided.\n\nThen choose **what you charge for** (value metric): people, orders, projects. It should grow when the customer gets more out of it. That choice often matters more than the number.\n\nCosts are the floor; value is the ceiling; alternatives tell you where in between.\n\nTalk about real money with real customers. “Would you pay?” means little; “Here's the invoice” tells you.",
    checklist: ["Starts from value", "Chooses what to charge for", "Costs as the floor", "Tests with real payment"],
    examples: [
      "**Per user** for a chat tool: value grows with each colleague. **Per user** for an invoice tool: they'd just share one login.",
      "**Worked out:** it saves a shop 10 hours a month. At ₹300 an hour that's ₹3,000, so ₹600 is an easy yes.",
    ],
  }),
  open("product", {
    id: "product-study-competitors",
    topic: "product",
    prompt: "How do you study competitors without ending up with a copy of them?",
    answer:
      "Look at them to understand **customers**, not to collect features.\n\n- **Use one for a real task,** from start to finish.\n- **Read the bad reviews.** They tell you what hurts and who is left out.\n- **Ask why people switched** to them or away.\n- **Include the non-obvious ones:** a spreadsheet, WhatsApp, paper, or doing nothing.\n\nThen decide: where must we be **as good**, where can we be **clearly better**, and what will we **leave out on purpose**? A table full of ticks hides exactly that.",
    checklist: [
      "Looks for customer needs",
      "Reviews and switching stories",
      "Includes spreadsheet and paper",
      "Decides where to differ",
    ],
    examples: [
      "**Two-star reviews** are the best ones: people who wanted it to work and can say why it didn't.",
      "**Your real rival** for a small shop is usually a notebook, and it's free, fast and never offline.",
    ],
  }),
  open("product", {
    id: "product-support-tickets",
    topic: "product",
    prompt: "You have 500 support messages. How do you turn them into product decisions?",
    answer:
      "1. **Read 50 yourself** before using any tool. You need the feeling and the words.\n2. **Group by the problem behind it,** not by the feature named.\n3. For each group: how many people, how badly are they stuck, who are they?\n4. **Find the cause.** Many “how do I…?” questions are a screen that isn't clear.\n5. Fix, then watch whether that group shrinks.\n\nRemember who is missing: people who left without writing. AI can sort the 500 for you; check a sample by hand.",
    checklist: [
      "Reads some personally",
      "Groups by root problem",
      "Counts and severity",
      "Checks that it dropped",
      "Silent users are missing",
    ],
    examples: [
      "**40 messages,** “Where is my invoice?” The answer isn't a help article but a link in the email.",
      "**Loud isn't many:** one customer wrote 12 of the 30 messages about exports.",
    ],
  }),
  open("product", {
    id: "product-now-next-later",
    topic: "product",
    prompt: "Why do many teams use “Now, Next, Later” instead of a plan with dates for the whole year?",
    answer:
      "Because the further away something is, the less you know. A date for November is a guess that people treat as a **promise**.\n\n- **Now:** being built, clear and detailed.\n- **Next:** problems we've chosen, solution open.\n- **Later:** direction only.\n\nIt keeps the talk on **problems and order**, not on dates. You can change your mind when you learn something.\n\nSome dates are real: a law, a fair, a contract. Put those in, with a clear label, and plan backwards from them.",
    checklist: [
      "Distant plans are guesses",
      "Detail falls with distance",
      "Problems and order, not dates",
      "Real deadlines still marked",
    ],
    examples: [
      "**For customers:** “We're working on exports now; reports come next” is true and useful, and nobody holds you to 14 June.",
      "**Bad sign:** 30 things in “Next”. That's a wish list, not a choice.",
    ],
  }),
  open("product", {
    id: "product-design-engineer-role",
    topic: "product",
    prompt: "What does a design engineer do that a designer and a frontend developer don't already do?",
    answer:
      "They own the **space between the picture and the working product**. Design decisions are made in the real thing, where speed, typing, motion and odd data show up.\n\nIn practice: prototypes in code, the components others use, the states nobody drew, the feel of an interaction, and removing the “hand-over” with its lost details.\n\nThey aren't replacements. Deep research, brand or complex systems still need people who do only that. Their strength is a **short loop**: see it, feel it, fix it, the same hour.",
    checklist: ["Owns the space between design and code", "Decides in the real thing", "Concrete tasks", "Honest about limits"],
    examples: [
      "**A dropdown:** a design shows it open. A design engineer decides how it opens, what the arrow keys do, and what happens with 300 entries.",
      "**Their output:** often a small demo link instead of a document.",
    ],
  }),
  open("product", {
    id: "product-product-engineer-role",
    topic: "product",
    prompt: "What makes someone a product engineer, rather than an engineer who works on a product?",
    answer:
      "They're responsible for the **result**, not just for the code.\n\n- They ask **why** before how, and suggest something smaller if it solves the same problem.\n- They **talk to users** and look at the numbers after release.\n- They decide small product questions themselves.\n- They choose the technology by how fast it lets the team learn.\n- They finish it: empty states, errors, wording.\n\nThe cost: less depth in some technical areas, so they need to know **when to bring in a specialist**.",
    checklist: ["Owns the outcome", "Asks why and cuts scope", "Talks to users and measures", "Knows when to call a specialist"],
    examples: [
      "**Ticket:** “Add 12 filters.” A product engineer asks which question people have, and ships two filters and a better default order.",
      "**After release:** they check in a week whether anyone uses it, without being asked.",
    ],
  }),
  open("product", {
    id: "product-dogfooding",
    topic: "product",
    prompt: "What do you learn by using your own product every day, and what will you never learn that way?",
    answer:
      "**You learn:** what's slow, what's annoying the tenth time, which words are odd, what breaks. You notice at once, and you care.\n\n**You don't learn:** what confuses a beginner, because you know where everything is. Nor what people in another job, on a cheap phone, or with a slow connection go through.\n\nSo do both: use it daily (dogfooding), and **regularly watch someone new**. Now and then, start again with an empty account; most teams haven't seen their own first screen for months.",
    checklist: ["Finds friction and bugs fast", "Blind to beginners", "Users differ from you", "Adds watching new people"],
    examples: [
      "**Fresh eyes:** once a month, sign up with a new account on a phone, using mobile data.",
      "**If you aren't the user:** do their job for a day. Pack orders with your own app.",
    ],
  }),
  open("product", {
    id: "product-analytics-plan",
    topic: "product",
    prompt: "You're about to ship a feature. How do you decide what to track?",
    answer:
      "Start from the **question, not the button**: “Can people finish an export, and do they come back to it?”\n\nThen track only what answers it: started, finished, failed (with the reason), used again.\n\n- **Name them the same way:** `export_started`, `export_finished`.\n- **Add useful details:** file type, number of rows.\n- **No private data:** no names, no message text.\n- **Test it before release.** Missing data can't be collected later.\n\nDecide now what number would make you change something. Otherwise you're just collecting.",
    checklist: [
      "Starts with a question",
      "Start, finish, fail, repeat",
      "Same naming and no private data",
      "Decides what would change",
    ],
    examples: [
      "**Too much:** 200 events, nobody knows what `btn_click_2` was.",
      "**Commonly forgotten:** the failure event. Then “20% didn't finish” has no explanation.",
    ],
  }),
  open("product", {
    id: "product-average-hides",
    topic: "product",
    prompt: "“The average order takes 2 minutes.” Why might that number mislead you?",
    answer:
      "An average mixes very different people into someone who doesn't exist. Perhaps most take 40 seconds and a few take 15 minutes. Those few are the problem, and the average hides them.\n\nLook at:\n\n- **The middle one** (median): the typical case.\n- **The slow end** (95th percentile): 1 in 20 has it this bad or worse.\n- **The spread,** drawn as a simple chart.\n- **Groups:** new or regular, phone or computer.\n\nTwo bumps in the chart nearly always mean two kinds of people.",
    checklist: ["Averages mix groups", "Median for the typical one", "Slow end shows the pain", "Splits into groups"],
    examples: [
      "**Five times:** 1, 1, 1, 1 and 21 minutes. The average is 5, which fits nobody. The median is 1.",
      "**Page speed:** “1.2 s on average” sounds good while people on old phones wait 9.",
    ],
  }),
  open("product", {
    id: "product-correlation",
    topic: "product",
    prompt: "People who use the mobile app spend more. Should you push everyone to install it?",
    answer:
      "Not on that alone. The two go together (correlation), but there are other explanations:\n\n- **The other way round:** people who already buy a lot install the app.\n- **Something behind both:** they live near a shop, or they're simply bigger fans.\n- **Chance.**\n\nTo find out, change it for **some people picked at random** and compare. If you can't, compare the same people before and after with a similar group that didn't install.\n\nThe number is still useful: it gives you a good question.",
    checklist: ["Together is not cause", "Reverse direction", "Hidden third reason", "Test with a random group"],
    examples: [
      "**Classic:** ice cream sales and drownings rise together. The summer causes both.",
      "**In a product:** people who contact support stay longer. Causing problems so that they write wouldn't help.",
    ],
  }),
  open("product", {
    id: "product-survivor-bias",
    topic: "product",
    prompt: "You ask your happiest long-time customers what to build next. What are you missing?",
    answer:
      "**Everyone who left** or never started. You only hear from people for whom it already works (survivorship bias). They'll ask for more of the same, and you never learn what turned the others away.\n\nBalance it: talk to people who cancelled in the last month, who signed up and stopped, and who looked and chose something else.\n\nYour regulars are right about some things, such as what makes them stay. Just don't ask them why others leave; they don't know either.",
    checklist: [
      "Only survivors are heard",
      "They want more of the same",
      "Talks to leavers and non-users",
      "What regulars are good for",
    ],
    examples: [
      "**Wartime planes:** those that returned had holes in the wings. The advice was to protect the places without holes, because planes hit there didn't return.",
      "**Your version:** “Nobody complains about the setup.” Those who failed at it aren't customers.",
    ],
  }),
  open("product", {
    id: "product-retention-curve",
    topic: "product",
    prompt: "You draw how many new users are still active after 1, 2, 3 … 12 weeks. What do you look for in that line?",
    answer:
      "Whether it **goes flat** (retention curve). It always falls at first. The question is where it stops.\n\n- **Flat at some level:** a group has found lasting use. Learn who they are and find more of them.\n- **Falling to zero:** nobody stays. More advertising only fills a leaking bucket.\n- **Steep in week one:** a problem at the start.\n- **Newer groups are higher:** the product is improving.\n\nChoose the right rhythm: a tax app looks terrible by week and fine by year.",
    checklist: ["Does it flatten?", "To zero means no lasting use", "Compares groups over time", "Rhythm fits the product"],
    examples: [
      "**100 sign-ups:** 40 after week 1, 25 after week 4, still 24 in week 12. Those 24 are your product's real audience.",
      "**Wrong conclusion:** “We grow 10% a month!” New people can hide that everyone leaves.",
    ],
  }),
  open("product", {
    id: "product-segments",
    topic: "product",
    prompt: "Your numbers are the same as last month. Why might something important still have changed?",
    answer:
      "Because the total can stay the same while the parts move in **opposite directions**. New customers doing better may hide that old ones are leaving.\n\nSplit it (segmentation) by what could make a difference: new or existing, phone or computer, small or large customers, where they came from.\n\nDo it to answer a question, not at random. Split into enough groups and one will always look unusual **by pure chance**. If a surprising one shows up, check it with fresh data.",
    checklist: ["Total hides opposite moves", "Splits by meaningful groups", "Starts with a question", "Small groups mislead"],
    examples: [
      "**Sign-ups: 1,000 and 1,000.** Phone went from 400 to 250, computer from 600 to 750. The new phone form is broken.",
      "**Too small:** “Conversion doubled in Goa!” From one person to two.",
    ],
  }),
  open("product", {
    id: "product-too-many-emails",
    topic: "product",
    prompt: "Your app sends reminders, and each one brings people back. Why not send more?",
    answer:
      "Because you see the gain today and not the cost later. Each message uses up a bit of goodwill. Then people mute you, and **you lose the one message that mattered**.\n\nAsk of each: would they thank me for this now?\n\n- **They must act or are waiting for it:** send at once.\n- **Good to know:** collect into one summary.\n- **Good for us only:** don't send.\n\nMeasure muting and unsubscribing beside the clicks. Give choices by topic, not one switch for everything.",
    checklist: ["Cost comes later", "Useful to them right now?", "Bundles the rest", "Watches opt-outs", "Choice by topic"],
    examples: [
      "**Good:** “Your parcel arrives in 20 minutes.” **Bad:** “We miss you!”",
      "**Bundle:** 14 likes are one message, not 14.",
    ],
  }),
  open("product", {
    id: "product-small-beta",
    topic: "product",
    prompt: "How do you run a small test release (beta) that teaches you something?",
    answer:
      "- **Decide the question:** “Can shops move their product list without help?”\n- **Few people, chosen well:** 5 to 20 who have the problem now, not just fans.\n- **Make talking easy:** one group chat, quick replies.\n- **Watch what they do,** not only what they report. Silence often means they've stopped.\n- **Say what's unfinished,** and protect their data.\n- **Set an end:** a date, and what must be true to release it to all.\n\nA beta without a question is just a late release with bugs.",
    checklist: ["One question", "The right few people", "Watches behaviour", "End date and pass mark"],
    examples: [
      "**Pass mark:** “8 of 10 shops import their list alone and still use it after two weeks.”",
      "**Learned from silence:** three never logged in again. Phone them; that's where the lesson is.",
    ],
  }),
  open("product", {
    id: "product-kill-project",
    topic: "product",
    prompt: "You've worked on something for three months and it isn't working. How do you decide whether to stop?",
    answer:
      "Ignore the three months; they're gone either way (sunk cost). Ask: **knowing what we know now, would we start it today?**\n\n- What did we expect to see by now, and what do we see?\n- Is there one specific thing left to try, or only “more time”?\n- What else could this time do (opportunity cost)?\n\nIt's much easier if you **wrote the stop rule at the start**. When you stop: say what you learned, take care of the users, and keep the parts that are useful. Stopping well is a skill, not a failure.",
    checklist: ["Past effort doesn't count", "Would we start today?", "What else could we do", "Stop rule set beforehand"],
    examples: [
      "**Rule on day one:** “If fewer than 10 of 50 use it weekly by 1 June, we stop.”",
      "**Sentence to notice:** “We've already put so much into it.” That's the feeling, not a reason.",
    ],
  }),
  open("product", {
    id: "product-reversible-decisions",
    topic: "product",
    prompt: "Some decisions take your team weeks, others five minutes. How do you know how much time one deserves?",
    answer:
      "Ask: **how hard is it to go back?**\n\n- **Easy to undo** (a two-way door): button text, order of a list, a trial of a tool. Decide quickly, with about enough information, and watch.\n- **Hard to undo** (a one-way door): the data model, prices, a public API, deleting data. Slow down, write it out, ask others.\n\nMany slow teams treat everything as a one-way door. You can also **turn one into the other**: release it to 5%, keep the old way for a while, or sign for a month rather than a year.",
    checklist: ["How easy is it to undo", "Quick for reversible", "Careful for irreversible", "Makes decisions more reversible"],
    examples: [
      "**Quick:** try two empty-state texts. **Slow:** should one customer be able to belong to two shops?",
      "**Turned around:** hide the old report instead of deleting it. Nobody asks for two months, then remove it.",
    ],
    source: { label: "Amazon shareholder letter, 2015", url: "https://www.sec.gov/Archives/edgar/data/1018724/000119312516530910/d168744dex991.htm" },
  }),
  open("product", {
    id: "product-vertical-slice",
    topic: "product",
    prompt: "A feature needs a database, a server and screens. Why build a thin piece of all three first, rather than one after another?",
    answer:
      "Because nothing is usable until the last layer is there, and **the surprises come at the joints**. If you build all the tables first, you find out in week four that the screen needs something else.\n\nA thin piece through everything (vertical slice) works after a few days: one kind of order, one screen, no extras. You can use it, show it, and change direction cheaply.\n\nThen widen it slice by slice. Each one is something a person can do, not a layer.",
    checklist: ["Usable early", "Problems are at the joints", "One narrow case end to end", "Slices are things people can do"],
    examples: [
      "**First slice of “invoices”:** one product, one customer, saved, shown. No discounts, no PDF.",
      "**Not a slice:** “Set up the database for invoices.” Nobody can do anything with it.",
    ],
  }),
  open("product", {
    id: "product-bug-priority",
    topic: "product",
    prompt: "Ten bugs are open. How do you decide which to fix first?",
    answer:
      "Two separate questions:\n\n- **How bad is it when it happens?** (severity) Lost money or data, blocked, annoying, ugly.\n- **How many people meet it, how often?** (reach)\n\nThen: is there a way around it, and is it getting worse?\n\nFirst: **lost data, money, security**, even if rare. Then things that block many. Small, frequent annoyances come next; they add up. Rare and ugly can wait, or be closed openly.\n\nA quick fix may jump the queue. A list of 300 “one day” bugs helps nobody.",
    checklist: [
      "Severity apart from reach",
      "Data, money and security first",
      "Is there a way around",
      "Honest about what won't be fixed",
    ],
    examples: [
      "**Rare but first:** 1 in 1,000 payments is taken twice.",
      "**Frequent but small:** the search box loses its text on every Back. Ten seconds, 50 times a day, for everybody.",
    ],
  }),
  open("product", {
    id: "product-spike",
    topic: "product",
    prompt: "Nobody knows if an idea is technically possible. How do you find out without starting a big project?",
    answer:
      "Set aside a **short, fixed time** to answer **one question** (a spike). A day, not “until it works”.\n\n- Write the question: “Can we read a photo of a handwritten bill well enough?”\n- Say what “well enough” is, with real samples.\n- Build only what answers it. No tidy code, no screens.\n- At the end: yes, no, or a sharper question, in half a page.\n- **Throw the code away.** The answer was the product.\n\nThe danger is when a spike that works quietly becomes the real thing.",
    checklist: ["Time limit", "One question", "Pass mark with real samples", "Code is thrown away"],
    examples: [
      "**One day, 30 real bills:** 24 read correctly. Enough, if a person checks the amounts.",
      "**Not a spike:** “Look into AI a bit.” There's no question, so there's no end.",
    ],
  }),
  open("product", {
    id: "product-cancel-reasons",
    topic: "product",
    prompt: "You ask people why they cancel, and most tick “Too expensive”. What do you do with that?",
    answer:
      "Don't lower the price yet. “Too expensive” is the easy answer; often it means **“not worth it to me”**.\n\nLook at what they did: did they ever reach the useful part? When did they stop? Compare them with those who stayed.\n\nThen talk to a few and ask for the story, not the reason: “When did you first think about stopping? What happened that day?”\n\nThe causes sit earlier: a failed import, a colleague who left, a season that ended. Each needs a different answer, and only one of those is the price.",
    checklist: ["Price is the easy answer", "Looks at behaviour", "Asks for the story", "Finds causes before the cancel"],
    examples: [
      "**Really the price:** they used it daily and moved to something cheaper that does the same.",
      "**Not the price:** last login 70 days ago. They'd have left at half price as well.",
    ],
  }),
  open("product", {
    id: "product-accessibility-case",
    topic: "product",
    prompt: "A manager says accessibility is for a tiny group and can wait. What is the full picture?",
    answer:
      "About **1 in 6 people** in the world live with a significant disability (WHO). Add those with a broken arm, bright sun on the screen, a noisy train, or ageing eyes.\n\n- **It helps everyone:** captions, clear contrast, larger targets, working with only a keyboard.\n- **It can be the law:** in the EU, many digital services must meet accessibility rules since June 2025.\n- **It's far cheaper early.** Later it means rebuilding components.\n\nBegin with the main path: keyboard, contrast, labels, errors. That is mostly careful basic work, not a big project.",
    checklist: ["The group is large", "Situations count too", "Law or contracts", "Cheaper early", "Where to start"],
    examples: [
      "**Kerb cuts** were made for wheelchairs. Prams, suitcases and bicycles use them every day.",
      "**First hour:** go through your sign-up with only a keyboard, then with the screen reader on your phone.",
    ],
    source: { label: "WHO: disability", url: "https://www.who.int/news-room/fact-sheets/detail/disability-and-health" },
  }),
  open("product", {
    id: "product-failed-payment",
    topic: "product",
    prompt: "A customer's yearly payment fails because their card expired. What should happen?",
    answer:
      "They didn't decide to leave, so don't treat them like it. Quite a lot of lost customers go this way (involuntary churn).\n\n- **Warn before** the card expires.\n- **Try again** on other days; many failures pass.\n- **Say clearly** what happened and give one link to fix it, without a login if that's safe.\n- **Keep it working** for some days (grace period), with a visible note.\n- Then limit it, but **keep their data**.\n\nTone: helpful, never threatening.",
    checklist: ["They didn't choose to leave", "Warns early and retries", "Easy to fix", "Grace period", "Data stays safe"],
    examples: [
      "**Message:** “Your card ending 4242 has expired. Update it by 12 May and nothing changes.”",
      "**Wrong:** locking a shop's invoices at midnight on a Sunday.",
    ],
  }),
  open("product", {
    id: "product-import-data",
    topic: "product",
    prompt: "New customers have years of data in spreadsheets. Why does importing it deserve real design work?",
    answer:
      "Because it's the **first big thing they do**, and until it works they can't use the rest. Many give up right there.\n\n- **Accept their file as it is.** Don't make them reshape it.\n- **Match columns with a guess,** and let them correct it.\n- **Show a preview** and the problems, row by row, before anything is saved.\n- **Bring in the good rows,** and give back the bad ones as a file to fix.\n- **Allow undoing** the entire import.\n\nDates, phone numbers and duplicates cause most of the trouble. Doing it for them by hand is fine at first, and you learn a lot.",
    checklist: ["Blocks everything else", "Takes their file as it is", "Preview with errors", "Partial import and undo"],
    examples: [
      "**Bad:** “Error in row 214.” Fix, upload, “Error in row 215.”",
      "**Good:** “1,180 of 1,200 rows are ready. 20 have no phone number. Import and fix later?”",
    ],
  }),
  open("product", {
    id: "product-network-effect",
    topic: "product",
    prompt: "Why are some products worth more as more people use them, and why are they so hard to start?",
    answer:
      "Because users are **part of the product** (network effect). A phone network with one phone is useless; each new one helps all the others.\n\nThat makes the start hard: nobody comes because nobody's there. Ways out:\n\n- **Start tiny and complete:** one school, one street, one trade.\n- **Useful alone:** it helps a single person even without others.\n- **Bring one side yourself:** find the first 20 sellers by hand.\n\nNot every growing product has one. A calculator with a million users is no better for you.",
    checklist: [
      "Users make the value",
      "Hard to start empty",
      "Start small, useful alone, or fill one side",
      "Growth alone isn't it",
    ],
    examples: [
      "**Useful alone first:** a tool to keep your recipes. Sharing comes later.",
      "**Two sides:** drivers come for riders, riders for drivers. So they open city by city.",
    ],
  }),
  open("product", {
    id: "product-unit-economics",
    topic: "product",
    prompt: "Your app is growing fast but losing money on every customer. When is that fine, and when is it a trap?",
    answer:
      "Look at **one customer** (unit economics): what they bring in over their time with you, minus what it costs to serve them, compared with what it cost to win them.\n\n**Fine:** each one pays back in a reasonable time and the loss comes from growing.\n\n**Trap:** each one costs more to serve than they pay. Then growing makes it worse, and “we'll make it up in volume” isn't true.\n\nWatch the second kind in AI features, where every use costs money, and heavy users cost the most.",
    checklist: ["Looks at one customer", "Pays back over time: fine", "Costs more to serve: trap", "AI use costs each time"],
    examples: [
      "**Fine:** ₹2,000 to win, ₹500 a month after costs, stays two years.",
      "**Trap:** ₹299 a month unlimited, and an average user causes ₹350 in AI costs.",
    ],
  }),
  open("product", {
    id: "product-pre-mortem",
    topic: "product",
    prompt: "The team is excited about a launch. How do you get people to mention what worries them?",
    answer:
      "Ask them to imagine it's six months later and **it has failed badly**. Everyone writes down, alone, for five minutes, why (pre-mortem).\n\nIt works because “What could go wrong?” sounds like doubting the team. “It failed; why?” makes finding reasons the job.\n\nThen group them, choose the few that are **likely and serious**, and decide for each: prevent it, watch for it, or accept it. Someone's name next to each.\n\nDo it when you can still change something, not on the evening before.",
    checklist: ["Imagines it has failed", "Written alone first", "Picks the likely and serious", "Owner and action"],
    examples: [
      "**Typically surfaces:** “Nobody has told support.” Everyone knew, and nobody had said it.",
      "**Watching:** “If imports fail for more than 5% in week one, we stop inviting people.”",
    ],
    source: { label: "HBR: performing a project premortem", url: "https://hbr.org/2007/09/performing-a-project-premortem" },
  }),
  open("product", {
    id: "product-fake-door",
    topic: "product",
    prompt: "How can you test whether people want something before you build it, and how do you do that fairly?",
    answer:
      "**Show the entrance and count who comes in** (fake door): a button or a page for it. Whoever presses it reads: “We're working on this. Shall we tell you when it's ready?”\n\nPressing is only curiosity. Stronger signs: leaving an email, answering a question, paying a deposit.\n\nDo it fairly: say immediately that it isn't there, never take money for nothing, run it briefly, and don't put it where people urgently need help.\n\nCompare it with a button for something you know works.",
    checklist: [
      "Shows it before it exists",
      "Clicks are weak, commitment is strong",
      "Tells people honestly",
      "Short, with a comparison",
    ],
    examples: [
      "**By hand instead:** offer “Weekly report” to ten customers and write it yourself every Monday (concierge test).",
      "**Unfair:** pressing “Export” just before a tax deadline and reading “Coming soon!”.",
    ],
  }),
  open("product", {
    id: "product-simple-loop",
    topic: "product",
    prompt: "A feature is released. What do you do in the weeks after?",
    answer:
      "Releasing is halfway. Then the learning starts:\n\n- **Day 1:** does it work? Errors, speed, messages to support.\n- **Week 1:** do people find it and finish? Watch a few of them.\n- **Week 4:** do they come back, and did the thing we wanted to change, change?\n- **Decide:** improve, leave, or remove. All three are fine; forgetting it isn't.\n\nPut the date for week 4 in the calendar **before** release. Otherwise the next project eats it, and you never learn whether you were right.",
    checklist: [
      "Works, then found, then used again",
      "Checks the original goal",
      "Decides what happens",
      "Date fixed beforehand",
    ],
    examples: [
      "**Week 4 note:** “Expected 30% to use reminders. It's 11%. Those who do get paid 6 days sooner. So: make it easier to find.”",
      "**Without it:** a menu full of things that nobody has checked since the launch.",
    ],
  }),
  open("product", {
    id: "product-talk-to-non-technical",
    topic: "product",
    prompt: "How do you explain a technical problem to someone who isn't technical, without talking down to them?",
    answer:
      "Begin with **what it means for them**, not how it works: “New orders may appear up to five minutes late.”\n\nThen: what we're doing, what they need to decide, and by when. Details only if they ask.\n\n- **One comparison at most,** and say where it stops being true.\n- **Name the term once,** in brackets, so they can use it with others.\n- **Don't say “just” or “simply”.**\n- Ask “What would help you decide?” rather than “Do you understand?”\n\nThey know their field as well as you know yours. They're missing a word, not intelligence.",
    checklist: ["Effect first", "What to decide", "One comparison", "No “simply”"],
    examples: [
      "**Before:** “The cache isn't invalidated.” **After:** “People see the old price for up to 10 minutes. We can fix it today, and orders are charged correctly.”",
      "**In a decision:** “A is ready on Friday but slower. B takes two weeks and lasts.”",
    ],
  }),
  open("product", {
    id: "product-decision-log",
    topic: "product",
    prompt: "Three months later nobody remembers why something was built that way. How do you prevent that cheaply?",
    answer:
      "Write down each important decision in **four or five lines, when you take it**:\n\n- What we decided, and the date.\n- What the situation was.\n- What else we looked at, and why not.\n- What we give up, and **what would make us change our mind**.\n\nKeep it next to the work, where people will find it. The last line is worth the most: it says when the decision has expired.\n\nOnly for choices that are hard to reverse or that people will ask about. Logging everything ends in logging nothing.",
    checklist: ["Short, at the moment", "Reason and alternatives", "When to rethink", "Only the important ones"],
    examples: [
      "**Entry:** “12 May: no app of our own; the website is enough. Rethink if more than half of orders come from phones and ask for notifications.”",
      "**It pays off:** a new colleague asks “Why not X?” and gets a link, not a meeting.",
    ],
  }),
  open("product", {
    id: "product-requirements-gaps",
    topic: "product",
    prompt: "You get a one-line request: “Customers should be able to cancel an order.” What is missing?",
    answer:
      "The normal case is clear. The work is in the rest:\n\n- **Who?** The customer, the staff, both?\n- **Until when?** Packed? Shipped?\n- **What about the money?** Refund, fee, coupons used?\n- **What else happens?** Stock comes back, courier, emails, reports.\n- **Part of it?** One of three items.\n- **Can it be undone?**\n- **What do people see** at each point?\n\nAsk the ones that change the build. For the rest, **suggest an answer** and let them correct you. That's quicker than 20 questions.",
    checklist: ["Who and until when", "Money", "Side effects", "Partial or undo", "Proposes answers"],
    examples: [
      "**Proposed:** “Until it's packed: free, automatic. After that: they ask, and you decide. OK?”",
      "**Drawing the states** (new, paid, packed, shipped) shows the missing cases in five minutes.",
    ],
  }),
  open("product", {
    id: "product-speed-as-feature",
    topic: "product",
    prompt: "The product works but feels slow. How do you make speed something the team protects?",
    answer:
      "Give it a number, like any other promise (performance budget): “The order list shows in under 1 second on a mid-range phone.”\n\n- **Measure with real users,** not on your fast laptop.\n- **Look at the slow end,** not the average.\n- **Check it automatically** with every change, so it can't creep up.\n- **When something goes over,** cut something, or decide openly to accept it.\n\nSpeed is lost in small steps: one library, one tracker, one large image. No single one looks guilty.",
    checklist: ["A concrete limit", "Real devices and the slow end", "Checked automatically", "Lost in small steps"],
    examples: [
      "**Budget:** “No more than 200 KB of JavaScript on the first page.” A new chat widget now has to earn its place.",
      "**Tangible:** record a video on a ₹10,000 phone and play it in the meeting.",
    ],
    source: { label: "web.dev: performance budgets", url: "https://web.dev/articles/performance-budgets-101" },
  }),
  open("product", {
    id: "product-service-down",
    topic: "architecture",
    prompt: "Your app depends on a payment or message service. What should happen when that service is down?",
    answer:
      "Assume that it will happen, and decide beforehand:\n\n- **What still works?** Browsing and saving shouldn't fall with it (graceful degradation).\n- **What waits?** Messages can go out later, from a queue.\n- **What do people see?** “Card payments aren't working right now. Pay by transfer, or we'll keep your order.”\n- **Don't hang:** give up after a few seconds.\n- **Don't do it twice** when it's back, above all with payments.\n\nIs a second provider worth it? Only if an hour without it costs more than looking after two.",
    checklist: [
      "The rest keeps working",
      "Queue what can wait",
      "Clear message and way around",
      "No double action",
      "Cost of a second provider",
    ],
    examples: [
      "**Good:** the order is saved with “Payment pending”, and a link comes when it works again.",
      "**Bad:** the analytics service is down, so the page never loads.",
    ],
  }),
  open("product", {
    id: "product-audit-trail",
    topic: "backend",
    prompt: "A customer asks, “Who changed this price, and when?” What should you have built?",
    answer:
      "A record of changes that **can only be added to** (audit log): who, what, when, from what value to what value, and how (a person, an import, the API).\n\n- Start with what hurts: prices, payments, permissions, deletions.\n- **Show it in the product,** beside the thing, in plain sentences.\n- Don't write passwords or needless private data into it.\n- Decide how long you keep it.\n\nYou can't add it afterwards for the past. If it's a business tool, begin early with a few important things.",
    checklist: ["Who, what, when, old and new", "Can't be edited", "Shown in plain words", "Important things first"],
    examples: [
      "**In the product:** “Asha changed the price from ₹450 to ₹540 · 3 May, 16:20.”",
      "**Also useful:** undo becomes possible, and support can answer in one minute.",
    ],
  }),
  open("product", {
    id: "product-ai-when-not",
    topic: "ai",
    prompt: "When is AI the wrong tool for a feature?",
    answer:
      "- **The answer must be exactly right every time,** and nobody checks it: tax, stock, permissions.\n- **A simple rule does it.** “Overdue after 15 days” needs a comparison, not a model.\n- **You can't tell good from bad.** Then you'll never know if it works.\n- **Speed or cost don't fit:** on every keystroke, or for free users in large numbers.\n- **The data may not leave.**\n\nGood fits: messy text in, many acceptable answers, a person looks at it, and a mistake is cheap.\n\nOften the best is a mix: AI reads the messy part, **normal code calculates and decides.**",
    checklist: [
      "Exactness without checks",
      "A rule is enough",
      "Quality can't be measured",
      "Cost, speed or privacy",
      "Mix of both",
    ],
    examples: [
      "**Mix:** AI reads the amounts from a photo of a bill. Code adds them up. A person confirms.",
      "**Wrong:** asking a model whether a customer may see a page.",
    ],
  }),
  open("product", {
    id: "product-ai-measure-quality",
    topic: "ai",
    prompt: "You changed the instructions of your AI feature and it “seems better”. How do you know?",
    answer:
      "Trying three examples isn't enough; you remember the good ones. Build a small **set of tests** (evals):\n\n1. Collect 30–50 **real** inputs, with odd and difficult ones.\n2. Write down for each what a good answer must have.\n3. Run old and new on **all** of them.\n4. Compare: how many pass, and **which ones got worse**.\n5. Add every mistake from real use to the set.\n\nCheck what code can check (format, numbers) with code. For the rest, a person, or a second model whose judgement you've compared with a person's.",
    checklist: [
      "More than a few tries",
      "Real, difficult inputs",
      "Compares old and new on all",
      "Looks for what got worse",
      "Set grows from mistakes",
    ],
    examples: [
      "**Typical surprise:** new version 41 of 50, old one 38. But two refunds that used to be right are now wrong.",
      "**Start today:** ten examples in a table are far better than none.",
    ],
    source: { label: "Claude docs: develop tests", url: "https://platform.claude.com/docs/en/test-and-evaluate/develop-tests" },
  }),
  open("product", {
    id: "product-ai-demo-to-product",
    topic: "ai",
    prompt: "An AI demo works beautifully. What separates it from something you can sell?",
    answer:
      "A demo has to work **once**, with an input you chose. A product meets everyone's.\n\nWhat's missing is usually:\n\n- **Real inputs:** long, empty, in another language, hostile.\n- **A measured error rate** and what happens when it's wrong.\n- **Cost and waiting time** with many users.\n- **Limits:** what it may see and do.\n- **A way back** when the model changes or is down.\n- **Knowing** in real use whether people accept the results.\n\nCount on the last part taking longer than the first. The demo proves it's possible, not that it's dependable.",
    checklist: [
      "Chosen input or everyone's",
      "Error rate and handling",
      "Cost and speed at scale",
      "Safety limits",
      "Monitoring in use",
    ],
    examples: [
      "**Demo:** one clean invoice. **Reality:** a crumpled photo with a thumb over the total.",
      "**Good way in:** give it to your own support team first. They know what's wrong when they see it.",
    ],
  }),
  open("product", {
    id: "product-ai-data-privacy",
    topic: "ai",
    prompt: "You want to send customers' messages to an AI service. What do you have to clear up first?",
    answer:
      "- **May we?** What did customers agree to, and what do contracts and the law say?\n- **Does it need everything?** Take out names, numbers and addresses when the task works without them.\n- **What does the provider do with it?** Is it stored, for how long, used for training, in which country? Read the business terms; they differ from the free version.\n- **Who sees the result,** and could one customer's data end up with another?\n- **Do we tell people,** and can they say no?\n\nWrite the answers down. Larger customers will ask you exactly these.",
    checklist: ["Permission", "Sends only what's needed", "Provider's storage and training", "Tells customers"],
    examples: [
      "**Less is enough:** to sort messages by topic, “[NAME] asks about order [NUMBER]” works just as well.",
      "**Easily missed:** your own logs now also contain the messages.",
    ],
  }),
  open("product", {
    id: "product-building-with-ai",
    topic: "ai",
    prompt: "You build with AI tools that write most of the code. What stays your job?",
    answer:
      "- **Deciding what to build,** and what not.\n- **Saying what “right” is:** states, limits, examples, what mustn't change.\n- **Judging:** does it work, does it feel right, is it safe? That needs understanding, not just reading.\n- **Checking the risky parts yourself:** payments, permissions, deleting, private data.\n- **Keeping it simple.** AI adds readily and removes rarely.\n- **Taking responsibility.** “The AI wrote it” is no answer to a customer.\n\nYou can go faster only as far as you can check. Small steps with tests are what make the speed real.",
    checklist: ["Chooses and defines", "Judges the result", "Checks risky parts", "Keeps it simple", "Stays responsible"],
    examples: [
      "**Good instruction:** goal, limits, an example, and how to check it's done.",
      "**Good habit:** ask it to explain the change in five sentences. If the explanation is odd, the code usually is too.",
    ],
  }),
];
