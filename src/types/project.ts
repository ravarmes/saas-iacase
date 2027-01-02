// Domain types for Software Engineering CASE Tool

export type ProjectStatus = 'Planning' | 'In Progress' | 'Completed' | 'Paused';

export interface ProjectResource {
  id: string;
  name: string;
  hourlyRate: number; // R$/hora
  role?: string;
}

export interface Project {
  id: string;
  acronym: string; // Sigla do projeto (obrigatoria, ex: "BIB")
  name: string;
  description: string;
  client: string;
  responsible: string;
  team: string[];
  resources: ProjectResource[]; // Recurso cadastrados com custo hora
  /** How many hours a week each person gives to the project. Absent: a full week (40 h). The dates of the schedule come from it. */
  hoursPerWeek?: number;
  startDate: string;
  endDate: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;

  // Logos
  companyLogoUrl?: string; // Logo da empresa
  clientLogoUrl?: string; // Logo do cliente

  // Documents, Concepts and Diagrams
  /** Absent until something is written in it. The phrase that says what the system is for is `requirementsDoc.generalVision`. */
  systemDescription?: SystemDescription;
  domainConcepts?: DomainConcept[];
  /** Absent until something is written in the Domain Model: older projects have no such section. */
  domainModel?: DomainModel;
  requirementsDoc: RequirementsDocument;
  useCases: UseCase[];
  /** The same as `lastCriterionNumber`, for the deleted use cases. */
  lastUseCaseNumber?: number;
  /** The same, for the requirements deleted after the numbers stopped changing (see `keepsNumbers`). */
  lastRequirementNumber?: number;
  useCaseDiagram: DiagramData;
  /** The first drawing: names and lines only. It stays as it is when the class diagram grows from it. */
  conceptualModel: DiagramData;
  classDiagram: DiagramData;
  /** Generated from the class diagram on demand; absent until the user first opens it. */
  objectDiagram?: ObjectDiagramData;
  /** Written by the repository (`npm run banco`), from the migrations. Here it is only shown. */
  databaseModel?: DatabaseModel;
  scheduleTasks: ScheduleTask[];
}

/** What nobody in the team knows how to answer goes to the client. */
export interface ClientQuestion {
  id: string;
  question: string;
  answer?: string;
  answeredBy?: string;
}

export interface SystemDescription {
  /** What the client told, in the words of the client. */
  text: string;
  questions: ClientQuestion[];
}

export interface DatabaseColumn {
  name: string;
  type: string;
  required: boolean;
  primaryKey?: boolean;
  /** A foreign key. `constraint` groups the columns of a composite one; `unique` says that the value does not repeat. */
  references?: { schema: string; table: string; constraint?: string; unique?: boolean };
  /** The id of a table that is not a foreign key: the right thing when the table belongs to another context. */
  identifies?: { schema: string; table: string };
}

/** What the database requires of each row: a CHECK or a UNIQUE, already in words. The name of the constraint says the rule. */
export interface DatabaseRule {
  name?: string;
  text: string;
}

export interface DatabaseTable {
  /** Each context has its own schema. */
  schema: string;
  context?: string;
  name: string;
  columns: DatabaseColumn[];
  /** Absent in a model written before the repository told them. */
  rules?: DatabaseRule[];
  /** How many rows the migrations put there: what has to exist on the first day. */
  initialRows?: number;
}

export interface DatabaseModel {
  tables: DatabaseTable[];
}

// 0. Conceitos de Domínio
export type DomainConceptCategory = 'Cadastro' | 'Processo';

export interface DomainConcept {
  id: string;
  name: string; // Ex: "Cliente", "Empréstimo"
  category: DomainConceptCategory; // 'Cadastro' (Cadastros) | 'Processo' (Processos / Eventos)
  description: string;
  relatedEntities?: string[]; // Atributos/entidades ou dados associados (ex: CPF, Nome, Data, etc.)
  notes?: string; // Regras de negócio ou observações adicionais
  /** Bounded context the concept belongs to: the use cases and tasks generated from it inherit it. */
  context?: string;
}

