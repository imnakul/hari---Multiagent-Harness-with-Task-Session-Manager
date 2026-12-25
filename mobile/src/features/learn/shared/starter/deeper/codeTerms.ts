import type { LearnQuestion } from "../../types";
import { term } from "../build";

/** How and why things work, with the examples beside each answer. */
export const DEEPER_CODE_TERMS: LearnQuestion[] = [
  term({
    id: "component",
    topic: "frontend",
    say: "Build it once and use it everywhere.",
    term: "Component",
    ask: "“Is there already a component for this, or do we need a new one?”",
    answer:
      "A self-contained piece of the interface with its own look and behaviour, which gets its content from outside. Make one when the same **idea** repeats, not just the same look. Too early and it fills up with special cases.",
    examples: [
      "`CustomerCard` gets a customer and shows it, in the list as well as in the search.",
      "**Smell:** 14 on/off options. That's probably three components.",
    ],
    source: { label: "React: your first component", url: "https://react.dev/learn/your-first-component" },
  }),
  term({
    id: "props-state",
    topic: "frontend",
    say: "What's handed to it, and what does it remember itself?",
    term: "Props and state",
    ask: "“Make ‘open’ a prop, so the page decides, and keep the search text as state.”",
    answer:
      "**Props** come from outside and the component can't change them. **State** is its own memory; when it changes, the screen is drawn again. What two places need belongs one level above them.",
    examples: [
      "A counter: the starting number is a prop, the current number is state.",
      "**Common mistake:** copying a prop into state. When the prop changes, the copy stays old.",
    ],
    source: { label: "React: state, a component's memory", url: "https://react.dev/learn/state-a-components-memory" },
  }),
  term({
    id: "side-effect",
    topic: "frontend",
    say: "It does something outside of drawing the screen.",
    term: "Side effect",
    ask: "“Does this need an effect at all, or can it happen in the click handler?”",
    answer:
      "Anything that reaches beyond returning what's on screen: loading data, a timer, the page title. In React, `useEffect` is for **staying in step with something outside**. What happens because of a click belongs in the click.",
    examples: [
      "**Needed:** connect to a chat, and disconnect on leaving (clean-up).",
      "**Not needed:** full name from first and last name. Just calculate it.",
    ],
    source: { label: "React: you might not need an effect", url: "https://react.dev/learn/you-might-not-need-an-effect" },
  }),
  term({
    id: "re-render",
    topic: "frontend",
    say: "Why does the whole page redraw when I type one letter?",
    term: "Re-render",
    ask: "“Which component re-renders on each keystroke, and can we move the state down?”",
    answer:
      "React calls the component again to see what should be on screen. That's normal and usually fast. It becomes a problem when a lot of work hangs on it. The best cure is often to keep the state **closer** to where it's used.",
    examples: [
      "Move the text of a search box into the box itself, and the table stays quiet.",
      "**Measure first:** the React Profiler shows what was slow, and why it ran.",
    ],
    source: { label: "React: render and commit", url: "https://react.dev/learn/render-and-commit" },
  }),
  term({
    id: "controlled-input",
    topic: "frontend",
    say: "The app decides what's in the field, not the browser.",
    term: "Controlled input",
    ask: "“Make it controlled only if we need the value while typing.”",
    answer:
      "**Controlled:** the value lives in your state and every key passes through it. **Uncontrolled:** the browser keeps it and you read it on submit, which is simpler and quicker for large forms.",
    examples: [
      "**Controlled:** adding spaces to a card number while someone types.",
      "**Warning in React** “changing an uncontrolled input to be controlled”: the value was `undefined` at first. Start with an empty text.",
    ],
    source: { label: "React: input", url: "https://react.dev/reference/react-dom/components/input" },
  }),
  term({
    id: "list-key",
    topic: "frontend",
    say: "I deleted one row, and the text I typed jumped to another.",
    term: "Key (in a list)",
    ask: "“Use the order's id as the key, not its position in the list.”",
    answer:
      "A fixed name for each item that tells React which is which after a change. With the position as a key, everything shifts when one is removed, and the contents end up in the wrong row.",
    examples: [
      "**Trick:** give a form a new key to reset it completely when another customer is chosen.",
      "Position is fine only when the list never changes its order.",
    ],
    source: { label: "React: rendering lists", url: "https://react.dev/learn/rendering-lists" },
  }),
  term({
    id: "suspense",
    topic: "frontend",
    say: "Show the rest of the page already, and a placeholder for the slow part.",
    term: "Suspense",
    ask: "“Put a Suspense boundary around the reports, so the page doesn't wait.”",
    answer:
      "In React, a border around a part that isn't ready yet, with something to show in the meantime. Where you set the borders is a **design decision**: what may appear on its own, and what must come together?",
    examples: [
      "Name and total at once, the chart a second later behind a skeleton.",
      "**Too many** borders: the page pops in piece by piece like popcorn.",
    ],
    source: { label: "React: Suspense", url: "https://react.dev/reference/react/Suspense" },
  }),
  term({
    id: "server-component",
    topic: "frontend",
    say: "This part only shows data. Why send its code to the browser?",
    term: "Server component",
    ask: "“Keep the page a server component, and make only the filter a client component.”",
    answer:
      "A React component that runs only on the server. It can read data directly, and its code never reaches the browser. It can't handle clicks or remember state; that needs a **client component** (`\"use client\"`).",
    examples: [
      "An article with a like button: the text on the server, the button in the browser.",
      "**Not the same as SSR:** with SSR a component is drawn on the server and then its code runs in the browser too.",
    ],
    source: { label: "React: server components", url: "https://react.dev/reference/rsc/server-components" },
  }),
  term({
    id: "bundle",
    topic: "frontend",
    say: "How much code does the browser download before anything works?",
    term: "Bundle",
    ask: "“What does this library add to the bundle, and do we need it on the first page?”",
    answer:
      "The packed files with your code and the libraries. The browser has to download, read and run it, and on a cheap phone the last two take the longest. So size matters even with a fast connection.",
    examples: [
      "A date library for one format: the built-in `Intl.DateTimeFormat` costs nothing.",
      "**Look inside:** a bundle analyser draws each library as an area. There's often one surprise.",
    ],
    source: { label: "web.dev: reduce JavaScript payloads", url: "https://web.dev/articles/reduce-javascript-payloads-with-code-splitting" },
  }),
  term({
    id: "responsive-images",
    topic: "frontend",
    say: "Phones are downloading the huge desktop picture.",
    term: "Responsive images",
    ask: "“Add srcset and sizes, so that phones get the 600 px one.”",
    answer:
      "You offer several sizes and the browser takes the one that fits (`srcset`, `sizes`). Add a modern format such as AVIF or WebP, and always width and height, so nothing jumps.",
    examples: [
      "A 3,000 px photo in a 360 px wide space: most of the download is thrown away.",
      "**Don't lazy-load** the main picture at the top. It should come first.",
    ],
    source: { label: "web.dev: responsive images", url: "https://web.dev/articles/serve-responsive-images" },
  }),
  term({
    id: "stacking-context",
    topic: "frontend",
    say: "I set z-index to 9999, and it's still behind.",
    term: "Stacking context",
    ask: "“Which parent creates the stacking context? Let's render the menu at the top level.”",
    answer:
      "Elements are layered in groups. A `z-index` counts only **within its group**; if the whole group is lower, 9999 doesn't help. `transform`, `opacity` below 1 and others create such a group without you noticing.",
    examples: [
      "A page in a book can't lie above the book on top of it.",
      "**Clean way out:** put the menu in a portal or use the browser's top layer (`<dialog>`, popover).",
    ],
    source: { label: "MDN: stacking context", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Positioned_layout/Stacking_context" },
  }),
  term({
    id: "flex-grid",
    topic: "frontend",
    say: "Should I put these in a row, or in a table-like layout?",
    term: "Flexbox and grid",
    ask: "“Grid for the page, flex for what's inside the toolbar.”",
    answer:
      "**Flexbox** arranges in **one** direction, and the content decides how much room it takes. **Grid** arranges in rows **and** columns, and the layout decides. They work well together.",
    examples: [
      "**Flex:** icon, text and button in a row. **Grid:** cards whose columns line up.",
      "**Useful line:** `grid-template-columns: repeat(auto-fill, minmax(240px, 1fr))` adapts without breakpoints.",
    ],
    source: { label: "MDN: relationship of grid to other layouts", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Grid_layout/Relationship_with_other_layout_methods" },
  }),
  term({
    id: "container-query",
    topic: "frontend",
    say: "The card should adapt to the space it's in, not to the screen.",
    term: "Container query",
    ask: "“Use a container query, so the same card works in the sidebar.”",
    answer:
      "Styles that depend on the size of the **parent** instead of the window. That makes a component truly movable. Media queries remain right for the page as a whole.",
    examples: [
      "A customer card: side by side in the main area, stacked in a 300 px panel, on the same screen.",
      "**In code:** `container-type: inline-size` on the parent, then `@container (min-width: 400px)`.",
    ],
    source: { label: "MDN: container queries", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries" },
  }),
  term({
    id: "specificity",
    topic: "frontend",
    say: "My style is there, but another one wins.",
    term: "Specificity",
    ask: "“Let's lower the specificity instead of adding !important.”",
    answer:
      "The rule for which style wins: an id beats a class, a class beats an element name. If equal, the later one wins. `!important` jumps the queue and starts an arms race. Simple, single classes avoid the topic.",
    examples: [
      "`#menu .item` beats `.item.active`, wherever it's written.",
      "**Cascade layers** (`@layer`) let you set the order of whole groups yourself.",
    ],
    source: { label: "MDN: specificity", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Cascade/Specificity" },
  }),
  term({
    id: "event-bubbling",
    topic: "frontend",
    say: "I press the delete icon, and the whole row opens too.",
    term: "Event bubbling",
    ask: "“The click bubbles up to the row. Let's not nest one button in another.”",
    answer:
      "A click travels from the innermost element up through all its parents. Useful: one listener for a whole list. Annoying: the parent reacts too. `stopPropagation()` stops it, but better structure is usually cleaner.",
    examples: [
      "Drop a stone in water: the ring reaches everything around it.",
      "**Hidden price of stopping it:** a menu that closes on “click outside” never hears about the click.",
    ],
    source: { label: "MDN: event bubbling", url: "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Event_bubbling" },
  }),
  term({
    id: "main-thread",
    topic: "frontend",
    say: "The page freezes for a moment while it calculates.",
    term: "Main thread (long task)",
    ask: "“Break up the long task, or move it to a worker, so typing stays smooth.”",
    answer:
      "The browser does nearly everything in one line: running code, drawing, answering clicks. Anything over 50 ms is called a long task; until it's over, nothing else can happen. Split it up, do less, or use a **web worker** beside it.",
    examples: [
      "One till in a shop: a customer with 300 items makes everyone wait.",
      "**Typical:** filtering 20,000 rows on every key.",
    ],
    source: { label: "web.dev: optimise long tasks", url: "https://web.dev/articles/optimize-long-tasks" },
  }),
  term({
    id: "headless-component",
    topic: "frontend",
    say: "I want the behaviour of a good dropdown, but with our look.",
    term: "Headless component",
    ask: "“Use a headless library for the combobox and style it with our tokens.”",
    answer:
      "A component with everything difficult inside (keyboard, focus, screen readers), but no look. You bring the design. It saves you from the bugs in accessible behaviour that take weeks to find.",
    examples: [
      "Radix, Base UI and React Aria work this way.",
      "**The opposite:** a finished kit such as Material, quicker at first and harder to make your own.",
    ],
  }),
  term({
    id: "portal",
    topic: "frontend",
    say: "The menu gets cut off by the box it's in.",
    term: "Portal",
    ask: "“Render the menu in a portal so the table can't clip it.”",
    answer:
      "The component stays where it is in your code but is drawn elsewhere on the page, usually at the very end. So no parent with `overflow: hidden` can cut it off. In React, clicks still travel to its parent in the **code**.",
    examples: [
      "Menus, dialogs and tooltips inside scrolling tables.",
      "**Also needed:** the position has to be calculated, and the keyboard focus looked after.",
    ],
    source: { label: "React: createPortal", url: "https://react.dev/reference/react-dom/createPortal" },
  }),
  term({
    id: "api-endpoint",
    topic: "backend",
    say: "Which address does the app call to get the orders?",
    term: "API endpoint",
    ask: "“Which endpoint returns this, and what does it send back when it's empty?”",
    answer:
      "One address with one method that does one thing: `GET /orders` reads, `POST /orders` creates. The description of input, output and errors is the agreement between frontend and backend.",
    examples: [
      "`GET /orders?status=unpaid&limit=20`.",
      "**Agree first:** with the format settled, both sides can work at the same time, the frontend with sample data.",
    ],
    source: { label: "MDN: HTTP request methods", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods" },
  }),
  term({
    id: "session-token",
    topic: "backend",
    say: "How does the server know it's still me on the next click?",
    term: "Session and token (JWT)",
    ask: "“Use sessions in a secure cookie; do we really need JWTs here?”",
    answer:
      "**Session:** the server remembers you, and the browser holds only a random number. Easy to end at once. **JWT:** a signed note with your details, which the server only checks. Handy between services, but hard to take back before it expires.",
    examples: [
      "A cloakroom ticket or a stamped pass. The ticket is worthless once the coat is gone; the pass is valid until its date.",
      "**Keep it in a cookie** scripts can't read (`HttpOnly`), rather than in local storage.",
    ],
    source: { label: "OWASP: session management", url: "https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html" },
  }),
  term({
    id: "password-hash",
    topic: "backend",
    say: "If someone steals the database, can they read the passwords?",
    term: "Password hashing",
    ask: "“Are passwords hashed with Argon2 or bcrypt, with a salt?”",
    answer:
      "A one-way calculation: from the password to a value, but not back. At login you calculate again and compare. A **salt** (random extra) makes equal passwords look different. It should be **slow** on purpose, so guessing is expensive.",
    examples: [
      "**Different from encryption,** which can be undone with a key.",
      "**Bad sign:** a “forgot password” email that contains your old password.",
    ],
    source: { label: "OWASP: password storage", url: "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html" },
  }),
  term({
    id: "sql-injection",
    topic: "backend",
    say: "Someone typed code into the search box, and the database ran it.",
    term: "SQL injection",
    ask: "“Use parameters in every query. Never glue text into SQL.”",
    answer:
      "Input is built into a database command and becomes part of it. The cure: send command and values **separately** (parameterised queries). Most database libraries do it for you, until somebody writes a raw query.",
    examples: [
      "The name `'; DROP TABLE orders; --` must stay just an odd name.",
      "**Same idea elsewhere:** text that runs as code on a page is called XSS.",
    ],
    source: { label: "OWASP: SQL injection prevention", url: "https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html" },
  }),
  term({
    id: "cors",
    topic: "backend",
    say: "It works in my API tool, but the browser blocks it.",
    term: "CORS",
    ask: "“Add our app's address to the allowed origins, not a star.”",
    answer:
      "By default, a page's scripts may not read answers from another site. With CORS, the **server** says which sites may. Only browsers check this, so other tools work. It isn't a login: it protects the visitor, not your API.",
    examples: [
      "`Access-Control-Allow-Origin: https://app.example.com`.",
      "**Often misleading:** the server crashed and sent no headers, so the browser reports CORS. Look at the server's log first.",
    ],
    source: { label: "MDN: CORS", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS" },
  }),
  term({
    id: "normalisation",
    topic: "backend",
    say: "The customer's address is saved in five places, and two are wrong.",
    term: "Normalisation",
    ask: "“Store it once and link to it, except on invoices, where we need a copy.”",
    answer:
      "Keep every fact in **one** place and point to it. Then nothing can contradict itself. Sometimes you copy on purpose (denormalise): for speed, or because the old value must stay.",
    examples: [
      "**Copy on purpose:** an invoice keeps the price and address of that day, even if the customer moves.",
      "**Copy by accident:** the city name in each order, spelled three ways.",
    ],
  }),
  term({
    id: "join",
    topic: "backend",
    say: "I need each order together with its customer's name.",
    term: "Join",
    ask: "“Join orders with customers. And what about orders without a customer?”",
    answer:
      "Combines rows from several tables by a shared value. **Inner join:** only pairs that match. **Left join:** everything from the first table, even without a partner. Missing rows in a report are often an inner join that should have been a left one.",
    examples: [
      "Customers with their orders: inner loses those who never ordered, left keeps them.",
      "**Double totals:** two joins at once can count rows several times.",
    ],
    source: { label: "PostgreSQL: joins between tables", url: "https://www.postgresql.org/docs/current/tutorial-join.html" },
  }),
  term({
    id: "orm",
    topic: "backend",
    say: "I want to write code, not SQL.",
    term: "ORM",
    ask: "“Use the ORM for the everyday things, and plain SQL for the report.”",
    answer:
      "A library that turns tables into objects of your language (object-relational mapper). Quick, safe against injection and typed. The price: you don't see which queries it sends, and it's easy to cause far too many.",
    examples: [
      "Prisma, Drizzle and Django's ORM are examples.",
      "**Habit:** switch on the query log once for each new page. Is it 2 or 200?",
    ],
  }),
  term({
    id: "upsert",
    topic: "backend",
    say: "If it exists, update it. If not, create it.",
    term: "Upsert",
    ask: "“Make the import an upsert on the phone number, so running it twice is safe.”",
    answer:
      "Insert or update in **one** step. That closes the gap between “Is it there?” and “Then create it”, where two requests can get in each other's way. It needs a value that must be unique.",
    examples: [
      "Reading in the same price list again changes prices and makes no duplicates.",
      "**In PostgreSQL:** `INSERT … ON CONFLICT (phone) DO UPDATE …`.",
    ],
    source: { label: "PostgreSQL: INSERT", url: "https://www.postgresql.org/docs/current/sql-insert.html" },
  }),
  term({
    id: "soft-delete",
    topic: "backend",
    say: "Mark it as deleted, but don't really remove it.",
    term: "Soft delete",
    ask: "“Soft delete for 30 days, then remove it for good.”",
    answer:
      "The row stays and gets a date in `deleted_at`. Undo becomes easy. The price: **every** query must leave those rows out, and unique values are still taken. If someone asks for their data to be erased, it has to really go.",
    examples: [
      "The recycle bin of your computer.",
      "**Typical bug:** deleted customers show up in the export, because one query forgot the condition.",
    ],
  }),
  term({
    id: "row-level-security",
    topic: "backend",
    say: "Each shop must only ever see its own rows.",
    term: "Row-level security",
    ask: "“Turn on row-level security, so a forgotten filter can't leak data.”",
    answer:
      "The **database itself** checks for each row whether you may see it. So a forgotten condition in the code returns nothing, instead of someone else's data. A second safety net, not a reason to stop checking in the code.",
    examples: [
      "Rule: `shop_id` must equal the shop of whoever is logged in.",
      "**Test the refusal:** log in as shop A and ask for an order of shop B.",
    ],
    source: { label: "PostgreSQL: row security", url: "https://www.postgresql.org/docs/current/ddl-rowsecurity.html" },
  }),
  term({
    id: "presigned-url",
    topic: "backend",
    say: "Let the phone upload the photo straight to storage.",
    term: "Presigned URL",
    ask: "“Give the app a presigned URL, valid for five minutes, images only.”",
    answer:
      "A link that allows **one** action for a **short** time, such as uploading this file. The large file doesn't pass through your server, and the storage key stays secret. Check size and type anyway.",
    examples: [
      "Like a guest card that opens only one door, and only today.",
      "**Also for reading:** an invoice PDF that can't be opened for ever by anyone with the link.",
    ],
    source: { label: "AWS: presigned URLs", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html" },
  }),
  term({
    id: "encryption",
    topic: "backend",
    say: "Can anyone read it on the way, or on the disk?",
    term: "Encryption in transit and at rest",
    ask: "“Is it encrypted in transit and at rest, and who holds the keys?”",
    answer:
      "**In transit:** on its way, by HTTPS. **At rest:** on the disk and in the backups. Neither helps against someone who's logged in to your app. **End-to-end** goes further: only sender and receiver can read it, and you can't.",
    examples: [
      "A sealed letter on its way, and a locked cabinet when it arrives.",
      "**Price of end-to-end:** you can't search it or restore it when someone loses their key.",
    ],
  }),
  term({
    id: "optimistic-locking",
    topic: "backend",
    say: "Two people edited the same order, and the second one wiped out the first.",
    term: "Optimistic locking",
    ask: "“Add a version number, and tell the second person that it has changed.”",
    answer:
      "Nobody is locked out. On saving, you check whether the version is still the one you loaded. If not, it's refused and people decide. Fits when it seldom happens. Pessimistic locking lets only one person in at a time.",
    examples: [
      "`UPDATE orders … WHERE id = 7 AND version = 3`. No row changed? Someone was faster.",
      "**On screen:** “Asha changed this 2 minutes ago. See her version” is better than “Error 409”.",
    ],
  }),
  term({
    id: "connection-pool",
    topic: "backend",
    say: "Too many visitors, and the database says it has no connections left.",
    term: "Connection pool",
    ask: "“Put a pool in front of the database, and close transactions quickly.”",
    answer:
      "Opening a connection to a database is slow and their number is limited. A pool keeps some open and lends them out. Serverless functions make it worse, because each copy brings its own; an outside pool helps there.",
    examples: [
      "A few shared taxis instead of one car each.",
      "**Hidden cause:** a request keeps its connection while waiting for an email service.",
    ],
  }),
  term({
    id: "health-check",
    topic: "backend",
    say: "How does the system notice that the server is broken?",
    term: "Health check",
    ask: "“Does the health check only say ‘on’, or does it test the database too?”",
    answer:
      "An address that answers whether a service is fit to work. The platform asks every few seconds and sends visitors elsewhere, or restarts it. **Alive** (it's running) and **ready** (it may get visitors) are two questions.",
    examples: [
      "`GET /health` → `200 OK`.",
      "**Danger:** if it also tests the database, a short hiccup there restarts all servers at once.",
    ],
  }),
  term({
    id: "staging",
    topic: "backend",
    say: "Try it somewhere that looks real but isn't.",
    term: "Staging environment",
    ask: "“Test the migration on staging with a copy of realistic data first.”",
    answer:
      "A second copy of the system, as close to the real one (production) as possible, for testing. It never quite matches, because the amounts of data and the visitors are missing. So release carefully all the same.",
    examples: [
      "**Never:** real customers' data copied there without hiding names and numbers.",
      "**Preview links** for every change do part of the same job for the frontend.",
    ],
  }),
  term({
    id: "oauth",
    topic: "backend",
    say: "Log in with Google, without giving us the Google password.",
    term: "OAuth",
    ask: "“Ask only for the email scope, and for the calendar later, when it's needed.”",
    answer:
      "People allow an app to use certain things at another service without handing over the password. The app gets a token with limits (scopes). For **logging in**, OpenID Connect sits on top and says who someone is.",
    examples: [
      "A valet key: it starts the car but doesn't open the boot.",
      "**More permissions, fewer people.** Asking for all contacts at login scares them off.",
    ],
    source: { label: "OAuth: what is OAuth 2.0", url: "https://oauth.net/2/" },
  }),
  term({
    id: "backup-restore",
    topic: "backend",
    say: "If the database disappears tonight, what do we lose?",
    term: "Backup and restore (RPO and RTO)",
    ask: "“How old may the backup be, and when did we last try restoring it?”",
    answer:
      "Two numbers: how much data you may lose (**RPO**, for example one hour) and how long it may take until it works again (**RTO**). A backup nobody has ever restored is only a hope. Keep one copy in another account.",
    examples: [
      "A copy on the same server helps against a typo, not against losing the server.",
      "**Practice:** once a quarter, restore into an empty database and stop the time.",
    ],
  }),
  term({
    id: "load-balancer",
    topic: "architecture",
    say: "Share the visitors between several servers.",
    term: "Load balancer",
    ask: "“Put two servers behind a load balancer, so we can update one at a time.”",
    answer:
      "Stands in front and spreads requests over several servers. It leaves out those that don't answer. That needs servers that remember nothing of their own about a visitor.",
    examples: [
      "The person at the entrance who sends you to a free counter.",
      "**A side benefit:** releasing without a break, one server after another.",
    ],
  }),
  term({
    id: "horizontal-scaling",
    topic: "architecture",
    say: "More servers, or one bigger server?",
    term: "Horizontal and vertical scaling",
    ask: "“Let's go one size bigger first; that's an hour, not a month.”",
    answer:
      "**Vertical:** a stronger machine. Simple, but it has a limit and remains a single one. **Horizontal:** more machines. It goes further and survives a failure, but it needs shared storage and more care.",
    examples: [
      "One stronger ox or a team of oxen.",
      "**Often neither:** one missing index was the reason. Measure before you buy.",
    ],
  }),
  term({
    id: "stateless",
    topic: "architecture",
    say: "It shouldn't matter which server I land on.",
    term: "Stateless",
    ask: "“Move the cart out of the server's memory, so that any server can answer.”",
    answer:
      "The server keeps nothing between two requests; what must stay is in the database, a cache or the request itself. That way you can add, remove and restart servers at any time.",
    examples: [
      "**Not stateless:** uploaded files on the server's own disk. After the restart they're gone.",
      "A call centre where every agent sees your file, so you needn't reach the same one.",
    ],
  }),
  term({
    id: "single-point-of-failure",
    topic: "architecture",
    say: "If this one thing breaks, everything stops.",
    term: "Single point of failure",
    ask: "“What are our single points of failure, and which are worth fixing?”",
    answer:
      "A part with no replacement whose failure takes everything with it. It can be a server, a service or **a person** who alone knows the password. Not each one must go; compare the cost with the damage.",
    examples: [
      "Everything runs twice, but the domain is registered to a former employee's email.",
      "**Quick test:** go through the drawing, cross out one box, and ask what still works.",
    ],
  }),
  term({
    id: "availability",
    topic: "architecture",
    say: "How often may it be down?",
    term: "Availability (the nines)",
    ask: "“Do we need 99.9%? That's about 43 minutes a month.”",
    answer:
      "The share of time in which it works. Each extra nine is about ten times harder. 99% is roughly 7 hours a month, 99.9% about 43 minutes, 99.99% about 4. Choose by what a minute costs, and count planned breaks too.",
    examples: [
      "A school app at 3 am can be down. A payment system at a festival can't.",
      "**In a chain** it multiplies: three services with 99.9% each make about 99.7%.",
    ],
    source: { label: "Google SRE: availability table", url: "https://sre.google/sre-book/availability-table/" },
  }),
  term({
    id: "slo",
    topic: "architecture",
    say: "How good is good enough, before we stop and repair it?",
    term: "Service level objective (SLO)",
    ask: "“Our objective: 99.5% of orders saved in under a second, over 30 days.”",
    answer:
      "A goal for reliability that you set yourself. What's left over is the **error budget**: as long as it lasts, release boldly; when it's used up, stability comes first. An **SLA** is the promise to customers, with consequences.",
    examples: [
      "99.5% of 10,000 orders means 50 may fail or be slow.",
      "**Good goal:** seen from the user. “Processor below 70%” helps nobody.",
    ],
    source: { label: "Google SRE: service level objectives", url: "https://sre.google/sre-book/service-level-objectives/" },
  }),
  term({
    id: "event-driven",
    topic: "architecture",
    say: "When an order comes in, several things should happen by themselves.",
    term: "Event-driven (publish and subscribe)",
    ask: "“Publish ‘order placed’, and let email and stock listen to it.”",
    answer:
      "One part announces that something **has happened**; others listen and react, and the first needn't know them. New listeners are easy to add. The price: it's harder to follow, and messages can come twice or late.",
    examples: [
      "A bell in a school: it rings once, and each class does its own thing.",
      "**Too early:** three steps in one small app. Simply call one after another.",
    ],
    source: { label: "Martin Fowler: event-driven", url: "https://martinfowler.com/articles/201701-event-driven.html" },
  }),
  term({
    id: "backward-compatible",
    topic: "architecture",
    say: "The old app must keep working after we change the server.",
    term: "Backward compatibility",
    ask: "“Is this change backward compatible? Old phone versions stay around for months.”",
    answer:
      "New versions still understand the old ones. **Safe:** adding an optional field. **Breaking:** renaming, removing, or making something required. If you have to break it: offer both for a while, watch who still uses the old one, then switch it off.",
    examples: [
      "`name` becomes `first_name` and `last_name`: send all three until nobody reads `name`.",
      "**Phone apps** can't be updated by you. That makes it most important there.",
    ],
  }),
  term({
    id: "ci-cd",
    topic: "architecture",
    say: "Every change should be tested and released by itself.",
    term: "CI/CD",
    ask: "“Let the pipeline run types, tests and a build before anything is merged.”",
    answer:
      "**Continuous integration:** each change is tested automatically with everybody else's. **Continuous delivery:** what passes can go out at the press of a button, or by itself. Many small releases are safer than one large one, because you know what broke it.",
    examples: [
      "A change of 20 lines breaks something: found in minutes. 5,000 lines: found in days.",
      "**Keep it quick:** if it takes 40 minutes, people find ways around it.",
    ],
    source: { label: "Martin Fowler: continuous integration", url: "https://martinfowler.com/articles/continuousIntegration.html" },
  }),
  term({
    id: "blue-green",
    topic: "architecture",
    say: "Have the new version ready beside the old one, then switch over.",
    term: "Blue-green deployment",
    ask: "“Go blue-green, so we can switch back in seconds.”",
    answer:
      "Two equal environments: one serves everybody, the new version is prepared in the other. Then you switch. If something's wrong, you switch back. The database is shared, so it must suit **both**. A **canary** instead begins with a small share of people.",
    examples: ["A stage with two sets on a turntable.", "**Price:** for a short time, everything runs twice."],
    source: { label: "Martin Fowler: blue-green deployment", url: "https://martinfowler.com/bliki/BlueGreenDeployment.html" },
  }),
  term({
    id: "infrastructure-as-code",
    topic: "architecture",
    say: "Nobody knows any more how this server was set up.",
    term: "Infrastructure as code",
    ask: "“Write it down as code, so that we can build it again in an hour.”",
    answer:
      "Servers, databases and permissions are described in files and created from them. Changes can be reviewed, repeated and undone. Clicking by hand is fine for trying things out, not for what must last.",
    examples: [
      "A recipe instead of “I just put in some of everything”.",
      "**Drift:** someone changes something by hand, and the files no longer tell the truth.",
    ],
  }),
  term({
    id: "read-replica",
    topic: "architecture",
    say: "Reports make the app slow for everyone.",
    term: "Read replica",
    ask: "“Send the reports to a read replica, and keep payments on the main one.”",
    answer:
      "A copy of the database that follows along and only answers questions. It takes load off the main one. It's **slightly behind**, so someone may not see what they've just saved.",
    examples: [
      "**Fix for that:** for a few seconds after saving, that person reads from the main one.",
      "It helps with much **reading**. For much **writing** you need something else.",
    ],
  }),
  term({
    id: "circuit-breaker",
    topic: "architecture",
    say: "The other service is down, and now ours hangs as well.",
    term: "Circuit breaker",
    ask: "“Add a circuit breaker: after five failures, stop asking for 30 seconds.”",
    answer:
      "After several failures, the app stops asking for a while and answers straight away with a fallback. Then it tries carefully again. It protects you from waiting, and the other side from a flood just as it's getting up.",
    examples: [
      "Named after the fuse in the house: better one dark room than a fire.",
      "**Goes with** a time limit and retries with growing gaps.",
    ],
    source: { label: "Martin Fowler: circuit breaker", url: "https://martinfowler.com/bliki/CircuitBreaker.html" },
  }),
  term({
    id: "graceful-degradation",
    topic: "architecture",
    say: "If one part fails, the rest should carry on.",
    term: "Graceful degradation",
    ask: "“If recommendations fail, hide that row and leave the page alone.”",
    answer:
      "The product loses something but doesn't fall over. You decide beforehand what's essential and what's extra. An extra part must never be able to bring down the essential one.",
    examples: [
      "An escalator that stops is still a staircase.",
      "**Shop:** without reviews you can still buy. Without prices you can't.",
    ],
  }),
  term({
    id: "local-first",
    topic: "architecture",
    say: "It should work without internet and sync later.",
    term: "Local-first",
    ask: "“Save on the device first, sync in the background, and show what's still waiting.”",
    answer:
      "The device holds the real data, and the server is there to exchange it. It feels instant and works offline. The hard part is **conflicts**: two devices changed the same thing. Decide a rule for each type of data.",
    examples: [
      "Notes: keep both versions. A tick: the latest wins. Stock: count changes, don't overwrite.",
      "**Not always right:** the last seat on a flight needs one place that decides.",
    ],
    source: { label: "Ink & Switch: local-first software", url: "https://www.inkandswitch.com/essay/local-first/" },
  }),
  term({
    id: "strangler-fig",
    topic: "architecture",
    say: "Replace the old system bit by bit, not all at once.",
    term: "Strangler fig pattern",
    ask: "“Let's move invoices first and leave the rest in the old system.”",
    answer:
      "The new grows around the old. Piece by piece, requests go to the new part, until the old one can be switched off. There's something usable at any time, and you can stop. Named after a plant that grows around a tree.",
    examples: [
      "**Order:** first something small but real, not the hardest part.",
      "**Danger:** stopping at 80%. Then you look after two systems for ever.",
    ],
    source: { label: "Martin Fowler: strangler fig", url: "https://martinfowler.com/bliki/StranglerFigApplication.html" },
  }),
  term({
    id: "system-prompt",
    topic: "ai",
    say: "The standing instructions that the AI gets before anyone types.",
    term: "System prompt",
    ask: "“Put the tone and the limits into the system prompt, with two examples.”",
    answer:
      "The instruction from the developer that applies to the whole conversation: role, tone, rules, what it mustn't do. It guides strongly but **isn't a lock**. Anything that must never happen has to be prevented in code. Keep secrets out of it.",
    examples: [
      "“You help shop staff. Answer briefly. If you don't know a price, say so.”",
      "**Common fault:** 60 rules that contradict each other. Fewer, with the reason, work better.",
    ],
    source: { label: "Claude docs: prompting best practices", url: "https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices" },
  }),
  term({
    id: "temperature",
    topic: "ai",
    say: "I ask the same thing twice and get different answers.",
    term: "Temperature",
    ask: "“Set a low temperature for sorting messages, if the model lets us.”",
    answer:
      "A setting for how freely the model chooses among likely words. Low: steadier. High: more varied. Even at 0, answers aren't guaranteed to be identical, and steadier doesn't mean more correct. Some newer models no longer offer it.",
    examples: [
      "**Low:** reading an amount from a bill. **Higher:** ten ideas for a name.",
      "**Not a cure** for wrong facts. Give it the right source instead.",
    ],
    source: { label: "Claude docs: glossary", url: "https://platform.claude.com/docs/en/about-claude/glossary" },
  }),
  term({
    id: "grounding",
    topic: "ai",
    say: "It should answer from our documents, not from memory.",
    term: "Grounding",
    ask: "“Ground it in the return policy, and quote the line it used.”",
    answer:
      "Tying the answer to sources you supply, and showing where it comes from. It makes mistakes rarer and easier to check. If there's nothing in the source, “I can't find that” must be an allowed answer.",
    examples: [
      "An open-book exam instead of one from memory.",
      "**Still check:** a source can be quoted and yet be misunderstood.",
    ],
  }),
  term({
    id: "chunking",
    topic: "ai",
    say: "The document is too long. Which pieces do we search?",
    term: "Chunking",
    ask: "“Cut at the headings, and keep the title with every chunk.”",
    answer:
      "Dividing long texts into pieces that can be found one by one. Too small: the meaning is lost. Too large: the answer drowns. Cut where the **subject** changes, not after a fixed number of letters.",
    examples: [
      "“It is valid for 14 days.” What is? With the heading “Returns” in front, the piece makes sense.",
      "When search gives poor answers, look at the pieces it found before you change the model.",
    ],
    source: { label: "Anthropic: contextual retrieval", url: "https://www.anthropic.com/engineering/contextual-retrieval" },
  }),
  term({
    id: "reranking",
    topic: "ai",
    say: "It finds 50 roughly right pieces, but the best one is number 12.",
    term: "Reranking",
    ask: "“Fetch 50, rerank, and give the model the best five.”",
    answer:
      "A second, more careful sorting. The first search is quick and coarse; the reranker compares each hit with the question itself. Better quality for a bit more time and money.",
    examples: [
      "Sorting job applications: first a quick look through the pile, then reading ten properly.",
      "**Only worth it** if the right piece is among the 50 at all. Check that first.",
    ],
  }),
  term({
    id: "prompt-caching",
    topic: "ai",
    say: "We send the same long instructions every time and pay for them every time.",
    term: "Prompt caching",
    ask: "“Put the fixed part first, so that prompt caching can work.”",
    answer:
      "The provider remembers the beginning of a request that repeats and charges much less for it next time. It has to be **exactly** the same from the start, so what changes goes at the end.",
    examples: [
      "**Broken by one line:** the current time at the very top makes each request new.",
      "It's the reading of the input that gets cheaper and faster, not the writing of the answer.",
    ],
    source: { label: "Claude docs: prompt caching", url: "https://platform.claude.com/docs/en/build-with-claude/prompt-caching" },
  }),
  term({
    id: "multimodal",
    topic: "ai",
    say: "It should understand photos, not only text.",
    term: "Multimodal",
    ask: "“Is the model good enough at our photos of bills? Let's test 30 real ones.”",
    answer:
      "A model that takes in several kinds of input, such as text, images and sound. That often replaces a separate text-recognition step. Small print, tables and exact counting remain weak points, so check numbers.",
    examples: [
      "A photo of a handwritten bill becomes a list of items.",
      "**Costs:** images count as tokens too. Make them only as large as needed.",
    ],
    source: { label: "Claude docs: vision", url: "https://platform.claude.com/docs/en/build-with-claude/vision" },
  }),
  term({
    id: "guardrails",
    topic: "ai",
    say: "It must never do certain things, whatever people type.",
    term: "Guardrails",
    ask: "“Which guardrails are in code, and which are only in the prompt?”",
    answer:
      "Limits around the model: checks on what goes in, what comes out and what it may do. The strongest are ordinary code, such as “refund at most ₹500” in the tool itself. An instruction alone is only a request.",
    examples: [
      "A crash barrier on a bend. A sign saying “drive carefully” is the prompt.",
      "**Too tight** is a fault as well: if it refuses ordinary questions, people leave.",
    ],
  }),
  term({
    id: "llm-judge",
    topic: "ai",
    say: "Can one AI mark another AI's answers?",
    term: "LLM as a judge",
    ask: "“Use a judge for tone, and compare it with 50 marks of our own first.”",
    answer:
      "A model scores answers against rules you've written. That's quick and works for things code can't check. It has habits, for example liking long answers. So compare it with people's marks, and ask for clear yes-or-no questions.",
    examples: [
      "**Good question:** “Does the answer name the delivery date? Yes or no.” **Poor:** “How good is it, 1 to 10?”",
      "This app does it too: your score comes from a model, so a borderline answer can get a different mark.",
    ],
    source: { label: "Claude docs: develop tests", url: "https://platform.claude.com/docs/en/test-and-evaluate/develop-tests" },
  }),
  term({
    id: "golden-set",
    topic: "ai",
    say: "We need examples where we know the right answer.",
    term: "Golden dataset",
    ask: "“Collect 50 real cases with agreed answers before we change the prompt.”",
    answer:
      "A small, carefully checked collection of inputs with the right answers, to measure every change against. Take real cases, difficult ones too, and add each new mistake. Don't use the same examples in the prompt, or you'll be testing memory.",
    examples: [
      "50 customer messages, sorted by two people who agree.",
      "**It gets old:** new products and new questions belong in it.",
    ],
  }),
  term({
    id: "model-routing",
    topic: "ai",
    say: "Why use the most expensive model for simple questions?",
    term: "Model routing",
    ask: "“Route the easy ones to a small model, and measure what we lose.”",
    answer:
      "Choosing the model by the job: small and quick for simple things, strong for difficult ones. It saves money and time. The switch itself can be wrong, so begin with one model and only split once cost or speed really hurt.",
    examples: [
      "**Simple:** which topic is this message? **Difficult:** compare three contracts.",
      "**Easiest version:** decide by feature, not by question.",
    ],
    source: { label: "Anthropic: building effective agents", url: "https://www.anthropic.com/research/building-effective-agents" },
  }),
  term({
    id: "streaming",
    topic: "ai",
    say: "The words should appear while it's still writing.",
    term: "Streaming",
    ask: "“Stream the answer, and let people stop it halfway.”",
    answer:
      "The answer is sent in pieces as it's made. It isn't finished sooner, but feels much faster, because reading starts at once. Harder when the result has to be checked as a whole first.",
    examples: [
      "**Fits:** a chat answer. **Doesn't fit:** an amount to be booked.",
      "**On screen:** half-finished tables and code need to be shown without jumping.",
    ],
    source: { label: "Claude docs: streaming", url: "https://platform.claude.com/docs/en/build-with-claude/streaming" },
  }),
  term({
    id: "mcp",
    topic: "ai",
    say: "One standard way to plug tools into any AI app.",
    term: "Model Context Protocol (MCP)",
    ask: "“Is there an MCP server for it, and what is it allowed to do?”",
    answer:
      "An open standard for connecting AI apps to tools and data. Build the connection once and it works in several apps. It carries the same risks as any access: give it little, and only trust servers you know.",
    examples: [
      "Like USB: one plug instead of a cable for each device.",
      "**Caution:** text that comes from a tool may contain hidden instructions.",
    ],
    source: { label: "Model Context Protocol", url: "https://modelcontextprotocol.io/docs/getting-started/intro" },
  }),
  term({
    id: "context-engineering",
    topic: "ai",
    say: "It has all the information, and still misses the important part.",
    term: "Context engineering",
    ask: "“What does the model really need for this step? Let's leave out the rest.”",
    answer:
      "Deciding what the model sees at each step: instructions, documents, history, tools. More isn't better; what matters gets lost among what doesn't. Wording a prompt is one part of it.",
    examples: [
      "Give a new colleague the three pages they need, not the whole archive.",
      "**In long conversations:** summarise what's old and look things up when they're needed.",
    ],
    source: { label: "Anthropic: effective context engineering", url: "https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents" },
  }),
  term({
    id: "knowledge-cutoff",
    topic: "ai",
    say: "It doesn't know about something that happened last month.",
    term: "Knowledge cutoff",
    ask: "“That's after its cutoff. Give it the page, or let it search.”",
    answer:
      "The date up to which a model has learned. It knows nothing later unless you give it to it. It can still sound certain and name an old version. For prices, laws and libraries, always supply current information.",
    examples: [
      "A brilliant book from last year: it's no use for today's weather.",
      "**In coding:** give it the current documentation, or it'll write for last year's version.",
    ],
  }),
  term({
    id: "subagent",
    topic: "ai",
    say: "Let another AI go and look, and only bring back the result.",
    term: "Subagent",
    ask: "“Let a subagent search the files, so the main one keeps a clear head.”",
    answer:
      "A helper with its own, empty memory for one part of the job. It reads a lot and returns a little. Useful for searching and for independent pieces. It costs extra tokens, and it knows only what you tell it.",
    examples: [
      "You send someone to the archive and want one page back, not all the folders.",
      "**Doesn't fit:** steps that depend closely on each other. The details get lost in between.",
    ],
    source: { label: "Anthropic: multi-agent research system", url: "https://www.anthropic.com/engineering/multi-agent-research-system" },
  }),
];
