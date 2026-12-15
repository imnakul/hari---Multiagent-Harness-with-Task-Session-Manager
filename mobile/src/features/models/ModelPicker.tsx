import { Host as UniversalHost, Slider as UniversalSlider } from "@expo/ui";
import { Host, Slider } from "@expo/ui/swift-ui";
import { accessibilityLabel, tint } from "@expo/ui/swift-ui/modifiers";
import * as Haptics from "@/ui/haptics";
import { router } from "expo-router";
import { Fragment, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AccentSwitch } from "@/ui/AccentSwitch";

import { ProviderLogo } from "@/features/sessions/ProviderLogo";
import { SettingsPage } from "@/features/settings/SettingsUI";
import { useDefaultModel } from "@/features/settings/defaultModel";
import { projectForRoute } from "@/features/workspace/routing";
import { useWorkspace } from "@/features/workspace/WorkspaceProvider";
import { Icon, type IconName } from "@/ui/Icon";
import { withAlpha, themedStyles, useColors } from "@/ui/theme";

import {
  effortSetting,
  fastSetting,
  otherSettings,
  settingValue,
  withModel,
} from "./modelChoice";
import { ACCESS_MODES } from "./access";
import { useSessionChoice } from "./sessionChoice";
import type { CatalogModel, ModelPick, RuntimeMode } from "./types";
import type { Harness } from "@/features/workspace/types";
import { ProviderModels } from "./ProviderModels";
import { useModelCatalog } from "./useModelCatalog";
import { AccountPicker } from "./AccountPicker";
import { useAccountUsage } from "./useAccountUsage";

/** Efforts past "high" in amber, as the desktop's effort tiles warm up. */
const HOT_EFFORT = /^(xhigh|max|ultra|ultracode|ultrathink)$/;

/** An option with its choices, each with an icon and a line under it if it has them. */
type Option = {
  id: string;
  label: string;
  value: string;
  description?: string;
  choices: {
    value: string;
    label: string;
    hint?: string;
    icon?: IconName;
    /** Shown in amber: efforts past high, full access. */
    warm?: boolean;
  }[];
  onPick: (value: string) => void;
  /** Drawn as the effort slider, or as a switch between its two choices, off then on. */
  control?: "slider" | "switch";
};

/**
 * What the picker's two screens share: the desktop's models, the session's
 * choice, and the chosen model's options and access. Each change goes
 * straight to the session, or to the new one about to start.
 */
