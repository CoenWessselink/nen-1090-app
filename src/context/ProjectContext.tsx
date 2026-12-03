import { t , useLanguage } from '@/i18n';
import {
  createContext,
  PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { getWorkspaceKey } from '@/app/session/workspace';
function storageKey() {
  return 'nen1090.activeProject.v2:' + getWorkspaceKey();
}

type ActiveProject = {
  id: string;
  name?: string;
  projectnummer?: string;
};

type ProjectContextValue = {
  activeProject: ActiveProject | null;
  projectId: string;
  projectLabel: string;
  hasProject: boolean;
  setProject: (project: ActiveProject | null) => void;
  clearProject: () => void;
};

const ProjectContext = createContext<ProjectContextValue | undefined>(
  undefined,
);

function normalizeProjectId(value: unknown): string {
  if (value == null) return '';
  const raw = String(value).trim();
  if (!raw) return '';

  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }

  if (!decoded || decoded === '{id}' || /%7bid%7d/i.test(raw)) return '';
  if (/[{}]/.test(decoded)) return '';
  return decoded;
}

function normalizeProject(project: ActiveProject | null): ActiveProject | null {
  if (!project) return null;
  const id = normalizeProjectId(project.id);
  if (!id) return null;
  return {
    id,
    name: project.name,
    projectnummer: project.projectnummer,
  };
}

function readInitialProject(): ActiveProject | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveProject;
    return normalizeProject(parsed);
  } catch {
    return null;
  }
}

export function ProjectProvider({ children }: PropsWithChildren) {
  useLanguage();
  const [activeProject, setActiveProject] = useState<ActiveProject | null>(() =>
    readInitialProject(),
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!activeProject) {
      window.localStorage.removeItem(storageKey());
      return;
    }
    window.localStorage.setItem(storageKey(), JSON.stringify(activeProject));
  }, [activeProject]);

  const value = useMemo<ProjectContextValue>(
    () => ({
      activeProject,
      projectId: activeProject?.id ? String(activeProject.id) : '',
      projectLabel:
        activeProject?.projectnummer ||
        activeProject?.name ||
        activeProject?.id ||
        t("Geen project geselecteerd"),
      hasProject: Boolean(activeProject?.id),
      setProject: (project) => setActiveProject(normalizeProject(project)),
      clearProject: () => setActiveProject(null),
    }),
    [activeProject],
  );

  return (
    <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
  );
}

export function useProjectContext() {
  const context = useContext(ProjectContext);
  if (!context)
    throw new Error(t("useProjectContext must be used inside ProjectProvider"));
  return context;
}
