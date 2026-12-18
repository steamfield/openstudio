/** Defines strict assistant inputs and named configuration and usage responses. */
import { z } from '@hono/zod-openapi';
import { MAX_OUTPUT_TOKENS, type ModelInfo } from '@openstudio/assistant/model-client';
import { PROVIDER_IDS } from '@openstudio/assistant/provider-id';
import {
  ORGANIZATION_PROVIDERS,
  type OrganizationAssistant,
} from '@openstudio/assistant/proxy-wire';

const provider = z.enum(ORGANIZATION_PROVIDERS);
const modelId = z.string().min(1).max(200);
const defaultModel = z.strictObject({ provider, id: modelId }).nullable();
const dollars = z.number().nullable();
const pricing = z.strictObject({
  input: z.number().finite().min(0).max(10_000),
  output: z.number().finite().min(0).max(10_000),
});

/** A bounded provider-native turn for the organization proxy. */
export const TurnBody = z
  .strictObject({
    provider,
    request: z.strictObject({
      model: modelId,
      system: z.string().max(100_000),
      messages: z
        .array(z.strictObject({ provider: z.enum(PROVIDER_IDS), message: z.unknown() }))
        .max(500),
      tools: z
        .array(
          z.strictObject({
            name: z.string().min(1).max(128),
            description: z.string().max(4_000),
            input: z.record(z.string(), z.unknown()),
          }),
        )
        .max(200),
      maxTokens: z.number().int().min(1).max(MAX_OUTPUT_TOKENS),
    }),
  })
  .openapi('TurnBody');
/** A validated turn body. */
export type TurnBody = z.infer<typeof TurnBody>;
/** An allowed model and its prices in dollars per million tokens. */
export const AllowedModel = z
  .strictObject({
    provider,
    id: modelId,
    label: z.string().min(1).max(200),
    pricing,
    contextLength: z.number().int().positive().nullable(),
  })
  .openapi('AllowedModel');
/** A validated allowed model. */
export type AllowedModel = z.infer<typeof AllowedModel>;
/** Public assistant policy and the models available to members. */
export const AssistantConfig = z
  .strictObject({
    enabled: z.boolean(),
    models: z.array(AllowedModel),
    defaultModel,
    sendRows: z.boolean(),
    ownKeys: z.boolean(),
  })
  .openapi('AssistantConfig') satisfies z.ZodType<OrganizationAssistant>;
/** Policy settings writable by administrators. */
export const AssistantPolicyInput = z
  .strictObject({
    enabled: z.boolean(),
    sendRows: z.boolean(),
    ownKeys: z.boolean(),
    defaultModel,
    defaultWeeklyLimitUsd: dollars,
  })
  .openapi('AssistantPolicyInput');
/** Validated policy settings. */
export type AssistantPolicyInput = z.infer<typeof AssistantPolicyInput>;
/** A provider credential submitted by an administrator. */
export const ProviderKeyInput = z.strictObject({ key: z.string() }).openapi('ProviderKeyInput');
/** Stored credential metadata without the credential. */
export const ProviderKeyInfo = z
  .object({
    provider,
    label: z.string(),
    updatedAt: z.number(),
    readable: z.boolean(),
  })
  .openapi('ProviderKeyInfo');
/** Safe provider credential metadata. */
export type ProviderKeyInfo = z.infer<typeof ProviderKeyInfo>;
/** A complete replacement for the model allowlist. */
export const AllowedModelsInput = z
  .strictObject({ models: z.array(AllowedModel).max(500) })
  .openapi('AllowedModelsInput');
/** A model listed by a provider's catalog. */
export const CatalogModel = z
  .object({
    id: z.string(),
    label: z.string(),
    tested: z.boolean(),
    suggested: z.boolean().optional(),
    contextLength: z.number().optional(),
    maxOutputTokens: z.number().int().positive().optional(),
    pricing: z.object({ input: z.number(), output: z.number() }).optional(),
  })
  .openapi('CatalogModel') satisfies z.ZodType<ModelInfo>;
/** A member override, where null means no limit. */
export const MemberLimitInput = z.strictObject({ weeklyUsd: dollars }).openapi('MemberLimitInput');
/** The full administrator view of assistant settings. */
export const AssistantSettings = AssistantPolicyInput.extend({
  keys: z.array(ProviderKeyInfo),
  models: z.array(AllowedModel),
  limits: z.array(z.object({ memberId: z.string(), weeklyUsd: dollars })),
}).openapi('AssistantSettings');
/** The full administrator settings response. */
export type AssistantSettings = z.infer<typeof AssistantSettings>;

const totals = {
  spentUsd: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  turns: z.number(),
};
/** Usage attributed to a single provider and model. */
export const ModelUsage = z
  .object({ provider, model: z.string(), ...totals })
  .openapi('ModelUsage');
/** Model usage returned in a weekly report. */
export type ModelUsage = z.infer<typeof ModelUsage>;
/** A member's weekly usage and effective limit. */
export const AssistantUsage = z
  .object({
    weekStart: z.number(),
    resetsAt: z.number(),
    ...totals,
    limitUsd: dollars,
    models: z.array(ModelUsage),
  })
  .openapi('AssistantUsage');
/** A member's weekly usage response. */
export type AssistantUsage = z.infer<typeof AssistantUsage>;
/** Weekly usage for current members and former members with spend. */
export const WorkspaceAssistantUsage = z
  .object({
    weekStart: z.number(),
    resetsAt: z.number(),
    members: z.array(
      z.object({
        memberId: z.string(),
        name: z.string(),
        current: z.boolean(),
        limitUsd: dollars,
        limitSource: z.enum(['member', 'default']),
        ...totals,
        models: z.array(ModelUsage),
      }),
    ),
  })
  .openapi('WorkspaceAssistantUsage');
/** The administrator's weekly usage response. */
export type WorkspaceAssistantUsage = z.infer<typeof WorkspaceAssistantUsage>;