function useModelPicker(
  projectId: string | undefined,
  sessionId: string | undefined,
) {
  const { projects, allProjects } = useWorkspace();
  // Fork (Hari, L-510): a schedule can be for any of the computer's
  // projects, not only the ones this phone's workspace shows; looked up in
  // the workspace alone, such a project's models were never asked for and
  // the picker spun for ever.
  const project = projectForRoute(projects, projectId) ?? projectForRoute(allProjects, projectId);
  // A Mono's conversation needs no project: the desktop answers for it alone.
  const mono = sessionId?.startsWith("mono:") ? sessionId.slice("mono:".length) : undefined;
  const { catalog, error, stale } = useModelCatalog(project?.id ?? (mono && sessionId), sessionId);
  const { chosen, access, accounts, pickModel, pickAccess, pickAccount } =
    useSessionChoice(project, sessionId);

  const choice = chosen?.pick ?? catalog?.current ?? null;
  const model = catalog?.models.find((entry) => entry.id === choice?.model);
  const effort = effortSetting(model);
  const fast = fastSetting(model);
  const others = otherSettings(model);
  // fx has no permissions, so the desktop shows no picker for it.
  const showAccess = choice?.harness !== "fx";
  const providerAccounts =
    catalog?.accounts?.filter(
      (account) => account.provider === choice?.harness,
    ) ?? [];
  const accountId = choice
    ? (accounts[choice.harness] ??
      (sessionId && catalog?.current.harness === choice.harness
        ? catalog.current.providerAccountId
        : catalog?.selectedAccounts?.[choice.harness]) ??
      "default")
    : "default";
  const selectAccount = (id: string) => {
    if (!choice || (!project && !mono) || id === accountId) return;
    const name = model?.name ?? choice.model;
    pickAccount(choice, name, id);
    if (mono) router.dismissTo({ pathname: "/mono/[monoId]", params: { monoId: mono } });
    else if (sessionId && project)
      router.dismissTo({
        pathname: "/project/[projectId]",
        params: { projectId: project.id },
      });
  };

  // Only the model's part: permissions are set apart.
  const update = ({ harness, model, modelSettings }: ModelPick) => {
    const name =
      catalog?.models.find((entry) => entry.id === model)?.name ?? model;
    pickModel({ harness, model, modelSettings }, name);
  };
  const setSetting = (id: string, settingValue: string) => {
    if (!choice) return;
    update({
      ...choice,
      modelSettings: { ...choice.modelSettings, [id]: settingValue },
    });
  };
  const pick = (entry: CatalogModel) => {
    if (!choice || entry.id === choice.model) return;
    void Haptics.selectionAsync();
    update(withModel(choice, entry));
  };

  const options: Option[] = !choice
    ? []
    : [
        ...(effort
          ? [
              {
                id: effort.id,
                label: effort.label,
                value: settingValue(choice, effort),
                description: effort.description,
                choices: effort.options.map((option) => ({
                  ...option,
                  warm: HOT_EFFORT.test(option.value),
                })),
                control: "slider" as const,
                onPick: (next: string) => setSetting(effort.id, next),
              },
            ]
          : []),
        ...(fast
          ? [
              {
                id: fast.setting.id,
                label: "Fast mode",
                value: settingValue(choice, fast.setting),
                choices: [
                  {
                    value: fast.off,
                    label: "Off",
                    hint: "Standard speed and cost.",
                  },
                  {
                    value: fast.on,
                    label: "On",
                    hint: "Quicker replies, at a higher cost.",
                  },
                ],
                onPick: (next: string) => setSetting(fast.setting.id, next),
                control: "switch" as const,
              },
            ]
          : []),
        ...others.map((setting) => ({
          id: setting.id,
          label: setting.label,
          value: settingValue(choice, setting),
          description: setting.description,
          choices: setting.options,
          onPick: (next: string) => setSetting(setting.id, next),
        })),
        ...(showAccess
          ? [
              {
                id: "access",
                label: "Access",
                value: access,
                choices: ACCESS_MODES.map((mode) => ({
                  value: mode.id,
                  label: mode.label,
                  hint: mode.hint,
                  icon: mode.icon,
                  warm: mode.id === "full-access",
                })),
                onPick: (next: string) => pickAccess(next as RuntimeMode),
              },
            ]
          : []),
      ];
  // What the options button sums them up as: each one's choice, fast mode
  // only when on.
  const summary = options
    .map((option) =>
      fast && option.id === fast.setting.id
        ? option.value === fast.on
          ? "Fast"
          : null
        : option.choices.find((entry) => entry.value === option.value)?.label,
    )
    .filter(Boolean)
    .join(" · ");

  return {
    catalog,
    error,
    stale,
    choice,
    model,
    pick,
    options,
    summary,
    fullAccess: showAccess && access === "full-access",
    providerAccounts,
    accountId,
    selectAccount,
    resolvedProjectId: project?.id,
    /** Neither a project nor a Mono to ask the computer about. */
    nothingToAsk: !project && !mono,
  };
}

/** Fork (Hari, L-502): where a switch has got to. No provider yet: their list; one: its models. */
type Switching = { from: { harness: Harness; name: string }; harness?: Harness };

/**
 * The picker's screen. Fork (Hari, L-502): it opens on the chosen model with
 * its effort and other options and the account, all on this one screen.
 * Switch picks a provider, then one of its models, under a line that says
 * what it is switching from and to; the model picked closes the list and its
 * own options show. A search, from the header, looks across every provider.
 *
 * Fork (Hari, L-510): top to bottom, the chosen model and Switch (another
 * provider), the effort slider, this provider's models (folded; opened in
 * place to change the model), the other options, the account.
 */
