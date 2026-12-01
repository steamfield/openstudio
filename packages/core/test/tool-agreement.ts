import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import type { JsonSchema, JsonSchemaType, ToolSpecs } from '../src/assistant/json-schema';
import { operations } from '../src/operations/registry';
import {
  type AnyOperationDef,
  OperationInputError,
  type OperationName,
} from '../src/operations/types';
import { isPlainObject } from '../src/project-format/fields';

/**
 * Schema-and-parser agreement test suite for assistant tool specifications.
 * Proves each exposed operation's JSON Schema compiles under Ajv 2020 strict
 * mode, agrees with the operation's `parse` on accepted and rejected examples,
 * and documents only properties that `parse` actually reads.
 */

const MIN_EXAMPLES = 2;

function createAjv(): Ajv2020 {
  return new Ajv2020({ strict: true, allErrors: true });
}

function wrongValueFor(
  schema: JsonSchema,
): { kind: 'none'; reason: string } | { kind: 'value'; value: unknown } {
  if (schema.type === undefined) return { kind: 'none', reason: 'schema has no type' };
  const allowed = new Set<JsonSchemaType>(
    typeof schema.type === 'string' ? [schema.type] : schema.type,
  );
  if (!allowed.has('string')) return { kind: 'value', value: '__invalid_type__' };
  if (!allowed.has('number') && !allowed.has('integer')) return { kind: 'value', value: 12345 };
  if (!allowed.has('boolean')) return { kind: 'value', value: true };
  if (!allowed.has('array')) return { kind: 'value', value: [] };
  if (!allowed.has('object')) return { kind: 'value', value: {} };
  if (!allowed.has('null')) return { kind: 'value', value: null };
  return { kind: 'none', reason: 'schema allows all JSON types' };
}

/** Schema nodes with an exclusive bound whose description doesn't state the bound's value. */
function unstatedBounds(schema: JsonSchema, path = 'input'): string[] {
  const own = (['exclusiveMinimum', 'exclusiveMaximum'] as const).flatMap((key) => {
    const bound = schema[key];
    if (bound === undefined) return [];
    return schema.description?.includes(String(bound)) ? [] : [`${path}.${key}`];
  });
  const children: [string, JsonSchema][] = [
    ...Object.entries(schema.properties ?? {}).map(([name, child]): [string, JsonSchema] => [
      `${path}.${name}`,
      child,
    ]),
    ...(schema.items ? [[`${path}.items`, schema.items] as [string, JsonSchema]] : []),
    ...(['oneOf', 'anyOf'] as const).flatMap((key) =>
      (schema[key] ?? []).map((child, i): [string, JsonSchema] => [`${path}.${key}[${i}]`, child]),
    ),
  ];
  return [...own, ...children.flatMap(([childPath, child]) => unstatedBounds(child, childPath))];
}

function lookupOperation(
  registry: Readonly<Record<OperationName, AnyOperationDef>>,
  name: string,
): AnyOperationDef | undefined {
  if (!Object.hasOwn(registry, name)) return undefined;
  return Object.entries(registry).find(([key]) => key === name)?.[1];
}

/**
 * Registers Vitest agreement checks for every operation in `specs` against `registry`.
 * @throws {Error} Never at registration time; failures surface as individual `it` assertions.
 */
export function describeToolAgreement(
  groupName: string,
  specs: ToolSpecs,
  registry: Readonly<Record<OperationName, AnyOperationDef>> = operations,
): void {
  const entries = Object.entries(specs).filter(
    (entry): entry is [string, NonNullable<(typeof entry)[1]>] => entry[1] !== undefined,
  );
  if (entries.length === 0) return;

  describe(groupName, () => {
    for (const [operation, spec] of entries) {
      const compileValidator = (): { ajv: Ajv2020; validate: ValidateFunction } => {
        const ajv = createAjv();
        const validate = ajv.compile(spec.input);
        return { ajv, validate };
      };

      it(`${operation}: is registered`, () => {
        expect(
          Object.hasOwn(registry, operation),
          `Operation "${operation}" is not in the registry.`,
        ).toBe(true);
      });

      it(`${operation}: schema compiles under Ajv 2020 strict mode`, () => {
        expect(() => compileValidator()).not.toThrow();
      });

      it(`${operation}: states every exclusive bound in its description`, () => {
        // Gemini lowering drops exclusive bounds, so the description must carry them.
        expect(unstatedBounds(spec.input)).toEqual([]);
      });

      it(`${operation}: has at least two accepted and two schema-refused examples`, () => {
        expect(
          spec.examples.accepted.length,
          `Operation "${operation}" needs at least ${MIN_EXAMPLES} accepted examples.`,
        ).toBeGreaterThanOrEqual(MIN_EXAMPLES);
        expect(
          spec.examples.rejected.length + (spec.examples.parseAccepts?.length ?? 0),
          `Operation "${operation}" needs at least ${MIN_EXAMPLES} rejected or parseAccepts examples.`,
        ).toBeGreaterThanOrEqual(MIN_EXAMPLES);
      });

      for (const [index, example] of (spec.examples.parseAccepts ?? []).entries()) {
        it(`${operation}: parseAccepts example #${index + 1} fails schema and passes parse`, () => {
          const def = lookupOperation(registry, operation);
          expect(def, `Operation "${operation}" is not in the registry.`).toBeDefined();
          const { validate } = compileValidator();
          expect(
            validate(example),
            `Operation "${operation}" parseAccepts example #${index + 1} unexpectedly passed schema.`,
          ).toBe(false);
          expect(() => def!.parse(example)).not.toThrow();
        });
      }

      for (const [index, example] of spec.examples.accepted.entries()) {
        it(`${operation}: accepted example #${index + 1} passes schema and parse`, () => {
          const def = lookupOperation(registry, operation);
          expect(def, `Operation "${operation}" is not in the registry.`).toBeDefined();
          const { ajv, validate } = compileValidator();
          const valid = validate(example);
          expect(
            valid,
            `Operation "${operation}" accepted example #${index + 1} failed schema: ${ajv.errorsText(validate.errors)}`,
          ).toBe(true);
          expect(() => def!.parse(example)).not.toThrow();
        });
      }

      for (const [index, example] of spec.examples.rejected.entries()) {
        it(`${operation}: rejected example #${index + 1} fails schema and parse`, () => {
          const def = lookupOperation(registry, operation);
          expect(def, `Operation "${operation}" is not in the registry.`).toBeDefined();
          const { validate } = compileValidator();
          expect(
            validate(example),
            `Operation "${operation}" rejected example #${index + 1} unexpectedly passed schema.`,
          ).toBe(false);
          expect(() => def!.parse(example)).toThrow(OperationInputError);
        });
      }

      for (const [property, propertySchema] of Object.entries(spec.input.properties ?? {})) {
        const wrong = wrongValueFor(propertySchema);
        if (wrong.kind === 'none') {
          it(`${operation}: wrong-type check for "${property}" skipped (${wrong.reason})`, () => {
            expect(wrong.kind).toBe('none');
          });
          continue;
        }

        it(`${operation}: wrong type for "${property}" fails parse with OperationInputError`, () => {
          const def = lookupOperation(registry, operation);
          expect(def, `Operation "${operation}" is not in the registry.`).toBeDefined();
          const base = spec.examples.accepted[0];
          expect(
            isPlainObject(base),
            `Operation "${operation}" first accepted example must be a plain object.`,
          ).toBe(true);
          if (!isPlainObject(base)) return;
          const mutated = { ...base, [property]: wrong.value };
          expect(() => def!.parse(mutated)).toThrow(OperationInputError);
        });
      }
    }
  });
}
