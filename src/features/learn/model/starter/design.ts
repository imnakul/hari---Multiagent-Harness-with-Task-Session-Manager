import type { LearnQuestion } from "../types";
import { open } from "./build";

export const WEEKLY_EXERCISE_ID = "design-weekly-screen-review";

export const DESIGN_QUESTIONS: LearnQuestion[] = [
  open("design", {
    id: WEEKLY_EXERCISE_ID,
    topic: "design",
    prompt:
      "Weekly exercise: open one screen you built. What is it for, what is the weakest part, and what one change would help most?",
    answer:
      "Work in this order:\n\n1. **Job:** “This is for ___, who can't ___.”\n2. **First look:** what do your eyes land on first? It should be the thing the person came for (visual hierarchy).\n3. **Weakest part:** name one problem and who it hurts.\n4. **One change:** the smallest change that fixes it.\n5. **Proof:** what you would watch to know it worked.",
    checklist: [
      "Says who the screen is for and their job",
      "Names one specific weakness, using a design term",
      "Proposes one change and why it comes first",
      "Says how you would know it worked",
    ],
  }),
  open("design", {
    id: "design-loading",
    topic: "design",
    prompt: "A list takes about 3 seconds to load. What does the user see, and why?",
    answer:
      "Show a **skeleton** in the shape of the list, so people know what is coming and the page doesn't jump when it arrives. Under 1 second, show no indicator; a flash is distracting. From about 10 seconds, show real progress (a progress bar) and let people do something else.\n\nAlso cover the other states: empty, error with a retry, and slow network.\n\n**Fact to use:** 0.1 s feels instant, 1 s keeps the train of thought, 10 s is about the limit of attention.",
    checklist: [
      "Skeleton that matches the final layout",
      "Different treatment by wait time, with a number",
      "Avoids layout shift",
      "Mentions empty or error states",
    ],
    source: { label: "NN/g: response times", url: "https://www.nngroup.com/articles/response-times-3-important-limits/" },
  }),
  open("design", {
    id: "design-dropdown-vs-panel",
    topic: "motion",
    prompt: "How should a small dropdown and a large side panel move differently, and why?",
    answer:
      "**Dropdown:** 150–250 ms, starts at the button that opened it (origin), fades and scales from about 0.95 to 1.\n\n**Side panel:** 250–400 ms, slides in from its edge. It is bigger and travels further, so it needs more time.\n\nBoth use **ease-out**: fast start, soft landing, so they feel quick to respond. Closing is faster than opening.\n\n**Fact to use:** most interface animation belongs between 100 and 500 ms, and a popup may take 300 ms to appear but only 200–250 ms to leave.",
    checklist: [
      "Gives a duration for each",
      "Links duration to size and distance",
      "Names origin for the dropdown",
      "Names ease-out",
      "Exit faster than enter",
    ],
    source: { label: "NN/g: animation duration", url: "https://www.nngroup.com/articles/animation-duration/" },
  }),
  open("design", {
    id: "design-when-not-to-animate",
    topic: "motion",
    prompt: "When would you choose not to animate something?",
    answer:
      "- **It happens all the time.** Something used a hundred times a day, such as a command palette, should appear at once.\n- **A keyboard shortcut started it.** People using shortcuts want speed.\n- **It has no job.** Motion should show where something came from, what changed, or that a press worked.\n- **The person asked for less motion** (reduced motion). Keep a short fade, remove movement.\n- **It would hide slowness** instead of fixing it.",
    checklist: [
      "Frequency of use",
      "Keyboard actions",
      "Motion needs a purpose",
      "Reduced motion",
    ],
    source: {
      label: "W3C: animation from interactions",
      url: "https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html",
    },
  }),
  open("design", {
    id: "design-dropdown-accessible",
    topic: "design",
    prompt: "What makes a custom dropdown usable for someone who can't use a mouse?",
    answer:
      "- Opens with Enter, Space or Down Arrow; arrows move; Enter picks; **Escape closes** and returns focus to the button.\n- A clear **focus ring** on the current option.\n- The right role and state, so a screen reader says “list, 3 of 8, selected” (ARIA).\n- Enough contrast, and never colour alone to show the selected option.\n\nThe strongest answer: use the native select or a tested component first, and build your own only when they can't do the job.",
    checklist: ["Keyboard path", "Focus shown and returned", "Role and state for screen readers", "Prefers native or tested parts"],
    source: { label: "W3C: listbox pattern", url: "https://www.w3.org/WAI/ARIA/apg/patterns/listbox/" },
  }),
  open("design", {
    id: "design-long-form",
    topic: "design",
    prompt: "A form has 25 fields and people give up halfway. How do you fix it?",
    answer:
      "Start with **why**: which fields are needed now, who needs them, and where do people stop?\n\n1. **Remove** what nobody uses, and fill in what you already know.\n2. **Ask later** for anything not needed to start (progressive disclosure).\n3. **Group** the rest into short steps with clear names, in a single column.\n4. **Save as they go**, so leaving costs nothing.\n5. **Check each field when they leave it**, and say how to fix it.\n\n**Measure:** the share of people who finish (completion rate) and the field where most people stop (drop-off).",
    checklist: [
      "Questions whether fields are needed first",
      "Progressive disclosure or steps",
      "Saves progress",
      "Helpful inline errors",
      "Measures completion or drop-off",
    ],
    source: { label: "NN/g: web form design", url: "https://www.nngroup.com/articles/web-form-design/" },
  }),
  open("design", {
    id: "design-delete",
    topic: "design",
    prompt: "Someone can delete a customer record. Design the delete action.",
    answer:
      "Match the friction to the damage.\n\n- **Can it come back?** Delete at once and offer **Undo**. It is faster than a question and still safe.\n- **It can't come back, or it affects other people?** Ask first. Name the thing and the result: “Delete Asha Traders? Its 12 orders go too.” The button says **Delete customer**, not **OK**.\n- Keep Delete away from common actions, and allow it only for people with permission.\n\nBehind it: hide the record first and remove it later (soft delete), and record who did it (audit log).\n\n**Fact to use:** confirmations asked too often become a reflex, so keep them for serious consequences.",
    checklist: [
      "Undo for reversible, confirm for serious",
      "Specific wording on the dialog and button",
      "Soft delete or recovery",
      "Permission or a record of who did it",
    ],
    source: { label: "NN/g: confirmation dialogs", url: "https://www.nngroup.com/articles/confirmation-dialog/" },
  }),
  open("design", {
    id: "design-empty-state",
    topic: "design",
    prompt: "A new user opens a dashboard with no data. What should they see?",
    answer:
      "An **empty state** with three jobs:\n\n1. Say what is true: “No orders yet”, not a blank box that looks broken.\n2. Show what will be here, in one line or a small preview.\n3. Give the next step: one clear button, “Add your first order”.\n\nTell apart *nothing yet*, *nothing matches your filter* (offer Clear filters) and *couldn't load* (offer Retry). They look alike but need different actions.",
    checklist: ["Says the state plainly", "Gives a next action", "Tells first use, no results and error apart"],
    source: { label: "NN/g: empty states", url: "https://www.nngroup.com/articles/empty-state-interface-design/" },
  }),
  open("design", {
    id: "design-error-message",
    topic: "design",
    prompt: "Rewrite “Error 422: Invalid input” so a person can act on it. What rules did you follow?",
    answer:
      "“Enter a phone number with 10 digits.”\n\n- Say **what happened and how to fix it**, in the person's words.\n- Put it **next to the field**, and keep what they typed.\n- No blame, no codes. Keep the code in the log for support.\n- Don't show it by colour alone: use text and an icon.",
    checklist: ["Says how to fix it", "Placed at the field, keeps the input", "No jargon or blame", "Not colour alone"],
    source: { label: "GOV.UK: error message", url: "https://design-system.service.gov.uk/components/error-message/" },
  }),
  open("design", {
    id: "design-hierarchy",
    topic: "design",
    prompt: "A screen feels “busy”. How do you find the cause and fix it?",
    answer:
      "“Busy” usually means too many things ask for attention at once (weak visual hierarchy).\n\n1. Name the **one thing** this screen is for.\n2. Blur your eyes: what stands out? If it isn't that one thing, fix that first.\n3. **Remove**, then group what belongs together with space (proximity), then lower the rest with size, weight and contrast.\n4. Keep one main button. Use few text sizes and one accent colour.\n\nCheck: can someone say what the screen is for within five seconds?",
    checklist: ["Names visual hierarchy", "Starts from the screen's one job", "Removes before restyling", "Uses grouping, size or contrast", "Has a check"],
    source: { label: "NN/g: visual hierarchy", url: "https://www.nngroup.com/articles/visual-hierarchy-ux-definition/" },
  }),
  open("design", {
    id: "design-modal-or-page",
    topic: "design",
    prompt: "How do you choose between a dialog, a side panel and a full page?",
    answer:
      "- **Dialog:** one short decision that must happen now, such as confirming or naming something.\n- **Side panel:** details or edits while the list behind still matters.\n- **Full page:** long or deep work, or something people link to and come back to.\n\nAsk: does the person need what is behind it? How long will they stay? Should it have its own link? If a dialog needs scrolling or opens another dialog, it should be a page.",
    checklist: ["A clear use for each", "Whether context behind matters", "Length of the task", "Linkable or deep work gets a page"],
    source: { label: "W3C: dialog pattern", url: "https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/" },
  }),
  open("design", {
    id: "design-toggle-or-checkbox",
    topic: "design",
    prompt: "When is a toggle right, and when is a checkbox better?",
    answer:
      "A **toggle** changes something **now**: turn on dark mode. A **checkbox** is a choice that counts when you **submit**: “I agree”, or picking several rows.\n\nA toggle beside a Save button is confusing: people can't tell whether it already worked.",
    checklist: ["Toggle acts at once", "Checkbox waits for submit or multi-select", "Gives an example"],
    source: { label: "NN/g: toggle switches", url: "https://www.nngroup.com/articles/toggle-switch-guidelines/" },
  }),
  open("design", {
    id: "design-touch-target",
    topic: "design",
    prompt: "People keep tapping the wrong icon in a table row on their phone. What is wrong, and what do you change?",
    answer:
      "The **touch targets** are too small or too close. The drawn icon can stay small while the area you can press grows around it.\n\nAim for about 44 px on a phone. The accessibility minimum is 24 × 24 CSS px, or smaller only with enough space around it.\n\nBetter still, move rare actions into one “more” menu, and keep Delete away from the common ones.\n\n**Why it works:** the time to hit a target depends on its size and distance (Fitts's Law).",
    checklist: ["Names touch or hit target", "Gives a size", "Grows the pressable area, not only the icon", "Reduces the number of actions"],
    source: { label: "W3C: target size", url: "https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html" },
  }),
  open("design", {
    id: "design-feels-slow",
    topic: "design",
    prompt: "A button feels slow even though the server answers in 400 ms. What can design do?",
    answer:
      "Answer the press at once:\n\n- A **pressed state** within about 100 ms.\n- **Show the result before the server confirms** when it is likely to succeed and easy to undo (optimistic update). Put it back and explain if it fails.\n- Otherwise show that it is working on the button itself, and stop a second press.\n\nThis changes how fast it *feels* (perceived performance). Then look at the real 400 ms.\n\n**Fact to use:** up to 0.1 s feels instant.",
    checklist: ["Immediate pressed feedback", "Optimistic update and its rollback", "Prevents a double press", "Tells perceived from real speed apart"],
    source: { label: "React: useOptimistic", url: "https://react.dev/reference/react/useOptimistic" },
  }),
  open("design", {
    id: "design-contrast",
    topic: "design",
    prompt: "A designer likes light grey text on white. How do you respond?",
    answer:
      "Check it instead of arguing taste. Normal text needs a **contrast ratio** of at least **4.5:1**, and large text **3:1** (WCAG AA). If it fails, many people can't read it, and everyone struggles in sunlight.\n\nOffer another way to make it quiet: smaller size, regular weight or more space, in a grey that passes.",
    checklist: ["Names contrast ratio", "4.5:1 for normal text", "3:1 for large text", "Offers another way to lower emphasis"],
    source: { label: "W3C: contrast", url: "https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html" },
  }),
  open("design", {
    id: "design-too-many-options",
    topic: "design",
    prompt: "A settings page has 60 options. How do you make it usable without removing any?",
    answer:
      "- **Good defaults**, so most people never come here.\n- Show the common few; put the rest behind “Advanced” (progressive disclosure).\n- Group by **what people want to do**, not by how the code is organised.\n- Add **search**, which also finds everyday words.\n- One line under each option saying what changes.\n\n**Why it works:** choosing takes longer as options grow in number and complexity (Hick's Law).",
    checklist: ["Good defaults", "Progressive disclosure", "Groups by the person's goal", "Search", "Names Hick's Law or cognitive load"],
    source: { label: "NN/g: progressive disclosure", url: "https://www.nngroup.com/articles/progressive-disclosure/" },
  }),
  open("design", {
    id: "design-system-worth-it",
    topic: "design",
    prompt: "When is a design system worth building, and what goes in first?",
    answer:
      "When the same thing is built twice, slightly differently, or more than one person builds screens. Before that it is a cost.\n\nStart small, with what repeats:\n\n1. **Tokens:** named colours, spacing, type and motion.\n2. The five or so parts used everywhere: button, input, dialog, menu, table.\n3. Every state for each one: hover, focus, disabled, loading, error.\n4. One line on when *not* to use it.\n\n**Measure:** how much of the product uses it, and how long a new screen takes.",
    checklist: ["Gives a trigger", "Tokens first", "Covers states", "Measures use or speed"],
    source: { label: "NN/g: design systems 101", url: "https://www.nngroup.com/articles/design-systems-101/" },
  }),
  open("design", {
    id: "design-defend-decision",
    topic: "design",
    prompt: "In an interview: “Why did you design it this way?” How do you structure the answer?",
    answer:
      "Four short parts:\n\n1. **Problem:** “This is for ___, who can't ___.”\n2. **Options:** “I looked at A and B.”\n3. **Choice and cost:** “I chose A because ___. It costs us ___.” (trade-off)\n4. **Result:** “It worked if ___ goes from ___ to ___.” Say so honestly if you didn't measure it, and what you would measure.\n\nBack one part with a fact or something you saw a real user do.",
    checklist: ["Starts from the person and problem", "Names an alternative", "States the trade-off", "Ends with a result or how you'd measure it"],
  }),
  open("design", {
    id: "design-form-validation",
    topic: "design",
    prompt: "When should a form tell someone they made a mistake: while typing, after the field, or after pressing Submit?",
    answer:
      "**After they leave the field**, right beside it (inline validation). They can fix it while they still remember what they typed.\n\n- **While typing** only when it helps them finish, such as password rules ticking off.\n- **After Submit** for things only the server knows, such as “this email is taken”. Keep everything they typed and move to the first error.\n- Never show an error on a field they haven't reached.\n\nUse words and an icon as well as red, because some people can't see the colour.",
    checklist: ["After leaving the field", "A case for while typing", "A case for after Submit", "Keeps what they typed", "More than colour"],
    source: { label: "NN/g: errors in forms", url: "https://www.nngroup.com/articles/errors-forms-design-guidelines/" },
  }),
  open("design", {
    id: "design-placeholder-label",
    topic: "design",
    prompt: "A design puts the field names inside the boxes as grey text to save space. What do you say?",
    answer:
      "Keep a **label above the box**. Grey text inside (placeholder) disappears when you type, so people must remember what the field was for. When they check the form at the end, every box is an unlabelled value.\n\nIt is also often too faint to read, and a grey hint can look like a field that is already filled in.\n\nUse the placeholder for an example at most, and put important rules under the field where they stay visible.\n\n**If space is the worry:** remove a field instead of a label.",
    checklist: ["Label stays visible", "The memory problem", "Contrast or looks filled in", "Offers another way to save space"],
    source: { label: "NN/g: placeholders", url: "https://www.nngroup.com/articles/form-design-placeholders/" },
  }),
  open("design", {
    id: "design-icon-labels",
    topic: "design",
    prompt: "When can an icon stand alone, and when does it need a word next to it?",
    answer:
      "**Default: add the word.** Very few icons mean the same thing to everyone; home, print and search are the usual ones.\n\nAn icon can stand alone when it is one of those, when space is really tight, or when the same people use it all day (a toolbar in an editor). Even then, give it a tooltip and a name for screen readers.\n\nA tooltip isn't enough on a phone, because there is no hover.\n\n**Quick test:** show the icon to five people and ask what happens when they press it.",
    checklist: ["Words by default", "Names the few known icons", "Tooltip and screen reader name", "No hover on phones", "A way to test it"],
    source: { label: "NN/g: icon usability", url: "https://www.nngroup.com/articles/icon-usability/" },
  }),
  open("design", {
    id: "design-notification-choice",
    topic: "design",
    prompt: "Something happened that the user should know. How do you choose between a toast, a message in the page, a badge and a dialog?",
    answer:
      "Ask two things: **did they cause it**, and **must they act now?**\n\n- **Small toast:** they did it and it worked. “Saved”, with Undo if possible. It can disappear, so never put an error they must fix in it.\n- **Message in the page:** something about this screen, such as a field error or “prices are from yesterday”. It stays until it is fixed.\n- **Badge:** something new is waiting and it can wait.\n- **Dialog:** they can't safely continue without deciding. Rare, because it stops everything.",
    checklist: ["Asks how urgent it is", "Toast for low-stakes success", "Errors stay visible", "Dialog only when blocking", "Badge for later"],
    source: {
      label: "NN/g: indicators, validations, notifications",
      url: "https://www.nngroup.com/articles/indicators-validations-notifications/",
    },
  }),
  open("design", {
    id: "design-infinite-scroll",
    topic: "design",
    prompt: "Endless scrolling, a “Load more” button or page numbers: how do you choose?",
    answer:
      "It depends on whether people are **browsing** or **finding**.\n\n- **Endless scrolling:** a feed where everything is equally interesting and nobody needs to come back to item 47.\n- **Load more:** shops and galleries. People stay in control and can still reach the footer.\n- **Page numbers:** search results, orders and records, where people return to a place or share a link.\n\nWhatever you pick, **Back must return to the same spot**. Losing the place after opening one item is the most annoying part of endless lists.",
    checklist: ["Browsing against finding", "A use for each", "Footer or end can be reached", "Back keeps the place"],
    source: { label: "NN/g: infinite scrolling", url: "https://www.nngroup.com/articles/infinite-scrolling-tips/" },
  }),
  open("design", {
    id: "design-onboarding",
    topic: "design",
    prompt: "A client wants a five-step tour when people first open the app. What do you suggest?",
    answer:
      "People open an app to do something, so a tour is in the way. Most skip it, and those who read it forget it.\n\nInstead:\n\n1. **Get them to one real result fast**, such as the first invoice sent.\n2. **Explain things where they are used** (contextual help), the first time they matter.\n3. **Use empty screens to teach:** one line and one button.\n4. **Make help easy to find again** later.\n\nIf the app needs a tour to be understood, simplify the first screen first.\n\n**How you'd know:** the share of new people who reach that first result on day one.",
    checklist: ["Tours interrupt and are forgotten", "First real result", "Help at the moment of use", "Teaching empty screens", "A measure"],
    source: { label: "NN/g: tutorials or contextual help", url: "https://www.nngroup.com/articles/onboarding-tutorials/" },
  }),
  open("design", {
    id: "design-table-on-phone",
    topic: "design",
    prompt: "A table with nine columns has to work on a phone. What are your options?",
    answer:
      "First ask **what people do with it on a phone**: look up one row, or compare many?\n\n- **Look up one row:** turn each row into a card with the two or three things that matter, and open the rest on tap.\n- **Compare rows:** keep the table, let it scroll sideways, and **lock the header and first column** so people know what they are looking at.\n- **Either way:** let people choose which columns to see, and give search and filters more room.\n\nAvoid shrinking the text until nine columns fit.",
    checklist: ["Asks the task first", "Cards for looking up", "Locked header or column for comparing", "Fewer columns by choice", "Doesn't shrink the text"],
    source: { label: "NN/g: mobile tables", url: "https://www.nngroup.com/articles/mobile-tables/" },
  }),
  open("design", {
    id: "design-no-results",
    topic: "design",
    prompt: "Someone searches and nothing comes back. What should that screen do?",
    answer:
      "Never leave a dead end.\n\n1. **Say it clearly**, with their words: “Nothing for ‘blu shirt’.” Keep the text in the search box so they can edit it.\n2. **Help them recover:** suggest a spelling, or a button that clears the filters.\n3. **Give somewhere to go:** near matches, popular items or categories.\n\nThen fix the cause. Often the thing exists and the search missed it, so it should forgive typos and know other names.\n\n**Useful habit:** read the list of searches with no results every week. It tells you what people want.",
    checklist: ["Says it plainly with their words", "Keeps the search text", "A way out", "Fixes the search itself", "Learns from failed searches"],
    source: { label: "NN/g: no-results pages", url: "https://www.nngroup.com/articles/search-no-results-serp/" },
  }),
  open("design", {
    id: "design-dark-mode",
    topic: "design",
    prompt: "Should this product have a dark mode? How would you design it well?",
    answer:
      "**Should it?** Worth it for things used for hours or at night. For most people with normal vision, light is easier to read, so offer dark as a choice and follow the phone's setting.\n\n**Doing it well:**\n\n- Don't just flip the colours. Use dark grey instead of pure black, and soft white text.\n- **Higher things get lighter**, because shadows barely show on dark.\n- Make bright colours calmer, then check contrast again.\n- Check images, charts and logos.\n\nName colours by job (“surface”, “text”) and the second theme is mostly new values (design tokens).",
    checklist: ["A reason to have it", "Follows the system setting", "Not a simple flip", "Lighter means higher", "Contrast checked again", "Tokens"],
    source: { label: "NN/g: dark mode or light mode", url: "https://www.nngroup.com/articles/dark-mode/" },
  }),
  open("design", {
    id: "design-translation",
    topic: "design",
    prompt: "The app is in English today and will be in Hindi and German next year. What do you design differently now?",
    answer:
      "- **Room to grow:** don't fix the width of buttons. Let text wrap.\n- **Line height:** Hindi has marks above and below the line, so tight lines cut them off.\n- **No text inside images.**\n- **Whole sentences, not glued pieces.** Word order changes between languages, so “You have” + 3 + “orders” breaks.\n- **Dates, numbers and money** follow the place: ₹1,00,000 in India, 100.000 € in Germany.\n\n**Test early:** stretch every label to twice its length and see what breaks.\n\n**Fact to use:** English labels of up to 10 characters average two to three times the length in other European languages.",
    checklist: ["Text can grow and wrap", "Line height for the script", "No glued sentences", "Dates, numbers or money", "Tests with long text"],
    source: { label: "W3C: text size in translation", url: "https://www.w3.org/International/articles/article-text-size" },
  }),
  open("design", {
    id: "design-familiar-or-new",
    topic: "design",
    prompt: "You have a fresh idea for navigation that no other app uses. When is it worth it?",
    answer:
      "Start from the familiar one. People spend most of their time in **other** apps, so they arrive already knowing how yours should work (Jakob's law). Something new costs every person a little learning.\n\nIt is worth it when:\n\n- it makes the **main job** clearly faster, not only nicer to look at;\n- people use the product often enough to earn the learning back;\n- you tested it against the familiar version.\n\n**A good rule:** be new in the one thing your product is about, and ordinary everywhere else.",
    checklist: ["People bring habits from other apps", "New has a cost", "Must help the main job", "Test against the familiar one"],
    source: { label: "Laws of UX: Jakob's law", url: "https://lawsofux.com/jakobs-law/" },
  }),
  open("design", {
    id: "design-usability-test",
    topic: "design",
    prompt: "You have a prototype and 30 minutes with one user. How do you run the session?",
    answer:
      "1. **Set them at ease (2 min):** “We're testing the design, not you.”\n2. **Give a real task, not directions:** “A customer wants to return a shirt. Show me what you'd do.” Don't use the words on your buttons.\n3. **Ask them to think aloud**, then stay quiet. Count to ten before you help.\n4. **Ask about what they did:** “What did you expect there?” Never “Do you like it?”\n5. **Write down** where they stopped, went back or misread.\n\nAfterwards, fix what stopped people first, before what they had opinions about.",
    checklist: ["Realistic task, no hints", "Think aloud", "Stays quiet", "Asks about behaviour, not liking", "Fixes blockers first"],
    source: {
      label: "GOV.UK: moderated usability testing",
      url: "https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing",
    },
  }),
  open("design", {
    id: "design-handover-states",
    topic: "frontend",
    prompt: "A designer gives you one perfect picture of a screen. What do you ask before you build it?",
    answer:
      "The picture shows the happy case. Ask about the rest:\n\n- **States:** loading, empty, error, no permission, offline.\n- **Real content:** a 60-letter name, no photo, 0 items, 5,000 items.\n- **Sizes:** a small phone, a wide screen, large text.\n- **Interaction:** hover, focus, pressed, disabled, and how things move.\n- **What it's for**, so you can make small choices yourself.\n\nDon't send all of it as a list of questions. Build a rough version, make a sensible choice for each, and show it: “I did this for empty. OK?”",
    checklist: ["Loading, empty and error", "Extreme content", "Screen sizes", "Hover, focus and pressed", "Proposes answers instead of only asking"],
  }),
  open("design", {
    id: "design-press-feedback",
    topic: "motion",
    prompt: "Someone presses a button that starts a two-second save. What happens on screen, from the first moment to the end?",
    answer:
      "1. **At once (under 0.1 s):** the button reacts to the press, for example shrinks to 97%. It says “I heard you”.\n2. **While saving:** if it takes longer than a moment, show a spinner inside the button. **Keep its width** so nothing jumps, and block a second press.\n3. **Done:** “Saved” for a second or two, then back to normal. A quick crossfade is enough.\n4. **Failed:** the button returns, the reason appears beside it, and nothing typed is lost.\n\nOften the best version is to show the result right away and undo it if saving fails (optimistic update).",
    checklist: ["Reaction under 0.1 s", "Width doesn't change", "No double press", "Success and failure", "Mentions showing it right away"],
    source: { label: "NN/g: timing of feedback", url: "https://www.nngroup.com/articles/timing-exposing-content/" },
  }),
  open("design", {
    id: "design-list-to-detail",
    topic: "motion",
    prompt: "Someone taps a photo card and a detail page opens. How could motion help, and when would you skip it?",
    answer:
      "**Let the photo grow into its place on the next page** (shared element transition). The eye follows one thing, so people know where they are and where Back will take them.\n\nHow: about 300–400 ms, ease-in-out because the photo is already on screen, and the rest of the page fades in around it. Back plays the same move in reverse, a bit faster.\n\n**Skip it** when the next page isn't ready (a smooth move to an empty page feels worse), when people open dozens in a row, or with reduced motion, where a short fade does the job.",
    checklist: ["One element links both pages", "Gives a time and an easing", "Back reverses it", "Knows when to skip it", "Reduced motion"],
    source: { label: "MDN: View Transition API", url: "https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API" },
  }),
  open("design", {
    id: "design-drag-reorder",
    topic: "motion",
    prompt: "People can drag tasks to reorder them. What makes that feel good, and who does it leave out?",
    answer:
      "**Feels good:**\n\n- The task lifts a little when picked up (a shadow, slightly bigger) and stays **exactly under the finger**.\n- The others slide apart to show where it will land, in about 200 ms.\n- On release it settles into place and keeps the speed of the hand (a spring).\n- Letting go outside puts it back.\n\n**Leaves out:** people using a keyboard, a screen reader or shaky hands. Give them another way, such as *Move up* and *Move down* in a menu.\n\n**Fact to use:** the accessibility rules (WCAG 2.2, level AA) ask for a way that needs no dragging.",
    checklist: ["Follows the finger exactly", "Shows where it will land", "Settles naturally", "A way without dragging", "Cancel"],
    source: { label: "W3C: dragging movements", url: "https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html" },
  }),
  open("design", {
    id: "design-moving-banner",
    topic: "motion",
    prompt: "Marketing wants a banner at the top of the page that keeps moving. What do you say?",
    answer:
      "Movement takes the eye whether people want it or not. Beside something they are trying to read, it works against them.\n\nAsk what the banner is for, then offer something calmer: **one strong message that stands still**, or a movement that plays **once** and stops.\n\nIf it has to keep moving: add a visible pause button, stop it when someone hovers or tabs to it, and keep it still for people who asked for less motion.\n\n**Fact to use:** anything that starts by itself, runs beside other content and lasts over five seconds needs a way to pause, stop or hide it (WCAG, level A).",
    checklist: ["Movement pulls attention", "Asks what it is for", "Offers a calmer way", "Pause control", "The five-second rule"],
    source: { label: "W3C: pause, stop, hide", url: "https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html" },
  }),
  open("design", {
    id: "design-ai-waiting",
    topic: "ai",
    prompt: "An AI answer takes 15 seconds. How do you design the wait?",
    answer:
      "- **Show words as they arrive** (streaming). What people feel is the time until the *first* word, not the last.\n- Before that, say **what it is doing**: “Reading 12 orders…”. Only say it if it's true.\n- **Stop** is always there, and what has arrived stays.\n- Let people **leave and come back**; tell them when it's ready.\n- Don't pull the page down while they are reading the start.\n\nAlso ask if the job needs those 15 seconds. A smaller model, a shorter answer or preparing it in advance can remove the wait.",
    checklist: ["Streams the answer", "First word matters most", "Honest progress", "Stop and leave", "Asks if the wait is needed"],
    source: { label: "Claude docs: time to first token", url: "https://platform.claude.com/docs/en/about-claude/glossary" },
  }),
  open("design", {
    id: "design-ai-wrong",
    topic: "ai",
    prompt: "Your feature shows an AI answer that could be wrong. How should the screen handle that?",
    answer:
      "Assume it will sometimes be wrong **and sound sure**.\n\n- **Show where it came from**, linked to the exact line, so checking takes one tap.\n- **Say when it isn't sure**, at the point where it matters. A small “AI can make mistakes” under everything is soon ignored.\n- **Make it a draft** people can edit, not a finished fact.\n- **Match care to the cost:** a wrong tag needs Undo; a wrong payment needs a person first.\n- **Make fixing easy**, and keep the fixes to test with.",
    checklist: ["Sources that are quick to check", "Shows doubt where it matters", "Editable or undoable", "More care for bigger harm", "Learns from corrections"],
    source: { label: "NN/g: AI hallucinations", url: "https://www.nngroup.com/articles/ai-hallucinations/" },
  }),
];
