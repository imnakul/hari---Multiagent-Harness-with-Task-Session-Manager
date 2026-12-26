import type { LearnSource } from "../types";

/**
 * How sure a fact is, so a habit never passes for a finding:
 * someone measured it, a standard defines it, a design system or official
 * guide says it, or it is only what many products do.
 */
export type FactKind = "research" | "standard" | "guideline" | "practice";
export type Fact = { text: string; kind: FactKind; source?: LearnSource };

export const FACT_LABEL: Record<FactKind, string> = {
  research: "Research",
  standard: "Standard",
  guideline: "Guideline",
  practice: "Common practice",
};

const from = (kind: Exclude<FactKind, "practice">) => (text: string, label: string, url: string): Fact => ({
  kind,
  text,
  source: { label, url },
});
const research = from("research");
const standard = from("standard");
const guideline = from("guideline");
const practice = (text: string): Fact => ({ kind: "practice", text });

const MATERIAL_MOTION = "https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md";
const NN_DURATION = "https://www.nngroup.com/articles/animation-duration/";
const MDN_EASING = "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/easing-function";
const DISNEY = "https://en.wikipedia.org/wiki/Twelve_basic_principles_of_animation";
const REACT_SPRING = "https://www.react-spring.dev/docs/advanced/config";
const DAMPING = "https://en.wikipedia.org/wiki/Damping";
const CARBON_SPACING = "https://carbondesignsystem.com/elements/spacing/overview/";
const ATLASSIAN_SPACING = "https://atlassian.design/foundations/spacing";
const ATLASSIAN_GRID = "https://atlassian.design/foundations/grid";