// 0.1 Modelo de Domínio (DDD estratégico). The JSON is a contract with the skeleton of the course, which writes
// docs/dominio.md and the glossary of AGENTS.md from it: renaming a field or a value breaks that generation.
export type SubdomainType = 'Principal' | 'De suporte' | 'Genérico';

/** An area of the business (the problem). The bounded context is the division of the software (the solution). */
export interface Subdomain {
  id: string;
  name: string;
  responsibility?: string;
  type?: SubdomainType;
  justification?: string;
}

export interface BoundedContext {
  id: string;
  /** Concepts, use cases, classes, terms and state machines point to the context by this name. */
  name: string;
  subdomainId?: string;
  owns?: string; // O que o contexto possui
  doesNotOwn?: string; // O que fica fora dele
  color?: string; // '#rrggbb', the colour of its classes and of its box in the map
  x?: number; // Position in the map. Absent = placed by the layout
  y?: number;
}

export interface ExternalSystem {
  id: string;
  name: string;
  description?: string;
  x?: number;
  y?: number;
}

/** How the two teams agree. */
export type TeamRelation = 'Cliente e fornecedor' | 'Conformista' | 'Parceria' | 'Kernel compartilhado';
/** In which form the model crosses the border. */
export type BoundaryForm = 'Camada anticorrupção' | 'Linguagem publicada' | 'Serviço de host aberto';
/** Whether the consumer asks (facade) or the supplier tells (event). */
export type RelationChannel = 'Pergunta' | 'Aviso';

/** An arrow of the context map, from who supplies the model to who uses it. */
export interface ContextRelation {
  id: string;
  supplierId: string; // BoundedContext or ExternalSystem
  consumerId: string;
  teams?: TeamRelation;
  form?: BoundaryForm;
  channel?: RelationChannel;
  passes?: string; // O que passa pela ligação (ex: "título da obra", "ExemplarDevolvido v1")
  reason?: string;
}

export interface GlossaryTerm {
  id: string;
  term: string;
  context?: string;
  meaning?: string;
  codeName?: string;
  forbidden?: string; // Sinônimos que ninguém usa (ex: "livro, volume")
}

export interface EntityState {
  id: string;
  name: string;
  x?: number;
  y?: number;
}

export interface StateTransition {
  id: string;
  from?: string; // Id of the state it leaves. Absent = the object is born with this transition
  to: string;
  event: string;
  condition?: string;
  rules?: string; // Ex: 'RN-01, RN-05', as in the acceptance criteria
}

/** A state without a way out is final: there is no field for it. */
export interface StateMachine {
  id: string;
  entity: string;
  context?: string;
  states: EntityState[];
  transitions: StateTransition[];
}

/** The four clues of the border: each one is the same on both sides, or changes. */
export type ClueAnswer = 'igual' | 'muda';

/** Concepts that stay together. Groups joined by a comparison become one context. */
export interface ContextGroup {
  id: string;
  conceptIds: string[];
  contextId?: string; // Set when the group gets its name
  /** While joined to a group with another name: the context it had before, or '' when it had none. */
  formerContextId?: string;
}

export interface ContextComparison {
  groupIds: [string, string];
  words?: ClueAnswer;
  people?: ClueAnswer;
  rules?: ClueAnswer;
  records?: ClueAnswer;
  /** Read only when the clues are two for each side: the team decides, and writes the reason. */
  decision?: 'juntar' | 'separar';
  reason?: string;
}

/** How the contexts were found: the groups around each event and the comparisons between them. */
export interface ContextPlan {
  groups: ContextGroup[];
  comparisons: ContextComparison[];
}

export interface DomainModel {
  /** Absent until the first step of the contexts. The documents generated from the JSON do not read it. */
  contextPlan?: ContextPlan;
  subdomains: Subdomain[];
  contexts: BoundedContext[];
  externalSystems: ExternalSystem[];
  relations: ContextRelation[];
  glossary: GlossaryTerm[];
  stateMachines: StateMachine[];
}

