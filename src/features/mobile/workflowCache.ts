import type { QueryClient } from "@tanstack/react-query";
/** Evidence changes invalidate summaries and release snapshots, not only the edited row. */
export async function invalidateProjectWorkflow(
  cache: QueryClient,
  projectId: string,
) {
  await Promise.all([
    cache.invalidateQueries({ queryKey: ["projects", "overview"] }),
    cache.invalidateQueries({ queryKey: ["project", projectId] }),
    cache.invalidateQueries({ queryKey: ["project-welds", projectId] }),
    cache.invalidateQueries({ queryKey: ["project-documents", projectId] }),
    cache.invalidateQueries({ queryKey: ["project-history", projectId] }),
    cache.invalidateQueries({ queryKey: ["workflow", "queue"] }),
    cache.invalidateQueries({ queryKey: ["dashboard"] }),
    cache.invalidateQueries({ queryKey: ["reports"] }),
  ]);
}
