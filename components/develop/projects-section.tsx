"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { projects } from "@/lib/config";
import type { DevelopSection } from "../shell/views";

type Props = {
  /** The project picked in the scope bar, highlighted here. */
  current: string;
  /** Pick a project and jump to one of its sections. */
  onOpen: (projectId: string, section: DevelopSection) => void;
};

/** Every configured project as a compact chip; the clicked chip's description and actions open below the row. */
export default function ProjectsSection({ current, onOpen }: Props) {
  const [openId, setOpenId] = useState("");
  const item = projects.find((p) => p.id === openId);

  return (
    <section id="develop-projects" aria-labelledby="projects-title">
      <h2 id="projects-title" className="pageSection">
        Projects
      </h2>
      <div className="projectChips">
        {projects.map((p) => {
          const open = openId === p.id;
          return (
            <button
              key={p.id}
              className={`projectChip${p.id === current ? " current" : ""}`}
              aria-expanded={open}
              aria-controls="project-detail"
              onClick={() => setOpenId(open ? "" : p.id)}
            >
              <span className="projectChipText">
                <strong>{p.name}</strong>
                <small>{p.repo}</small>
              </span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          );
        })}
      </div>
      {item && (
        <div id="project-detail" className="surface projectDetail">
          <p>{item.description}</p>
          <p>
            <strong>Start here:</strong> {item.brief}
          </p>
          <div className="actions">
            <button className="secondary" onClick={() => onOpen(item.id, "develop-prs")}>
              View pull requests
            </button>
            <button className="textButton" onClick={() => onOpen(item.id, "develop-history")}>
              View history
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