// 1. Documento de Requisitos
export type ConceptFieldType =
  | 'text'
  | 'number'
  | 'date'
  | 'datetime'
  | 'select'
  | 'select-filter'
  | 'multi-select'
  | 'multi-select-detail'
  | 'boolean'
  | 'textarea'
  | 'email'
  | 'image';

export interface ConceptField {
  id: string;
  name: string; // Nome do campo (ex: "CPF", "Nome Completo")
  type: ConceptFieldType;
  required: boolean;
  readOnly: boolean;
  options?: string; // Para campos 'select' ou 'multi-select' (opções por vírgula)
  description?: string;
  reportUsage?: 'filter' | 'column' | 'totalization'; // Para Relatórios: 'filter' (Filtro) | 'column' (Coluna de Exibição) | 'totalization' (Totalização)
}

export interface RequirementsDocument {
  generalVision: string;
  clientDescription: string;
  userDescription: string;
  functionalCategories: FunctionalRequirementCategory[];
  supplementaryRequirements: SupplementaryRequirement[];
  /** Absent on projects from before this list, unless their rules were typed with a number (see `convertTypedRules`). */
  businessRules?: BusinessRule[];
}

/** The five types of Wiegers and Beatty. */
export type BusinessRuleType = 'Fato' | 'Restrição' | 'Ativador de ação' | 'Inferência' | 'Cálculo';

/** What holds in the business even without the software. It is stated once and shared by many requirements and criteria. */
export interface BusinessRule {
  /** Ex: 'RN-01'. Assigned once and never recalculated: criteria, specs and tests cite it. */
  id: string;
  statement: string;
  type?: BusinessRuleType;
  source?: string; // Quem ou o que decidiu a regra (ex: "Regulamento da biblioteca, art. 12")
}

export interface FunctionalRequirementCategory {
  id: string;
  name: string;
  description: string;
  conceptPrototypes?: Record<string, string>; // Map of conceptName -> Base64/URL image prototype
  conceptFields?: Record<string, ConceptField[]>; // Map of conceptName -> Array of ConceptFields
  requirements: FunctionalRequirement[];
}

export interface FunctionalRequirement {
  id: string; // Ex: 'RF01'
  name: string;
  actor: string;
  purpose: string;
  /** Cut from this version with the client. It stays in the document, and no task, use case or slice is asked for it. */
  postponed?: boolean;
  subConcept?: string; // Ex: 'Aluno', 'Obra', 'Empréstimo' (Subsubseção)
  /**
   * Reports only: stable key of the subsection this requirement owns by itself
   * (2.3.1, 2.3.2, ...), and of its entry in `conceptFields`. Absent on legacy
   * requirements, which keep grouping by `subConcept` — see `groupRequirementsByConcept`.
   */
  reportKey?: string;
  /** Reports only: the others take the context of their concept. See `contextOfRequirement`. */
  context?: string;
  wireframeUrl?: string; // Protótipo de Tela (Base64 ou URL)
  businessRuleIds?: string[]; // Regras de negócio deste requisito (ex: ['RN-01', 'RN-05'])
  supplementaryIds?: string[]; // Requisitos não funcionais que valem para este requisito (ex: ['RNF02'])
  /** Old field that mixed rules and non-functional requirements. Only what could not be converted stays here. */
  nonFunctionalNotes?: string;
  linkedUseCaseIds?: string[];
  reportDictionary?: {
    filters?: string;
    displayFields?: string;
    totals?: string;
  };
}

export type RNFCategory =
  | 'Usabilidade'
  | 'Confiabilidade'
  | 'Desempenho'
  | 'Configurabilidade'
  | 'Segurança'
  | 'Implementação'
  | 'Interface'
  | 'Empacotamento'
  | 'Legal';

export interface SupplementaryRequirement {
  id: string; // Ex: 'RNF01'
  category: RNFCategory;
  name: string;
  description: string;
  measure?: string; // Como se confere (ex: "95% das buscas em até 1 segundo")
  /** It holds for the whole system, so no requirement needs to point to it. */
  appliesToAll?: boolean;
}

