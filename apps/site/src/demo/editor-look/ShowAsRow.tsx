/** ShowAsField's value, disabled hints and retained-invalid error over the shared select. */
import { SelectRow, type SelectRowOption } from './SelectRow';

export type ShowAsRowProps<T extends string> = {
  value: T;
  options: readonly (SelectRowOption<T> & { reason?: string })[];
  onChange: (value: T) => void;
};
export function ShowAsRow<T extends string>({ value, options, onChange }: ShowAsRowProps<T>) {
  const current = options.find((option) => option.value === value);
  return (
    <div className="grid gap-1">
      <SelectRow
        label="Show as"
        value={value}
        options={options.map((option) => ({ ...option, description: option.meta }))}
        onChange={onChange}
      />
      {current?.isDisabled && current.reason ? (
        <p role="alert" className="text-caption text-danger">
          {current.reason}
        </p>
      ) : null}
    </div>
  );
}
