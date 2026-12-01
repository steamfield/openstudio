import { Section, Switch } from '../../ui';
import type { ThemeSectionProps } from './types';
export function FooterSection({ theme, disabled, onChange }: ThemeSectionProps) {
  return (
    <Section title="Footer" meta={`Attribution ${theme.footer.attribution ? 'on' : 'off'}`}>
      <Switch
        label="Include OpenChart attribution"
        value={theme.footer.attribution}
        isDisabled={disabled}
        onChange={(attribution) => onChange({ ...theme, footer: { ...theme.footer, attribution } })}
      />
      <p className="type-caption text-muted">
        The default for charts using this theme. Each chart can still change it in Layout.
      </p>
    </Section>
  );
}
