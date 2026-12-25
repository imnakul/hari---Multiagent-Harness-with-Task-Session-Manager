import type { LearnQuestion } from "../types";
import { open } from "./build";

export const PRODUCT_QUESTIONS: LearnQuestion[] = [
  open("product", {
    id: "product-request-export",
    topic: "product",
    prompt: "A client says “Add an Excel export.” What do you do before building it?",
    answer:
      "Ask **why** first: “What do you do with the file once you have it?”\n\nThe export is a solution. The need could be a weekly report for a manager, moving data to another tool, or not trusting the screen. Each has a better answer: a scheduled email, an integration, or a fixed table.\n\nThen pick the smallest thing that meets the need. Sometimes it is the export.\n\n**How you'd know:** the weekly job goes from ___ minutes to ___.",
    checklist: ["Asks what they do with it", "Separates the need from the request", "Offers another solution", "Says how success is measured"],
    source: { label: "GOV.UK: user needs", url: "https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs" },
  }),
  open("product", {
    id: "product-define-success",
    topic: "product",
    prompt: "You are about to build a feature. How do you decide what success looks like?",
    answer:
      "Finish this sentence before building: “This is for ___, who can't ___. It worked if ___ goes from ___ to ___.”\n\nPick one number tied to the person's job, write down **today's value** (baseline) and a **target** with a date. Add one number that must *not* get worse (guardrail), such as errors or support messages.\n\nExample: “Shops with no website can take bookings. It worked if bookings by phone go from 90% to 50% in two months, and wrong bookings don't rise.”",
    checklist: ["One number tied to the user's job", "Baseline and target", "A time limit", "A guardrail"],
  }),
  open("product", {
    id: "product-low-usage",
    topic: "product",
    prompt: "Only 4% of people use a feature you shipped. What do you do?",
    answer:
      "First ask **4% of whom?** If only managers need it, count managers.\n\nThen find where people stop (funnel):\n\n1. **Don't know it exists** → where it lives.\n2. **Open it and leave** → the first step is unclear or slow.\n3. **Use it once** → it doesn't do the job well enough.\n4. **Don't have the problem** → remove it.\n\nTalk to five people who used it and five who didn't. Then fix, move or remove it. Removing is a real answer: every feature costs upkeep.",
    checklist: ["Checks the denominator", "Looks at the funnel", "Talks to users and non-users", "Is willing to remove it"],
  }),
  open("product", {
    id: "product-prioritise",
    topic: "product",
    prompt: "You have ten requests and time for two. How do you choose?",
    answer:
      "Tie them to one goal for this period and drop what doesn't serve it. Compare the rest on **Reach** (how many people), **Impact** (how much it helps each), **Confidence** (how sure you are) and **Effort** (how long). Score = reach × impact × confidence ÷ effort (RICE).\n\nThe score starts the discussion; it doesn't end it. Something that blocks paying users or loses data goes first.\n\nThen say no clearly: “Not now, because ___. We'd look again if ___.”",
    checklist: ["One goal first", "Names a method such as RICE", "Weighs effort against value", "Handles urgent exceptions", "Says no with a reason"],
    source: { label: "Intercom: RICE", url: "https://www.intercom.com/blog/rice-simple-prioritization-for-product-managers" },
  }),
  open("product", {
    id: "product-notebook",
    topic: "product",
    prompt: "You built an app to replace a teacher's notebook. How would you know they stopped using the notebook?",
    answer:
      "App use alone can't tell you: people may use both.\n\n- **Look for completeness:** does every class have a record in the app? Gaps mean the notebook is still in use.\n- **Look at when:** entries during class mean it replaced the notebook; a batch at night means they are copying from it.\n- **Ask to see it:** “Show me what you did this morning.” Watching beats asking for an opinion.\n\n**Target:** 9 of 10 classes recorded within 10 minutes of ending, for three weeks.",
    checklist: ["Sees that usage isn't replacement", "A signal in the data", "Watches or talks to the person", "A target"],
  }),
  open("product", {
    id: "product-mvp",
    topic: "product",
    prompt: "How do you decide what goes in the first version?",
    answer:
      "List what must be true for this to work and find the **riskiest guess**. The first version (MVP) is the smallest thing that tests it with real people.\n\nKeep one complete path from start to finish, done well, for one kind of user. Cut extra roles, settings and rare cases. Never cut data safety or a way to recover from errors.\n\nDo things by hand behind the scenes where you can: sending reports yourself for ten users teaches you what to build.",
    checklist: ["Riskiest assumption first", "One full path for one user type", "What is cut", "What must not be cut"],
  }),
  open("product", {
    id: "product-interview-users",
    topic: "product",
    prompt: "Rewrite this user question so it teaches you something: “Would you use a reminders feature?”",
    answer:
      "“Tell me about the last time you forgot a follow-up. What happened?”\n\nPeople say yes to be kind, and are poor at predicting what they will do. Ask about the **past**, something **specific**, and what it **cost** them.\n\nThen listen for what they do today (their workaround). If they haven't tried to solve it, it may not hurt enough.\n\nThe original question is a **leading question**: it suggests the answer.",
    checklist: ["Asks about a real past event", "Avoids leading", "Looks for the current workaround", "Explains why predictions are weak"],
    source: { label: "NN/g: leading questions", url: "https://www.nngroup.com/articles/leading-questions/" },
  }),
  open("product", {
    id: "product-five-users",
    topic: "product",
    prompt: "“We only tested with five people, so it means nothing.” How do you answer?",
    answer:
      "It depends on the question.\n\n- **What is broken?** Five people is good: about 85% of usability problems showed up with five in Nielsen's model. Fix them and test again.\n- **How many people?** Five can't tell you. Use analytics, a survey or an A/B test.\n\nSo: watch a few people to learn **why** (qualitative), count many to learn **how much** (quantitative).",
    checklist: ["Five finds most usability problems", "The 85% figure", "Can't measure rates", "Qualitative against quantitative"],
    source: { label: "NN/g: testing with 5 users", url: "https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/" },
  }),
  open("product", {
    id: "product-ab-test",
    topic: "product",
    prompt: "When is an A/B test the wrong tool?",
    answer:
      "- **Too few people.** With 200 visits a week you'd wait months for a clear result.\n- **It is clearly broken.** Fix it.\n- **You don't know why.** A test says which won, not the reason. Talk to people first.\n- **It is a big change of direction.** Many differences at once teach you little.\n- **It could harm people** or break trust.\n\nWith little traffic: watch five people, ship to a few first (gradual rollout), and compare before and after, knowing that is weaker proof.",
    checklist: ["Needs enough traffic", "Shows what, not why", "Obvious fixes don't need one", "Gives an alternative"],
    source: { label: "NN/g: A/B testing", url: "https://www.nngroup.com/articles/ab-testing/" },
  }),
  open("product", {
    id: "product-say-no",
    topic: "product",
    prompt: "Your most important client wants something that helps only them. How do you handle it?",
    answer:
      "Find the need under it, then choose openly:\n\n1. **Others have it too** → build the general version.\n2. **Only they do, but it's cheap to set up** → a setting or an integration, not a special copy.\n3. **Only they do, and it's costly** → say no, or price it as separate work with its upkeep.\n\nSay the cost out loud: “Building this moves ___ by three weeks.” The risk of always saying yes is a product that fits one client.",
    checklist: ["Finds the underlying need", "Checks whether others share it", "Names the trade-off or delay", "Counts upkeep"],
  }),
  open("product", {
    id: "product-ship-late",
    topic: "product",
    prompt: "The deadline is Friday and the work needs two more weeks. What do you say, and when?",
    answer:
      "Say it **as soon as you know**, with choices, not an apology:\n\n- **Less scope on Friday:** the main path without ___.\n- **Full scope, two weeks later.**\n- **Friday for a few people**, everyone after.\n\nGive your pick and why. Don't offer “same scope, same date, skip testing”: it moves the delay to your users.\n\nAfterwards, look at what you missed when estimating.",
    checklist: ["Early", "Options with a recommendation", "Cuts scope, not quality", "Learns from it"],
  }),
  open("product", {
    id: "product-build-or-buy",
    topic: "product",
    prompt: "Should you build it yourself or use an existing service? Take payments, chat or search as the example.",
    answer:
      "Build what makes your product **different**. Buy what everyone needs and few notice.\n\nCompare: total cost over two years including upkeep, how fast you need it, what happens if they raise prices or close (**vendor lock-in**), where the data lives, and how well it must fit.\n\nPayments: buy, because the security and rules are heavy. Your core workflow: build. Lower the risk by keeping the service behind one small part of your code, so you can swap it.",
    checklist: ["Core against commodity", "Counts upkeep, not only building", "Vendor lock-in", "A way to switch later"],
  }),
  open("product", {
    id: "product-ai-feature",
    topic: "ai",
    prompt: "AI marks students' answers. How do you make it trustworthy enough to use?",
    answer:
      "- **Start as a suggestion.** The teacher confirms the mark (human in the loop).\n- **Show why:** the lines of the answer behind each mark.\n- **Say when it's unsure**, and send those to a person.\n- **Test it before launch:** compare with real teachers' marks on a fixed set (evals). Decide what counts as good enough first.\n- **Make it easy to correct**, keep the corrections, and let a student ask for a second look.\n\n**Measure:** how often the teacher changes the mark, and by how much.",
    checklist: ["A person decides", "Shows the reason", "Handles uncertainty", "Tests against real marks", "Measures corrections"],
    source: {
      label: "Claude docs: success criteria and evals",
      url: "https://platform.claude.com/docs/en/test-and-evaluate/develop-tests",
    },
  }),
  open("product", {
    id: "product-jobs",
    topic: "product",
    prompt: "Describe a tool you use every day by the job it does, not its features.",
    answer:
      "Shape: “When ___, I want to ___, so I can ___.”\n\nExample: “When I leave a meeting, I want the decisions written down, so nobody asks me again next week.” Not: “It has notes, tags and search.”\n\nThis is **Jobs to be Done**: people *hire* a product for progress in a situation. It also shows the real competition. For meeting notes, that is a message to yourself.",
    checklist: ["Situation, motivation, outcome", "No feature list", "Names Jobs to be Done", "Sees the real alternative"],
    source: { label: "HBR: Jobs to be Done", url: "https://hbr.org/2016/09/know-your-customers-jobs-to-be-done" },
  }),
  open("product", {
    id: "product-outcome-output",
    topic: "product",
    prompt: "“We shipped 12 features this quarter.” What is missing from that sentence?",
    answer:
      "What changed for anyone. Twelve features is **output**; what people can now do is the **outcome**.\n\nBetter: “New shops now take their first order in 2 days, down from 9. Three of the features did that.”\n\nTo work this way, start with the outcome, list the problems in its way, then the solutions for each. That is an **opportunity solution tree**.",
    checklist: ["Output against outcome", "Rewrites it with a changed number", "Starts planning from the outcome"],
    source: { label: "Product Talk: opportunity solution trees", url: "https://www.producttalk.org/opportunity-solution-trees/" },
  }),
  open("product", {
    id: "product-metric-gaming",
    topic: "product",
    prompt: "Your goal is “more time in the app”. What could go wrong?",
    answer:
      "Time goes up when the app is slow or confusing, so you could win the number and hurt people. When a measure becomes the target, people chase the measure (Goodhart's Law).\n\nChoose a number that rises only when the person succeeds: orders completed, or time *saved*. Pair it with a guardrail: mistakes, support messages, people leaving.\n\nFor a work tool, **less** time for the same result is often the win.",
    checklist: ["Time can mean confusion", "Names Goodhart's Law or gaming", "Offers a better metric", "Adds a guardrail"],
  }),
  open("product", {
    id: "product-tell-a-project",
    topic: "product",
    prompt: "Tell the story of one project you led, in under two minutes.",
    answer:
      "Use **Situation, Task, Action, Result** (STAR), with most of the time on the last two:\n\n1. **Situation:** who had the problem and what it cost, in one line.\n2. **Task:** what you were responsible for.\n3. **Action:** two decisions *you* made, and the trade-off in one of them.\n4. **Result:** a number, or what you saw change. Then one thing you'd do differently.\n\nSay “I” for your work and “we” for the team's.",
    checklist: ["The person and problem first", "Your own decisions", "A trade-off", "A result, honest about what wasn't measured", "What you learned"],
  }),
  open("product", {
    id: "product-launch",
    topic: "product",
    prompt: "How do you release something risky without breaking it for everyone?",
    answer:
      "Release in steps:\n\n1. Behind a **switch** (feature flag), so turning it off needs no new release.\n2. Your team first, then a few real users, then 5%, 25%, everyone (**gradual rollout**, or canary release).\n3. Decide the **stop rule** beforehand: “If errors pass 1%, we turn it off.”\n4. Make sure going back is safe for data created in the meantime (rollback).",
    checklist: ["Feature flag", "Gradual rollout", "A stop rule decided first", "Rollback, including data"],
    source: { label: "Martin Fowler: canary release", url: "https://martinfowler.com/bliki/CanaryRelease.html" },
  }),
  open("product", {
    id: "product-metric-dropped",
    topic: "product",
    prompt: "Sign-ups fell 20% this week. What do you do first?",
    answer:
      "**Check it's real before explaining it.**\n\n1. **Is the counting right?** A broken tracking script looks just like a real drop.\n2. **Is it normal?** Compare with the same week before, holidays and last month's ups and downs.\n3. **Where is it?** Split by phone or computer, country, source, new or returning. One group falling points to the cause.\n4. **Which step?** Fewer visitors, or the same visitors finishing less?\n5. **What changed?** Releases, prices, ads, an outage, a competitor.\n\nThen fix the cause or test your best guess. Tell the team early what you know and what you don't.",
    checklist: ["Checks the tracking", "Compares with normal", "Splits into groups", "Finds the step", "Lists what changed"],
  }),
  open("product", {
    id: "product-say-vs-do",
    topic: "product",
    prompt: "In interviews, 9 of 10 shop owners say they'd pay for your idea. Do you build it?",
    answer:
      "Not on that alone. People are kind, and bad at predicting what they'll do.\n\nAsk for something that **costs them** a little:\n\n- **Past:** “When did this last happen? What did you do? What did it cost you?”\n- **Time:** will they give you an hour and their real data?\n- **Money:** a deposit, a paid trial, a signed order.\n\nThen do it by hand for two or three of them before building it.\n\n**Fact to use:** a basic rule of usability is to watch what people do, and not to believe what they predict they'll do.",
    checklist: ["Saying isn't doing", "Asks about the past", "Asks for commitment", "A small test before building"],
    source: {
      label: "NN/g: don't listen to users",
      url: "https://www.nngroup.com/articles/first-rule-of-usability-dont-listen-to-users/",
    },
  }),
  open("product", {
    id: "product-dark-pattern",
    topic: "product",
    prompt: "You're asked to hide the Cancel button so fewer people leave. How do you answer?",
    answer:
      "Say no to the trick, yes to the goal.\n\n**Why not:** it doesn't keep customers, it traps them. You get chargebacks, angry reviews, support work and possibly legal trouble. The number looks better for a month.\n\n**What to do instead:**\n\n- Make cancelling easy and ask **one question: why?**\n- Offer something that fits the answer: pause, a smaller plan, help with setup.\n- Look at people who stopped using it *before* they cancelled. That is where leaving is decided.\n\n**Term:** a deceptive pattern, also called a dark pattern.",
    checklist: ["Refuses, with a business reason", "Understands the goal", "Offers better ways", "Names the pattern"],
    source: { label: "NN/g: deceptive patterns", url: "https://www.nngroup.com/articles/deceptive-patterns/" },
  }),
  open("product", {
    id: "product-nps",
    topic: "product",
    prompt: "Your manager wants to track “How likely are you to recommend us?” as the main number. What do you think?",
    answer:
      "Useful as one signal, weak as the main one.\n\n**How it works:** people answer 0–10. Take the share who say 9–10 and subtract the share who say 0–6 (Net Promoter Score).\n\n**Its limits:** it says how people feel, not why. It swings a lot with few answers. Only some people reply. A team can't look at it on Monday and know what to change.\n\n**Better:** put something people *do* first, such as shops that sent an invoice this week. Keep the score beside it, and always ask “What's the main reason?”",
    checklist: ["Explains the score", "Feeling, not cause", "Small samples swing", "Pairs it with behaviour", "Asks why"],
    source: { label: "NN/g: Net Promoter Score", url: "https://www.nngroup.com/articles/nps-ux/" },
  }),
  open("product", {
    id: "product-remove-feature",
    topic: "product",
    prompt: "You want to remove a feature that 3% of customers use. How do you decide, and how do you do it?",
    answer:
      "**Decide:** which 3%? If they are your biggest customers, stop. Compare what it costs (bugs, support, slowing other work) with what those people would lose, and find out what job they use it for.\n\n**Do it kindly:**\n\n1. Hide it from new customers.\n2. Tell the people who use it, with a date and the reason.\n3. Give them another way, and let them **take their data out**.\n4. Turn it off behind a switch first. Delete the code after a quiet month.\n\nWatch support messages and whether those customers stay.",
    checklist: ["Asks who the 3% are", "Cost against loss", "Notice and another way", "Data can be taken out", "Off before deleted"],
  }),
  open("product", {
    id: "product-estimate",
    topic: "product",
    prompt: "“How long will it take?” You aren't sure. What do you say?",
    answer:
      "Give a **range**, what it depends on, and when you'll know more.\n\n“Three to six days. Three if their payment service works as written; six if it doesn't. I'll test that first and tell you tomorrow.”\n\n- Break it into pieces of a day or less. What you can't break down is what you don't understand yet.\n- Do the **most uncertain part first**.\n- Include tests, review, release and fixing what comes back.\n- When it changes, say so the same day, with choices: later, or smaller.\n\nIf they need a fixed date, fix the date and let the size move.",
    checklist: ["A range, not one number", "Says what it depends on", "Riskiest part first", "Updates early with choices", "Date or size, not both"],
  }),
  open("product", {
    id: "product-opposite-requests",
    topic: "product",
    prompt: "The shop owner wants more detail on every order. Their staff want fewer fields. What do you do?",
    answer:
      "Both are right about their own job, so find the job behind each.\n\nThe owner wants to **answer questions later** (“who sold this, and why the discount?”). Staff want to **finish while a customer waits**.\n\nOptions:\n\n- **Record it without asking:** time, person and location can be saved automatically.\n- **Ask only when it matters:** a reason only when the discount is over 10%.\n- **Different screens for different people:** a quick one to enter, a full one to review.\n\nTry it with both, and measure seconds per order and how many orders have the detail the owner needs.",
    checklist: ["The need behind each request", "Collects data without typing", "Asks only when needed", "Measures both sides", "Doesn't just pick the boss"],
  }),
  open("product", {
    id: "product-switching-tools",
    topic: "product",
    prompt: "Your app is better than the spreadsheet a business uses, but they won't switch. Why, and what helps?",
    answer:
      "You are competing with a **habit**, not a spreadsheet. The gain has to beat the effort and the fear of losing something.\n\nLikely reasons: their history is in the sheet, everyone knows it, it bends to any odd case, and they don't trust you yet.\n\nWhat helps:\n\n- **Import their sheet** and show their own data on day one.\n- **Start with one painful job**, not everything.\n- **Let them export** at any time. It is easier to come in when you can leave.\n- Run both for a week with one person, then agree on the day the sheet stops.",
    checklist: ["Habit and fear, not features", "Brings their data in", "Starts with one job", "Export builds trust", "A clear end to the old way"],
  }),
  open("product", {
    id: "product-write-spec",
    topic: "product",
    prompt: "You have half a page to describe a feature so that someone else can build it well. What goes in?",
    answer:
      "1. **Problem:** who, what they can't do, and how you know.\n2. **Result:** what will be true when it works, with a number.\n3. **Main path:** three to six steps, or a rough sketch.\n4. **Rules and odd cases:** empty, error, no permission, two people at once.\n5. **Not included**, so it doesn't grow.\n6. **Open questions**, each with a name.\n\nWrite how to check it: “Given an order with no phone number, when I press Send, it asks for one.” (acceptance criteria)\n\nLeave the *how* to the person building, unless there is a real limit.",
    checklist: ["Problem before solution", "How success is measured", "Odd cases", "What is not included", "Checks anyone can run"],
  }),
  open("product", {
    id: "product-just-in-case",
    topic: "product",
    prompt: "A teammate wants to support ten currencies “because we'll need it later”. Today you sell in one. What do you decide?",
    answer:
      "Build for one. You pay for the extra now, carry it in every change, and may guess wrong about what is needed (YAGNI, “you aren't gonna need it”).\n\nBut spend a few minutes on **what would be hard to undo**:\n\n- **Cheap now, painful later:** store the currency beside each amount. Do it.\n- **Easy to add later:** exchange rates, a currency picker. Wait.\n\nThen agree what would change your mind: “When the first customer outside India signs.”",
    checklist: ["Doesn't build it on a guess", "Names the cost of extra", "Keeps the door open cheaply", "A trigger to look again"],
    source: { label: "Martin Fowler: Yagni", url: "https://martinfowler.com/bliki/Yagni.html" },
  }),
  open("product", {
    id: "product-outage",
    topic: "product",
    prompt: "A release broke payments for 40 minutes. What do you do during it, and after?",
    answer:
      "**During:**\n\n1. **Stop the harm first:** go back to the last good version. Find the cause later.\n2. **One person leads**, one person tells customers what is broken and when they'll hear more.\n3. Check it works by making a real payment.\n\n**After:**\n\n- Find who was affected and put it right before they ask.\n- Write down what happened, why, and what changes, **without blaming a person** (blameless postmortem). Ask why the system let it through.\n- One or two real fixes, such as an automatic payment test before every release, each with an owner and a date.",
    checklist: ["Goes back before investigating", "Tells customers", "Repairs affected orders", "No blame", "A fix with an owner"],
    source: { label: "Google SRE: postmortem culture", url: "https://sre.google/sre-book/postmortem-culture/" },
  }),
  open("product", {
    id: "product-privacy",
    topic: "product",
    prompt: "The sign-up form asks for date of birth, gender and address “for marketing later”. What do you suggest?",
    answer:
      "Ask only for what you need **today**, and say why.\n\n- Every extra field loses some sign-ups.\n- Data you don't have can't leak. Data you keep must be protected, corrected and deleted on request.\n- “Later” data is mostly old by the time you use it.\n\nAsk each thing at the moment it helps the person: the address when something is delivered, the birthday if they want a birthday offer.\n\n**Fact to use:** European law (GDPR, Article 5) says personal data must be limited to what is necessary for its purpose. The term is **data minimisation**.",
    checklist: ["Only what's needed now", "Costs sign-ups", "Risk of keeping it", "Asks at the right moment", "Names data minimisation"],
    source: { label: "GDPR: Article 5", url: "https://gdpr-info.eu/art-5-gdpr/" },
  }),
  open("product", {
    id: "product-risky-rollout",
    topic: "architecture",
    prompt: "You are changing how invoices are calculated for 500 shops. How do you release it safely?",
    answer:
      "Never to all 500 at once.\n\n1. **Compare quietly:** run old and new side by side, show the old one, and study every difference (shadow run).\n2. **Start small:** your own test shop, then 5 friendly shops, then 10%, then everyone (gradual rollout).\n3. **A switch to go back** in a minute, without a new release (feature flag).\n4. **Decide the stop rule before you start:** “Any wrong total, we stop.”\n5. Tell shops what changes, and when.\n\nOld invoices must stay exactly as they were.",
    checklist: ["Compares old and new", "Grows in steps", "A quick way back", "A stop rule set first", "Old records don't change"],
  }),
  open("product", {
    id: "product-rewrite",
    topic: "architecture",
    prompt: "The code is messy and the team wants to rebuild everything from scratch. What do you say?",
    answer:
      "Usually no. A rebuild gives customers nothing new for months, while the old one still needs fixes, and the mess holds years of odd cases that nobody wrote down.\n\nAsk **what hurts exactly**: slow to change, breaks often, can't hire for it? Then replace the worst part first, behind the same screens, while the rest keeps working (the strangler approach).\n\n**A rebuild can be right** when the base is no longer supported, the product is small, or it needs to do something it was never made for.\n\nMeasure it: days from idea to release, or bugs per month in that part.",
    checklist: ["Cost of months without value", "Hidden odd cases", "Asks what hurts", "Piece by piece", "When a rebuild is right"],
  }),
  open("product", {
    id: "product-roles",
    topic: "backend",
    prompt: "A shop says: “Staff shouldn't see our profit.” How do you handle who can see what?",
    answer:
      "Ask first: **who exactly, see what, and what would go wrong if they did?**\n\n- Start with two or three roles, such as Owner, Manager, Staff. Fifty separate tick boxes are hard to understand and easy to get wrong.\n- **Check it on the server.** Hiding a number on the screen isn't enough if the app still receives it.\n- Think of the side doors: exports, emails, reports, search, notifications.\n- New roles start with less, and get more when needed (least privilege).\n- Let the owner **see the app as Staff** to check it.",
    checklist: ["Asks what the worry is", "A few roles", "Checked on the server", "Exports and emails too", "Least access by default"],
  }),
  open("product", {
    id: "product-bug-or-feature",
    topic: "product",
    prompt: "You have one day: fix a bug that annoys 30% of users, or finish a feature a big customer asked for. How do you choose?",
    answer:
      "Compare the harm, not the labels.\n\n- **Bug:** how bad and how often? Losing data or money goes first, always. A crooked icon doesn't. Can people work around it?\n- **Feature:** what happens if it is a day late? A signed promise is different from a wish.\n\nIf the bug stops people doing their main job, fix it. 30% every day is a lot of lost trust, and it is probably costing you support time.\n\nThen tell the customer today: “Thursday instead of Wednesday, because we're fixing ___.” People forgive a day; they don't forgive silence.",
    checklist: ["How bad and how often", "Data and money first", "Real cost of being late", "Makes a choice", "Tells the other side"],
  }),
  open("product", {
    id: "product-ai-mistake",
    topic: "ai",
    prompt: "Your support chatbot promises a customer a refund that your rules don't allow. Who is responsible, and what do you change?",
    answer:
      "**You are.** To a customer, the bot is your company speaking. Honour it or make it right, then fix the cause.\n\nChange:\n\n- The bot may **explain** the rules, with a link. It may not **decide** on money; that goes to fixed code or a person.\n- It answers only from your real policy text, and says “I'll get a person” when the answer isn't there.\n- Keep every chat, read a sample every week, and add this case to your tests.\n\n**Fact to use:** in 2024 a Canadian tribunal made Air Canada pay a passenger about 812 Canadian dollars after its chatbot described the refund rule wrongly.",
    checklist: ["The company is responsible", "Makes it right for the customer", "Bot can't decide on money", "Hands over when unsure", "Adds it to tests"],
    source: {
      label: "BBC: Air Canada chatbot",
      url: "https://www.bbc.com/travel/article/20240222-air-canada-chatbot-misinformation-what-travellers-should-know",
    },
  }),
  open("product", {
    id: "product-ai-cost",
    topic: "ai",
    prompt: "Your AI feature is popular, and it now costs more than customers pay. What do you do?",
    answer:
      "Find **cost per useful result** first, such as per invoice read, and who causes most of it. A few heavy users often make up most of the bill.\n\nThen, from least to most painful for customers:\n\n1. **Send less:** only the pages needed, shorter answers.\n2. **Don't ask twice:** save results that repeat (caching).\n3. **Use a smaller model** for easy cases and a big one for hard cases. Check quality with tests before you switch.\n4. **Do it later in bulk** when nobody is waiting.\n5. **Limits or a price** that matches use.\n\nIf it still costs more than it is worth, it is the wrong feature.",
    checklist: ["Cost per useful result", "Finds the heavy use", "Sends less or reuses", "Smaller model, with tests", "Limits or price"],
  }),
];
