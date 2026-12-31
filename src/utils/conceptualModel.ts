import type { DiagramData, Project } from '../types/project';

/**
 * The conceptual model is the first drawing of a project: classes with the name only, and the lines between them. The class
 * diagram is another drawing, generated from it, and the first one stays as the first version.
 */
export const EMPTY_CONCEPTUAL_MODEL: DiagramData = { nodes: [], edges: [], isConceptual: true };

type Drawings = Partial<Pick<Project, 'conceptualModel' | 'classDiagram' | 'objectDiagram'>>;

const hasClasses = (diagram: DiagramData | undefined): boolean => (diagram?.nodes || []).some(node => node.type === 'uml_class');

/** The drawing that says how the concepts are linked. A project without a conceptual model has it in the class diagram. */
export const conceptualOf = ({ conceptualModel, classDiagram }: Drawings): DiagramData | undefined =>
  hasClasses(conceptualModel) ? conceptualModel : classDiagram;

/**
 * Both drawings, from any file. The two used to be one, and `isConceptual` hid the members of the class diagram: there, the
 * names and the lines become the conceptual model, and the class diagram only stays when someone had written members in it.
 */
export const withBothDrawings = (project: Drawings): Pick<Project, 'conceptualModel' | 'classDiagram'> => {
  const { isConceptual, ...rest } = project.classDiagram || {};
  const classDiagram: DiagramData = { ...rest, nodes: project.classDiagram?.nodes || [], edges: project.classDiagram?.edges || [] };
  const { conceptualModel } = project;
  if (conceptualModel || !isConceptual) {
    return {
      conceptualModel: { ...conceptualModel, nodes: conceptualModel?.nodes || [], edges: conceptualModel?.edges || [], isConceptual: true },
      classDiagram
    };
  }
  const hasMembers = classDiagram.nodes.some(({ attributes, methods }) => !!attributes?.length || !!methods?.length);
  const isInUse = hasMembers || !!project.objectDiagram?.objects.length;
  return {
    conceptualModel: { ...classDiagram, nodes: classDiagram.nodes.map(node => ({ ...node, attributes: [], methods: [] })), isConceptual: true },
    classDiagram: isInUse ? classDiagram : { nodes: [], edges: [] }
  };
};
