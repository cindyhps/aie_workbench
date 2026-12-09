"use client";

import { useCallback, useEffect, useState } from "react";
import { projects } from "@/lib/config";
import type { RepoPullRequests } from "@/lib/shared/types";
import { api, messageOf } from "./api";

/**
 * Open PRs for every configured repository, loaded once per repository (projects on the same repository
 * share one request) and refreshed on demand. Each repository fails or succeeds on its own.
 */
export function usePullRequests() {
  const [byRepo, setByRepo] = useState<Record<string, RepoPullRequests>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (refresh = false) => {
    setLoading(true);
    const repos = [...new Set(projects.map((p) => p.repo))];
    await Promise.all(
      repos.map(async (repo) => {
        try {
          const id = projects.find((p) => p.repo === repo)!.id;
          const data = await api.get<RepoPullRequests>(
            "/api/prs",
            { project: id, refresh },
            "Could not read pull requests.",
          );
          setByRepo((all) => ({ ...all, [repo]: data }));
          setErrors(({ [repo]: _, ...rest }) => rest);
        } catch (error) {
          setErrors((all) => ({ ...all, [repo]: messageOf(error, "Could not read pull requests.") }));
        }
      }),
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  return { byRepo, errors, loading, reload: () => load(true) };
}
