import type { LearnQuestion } from "../../types";
import { open } from "../build";

/** How and why things work, with the examples beside each answer. */
export const DEEPER_DESIGN: LearnQuestion[] = [
  open("design", {
    id: "design-spacing-scale",
    topic: "design",
    prompt: "Many products only use gaps such as 4, 8, 12, 16, 24 and 32. Why limit yourself like that?",
    answer:
      "A fixed set of steps (spacing scale) removes hundreds of tiny decisions, and the screen looks calmer because the same gaps repeat.\n\nIt also carries meaning: **small gaps inside a group, bigger gaps between groups**. If everything is 16 px apart, nothing looks related.\n\nPick a base such as 4 px, name the steps, and use only those. When a gap looks wrong, move one step up or down instead of trying 13, 14 and 15.",
    checklist: ["Fewer decisions", "Repeated gaps look consistent", "Small inside, big between", "Steps are named and reused"],
    examples: [
      "**Before:** label, field and next label are all 16 px apart, so labels float. **After:** label to field 4 px, field to next label 20 px. Each pair now reads as one thing.",
      "**Try it:** open a screen you built and list every gap in it. More than seven different values usually means nobody was choosing.",
    ],
    source: { label: "Material Design: spacing", url: "https://m2.material.io/design/layout/spacing-methods.html" },
  }),
  open("design", {
    id: "design-type-scale",
    topic: "design",
    prompt: "How do you choose text sizes for an app, and how many do you need?",
    answer:
      "Fewer than you think. Most app screens work with **four or five**: small label, body, strong body, section title, page title.\n\nStart with body text and build outwards. Neighbouring sizes must look clearly different, or the difference reads as a mistake: 14 beside 15 looks like a bug.\n\nSize is only one tool. **Weight and colour** can separate a label from a value at the same size, which keeps dense screens tidy.",
    checklist: [
      "A small fixed set",
      "Starts from body text",
      "Steps are clearly different",
      "Weight and colour also do the work",
    ],
    examples: [
      "**Same size, clear order:** customer name in medium weight, city in grey, both 14 px. Nobody needs a third size.",
      "**What goes wrong:** 13, 14, 15 and 16 px on one card. Everything is slightly different and nothing stands out.",
    ],
    source: { label: "NN/g: visual hierarchy", url: "https://www.nngroup.com/articles/visual-hierarchy-ux-definition/" },
  }),
  open("design", {
    id: "design-white-space",
    topic: "design",
    prompt: "Someone says, “There is too much empty space, let's fill it.” What is that space doing?",
    answer:
      "Empty space (white space) is what **groups things and gives them importance**. The gap around a title is a large part of why it reads as a title.\n\nBut the comment can be right too. Ask what they are missing. If they scroll to compare rows, the screen may be too loose for the job. A reading page and a stock table need different amounts.\n\nSo decide by task: **space for reading and choosing, density for scanning and comparing.**",
    checklist: [
      "Space groups things",
      "Space gives importance",
      "Checks the need behind the comment",
      "Amount depends on the task",
    ],
    examples: [
      "**Landing page:** one sentence with room around it gets read. The same sentence beside four badges doesn't.",
      "**Stock table:** cutting row height from 56 to 40 px shows more rows at once, so people compare without scrolling.",
    ],
  }),
  open("design", {
    id: "design-colour-roles",
    topic: "design",
    prompt: "Why name a colour “danger” or “surface” instead of “red-500” or “grey-900”?",
    answer:
      "Because the name then says **what it's for**, not what it looks like (semantic colour).\n\n- **Changes are safe.** Change “danger” once and every delete button follows. Searching for a red finds charts and logos too.\n- **Themes work.** “Surface” is white in light mode and near-black in dark mode. “White” can't be.\n- **People choose correctly.** You pick by meaning, not by taste.\n\nKeep two layers: raw colours (red-500), and roles that point to them (danger → red-500). Components use only roles.",
    checklist: [
      "Names the job, not the look",
      "One change updates everything",
      "Makes dark mode possible",
      "Two layers: raw and role",
    ],
    examples: [
      "**Dark mode bug:** a card uses `white` directly, so it glows in a dark screen. With `surface` it would have changed by itself.",
      "**Too far:** a role for every component (`invoice-card-title-hover`) is as hard to use as no roles at all.",
    ],
  }),
  open("design", {
    id: "design-colour-only",
    topic: "design",
    prompt: "A table shows paid orders in green and unpaid ones in red. What is wrong with that?",
    answer:
      "Some people can't tell those two colours apart, and nobody can on a black-and-white print. The meaning is carried by **colour alone**.\n\nAdd a second signal: a **word**, an icon or a shape. Colour can stay, because it makes scanning faster for those who see it.\n\nAbout 1 in 12 men and 1 in 200 women have some form of colour blindness, and red with green is the most common mix-up.\n\n**Fact to use:** WCAG 1.4.1 says colour must not be the only way to give information.",
    checklist: ["Colour alone excludes people", "Adds a word, icon or shape", "Colour can stay as extra", "The rule or a number"],
    examples: [
      "**Fixed:** a small green dot plus “Paid”, a red dot plus “Unpaid”. It also works in a screenshot sent to an accountant.",
      "**Charts:** label each line at its end instead of using a colour key, and nobody has to match shades.",
    ],
    source: { label: "W3C: use of colour", url: "https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html" },
  }),
  open("design", {
    id: "design-alignment",
    topic: "design",
    prompt: "A form looks untidy, but every part is well made. What do you check first?",
    answer:
      "The **edges** (alignment). Draw a line down the left side of everything. If labels, fields and buttons start in three different places, the eye has to find a new start each time.\n\nThen check, in order: are the gaps repeating, do related things sit closer together, and are the heights equal?\n\nAligning is the cheapest improvement there is, because it adds nothing. It works by giving the eye **one line to follow**.",
    checklist: ["Checks shared edges first", "Then gaps and grouping", "Then equal heights", "Explains one line for the eye"],
    examples: [
      "**Common cause:** a card has 16 px padding, but the button inside has its own padding, so its text starts 12 px further in than the title.",
      "**Try it:** in the browser, outline every element with `* { outline: 1px solid red }`. Broken edges show at once.",
    ],
  }),
  open("design", {
    id: "design-line-height",
    topic: "design",
    prompt: "Why does body text need more space between lines than a big heading?",
    answer:
      "After each line, the eye has to travel back and find the next one. Small text in long lines makes that hard, so it needs more room: about **1.5 times** the text size.\n\nA heading has few words and short lines, so that problem goes away. At 1.5 a two-line heading falls into two separate pieces. Around **1.1 to 1.25** holds it together.\n\nLonger lines need more line height, too. The two are set together, not one at a time.",
    checklist: ["Eye must find the next line", "About 1.5 for body", "Tighter for headings", "Longer lines need more"],
    examples: [
      "**Heading:** 40 px text with 60 px lines looks like two headings. At 46 px it is one.",
      "**Table cell:** single-line text doesn't need 1.5; the row's padding does that job.",
    ],
    source: { label: "W3C: text spacing", url: "https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html" },
  }),
  open("design", {
    id: "design-numbers-table",
    topic: "design",
    prompt: "How should numbers look in a table of prices, and why?",
    answer:
      "**Right-aligned, same number of decimals, digits of equal width** (tabular figures).\n\nThen the units, tens and hundreds stack up, and people can see which number is bigger from its **length** without reading it. Left-aligned prices hide that.\n\nPut the currency in the column title, not in every row. Words stay left-aligned, and each heading follows its column.",
    checklist: ["Right-aligned", "Same decimals", "Equal-width digits", "Explains comparing by length"],
    examples: [
      "`9.50` above `1,250.00`: right-aligned, the big one sticks out. Left-aligned, both start the same.",
      "**In code:** `font-variant-numeric: tabular-nums` also stops a live counter from shaking as it changes.",
    ],
    source: { label: "MDN: font-variant-numeric", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/font-variant-numeric" },
  }),
  open("design", {
    id: "design-one-primary",
    topic: "design",
    prompt: "A screen has four filled, coloured buttons. Why is that a problem, and how do you fix it?",
    answer:
      "A filled button says “this is the next step”. Four of them say nothing, so people stop and read all four.\n\nRank them by what most people came to do:\n\n1. **One main action** (primary): filled.\n2. **Useful others** (secondary): outline or grey.\n3. **Rare or side actions:** text only, or behind a “…” menu.\n\nIf two really are equal, the screen may be doing two jobs. That is a question about the page, not about the buttons.",
    checklist: ["One clear next step", "Three levels of emphasis", "Rare ones move away", "Two equal ones hint at two jobs"],
    examples: [
      "**Invoice page:** “Send” is filled, “Download” is outlined, “Duplicate” and “Void” sit in the menu.",
      "**List rows:** a filled button in each of 50 rows is 50 main actions. Use a quiet one per row.",
    ],
  }),
  open("design", {
    id: "design-button-words",
    topic: "design",
    prompt: "A dialog asks “Are you sure?” with the buttons Yes and No. How do you improve it?",
    answer:
      "Put the **action on the button**, so it makes sense without reading the text: “Delete invoice” and “Keep it”.\n\nPeople often skip the message and look at the buttons. “Yes” means nothing alone, and “Cancel” is truly confusing when the action itself is a cancellation.\n\nSay what will happen in the title, too: “Delete invoice 1042? Your customer can no longer open it.” Rule of thumb: **verb + thing**.",
    checklist: [
      "Buttons name the action",
      "People read buttons before text",
      "Avoids a confusing Cancel",
      "Title says what happens",
    ],
    examples: [
      "**Worst case:** “Cancel your booking?” with the buttons “Cancel” and “OK”. Which one keeps the booking?",
      "**Elsewhere:** “Submit” becomes “Send application”; “OK” becomes “Got it” or simply goes away.",
    ],
    source: { label: "NN/g: confirmation dialogs", url: "https://www.nngroup.com/articles/confirmation-dialog/" },
  }),
  open("design", {
    id: "design-link-or-button",
    topic: "frontend",
    prompt: "When should something be a link, and when a button? Does it matter if they look the same?",
    answer:
      "**A link goes somewhere. A button does something.** It matters because the browser treats them differently.\n\nA link can open in a new tab, be copied, and show its address. A button can be pressed with Space and can submit a form. Screen readers announce them differently, so people know what to expect.\n\nThe look is separate: a link may look like a button. What must be right is what it **is** underneath (the HTML element).",
    checklist: [
      "Link navigates, button acts",
      "Browser behaviour differs",
      "Screen readers announce it",
      "Look and element are separate",
    ],
    examples: [
      "**Annoying bug:** order rows built with a click handler. Middle-click does nothing, so nobody can open five orders in tabs.",
      "**Right:** “View invoice” is a link with an address; “Send invoice” is a button.",
    ],
    source: { label: "MDN: the button element", url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/button" },
  }),
  open("design", {
    id: "design-disabled-submit",
    topic: "design",
    prompt: "The Submit button stays grey until the form is correct. What could go wrong?",
    answer:
      "People see a dead button and **no reason**. They hunt through the form, or think the app is broken.\n\nIt also hides from others: grey text is often too faint, and a disabled button can't be reached with the keyboard, so a screen reader may skip it.\n\nUsually better: **leave it on**. When pressed, show what is missing, next to each field, and move to the first one. Disabling is fine while a request is running, or when the reason is written beside it.",
    checklist: ["No explanation given", "Hard to see or reach", "Keep it on and explain on press", "When disabling is fine"],
    examples: [
      "**Typical trap:** the phone number has a space in it, so the button stays grey and nothing says why.",
      "**Good disabled button:** “Pay” while the payment is going through, with “Paying…” on it, so it isn't pressed twice.",
    ],
  }),
  open("design", {
    id: "design-autosave",
    topic: "design",
    prompt: "Should a settings page save by itself, or have a Save button?",
    answer:
      "Ask: **does one change make sense alone, and is it easy to undo?**\n\n- **Save by itself** (autosave): switches, notes, a document. Show a quiet “Saved”.\n- **Save button:** values that belong together (an address), changes others see at once, or anything risky or costly.\n\nDon't mix both on one page without saying so; people then don't know whether leaving loses their work. With a Save button, warn before leaving. With autosave, handle the failure: keep the text and say it isn't saved yet.",
    checklist: [
      "Independent and reversible: autosave",
      "Belongs together or risky: button",
      "Don't mix silently",
      "Handles failure or leaving",
    ],
    examples: [
      "**Autosave:** turning on “Weekly summary”. A switch already looks like it acts at once.",
      "**Button:** tax number and business name on invoices. Half of that change would be wrong.",
    ],
  }),
  open("design", {
    id: "design-radio-or-select",
    topic: "design",
    prompt: "People must pick one of several options. When do you show them all, and when do you use a dropdown?",
    answer:
      "- **2 to about 5 options:** show them all (radio buttons). People compare at a glance, and it takes one tap.\n- **6 to about 15 that people know:** a dropdown (select) saves space.\n- **More than that:** a field you can type in to search.\n\nA dropdown **hides the choices**, so use it when people already know the answer, such as their country. When they need to learn the options, such as pricing plans, keep them visible.\n\nIf almost everyone picks the same one, set it as the default.",
    checklist: ["Few: show all", "Many and known: dropdown", "Very many: search", "Hidden options can't be compared"],
    examples: [
      "**Show:** delivery “Today”, “Tomorrow”, “Pick up”, each with its price. The prices are the reason to compare.",
      "**Search:** 200 countries. Typing “in” beats scrolling to I.",
    ],
    source: { label: "NN/g: listboxes and dropdowns", url: "https://www.nngroup.com/articles/listbox-dropdown/" },
  }),
  open("design", {
    id: "design-date-input",
    topic: "design",
    prompt: "You need two dates: a birthday and an appointment. Should both use the same calendar picker?",
    answer:
      "No. The two dates live in different places in people's heads.\n\n- **Birthday:** people know it by heart. Let them **type** it: day, month, year. Going back 35 years in a calendar is slow.\n- **Appointment:** people choose it. A **calendar** helps, because the weekday and the free slots matter.\n\nFor both: accept several ways of typing, show the format, and write the month as a word when you show it back. `04/05` is April in one country and May in another.",
    checklist: ["Known date: type", "Chosen date: calendar", "Shows the format", "Avoids day and month mix-ups"],
    examples: [
      "**Birthday:** three boxes, “Day”, “Month”, “Year”, with the number keyboard on phones.",
      "**Shown back:** “4 May 2027, Tuesday” leaves no doubt, and the weekday catches mistakes.",
    ],
    source: { label: "GOV.UK: date input", url: "https://design-system.service.gov.uk/components/date-input/" },
  }),
  open("design", {
    id: "design-phone-form",
    topic: "frontend",
    prompt: "What makes a form pleasant to fill in on a phone?",
    answer:
      "The phone can do much of the work if you tell it what each field is.\n\n- **Right keyboard:** numbers for a code, @ for an email (`inputmode`, `type`).\n- **Filled in for them:** saved name, address and card (`autocomplete`), and the code from an SMS.\n- **One column,** with labels above, so nothing hides beside the keyboard.\n- **Text of at least 16 px** in fields; iPhones zoom in on smaller ones.\n- **Fewer fields.** Typing on a phone is slow, so each one you drop is a real gain.",
    checklist: ["Matching keyboard", "Autofill", "One column with labels above", "Fewer fields"],
    examples: [
      "**In code:** `<input inputmode=\"numeric\" autocomplete=\"one-time-code\">` shows digits and offers the SMS code.",
      "**Common miss:** autocomplete is switched off “for security” on an address form. Now everyone types it by hand.",
    ],
    source: { label: "web.dev: sign-in form best practices", url: "https://web.dev/articles/sign-in-form-best-practices" },
  }),
  open("design", {
    id: "design-optional-fields",
    topic: "design",
    prompt: "Should you mark the required fields or the optional ones?",
    answer:
      "First ask why the optional ones are there. If nobody needs the answer, **remove the field**.\n\nFor what is left, say it in words. “(optional)” beside a label is clear to everyone. A red star needs an explanation, and many people don't know it.\n\nIf most fields are required, mark the few optional ones. If a form mixes both a lot, mark both kinds. What matters most is that nobody finds out **after** pressing Submit.",
    checklist: ["Removes needless fields", "Words beat symbols", "Marks the exception or both", "No surprise on submit"],
    examples: [
      "“Company name (optional)” is understood at once by a person buying for themselves.",
      "**Hidden cost:** an optional “How did you hear about us?” still makes everyone stop and decide.",
    ],
    source: { label: "NN/g: marking required fields", url: "https://www.nngroup.com/articles/required-fields/" },
  }),
  open("design", {
    id: "design-password-rules",
    topic: "design",
    prompt: "A sign-up page wants a capital, a number, a symbol and a new password every 90 days. What would you change?",
    answer:
      "Those rules lead to `Password1!`, and then `Password2!`. Current US guidance (NIST) goes the other way:\n\n- **Length over symbols.** Allow long passwords and spaces.\n- **No forced changes** on a schedule, only after a leak.\n- **Block known leaked passwords.**\n- **Allow pasting,** so password managers work.\n\nOn screen: let people **show the password**, and tell them the rules before they fail. Better still, offer a way without a password, such as a passkey.",
    checklist: ["Length matters most", "No scheduled changes", "Paste and managers allowed", "Rules shown up front"],
    examples: [
      "**Good feedback:** “At least 15 characters” with a tick that appears as you type, not an error after Submit.",
      "**Two password boxes** aren't needed if there is a Show button. Typing blind twice is what caused the mistakes.",
    ],
    source: { label: "NIST: digital identity guidelines", url: "https://pages.nist.gov/800-63-4/sp800-63b.html" },
  }),
  open("design", {
    id: "design-search-filter-sort",
    topic: "design",
    prompt: "What is the difference between search, filter and sort, and when does a list need each one?",
    answer:
      "They answer three different needs:\n\n- **Search:** “I know what I want.” A name or an order number.\n- **Filter:** “Only show this kind.” Unpaid, this week, Mumbai.\n- **Sort:** “Show the most important first.” Newest, highest amount.\n\nAdd them as the list grows. **A good default sort helps everyone and costs nothing**, so start there. Always show what is active and how to clear it, or people think data has disappeared.",
    checklist: ["Search: known item", "Filter: a subset", "Sort: order", "Good default first", "Shows what is active"],
    examples: [
      "**20 rows:** newest first is enough. **2,000 rows:** all three.",
      "**Support call:** “My orders are gone!” A filter from yesterday was still on, with nothing on screen saying so.",
    ],
  }),
  open("design", {
    id: "design-filter-apply",
    topic: "design",
    prompt: "In a filter panel, should results change at once or after pressing Apply?",
    answer:
      "**At once** when results come back fast and people pick one or two things. They see the effect and learn from it.\n\n**With Apply** when each change is slow, when people set many at a time, or on a phone where the panel covers the results. There, put the number on the button: “Show 24 results”.\n\nEither way: keep the filters in the page address so Back and sharing work, and warn before a mix that gives nothing.",
    checklist: [
      "Instant when fast and few",
      "Apply when slow, many or covered",
      "Shows a result count",
      "Keeps filters in the address",
    ],
    examples: [
      "**Desktop shop:** tick “Cotton” and the grid updates beside it.",
      "**Phone:** the panel is full screen, so a button with “Show 24 results” replaces the feedback you can't see.",
    ],
  }),
  open("design", {
    id: "design-tabs",
    topic: "design",
    prompt: "When do tabs work well, and when do they hide things people need?",
    answer:
      "Tabs fit when the parts are **about the same thing, equal in weight, and used one at a time**: a customer's Orders, Payments and Notes.\n\nThey fail when people need to **compare** the parts, when they are really steps in order, or when there are so many that they scroll off the screen.\n\nPeople often don't open the other tabs. So the first one must hold what most people need, and an error must never sit in a closed one without a mark on its label.",
    checklist: ["Same subject, used one at a time", "Not for comparing", "Not for ordered steps", "First tab matters most"],
    examples: [
      "**Bad:** “Monthly” and “Yearly” prices in tabs, with no hint of the saving. Nobody discovers it.",
      "**Hidden error:** Submit does nothing, because the missing field is in the third tab. Put a dot and a count on that tab.",
    ],
    source: { label: "NN/g: tabs, used right", url: "https://www.nngroup.com/articles/tabs-used-right/" },
  }),
  open("design", {
    id: "design-bottom-nav",
    topic: "design",
    prompt: "A phone app hides its whole menu behind three lines (hamburger menu). What does that cost?",
    answer:
      "People don't see what the app can do, so they use those parts less. **Out of sight means out of mind.**\n\nIf there are three to five main places, show them in a **bottom bar**: always visible, near the thumb, and it shows where you are. Keep the hidden menu for the rest, such as settings and help.\n\nIf everything seems important enough for the bar, the work is choosing. Look at what people open every day.",
    checklist: [
      "Hidden items get used less",
      "3 to 5 places in a visible bar",
      "Shows current place",
      "Menu keeps the rare things",
    ],
    examples: [
      "**Shop app:** Orders, Products, Customers, More. “More” is the honest version of the three lines.",
      "**Fact:** in NN/g's tests, hidden navigation was used less and made tasks slower than visible navigation.",
    ],
    source: { label: "NN/g: hidden navigation", url: "https://www.nngroup.com/articles/hamburger-menus/" },
  }),
  open("design", {
    id: "design-hover-touch",
    topic: "frontend",
    prompt: "The Edit and Delete icons appear only when you hover a row. What happens on a phone?",
    answer:
      "A phone has no hover, so those actions are **invisible or need a lucky first tap**. Keyboard users and new users miss them as well.\n\nOptions:\n\n- Show the main action always; put the rest behind a visible “…”.\n- Show them on hover **and on keyboard focus**, but only where the device can hover (`@media (hover: hover)`).\n- On phones, open the row and put the actions inside.\n\nHover can add speed. It must never be the only way.",
    checklist: ["No hover on touch", "Keyboard users miss it too", "A visible way in", "Hover only as an extra"],
    examples: [
      "**In code:** wrap hover styles in `@media (hover: hover)`, or a tapped button can stay highlighted on a phone.",
      "**Swipe to delete** has the same problem: it's a fine shortcut, but you can't see it.",
    ],
    source: { label: "MDN: hover media feature", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/hover" },
  }),
  open("design", {
    id: "design-cards-or-table",
    topic: "design",
    prompt: "Should a list of 200 customers be cards or a table?",
    answer:
      "Ask what people do with it.\n\n- **Compare or find by a value** (who owes the most?): **table**. The same kind of value sits in one column, so the eye runs down.\n- **Recognise and browse** (which design do I like?): **cards**. Pictures and mixed content need room.\n\n200 customers with city, balance and last order means a table. Cards would show nine at a time and put every balance in a different place.\n\nOn a phone the same data may become a compact list, because columns don't fit.",
    checklist: ["Compare: table", "Browse by look: cards", "Columns let the eye run down", "Phone may differ"],
    examples: [
      "**Cards win:** a gallery of products for shoppers. **Table wins:** the same products for the person checking stock.",
      "**Sign of a wrong choice:** cards where every card has the same five labels. That is a table wearing a costume.",
    ],
  }),
  open("design", {
    id: "design-dashboard-first",
    topic: "design",
    prompt: "You are designing a dashboard. How do you decide what goes at the top?",
    answer:
      "Start with a question, not with charts: **what does this person decide when they open it?**\n\n1. **What needs action now:** “3 payments failed”.\n2. **Is it going well?** One to three numbers, each with something to compare to: last week, or the target.\n3. **Why?** Details further down, or one tap away.\n\nA number without a comparison isn't information. “₹42,000” means nothing until you add “12% below last Friday”.\n\nLeave out whatever changes nobody's behaviour, even if it looks impressive.",
    checklist: [
      "Starts from a decision",
      "Action first, then status, then detail",
      "Every number has a comparison",
      "Leaves out what changes nothing",
    ],
    examples: [
      "**Shop owner, 9 am:** “7 orders to pack, 2 low on stock.” The yearly revenue chart can wait.",
      "**Test:** for each block, finish “When this changes, I will…”. If you can't, remove it.",
    ],
  }),
  open("design", {
    id: "design-chart-choice",
    topic: "design",
    prompt: "How do you choose between a bar, a line and a pie chart?",
    answer:
      "By the question the chart answers:\n\n- **Which is bigger?** Bars. We compare lengths very well.\n- **How did it change over time?** A line.\n- **What share of the whole?** One stacked bar, or a pie with two or three slices at most. We judge angles poorly.\n- **One number?** Just write it, large.\n\nThen help people read it: put the finding in the title (“Orders doubled in March”), label directly, and remove grid lines that nobody uses.",
    checklist: ["Bars compare", "Lines show time", "Pies only for few parts", "Title states the finding"],
    examples: [
      "**Pie with nine slices:** you end up reading the numbers beside it, so the pie did nothing. Sorted bars answer it at a glance.",
      "**Title:** “Sales by region” makes the reader work. “West sells more than all others together” has done the work.",
    ],
    source: { label: "NN/g: choosing chart types", url: "https://www.nngroup.com/articles/choosing-chart-types/" },
  }),
  open("design", {
    id: "design-misleading-axis",
    topic: "design",
    prompt: "A bar chart starts at 95 instead of 0. Why is that a problem, and is it always wrong?",
    answer:
      "In bars, **length is the value**. Cut off the bottom, and 98 looks twice as high as 96. The picture lies while the numbers are right.\n\nSo bars start at zero. **Lines** may start higher, because people read the slope, not the length. Small changes in a price or a temperature would be flat otherwise. Label the axis clearly.\n\nIf a small difference really matters, chart the **difference** itself.",
    checklist: ["Bar length is the value", "Bars start at zero", "Lines may not", "Alternative: show the difference"],
    examples: [
      "**Real effect:** 96% and 98% uptime, drawn from 95, look like a huge win. From zero they look the same.",
      "**Better way:** uptime as minutes of downtime per month. Now the difference is visible and honest.",
    ],
  }),
  open("design", {
    id: "design-tooltip-content",
    topic: "design",
    prompt: "What belongs in a tooltip, and what should never be in one?",
    answer:
      "A tooltip fits a **short, extra hint**: an icon's name, a shortcut, a full version of cut-off text.\n\nNever put there what people **need to finish the task**: a password rule, a price, an error. Phones have no hover, and the text goes away while people type.\n\nAlso: no buttons or links inside. If it needs those, it's a small panel that opens on click (popover).\n\nShow it on keyboard focus too, and let Escape close it.",
    checklist: ["Short and extra only", "Nothing needed for the task", "No buttons inside", "Works on keyboard"],
    examples: [
      "**Good:** hovering the archive icon shows “Archive  E”.",
      "**Bad:** a “?” that explains which documents to upload. Write it on the page; everyone needs it.",
    ],
    source: { label: "NN/g: tooltip guidelines", url: "https://www.nngroup.com/articles/tooltip-guidelines/" },
  }),
  open("design", {
    id: "design-stacked-dialogs",
    topic: "design",
    prompt: "A dialog opens another dialog, which opens a third. What does that tell you?",
    answer:
      "The task has outgrown the box. People lose track of where they are, and nobody knows what Escape or Back will close.\n\nLook for the reason:\n\n- **It's a flow:** give it a page, with steps.\n- **The second is a small choice:** show it inside the first one.\n- **The second is a confirmation:** drop it and offer Undo.\n\nOne light confirmation over a dialog can be fine, such as “Discard changes?”. As a habit, stacking means the first screen wasn't given enough room.",
    checklist: ["Task has outgrown the dialog", "People lose their place", "Page, inline or Undo", "One light exception"],
    examples: [
      "**Create order → Add customer → Add address.** As a page, the customer form opens in place and the order stays visible.",
      "**Phones:** three stacked sheets leave a tiny strip to work in.",
    ],
  }),
  open("design", {
    id: "design-steps-or-page",
    topic: "design",
    prompt: "When should a long task be split into steps (a wizard), and when should it stay on one page?",
    answer:
      "**Steps** fit when people do it rarely, when answers change what comes next, or when each part needs its own attention.\n\n**One page** fits when people do it often, need to look back and forth, or already know the answers. Steps would only slow them down.\n\nIf you split it:\n\n- Show how many there are and where you are.\n- Going back must never lose anything.\n- One topic for each step.\n- Show everything once before the final press.",
    checklist: ["Rare or branching: steps", "Frequent: one page", "Progress and safe Back", "Review before the end"],
    examples: [
      "**Steps:** opening a business account, once in a lifetime, with different questions for each company type.",
      "**One page:** creating the 40th invoice today. Five steps would be 160 extra presses.",
    ],
    source: { label: "NN/g: wizards", url: "https://www.nngroup.com/articles/wizards/" },
  }),
  open("design", {
    id: "design-permission-ask",
    topic: "design",
    prompt: "An app asks to send notifications the moment it opens. Why does that fail, and when should it ask?",
    answer:
      "At that point people have no reason to say yes, and a **No is hard to undo**: on phones and in browsers they then have to dig through settings.\n\nAsk **at the moment it helps**, right after an action that explains it. Say what they'll get, in your own small message first, and only then open the system's question. If they say “Not now” to yours, you can ask again later.\n\nThe app must still work without it.",
    checklist: ["No reason yet at the start", "No is hard to undo", "Ask in context with a benefit", "Works without it"],
    examples: [
      "**Right moment:** after an order, “Want a message when it ships?”",
      "**Camera:** ask when someone taps “Scan bill”, not on the first screen.",
    ],
    source: { label: "NN/g: permission requests", url: "https://www.nngroup.com/articles/permission-requests/" },
  }),
  open("design", {
    id: "design-defaults",
    topic: "design",
    prompt: "Why is choosing the default one of the strongest design decisions you make?",
    answer:
      "Because **most people never change it**. The default is what your product does for the majority.\n\nA good default is what most people would choose if they thought about it, and it's safe when it's wrong. That makes it a question about ethics too: turning on data sharing by default uses people's inattention against them.\n\nHow to find one: look at what people pick today, choose the option that is easiest to undo, and remember what each person picked last time.",
    checklist: ["Most people keep it", "Right for most and safe", "Can be misused", "Learned from real choices"],
    examples: [
      "**Helpful:** a new invoice starts with today's date, the last currency used, and payment due in 15 days.",
      "**Unfair:** a ticked “Add insurance” box. Under EU consumer rules, extra charges can't rely on a pre-ticked box.",
    ],
    source: { label: "NN/g: the power of defaults", url: "https://www.nngroup.com/articles/the-power-of-defaults/" },
  }),
  open("design", {
    id: "design-alt-text",
    topic: "design",
    prompt: "How do you write the text that describes an image for someone who can't see it (alt text)?",
    answer:
      "Ask: **if the image were missing, what would people lose?** Write that.\n\n- **It carries information:** say the information, not the look.\n- **It is a button:** say what it does.\n- **It's decoration:** leave it empty (`alt=\"\"`), so the screen reader skips it.\n- **It's a chart:** give the finding, and offer the numbers nearby.\n\nSkip “image of”; it's announced already. Leaving the attribute out is different from leaving it empty: then the file name may be read aloud.",
    checklist: ["Says what would be lost", "Button: its action", "Decoration: empty", "Missing is not the same as empty"],
    examples: [
      "**Chart:** not “bar chart”, but “Orders doubled from 40 in January to 82 in March”.",
      "**Same photo, two texts:** in a shop, “Blue cotton shirt with a round collar”. In a team page, “Asha, support lead”.",
    ],
    source: { label: "W3C: alt decision tree", url: "https://www.w3.org/WAI/tutorials/images/decision-tree/" },
  }),
  open("design", {
    id: "design-headings-order",
    topic: "frontend",
    prompt: "Why does it matter whether a title is a real heading or just big, bold text?",
    answer:
      "Sighted people skim a page by its big text. Screen reader users do the same by **jumping from heading to heading**, which only works if they are real ones (`h1`, `h2`, `h3`).\n\nThe levels give the page an outline, like a table of contents. So choose the level by **structure, not by size**, don't skip levels on the way down, and set the size in the styles.\n\nSearch engines and AI tools that read your page use the same outline.",
    checklist: ["People jump by headings", "Must be real elements", "Level by structure, not size", "Styles set the look"],
    examples: [
      "**Check it:** read only the headings of your page, in order. Do they tell you what the page contains?",
      "**Common mistake:** picking `h4` because it looks small enough. Use `h2` and make it small.",
    ],
    source: { label: "W3C: headings", url: "https://www.w3.org/WAI/tutorials/page-structure/headings/" },
  }),
  open("design", {
    id: "design-zoom",
    topic: "frontend",
    prompt: "Someone sets their browser to 200% because their eyes are weak. What usually breaks?",
    answer:
      "- Boxes with a **fixed height** cut off their text.\n- A header that sticks to the top fills half the screen.\n- Side-by-side columns get squeezed instead of stacking.\n- Text set in `px` ignores the person's own font size setting; `rem` follows it.\n\nThe cure is mostly to let things grow: minimum heights instead of fixed ones, and a layout that changes with the space available.\n\n**Fact to use:** WCAG asks that text can be enlarged to 200% without losing content or function.",
    checklist: ["Fixed heights cut text", "Sticky parts take over", "Lets boxes grow", "The 200% rule"],
    examples: [
      "**Try it now:** press Ctrl and + until 200% on something you built. It takes ten seconds.",
      "At 400% on a 1280 px wide screen, the page has the width of a small phone. Good phone layout solves most of it.",
    ],
    source: { label: "W3C: resize text", url: "https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html" },
  }),
  open("design", {
    id: "design-density",
    topic: "design",
    prompt: "One user wants more on the screen, another says it's too crowded. How do you think about it?",
    answer:
      "Both can be right. How much fits (density) depends on **how often someone uses it and what for**.\n\nA person who works in it all day knows every column and wants to see more at once. A person who comes once a month needs space and explanations.\n\nOptions, cheapest first: tighten the spacing but keep the text size; let people hide columns; offer “Compact” and “Comfortable”.\n\nDon't go below a comfortable size for touch, and don't shrink the text to win space.",
    checklist: ["Depends on frequency and task", "Experts want more", "Offers a choice", "Protects text and touch size"],
    examples: [
      "**Email apps** often offer both densities, because the same list serves two kinds of people.",
      "**First step:** cut row padding from 16 to 8 px. Text stays 14 px and many more rows fit.",
    ],
  }),
  open("design", {
    id: "design-elevation",
    topic: "design",
    prompt: "What do shadows tell people, and when do they become noise?",
    answer:
      "A shadow says **“this is above that”** (elevation). It is useful for things that really float: a menu, a dialog, something being dragged.\n\nWhen every card has a shadow, nothing is above anything, and the page looks dirty. For grouping, use **space or a thin line** instead.\n\nKeep two or three levels and give each a meaning. On dark backgrounds shadows hardly show, so raise things with a **lighter surface** or a fine border.",
    checklist: ["Shows what is on top", "For things that float", "Few levels with meaning", "Dark mode uses lighter surfaces"],
    examples: [
      "**Dragging a card:** the shadow grows as it lifts and goes when it lands. Now it carries information.",
      "**Looks more real:** two soft shadows, one tight and one wide, instead of one dark one.",
    ],
    source: { label: "Material Design: elevation", url: "https://m3.material.io/styles/elevation/overview" },
  }),
  open("design", {
    id: "design-nested-radius",
    topic: "design",
    prompt: "A rounded button sits inside a rounded card and the corner looks a bit off. Why?",
    answer:
      "Both use the same corner radius, so the gap between the two curves is wider at the corner than along the sides.\n\nFor curves that run parallel: **inner radius = outer radius − padding**. Card 16 px with 8 px padding gives an inner corner of 8 px.\n\nIf the result is zero or less, the padding is large enough that the eye doesn't link the two corners, and any small radius works.\n\nIt's a tiny thing that people feel rather than notice, which is what polish mostly is.",
    checklist: [
      "Same radius, uneven gap",
      "Inner is outer minus padding",
      "Doesn't matter with big padding",
      "Felt, not noticed",
    ],
    examples: [
      "**Search bar:** outer 12, padding 4, so the button inside gets 8.",
      "**In code:** `border-radius: calc(var(--radius) - var(--padding))` keeps it right when either one changes.",
    ],
  }),
  open("design", {
    id: "design-optical-alignment",
    topic: "design",
    prompt: "A play icon is exactly centred in its circle, yet it looks too far left. What is going on?",
    answer:
      "The computer centres the **box** around the triangle. Your eye centres its **weight**, and most of a triangle's weight sits at its flat side.\n\nSo you move it a little to the right until it *looks* centred (optical alignment). The same goes for text beside an icon, round shapes that must be slightly larger than squares to look equal, and capital letters in a button.\n\nMeasure first, then trust your eye. When they disagree, the eye wins, because people don't bring rulers.",
    checklist: ["Box centre is not visual centre", "Shift towards the point", "Other cases exist", "The eye decides"],
    examples: [
      "**Fix:** move the triangle by about one twelfth of the circle's width, then judge from a distance.",
      "**Button with an icon:** 12 px on the icon side and 16 px on the text side often looks more even than 16 and 16.",
    ],
  }),
  open("design", {
    id: "design-long-text",
    topic: "design",
    prompt: "Your design has “Asha Rao” as the customer name. The real data has 48 letters. What do you decide?",
    answer:
      "Decide it **before** it happens, for every piece of text that comes from people:\n\n- **Wrap** when the whole text matters: addresses, product names on an invoice.\n- **Cut with …** (truncate) when a glance is enough, and give a way to see it all.\n- **Cut in the middle** when the end matters: `report-…-2027.pdf`.\n\nThen test the extremes: a very long name, one letter, nothing at all, and a long word with no spaces.",
    checklist: ["Decides per field", "Wrap when it all matters", "Cut only with a way to see it", "Tests extremes"],
    examples: [
      "**Never cut:** an amount. `₹1,24…` is worse than a small font.",
      "**Classic bug:** the name pushes the Pay button off the screen. In a flex row, the text needs `min-width: 0` before it can shrink.",
    ],
  }),
  open("design", {
    id: "design-relative-time",
    topic: "design",
    prompt: "When is “2 hours ago” better than “14:32, 25 December”, and when is it worse?",
    answer:
      "**“2 hours ago”** answers “is this fresh?”. Good for messages, activity and sync.\n\n**An exact date** answers “when exactly?”. Needed for invoices, bookings, logs and anything legal, or when people compare entries.\n\nOften use both: relative in the list, exact on hover or in the detail. After about a week switch to a date; nobody can work out “37 days ago”.\n\nWatch the details: time zones, and a label that never updates while the page stays open.",
    checklist: ["Relative: freshness", "Exact: records and comparing", "Both together", "Time zone or switching point"],
    examples: [
      "**Booking:** “in 3 days” isn't enough to catch a train. “Mon 28 Dec, 09:15 IST” is.",
      "**Stale label:** a tab left open since morning still says “just now”. Update it, or show the time.",
    ],
  }),
  open("design", {
    id: "design-offline",
    topic: "design",
    prompt: "The internet drops while someone is working in your app. What should happen?",
    answer:
      "Their work must never be lost, and they should know what still works.\n\n- **Keep what they typed,** on the device, and send it when the connection returns.\n- **Say it calmly,** in one place: “You're offline. Changes are saved here.” Not a dialog.\n- **Show the old data,** with its age: “From 10:20”.\n- **Block only what truly needs the internet,** such as a payment, and say why.\n- When back: send, confirm once, and handle the case where someone else changed the same thing.",
    checklist: ["Work is kept", "Quiet clear message", "Old data with its age", "Handles return and conflicts"],
    examples: [
      "**Delivery driver in a basement:** taps “Delivered”, sees “Will send when you're online”, and carries on.",
      "**Weak signal is worse than none:** requests hang for 30 seconds. Give up sooner and treat it as offline.",
    ],
  }),
  open("design", {
    id: "design-page-404",
    topic: "design",
    prompt: "Someone opens an old link and the page is gone. What makes that screen useful?",
    answer:
      "- **Say what happened** in plain words: “This invoice doesn't exist any more, or you don't have access.”\n- **Don't blame them.**\n- **Give the likely next step:** the list it belonged to, or a search. “Home” is the weakest offer.\n- **Keep the normal menu,** so they aren't stranded.\n\nBetter than a good error page is not needing it: forward old addresses to the new ones (redirect), and look at which missing pages people ask for most.",
    checklist: ["Plain reason", "No blame", "A useful next step", "Redirects prevent it"],
    examples: [
      "**Deleted order:** “Order 1042 was deleted on 3 May” with “See all orders” beats a funny drawing and “404”.",
      "**Privacy:** for someone else's order, say the same as for one that doesn't exist. Otherwise you confirm that it does.",
    ],
  }),
  open("design", {
    id: "design-ui-voice",
    topic: "design",
    prompt: "How should an app “speak”, and does it change between a success and an error?",
    answer:
      "The **personality stays the same**; the **tone changes with the moment**.\n\n- **Success:** can be warm, and short.\n- **Error or money:** calm and exact. No jokes; the person may be worried.\n- **Routine labels:** nearly invisible.\n\nUseful rules: use words your users use, talk to them as “you”, put the important word first, and cut anything they would skip.\n\nA test: read it aloud. If you wouldn't say it to someone at a desk, rewrite it.",
    checklist: ["Voice stays, tone changes", "Calm in errors", "Users' own words", "Read it aloud"],
    examples: [
      "**Too cute:** “Oopsie! Our hamsters are tired” after a failed payment. They want to know if they were charged.",
      "**Better:** “The payment didn't go through. You weren't charged. Try again or use another card.”",
    ],
    source: { label: "NN/g: tone of voice", url: "https://www.nngroup.com/articles/tone-of-voice-dimensions/" },
  }),
  open("design", {
    id: "design-giving-critique",
    topic: "design",
    prompt: "A teammate shows you a design. How do you give feedback that helps, instead of “I don't like it”?",
    answer:
      "Ask first: **what is it for, and what kind of feedback do you want now?** Colour comments on a rough flow waste everyone's time.\n\nThen tie each point to the goal: **what I see → what it may cause → a question or idea.**\n\n“The total is below the fold, so people may not trust the price. Could it stay visible?”\n\nSay what works and why, so it survives the next round. Leave the solution to them; you bring the problem. And separate taste from trouble: “just my taste” is a fair label.",
    checklist: ["Asks goal and stage", "Observation, effect, idea", "Says what works", "Labels taste as taste"],
    examples: [
      "**Weak:** “Too busy.” **Useful:** “Three things compete at the top. Which one must they see first?”",
      "**Receiving it:** write it down, ask “what made you think that?”, and decide later. You don't have to defend it on the spot.",
    ],
    source: { label: "NN/g: design critiques", url: "https://www.nngroup.com/articles/design-critiques/" },
  }),
  open("design", {
    id: "design-study-a-product",
    topic: "design",
    prompt: "How do you learn from a product you admire, without just copying it?",
    answer:
      "Copying gives you the look. Studying gives you the **reasons**.\n\n1. Pick **one flow**, not the whole product.\n2. Write down every step, state and wait.\n3. For each choice ask: what problem does it solve? What did they give up?\n4. Slow the motion down and note the times and curves.\n5. Ask what is different for **your** users.\n6. Rebuild one small part. You'll find the decisions you didn't see.\n\nBorrow the principle and leave the surface.",
    checklist: ["One flow", "Asks why and at what cost", "Compares with own users", "Rebuilds a small part"],
    examples: [
      "**Principle:** a tool feels fast because it changes the screen before the server answers. You can use that; its purple isn't the reason.",
      "**Trap:** a famous app hides its labels. Its users come every day; yours come once a month.",
    ],
  }),
  open("design", {
    id: "design-prototype-fidelity",
    topic: "design",
    prompt: "When is a rough sketch better than a polished prototype?",
    answer:
      "Match how finished it looks (fidelity) to **the question you have**.\n\n- **“Is this the right idea?”** A sketch. People criticise freely, because it's clearly unfinished, and you can drop it without regret.\n- **“Can they find their way?”** Clickable grey screens.\n- **“Does it feel right?”** Real code. Motion, speed and typing can't be judged in a picture.\n\nPolish too early and people discuss the colours, while you grow attached to it. Building in code is quick with AI now, so say out loud that it's a **throwaway**.",
    checklist: [
      "Fidelity follows the question",
      "Rough invites honest criticism",
      "Feel needs real code",
      "Danger of early polish",
    ],
    examples: [
      "**Drag and drop:** five static screens won't tell you if it feels heavy. A small demo with fake data will, in an hour.",
      "**Warning sign:** the meeting about “should we build it” turns into one about button colours.",
    ],
  }),
  open("design", {
    id: "design-design-qa",
    topic: "design",
    prompt: "The feature is built, but it feels different from the design. How do you check it properly?",
    answer:
      "Compare in layers, big to small, or you'll fix pixels on a broken layout:\n\n1. **Flow:** does every path work, including Back and Escape?\n2. **States:** loading, empty, error, long text, one item, 500 items.\n3. **Layout:** spacing and alignment at three widths, including awkward ones.\n4. **Type and colour:** from the shared values, in both themes.\n5. **Feel:** hover, press, focus, motion.\n\nUse real data. Write down each difference with a picture, and decide which matter. Sometimes the build is right and the design should change.",
    checklist: ["Big things before pixels", "All states", "Real data and several widths", "The design may be what changes"],
    examples: [
      "**Overlay trick:** put the design at 50% opacity over the running page. Shifts show immediately.",
      "**Usual cause:** a heading's line height. Four pixels there move everything below.",
    ],
  }),
  open("design", {
    id: "design-accordion",
    topic: "design",
    prompt: "Questions and answers on a page are folded, and people open one at a time. When does folding help, and when does it hurt?",
    answer:
      "It helps when people need **one or two of many** parts: they see all the titles at once and open what they want.\n\nIt hurts when most people need most of it. Then folding turns reading into clicking. It also hides things from someone scanning.\n\nIf you fold:\n\n- Titles must say enough to choose without opening.\n- **Don't close one when another opens;** people compare, and the page jumps.\n- The whole row can be pressed, with a real button inside for keyboards.",
    checklist: ["Helps when few parts are needed", "Hurts when most are needed", "Clear titles", "Several can stay open"],
    examples: [
      "**Good:** 20 help questions, and you have one.",
      "**Bad:** delivery cost folded under “More information”. That's what everyone came to check.",
    ],
    source: { label: "NN/g: accordions", url: "https://www.nngroup.com/articles/accordions-on-desktop/" },
  }),
  open("design", {
    id: "design-focus-dialog",
    topic: "frontend",
    prompt: "A dialog opens. Where should the keyboard focus go, and where does it go when it closes?",
    answer:
      "- **On open:** into the dialog, usually to the first field or the least risky button. In a long text, to the title.\n- **While open:** Tab stays inside, and the page behind can't be reached.\n- **Escape** closes it.\n- **On close:** back to the **button that opened it**. If that's gone, to the next sensible place.\n\nWithout this, someone with a keyboard is typing into a page they can't see. The browser's own `<dialog>` with `showModal()` does most of it for you.",
    checklist: ["Focus moves in", "Stays inside", "Escape closes", "Returns to the opener"],
    examples: [
      "**After a delete:** the row and its button are gone, so move focus to the next row or the list's title.",
      "**Test:** open and close it using only Tab, Enter and Escape. You should end where you started.",
    ],
    source: { label: "W3C: modal dialog pattern", url: "https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/" },
  }),
  open("design", {
    id: "design-enter-exit-move",
    topic: "motion",
    prompt: "How do you choose the easing for something that enters, something that leaves, and something that moves across the screen?",
    answer:
      "- **Enters:** ease-out. It answers at once and lands softly.\n- **Leaves:** quick, and shorter than the entrance. Ease-out also works here; the person has already moved on.\n- **Moves while visible:** ease-in-out. Real things pick up speed and then slow down.\n- **Follows a finger, or can be interrupted:** a spring, because it keeps its speed.\n- **Runs for ever or shows progress:** linear.\n\nThe built-in curves are quite weak. A stronger custom curve makes the same duration feel snappier.",
    checklist: ["Enter: ease-out", "Exit is shorter", "On-screen move: ease-in-out", "Gesture: spring", "Constant: linear"],
    examples: [
      "**Strong ease-out:** `cubic-bezier(0.23, 1, 0.32, 1)` compared with plain `ease-out`. Try both at 200 ms.",
      "**Spinner:** with ease-in-out it seems to stumble once per turn. Linear is smooth.",
    ],
    source: { label: "web.dev: choosing the right easing", url: "https://web.dev/articles/choosing-the-right-easing" },
  }),
  open("design", {
    id: "design-spring-or-curve",
    topic: "motion",
    prompt: "What does a spring give you that a fixed curve and duration can't?",
    answer:
      "A curve plays a film from start to end. A spring **works out the next frame from where the thing is and how fast it is going**.\n\nSo when someone changes their mind halfway, a spring turns around smoothly from its current speed. A film has to stop and start again, which you feel as a jerk.\n\nUse springs for dragging, throwing, toggles and anything people can interrupt. Curves are simpler and enough for a fade or a tooltip.\n\nKeep bounce low in work tools. A bouncing dialog gets tiresome quickly.",
    checklist: [
      "Calculated from position and speed",
      "Smooth when interrupted",
      "Good for gestures",
      "Little bounce in work tools",
    ],
    examples: [
      "**Test:** open and close a side panel quickly five times. If it jumps, it isn't interruptible.",
      "**Starting point:** no bounce for panels, a touch of it for something the person threw.",
    ],
    source: { label: "Motion: spring transitions", url: "https://motion.dev/docs/react-transitions" },
  }),
  open("design", {
    id: "design-why-transform",
    topic: "motion",
    prompt: "Why is moving something with `transform` smoother than changing its `left` or `width`?",
    answer:
      "To draw a frame, the browser may have to do up to three jobs: **work out positions (layout), draw the pixels (paint), put the layers together (composite)**.\n\nChanging `width` or `left` starts at the first job, for everything around it, up to 60 times a second. `transform` and `opacity` usually need only the last one, which the graphics chip (GPU) can do.\n\nThe main thread stays free, so it can keep moving while your code is busy. Keep `will-change` for real problems; every extra layer costs memory.",
    checklist: [
      "Layout, paint, composite",
      "Width restarts at layout",
      "Transform and opacity skip ahead",
      "Doesn't block the main thread",
    ],
    examples: [
      "**Progress bar:** animate `transform: scaleX(0.6)` from the left edge instead of `width: 60%`.",
      "**Side effect:** scaling also stretches text and rounded corners. Scale the background, not the box with the text.",
    ],
    source: { label: "web.dev: high-performance animations", url: "https://web.dev/articles/animations-guide" },
  }),
  open("design", {
    id: "design-animate-height",
    topic: "motion",
    prompt: "A folded section should open smoothly. Why is that hard on the web, and what are your options?",
    answer:
      "The browser couldn't animate from `0` to `auto`, because `auto` isn't a number until the content is measured. And animating height moves everything below it, on every frame.\n\nOptions:\n\n- **Grid trick:** animate `grid-template-rows` from `0fr` to `1fr`. No measuring.\n- **New CSS** (`interpolate-size`): works in some browsers, others just jump open.\n- **A library** that measures and handles interruption.\n- **No height motion:** open at once, fade the content in. Often enough.\n\nKeep it short, around 200 ms, because people wait to read.",
    checklist: ["auto is not a number", "Height moves what is below", "At least two options", "Short, or skip it"],
    examples: [
      "**Long content:** 2,000 px in 200 ms is a blur. Just open it and fade.",
      "**Forgotten detail:** folded content must also leave the Tab order, or the focus disappears into nothing.",
    ],
    source: { label: "MDN: interpolate-size", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/interpolate-size" },
  }),
  open("design", {
    id: "design-stagger-amount",
    topic: "motion",
    prompt: "Items in a list appear one after another. How much delay is right, and when should you not do it?",
    answer:
      "Small: about **20–50 ms** between items, and cap the total. Twenty items at 80 ms means the last one waits over a second and a half.\n\nIt works the first time, when it guides the eye through a small group. It hurts when:\n\n- people see that list many times a day,\n- it's a long list, or results of a search,\n- the items can't be pressed until they've landed.\n\nStagger only the first six or so, and bring the rest in together.",
    checklist: ["20 to 50 ms", "Total is capped", "Not for frequent or long lists", "Never blocks pressing"],
    examples: [
      "**Good:** four pricing cards on a landing page.",
      "**Bad:** search results that dance in after each letter. The person is reading, not watching.",
    ],
  }),
  open("design", {
    id: "design-hover-motion",
    topic: "motion",
    prompt: "What makes a hover effect feel good rather than annoying?",
    answer:
      "- **Fast in, a bit slower out:** about 100–150 ms in. The pointer is already there.\n- **Small:** a change of background or 1–2 px. A big scale makes neighbours feel crowded.\n- **The target stays still.** If the card moves away from the pointer, it flickers between hover and not.\n- **It means something:** “you can press this”. Things you can't press shouldn't react.\n- **Only on devices that hover.**\n\nA pointer crosses many things on its way. Each one shouting is what makes a page feel nervous.",
    checklist: ["About 100 to 150 ms", "Small change", "Target stays under the pointer", "Only on pressable things"],
    examples: [
      "**Flicker fix:** put the hover on a still parent and move the child inside it.",
      "**Dense table:** change the row's background with no transition. When scanning quickly, instant feels sharper.",
    ],
  }),
  open("design", {
    id: "design-scroll-motion",
    topic: "motion",
    prompt: "A site makes content move and fade as you scroll. When does it help, and what are the risks?",
    answer:
      "It helps when the movement **explains** something: a product turning around, a chart being built step by step.\n\nRisks:\n\n- **Text fades in late,** so fast scrollers see blank areas.\n- **Taking over the scroll** (scroll-jacking) breaks people's sense of control.\n- **Big movement can make people feel ill.** Respect reduced motion.\n- **The second visit:** what charmed once now delays.\n\nRules: tie it to the scroll, keep it light, show main text without waiting, and never change the scroll speed.",
    checklist: ["Must explain something", "Don't hide text", "Don't take over scrolling", "Reduced motion"],
    examples: [
      "**CSS can do it now:** `animation-timeline: view()` follows the scroll without JavaScript in browsers that support it.",
      "**Quick check:** scroll to the bottom in one second. Do you see content or empty boxes?",
    ],
    source: { label: "MDN: scroll-driven animations", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations" },
  }),
  open("design", {
    id: "design-toast-motion",
    topic: "motion",
    prompt: "Describe how a small “Saved” message (toast) should appear, wait and leave.",
    answer:
      "- **In:** slides a short way from the edge it belongs to, with a fade, about 200–300 ms, ease-out.\n- **Wait:** long enough to read, about 4 seconds for a few words, longer with an Undo. **Stop the clock** on hover or focus.\n- **Out:** the same way it came, faster.\n- **Several at once:** existing ones move up smoothly, the newest is nearest to the edge.\n- **Swipe** to dismiss, following the finger.\n\nIt must not cover what people press next, and screen readers should announce it without moving the focus.",
    checklist: [
      "Enters from its edge",
      "Readable time, pauses on hover",
      "Leaves faster the same way",
      "Handles several",
      "Announced to screen readers",
    ],
    examples: [
      "**Undo:** “Deleted. Undo” needs around 8 seconds. Four is over before people understand what happened.",
      "**Interrupted:** when a second one arrives mid-way, a transition adjusts; a fixed keyframe animation restarts and jumps.",
    ],
  }),
  open("design", {
    id: "design-swipe-dismiss",
    topic: "motion",
    prompt: "Someone flicks a sheet downwards to close it. How do you decide whether to close it or let it snap back?",
    answer:
      "Look at **distance and speed**, not just distance.\n\n- Dragged past about a third or half: close.\n- **Flicked fast,** even for 40 px: close. The intention was clear.\n- Otherwise: snap back with a spring.\n\nMake it feel physical: it follows the finger exactly, carries on with the finger's speed when let go, and resists when pulled the wrong way.\n\nAlso offer a visible close button, since not everyone can or knows how to swipe.",
    checklist: ["Distance and speed", "Fast flick closes", "Follows the finger and keeps speed", "A visible button too"],
    examples: [
      "**Feels broken:** a quick flick that snaps back because it was 10 px short.",
      "**Conflict:** the sheet has a list inside. Close only when that list is already at the top; otherwise scroll it.",
    ],
  }),
  open("design", {
    id: "design-review-motion",
    topic: "motion",
    prompt: "An animation feels “off”, but you can't say why. How do you find the cause?",
    answer:
      "Slow it down. At **10% speed** in the browser's animation tools, mistakes become visible.\n\nThen check in order:\n\n1. **Origin:** does it come from the thing that was pressed?\n2. **Easing:** does it start quickly enough?\n3. **Duration:** halve it. Better?\n4. **Together:** do the parts that belong together move at the same time?\n5. **Jumps** at the start or end, often from layout.\n6. **Dropped frames** on a slower device.\n\nLook again the next day. Fresh eyes catch what an hour of tweaking hides.",
    checklist: ["Slow motion", "Origin, easing, duration", "Parts in step", "Jumps or dropped frames"],
    examples: [
      "**Typical find:** the menu scales from its centre, not from its button. One line of `transform-origin` fixes it.",
      "**Useful words:** “it lands too hard” (easing), “it lags” (slow start or delay), “it stutters” (dropped frames).",
    ],
    source: { label: "Chrome DevTools: animations", url: "https://developer.chrome.com/docs/devtools/css/animations" },
  }),
  open("design", {
    id: "design-success-moment",
    topic: "motion",
    prompt: "When should an app celebrate, with confetti for example?",
    answer:
      "When something is **rare and matters to the person**: the first sale, a finished course, a goal reached. Celebrate their success, not yours.\n\nA daily action needs only a quiet tick. Joy wears out: the tenth confetti is a delay.\n\nWhen you do it:\n\n- Keep it under a couple of seconds and never block the next step.\n- Say what they achieved.\n- Honour reduced motion.\n- Never after something sad or costly, such as a big payment.",
    checklist: ["Rare and meaningful to them", "Quiet for daily things", "Doesn't block", "Reduced motion or wrong moments"],
    examples: [
      "**Right:** “Your first order!” once, in the life of a shop.",
      "**Wrong:** confetti after filing a tax payment. A calm “Paid. Receipt sent” is what they want.",
    ],
  }),
  open("design", {
    id: "design-ai-chat-or-button",
    topic: "ai",
    prompt: "A product adds AI by putting a chat box in the corner. When is a button the better design?",
    answer:
      "A chat box asks people to **know what to ask and to write it well**. Many just look at the empty field.\n\nA **button in the right place** does it for them: “Summarise this thread”, “Suggest a reply”. It knows the context, the result can be tested, and it takes one press.\n\nChat fits open questions, going back and forth, and jobs you can't list in advance.\n\nOften the best mix: a button for the three common jobs, then a small field to adjust: “shorter”, “more formal”.",
    checklist: ["Chat needs people to know what to ask", "Button uses context", "Chat for open tasks", "Mix of both"],
    examples: [
      "**Order page:** “Write a message about the delay” beats a chat where people first explain which order they mean.",
      "**Empty box help:** if you do use chat, show three real examples that fit the current page.",
    ],
    source: { label: "NN/g: prompt controls in AI interfaces", url: "https://www.nngroup.com/articles/prompt-controls-genai/" },
  }),
  open("design", {
    id: "design-ai-approve-actions",
    topic: "ai",
    prompt: "An AI assistant can send emails and change orders for people. How should it ask for permission?",
    answer:
      "Match the asking to the **harm and how easily it can be undone**.\n\n- **Reading and drafting:** just do it.\n- **Easy to undo** (a label): do it, show it, offer Undo.\n- **Hard to undo or seen by others** (send, pay, delete): show **exactly** what will happen and wait for a yes.\n\nShow the real content, not “Send email?”. Avoid asking for everything: people soon press Yes without reading.\n\nKeep a list of what it did, and a Stop that works immediately.",
    checklist: ["Risk decides", "Shows the exact action", "Too many questions make people blind", "History and stop"],
    examples: [
      "**Good request:** “Send this to 42 customers?” with the text, and the list one tap away.",
      "**Middle way:** “Always allow for labels” lowers the noise and keeps the question for payments.",
    ],
  }),
  open("design", {
    id: "design-ai-suggestion-inline",
    topic: "ai",
    prompt: "AI suggests a change in someone's text. How do you show it so that they stay in control?",
    answer:
      "- **Show the difference,** not only the new text: what goes, what comes.\n- **Nothing changes until they accept,** and they can accept **parts** of it.\n- **The original is one step away,** even after accepting.\n- **Say why,** in a few words, if it isn't obvious.\n- **Stay out of the way:** typing on dismisses it.\n\nPeople should be able to judge it faster than writing it themselves. If checking takes longer, the feature costs more than it gives.",
    checklist: ["Shows the difference", "Accept is explicit and partial", "Original recoverable", "Fast to judge"],
    examples: [
      "**While typing:** grey text ahead of the cursor. Tab takes it, any other key ignores it.",
      "**Long rewrite:** one “Accept all” for 12 changes means nobody reads them. Let people go one by one.",
    ],
  }),
  open("design", {
    id: "design-ai-first-use",
    topic: "ai",
    prompt: "How do you tell people what an AI feature can and can't do, without a long explanation?",
    answer:
      "Through the design itself:\n\n- **Examples to press,** taken from their own data: “Which customers haven't ordered in 60 days?”\n- **Say the limits where they matter:** “I can read your orders, but I can't change them.”\n- **Fail usefully:** when it can't, say what it can do instead.\n- **Honest name:** “Draft a reply”, not “Smart Magic”.\n\nPeople adjust their trust from the first few tries. One confident wrong answer early on costs more than a modest promise.",
    checklist: ["Pressable real examples", "Limits at the right place", "Useful failure", "Trust is set early"],
    examples: [
      "**Better than a disclaimer:** “Based on 214 orders since March” tells people exactly what it knows.",
      "**Failing well:** “I don't have delivery data. I can show late payments instead.”",
    ],
  }),
];
