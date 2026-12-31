import React from 'react';
import type { BusinessRule } from '../../types/project';
import { LinkPicker } from './LinkPicker';

interface RulePickerProps {
  rules: BusinessRule[] | undefined;
  /** Numbers of the rules that are linked, and whatever else an old project had typed there. */
  value: string[];
  onToggle: (citation: string, isLinked: boolean) => void;
  /** The rules offered first, such as the ones of the requirements the use case meets. */
  suggested?: { title: string; ids: string[] };
  emptyText: string;
}

/** Links a requirement or an acceptance criterion to the business rules it follows. */
export const RulePicker: React.FC<RulePickerProps> = ({ rules = [], value, onToggle, suggested, emptyText }) => {
  const optionsOf = (list: BusinessRule[]) => list.map(rule => ({ id: rule.id, text: rule.statement }));
  const isSuggested = (rule: BusinessRule): boolean => !!suggested?.ids.includes(rule.id);
  const hasSuggested = rules.some(isSuggested);

  return (
    <LinkPicker
      groups={
        hasSuggested
          ? [
              { title: suggested!.title, options: optionsOf(rules.filter(isSuggested)) },
              { title: 'Outras regras', options: optionsOf(rules.filter(rule => !isSuggested(rule))) }
            ]
          : [{ options: optionsOf(rules) }]
      }
      value={value}
      onToggle={onToggle}
      emptyText={emptyText}
      hasLongTexts
      badgeClass="badge-warning"
      unknownTitle="Não está nas Regras de Negócio"
    />
  );
};
