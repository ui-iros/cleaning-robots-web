import React from "react";
import ReplayView from "./components/ReplayView.jsx";
import "./viewer.css";

export default function App() {
  return <main className="tk-viewer is-benchmark">
    <ReplayView />
    <footer className="viewer-footer">Runs in your browser · Recorded episodes of the trained policies · <a href="https://github.com/ui-iros/cleaning-robots-gym">cleaning-robots-gym</a></footer>
  </main>;
}