/** Every number here was read on the page it links to (checked 2026-12-26), except the common practice. */
const FACTS: Record<string, readonly Fact[]> = {
  // Motion
  duration: [
    guideline("Most interface motion takes 100–500 ms. About 100 ms for a tick or a switch, 200–300 ms for a dialog. At 500 ms it starts to drag.", "NN/g: animation duration", NN_DURATION),
    guideline("Material's ready-made steps: 50, 100, 150, 200 ms (short) and 250, 300, 350, 400 ms (medium).", "Material motion", MATERIAL_MOTION),
    research("Up to 0.1 s feels instant, up to 1 s keeps your train of thought, and 10 s is the limit of attention.", "NN/g: response times", "https://www.nngroup.com/articles/response-times-3-important-limits/"),
  ],
  "ease-out": [
    guideline("Ease-out is the curve interfaces should use most often.", "NN/g: animation duration", NN_DURATION),
    guideline("Material's curve for things that enter: cubic-bezier(0, 0, 0, 1).", "Material motion", MATERIAL_MOTION),
    standard("CSS ease-out is cubic-bezier(0, 0, 0.58, 1).", "MDN: easing", MDN_EASING),
  ],
  "ease-in": [
    guideline("Use it for things that leave the screen. Material's exit curve: cubic-bezier(0.3, 0, 1, 1).", "Material motion", MATERIAL_MOTION),
    standard("CSS ease-in is cubic-bezier(0.42, 0, 1, 1).", "MDN: easing", MDN_EASING),
  ],
  "ease-in-out": [standard("CSS ease-in-out is cubic-bezier(0.42, 0, 0.58, 1).", "MDN: easing", MDN_EASING)],
  spring: [
    guideline("Material's normal spring: damping ratio 0.9, stiffness 700. Its fast one: 0.9 and 1400.", "Material motion", MATERIAL_MOTION),
    guideline("react-spring starts at tension 170, friction 26, mass 1.", "react-spring", REACT_SPRING),
  ],
  "transform-origin": [practice("Menus grow from the corner nearest their button; dialogs grow from the centre.")],
  stagger: [
    guideline("Google's older Material guide says no more than 20 ms apart.", "Material 1: choreography", "https://m1.material.io/motion/choreography.html"),
    practice("Most guides say 20–50 ms, for the first 8–10 items, with everything done within about 500 ms."),
  ],
  interruptible: [guideline("Apple asks for motion that lets you change direction or interrupt it at any moment.", "Apple: Designing Fluid Interfaces", "https://developer.apple.com/videos/play/wwdc2018/803/")],
  "reduced-motion": [
    standard("People must be able to switch off motion that an action starts, unless it is essential (level AAA). It can cause dizziness, nausea and headaches.", "WCAG 2.3.3", "https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html"),
    standard("Anything that moves by itself for more than 5 seconds next to other content needs a way to pause it (level A).", "WCAG 2.2.2", "https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html"),
  ],
  crossfade: [guideline("Android uses it for swapping two views in the same place, such as a loader and its content.", "Android: reveal or hide a view", "https://developer.android.com/develop/ui/views/animations/reveal-or-hide-view")],
  "shared-element": [guideline("Android has it built in for a list item that opens into its own page.", "Android: shared elements", "https://developer.android.com/develop/ui/compose/animation/shared-elements")],
  "frame-rate": [guideline("At 60 pictures a second each has 16.66 ms. The browser needs some of it, so aim for 10 ms of work.", "web.dev: rendering performance", "https://web.dev/articles/rendering-performance")],
  "cubic-bezier": [
    standard("The first and third numbers must be from 0 to 1. The second and fourth may go outside: that is how a curve overshoots.", "MDN: easing", MDN_EASING),
    guideline("IBM's curve for entering: cubic-bezier(0, 0, 0.38, 0.9).", "Carbon: motion", "https://carbondesignsystem.com/elements/motion/overview/"),
  ],
  overshoot: [guideline("It comes from film: “follow through” is one of Disney's twelve principles of animation (1981).", "Twelve principles of animation", DISNEY)],
  damping: [
    standard("No bounce at all starts at 2 × √(stiffness × mass). For a stiffness of 180 that is 26.8.", "Critical damping", DAMPING),
    guideline("As a ratio, 1 means no bounce. Material uses 0.9 for movement and 1 for colour and fading.", "Material motion", MATERIAL_MOTION),
  ],
  stiffness: [
    guideline("Material's three springs: 300 (slow), 700 (normal), 1400 (fast).", "Material motion", MATERIAL_MOTION),
    guideline("react-spring's starting value, called tension, is 170.", "react-spring", REACT_SPRING),
  ],
  parallax: [research("People in NN/g's tests were not impressed by it, and some felt dizzy. Keep it small and in the background.", "NN/g: parallax", "https://www.nngroup.com/articles/parallax-usability/")],
  "exit-animation": [guideline("Leaving should be a little shorter than arriving: a popup that takes 300 ms to open can close in 200–250.", "NN/g: animation duration", NN_DURATION)],
  shimmer: [
    guideline("No skeleton under 1 second. Use one for waits under 10 seconds, and a progress bar above that.", "NN/g: skeleton screens", "https://www.nngroup.com/articles/skeleton-screens/"),
    guideline("The movement is there to show that the page isn't stuck.", "Carbon: loading", "https://carbondesignsystem.com/patterns/loading-pattern/"),
  ],
  anticipation: [guideline("Another of Disney's twelve principles of animation (1981).", "Twelve principles of animation", DISNEY)],

  // Design
  "visual-hierarchy": [guideline("Good-looking designs generally use no more than three sizes, so the biggest thing clearly matters most.", "NN/g: visual design principles", "https://www.nngroup.com/articles/principles-visual-design/")],
  "progressive-disclosure": [research("Two levels work. Designs with more than two usually test badly, because people get lost between them.", "NN/g: progressive disclosure", "https://www.nngroup.com/articles/progressive-disclosure/")],
  affordance: [guideline("Things you can click need a visible clue: a border, a colour or an underline that nothing else uses.", "NN/g: clickable elements", "https://www.nngroup.com/articles/clickable-elements/")],
  "contrast-ratio": [standard("4.5 : 1 for normal text (level AA). 3 : 1 is enough from 18 pt, or from 14 pt in bold. It was chosen for people with about 20/40 vision.", "WCAG 1.4.3", "https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html")],
  "focus-state": [standard("The strictest level (AAA) asks for a mark at least as large as a 2 px outline, with a 3 : 1 difference between focused and not.", "WCAG 2.4.13", "https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html")],
  "nested-radius": [
    guideline("Inner radius = outer radius − the gap. With 20 px outside and an 8 px gap, that is 12 px.", "Cloud Four: nested corners", "https://cloudfour.com/thinks/the-math-behind-nesting-rounded-corners/"),
    practice("When the gap is larger than the outer radius, use a small radius or square corners."),
  ],
  fitts: [
    standard("At least 24 × 24 px (level AA), and 44 × 44 px at the strictest level (AAA).", "WCAG 2.5.8 and 2.5.5", "https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html"),
    guideline("Android: at least 48 × 48 dp, with 8 dp between buttons.", "Android accessibility", "https://support.google.com/accessibility/android/answer/7101858"),
    research("At least 1 × 1 cm on the glass is quick and accurate to tap.", "NN/g: touch targets", "https://www.nngroup.com/articles/touch-target-size/"),
  ],
  proximity: [
    research("Closeness is strong enough to beat colour and shape: near things look like a group even when they look different.", "NN/g: proximity", "https://www.nngroup.com/articles/gestalt-proximity/"),
    practice("4–8 px between a label and its field, 16–24 px to the next field."),
  ],
  "white-space": [
    guideline("Space usually goes in steps of 4 and 8 px. IBM's list: 2, 4, 8, 12, 16, 24, 32, 40, 48, 64.", "Carbon: spacing", CARBON_SPACING),
    guideline("0–8 px inside small things, 12–24 px inside cards and between them, 32–80 px between page sections.", "Atlassian: spacing", ATLASSIAN_SPACING),
    guideline("A normal button in Google's Material: 40 px high, 24 px at the sides.", "Material: filled button", "https://github.com/material-components/material-web/blob/main/tokens/versions/v0_192/_md-comp-filled-button.scss"),
  ],
  "hicks-law": [research("Measured by William Hick and Ray Hyman in 1952: the more choices there are, the longer it takes to react.", "Laws of UX: Hick's Law", "https://lawsofux.com/hicks-law/")],
  "line-length": [
    research("50–75 characters a line reads best.", "Baymard: line length", "https://baymard.com/blog/line-length-readability"),
    standard("The strictest level (AAA) allows 80 characters at most, with line spacing of 1.5.", "WCAG 1.4.8", "https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html"),
  ],
  breakpoint: [
    guideline("Tailwind's widths: 640, 768, 1024, 1280 and 1536 px.", "Tailwind: responsive design", "https://tailwindcss.com/docs/responsive-design"),
    guideline("Android's: 600, 840, 1200 and 1600 dp.", "Android: window sizes", "https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes"),
  ],
  "type-scale": [
    guideline("IBM uses 14 px as the base in tools and 16 px on marketing pages.", "Carbon: type", "https://carbondesignsystem.com/elements/typography/type-sets/"),
    practice("Common multipliers: 1.2 for dense tools, 1.25 for most products, 1.333 for pages that should feel bold."),
  ],
  grid: [
    guideline("Atlassian: 12 columns, 12–16 px between them, and 16–32 px at the page's edge.", "Atlassian: grid", ATLASSIAN_GRID),
    guideline("IBM: 4 columns on a phone, 8 on a tablet, 16 on a desktop.", "Carbon: 2x grid", "https://carbondesignsystem.com/elements/2x-grid/overview/"),
  ],
  elevation: [guideline("Material has six heights: 0, 1, 3, 6, 8 and 12 dp.", "Material: elevation", "https://github.com/material-components/material-web/blob/main/tokens/versions/v0_192/_md-sys-elevation.scss")],
  wireframe: [guideline("Boxes, lines and a few words on paper are enough. You don't need to be able to draw.", "NN/g: draw a wireframe", "https://www.nngroup.com/articles/draw-wireframe-even-if-you-cant-draw/")],
  microcopy: [
    guideline("Put an error next to what caused it, in plain words, and say how to fix it.", "NN/g: error messages", "https://www.nngroup.com/articles/error-message-guidelines/"),
    guideline("Short text is often read on its own, so it has to make sense alone.", "NN/g: microcontent", "https://www.nngroup.com/articles/microcontent-how-to-write-headlines-page-titles-and-subject-lines/"),
  ],
  "call-to-action": [
    guideline("The UK government's design system: avoid more than one main button on a page.", "GOV.UK: button", "https://design-system.service.gov.uk/components/button/"),
    research("“Get started” is unclear: it could lead to almost anything a visitor might want.", "NN/g: Get Started", "https://www.nngroup.com/articles/get-started/"),
  ],
  scrim: [guideline("Google's Material dims the page by 32%.", "Material: dialog", "https://github.com/material-components/material-web/blob/main/dialog/internal/_dialog.scss")],
  "von-restorff": [research("Named after Hedwig von Restorff, who found in 1933 that the item that stands out is remembered best.", "Laws of UX: Von Restorff", "https://lawsofux.com/von-restorff-effect/")],

  // Product
  retention: [guideline("People at the end, minus the new ones, divided by people at the start.", "Amplitude: retention rate", "https://amplitude.com/explore/growth/retention-rate")],
  funnel: [guideline("It shows how many people go from one step to the next, and where they stop.", "Amplitude: funnels", "https://amplitude.com/blog/funnel-analysis")],
  "ab-test": [
    guideline("Run it for at least one to two weeks, and ask for 95% certainty.", "NN/g: A/B testing", "https://www.nngroup.com/articles/ab-testing/"),
    guideline("It needs many people: noticing a 20% change on a 3% result takes about 13,000.", "NN/g: A/B testing", "https://www.nngroup.com/articles/ab-testing/"),
  ],
  churn: [
    guideline("Customers lost ÷ customers at the start of the period × 100.", "Stripe: churn rate", "https://stripe.com/en-cn/resources/more/how-to-calculate-churn-rates"),
    practice("A small number adds up: 5% a month leaves 54% after a year (0.95 to the power of 12)."),
  ],
  "vanity-metric": [guideline("Eric Ries, who made the term known, sets them against “actionable” numbers: ones that tell you what to do.", "Eric Ries: vanity metrics", "https://www.startuplessonslearned.com/2009/12/why-vanity-metrics-are-dangerous.html")],

  // Code
  "optimistic-update": [guideline("React has a hook for it, useOptimistic, which goes back to the real value when the work ends.", "React: useOptimistic", "https://react.dev/reference/react/useOptimistic")],
  debounce: [practice("200–300 ms is usual for a search box: longer than the gap between two letters.")],
  cls: [
    guideline("0.1 or less is good, more than 0.25 is poor.", "web.dev: CLS", "https://web.dev/articles/cls"),
    guideline("Always give images a width and a height.", "web.dev: optimize CLS", "https://web.dev/articles/optimize-cls"),
  ],
  virtualization: [
    guideline("Chrome's checker warns above 800 parts on a page, and complains above 1,400.", "web.dev: DOM size", "https://web.dev/articles/dom-size-and-interactivity"),
    guideline("Only the rows in view, plus a few extra, are drawn.", "web.dev: virtualize long lists", "https://web.dev/articles/virtualize-long-lists-react-window"),
  ],
  idempotent: [guideline("Stripe remembers the key for at least 24 hours. A key can be up to 255 characters.", "Stripe: idempotent requests", "https://docs.stripe.com/api/idempotent_requests")],
  webhook: [guideline("Stripe wants a quick “received”, keeps trying for up to 3 days, and may send the same event twice.", "Stripe: webhooks", "https://docs.stripe.com/webhooks")],
  queue: [guideline("Each job is handled once, by one worker, even with many workers waiting.", "AWS: message queues", "https://aws.amazon.com/message-queue/")],
  "rate-limiting": [standard("The answer is status 429, and a Retry-After header can say how long to wait.", "MDN: 429", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429")],
  caching: [guideline("Files whose name changes with every version can be kept for a year: max-age=31536000, immutable.", "MDN: HTTP caching", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching")],
  websocket: [standard("It is built into browsers: both sides can send, without asking first.", "MDN: WebSockets", "https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API")],
  cdn: [guideline("Visitors get the file from a server near them, and your own server does less.", "web.dev: CDNs", "https://web.dev/articles/content-delivery-networks")],
  "prompt-injection": [guideline("OWASP: it isn't clear that any fool-proof way to prevent it exists. So limit the harm.", "OWASP: prompt injection", "https://genai.owasp.org/llmrisk/llm01-prompt-injection/")],
  "tool-use": [guideline("The model only asks. Your code runs the tool and sends the result back.", "Claude: tool use", "https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview")],
  "presigned-url": [guideline("On Amazon S3 a link can last 7 days at most, or 12 hours when made in the console.", "AWS: presigned URLs", "https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html")],
  "load-balancer": [guideline("nginx sends visitors to each server in turn (round-robin) unless you choose otherwise.", "nginx: load balancing", "https://nginx.org/en/docs/http/load_balancing.html")],
  "circuit-breaker": [
    guideline("Martin Fowler's example opens after 5 failures.", "Martin Fowler: circuit breaker", "https://martinfowler.com/bliki/CircuitBreaker.html"),
    guideline("Between tries, wait longer each time, and add some randomness so that everyone doesn't return at once.", "AWS: retries and backoff", "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/"),
  ],
};

/** Usual values and findings for a term, by its question id. */
export function termFacts(questionId: string): readonly Fact[] {
  return FACTS[questionId.replace(/^term-/, "")] ?? [];
}

export const FACT_TERMS: readonly string[] = Object.keys(FACTS).map((id) => `term-${id}`);
