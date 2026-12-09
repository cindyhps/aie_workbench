import { projects, type Project } from "@/lib/config";

const TONES = ["blue", "green", "amber", "red"];

/** Colour class for a project, by its position in the config (cycles through four tones). */
export const projectTone = (id: string) =>
  `tone-${
    TONES[
      Math.max(
        0,
        projects.findIndex((p) => p.id === id),
      ) % TONES.length
    ]
  }`;

/** Project chip: an initial in the project's colour, then its name. */
export function ProjectBadge({ project, id }: { project: Project | undefined; id: string }) {
  return (
    <span className={`kProject ${projectTone(id)}`}>
      <i aria-hidden="true">{(project?.short ?? "?").charAt(0)}</i>
      <span>{project?.name ?? "No project"}</span>
    </span>
  );
}