// 2. Documento de Casos de Uso (DCU)
export interface FlowStep {
  stepNumber: number;
  action: string;
  level?: number; // Nível de recuo/subpasso (0 = principal, 1 = subpasso 5.1, 2 = sub-subpasso)
}

export interface AlternativeFlow {
  id: string;
  code: string; // Ex: '1a', '2a', '2b'
  refStepNumber: number; // Passo do fluxo principal a que se refere
  title: string;
  steps: FlowStep[];
}

/** "Dado…, quando…, então…": what an automated test of the use case has to prove. */
export interface AcceptanceCriterion {
  /** Second half of [3.2]. Assigned once and never recalculated: the tests cite it. */
  number: number;
  /** What it checks: 'main' (main flow), 'rule' (a rule or limit) or the id of an alternative flow. */
  origin?: string;
  given: string;
  when: string;
  then: string;
  rules?: string; // Ex: 'RN-01, RN-05'
}

export interface UseCase {
  id: string; // Ex: 'DCU01'
  code: string; // Ex: 'UC01'
  name: string;
  summary: string;
  author?: string; // Responsável pela elaboração do DCU
  primaryActor?: string;
  secondaryActor?: string;
  actors: string[];
  preConditions: string[];
  postConditions: string[];
  mainFlow: FlowStep[];
  alternativeFlows: AlternativeFlow[];
  linkedRequirementIds: string[];
  /** Bounded context the use case belongs to. Absent on projects from before this field. */
  context?: string;
  /** Absent on projects from before this field, whose documents must render exactly as they did. */
  acceptanceCriteria?: AcceptanceCriterion[];
  /** The highest number a deleted criterion had, when it is above the ones that stay: it is not given again. */
  lastCriterionNumber?: number;
}

// 3. Diagramas Vetoriais UML
export type DiagramNodeType =
  | 'actor'
  | 'usecase'
  | 'system_boundary'
  | 'uml_class'
  | 'note';

export interface UMLAttribute {
  id: string;
  visibility: '+' | '-' | '#';
  name: string;
  type: string;
}

export interface UMLMethod {
  id: string;
  visibility: '+' | '-' | '#';
  name: string;
  parameters: string;
  returnType: string;
}

/** The categories of tactical DDD, written as in the course and in the documents generated from the JSON. */
export type ClassCategory = 'aggregate root' | 'entity' | 'value object';

export interface DiagramNode {
  id: string;
  type: DiagramNodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  
  // Custom properties per type
  attributes?: UMLAttribute[];
  methods?: UMLMethod[];
  parentActorId?: string; // For actor inheritance
  systemTitle?: string; // For system boundary
  boundaryId?: string; // Use case: the system boundary it is in. '' = outside. Absent = read from the position (older diagrams)
  linkedEntityId?: string; // ID of associated Requirement or UseCase
  fillColor?: string; // Class diagram: '#rrggbb' background of the class body; undefined = theme default
  // Class diagram. The colour of a registered context takes the place of `fillColor`.
  context?: string;
  category?: ClassCategory;
  aggregateId?: string; // Class node that is the root of the aggregate this class belongs to
}

/** Visibility shown before a role name; '' shows the role without visibility. */
export type UMLRoleVisibility = '+' | '-' | '#' | '~' | '';

export type DiagramEdgeType =
  | 'association'
  | 'generalization'
  | 'include'
  | 'extend'
  | 'aggregation'
  | 'composition'
  | 'association_class_connector'
  // Class diagram, DDD: from the class that keeps the id to the root of another aggregate (drawn as a dashed arrow)
  | 'reference';

export interface DiagramEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  type: DiagramEdgeType;
  label?: string; // Use case diagram: '<<include>>' / '<<extend>>'. Class diagram: association name (e.g. 'reside em')
  sourceMultiplicity?: string; // Ex: '1', '0..1', '*'
  targetMultiplicity?: string; // Ex: '1..*'
  // Class diagram: role name at each association end (e.g. 'dono', 'carros').
  // A self-association has sourceNodeId === targetNodeId and is drawn as a loop.
  sourceRole?: string;
  targetRole?: string;
  sourceRoleVisibility?: UMLRoleVisibility; // undefined = '-' (private, as drawn by Astah)
  targetRoleVisibility?: UMLRoleVisibility;
  associatedEdgeId?: string; // ID da aresta de associação vinculada à Classe Associação
}

