import React, { createContext, useContext, useState } from 'react';
import type { Project } from '../../types/project';
import { useRepositoryFiles } from './useRepositoryFiles';

export interface FoundProject {
  path: string[];
  project: Project;
}

/** The dialog that is open. */
export type Step =
  | { name: 'open' }
  | { name: 'choose'; root: FileSystemDirectoryHandle; found: FoundProject[] }
  | { name: 'empty'; root: FileSystemDirectoryHandle; folder: string[]; isCaseFolder: boolean }
  | { name: 'which'; root: FileSystemDirectoryHandle; found: FoundProject; existing: Project }
  | { name: 'linked' };

type RepositoryFiles = ReturnType<typeof useRepositoryFiles> & {
  step: Step | null;
  setStep: (step: Step | null) => void;
};

const RepositoryFilesContext = createContext<RepositoryFiles | null>(null);

/** The link with the file is one for the whole page: the header opens it, and each activity says if the AI sees the project. */
export const RepositoryFilesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const files = useRepositoryFiles();
  const [step, setStep] = useState<Step | null>(null);
  return <RepositoryFilesContext.Provider value={{ ...files, step, setStep }}>{children}</RepositoryFilesContext.Provider>;
};

export const useProjectFiles = (): RepositoryFiles => {
  const files = useContext(RepositoryFilesContext);
  if (!files) throw new Error('useProjectFiles must be used within a RepositoryFilesProvider');
  return files;
};
