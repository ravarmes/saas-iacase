import React from 'react';
import type { RequirementsDocument } from '../../types/project';
import { LinkPicker } from './LinkPicker';

interface RequirementPickerProps {
  requirementsDoc: RequirementsDocument | undefined;
  /** Ids of the requirements that are linked. */
  value: string[];
  onToggle: (requirementId: string, isLinked: boolean) => void;
}

/** Links a use case, a task, a business rule or a non-functional requirement to its requirements. */
export const RequirementPicker: React.FC<RequirementPickerProps> = ({ requirementsDoc, value, onToggle }) => (
  <LinkPicker
    groups={(requirementsDoc?.functionalCategories || []).map(category => ({
      title: category.name,
      options: (category.requirements || []).map(requirement => ({ id: requirement.id, text: requirement.name }))
    }))}
    value={value}
    onToggle={onToggle}
    emptyText="O Documento de Requisitos ainda não tem requisitos funcionais."
  />
);
