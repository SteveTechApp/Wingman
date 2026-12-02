import { NavLink } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";

const workflowLinks = [
  { route: routeCatalogByKey.productFinder, label: "Find one product" },
  { route: routeCatalogByKey.templates, label: "Room templates" },
  { route: routeCatalogByKey.videowall, label: "Video wall designer" },
  { route: routeCatalogByKey.callCoach, label: "Prepare a conversation" },
];

export default function DiscoveryWorkflowLinks() {
  return <>
    <span className="wingman-nav-section-label">Start another workflow</span>
    {workflowLinks.map(({ route, label }) => {
      const Icon = route.icon;
      return (
        <NavLink key={route.key} to={route.path} title={route.summary}
          aria-label={`${label}: ${route.summary}`}
          className={({ isActive }) => isActive ? "wingman-nav-link wingman-nav-link-active" : "wingman-nav-link"}>
          <Icon className="wingman-nav-icon" />
          <span className="wingman-nav-copy"><span>{label}</span></span>
          <span className="wingman-nav-tooltip" role="tooltip">{route.summary}</span>
        </NavLink>
      );
    })}
  </>;
}
