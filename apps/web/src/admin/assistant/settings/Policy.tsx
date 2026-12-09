/** Presents the workspace policy and optional calendar-week spending default. */
import type { AllowedModel, AssistantPolicyInput } from '../../../accounts/api';
import { Badge, Field, NumberField, Select, Switch } from '../../../ui';
import { modelKey } from './model-list';

/** Edits all five policy fields, including the inverse personal-key restriction. */
export function Policy({
  policy,
  models,
  onChange,
  fields,
  disabled,
}: {
  policy: AssistantPolicyInput;
  models: AllowedModel[];
  onChange: (policy: AssistantPolicyInput) => void;
  fields: Record<string, string>;
  disabled: boolean;
}) {
  const choices = [...new Map(models.map((model) => [modelKey(model), model])).values()];
  return (
    <>
      <Field label="Default model" layout="stack" error={fields.defaultModel}>
        <Select
          label="Default model"
          placeholder="No default model"
          value={policy.defaultModel ? modelKey(policy.defaultModel) : null}
          isDisabled={disabled}
          options={choices.map((model) => ({ value: modelKey(model), label: model.label }))}
          onChange={(key) => {
            const model = models.find((model) => modelKey(model) === key);
            onChange({
              ...policy,
              defaultModel: model ? { provider: model.provider, id: model.id } : null,
            });
          }}
        />
      </Field>
      <section aria-labelledby="policy-heading" className="grid gap-3">
        <h2 id="policy-heading" className="type-heading">
          Policy
        </h2>
        <p className="type-body text-muted">
          Applies to every member. Two of these are followed by the editor but can't be enforced by
          the server yet.
        </p>
        <div className="grid gap-1">
          <Switch
            label="Assistant on"
            value={policy.enabled}
            isDisabled={disabled}
            onChange={(enabled) => onChange({ ...policy, enabled })}
            aria-describedby="assistant-on-help"
          />
          <p id="assistant-on-help" className="type-body text-muted">
            Members see the assistant and use it with the keys above. Off, the panel says the
            assistant is turned off for this workspace.
          </p>
        </div>
        <div className="grid gap-1">
          <div className="flex items-center gap-3">
            <Switch
              label="Send sample rows"
              value={policy.sendRows}
              isDisabled={disabled}
              onChange={(sendRows) => onChange({ ...policy, sendRows })}
              aria-describedby="send-rows-help"
            />
            <Badge>Advisory in this version</Badge>
          </div>
          <p id="send-rows-help" className="type-body text-muted">
            The editor won't send rows from a member's data to the model. The server can't check
            this: requests reach it already built for the provider, so it can't tell rows apart from
            the rest.
          </p>
        </div>
        <div className="grid gap-1">
          <div className="flex items-center gap-3">
            <Switch
              label="Members may not use their own key"
              value={!policy.ownKeys}
              isDisabled={disabled}
              onChange={(restricted) => onChange({ ...policy, ownKeys: !restricted })}
              aria-describedby="own-keys-help"
            />
            <Badge>Advisory in this version</Badge>
          </div>
          <p id="own-keys-help" className="type-body text-muted">
            The editor hides the option to add a personal key. It can't stop a browser from calling
            a provider directly.
          </p>
        </div>
      </section>
      <section aria-labelledby="weekly-limit-heading" className="grid gap-3">
        <h2 id="weekly-limit-heading" className="type-heading">
          Weekly limit
        </h2>
        <p className="type-body text-muted">
          Optional. Spend counts input and output tokens at each model's price, across models. The
          week resets Monday 00:00 UTC, a fixed time rather than a rolling window, so members know
          when their budget comes back.
        </p>
        <Field
          label="Per member"
          error={fields.defaultWeeklyLimitUsd}
          help="USD a week, the default for every member. Resets Monday 00:00 UTC"
        >
          <div className="w-32">
            <NumberField
              label="Weekly limit per member, US dollars"
              value={policy.defaultWeeklyLimitUsd}
              minValue={0}
              step={0.01}
              isDisabled={disabled}
              onChange={(defaultWeeklyLimitUsd) => onChange({ ...policy, defaultWeeklyLimitUsd })}
            />
          </div>
        </Field>
        <p className="type-body text-muted">
          Clear it for no limit. A member can spend it in one day or spread it over the week. At the
          limit, the assistant tells them the weekly limit is used up and that it resets Monday
          00:00 UTC. A turn that is already running finishes, so spend can go a little past it. Give
          one member a different limit under Usage.
        </p>
      </section>
    </>
  );
}
