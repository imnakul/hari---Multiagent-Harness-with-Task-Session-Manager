import type { LearnQuestion } from "../../types";
import { term } from "../build";

/** How and why things work, with the examples beside each answer. */
export const DEEPER_UI_TERMS: LearnQuestion[] = [
  term({
    id: "cubic-bezier",
    topic: "motion",
    say: "I want to decide myself how fast it starts and how gently it stops.",
    term: "Easing curve (cubic-bezier)",
    ask: "“Use one custom curve for everything that enters: `cubic-bezier(0.23, 1, 0.32, 1)`.”",
    answer:
      "A curve that describes speed over the course of a motion, set with four numbers. The built-in ones are mild; your own gives the product a recognisable feel. Keep two or three, not one for each component.",
    examples: [
      "**Reading it:** steep at the start means quick, flat at the end means a soft landing.",
      "**Try it:** in the browser's tools, click the small curve icon beside a transition and drag the handles.",
    ],
    source: { label: "MDN: easing functions", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/easing-function" },
  }),
  term({
    id: "overshoot",
    topic: "motion",
    say: "It should go slightly too far and then settle back.",
    term: "Overshoot",
    ask: "“Give the badge a small overshoot, about 5%, and none on the dialog.”",
    answer:
      "The motion passes its target and returns. It adds energy, and suits small, playful things or something a person threw. On large or serious things it soon gets tiring.",
    examples: [
      "A like button that grows to 110% and settles at 100% feels alive.",
      "**Wrong place:** a payment dialog that bounces. The mood doesn't fit the moment.",
    ],
  }),
  term({
    id: "damping",
    topic: "motion",
    say: "It keeps wobbling. Make it calm down sooner.",
    term: "Damping",
    ask: "“Raise the damping until the sheet settles without a bounce.”",
    answer:
      "Damping is the brake of a spring. Low: it swings for a long time. High: it arrives calmly without swinging. It's the setting to reach for first when a spring feels nervous.",
    examples: [
      "**Picture it:** a door with a good closer shuts softly. Without one, it swings back and forth.",
      "Some libraries let you set `bounce` instead: 0 means no swinging at all.",
    ],
    source: { label: "Motion: transitions", url: "https://motion.dev/docs/react-transitions" },
  }),
  term({
    id: "stiffness",
    topic: "motion",
    say: "The spring feels lazy. It should pull harder.",
    term: "Stiffness",
    ask: "“Increase the stiffness on the toggle so that it snaps over.”",
    answer:
      "Stiffness is how strongly a spring pulls towards its target. Higher means quicker and tighter. Raise it alone and it starts to swing, so damping usually goes up with it.",
    examples: [
      "**High:** a toggle or a small button. **Lower:** a large sheet that should feel heavy.",
      "**Weight (mass)** is the third setting. Leave it at 1 and adjust the other two.",
    ],
  }),
  term({
    id: "parallax",
    topic: "motion",
    say: "The background moves more slowly than the front when I scroll.",
    term: "Parallax",
    ask: "“Keep the parallax under 20 px and switch it off for reduced motion.”",
    answer:
      "Layers move at different speeds, which gives a feeling of depth: far things seem slower. Use it lightly and rarely. Strong parallax can make people feel dizzy and makes text harder to read.",
    examples: [
      "From a train window, trees rush past while mountains hardly move.",
      "**Safe use:** a picture behind a title, not the text itself.",
    ],
    source: { label: "W3C: animation from interactions", url: "https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html" },
  }),
  term({
    id: "scroll-driven",
    topic: "motion",
    say: "The progress bar should fill as I scroll down the page.",
    term: "Scroll-driven animation",
    ask: "“Tie it to the scroll position, not to a timer.”",
    answer:
      "The scroll position controls the motion instead of time. Scroll back and it runs backwards. Different from something that **starts** when it comes into view and then plays by itself.",
    examples: [
      "A reading bar at the top of an article is the simplest case.",
      "**In code:** `animation-timeline: scroll()` does it without JavaScript where the browser supports it.",
    ],
    source: { label: "MDN: scroll-driven animations", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations" },
  }),
  term({
    id: "flip",
    topic: "motion",
    say: "When I remove one, the others should glide into place, not jump.",
    term: "Layout animation (FLIP)",
    ask: "“Animate the layout change, so the rest closes the gap in 200 ms.”",
    answer:
      "The page changes at once, then each item is moved back to where it was and slides to its new place. FLIP stands for First, Last, Invert, Play. It looks like the layout moves, but only `transform` does, so it stays smooth.",
    examples: [
      "Deleting a card in a grid: the others move up and people see what happened.",
      "**In Motion for React:** the `layout` property does the measuring for you.",
    ],
    source: { label: "Motion: layout animations", url: "https://motion.dev/docs/react-layout-animations" },
  }),
  term({
    id: "exit-animation",
    topic: "motion",
    say: "It appears nicely, but when I close it, it's just gone.",
    term: "Exit animation",
    ask: "“Add an exit: fade and move down 8 px, in 120 ms.”",
    answer:
      "How something leaves. It tells people where it went. Make it shorter and quieter than the entrance, because their attention has moved on. In React it needs help: the element has to stay until the motion is over.",
    examples: [
      "A toast leaves by the edge it came from.",
      "**In code:** `AnimatePresence` in Motion keeps the element until its `exit` has played.",
    ],
    source: { label: "Motion: AnimatePresence", url: "https://motion.dev/docs/react-animate-presence" },
  }),
  term({
    id: "shimmer",
    topic: "motion",
    say: "The grey loading boxes have a light moving across them.",
    term: "Shimmer",
    ask: "“Add a slow shimmer to the skeleton, and none for reduced motion.”",
    answer:
      "A soft band of light that passes over a skeleton and says “still working”. Keep it slow and pale. Let one light pass across all the boxes together; if each has its own, it looks restless.",
    examples: [
      "**Too much:** 30 rows flashing at different times.",
      "**Alternative:** a gentle change in opacity (pulse), which is lighter to draw.",
    ],
  }),
  term({
    id: "compositing",
    topic: "motion",
    say: "It stutters when the page is busy, though it's only a fade.",
    term: "Compositing (GPU layer)",
    ask: "“Only animate transform and opacity, so it can run on the compositor.”",
    answer:
      "The last step of drawing: finished layers are put together, usually by the graphics chip. Changes that need only this step stay smooth, even while JavaScript is busy. Changing size or position makes the browser do the earlier steps again.",
    examples: [
      "Moving a sheet of tracing paper is quick. Redrawing what's on it isn't.",
      "**Careful:** every layer needs memory. Hundreds of them make a phone slower, not faster.",
    ],
    source: { label: "web.dev: animations guide", url: "https://web.dev/articles/animations-guide" },
  }),
  term({
    id: "motion-tokens",
    topic: "motion",
    say: "Every menu in our app opens at a slightly different speed.",
    term: "Motion tokens",
    ask: "“Let's have three durations and two curves, and use only those.”",
    answer:
      "Named, shared values for time and easing, as you have for colours. The product feels like one thing, and you can tune it in one place. Name them by use: `quick`, `panel`, `enter`.",
    examples: [
      "`--duration-quick: 120ms; --duration-panel: 280ms; --ease-enter: cubic-bezier(0.23, 1, 0.32, 1)`.",
      "**Bonus:** reduced motion can be handled in the same place.",
    ],
    source: { label: "Material Design: easing and duration", url: "https://m3.material.io/styles/motion/easing-and-duration/tokens-specs" },
  }),
  term({
    id: "haptics",
    topic: "motion",
    say: "The phone should give a tiny tick when the item snaps into place.",
    term: "Haptic feedback",
    ask: "“Add a light haptic when a dragged row passes its neighbour.”",
    answer:
      "A small vibration that confirms something through touch. It must come at exactly the same moment as what people see. Use it for snapping, picking up and success or failure, not for every tap.",
    examples: [
      "The time wheel on a phone: one tick for every number.",
      "**Rule:** leave it out and the app must still make sense, since people can switch it off.",
    ],
    source: { label: "Apple: playing haptics", url: "https://developer.apple.com/design/human-interface-guidelines/playing-haptics" },
  }),
  term({
    id: "snap-points",
    topic: "motion",
    say: "When I let go, it should stop at half or full height, not anywhere.",
    term: "Snap points",
    ask: "“Give the sheet two snap points: 50% and 92%.”",
    answer:
      "Fixed places where something comes to rest after a drag or scroll. Which one is chosen should depend on speed as well: a quick flick goes to the next one, even from far away.",
    examples: [
      "A map app: the sheet rests low, in the middle or at the top.",
      "**In CSS:** `scroll-snap-type: x mandatory` makes a row of cards stop cleanly.",
    ],
    source: { label: "MDN: scroll snap", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll_snap" },
  }),
  term({
    id: "drag-threshold",
    topic: "motion",
    say: "I only wanted to tap, but it started dragging.",
    term: "Drag threshold",
    ask: "“Start dragging after 5 px, and until then treat it as a tap.”",
    answer:
      "The small distance a finger may move before it counts as dragging. Fingers are never quite still. Too small and taps get lost; too large and the drag feels late.",
    examples: [
      "Typical values are a few pixels for a mouse, somewhat more for a finger.",
      "**Related:** inside a scrolling list, people often press and hold first, so the app knows they don't mean to scroll.",
    ],
  }),
  term({
    id: "tween",
    topic: "motion",
    say: "It just goes from A to B in a fixed time.",
    term: "Tween",
    ask: "“A 200 ms tween is enough here; it doesn't need a spring.”",
    answer:
      "Short for “in-between”: the computer works out all the steps between a start and an end over a set time. Opposite of a spring, which has no fixed time. Fine for fades and colours, weaker for things people can grab.",
    examples: [
      "The word comes from hand-drawn film: one artist drew the key poses, others drew the in-betweens.",
      "**In code:** a CSS `transition: opacity 200ms` is a tween.",
    ],
  }),
  term({
    id: "clip-reveal",
    topic: "motion",
    say: "The picture should be uncovered from left to right, as if a curtain opens.",
    term: "Clip-path reveal",
    ask: "“Reveal it with a clip-path from the left, 600 ms, once.”",
    answer:
      "The element is already there in full size; a mask shows more and more of it. Nothing gets stretched and nothing around it moves, which is the difference from animating its width.",
    examples: [
      "**In code:** `clip-path: inset(0 100% 0 0)` becomes `inset(0 0 0 0)`.",
      "**Good use:** a before-and-after slider, or the active mark of tabs with the text changing colour.",
    ],
    source: { label: "MDN: clip-path", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/clip-path" },
  }),
  term({
    id: "anticipation",
    topic: "motion",
    say: "Just before it flies off, it should pull back a little.",
    term: "Anticipation",
    ask: "“Add a slight anticipation before the card is sent.”",
    answer:
      "A small movement the opposite way that prepares the eye for the main one. It comes from cartoon film. In interfaces it's seldom useful, because it delays the answer to a press. Keep it for stories and special moments.",
    examples: [
      "A character bends its knees before a jump.",
      "**In an app:** a paper plane dips back, then flies off, when a big campaign goes out. Not for each chat message.",
    ],
  }),
  term({
    id: "white-space",
    topic: "design",
    say: "It needs more air around it.",
    term: "White space",
    ask: "“Double the space above each section, and leave the inside as it is.”",
    answer:
      "The empty area around and between things. It groups, separates and gives weight; it needn't be white. Usually it's not “more everywhere” that helps, but a **bigger difference** between inside and outside.",
    examples: [
      "8 px inside a group and 32 px between groups reads at once. 20 and 20 doesn't.",
      "**Negative space** is another word for the same thing.",
    ],
  }),
  term({
    id: "type-scale",
    topic: "design",
    say: "The text sizes look random.",
    term: "Type scale",
    ask: "“Let's use five sizes and nothing in between.”",
    answer:
      "A fixed list of text sizes, each clearly different from the next, with a job for each: caption, body, title, page title. Line height and weight belong to each step.",
    examples: [
      "12, 14, 16, 20, 28 is enough for many apps.",
      "**Ratio:** some people multiply by a fixed number, for example 1.25, for each step up.",
    ],
    source: { label: "Material Design: type scale", url: "https://m3.material.io/styles/typography/type-scale-tokens" },
  }),
  term({
    id: "letter-spacing",
    topic: "design",
    say: "The big headline looks loose, and the small capitals look cramped.",
    term: "Tracking (letter-spacing)",
    ask: "“Tighten the tracking on the headline, and open it up on the small caps.”",
    answer:
      "The space between all letters of a text. Large text looks better slightly tighter, small capitals slightly wider, body text as it is. **Kerning** is different: the space between two particular letters, such as A and V.",
    examples: [
      "**Start with:** `letter-spacing: -0.02em` for a 48 px title.",
      "Use `em`, not `px`, so the space grows with the text.",
    ],
    source: { label: "MDN: letter-spacing", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/letter-spacing" },
  }),
  term({
    id: "tabular-figures",
    topic: "design",
    say: "The numbers wobble when the counter changes.",
    term: "Tabular figures",
    ask: "“Turn on tabular figures for prices, timers and tables.”",
    answer:
      "Digits that all have the same width, so columns line up and changing numbers stay still. In running text the normal ones (proportional) look better, because a 1 needs less room.",
    examples: [
      "A timer going from 11:11 to 11:12 no longer shakes.",
      "**In code:** `font-variant-numeric: tabular-nums`. The font has to include them.",
    ],
    source: { label: "MDN: font-variant-numeric", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/font-variant-numeric" },
  }),
  term({
    id: "grid",
    topic: "design",
    say: "Things on this page don't line up with each other.",
    term: "Layout grid",
    ask: "“Put it on a 12-column grid with 24 px between the columns.”",
    answer:
      "Invisible columns that decide where things begin and end. The gaps between columns are called gutters. It saves arguments and makes pages relate to each other. Tools and dashboards often need simple fixed and flexible areas instead of 12 columns.",
    examples: [
      "12 is popular because it divides by 2, 3, 4 and 6.",
      "**App screen:** menu 240 px, content takes the rest, detail panel 360 px.",
    ],
  }),
  term({
    id: "elevation",
    topic: "design",
    say: "The menu should look as if it's lying on top.",
    term: "Elevation",
    ask: "“Raise the menu to level 2 and take the shadow off the cards.”",
    answer:
      "How high something seems to lie above the page. Shown with shadow, a lighter surface or a dimmed background. Use few levels: page, menu, dialog.",
    examples: [
      "On dark backgrounds a lighter surface works better than a shadow.",
      "**Code cousin:** `z-index` decides what really is on top; elevation shows it.",
    ],
    source: { label: "Material Design: elevation", url: "https://m3.material.io/styles/elevation/overview" },
  }),
  term({
    id: "semantic-colour",
    topic: "design",
    say: "Don't call it “red”. Call it what it's for.",
    term: "Semantic colour",
    ask: "“Use the danger colour here, not red-500.”",
    answer:
      "Colour named by its meaning: danger, success, surface, muted text. The raw value sits one layer below and may change, for example in dark mode, without touching any screens.",
    examples: [
      "`text-muted` is dark grey in light mode and light grey in dark mode.",
      "**Warning sign:** a class called `blue-button` that is green now.",
    ],
  }),
  term({
    id: "variant",
    topic: "design",
    say: "The same button, but a quieter version.",
    term: "Variant",
    ask: "“Add a ‘ghost’ variant instead of a new component.”",
    answer:
      "A planned version of one component: primary, secondary, danger; or small and large. It isn't the same as a **state** (hover, focus, disabled), which depends on what's happening.",
    examples: [
      "Button: 3 variants × 2 sizes × 5 states. That's 30 looks, all from one set of rules.",
      "**Too many:** when nobody can say when to use variant 7.",
    ],
  }),
  term({
    id: "wireframe",
    topic: "design",
    say: "Just grey boxes for now, no colours.",
    term: "Wireframe",
    ask: "“Let's agree on the wireframe before we talk about looks.”",
    answer:
      "A simple plan of a screen: what's on it, in which order, how large. Without colour or pictures, people talk about content and flow. A **mock-up** shows the look, a **prototype** can be clicked.",
    examples: [
      "Five boxes on paper take a minute and settle whether the filters go at the side.",
      "**Use real words,** even here. “Lorem ipsum” hides that the title is too long.",
    ],
  }),
  term({
    id: "user-flow",
    topic: "design",
    say: "Show me every step from opening the app to paying.",
    term: "User flow",
    ask: "“Draw the flow first, including what happens when the payment fails.”",
    answer:
      "The path through screens and decisions to a goal, drawn as a chart. It shows missing screens and dead ends before anybody designs them. A **journey map** is wider: it also covers feelings and what happens outside the product.",
    examples: [
      "**Diamond in the drawing:** “Logged in?” Yes and no lead to different screens.",
      "Count the steps. Each one is a chance to lose someone.",
    ],
  }),
  term({
    id: "microcopy",
    topic: "design",
    say: "The little texts on buttons and under fields.",
    term: "Microcopy",
    ask: "“Can we improve the microcopy under the card number?”",
    answer:
      "The short words that help people act: labels, hints, errors, empty states. It answers a doubt at the moment it appears. Often the cheapest improvement you can make.",
    examples: [
      "“No card needed” under the sign-up button answers the question people really have.",
      "**Under a phone field:** “Only for delivery problems” explains why you're asking.",
    ],
  }),
  term({
    id: "call-to-action",
    topic: "design",
    say: "The main button that we want people to press.",
    term: "Call to action (CTA)",
    ask: "“One call to action per screen, and it says what happens next.”",
    answer:
      "The invitation to take the next step. It works through clear words, enough contrast and the right moment, after people know what they get. Two that compete weaken each other.",
    examples: [
      "“Start free trial” beats “Submit”.",
      "**Placed too early:** “Buy now” above the first sentence about what it is.",
    ],
  }),
  term({
    id: "scrim",
    topic: "design",
    say: "The page behind the dialog goes darker.",
    term: "Scrim (overlay)",
    ask: "“Add a 40% scrim behind the sheet, and close it when someone taps there.”",
    answer:
      "The half-transparent layer between a dialog and the page. It says: deal with this first. If people should be able to carry on behind it, such as with a side panel, leave it out.",
    examples: [
      "If a form has unsaved changes, a tap on the scrim shouldn't throw them away.",
      "**Backdrop** is the name of the same thing in CSS: `::backdrop`.",
    ],
  }),
  term({
    id: "popover",
    topic: "design",
    say: "A little box that opens beside the button when I click it.",
    term: "Popover",
    ask: "“Make it a popover, since there's a link inside; a tooltip can't hold that.”",
    answer:
      "A small panel tied to the thing that opened it. It opens with a click and may contain buttons. A **tooltip** only shows a hint on hover or focus. A **dialog** sits in the middle and wants an answer.",
    examples: [
      "Choosing a date or a colour, or the share options.",
      "**It must know the edge:** near the bottom of the screen it opens upwards.",
    ],
    source: { label: "MDN: Popover API", url: "https://developer.mozilla.org/en-US/docs/Web/API/Popover_API" },
  }),
  term({
    id: "modality",
    topic: "design",
    say: "Can I still use the page while this is open?",
    term: "Modal and non-modal",
    ask: "“Make the panel non-modal, so people can compare it with the list.”",
    answer:
      "**Modal** blocks everything else until it's closed. **Non-modal** lets people go on. Use modal only when something must be decided first; it interrupts.",
    examples: [
      "**Modal:** “Delete this shop?” **Non-modal:** a chat window at the side, or search inside a page.",
      "**Keyboard:** in a modal one, Tab stays inside. In a non-modal one it may leave.",
    ],
  }),
  term({
    id: "breadcrumb",
    topic: "design",
    say: "The small path at the top that shows where I am.",
    term: "Breadcrumb",
    ask: "“Add a breadcrumb: Customers / Asha Rao / Order 1042.”",
    answer:
      "The way from the top level to this page, each part a link. It helps people who arrive from a search or a link. It shows the **structure**, not the pages someone visited. With only two levels you don't need one.",
    examples: [
      "On a phone, one link to the level above is usually enough.",
      "The last part is the current page, so it isn't a link.",
    ],
    source: { label: "NN/g: breadcrumbs", url: "https://www.nngroup.com/articles/breadcrumbs/" },
  }),
  term({
    id: "similarity",
    topic: "design",
    say: "Those look the same, so I thought they do the same thing.",
    term: "Law of similarity",
    ask: "“Only links should be blue, so people know what they can press.”",
    answer:
      "People see things that look alike as belonging together, even when they're far apart. So the same look must mean the same behaviour, and different behaviour needs a different look.",
    examples: [
      "Blue text that isn't a link gets pressed again and again.",
      "**With proximity:** nearness groups first, looks come second. If they disagree, it feels confusing.",
    ],
    source: { label: "Laws of UX: similarity", url: "https://lawsofux.com/law-of-similarity/" },
  }),
  term({
    id: "peak-end",
    topic: "design",
    say: "I only remember the worst moment and how it finished.",
    term: "Peak-end rule",
    ask: "“Let's work on the last screen of the checkout; people remember the end.”",
    answer:
      "People judge an experience mostly by its strongest moment and its end, not by the average. So repair the worst point first, and give the ending some care.",
    examples: [
      "The end of an order: “Done. Asha will pack it today” rather than an empty cart.",
      "**A cancellation is an end, too.** A clean one is why some come back.",
    ],
    source: { label: "Laws of UX: peak-end rule", url: "https://lawsofux.com/peak-end-rule/" },
  }),
  term({
    id: "von-restorff",
    topic: "design",
    say: "That one stands out, so I noticed it first.",
    term: "Isolation effect (Von Restorff)",
    ask: "“Highlight only one plan. If two stand out, neither does.”",
    answer:
      "Among similar things, the one that differs is remembered. It only works through the calm around it. Don't rely on colour alone, and don't let everything that isn't an advert look like one.",
    examples: [
      "One filled button among text links.",
      "**Broken by success:** each team adds a “New” badge, and soon there are nine.",
    ],
    source: { label: "Laws of UX: Von Restorff effect", url: "https://lawsofux.com/von-restorff-effect/" },
  }),
  term({
    id: "aesthetic-usability",
    topic: "design",
    say: "It looks good, so people think it's easy to use.",
    term: "Aesthetic-usability effect",
    ask: "“Test with tasks, not opinions; the look may be hiding problems.”",
    answer:
      "People find attractive designs easier to use and forgive small faults. That's a benefit, and a trap in tests: they say “lovely” while failing at the task.",
    examples: [
      "Watch what they do, not what they say about it.",
      "**Limit:** it helps with small irritations, not with a checkout that doesn't work.",
    ],
    source: { label: "NN/g: aesthetic-usability effect", url: "https://www.nngroup.com/articles/aesthetic-usability-effect/" },
  }),
  term({
    id: "hypothesis",
    topic: "product",
    say: "I think this will help, but how would we know?",
    term: "Hypothesis",
    ask: "“Let's write it as a hypothesis with a number before we build it.”",
    answer:
      "A guess that can turn out to be wrong: “If we do X, Y will change, because Z. We're wrong if…”. The “because” is what you learn from, even if it fails.",
    examples: [
      "“If we ask for the tax number later, more people send a first invoice, because they don't have it at hand. We're wrong if it stays under 40%.”",
      "**Not one:** “This will improve the experience.” Nothing could disprove it.",
    ],
  }),
  term({
    id: "leading-lagging",
    topic: "product",
    say: "That number tells us too late.",
    term: "Leading and lagging indicators",
    ask: "“Renewals are lagging. Which leading indicator can we watch weekly?”",
    answer:
      "**Lagging:** the result, when it's already happened (income, renewals). **Leading:** an early sign you can still act on (weekly use). You need both, and proof now and then that one leads to the other.",
    examples: [
      "Weight is lagging. Meals and walks are leading.",
      "**Trap:** pushing the early number until it no longer means anything.",
    ],
  }),
  term({
    id: "stickiness",
    topic: "product",
    say: "Do people come every day, or once a month?",
    term: "Stickiness (DAU/MAU)",
    ask: "“What's our daily-to-monthly ratio, and is daily even the right rhythm?”",
    answer:
      "Daily active users divided by monthly active ones. 50% means that someone who uses it at all comes on about half the days. Only meaningful for products meant for daily use.",
    examples: [
      "Chat apps are high. A tax app is low, and that's perfectly fine.",
      "**Ask what “active” means.** Opening it by accident shouldn't count.",
    ],
  }),
  term({
    id: "ltv",
    topic: "product",
    say: "How much does a customer bring in before they leave?",
    term: "Lifetime value (LTV)",
    ask: "“Compare lifetime value with what we pay to win a customer.”",
    answer:
      "What a customer brings in altogether, after the cost of serving them. A rough version: monthly profit per customer ÷ share that leaves each month. For a young product it's a guess, because nobody has stayed long yet.",
    examples: [
      "₹500 a month, 5% leave each month: about ₹10,000.",
      "**Danger:** dividing by a leaving rate you've only measured for two months.",
    ],
  }),
  term({
    id: "cac",
    topic: "product",
    say: "What does it cost us to get one new customer?",
    term: "Customer acquisition cost (CAC)",
    ask: "“What's our acquisition cost per channel, with salaries included?”",
    answer:
      "Everything spent to win new customers, divided by how many came. Look at each channel separately; the average hides the expensive one. **Payback** is how many months until it's earned back.",
    examples: [
      "₹60,000 for ads and 30 new customers: ₹2,000 each.",
      "**Forgotten:** the time of the people doing the sales calls.",
    ],
  }),
  term({
    id: "mrr",
    topic: "product",
    say: "How much money comes in every month by itself?",
    term: "Monthly recurring revenue (MRR)",
    ask: "“Show MRR split into new, upgraded, downgraded and lost.”",
    answer:
      "The predictable part of the income from subscriptions, per month. A yearly plan counts as one twelfth. One-off work doesn't count. The split says more than the total.",
    examples: [
      "40 customers at ₹500 and one yearly at ₹12,000: ₹21,000.",
      "**Growing for the wrong reason:** many new ones, just as many leaving.",
    ],
  }),
  term({
    id: "conversion-rate",
    topic: "product",
    say: "Out of everyone who looked, how many did it?",
    term: "Conversion rate",
    ask: "“What's the conversion from cart to paid, and out of whom?”",
    answer:
      "The share of people who take a step. Always say **out of what**: visitors, visits or people who began. A higher rate isn't always better; fewer but fitting visitors raise it too.",
    examples: [
      "1,000 see the page, 60 begin, 30 finish: 3% of visitors, 50% of those who began.",
      "**Small numbers:** 3 of 20 this week and 5 of 20 last week isn't a drop yet.",
    ],
  }),
  term({
    id: "time-to-value",
    topic: "product",
    say: "How long until it's actually useful to them?",
    term: "Time to value",
    ask: "“Get time to value under five minutes: import first, settings later.”",
    answer:
      "The time from signing up to the first real benefit. The shorter, the more people stay to see the rest. Shorten it with examples, sensible defaults and by postponing whatever isn't needed.",
    examples: [
      "**Invoice app:** the first invoice sent, not the profile completed.",
      "**When it can't be short,** show progress and give a small benefit on the way.",
    ],
  }),
  term({
    id: "prd",
    topic: "product",
    say: "The page that says what we're building and why.",
    term: "Product requirements document (PRD)",
    ask: "“Can we agree on a one-page PRD before we start?”",
    answer:
      "A short text: the problem, for whom, what success is, what's in, **what's not in**, open questions. It's for thinking and agreeing, not a contract. A **spec** goes further into how it behaves.",
    examples: [
      "“Not in this version” prevents more arguments than any other section.",
      "**Too long:** if nobody reads it, nobody has agreed to it.",
    ],
  }),
  term({
    id: "user-story",
    topic: "product",
    say: "As a shop owner, I want to … so that …",
    term: "User story",
    ask: "“Write it as a user story, and be strict about the ‘so that’.”",
    answer:
      "A need in one sentence from the user's side: who, what, why. The “so that” matters most, because it allows a better solution. It's an invitation to talk, not a complete description.",
    examples: [
      "“As a shop owner I want to see unpaid orders first, so that I know whom to call today.”",
      "**Fake one:** “As a user I want a button, so that I can click it.”",
    ],
  }),
  term({
    id: "backlog",
    topic: "product",
    say: "The long list of things we might do.",
    term: "Backlog",
    ask: "“Let's close everything in the backlog that's older than six months.”",
    answer:
      "The ordered list of possible work. The top is clear and small, the bottom vague. If it only grows, it's a store room. Deleting is part of the work; important things come back by themselves.",
    examples: [
      "**Healthy:** you can explain the first ten lines. **Unhealthy:** 400 entries, and nobody knows who asked.",
      "**Grooming (refinement)** is the regular tidying of the top.",
    ],
  }),
  term({
    id: "dogfooding",
    topic: "product",
    say: "We should use our own product for our own work.",
    term: "Dogfooding",
    ask: "“Let's dogfood it for a week before customers get it.”",
    answer:
      "Using your own product for real. It finds bugs and friction early. It doesn't replace watching new people, because you already know where everything is.",
    examples: [
      "Write your own invoices with your own invoice app.",
      "**From the phrase** “eating your own dog food”: trusting it enough to use it yourself.",
    ],
  }),
  term({
    id: "significance",
    topic: "product",
    say: "Is that a real difference, or just luck?",
    term: "Statistical significance",
    ask: "“Is it significant, and is it big enough to care about?”",
    answer:
      "A check of how surprising your result would be if there were no real difference. “Significant” means luck alone would rarely cause it. It doesn't mean **big** or **important**; with enough people even tiny differences are significant.",
    examples: [
      "Seven heads in ten throws happens easily. 700 in 1,000 doesn't.",
      "**Common mistake:** looking daily and stopping at the first good day. Set the length beforehand.",
    ],
    source: { label: "NN/g: statistical significance", url: "https://www.nngroup.com/articles/understanding-statistical-significance/" },
  }),
  term({
    id: "vanity-metric",
    topic: "product",
    say: "That number looks great but doesn't tell us anything.",
    term: "Vanity metric",
    ask: "“Total sign-ups is a vanity metric. How many came back in week two?”",
    answer:
      "A number that nearly always rises and changes no decision: total downloads, page views. Test: what would we do differently if it were half as high? If nothing, it's for show.",
    examples: [
      "“100,000 downloads” or “4,000 people made something this week”. The second one can go down, so it's useful.",
      "**Rates and groups** are usually more honest than totals.",
    ],
  }),
  term({
    id: "opportunity-cost",
    topic: "product",
    say: "If we do this, what can't we do?",
    term: "Opportunity cost",
    ask: "“What's the opportunity cost of three weeks on this?”",
    answer:
      "The value of the best other thing you could have done with the same time or money. It's on no bill, so it's easily forgotten. It makes “It's only a week” into a real question.",
    examples: [
      "A week on a rarely used report is also a week in which sign-up stays broken.",
      "**Good habit:** always compare two things, never “do it or don't”.",
    ],
  }),
  term({
    id: "moat",
    topic: "product",
    say: "What stops someone from copying us next month?",
    term: "Moat",
    ask: "“Features can be copied. What's our moat after two years?”",
    answer:
      "A lasting advantage that's hard to copy: users who attract others, data that has grown over time, trust, deep links into people's work, lower costs. A clever feature alone is rarely one.",
    examples: [
      "Leaving a tool that holds five years of your invoices is hard. That should be because it's good, not because it won't let you export.",
      "AI has made building faster, so “we built it” protects less than it used to.",
    ],
  }),
  term({
    id: "value-proposition",
    topic: "product",
    say: "Say in one sentence why someone should choose this.",
    term: "Value proposition",
    ask: "“Our value proposition should name who it's for and what gets better.”",
    answer:
      "What someone gets, for whom, and why better than what they do now. In their words, with something concrete. Test: would a competitor say exactly the same? Then it says nothing.",
    examples: [
      "“Small shops get paid a week sooner, because reminders go out by themselves.”",
      "**Empty:** “The all-in-one platform for modern businesses.”",
    ],
  }),
  term({
    id: "edge-case",
    topic: "product",
    say: "What if someone has no last name, or 5,000 orders?",
    term: "Edge case",
    ask: "“Which edge cases must work on day one, and which may show a clear message?”",
    answer:
      "A rare but possible situation at the limits: nothing, very much, very long, at the same time. You needn't solve all of them. But decide on each: handle, prevent, or show an honest message.",
    examples: [
      "**Quick list:** 0, 1, very many, very long, twice, offline, in between, no permission.",
      "What's rare for you can be the everyday life of one customer.",
    ],
  }),
  term({
    id: "stakeholder",
    topic: "product",
    say: "Who else has a say, or is affected by this?",
    term: "Stakeholder",
    ask: "“Who are the stakeholders, and who takes the final decision?”",
    answer:
      "Anyone who influences the work or feels its result: customers, support, sales, legal, your client's boss. Ask them early what worries them. Not all of them decide, so make it clear who does.",
    examples: [
      "Support hears about a new feature from an angry customer. That's a forgotten stakeholder.",
      "**Simple map:** much influence and much interest: work closely with them. Little of both: keep them informed.",
    ],
  }),
  term({
    id: "freemium",
    topic: "product",
    say: "It's free, and you pay for more.",
    term: "Freemium",
    ask: "“Where's the line in our freemium plan, and what does a free user cost us?”",
    answer:
      "A lasting free plan with paid extras. It works if free users cost little and bring others in. Not the same as a **free trial**, which ends. The line should be where someone gets real value, not at the first step.",
    examples: [
      "**Good line:** up to 3 projects. **Bad line:** you can't save.",
      "Only a small part ever pays, so the free group has to be large.",
    ],
  }),
];