export function ModelList({
  projectId,
  sessionId,
  query,
}: {
  projectId: string | undefined;
  sessionId: string | undefined;
  query: string;
}) {
  const colors = useColors();
  const styles = useStyles();
  const defaultModel = useDefaultModel();
  const {
    catalog,
    error,
    stale,
    choice,
    model,
    pick,
    options,
    fullAccess,
    providerAccounts,
    accountId,
    selectAccount,
    resolvedProjectId,
    nothingToAsk,
  } = useModelPicker(projectId, sessionId);
  const usage = useAccountUsage(
    providerAccounts.length > 0 ? resolvedProjectId : undefined,
    choice?.harness,
  );
  const [switching, setSwitching] = useState<Switching | null>(null);
  // Fork (Hari, L-510): the chosen provider's models, folded under the effort.
  const [modelsOpen, setModelsOpen] = useState(false);

  const needle = query.trim().toLowerCase();
  const searching = needle.length > 0;
  const modelsOf = (harness: Harness) =>
    catalog?.models.filter((entry) => entry.harness === harness) ?? [];
  const labelOf = (harness: Harness) =>
    catalog?.harnesses.find((entry) => entry.id === harness)?.label ?? harness;
  // Each provider with its matches, when searching.
  const results =
    searching && catalog
      ? catalog.harnesses
          .map((harness) => ({
            ...harness,
            models: modelsOf(harness.id).filter((entry) =>
              [entry.name, entry.id, entry.provider ?? ""].some((field) =>
                field.toLowerCase().includes(needle),
              ),
            ),
          }))
          .filter((section) => section.models.length > 0)
      : [];
  const choose = (entry: CatalogModel) => {
    pick(entry);
    setSwitching(null);
    setModelsOpen(false);
  };

  // Still the page's scroll view while loading: the header's search bar
  // settles on the first one it finds, and drops down if it comes in later.
  if (!catalog || !choice)
    return (
      <SettingsPage>
        <View style={styles.loading}>
          {error ? (
            <Text style={styles.muted}>{error}</Text>
          ) : nothingToAsk ? (
            <Text style={styles.muted}>This project isn’t on your computer any more. Choose another one.</Text>
          ) : (
            <ActivityIndicator color={colors.muted} />
          )}
        </View>
      </SettingsPage>
    );

  const currentName = model?.name ?? choice.model;
  const modelRow = (entry: CatalogModel, index: number) => {
    const selected = entry.id === choice.model;
    return (
      <Fragment key={entry.id}>
        {index > 0 ? <View style={styles.divider} /> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected }}
          onPress={() => choose(entry)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={styles.rowText}>
            <View style={styles.rowTitle}>
              <Text
                style={[styles.rowLabel, selected && styles.rowLabelSelected]}
                numberOfLines={1}
              >
                {entry.name}
              </Text>
              {entry.id === defaultModel?.pick.model ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeLabel}>Default</Text>
                </View>
              ) : null}
            </View>
            {entry.provider ? (
              <Text style={styles.rowHint} numberOfLines={1}>
                {entry.provider}
              </Text>
            ) : null}
          </View>
          {selected ? <Icon name="check" size={18} color={colors.accent} /> : null}
        </Pressable>
      </Fragment>
    );
  };

  return (
    <SettingsPage
      onRefresh={providerAccounts.length > 0 && !switching ? usage.refresh : undefined}
      refreshing={usage.refreshing}
    >
      <View style={styles.body}>
        {stale ? (
          <Text style={styles.pageNote}>
            Your computer isn’t reachable. These are the models from the last time it was.
          </Text>
        ) : null}
        {searching ? (
          results.length === 0 ? (
            <Text style={[styles.muted, styles.empty]}>No matching models.</Text>
          ) : (
            results.map((section) => (
              <View key={section.id} style={styles.block}>
                <View style={styles.sectionHeading}>
                  <ProviderLogo harness={section.id} size={16} />
                  <Text style={styles.heading}>{section.label}</Text>
                </View>
                <View style={styles.card}>{section.models.map(modelRow)}</View>
              </View>
            ))
          )
        ) : switching ? (
          <>
            <SwitchLine
              from={switching.from}
              to={switching.harness ? labelOf(switching.harness) : undefined}
              toHarness={switching.harness}
              onCancel={() => setSwitching(null)}
            />
            {switching.harness ? (
              <View style={styles.block}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Back to providers"
                  onPress={() => setSwitching({ from: switching.from })}
                  style={({ pressed }) => [styles.backRow, pressed && styles.pressed]}
                >
                  <Icon name="arrowLeft" size={16} color={colors.muted} />
                  <Text style={styles.heading}>All providers</Text>
                </Pressable>
                <View style={styles.card}>
                  {modelsOf(switching.harness).length === 0 ? (
                    <Text style={[styles.muted, styles.groupEmpty]}>
                      No models from this provider yet.
                    </Text>
                  ) : (
                    modelsOf(switching.harness).map(modelRow)
                  )}
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                {catalog.harnesses.map((harness, index) => {
                  const current = harness.id === choice.harness;
                  return (
                    <Fragment key={harness.id}>
                      {index > 0 ? <View style={styles.divider} /> : null}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${harness.label}, ${modelsOf(harness.id).length} models`}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          // Fork (Hari, L-510): the provider in use: its
                          // models are on the main screen, opened.
                          if (current) {
                            setSwitching(null);
                            setModelsOpen(true);
                            return;
                          }
                          setSwitching({ from: switching.from, harness: harness.id });
                        }}
                        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                      >
                        <ProviderLogo harness={harness.id} size={20} />
                        <View style={styles.rowText}>
                          <Text
                            style={[styles.rowLabel, current && styles.rowLabelSelected]}
                            numberOfLines={1}
                          >
                            {harness.label}
                          </Text>
                          {current ? <Text style={styles.rowHint}>In use now</Text> : null}
                        </View>
                        <Text style={styles.providerCount}>{modelsOf(harness.id).length}</Text>
                        <Icon name="chevronRight" size={14} color={colors.muted} />
                      </Pressable>
                    </Fragment>
                  );
                })}
              </View>
            )}
          </>
        ) : (
          <>
            <View style={[styles.optionsButton, styles.currentCard]}>
              <ProviderLogo harness={choice.harness} size={22} />
              <View style={styles.rowText}>
                <Text style={styles.currentName} numberOfLines={1}>
                  {currentName}
                </Text>
                <Text
                  style={[styles.rowHint, fullAccess && { color: colors.caution }]}
                  numberOfLines={1}
                >
                  {labelOf(choice.harness)}
                  {model?.provider ? ` · ${model.provider}` : ""}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Switch from ${currentName}`}
                accessibilityHint="Chooses another provider"
                onPress={() => {
                  void Haptics.selectionAsync();
                  setSwitching({ from: { harness: choice.harness, name: currentName } });
                }}
                style={({ pressed }) => [styles.switchButton, pressed && styles.pressed]}
              >
                <Icon name="chevronUpDown" size={14} color={colors.accent} />
                <Text style={styles.switchLabel}>Switch</Text>
              </Pressable>
            </View>
            {/* Fork (Hari, L-510): effort, then this provider's models, then the rest. */}
            <OptionsList options={options.filter((option) => option.control === "slider")} />
            <ProviderModels
              provider={labelOf(choice.harness)}
              count={modelsOf(choice.harness).length}
              open={modelsOpen}
              onToggle={() => {
                void Haptics.selectionAsync();
                setModelsOpen((open) => !open);
              }}
            >
              {modelsOf(choice.harness).map(modelRow)}
            </ProviderModels>
            <OptionsList options={options.filter((option) => option.control !== "slider")} />
            {providerAccounts.length > 0 ? (
              <View style={styles.block}>
                <Text style={[styles.heading, styles.cardHeading]}>Account</Text>
                <AccountPicker
                  key={choice.harness}
                  accounts={providerAccounts}
                  value={accountId}
                  existingSession={!!sessionId}
                  onPick={selectAccount}
                  usage={usage}
                />
              </View>
            ) : null}
          </>
        )}
      </View>
    </SettingsPage>
  );
}

/** Fork (Hari, L-502): "Switching from Claude · Opus → Codex", and Cancel. */
function SwitchLine({
  from,
  to,
  toHarness,
  onCancel,
}: {
  from: { harness: Harness; name: string };
  to: string | undefined;
  toHarness: Harness | undefined;
  onCancel: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.block}>
      <View style={styles.switchHeader}>
        <Text style={[styles.heading, styles.spacer]}>Switching from</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Keep ${from.name}`}
          onPress={onCancel}
          hitSlop={8}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Text style={styles.cancelLabel}>Cancel</Text>
        </Pressable>
      </View>
      <View
        accessible
        accessibilityLabel={`Switching from ${from.name} to ${to ?? "a provider you choose"}`}
        style={[styles.optionsButton, styles.switchCard]}
      >
        <ProviderLogo harness={from.harness} size={18} />
        <Text style={[styles.rowLabel, styles.switchFrom]} numberOfLines={1}>
          {from.name}
        </Text>
        <Icon name="chevronRight" size={14} color={colors.muted} />
        {toHarness ? <ProviderLogo harness={toHarness} size={18} /> : null}
        <Text
          style={[styles.rowLabel, styles.switchTo, !to && { color: colors.muted }]}
          numberOfLines={1}
        >
          {to ?? "Choose a provider"}
        </Text>
      </View>
    </View>
  );
}

/** The picker's options screen, kept for links to it: the chosen model's options and access. */
export function ModelOptions({
  projectId,
  sessionId,
}: {
  projectId: string | undefined;
  sessionId: string | undefined;
}) {
  const styles = useStyles();
  const { options } = useModelPicker(projectId, sessionId);
  return (
    <SettingsPage>
      <View style={styles.body}>
        <OptionsList options={options} />
      </View>
    </SettingsPage>
  );
}

/** Every option of the chosen model, and access, each with its choices. */
function OptionsList({ options }: { options: Option[] }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <>
      {options.map((option) =>
        option.control === "slider" ? (
          <View key={option.id} style={[styles.card, styles.control]}>
            <EffortControl
              label={option.label}
              options={option.choices}
              value={option.value}
              onChange={option.onPick}
            />
            {option.description ? (
              <Text style={styles.rowHint}>{option.description}</Text>
            ) : null}
          </View>
        ) : option.control === "switch" ? (
          <View key={option.id} style={[styles.card, styles.control]}>
            <View style={styles.toggleRow}>
              <Icon name="automation" size={18} color={colors.content} />
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>{option.label}</Text>
                <Text style={styles.rowHint}>{option.choices[1]?.hint}</Text>
              </View>
              <AccentSwitch
                value={option.value === option.choices[1]?.value}
                onValueChange={(on) =>
                  option.onPick(option.choices[on ? 1 : 0].value)
                }
              />
            </View>
          </View>
        ) : (
          <View key={option.id} style={styles.block}>
            <Text style={styles.heading}>{option.label}</Text>
            {option.description ? (
              <Text style={styles.pageNote}>{option.description}</Text>
            ) : null}
            <View style={styles.card}>
              {option.choices.map((entry, index) => {
                const selected = entry.value === option.value;
                const tone = entry.warm ? colors.caution : colors.content;
                return (
                  <Fragment key={entry.value}>
                    {index > 0 ? <View style={styles.divider} /> : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        if (selected) return;
                        void Haptics.selectionAsync();
                        option.onPick(entry.value);
                      }}
                      style={({ pressed }) => [
                        styles.row,
                        pressed && styles.pressed,
                      ]}
                    >
                      {entry.icon ? (
                        <Icon name={entry.icon} size={18} color={tone} />
                      ) : null}
                      <View style={styles.rowText}>
                        <Text
                          style={[
                            styles.rowLabel,
                            { color: tone },
                            selected && styles.rowLabelSelected,
                          ]}
                        >
                          {entry.label}
                        </Text>
                        {entry.hint ? (
                          <Text style={styles.rowHint}>{entry.hint}</Text>
                        ) : null}
                      </View>
                      {selected ? (
                        <Icon name="check" size={18} color={colors.accent} />
                      ) : null}
                    </Pressable>
                  </Fragment>
                );
              })}
            </View>
          </View>
        ),
      )}
    </>
  );
}

/** The effort slider, its level named on the right and warming past high. */
export function EffortControl({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const hot = HOT_EFFORT.test(options[index]?.value ?? "");
  const pick = (next: number) => {
    const option = options[Math.round(next)];
    if (!option || option.value === value) return;
    void Haptics.selectionAsync();
    onChange(option.value);
  };
  return (
    <View style={styles.effort}>
      <View style={styles.effortHeader}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={[styles.effortValue, hot && { color: colors.caution }]}>
          {options[index]?.label}
        </Text>
      </View>
      {/* The native slider, so a drag along it is not taken by the scroll.
          SwiftUI's has no Android view, so Android takes the universal one. */}
      {Platform.OS === "android" ? (
        <UniversalHost style={styles.effortSlider}>
          <UniversalSlider
            value={index}
            min={0}
            max={options.length - 1}
            step={1}
            onValueChange={pick}
          />
        </UniversalHost>
      ) : <Host style={styles.effortSlider}>
        <Slider
          value={index}
          min={0}
          max={options.length - 1}
          step={1}
          onValueChange={pick}
          modifiers={[
            tint(hot ? colors.caution : colors.accent),
            accessibilityLabel(label),
          ]}
        />
      </Host>}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  loading: {
    paddingTop: 40,
    alignItems: "center",
  },
  body: {
    gap: 20,
  },
  block: {
    gap: 8,
  },
  heading: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
    paddingHorizontal: 4,
  },
  cardHeading: {
    paddingHorizontal: 12,
  },
  optionsButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 18,
    borderCurve: "continuous",
    backgroundColor: withAlpha(colors.content, 0.07),
  },
  pageNote: {
    color: colors.muted,
    fontSize: 14,
    paddingHorizontal: 4,
  },
  currentName: {
    color: colors.content,
    fontSize: 17,
    fontWeight: "600",
  },
  providerCount: {
    color: colors.muted,
    fontSize: 13,
    fontVariant: ["tabular-nums"],
  },
  spacer: {
    flex: 1,
  },
  // Fork (Hari, L-502): the chosen model, on top, with Switch at its end.
  currentCard: {
    minHeight: 72,
  },
  switchButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: withAlpha(colors.accent, 0.16),
  },
  switchLabel: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "600",
  },
  switchHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 4,
  },
  cancelLabel: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "600",
  },
  switchCard: {
    gap: 8,
    minHeight: 52,
    backgroundColor: withAlpha(colors.accent, 0.1),
  },
  switchFrom: {
    flexShrink: 1,
    color: colors.muted,
  },
  switchTo: {
    flexShrink: 1,
    fontWeight: "600",
  },
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 4,
  },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    alignSelf: "flex-start",
    paddingRight: 8,
  },
  empty: {
    textAlign: "center",
    paddingTop: 24,
  },
  // Lined up with the headings above, as the rows are.
  groupEmpty: {
    paddingHorizontal: 4,
    paddingVertical: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 4,
    paddingVertical: 10,
  },
  rowTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rowLabelSelected: {
    fontWeight: "600",
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: withAlpha(colors.accent, 0.16),
  },
  badgeLabel: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.5,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    color: colors.content,
    fontSize: 16,
  },
  rowHint: {
    color: colors.muted,
    fontSize: 13,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 4,
    backgroundColor: colors.stroke,
  },
  // The options screen's controls and choices, each in a card as the open
  // providers are, its rows inset by its padding and their own.
  card: {
    paddingHorizontal: 12,
    borderRadius: 18,
    borderCurve: "continuous",
    backgroundColor: withAlpha(colors.content, 0.07),
  },
  // A card holding a control rather than rows.
  control: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 8,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  effort: {
    gap: 8,
  },
  effortHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  effortSlider: {
    height: 44,
  },
  effortValue: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "600",
  },
  muted: {
    color: colors.muted,
    fontSize: 15,
  },
}));
