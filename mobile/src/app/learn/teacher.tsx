import { router } from "expo-router";
import { Text, View } from "react-native";

import {
  isLearnProvider,
  setLearnAgent,
  useLearnAgent,
  type LearnAgent,
  type LearnProvider,
} from "@/features/learn/learnAgent";
import { EmptyBox, Label, LearnPage } from "@/features/learn/LearnParts";
import { AccountPicker } from "@/features/models/AccountPicker";
import { effortLabel, effortSetting, fastSetting, settingsFor, settingValue } from "@/features/models/modelChoice";
import type { CatalogModel, ModelCatalog } from "@/features/models/types";
import { useAccountUsage } from "@/features/models/useAccountUsage";
import { useModelCatalog } from "@/features/models/useModelCatalog";
import { Segments } from "@/features/pc/ComputerParts";
import { SettingsRow } from "@/features/settings/SettingsUI";
import { CHATS_PROJECT_ID } from "@/features/workspace/chats";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { ChoiceMenu } from "@/ui/ChoiceMenu";
import { Icon } from "@/ui/Icon";
import { themedStyles, useColors } from "@/ui/theme";

const PROVIDER_LABEL: Record<LearnProvider, string> = {
  claude: "Claude Interactive",
  codex: "Codex",
  "antigravity-cli": "Antigravity",
};

function agentWith(model: CatalogModel, settings: Record<string, string>, accountId?: string): LearnAgent | null {
  if (!isLearnProvider(model.harness)) return null;
  const effort = effortLabel(model, { harness: model.harness, model: model.id, modelSettings: settings });
  return {
    provider: model.harness,
    model: model.id,
    settings,
    ...(accountId ? { accountId } : {}),
    label: effort ? `${model.name} · ${effort}` : model.name,
  };
}

function Choices({ catalog, agent }: { catalog: ModelCatalog; agent: LearnAgent }) {
  const styles = useStyles();
  const colors = useColors();
  const usage = useAccountUsage(CHATS_PROJECT_ID, agent.provider);
  const models = catalog.models.filter((model) => model.harness === agent.provider);
  const model = models.find((candidate) => candidate.id === agent.model);
  const accounts = (catalog.accounts ?? []).filter((account) => account.provider === agent.provider);
  const accountId =
    accounts.find((account) => account.id === agent.accountId)?.id ??
    catalog.selectedAccounts?.[agent.provider] ??
    accounts.find((account) => account.isDefault)?.id ??
    accounts[0]?.id;
  const effort = effortSetting(model);
  const fast = fastSetting(model);
  const pick = { harness: agent.provider, model: agent.model, modelSettings: agent.settings };
  const change = (id: string, value: string) => {
    if (model) setLearnAgent(agentWith(model, { ...agent.settings, [id]: value }, agent.accountId));
  };
  return (
    <>
      {accounts.length && accountId ? (
        <View style={styles.section}>
          <Label>Account</Label>
          <AccountPicker
            accounts={accounts}
            value={accountId}
            existingSession={false}
            onPick={(id) => setLearnAgent({ ...agent, accountId: id })}
            usage={usage}
          />
        </View>
      ) : null}
      {effort || fast ? (
        <View style={styles.section}>
          {effort ? (
            <View style={styles.setting}>
              <Text style={styles.settingLabel}>Effort</Text>
              <ChoiceMenu
                label={`Effort: ${effortLabel(model, pick) ?? ""}`}
                title="Effort"
                style={styles.value}
                actions={effort.options.map((option) => ({
                  label: option.label,
                  selected: option.value === settingValue(pick, effort),
                  onPress: () => change(effort.id, option.value),
                }))}
              >
                <Text style={styles.valueText}>{effortLabel(model, pick)}</Text>
                <Icon name="chevronDown" size={14} color={colors.muted} />
              </ChoiceMenu>
            </View>
          ) : null}
          {fast ? (
            <View style={styles.setting}>
              <Text style={styles.settingLabel}>Speed</Text>
              <Segments
                label="Speed"
                value={settingValue(pick, fast.setting) === fast.on ? fast.on : fast.off}
                options={[
                  { value: fast.off, label: "Standard" },
                  { value: fast.on, label: "Fast" },
                ]}
                onChange={(value) => change(fast.setting.id, value)}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.section}>
        <Label>Model</Label>
        <View>
          {models.map((candidate) => (
            <SettingsRow
              key={candidate.id}
              label={candidate.name}
              showChevron={false}
              accessory={
                candidate.id === agent.model ? <Icon name="check" size={18} color={colors.accent} /> : undefined
              }
              onPress={() =>
                setLearnAgent(agentWith(candidate, settingsFor(candidate, agent.settings), agent.accountId))
              }
            />
          ))}
        </View>
      </View>
    </>
  );
}

/** Fork (Hari, L-565): which model gives feedback and replies when this phone asks. */
export default function LearnTeacherScreen() {
  const styles = useStyles();
  const colors = useColors();
  usePlaceSwipes(() => router.back());
  const agent = useLearnAgent();
  const { catalog } = useModelCatalog(CHATS_PROJECT_ID);
  const providers = (catalog?.harnesses ?? []).flatMap(({ id }) =>
    isLearnProvider(id) && catalog?.models.some((model) => model.harness === id)
      ? [{ value: id, label: PROVIDER_LABEL[id] }]
      : [],
  );
  const choose = (provider: LearnProvider) => {
    const model = catalog?.models.find((candidate) => candidate.harness === provider);
    if (model && provider !== agent?.provider) setLearnAgent(agentWith(model, settingsFor(model)));
  };
  return (
    <LearnPage>
      <View style={styles.page}>
        <Text style={styles.note}>
          Feedback, replies and new questions run on your computer, with the accounts signed in there.
        </Text>
        <SettingsRow
          label="Same as on the computer"
          showChevron={false}
          accessory={agent ? undefined : <Icon name="check" size={18} color={colors.accent} />}
          onPress={() => setLearnAgent(null)}
        />
        {catalog && providers.length ? (
          <>
            <View style={styles.section}>
              <Label>Or pick one for this phone</Label>
              <View style={styles.start}>
                <Segments<LearnProvider | "same">
                  label="Provider"
                  value={agent?.provider ?? "same"}
                  options={providers}
                  onChange={(value) => {
                    if (value !== "same") choose(value);
                  }}
                />
              </View>
            </View>
            {agent ? <Choices catalog={catalog} agent={agent} /> : null}
          </>
        ) : (
          <EmptyBox
            title="No models to pick from yet"
            text="Connect to your computer to see its models and accounts."
          />
        )}
      </View>
    </LearnPage>
  );
}

const useStyles = themedStyles((colors) => ({
  page: { gap: 18 },
  note: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  section: { gap: 8 },
  start: { alignItems: "flex-start" },
  setting: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44, gap: 12 },
  settingLabel: { color: colors.content, fontSize: 16 },
  value: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36 },
  valueText: { color: colors.muted, fontSize: 15 },
}));