export interface DiagramData {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  /**
   * Always true in `Project.conceptualModel`, where a class is just its name, and absent in the others. In a class diagram
   * of an older file it says that the drawing was still the conceptual model (see `withBothDrawings`).
   */
  isConceptual?: boolean;
}

// 3.1 Diagrama de Objetos (instances of the class diagram)
export interface UMLObject {
  id: string;
  /** The uml_class node of the class diagram this object instantiates. */
  classId: string;
  /** Shown as 'name : Class' (e.g. 'c1 : Cliente'). */
  name: string;
  x: number;
  y: number;
  /**
   * Attribute values keyed by attribute id (see `getSlotKey`). The slots
   * themselves come from the class (and its superclasses), so renaming or adding
   * an attribute in the class diagram shows up here.
   */
  slotValues?: Record<string, string>;
}

export interface ObjectLink {
  id: string;
  sourceObjectId: string;
  targetObjectId: string;
  /**
   * Class-diagram relationship this link instantiates: an association, or the
   * association-class connector when one end is an association-class object.
   */
  classEdgeId?: string;
  /** undefined = automatic label (association name or role); '' hides it. */
  label?: string;
}

export interface ObjectDiagramData {
  objects: UMLObject[];
  links: ObjectLink[];
}

// 4. Cronograma & Gantt
export type TaskPriority = 'Baixa' | 'Média' | 'Alta' | 'Crítica';
export type TaskStatus = 'Pendente' | 'Em Andamento' | 'Concluída' | 'Atrasada';

/**
 * Link types used by MS Project / OpenProject:
 * FS = Finish-to-Start (TI), SS = Start-to-Start (II),
 * FF = Finish-to-Finish (TT), SF = Start-to-Finish (IT).
 */
export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';

export interface TaskDependency {
  taskId: string; // predecessor task id
  type: DependencyType;
  lagDays: number; // lag/lead in WORKING days (negative = lead)
}

/**
 * Date constraints, mirroring MS Project.
 * ASAP = As Soon As Possible (fully driven by predecessors),
 * SNET = Start No Earlier Than (floor date, predecessors may push it further),
 * MSO  = Must Start On (pinned date, generates a conflict warning if violated).
 */
export type TaskConstraintType = 'ASAP' | 'SNET' | 'MSO';

/** 'auto' = engine schedules the task; 'manual' = user pins the dates (MS Project 2010+). */
export type TaskSchedulingMode = 'auto' | 'manual';

export interface ScheduleTask {
  id: string;
  name: string;
  assignedResourceIds: string[]; // IDs dos recursos (pessoas) associados

  // startDate/endDate are ENGINE OUTPUT (never the scheduling input).
  // The scheduling input is constraintType + constraintDate + predecessors.
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD (Data Término)

  durationHours: number; // Tempo estimado em HORAS (8h = 1 dia)
  iteration?: number; // Número da Iteração / Sprint (ex: 1, 2, 3)
  priority: TaskPriority;
  status: TaskStatus;

  dependencies: string[]; // Legacy mirror of `predecessors` (ids only, assumed FS with no lag)
  predecessors?: TaskDependency[]; // Canonical typed links (FS/SS/FF/SF + lag)
  constraintType?: TaskConstraintType; // Default 'ASAP'
  constraintDate?: string; // YYYY-MM-DD, required by SNET/MSO
  schedulingMode?: TaskSchedulingMode; // Default 'auto'

  linkedRequirementId?: string; // Ex: 'RF01'. Older tasks, one per requirement: read them through `requirementIdsOfTask`
  linkedRequirementIds?: string[]; // The requirements of the slice (a registration has several)
  linkedUseCaseId?: string; // Ex: 'DCU01'
}
