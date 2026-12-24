import React from "react";
import { BoardLegend } from "./SimBoard.jsx";

// `cards` is a list of [label, value, colour]. The Run Status panel and the comparison
// cards both use these boxes, so a reading looks the same in either place.
export function StatusCards({ cards }) {
  return <dl className="status-cards">{cards.map(([label, value, color]) => <div className={`status-card ${label === "Episode Return" ? "wide-card" : ""}`} key={label}><dt>{label}</dt><dd className={color}>{value}</dd></div>)}</dl>;
}

// Side panel of the single-algorithm view; Episode Return spans the full width.
export default function RunPanel({ status, battery, capacity, cards, controller, note, atDock }) {
  const low = battery / capacity <= 0.25;
  return <aside className="run-panel" aria-label="Run status">
    <div className="panel-heading"><h2>Run Status</h2><span className={`status-pill ${["RESET", "BUMP"].includes(status) ? "is-danger" : ""}`}>{status}</span></div>
    <div className={`battery-panel ${low ? "is-low" : ""}`}><div><span>Battery</span><strong>{battery}/{capacity}</strong></div><progress aria-label="Battery level" value={battery} max={capacity} /></div>
    <StatusCards cards={cards} />
    <h2 className="map-key-heading">Map Key</h2><BoardLegend iconSize={38} dirtScale />
    <div className="controller-status"><span>Controller</span><strong>{controller}</strong>{note && <small>{note}</small>}<p className={low ? "red" : "green"}>{low ? "Low battery" : atDock ? "At charging dock" : "Away from dock"}</p></div>
  </aside>;
}
