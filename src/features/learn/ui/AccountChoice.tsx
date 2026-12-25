import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  providerAccountsDefaultFirst,
  subscribeProviderAccounts,
  supportsProviderAccounts,
} from "../../providers/model/providerAccounts";
import { OPEN_PROVIDER_SETTINGS_EVENT } from "../../providers/ui/ProviderCheckIndicator";
import { HARNESS_TITLE } from "../../sessions/model/session";
import { Check, ChevronDown, Plus } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { learnAccountId } from "../model/prefs";
import { useLearnPage } from "./learnPage";
import { FOCUS_RING } from "./parts";

const ROW = `flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-content hover:bg-content/5 ${FOCUS_RING}`;

function moveFocus(event: KeyboardEvent<HTMLDivElement>): void {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
  const at = rows.findIndex((row) => row === document.activeElement);
  const step = event.key === "ArrowDown" ? 1 : -1;
  rows[at < 0 ? 0 : (at + step + rows.length) % rows.length]?.focus();
}

/**
 * Whose plan answers in Learn. Always visible for Claude and Codex, even with
 * one account, so it is clear which one is used and how to add another.
 */
export function AccountChoice(): ReactNode {
  const { agent, setAgent } = useLearnPage();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [, setRevision] = useState(0);
  useEffect(() => subscribeProviderAccounts(() => setRevision((revision) => revision + 1)), []);

  const { provider } = agent;
  if (!supportsProviderAccounts(provider)) return null;
  const accounts = providerAccountsDefaultFirst(provider);
  const accountId = learnAccountId(agent);
  const current = accounts.find((account) => account.id === accountId) ?? accounts[0];
  const interactive = provider === "claude";
  const close = (): void => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${HARNESS_TITLE[provider]} account: ${current.label}${interactive ? ", Interactive" : ""}`}
        title={`Choose the ${HARNESS_TITLE[provider]} account`}
        onClick={() => setOpen((value) => !value)}
        className={`flex h-6.5 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-[12px] transition-colors ${
          open ? "bg-content/8 text-content" : "text-content/55 hover:bg-content/8 hover:text-content"
        } ${FOCUS_RING}`}
      >
        <span className="max-w-40 truncate">{current.label}</span>
        {interactive ? <span className="shrink-0 text-content/45">Interactive</span> : null}
        <ChevronDown aria-hidden className="size-3 shrink-0 text-content/50" strokeWidth={1.75} />
      </button>
      {open ? (
        <Popover
          anchor={trigger}
          side="bottom"
          align="end"
          width={264}
          autoFocus
          onDismiss={(reason) => (reason === "escape" ? close() : setOpen(false))}
          role="menu"
          aria-label={`${HARNESS_TITLE[provider]} account`}
          tabIndex={-1}
          onKeyDown={moveFocus}
          className="p-1"
        >
          <p className="px-2 pb-1 pt-1.5 text-[11px] text-content/50">{HARNESS_TITLE[provider]} account</p>
          {accounts.map((account) => {
            const selected = account.id === current.id;
            return (
              <button
                key={account.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                title={account.label}
                onClick={() => {
                  setAgent({ ...agent, accountId: account.id });
                  close();
                }}
                className={ROW}
              >
                <span className="min-w-0 flex-1 truncate">{account.label}</span>
                {selected ? <Check aria-hidden className="size-3.5 shrink-0 text-content/70" strokeWidth={1.75} /> : null}
              </button>
            );
          })}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new Event(OPEN_PROVIDER_SETTINGS_EVENT));
            }}
            className={ROW}
          >
            <span className="min-w-0 flex-1 truncate text-content/70">Add an account in Settings</span>
            <Plus aria-hidden className="size-3.5 shrink-0 text-content/55" strokeWidth={1.75} />
          </button>
          {interactive ? (
            <p className="px-2 pb-1.5 pt-1 text-[11px] leading-4 text-content/50">
              Learn always uses Claude Interactive: Claude Code itself, signed in with this account.
            </p>
          ) : null}
        </Popover>
      ) : null}
    </>
  );
}
